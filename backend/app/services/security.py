import base64
import hashlib
import hmac
import secrets
import time

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)


def generate_share_id() -> str:
    """Generate an unpredictable URL-safe share identifier (96 bits of entropy)."""
    return secrets.token_urlsafe(12)


def generate_secret_token() -> str:
    """Generate a high-entropy secret token for deletion or session ownership."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Hash a high-entropy token using SHA-256 for safe database storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_token_hash(token: str, expected_hash: str) -> bool:
    """Constant-time verification of a token against its stored SHA-256 hex digest."""
    if not token or not expected_hash:
        return False
    actual_hash = hash_token(token)
    return hmac.compare_digest(actual_hash, expected_hash)


def hash_password(password: str) -> str:
    """Hash a user password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a password against its Argon2id hash."""
    if not password or not password_hash:
        return False
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_share_access_token(share_id: str, secret_key: str, ttl_seconds: int) -> str:
    """Issue a short-lived HMAC-signed access token scoped to a single share_id."""
    expires_at = int(time.time()) + ttl_seconds
    payload = f"{share_id}:{expires_at}".encode("utf-8")
    sig = hmac.new(secret_key.encode("utf-8"), payload, hashlib.sha256).digest()
    raw = payload + b"." + base64.urlsafe_b64encode(sig)
    return base64.urlsafe_b64encode(raw).decode("ascii")


def verify_share_access_token(token: str, share_id: str, secret_key: str) -> bool:
    """Validate an HMAC-signed share access token and ensure it is unexpired and bound to share_id."""
    if not token or not share_id:
        return False
    try:
        raw = base64.urlsafe_b64decode(token.encode("ascii"))
        payload, b64_sig = raw.split(b".", 1)
        expected_sig = hmac.new(secret_key.encode("utf-8"), payload, hashlib.sha256).digest()
        actual_sig = base64.urlsafe_b64decode(b64_sig)
        if not hmac.compare_digest(actual_sig, expected_sig):
            return False
        token_share_id, expires_str = payload.decode("utf-8").rsplit(":", 1)
        if not hmac.compare_digest(token_share_id, share_id):
            return False
        return int(expires_str) > int(time.time())
    except Exception:
        return False
