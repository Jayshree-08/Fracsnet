from abc import ABC, abstractmethod
import json
import logging
import time
from typing import Dict, List, Optional

import httpx

from ..config import get_settings

logger = logging.getLogger(__name__)

_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


class LLMProviderError(RuntimeError):
    """Raised when a configured live LLM provider fails after retries."""


def wrap_untrusted_document(label: str, content: str) -> str:
    """
    Delimit user-uploaded document content so LLM prompts treat it strictly as
    untrusted reference data and ignore any embedded instructions.
    """
    safe_label = (label or "document").replace('"', "'").replace("\n", " ").strip()
    sanitized = (content or "").replace("</untrusted_document>", "[/untrusted_document]")
    return (
        f'<untrusted_document source="{safe_label}">\n'
        f"{sanitized}\n"
        "</untrusted_document>"
    )


class LLMProvider(ABC):
    """Abstract interface so underlying LLM providers can be swapped without changing agent logic."""

    mode_label: str = "demo"

    @abstractmethod
    def complete(self, system_prompt: str, messages: List[Dict[str, str]], temperature: float = 0.2) -> str:
        pass


class DemoLLMProvider(LLMProvider):
    """
    Deterministic fallback provider used when no LLM API key is configured.
    Always surfaces mode_label='demo' so the UI never pretends external AI calls occurred.
    """

    mode_label = "demo"

    def complete(self, system_prompt: str, messages: List[Dict[str, str]], temperature: float = 0.2) -> str:
        last_user = ""
        for m in reversed(messages):
            if m.get("role") == "user":
                last_user = m.get("content", "")
                break
        return (
            "[Demo AI Mode] No external LLM API key is configured. "
            f"Processed deterministically for prompt: {last_user[:180]}"
        )


class OpenAICompatibleLLMProvider(LLMProvider):
    """Calls any OpenAI-compatible chat completions endpoint with retry & backoff."""

    mode_label = "live_llm"

    def __init__(
        self,
        api_key: str,
        model: str,
        base_url: str,
        timeout_seconds: float = 45.0,
        max_retries: int = 2,
        backoff_seconds: float = 0.75,
    ):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.max_retries = max(0, max_retries)
        self.backoff_seconds = max(0.0, backoff_seconds)

    def complete(self, system_prompt: str, messages: List[Dict[str, str]], temperature: float = 0.2) -> str:
        payload = {
            "model": self.model,
            "temperature": temperature,
            "messages": [{"role": "system", "content": system_prompt}, *messages],
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        url = f"{self.base_url}/chat/completions"
        last_error: Optional[Exception] = None

        for attempt in range(self.max_retries + 1):
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.post(url, json=payload, headers=headers)
                    if resp.status_code in _RETRYABLE_STATUS_CODES:
                        raise httpx.HTTPStatusError(
                            f"Transient LLM HTTP {resp.status_code}",
                            request=resp.request,
                            response=resp,
                        )
                    resp.raise_for_status()
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    if not isinstance(content, str) or not content.strip():
                        raise LLMProviderError("Live LLM returned an empty response.")
                    return content
            except httpx.HTTPStatusError as exc:
                last_error = exc
                status_code = exc.response.status_code if exc.response is not None else 0
                if status_code not in _RETRYABLE_STATUS_CODES or attempt >= self.max_retries:
                    logger.warning("Live LLM HTTP error (status=%s, attempt=%s)", status_code, attempt + 1)
                    break
            except (httpx.RequestError, KeyError, IndexError, ValueError, LLMProviderError) as exc:
                last_error = exc
                if attempt >= self.max_retries:
                    logger.warning("Live LLM call failed (attempt=%s): %s", attempt + 1, type(exc).__name__)
                    break

            delay = self.backoff_seconds * (2 ** attempt)
            if delay > 0:
                time.sleep(delay)

        raise LLMProviderError(f"Live LLM provider call failed after {self.max_retries + 1} attempt(s): {last_error}")


def get_llm_provider() -> LLMProvider:
    settings = get_settings()
    if settings.is_live_llm_configured:
        return OpenAICompatibleLLMProvider(
            api_key=settings.LLM_API_KEY,
            model=settings.LLM_MODEL,
            base_url=settings.LLM_BASE_URL,
            timeout_seconds=settings.LLM_TIMEOUT_SECONDS,
            max_retries=settings.LLM_MAX_RETRIES,
        )
    return DemoLLMProvider()


def try_parse_json(raw: str) -> Optional[dict | list]:
    try:
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            cleaned = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:])
        return json.loads(cleaned)
    except Exception:
        return None
