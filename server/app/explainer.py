from __future__ import annotations

from dataclasses import dataclass
import httpx

from app.config import Settings
from app.content_loader import ChapterItem

SYSTEM_PROMPT = (
    "You are helping a Class 10 Tamil Nadu student who finds Social Science hard. "
    "Use ONLY the textbook text provided below. Do not add any outside facts, dates, or names. "
    "Explain in very simple English with short sentences, strictly under 80 words. "
    "If the provided text does not cover enough to explain, say clearly that the textbook text does not cover it."
)


@dataclass(frozen=True)
class ExplainResult:
    explanation: str
    cached: bool
    fallback: bool


def build_user_prompt(item: ChapterItem) -> str:
    return (
        f"Chapter: {item.chapter_title}\n"
        f"Item type: {item.kind}\n"
        f"Textbook text:\n{item.source_text}\n\n"
        "Explain this simply in under 80 words using only the text above."
    )


async def _call_gemini(client: httpx.AsyncClient, settings: Settings, user_prompt: str) -> str:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.llm_model}:generateContent"
    )
    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"parts": [{"text": user_prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 180},
    }
    response = await client.post(
        url,
        params={"key": settings.llm_api_key},
        json=payload,
        timeout=15.0,
    )
    response.raise_for_status()
    data = response.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no candidates")
    parts = candidates[0].get("content", {}).get("parts") or []
    text = "".join(str(part.get("text", "")) for part in parts).strip()
    if not text:
        raise ValueError("Gemini returned empty text")
    return text


async def _call_openai(client: httpx.AsyncClient, settings: Settings, user_prompt: str) -> str:
    base = settings.openai_base_url.rstrip("/")
    url = f"{base}/chat/completions"
    payload = {
        "model": settings.llm_model,
        "temperature": 0.2,
        "max_tokens": 180,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    }
    response = await client.post(
        url,
        headers={"Authorization": f"Bearer {settings.llm_api_key}"},
        json=payload,
        timeout=15.0,
    )
    response.raise_for_status()
    data = response.json()
    choices = data.get("choices") or []
    if not choices:
        raise ValueError("OpenAI-compatible API returned no choices")
    text = str(choices[0].get("message", {}).get("content", "")).strip()
    if not text:
        raise ValueError("OpenAI-compatible API returned empty text")
    return text


class ExplainService:
    """Generates, caches, and falls back for textbook-grounded simple explanations."""

    def __init__(self, settings: Settings, http_client: httpx.AsyncClient | None = None) -> None:
        self.settings = settings
        self._http_client = http_client
        self._cache: dict[tuple[str, str], str] = {}

    async def explain(self, item: ChapterItem) -> ExplainResult:
        cache_key = (item.chapter_id, item.item_id)
        if cache_key in self._cache:
            return ExplainResult(explanation=self._cache[cache_key], cached=True, fallback=False)

        if not self.settings.llm_api_key.strip():
            return ExplainResult(explanation=item.fallback_text, cached=False, fallback=True)

        user_prompt = build_user_prompt(item)
        try:
            text = await self._generate(user_prompt)
        except (httpx.HTTPError, ValueError, KeyError):
            return ExplainResult(explanation=item.fallback_text, cached=False, fallback=True)

        self._cache[cache_key] = text
        return ExplainResult(explanation=text, cached=False, fallback=False)

    async def _generate(self, user_prompt: str) -> str:
        provider = self.settings.ai_provider.strip().lower()
        caller = _call_openai if provider == "openai" else _call_gemini

        if self._http_client is not None:
            return await caller(self._http_client, self.settings, user_prompt)

        async with httpx.AsyncClient() as client:
            return await caller(client, self.settings, user_prompt)
