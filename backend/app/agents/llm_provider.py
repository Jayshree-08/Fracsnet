from abc import ABC, abstractmethod
from typing import Dict, List, Optional
import json
import httpx
from ..config import get_settings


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
    """Calls any OpenAI-compatible chat completions endpoint using environment credentials."""

    mode_label = "live_llm"

    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")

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
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]


def get_llm_provider() -> LLMProvider:
    settings = get_settings()
    if settings.is_live_llm_configured:
        return OpenAICompatibleLLMProvider(
            api_key=settings.LLM_API_KEY,
            model=settings.LLM_MODEL,
            base_url=settings.LLM_BASE_URL,
        )
    return DemoLLMProvider()


def try_parse_json(raw: str) -> Optional[dict]:
    try:
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            cleaned = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:])
        return json.loads(cleaned)
    except Exception:
        return None
