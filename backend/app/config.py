from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "ClariDue"
    APP_ENV: str = "development"
    SECRET_KEY: str = "fracsnet-dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    DATABASE_URL: str = "sqlite:///./fracsnet.db"
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_MB: int = 20

    # Object Storage Configuration ("local" for dev, "s3" for AWS S3 / Cloudflare R2 / GCS)
    STORAGE_BACKEND: str = "local"
    S3_BUCKET: str = ""
    S3_REGION: str = "us-east-1"
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_PREFIX: str = "claridue"

    # AI / LLM Configuration
    LLM_PROVIDER: str = "demo"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "gpt-4o-mini"
    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_TIMEOUT_SECONDS: float = 45.0
    LLM_MAX_RETRIES: int = 2
    ALLOW_DEMO_IN_PRODUCTION: bool = False

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"

    # Observability
    LOG_LEVEL: str = "INFO"
    SENTRY_DSN: str = ""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @model_validator(mode="after")
    def validate_production_secret(self):
        if self.APP_ENV.strip().lower() in {"prod", "production"}:
            if (
                self.SECRET_KEY == "fracsnet-dev-secret-key-change-in-production"
                or len(self.SECRET_KEY.strip()) < 32
            ):
                raise ValueError(
                    "Production requires a SECRET_KEY of at least 32 characters; "
                    "the development fallback is not allowed."
                )
            if not self.ALLOW_DEMO_IN_PRODUCTION and not self.is_live_llm_configured:
                raise ValueError(
                    "Production requires a live LLM provider (LLM_PROVIDER != 'demo' and non-empty "
                    "LLM_API_KEY). Set ALLOW_DEMO_IN_PRODUCTION=true only for intentional demo deployments."
                )
            if self.STORAGE_BACKEND.strip().lower() == "s3" and not self.S3_BUCKET.strip():
                raise ValueError("STORAGE_BACKEND='s3' requires a non-empty S3_BUCKET in production.")
        return self

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def is_live_llm_configured(self) -> bool:
        return bool(self.LLM_API_KEY and self.LLM_API_KEY.strip() and self.LLM_PROVIDER.lower() != "demo")


@lru_cache
def get_settings() -> Settings:
    return Settings()
