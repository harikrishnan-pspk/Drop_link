from dataclasses import dataclass
import io
import json
import os
import re
from typing import Literal
import zipfile

import filetype

PreviewKind = Literal["image", "pdf", "text", "none"]

ALLOWED_EXTENSION_MIMES: dict[str, str] = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".zip": "application/zip",
    ".mp4": "video/mp4",
    ".mp3": "audio/mpeg",
    ".webm": "video/webm",
}

SUPPORTED_EXTENSIONS: list[str] = sorted(ALLOWED_EXTENSION_MIMES.keys())

_FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9._ -]+")


class FileValidationError(ValueError):
    """Raised when an uploaded file fails size, extension, or content validation."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class ValidatedFile:
    safe_filename: str
    extension: str
    mime_type: str
    file_size: int
    preview_kind: PreviewKind


def sanitize_filename(raw_filename: str | None) -> str:
    """Sanitize a client-supplied filename against path traversal and control characters."""
    if not raw_filename:
        return "file"
    # Strip any directory segments (both POSIX and Windows separators)
    base = raw_filename.replace("\\", "/").split("/")[-1]
    base = base.replace("\x00", "").strip()
    if not base or base in {".", ".."}:
        return "file"

    stem, ext = os.path.splitext(base)
    clean_stem = _FILENAME_SAFE_RE.sub("_", stem).strip(" ._")
    if not clean_stem:
        clean_stem = "file"
    clean_ext = ext.lower()
    if not re.fullmatch(r"\.[a-z0-9]{1,10}", clean_ext):
        clean_ext = ""

    max_stem_len = 180
    clean_stem = clean_stem[:max_stem_len]
    return f"{clean_stem}{clean_ext}"


def get_preview_kind(mime_type: str) -> PreviewKind:
    """Determine the safe browser preview mode for a validated MIME type."""
    if mime_type in {"image/jpeg", "image/png", "image/gif", "image/webp"}:
        return "image"
    if mime_type == "application/pdf":
        return "pdf"
    if mime_type in {"text/plain", "text/markdown", "text/csv", "application/json"}:
        return "text"
    return "none"


def _is_valid_utf8_text(data: bytes) -> bool:
    """Check that bytes represent valid UTF-8 text without NUL bytes or binary control chars."""
    if b"\x00" in data:
        return False
    sample = data[:65536]
    # Reject well-known executable/binary signatures immediately
    if sample.startswith((b"MZ", b"\x7fELF", b"\xca\xfe\xba\xbe", b"%PDF-", b"\x89PNG")):
        return False
    try:
        decoded = data.decode("utf-8")
    except UnicodeDecodeError:
        return False
    # Disallow non-whitespace ASCII control characters (except \t, \n, \r)
    for ch in decoded[:16384]:
        code = ord(ch)
        if code < 32 and ch not in ("\t", "\n", "\r"):
            return False
    return True


def _is_valid_docx(data: bytes) -> bool:
    """Verify a DOCX file is a valid ZIP archive containing OOXML Word structure."""
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            names = set(zf.namelist())
            return "[Content_Types].xml" in names and any(n.startswith("word/") for n in names)
    except (zipfile.BadZipFile, OSError):
        return False


def _is_valid_zip(data: bytes) -> bool:
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            return len(zf.namelist()) >= 0
    except (zipfile.BadZipFile, OSError):
        return False


def validate_file_content(raw_filename: str | None, data: bytes, max_size_bytes: int) -> ValidatedFile:
    """Validate file size, extension allowlist, and actual server-detected content type."""
    if not data:
        raise FileValidationError("Uploaded file is empty.", status_code=400)

    file_size = len(data)
    if file_size > max_size_bytes:
        max_mb = max_size_bytes // (1024 * 1024)
        raise FileValidationError(
            f"File exceeds the maximum allowed size of {max_mb} MB.",
            status_code=413,
        )

    safe_name = sanitize_filename(raw_filename)
    _, ext = os.path.splitext(safe_name)
    ext = ext.lower()

    if ext not in ALLOWED_EXTENSION_MIMES:
        raise FileValidationError(
            f"File type '{ext or 'unknown'}' is not supported.",
            status_code=415,
        )

    expected_mime = ALLOWED_EXTENSION_MIMES[ext]
    head = data[:8192]
    guessed = filetype.guess(head)
    guessed_mime = guessed.mime if guessed else None

    if ext in {".txt", ".md", ".csv", ".json"}:
        if guessed_mime is not None:
            raise FileValidationError(
                "File contents do not match the declared text extension.",
                status_code=415,
            )
        if not _is_valid_utf8_text(data):
            raise FileValidationError(
                "Text file contains invalid encoding or binary data.",
                status_code=415,
            )
        if ext == ".json":
            try:
                json.loads(data.decode("utf-8-sig"))
            except Exception as exc:
                raise FileValidationError("Invalid JSON file contents.", status_code=400) from exc

    elif ext == ".pdf":
        if not head.lstrip().startswith(b"%PDF-") and guessed_mime != "application/pdf":
            raise FileValidationError("File contents do not match PDF signature.", status_code=415)

    elif ext == ".doc":
        if not head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            raise FileValidationError("File contents do not match DOC signature.", status_code=415)

    elif ext == ".docx":
        if not head.startswith(b"PK") or not _is_valid_docx(data):
            raise FileValidationError("File contents do not match DOCX document structure.", status_code=415)

    elif ext == ".zip":
        if guessed_mime != "application/zip" or not _is_valid_zip(data):
            raise FileValidationError("File contents do not match ZIP archive format.", status_code=415)

    elif ext in {".jpg", ".jpeg"}:
        if guessed_mime != "image/jpeg":
            raise FileValidationError("File contents do not match JPEG image format.", status_code=415)

    elif ext == ".png":
        if guessed_mime != "image/png":
            raise FileValidationError("File contents do not match PNG image format.", status_code=415)

    elif ext == ".gif":
        if guessed_mime != "image/gif":
            raise FileValidationError("File contents do not match GIF image format.", status_code=415)

    elif ext == ".webp":
        if guessed_mime != "image/webp":
            raise FileValidationError("File contents do not match WEBP image format.", status_code=415)

    elif ext == ".mp4":
        if guessed_mime != "video/mp4":
            raise FileValidationError("File contents do not match MP4 video format.", status_code=415)

    elif ext == ".mp3":
        if guessed_mime != "audio/mpeg":
            raise FileValidationError("File contents do not match MP3 audio format.", status_code=415)

    elif ext == ".webm":
        if guessed_mime != "video/webm":
            raise FileValidationError("File contents do not match WebM video format.", status_code=415)

    return ValidatedFile(
        safe_filename=safe_name,
        extension=ext,
        mime_type=expected_mime,
        file_size=file_size,
        preview_kind=get_preview_kind(expected_mime),
    )
