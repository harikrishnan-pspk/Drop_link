from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import Settings, get_settings
from app.database import get_db
from app.models import SharedFile
from app.schemas import DownloadActivityPoint, SessionShareItem, SessionSharesResponse
from app.services.file_validator import get_preview_kind
from app.services.rate_limiter import get_client_ip, rate_limiter
from app.services.security import hash_token

router = APIRouter(prefix="/api/session", tags=["Session"])


def _ensure_aware_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get(
    "/shares",
    response_model=SessionSharesResponse,
    summary="List shares uploaded in the current browser session with download statistics",
)
def get_session_shares(
    request: Request,
    x_session_token: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionSharesResponse:
    client_ip = get_client_ip(request)
    rate_limiter.check(f"session:{client_ip}", settings.RATE_LIMIT_DEFAULT_PER_MINUTE, window_seconds=60)

    if not x_session_token or len(x_session_token.strip()) < 16:
        return SessionSharesResponse(shares=[])

    token_hash = hash_token(x_session_token.strip())
    records = db.scalars(
        select(SharedFile)
        .options(selectinload(SharedFile.download_events))
        .where(SharedFile.session_token_hash == token_hash)
        .order_by(SharedFile.created_at.desc())
    ).all()

    now = datetime.now(timezone.utc)
    base_frontend = settings.FRONTEND_BASE_URL.rstrip("/")
    items: list[SessionShareItem] = []

    for rec in records:
        expired = rec.expires_at is not None and _ensure_aware_utc(rec.expires_at) <= now
        recent_events = sorted(
            rec.download_events,
            key=lambda e: _ensure_aware_utc(e.downloaded_at),
            reverse=True,
        )[:10]

        items.append(
            SessionShareItem(
                share_id=rec.share_id,
                share_url=f"{base_frontend}/share/{rec.share_id}",
                original_filename=rec.original_filename,
                file_size=rec.file_size,
                mime_type=rec.mime_type,
                is_password_protected=rec.password_hash is not None,
                created_at=rec.created_at,
                expires_at=rec.expires_at,
                is_expired=expired,
                download_count=rec.download_count,
                last_downloaded_at=rec.last_downloaded_at,
                recent_downloads=[
                    DownloadActivityPoint(downloaded_at=ev.downloaded_at, action=ev.action)
                    for ev in recent_events
                ],
                preview_supported=get_preview_kind(rec.mime_type) != "none",
            )
        )

    return SessionSharesResponse(shares=items)
