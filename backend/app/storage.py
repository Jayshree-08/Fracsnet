import uuid
from abc import ABC, abstractmethod
from pathlib import Path
from typing import BinaryIO, Tuple

from .config import get_settings


class StorageBackend(ABC):
    """Abstract storage interface so uploads can move cleanly from local disk to S3/R2."""

    backend_name: str = "local"

    @abstractmethod
    def save_stream(
        self, company_id: int, filename: str, stream: BinaryIO, max_bytes: int
    ) -> Tuple[str, int]:
        """Persist uploaded bytes and return (storage_ref, byte_size)."""

    @abstractmethod
    def delete(self, storage_ref: str) -> None:
        """Delete a stored object safely if it exists."""

    @abstractmethod
    def exists(self, storage_ref: str) -> bool:
        """Return True if the stored object exists."""


class LocalDiskStorageBackend(StorageBackend):
    """Local filesystem storage scoped per company directory (development/testing)."""

    backend_name = "local"

    def __init__(self, base_dir: Path):
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save_stream(
        self, company_id: int, filename: str, stream: BinaryIO, max_bytes: int
    ) -> Tuple[str, int]:
        company_dir = self.base_dir / f"company_{company_id}"
        company_dir.mkdir(parents=True, exist_ok=True)
        safe_name = Path(filename or "document.txt").name
        dest = company_dir / f"{uuid.uuid4().hex}_{safe_name}"
        size = 0
        try:
            with dest.open("wb") as out:
                while True:
                    chunk = stream.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise ValueError(
                            f"File {filename} exceeds the {max_bytes // (1024 * 1024)} MB limit."
                        )
                    out.write(chunk)
            if size == 0:
                raise ValueError(f"File {filename} is empty.")
            return str(dest), size
        except Exception:
            dest.unlink(missing_ok=True)
            raise

    def delete(self, storage_ref: str) -> None:
        if not storage_ref:
            return
        Path(storage_ref).unlink(missing_ok=True)

    def exists(self, storage_ref: str) -> bool:
        return bool(storage_ref and Path(storage_ref).exists())


class S3StorageBackend(StorageBackend):
    """
    S3-compatible private object storage (AWS S3, Cloudflare R2, MinIO).
    Stores objects encrypted at rest (SSE-S3 AES256) with no public ACLs.
    """

    backend_name = "s3"

    def __init__(
        self,
        bucket: str,
        region: str = "us-east-1",
        endpoint_url: str = "",
        access_key_id: str = "",
        secret_access_key: str = "",
        prefix: str = "claridue",
    ):
        if not bucket:
            raise ValueError("S3_BUCKET must be configured when STORAGE_BACKEND='s3'.")
        self.bucket = bucket
        self.prefix = prefix.strip("/")
        try:
            import boto3
        except ImportError as exc:
            raise RuntimeError(
                "boto3 is required for S3StorageBackend. Install with `pip install boto3`."
            ) from exc

        kwargs = {"region_name": region}
        if endpoint_url:
            kwargs["endpoint_url"] = endpoint_url
        if access_key_id and secret_access_key:
            kwargs["aws_access_key_id"] = access_key_id
            kwargs["aws_secret_access_key"] = secret_access_key
        self._client = boto3.client("s3", **kwargs)

    def _build_key(self, company_id: int, filename: str) -> str:
        safe_name = Path(filename or "document.txt").name
        base = f"company_{company_id}/{uuid.uuid4().hex}_{safe_name}"
        return f"{self.prefix}/{base}" if self.prefix else base

    def save_stream(
        self, company_id: int, filename: str, stream: BinaryIO, max_bytes: int
    ) -> Tuple[str, int]:
        data = stream.read(max_bytes + 1)
        size = len(data)
        if size == 0:
            raise ValueError(f"File {filename} is empty.")
        if size > max_bytes:
            raise ValueError(
                f"File {filename} exceeds the {max_bytes // (1024 * 1024)} MB limit."
            )
        key = self._build_key(company_id, filename)
        self._client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ServerSideEncryption="AES256",
        )
        return f"s3://{self.bucket}/{key}", size

    def _parse_key(self, storage_ref: str) -> str:
        prefix = f"s3://{self.bucket}/"
        if storage_ref.startswith(prefix):
            return storage_ref[len(prefix):]
        return storage_ref

    def delete(self, storage_ref: str) -> None:
        if not storage_ref:
            return
        self._client.delete_object(Bucket=self.bucket, Key=self._parse_key(storage_ref))

    def exists(self, storage_ref: str) -> bool:
        if not storage_ref:
            return False
        try:
            self._client.head_object(Bucket=self.bucket, Key=self._parse_key(storage_ref))
            return True
        except Exception:
            return False


def get_storage_backend() -> StorageBackend:
    settings = get_settings()
    if settings.STORAGE_BACKEND.strip().lower() == "s3":
        return S3StorageBackend(
            bucket=settings.S3_BUCKET,
            region=settings.S3_REGION,
            endpoint_url=settings.S3_ENDPOINT_URL,
            access_key_id=settings.S3_ACCESS_KEY_ID,
            secret_access_key=settings.S3_SECRET_ACCESS_KEY,
            prefix=settings.S3_PREFIX,
        )
    return LocalDiskStorageBackend(settings.upload_path)
