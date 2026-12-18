from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


ExpirationOption = Literal["10m", "1h", "24h", "7d", "never"]


class AppConfigResponse(BaseModel):
    app_name: str
    max_file_size_bytes: int
    max_files_per_request: int
    allow_never_expires: bool
    supported_extensions: list[str]
    expiration_options: list[ExpirationOption]


class UploadedFileItem(BaseModel):
    share_id: str
    share_url: str
    original_filename: str
    file_size: int
    mime_type: str
    is_password_protected: bool
    created_at: datetime
    expires_at: datetime | None
    deletion_token: str
    preview_supported: bool


class UploadResponse(BaseModel):
    files: list[UploadedFileItem]
    session_token: str


class PublicShareMetadata(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    share_id: str
    original_filename: str
    file_size: int
    mime_type: str
    is_password_protected: bool
    is_unlocked: bool
    created_at: datetime
    expires_at: datetime | None
    download_count: int
    last_downloaded_at: datetime | None
    preview_supported: bool
    preview_kind: Literal["image", "pdf", "text", "none"]


class VerifyPasswordRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class VerifyPasswordResponse(BaseModel):
    access_token: str
    expires_in: int


class DownloadInfoResponse(BaseModel):
    download_url: str
    filename: str
    expires_in: int


class DownloadActivityPoint(BaseModel):
    downloaded_at: datetime
    action: str


class SessionShareItem(BaseModel):
    share_id: str
    share_url: str
    original_filename: str
    file_size: int
    mime_type: str
    is_password_protected: bool
    created_at: datetime
    expires_at: datetime | None
    is_expired: bool
    download_count: int
    last_downloaded_at: datetime | None
    recent_downloads: list[DownloadActivityPoint]
    preview_supported: bool


class SessionSharesResponse(BaseModel):
    shares: list[SessionShareItem]


class DeleteShareResponse(BaseModel):
    share_id: str
    deleted: bool
    message: str


class ErrorResponse(BaseModel):
    detail: str
    code: str | None = None
