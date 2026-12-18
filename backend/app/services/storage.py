from abc import ABC, abstractmethod
from pathlib import Path
import re
from urllib.parse import quote

import boto3
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError

from app.config import Settings, get_settings


def _ascii_fallback_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", filename).strip()
    return cleaned or "download"


def build_content_disposition(filename: str, inline: bool = False) -> str:
    disposition = "inline" if inline else "attachment"
    ascii_name = _ascii_fallback_filename(filename)
    utf8_name = quote(filename, safe="")
    return f"{disposition}; filename=\"{ascii_name}\"; filename*=UTF-8''{utf8_name}"


class StorageError(RuntimeError):
    """Raised when object storage operations fail."""


class StorageBackend(ABC):
    """Abstract storage interface for object storage backends."""

    @abstractmethod
    def upload_bytes(self, storage_key: str, data: bytes, content_type: str, filename: str) -> None:
        """Persist file bytes under the given storage key."""

    @abstractmethod
    def delete_object(self, storage_key: str) -> None:
        """Delete an object by storage key (idempotent if already absent)."""

    @abstractmethod
    def read_bytes(self, storage_key: str) -> bytes:
        """Read object bytes (used for safe server-mediated previews or local fallback)."""

    @abstractmethod
    def generate_presigned_download_url(
        self,
        storage_key: str,
        filename: str,
        content_type: str,
        expires_in: int,
    ) -> str | None:
        """Generate a presigned download URL if supported by the storage backend."""


class S3StorageBackend(StorageBackend):
    """Cloudflare R2 / AWS S3-compatible object storage backend."""

    def __init__(self, settings: Settings, client=None) -> None:
        self.bucket_name = settings.S3_BUCKET_NAME
        if client is not None:
            self.client = client
        else:
            kwargs: dict = {
                "service_name": "s3",
                "region_name": settings.S3_REGION,
                "aws_access_key_id": settings.S3_ACCESS_KEY_ID,
                "aws_secret_access_key": settings.S3_SECRET_ACCESS_KEY,
                "config": BotoConfig(signature_version="s3v4", retries={"max_attempts": 3, "mode": "standard"}),
            }
            if settings.S3_ENDPOINT_URL:
                kwargs["endpoint_url"] = settings.S3_ENDPOINT_URL
            self.client = boto3.client(**kwargs)

    def upload_bytes(self, storage_key: str, data: bytes, content_type: str, filename: str) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket_name,
                Key=storage_key,
                Body=data,
                ContentType=content_type,
                ContentDisposition=build_content_disposition(filename, inline=False),
            )
        except ClientError as exc:
            raise StorageError("Failed to upload file to object storage.") from exc

    def delete_object(self, storage_key: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket_name, Key=storage_key)
        except ClientError as exc:
            raise StorageError("Failed to delete file from object storage.") from exc

    def read_bytes(self, storage_key: str) -> bytes:
        try:
            resp = self.client.get_object(Bucket=self.bucket_name, Key=storage_key)
            return resp["Body"].read()
        except ClientError as exc:
            raise StorageError("Failed to read file from object storage.") from exc

    def generate_presigned_download_url(
        self,
        storage_key: str,
        filename: str,
        content_type: str,
        expires_in: int,
    ) -> str:
        try:
            return self.client.generate_presigned_url(
                ClientMethod="get_object",
                Params={
                    "Bucket": self.bucket_name,
                    "Key": storage_key,
                    "ResponseContentDisposition": build_content_disposition(filename, inline=False),
                    "ResponseContentType": content_type,
                },
                ExpiresIn=expires_in,
            )
        except ClientError as exc:
            raise StorageError("Failed to generate presigned download URL.") from exc


class LocalDevStorageBackend(StorageBackend):
    """Filesystem storage strictly for local development and automated testing."""

    def __init__(self, base_dir: str) -> None:
        self.base_path = Path(base_dir).resolve()
        self.base_path.mkdir(parents=True, exist_ok=True)

    def _resolve_safe_path(self, storage_key: str) -> Path:
        target = (self.base_path / storage_key).resolve()
        if not str(target).startswith(str(self.base_path)):
            raise StorageError("Invalid storage key path.")
        return target

    def upload_bytes(self, storage_key: str, data: bytes, content_type: str, filename: str) -> None:
        path = self._resolve_safe_path(storage_key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def delete_object(self, storage_key: str) -> None:
        path = self._resolve_safe_path(storage_key)
        if path.exists():
            path.unlink()

    def read_bytes(self, storage_key: str) -> bytes:
        path = self._resolve_safe_path(storage_key)
        if not path.exists():
            raise StorageError("Stored file object not found.")
        return path.read_bytes()

    def generate_presigned_download_url(
        self,
        storage_key: str,
        filename: str,
        content_type: str,
        expires_in: int,
    ) -> str | None:
        # Local dev streams through the backend raw-download endpoint instead of S3 presigned URLs
        return None


def get_storage_backend() -> StorageBackend:
    settings = get_settings()
    if settings.STORAGE_BACKEND == "s3":
        return S3StorageBackend(settings)
    if settings.APP_ENV == "production":
        raise RuntimeError("Local storage backend cannot be used in production.")
    return LocalDevStorageBackend(settings.LOCAL_STORAGE_DIR)
