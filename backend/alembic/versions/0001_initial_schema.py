"""Initial shared_files and download_events tables

Revision ID: 0001_initial_schema
Revises: 
Create Date: 2026-12-18 15:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shared_files",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("share_id", sa.String(length=32), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("mime_type", sa.String(length=128), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=True),
        sa.Column("session_token_hash", sa.String(length=64), nullable=True),
        sa.Column("deletion_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("download_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_downloaded_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("file_size > 0", name="ck_shared_files_file_size_positive"),
        sa.CheckConstraint("download_count >= 0", name="ck_shared_files_download_count_non_negative"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("share_id"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index("ix_shared_files_share_id", "shared_files", ["share_id"], unique=True)
    op.create_index("ix_shared_files_session_token_hash", "shared_files", ["session_token_hash"], unique=False)
    op.create_index("ix_shared_files_expires_at", "shared_files", ["expires_at"], unique=False)
    op.create_index(
        "ix_shared_files_session_created",
        "shared_files",
        ["session_token_hash", "created_at"],
        unique=False,
    )

    op.create_table(
        "download_events",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("shared_file_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("downloaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False, server_default="download"),
        sa.ForeignKeyConstraint(["shared_file_id"], ["shared_files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_download_events_shared_file_id", "download_events", ["shared_file_id"], unique=False)
    op.create_index("ix_download_events_downloaded_at", "download_events", ["downloaded_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_download_events_downloaded_at", table_name="download_events")
    op.drop_index("ix_download_events_shared_file_id", table_name="download_events")
    op.drop_table("download_events")

    op.drop_index("ix_shared_files_session_created", table_name="shared_files")
    op.drop_index("ix_shared_files_expires_at", table_name="shared_files")
    op.drop_index("ix_shared_files_session_token_hash", table_name="shared_files")
    op.drop_index("ix_shared_files_share_id", table_name="shared_files")
    op.drop_table("shared_files")
