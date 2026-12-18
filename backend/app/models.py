from datetime import datetime, timezone
import uuid

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SharedFile(Base):
    """Metadata for a shared file stored in object storage."""

    __tablename__ = "shared_files"
    __table_args__ = (
        CheckConstraint("file_size > 0", name="ck_shared_files_file_size_positive"),
        CheckConstraint("download_count >= 0", name="ck_shared_files_download_count_non_negative"),
        Index("ix_shared_files_session_created", "session_token_hash", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    share_id: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(128), nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    session_token_hash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    deletion_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True, nullable=True)
    download_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_downloaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    download_events: Mapped[list["DownloadEvent"]] = relationship(
        "DownloadEvent",
        back_populates="shared_file",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DownloadEvent(Base):
    """Privacy-preserving download activity event (no IP/fingerprinting stored)."""

    __tablename__ = "download_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    shared_file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("shared_files.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    downloaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(32), default="download", nullable=False)

    shared_file: Mapped[SharedFile] = relationship("SharedFile", back_populates="download_events")
