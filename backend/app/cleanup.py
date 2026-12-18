from datetime import datetime, timezone
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import SharedFile
from app.services.storage import StorageBackend, StorageError, get_storage_backend

logger = logging.getLogger("droplink.cleanup")


def cleanup_expired_files(db: Session, storage: StorageBackend) -> int:
    """Delete expired files from object storage and PostgreSQL. Returns count deleted."""
    now = datetime.now(timezone.utc)
    expired_records = db.scalars(
        select(SharedFile).where(
            SharedFile.expires_at.is_not(None),
            SharedFile.expires_at <= now,
        )
    ).all()

    deleted_count = 0
    for record in expired_records:
        try:
            storage.delete_object(record.storage_key)
        except StorageError as exc:
            logger.warning("Failed to delete expired storage object %s: %s", record.storage_key, exc)
            continue

        db.delete(record)
        deleted_count += 1

    if deleted_count > 0:
        db.commit()
        logger.info("Cleaned up %d expired shared file(s).", deleted_count)
    return deleted_count


def run_cleanup_once() -> int:
    """Entrypoint for scheduled cron jobs (e.g. Render Cron Jobs)."""
    storage = get_storage_backend()
    with SessionLocal() as db:
        return cleanup_expired_files(db, storage)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    count = run_cleanup_once()
    print(f"Cleaned up {count} expired file(s).")
