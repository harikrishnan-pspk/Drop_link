from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "DropLink"
    APP_ENV: Literal["development", "test", "production"] = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "dev-only-insecure-secret-change-in-production-32chars"
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database
    DATABASE_URL: str = "sqlite:///./droplink_dev.db"

    # Object storage
    STORAGE_BACKEND: Literal["s3", "local"] = "local"
    S3_ENDPOINT_URL: str | None = None
    S3_REGION: str = "auto"
    S3_BUCKET_NAME: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_PRESIGNED_URL_TTL_SECONDS: int = 120
    LOCAL_STORAGE_DIR: str = "./local_storage"

    # Upload & expiration policy
    MAX_FILE_SIZE_BYTES: int = 50 * 1024 * 1024  # 50 MB
    MAX_FILES_PER_REQUEST: int = 10
    ALLOW_NEVER_EXPIRES: bool = False
    CLEANUP_INTERVAL_SECONDS: int = 300
    ACCESS_TOKEN_TTL_SECONDS: int = 900  # 15 minutes

    # Rate limits
    RATE_LIMIT_UPLOAD_PER_MINUTE: int = 20
    RATE_LIMIT_VERIFY_PASSWORD_PER_MINUTE: int = 5
    RATE_LIMIT_DEFAULT_PER_MINUTE: int = 120

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, v: str) -> str:
        url = v.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @field_validator("CORS_ORIGINS")
    @classmethod
    def normalize_cors(cls, v: str) -> str:
        return v.strip()

    @property
    def cors_origins_list(self) -> list[str]:
        origins = [origin.strip().rstrip("/") for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        return origins

    def validate_production_constraints(self) -> None:
        """Ensure production deployments never run with insecure defaults or local disk storage."""
        if self.APP_ENV == "production":
            if self.STORAGE_BACKEND != "s3":
                raise RuntimeError("STORAGE_BACKEND must be 's3' in production.")
            if not self.S3_BUCKET_NAME or not self.S3_ACCESS_KEY_ID or not self.S3_SECRET_ACCESS_KEY:
                raise RuntimeError("S3/R2 bucket credentials must be configured in production.")
            if "dev-only" in self.SECRET_KEY or "replace-with" in self.SECRET_KEY or len(self.SECRET_KEY) < 32:
                raise RuntimeError("SECRET_KEY must be a strong random secret (>=32 chars) in production.")
            if self.DATABASE_URL.startswith("sqlite"):
                raise RuntimeError("PostgreSQL DATABASE_URL is required in production.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
