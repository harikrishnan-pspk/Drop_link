from datetime import datetime, timedelta, timezone
import io
import zipfile

from botocore.config import Config as BotoConfig
from botocore.stub import Stubber
import boto3
from sqlalchemy import select

from app.cleanup import cleanup_expired_files
from app.config import get_settings
from app.models import SharedFile
from app.services.storage import S3StorageBackend, get_storage_backend
from tests.conftest import TestingSessionLocal


def make_png_bytes() -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    img = Image.new("RGB", (12, 12), color=(14, 165, 233))
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_pdf_bytes() -> bytes:
    return b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"


def make_docx_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types></Types>")
        zf.writestr("word/document.xml", "<w:document></w:document>")
    return buf.getvalue()


def test_health_and_config(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    data = cfg.json()
    assert data["app_name"] == "DropLink"
    assert ".pdf" in data["supported_extensions"]
    assert "24h" in data["expiration_options"]


def test_single_and_multiple_file_upload_download_and_qr(client):
    png = make_png_bytes()
    pdf = make_pdf_bytes()
    txt = b"Hello from DropLink!"

    res = client.post(
        "/api/files/upload",
        data={"expiration": "24h"},
        files=[
            ("files", ("avatar.png", png, "image/png")),
            ("files", ("report.pdf", pdf, "application/pdf")),
            ("files", ("notes.txt", txt, "text/plain")),
        ],
    )
    assert res.status_code == 201, res.text
    payload = res.json()
    assert len(payload["files"]) == 3
    session_token = payload["session_token"]
    assert len(session_token) >= 16

    share_ids = [item["share_id"] for item in payload["files"]]
    assert len(set(share_ids)) == 3

    # Verify metadata & preview & download & download counter
    png_item = payload["files"][0]
    meta = client.get(f"/api/files/{png_item['share_id']}")
    assert meta.status_code == 200
    meta_json = meta.json()
    assert meta_json["original_filename"] == "avatar.png"
    assert meta_json["download_count"] == 0
    assert meta_json["preview_kind"] == "image"
    assert "storage_key" not in meta_json
    assert "id" not in meta_json

    # Preview returns image bytes with nosniff
    preview = client.get(f"/api/files/{png_item['share_id']}/preview")
    assert preview.status_code == 200
    assert preview.headers["x-content-type-options"] == "nosniff"
    assert preview.content == png

    # QR code returns PNG image
    qr = client.get(f"/api/files/{png_item['share_id']}/qr")
    assert qr.status_code == 200
    assert qr.headers["content-type"] == "image/png"
    assert qr.content.startswith(b"\x89PNG")

    # Download triggers counter & returns signed content URL
    dl = client.get(f"/api/files/{png_item['share_id']}/download")
    assert dl.status_code == 200
    dl_url = dl.json()["download_url"]
    raw_path = "/" + dl_url.split("://", 1)[1].split("/", 1)[1]
    content_res = client.get(raw_path)
    assert content_res.status_code == 200
    assert content_res.content == png
    assert "attachment;" in content_res.headers["content-disposition"]

    meta_after = client.get(f"/api/files/{png_item['share_id']}").json()
    assert meta_after["download_count"] == 1
    assert meta_after["last_downloaded_at"] is not None

    # Session shares returns all 3 shares with live stats
    sess = client.get("/api/session/shares", headers={"X-Session-Token": session_token})
    assert sess.status_code == 200
    shares = sess.json()["shares"]
    assert len(shares) == 3
    by_id = {s["share_id"]: s for s in shares}
    assert by_id[png_item["share_id"]]["download_count"] == 1
    assert len(by_id[png_item["share_id"]]["recent_downloads"]) == 1


def test_rejects_invalid_and_spoofed_files(client):
    # Unsupported extension
    bad_ext = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("script.exe", b"MZ\x90\x00dummy", "application/octet-stream"))],
    )
    assert bad_ext.status_code == 415

    # Spoofed extension: executable bytes pretending to be a PNG
    spoof_png = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("fake.png", b"MZ\x90\x00notapng", "image/png"))],
    )
    assert spoof_png.status_code == 415

    # Spoofed extension: binary bytes pretending to be a TXT
    spoof_txt = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("fake.txt", b"MZ\x90\x00\xff\xfe\x00", "text/plain"))],
    )
    assert spoof_txt.status_code == 415

    # Empty file rejected
    empty_res = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("empty.txt", b"", "text/plain"))],
    )
    assert empty_res.status_code == 400

    # Oversized file rejected (limit in test env is 2MB)
    big = b"A" * (2 * 1024 * 1024 + 10)
    big_res = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("huge.txt", big, "text/plain"))],
    )
    assert big_res.status_code == 413

    # Valid DOCX passes structural OOXML validation
    docx_res = client.post(
        "/api/files/upload",
        data={"expiration": "1h"},
        files=[("files", ("../../evil/../proposal.docx", make_docx_bytes(), "application/octet-stream"))],
    )
    assert docx_res.status_code == 201
    assert docx_res.json()["files"][0]["original_filename"] == "proposal.docx"


def test_password_protection_and_rate_limiting(client):
    res = client.post(
        "/api/files/upload",
        data={"expiration": "1h", "password": "MyStrongPassword!"},
        files=[("files", ("secret.txt", b"Top secret note", "text/plain"))],
    )
    assert res.status_code == 201
    share_id = res.json()["files"][0]["share_id"]

    # Locked metadata shows protected + not unlocked
    meta = client.get(f"/api/files/{share_id}").json()
    assert meta["is_password_protected"] is True
    assert meta["is_unlocked"] is False
    assert meta["preview_kind"] == "none"

    # Download & preview blocked without token
    assert client.get(f"/api/files/{share_id}/download").status_code == 401
    assert client.get(f"/api/files/{share_id}/preview").status_code == 401

    # Wrong password returns generic 401, then triggers 429 after 3 attempts
    for _ in range(3):
        bad = client.post(f"/api/files/{share_id}/verify-password", json={"password": "wrong"})
        assert bad.status_code == 401
        assert bad.json()["detail"] == "Invalid password or access denied."

    rate_limited = client.post(f"/api/files/{share_id}/verify-password", json={"password": "MyStrongPassword!"})
    assert rate_limited.status_code == 429

    # Reset rate limiter (simulating window expiry) and verify valid password unlocks
    from app.services.rate_limiter import rate_limiter

    rate_limiter.reset()
    ok = client.post(f"/api/files/{share_id}/verify-password", json={"password": "MyStrongPassword!"})
    assert ok.status_code == 200
    token = ok.json()["access_token"]

    unlocked_meta = client.get(f"/api/files/{share_id}", headers={"X-Share-Token": token}).json()
    assert unlocked_meta["is_unlocked"] is True
    assert unlocked_meta["preview_kind"] == "text"

    preview_res = client.get(f"/api/files/{share_id}/preview", headers={"X-Share-Token": token})
    assert preview_res.status_code == 200
    assert preview_res.text == "Top secret note"


def test_ownership_deletion_and_unauthorized_deletion_blocked(client):
    res = client.post(
        "/api/files/upload",
        data={"expiration": "24h"},
        files=[("files", ("doc.txt", b"Delete me", "text/plain"))],
    )
    assert res.status_code == 201
    item = res.json()["files"][0]
    share_id = item["share_id"]
    deletion_token = item["deletion_token"]

    # Missing token -> 401
    assert client.delete(f"/api/files/{share_id}").status_code == 401

    # Wrong token -> 403
    assert client.delete(f"/api/files/{share_id}", headers={"X-Deletion-Token": "wrong-token"}).status_code == 403

    # Valid deletion token -> 200 and file is gone
    ok = client.delete(f"/api/files/{share_id}", headers={"X-Deletion-Token": deletion_token})
    assert ok.status_code == 200
    assert ok.json()["deleted"] is True

    assert client.get(f"/api/files/{share_id}").status_code == 404


def test_expiration_enforcement_and_cleanup(client):
    res = client.post(
        "/api/files/upload",
        data={"expiration": "10m"},
        files=[("files", ("ephemeral.txt", b"Temporary data", "text/plain"))],
    )
    assert res.status_code == 201
    share_id = res.json()["files"][0]["share_id"]

    # Force expiration in DB
    with TestingSessionLocal() as db:
        record = db.scalar(select(SharedFile).where(SharedFile.share_id == share_id))
        assert record is not None
        record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=30)
        db.commit()

    # Backend enforces 410 Gone
    assert client.get(f"/api/files/{share_id}").status_code == 410
    assert client.get(f"/api/files/{share_id}/download").status_code == 410
    assert client.get(f"/api/files/{share_id}/qr").status_code == 410

    # Cleanup removes expired file from DB and storage
    with TestingSessionLocal() as db:
        deleted = cleanup_expired_files(db, get_storage_backend())
        assert deleted == 1
        assert db.scalar(select(SharedFile).where(SharedFile.share_id == share_id)) is None


def test_s3_storage_backend_presigned_url_and_stubbed_put_delete():
    settings = get_settings()
    settings_copy = settings.model_copy(
        update={
            "STORAGE_BACKEND": "s3",
            "S3_BUCKET_NAME": "test-bucket",
            "S3_ACCESS_KEY_ID": "test-key",
            "S3_SECRET_ACCESS_KEY": "test-secret",
            "S3_REGION": "us-east-1",
            "S3_ENDPOINT_URL": None,
        }
    )
    s3_client = boto3.client(
        "s3",
        region_name="us-east-1",
        aws_access_key_id="test-key",
        aws_secret_access_key="test-secret",
        config=BotoConfig(signature_version="s3v4"),
    )
    stubber = Stubber(s3_client)
    stubber.add_response("put_object", {"ETag": '"abc"'})
    stubber.add_response("delete_object", {})
    stubber.activate()

    backend = S3StorageBackend(settings_copy, client=s3_client)
    backend.upload_bytes("shares/abc/hello.txt", b"hello", "text/plain", "hello.txt")
    url = backend.generate_presigned_download_url("shares/abc/hello.txt", "hello.txt", "text/plain", 60)
    assert "test-bucket" in url
    assert "X-Amz-Signature=" in url
    backend.delete_object("shares/abc/hello.txt")
    stubber.assert_no_pending_responses()
