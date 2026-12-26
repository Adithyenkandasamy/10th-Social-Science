from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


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
