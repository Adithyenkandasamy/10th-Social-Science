import asyncio
import base64
import binascii
import hashlib
from io import BytesIO
import logging
import re

import edge_tts
from fastapi import APIRouter, Depends, HTTPException, Response, status
from gtts import gTTS
from pydantic import BaseModel, Field, field_validator

from app.cache import _CACHE_MISS, cache_get_json, cache_set_json, l1_get, l1_set
from app.models.user import User
from app.security import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(tags=["tts"])

TTS_VOICE = "en-GB-SoniaNeural"
TTS_RATE = "-4%"
TTS_L1_TTL_SECONDS = 1800
TTS_REDIS_TTL_SECONDS = 86400
_WHITESPACE_RE = re.compile(r"\s+")
_BLANKS_RE = re.compile(r"_{2,}")


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def validate_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Text cannot be empty")
        return value


def _normalize_tts_text(raw: str) -> str:
    replaced = _BLANKS_RE.sub(" blank ", raw)
    return _WHITESPACE_RE.sub(" ", replaced).strip()


def _tts_cache_key(clean_text: str) -> str:
    digest = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()
    return f"tts:v1:{TTS_VOICE}:{digest}"


async def _synthesize_edge_tts(clean_text: str) -> bytes:
    communicate = edge_tts.Communicate(clean_text, TTS_VOICE, rate=TTS_RATE)
    buf = bytearray()
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            buf.extend(chunk["data"])
    return bytes(buf)


def _synthesize_gtts(clean_text: str) -> bytes:
    buf = BytesIO()
    tts = gTTS(text=clean_text, lang="en", tld="co.uk")
    tts.write_to_fp(buf)
    return buf.getvalue()


async def _synthesize_mp3(clean_text: str) -> bytes:
    try:
        audio = await asyncio.wait_for(_synthesize_edge_tts(clean_text), timeout=15.0)
        if audio:
            return audio
        logger.warning("edge-tts returned empty audio; falling back to gTTS")
    except Exception as exc:
        logger.warning("edge-tts failed (%s); falling back to gTTS", exc)

    try:
        audio = await asyncio.to_thread(_synthesize_gtts, clean_text)
        if audio:
            return audio
    except Exception as exc:
        logger.warning("gTTS fallback failed: %s", exc)

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Speech synthesis unavailable",
    )


def _decode_cached_audio(raw_b64: object) -> bytes | None:
    if not isinstance(raw_b64, str) or not raw_b64:
        return None
    try:
        decoded = base64.b64decode(raw_b64, validate=True)
        return decoded if decoded else None
    except (binascii.Error, ValueError):
        return None


@router.post("/tts")
async def synthesize_speech(
    body: TtsRequest,
    current_user: User = Depends(get_current_user),
) -> Response:
    clean_text = _normalize_tts_text(body.text)
    if not clean_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Text cannot be empty",
        )

    cache_key = _tts_cache_key(clean_text)

    cached_l1 = l1_get(cache_key)
    if cached_l1 is not _CACHE_MISS:
        audio = _decode_cached_audio(cached_l1)
        if audio is not None:
            return Response(
                content=audio,
                media_type="audio/mpeg",
                headers={"Cache-Control": "private, max-age=86400"},
            )

    cached_redis = cache_get_json(cache_key)
    audio = _decode_cached_audio(cached_redis)
    if audio is not None:
        l1_set(cache_key, cached_redis, ttl_seconds=TTS_L1_TTL_SECONDS)
        return Response(
            content=audio,
            media_type="audio/mpeg",
            headers={"Cache-Control": "private, max-age=86400"},
        )

    mp3_bytes = await _synthesize_mp3(clean_text)
    b64_payload = base64.b64encode(mp3_bytes).decode("ascii")
    l1_set(cache_key, b64_payload, ttl_seconds=TTS_L1_TTL_SECONDS)
    cache_set_json(cache_key, b64_payload, ttl_seconds=TTS_REDIS_TTL_SECONDS)

    return Response(
        content=mp3_bytes,
        media_type="audio/mpeg",
        headers={"Cache-Control": "private, max-age=86400"},
    )
