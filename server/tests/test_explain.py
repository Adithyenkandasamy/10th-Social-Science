from __future__ import annotations

import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from app.config import Settings
from app.explainer import ExplainService
from app.main import create_app


def _write_sample_chapter(content_dir: Path) -> None:
    chapter = {
        "id": "history-01",
        "subject": "history",
        "title": "Outbreak of World War I and Its Aftermath",
        "notes": [
            {
                "id": "n1",
                "text": "World War I began in 1914 and ended in 1918.",
                "page": 1,
            }
        ],
        "words": [
            {"word": "Alliance", "meaning": "An agreement between countries to support each other."}
        ],
        "events": [
            {"id": "e1", "date": "1914", "sortKey": 1914, "text": "Start of World War I", "trick": "", "page": 1}
        ],
        "questions": [
            {
                "id": "q1",
                "marks": 1,
                "type": "mcq",
                "q": "When did World War I start?",
                "options": ["1914", "1918"],
                "answer": "1914",
                "keyPoints": ["1914"],
                "hint": "Check the first note.",
                "priority": "pass",
                "page": 1,
                "reviewed": False,
            }
        ],
    }
    (content_dir / "history-01.json").write_text(json.dumps(chapter), encoding="utf-8")


def test_health(tmp_path: Path) -> None:
    settings = Settings(content_dir=str(tmp_path), llm_api_key="")
    client = TestClient(create_app(settings=settings))

    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_explain_uses_llm_and_caches(tmp_path: Path) -> None:
    _write_sample_chapter(tmp_path)
    calls = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": "The First World War started in 1914 and ended in 1918."}]}}
                ]
            },
        )

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    settings = Settings(content_dir=str(tmp_path), ai_provider="gemini", llm_api_key="test-key")
    service = ExplainService(settings=settings, http_client=mock_http)
    client = TestClient(create_app(settings=settings, explain_service=service))

    first = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"}, headers={"X-Device-Id": "dev-1"})
    assert first.status_code == 200
    assert first.json() == {
        "chapterId": "history-01",
        "itemId": "n1",
        "explanation": "The First World War started in 1914 and ended in 1918.",
        "cached": False,
        "fallback": False,
    }

    second = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"}, headers={"X-Device-Id": "dev-1"})
    assert second.status_code == 200
    assert second.json()["cached"] is True
    assert calls == 1


def test_explain_falls_back_when_no_api_key(tmp_path: Path) -> None:
    _write_sample_chapter(tmp_path)
    settings = Settings(content_dir=str(tmp_path), llm_api_key="")
    client = TestClient(create_app(settings=settings))

    response = client.post("/explain", json={"chapterId": "history-01", "itemId": "q1"})
    assert response.status_code == 200
    body = response.json()
    assert body["fallback"] is True
    assert "1914" in body["explanation"]


def test_explain_falls_back_on_upstream_error(tmp_path: Path) -> None:
    _write_sample_chapter(tmp_path)

    async def failing_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "upstream failure"})

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(failing_handler))
    settings = Settings(content_dir=str(tmp_path), ai_provider="gemini", llm_api_key="test-key")
    service = ExplainService(settings=settings, http_client=mock_http)
    client = TestClient(create_app(settings=settings, explain_service=service))

    response = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"})
    assert response.status_code == 200
    body = response.json()
    assert body["fallback"] is True
    assert body["explanation"] == "World War I began in 1914 and ended in 1918."


def test_explain_rejects_missing_or_invalid_chapter(tmp_path: Path) -> None:
    _write_sample_chapter(tmp_path)
    settings = Settings(content_dir=str(tmp_path), llm_api_key="")
    client = TestClient(create_app(settings=settings))

    bad_path = client.post("/explain", json={"chapterId": "../secret", "itemId": "n1"})
    assert bad_path.status_code == 404

    missing_item = client.post("/explain", json={"chapterId": "history-01", "itemId": "nope"})
    assert missing_item.status_code == 404


def test_explain_rate_limit_per_device(tmp_path: Path) -> None:
    _write_sample_chapter(tmp_path)
    settings = Settings(
        content_dir=str(tmp_path),
        llm_api_key="",
        rate_limit_requests=2,
        rate_limit_window_seconds=60,
    )
    client = TestClient(create_app(settings=settings))

    for _ in range(2):
        res = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"}, headers={"X-Device-Id": "d1"})
        assert res.status_code == 200

    blocked = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"}, headers={"X-Device-Id": "d1"})
    assert blocked.status_code == 429

    other_device = client.post("/explain", json={"chapterId": "history-01", "itemId": "n1"}, headers={"X-Device-Id": "d2"})
    assert other_device.status_code == 200
