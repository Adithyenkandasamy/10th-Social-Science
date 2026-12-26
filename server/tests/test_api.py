from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


from pypdf import PdfWriter


def test_books_endpoints(tmp_path: Path) -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    pdf_path = tmp_path / "10th_Social Science_EM_Text.pdf"
    with pdf_path.open("wb") as f:
        writer.write(f)

    client = TestClient(create_app(settings=Settings(books_dir=str(tmp_path), database_url="")))

    books = client.get("/books")
    assert books.status_code == 200
    assert books.json() == [{"id": "em", "filename": "10th_Social Science_EM_Text.pdf", "pages": 1}]

    pages = client.get("/books/em/pages?start=1&end=1")
    assert pages.status_code == 200
    assert pages.json()["totalPages"] == 1

    assert client.get("/books/unknown/pages").status_code == 404
    assert client.get("/books/em/pages?start=5&end=6").status_code == 400


def test_chapters_endpoints(tmp_path: Path) -> None:
    sample = {
        "id": "history-01",
        "subject": "history",
        "title": "Outbreak of World War I and Its Aftermath",
        "notes": [{"id": "n1", "text": "Sample note", "page": 1}],
        "words": [],
        "events": [],
        "questions": [],
        "matches": [],
    }
    (tmp_path / "history-01.json").write_text(json.dumps(sample), encoding="utf-8")
    client = TestClient(create_app(settings=Settings(content_dir=str(tmp_path), database_url="")))

    list_res = client.get("/chapters")
    assert list_res.status_code == 200
    assert list_res.json()[0]["id"] == "history-01"
    assert list_res.json()[0]["counts"]["notes"] == 1

    detail_res = client.get("/chapters/history-01")
    assert detail_res.status_code == 200
    assert detail_res.json()["title"] == "Outbreak of World War I and Its Aftermath"

    assert client.get("/chapters/../secret").status_code == 404
    assert client.get("/chapters/missing").status_code == 404


def test_health_without_database() -> None:
    settings = Settings(database_url="")
    client = TestClient(create_app(settings=settings))

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["status"] == "ok"

    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "disabled"}


def test_progress_returns_503_when_database_disabled() -> None:
    settings = Settings(database_url="")
    client = TestClient(create_app(settings=settings))

    assert client.get("/progress/dev-1").status_code == 503
    assert client.put("/progress/dev-1", json={"nickname": "Arun", "progress": {}}).status_code == 503


def test_progress_sync_with_database() -> None:
    class FakeDatabase:
        def __init__(self) -> None:
            self.store: dict[str, dict] = {}

        async def connect(self) -> None:
            return None

        async def close(self) -> None:
            return None

        async def ping(self) -> str:
            return "connected"

        async def get_progress(self, device_id: str):
            return self.store.get(device_id)

        async def upsert_progress(self, device_id: str, nickname: str, progress: dict):
            record = {
                "deviceId": device_id,
                "nickname": nickname,
                "progress": progress,
                "updatedAt": "2026-12-26T00:00:00+00:00",
            }
            self.store[device_id] = record
            return record

    settings = Settings(database_url="")
    with TestClient(create_app(settings=settings, database=FakeDatabase())) as client:
        assert client.get("/health").json() == {"status": "ok", "database": "connected"}
        assert client.get("/progress/dev-1").status_code == 404

        put_res = client.put("/progress/dev-1", json={"nickname": "Arun", "progress": {"streak": 3}})
        assert put_res.status_code == 200
        assert put_res.json()["nickname"] == "Arun"

        get_res = client.get("/progress/dev-1")
        assert get_res.status_code == 200
        assert get_res.json()["progress"] == {"streak": 3}
