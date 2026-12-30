import base64
import hashlib
import os
import tempfile
from unittest.mock import patch

if "DATABASE_URL" not in os.environ:
    _TTS_TEST_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    _TTS_TEST_DB.close()
    os.environ["DATABASE_URL"] = f"sqlite:///{_TTS_TEST_DB.name}"
os.environ.setdefault("REDIS_URL", "")
os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-key-at-least-32-bytes")
os.environ.setdefault("FIREBASE_PROJECT_ID", "test-project-id")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.edu")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

import app.cache as app_cache  # noqa: E402
import app.routers.tts as tts_router  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.seed import seed_syllabus  # noqa: E402


get_settings.cache_clear()
_engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
_TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)


@pytest.fixture()
def tts_client():
    app_cache.reset_cache_client()
    Base.metadata.drop_all(bind=_engine)
    Base.metadata.create_all(bind=_engine)
    with _TestingSessionLocal() as db:
        seed_syllabus(db)

    app = create_app()

    def override_get_db():
        db = _TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app_cache.reset_cache_client()


def _login_student(client: TestClient):
    claims = {
        "sub": "tts-student-1",
        "email": "tts@example.edu",
        "name": "TTS Student",
        "email_verified": True,
        "firebase": {"sign_in_provider": "google.com"},
    }
    with patch("app.routers.auth.verify_firebase_google_token", return_value=claims):
        res = client.post("/auth/google", json={"id_token": "fake-firebase-id-token-value"})
        assert res.status_code == 200


def test_tts_requires_auth_and_rejects_empty_text(tts_client: TestClient):
    unauth = tts_client.post("/tts", json={"text": "World War I began in 1914."})
    assert unauth.status_code == 401

    _login_student(tts_client)

    assert tts_client.post("/tts", json={"text": ""}).status_code == 422
    assert tts_client.post("/tts", json={"text": "   \n\t  "}).status_code == 422
    assert tts_client.post("/tts", json={"text": "x" * 2001}).status_code == 422


def test_tts_returns_mp3_and_caches_in_l1_and_redis(tts_client: TestClient, monkeypatch):
    class FakeRedis:
        def __init__(self):
            self.store: dict[str, str] = {}

        def ping(self):
            return True

        def get(self, key: str):
            return self.store.get(key)

        def set(self, key: str, value: str, ex: int | None = None):
            self.store[key] = value
            return True

        def delete(self, *keys: str):
            for k in keys:
                self.store.pop(k, None)
            return len(keys)

    fake_redis = FakeRedis()
    app_cache.set_cache_client_for_tests(fake_redis)
    _login_student(tts_client)

    synth_calls: list[str] = []

    async def fake_edge(clean_text: str) -> bytes:
        synth_calls.append(clean_text)
        return b"ID3fake-edge-mp3-bytes"

    monkeypatch.setattr(tts_router, "_synthesize_edge_tts", fake_edge)

    # First call normalizes blanks & whitespace and caches in L1 + Redis
    r1 = tts_client.post("/tts", json={"text": "Treaty of  ____  was signed in 1919."})
    assert r1.status_code == 200
    assert r1.headers["content-type"].startswith("audio/mpeg")
    assert r1.headers["cache-control"] == "private, max-age=86400"
    assert r1.content == b"ID3fake-edge-mp3-bytes"
    assert synth_calls == ["Treaty of blank was signed in 1919."]

    expected_hash = hashlib.sha256(b"Treaty of blank was signed in 1919.").hexdigest()
    cache_key = f"tts:v1:en-GB-SoniaNeural:{expected_hash}"
    assert cache_key in fake_redis.store
    assert base64.b64decode(fake_redis.store[cache_key]) == b"ID3fake-edge-mp3-bytes"

    # Second call with equivalent normalized text hits L1 cache (no extra synth)
    r2 = tts_client.post("/api/tts", json={"text": "Treaty of ________ was   signed in 1919."})
    assert r2.status_code == 200
    assert r2.content == b"ID3fake-edge-mp3-bytes"
    assert len(synth_calls) == 1

    # Clearing L1 forces Redis hit without calling synthesis again
    app_cache.l1_delete(cache_key)
    r3 = tts_client.post("/tts", json={"text": "Treaty of blank was signed in 1919."})
    assert r3.status_code == 200
    assert r3.content == b"ID3fake-edge-mp3-bytes"
    assert len(synth_calls) == 1


def test_tts_falls_back_to_gtts_and_returns_503_if_both_fail(tts_client: TestClient, monkeypatch):
    _login_student(tts_client)

    async def failing_edge(clean_text: str) -> bytes:
        raise RuntimeError("edge-tts network failure")

    gtts_calls: list[str] = []

    def fake_gtts(clean_text: str) -> bytes:
        gtts_calls.append(clean_text)
        return b"ID3fake-gtts-mp3-bytes"

    monkeypatch.setattr(tts_router, "_synthesize_edge_tts", failing_edge)
    monkeypatch.setattr(tts_router, "_synthesize_gtts", fake_gtts)

    r1 = tts_client.post("/tts", json={"text": "Capital of Tamil Nadu is Chennai."})
    assert r1.status_code == 200
    assert r1.headers["content-type"].startswith("audio/mpeg")
    assert r1.content == b"ID3fake-gtts-mp3-bytes"
    assert gtts_calls == ["Capital of Tamil Nadu is Chennai."]

    def failing_gtts(clean_text: str) -> bytes:
        raise RuntimeError("gTTS network failure")

    monkeypatch.setattr(tts_router, "_synthesize_gtts", failing_gtts)
    r2 = tts_client.post("/tts", json={"text": "Another uncached sentence."})
    assert r2.status_code == 503
