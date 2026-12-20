import threading
import time
import zipfile
from collections import defaultdict, deque
from pathlib import Path
from typing import Deque, Dict, Tuple

from fastapi import HTTPException, Request, status
from starlette.middleware.base import BaseHTTPMiddleware

from .config import get_settings


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach standard HTTP security headers to every API response."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        settings = get_settings()
        if settings.APP_ENV.strip().lower() in {"prod", "production"}:
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        return response


class SlidingWindowRateLimiter:
    """
    Lightweight thread-safe in-memory rate limiter for auth endpoints.
    Note: for multi-replica production deployments, swap backing storage to Redis.
    """

    def __init__(self, max_requests: int = 10, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


login_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)
register_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)


def enforce_rate_limit(limiter: SlidingWindowRateLimiter, key: str, action_label: str) -> None:
    allowed, retry_after = limiter.check(key)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many {action_label} attempts. Please try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )


def validate_uploaded_file_content(file_path: Path, ext: str) -> None:
    """
    Verify actual file bytes match the declared extension to prevent renamed executables
    or spoofed uploads from entering document parsing.
    """
    ext_l = ext.lower()
    with file_path.open("rb") as stream:
        header = stream.read(8192)

    if not header:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if ext_l == ".pdf":
        if not header.lstrip()[:5].startswith(b"%PDF-"):
            raise HTTPException(
                status_code=400,
                detail="Invalid PDF file content: file header does not match PDF format.",
            )
        return

    if ext_l in {".docx", ".xlsx"}:
        if not zipfile.is_zipfile(file_path):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid {ext_l.upper().lstrip('.')} file: archive structure is corrupted or spoofed.",
            )
        required_prefix = "word/" if ext_l == ".docx" else "xl/"
        try:
            with zipfile.ZipFile(file_path, "r") as zf:
                names = zf.namelist()
        except zipfile.BadZipFile:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid {ext_l.upper().lstrip('.')} archive.",
            )
        if not any(name.startswith(required_prefix) for name in names):
            raise HTTPException(
                status_code=400,
                detail=f"Uploaded file is not a valid {ext_l.upper().lstrip('.')} document.",
            )
        return

    if ext_l in {".csv", ".txt"}:
        if b"\x00" in header:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid {ext_l.upper().lstrip('.')} file: binary content detected.",
            )
        try:
            header.decode("utf-8")
        except UnicodeDecodeError:
            try:
                header.decode("latin-1")
            except UnicodeDecodeError:
                raise HTTPException(
                    status_code=400,
                    detail=f"Invalid {ext_l.upper().lstrip('.')} file: unreadable text encoding.",
                )
