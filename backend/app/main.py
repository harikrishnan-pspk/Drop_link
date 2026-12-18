import asyncio
from contextlib import asynccontextmanager, suppress
import logging

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.cleanup import cleanup_expired_files
from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.routers import files, session
from app.schemas import AppConfigResponse, ExpirationOption
from app.services.file_validator import SUPPORTED_EXTENSIONS
from app.services.storage import get_storage_backend

logger = logging.getLogger("droplink")


async def _periodic_cleanup_loop(interval_seconds: int) -> None:
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            storage = get_storage_backend()
            with SessionLocal() as db:
                cleanup_expired_files(db, storage)
        except Exception as exc:
            logger.exception("Scheduled cleanup failed: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.validate_production_constraints()

    # In local dev/test with SQLite, ensure schema exists automatically; in prod use Alembic migrations.
    if settings.DATABASE_URL.startswith("sqlite") and settings.APP_ENV != "production":
        Base.metadata.create_all(bind=engine)

    cleanup_task = None
    if settings.APP_ENV != "test" and settings.CLEANUP_INTERVAL_SECONDS > 0:
        cleanup_task = asyncio.create_task(_periodic_cleanup_loop(settings.CLEANUP_INTERVAL_SECONDS))

    try:
        yield
    finally:
        if cleanup_task is not None:
            cleanup_task.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup_task


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="DropLink API",
        description="Instant, secure file sharing with unique links, QR codes, passwords, and automatic expiration.",
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "X-Session-Token",
            "X-Deletion-Token",
            "X-Share-Token",
        ],
        expose_headers=["Retry-After", "Content-Disposition"],
    )

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        if not request.url.path.endswith("/preview"):
            response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if settings.APP_ENV == "production":
            response.headers.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
        return response

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Invalid request payload.", "errors": exc.errors()},
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal error occurred."},
        )

    @app.get("/api/health", tags=["Health"], summary="Health check endpoint")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/config", response_model=AppConfigResponse, tags=["Config"], summary="Public upload policy & capabilities")
    def public_config() -> AppConfigResponse:
        exp_options: list[ExpirationOption] = ["10m", "1h", "24h", "7d"]
        if settings.ALLOW_NEVER_EXPIRES:
            exp_options.append("never")
        return AppConfigResponse(
            app_name=settings.APP_NAME,
            max_file_size_bytes=settings.MAX_FILE_SIZE_BYTES,
            max_files_per_request=settings.MAX_FILES_PER_REQUEST,
            allow_never_expires=settings.ALLOW_NEVER_EXPIRES,
            supported_extensions=SUPPORTED_EXTENSIONS,
            expiration_options=exp_options,
        )

    app.include_router(files.router)
    app.include_router(session.router)
    return app


app = create_app()
