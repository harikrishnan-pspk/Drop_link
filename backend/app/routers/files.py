from datetime import datetime, timedelta, timezone
from typing import Annotated
import uuid

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import DownloadEvent, SharedFile
from app.schemas import (
    DeleteShareResponse,
    DownloadInfoResponse,
    ExpirationOption,
    PublicShareMetadata,
    UploadedFileItem,
    UploadResponse,
    VerifyPasswordRequest,
    VerifyPasswordResponse,
)
from app.services.file_validator import FileValidationError, get_preview_kind, validate_file_content
from app.services.qr_service import generate_qr_png
from app.services.rate_limiter import get_client_ip, rate_limiter
from app.services.security import (
    create_share_access_token,
    generate_secret_token,
    generate_share_id,
    hash_password,
    hash_token,
    verify_password,
    verify_share_access_token,
    verify_token_hash,
)
from app.services.storage import StorageBackend, StorageError, build_content_disposition, get_storage_backend

router = APIRouter(prefix="/api/files", tags=["Files"])

EXPIRATION_DELTAS: dict[str, timedelta | None] = {
    "10m": timedelta(minutes=10),
    "1h": timedelta(hours=1),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
    "never": None,
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_expired(record: SharedFile) -> bool:
    if record.expires_at is None:
        return False
    return _ensure_aware_utc(record.expires_at) <= _utcnow()


def _get_active_share_or_error(db: Session, share_id: str) -> SharedFile:
    record = db.scalar(select(SharedFile).where(SharedFile.share_id == share_id))
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared file not found.")
    if _is_expired(record):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This share link has expired.")
    return record


def _is_share_unlocked(
    record: SharedFile,
    share_token: str | None,
    settings: Settings,
) -> bool:
    if not record.password_hash:
        return True
    if not share_token:
        return False
    return verify_share_access_token(share_token, record.share_id, settings.SECRET_KEY)


def _build_share_url(share_id: str, settings: Settings) -> str:
    return f"{settings.FRONTEND_BASE_URL.rstrip('/')}/share/{share_id}"


async def _read_bounded_upload(upload: UploadFile, max_size_bytes: int) -> bytes:
    """Read an uploaded file stream up to max_size_bytes + 1 to abort oversized payloads early."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 1024 * 256  # 256 KB
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_size_bytes:
            max_mb = max_size_bytes // (1024 * 1024)
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File '{upload.filename or 'upload'}' exceeds the maximum allowed size of {max_mb} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/upload",
    response_model=UploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one or more files and generate unique share links",
)
async def upload_files(
    request: Request,
    files: Annotated[list[UploadFile], File(...)],
    expiration: Annotated[ExpirationOption, Form()] = "24h",
    password: Annotated[str | None, Form()] = None,
    x_session_token: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage_backend),
) -> UploadResponse:
    client_ip = get_client_ip(request)
    rate_limiter.check(f"upload:{client_ip}", settings.RATE_LIMIT_UPLOAD_PER_MINUTE, window_seconds=60)

    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one file is required.")
    if len(files) > settings.MAX_FILES_PER_REQUEST:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can upload at most {settings.MAX_FILES_PER_REQUEST} files at once.",
        )

    if expiration == "never" and not settings.ALLOW_NEVER_EXPIRES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Permanent links ('never expires') are disabled by server policy.",
        )

    clean_password = password.strip() if password is not None else ""
    if clean_password and len(clean_password) > 128:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be 128 characters or fewer.",
        )
    password_hash_value = hash_password(clean_password) if clean_password else None

    session_token = x_session_token.strip() if x_session_token and len(x_session_token.strip()) >= 16 else generate_secret_token()
    session_token_hash_value = hash_token(session_token)

    delta = EXPIRATION_DELTAS[expiration]
    now = _utcnow()
    expires_at = now + delta if delta is not None else None

    uploaded_storage_keys: list[str] = []
    response_items: list[UploadedFileItem] = []

    try:
        for upload in files:
            raw_bytes = await _read_bounded_upload(upload, settings.MAX_FILE_SIZE_BYTES)
            try:
                validated = validate_file_content(upload.filename, raw_bytes, settings.MAX_FILE_SIZE_BYTES)
            except FileValidationError as exc:
                raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

            share_id = generate_share_id()
            while db.scalar(select(SharedFile.id).where(SharedFile.share_id == share_id)) is not None:
                share_id = generate_share_id()

            deletion_token = generate_secret_token()
            storage_key = f"shares/{uuid.uuid4().hex}/{validated.safe_filename}"

            try:
                storage.upload_bytes(
                    storage_key=storage_key,
                    data=raw_bytes,
                    content_type=validated.mime_type,
                    filename=validated.safe_filename,
                )
            except StorageError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Object storage upload failed. Please try again.",
                ) from exc

            uploaded_storage_keys.append(storage_key)

            record = SharedFile(
                share_id=share_id,
                original_filename=validated.safe_filename,
                storage_key=storage_key,
                file_size=validated.file_size,
                mime_type=validated.mime_type,
                password_hash=password_hash_value,
                session_token_hash=session_token_hash_value,
                deletion_token_hash=hash_token(deletion_token),
                created_at=now,
                expires_at=expires_at,
                download_count=0,
            )
            db.add(record)

            response_items.append(
                UploadedFileItem(
                    share_id=share_id,
                    share_url=_build_share_url(share_id, settings),
                    original_filename=validated.safe_filename,
                    file_size=validated.file_size,
                    mime_type=validated.mime_type,
                    is_password_protected=password_hash_value is not None,
                    created_at=now,
                    expires_at=expires_at,
                    deletion_token=deletion_token,
                    preview_supported=validated.preview_kind != "none",
                )
            )

        db.commit()
    except Exception:
        db.rollback()
        for key in uploaded_storage_keys:
            try:
                storage.delete_object(key)
            except StorageError:
                pass
        raise

    return UploadResponse(files=response_items, session_token=session_token)


@router.get(
    "/{share_id}",
    response_model=PublicShareMetadata,
    summary="Fetch public metadata for a shared file",
)
def get_share_metadata(
    share_id: str,
    request: Request,
    x_share_token: Annotated[str | None, Header()] = None,
    token: Annotated[str | None, Query()] = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PublicShareMetadata:
    client_ip = get_client_ip(request)
    rate_limiter.check(f"meta:{client_ip}", settings.RATE_LIMIT_DEFAULT_PER_MINUTE, window_seconds=60)

    record = _get_active_share_or_error(db, share_id)
    access_token = x_share_token or token
    unlocked = _is_share_unlocked(record, access_token, settings)
    preview_kind = get_preview_kind(record.mime_type) if unlocked else "none"

    return PublicShareMetadata(
        share_id=record.share_id,
        original_filename=record.original_filename,
        file_size=record.file_size,
        mime_type=record.mime_type,
        is_password_protected=record.password_hash is not None,
        is_unlocked=unlocked,
        created_at=record.created_at,
        expires_at=record.expires_at,
        download_count=record.download_count,
        last_downloaded_at=record.last_downloaded_at,
        preview_supported=preview_kind != "none",
        preview_kind=preview_kind,
    )


@router.post(
    "/{share_id}/verify-password",
    response_model=VerifyPasswordResponse,
    summary="Verify password for a protected share and issue a short-lived access token",
)
def verify_share_password(
    share_id: str,
    payload: VerifyPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> VerifyPasswordResponse:
    client_ip = get_client_ip(request)
    rate_limiter.check(
        f"pwd:{client_ip}:{share_id}",
        settings.RATE_LIMIT_VERIFY_PASSWORD_PER_MINUTE,
        window_seconds=60,
    )

    record = _get_active_share_or_error(db, share_id)

    if not record.password_hash:
        access_token = create_share_access_token(share_id, settings.SECRET_KEY, settings.ACCESS_TOKEN_TTL_SECONDS)
        return VerifyPasswordResponse(access_token=access_token, expires_in=settings.ACCESS_TOKEN_TTL_SECONDS)

    if not verify_password(payload.password, record.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid password or access denied.",
        )

    access_token = create_share_access_token(share_id, settings.SECRET_KEY, settings.ACCESS_TOKEN_TTL_SECONDS)
    return VerifyPasswordResponse(access_token=access_token, expires_in=settings.ACCESS_TOKEN_TTL_SECONDS)


@router.get(
    "/{share_id}/download",
    response_model=DownloadInfoResponse,
    summary="Authorize download, record stats, and return a secure download URL",
)
def download_shared_file(
    share_id: str,
    request: Request,
    x_share_token: Annotated[str | None, Header()] = None,
    token: Annotated[str | None, Query()] = None,
    redirect: Annotated[bool, Query()] = False,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage_backend),
):
    client_ip = get_client_ip(request)
    rate_limiter.check(f"dl:{client_ip}", settings.RATE_LIMIT_DEFAULT_PER_MINUTE, window_seconds=60)

    record = _get_active_share_or_error(db, share_id)
    access_token = x_share_token or token

    if not _is_share_unlocked(record, access_token, settings):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password verification is required to download this file.",
        )

    now = _utcnow()
    record.download_count += 1
    record.last_downloaded_at = now
    db.add(DownloadEvent(shared_file_id=record.id, downloaded_at=now, action="download"))
    db.commit()

    presigned_url = storage.generate_presigned_download_url(
        storage_key=record.storage_key,
        filename=record.original_filename,
        content_type=record.mime_type,
        expires_in=settings.S3_PRESIGNED_URL_TTL_SECONDS,
    )

    if presigned_url is None:
        dl_token = create_share_access_token(
            f"dl:{record.share_id}",
            settings.SECRET_KEY,
            settings.S3_PRESIGNED_URL_TTL_SECONDS,
        )
        base_url = str(request.base_url).rstrip("/")
        presigned_url = f"{base_url}/api/files/{record.share_id}/content?dl_token={dl_token}"

    if redirect:
        return RedirectResponse(url=presigned_url, status_code=status.HTTP_302_FOUND)

    return DownloadInfoResponse(
        download_url=presigned_url,
        filename=record.original_filename,
        expires_in=settings.S3_PRESIGNED_URL_TTL_SECONDS,
    )


@router.get(
    "/{share_id}/content",
    include_in_schema=False,
)
def stream_local_download_content(
    share_id: str,
    dl_token: Annotated[str, Query()],
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage_backend),
) -> Response:
    record = _get_active_share_or_error(db, share_id)
    if not verify_share_access_token(dl_token, f"dl:{record.share_id}", settings.SECRET_KEY):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired download token.")

    try:
        data = storage.read_bytes(record.storage_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file not found.") from exc

    return Response(
        content=data,
        media_type=record.mime_type,
        headers={
            "Content-Disposition": build_content_disposition(record.original_filename, inline=False),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get(
    "/{share_id}/preview",
    summary="Safely stream previewable files (images, PDF, plain text)",
)
def preview_shared_file(
    share_id: str,
    request: Request,
    x_share_token: Annotated[str | None, Header()] = None,
    token: Annotated[str | None, Query()] = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage_backend),
) -> Response:
    client_ip = get_client_ip(request)
    rate_limiter.check(f"preview:{client_ip}", settings.RATE_LIMIT_DEFAULT_PER_MINUTE, window_seconds=60)

    record = _get_active_share_or_error(db, share_id)
    access_token = x_share_token or token

    if not _is_share_unlocked(record, access_token, settings):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password verification is required to preview this file.",
        )

    preview_kind = get_preview_kind(record.mime_type)
    if preview_kind == "none":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Inline preview is not supported for this file type.",
        )

    try:
        data = storage.read_bytes(record.storage_key)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file not found.") from exc

    media_type = "text/plain; charset=utf-8" if preview_kind == "text" else record.mime_type
    headers = {
        "Content-Disposition": build_content_disposition(record.original_filename, inline=True),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=60",
    }
    if preview_kind != "pdf":
        headers["Content-Security-Policy"] = "sandbox; default-src 'none'"
    else:
        headers["X-Frame-Options"] = "SAMEORIGIN"

    return Response(content=data, media_type=media_type, headers=headers)


@router.get(
    "/{share_id}/qr",
    summary="Generate a PNG QR code for the share URL",
)
def get_share_qr(
    share_id: str,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    client_ip = get_client_ip(request)
    rate_limiter.check(f"qr:{client_ip}", settings.RATE_LIMIT_DEFAULT_PER_MINUTE, window_seconds=60)

    record = _get_active_share_or_error(db, share_id)
    share_url = _build_share_url(record.share_id, settings)
    png_bytes = generate_qr_png(share_url)
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={
            "Content-Disposition": build_content_disposition(f"droplink-{record.share_id}.png", inline=True),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "public, max-age=300",
        },
    )


@router.delete(
    "/{share_id}",
    response_model=DeleteShareResponse,
    summary="Delete a shared file using its ownership deletion token",
)
def delete_shared_file(
    share_id: str,
    x_deletion_token: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage_backend),
) -> DeleteShareResponse:
    if not x_deletion_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Deletion token is required.",
        )

    record = db.scalar(select(SharedFile).where(SharedFile.share_id == share_id))
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared file not found.")

    if not verify_token_hash(x_deletion_token, record.deletion_token_hash):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid deletion token.",
        )

    try:
        storage.delete_object(record.storage_key)
    except StorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to delete file from object storage.",
        ) from exc

    db.delete(record)
    db.commit()

    return DeleteShareResponse(
        share_id=share_id,
        deleted=True,
        message="Shared file deleted permanently.",
    )
