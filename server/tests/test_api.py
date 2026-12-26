from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app.config import Settings
from app.main import create_app


class FakeDatabase:
    def __init__(self) -> None:
        self.users: list[dict] = []
        self.user_progress: dict[int, dict] = {}
        self.device_store: dict[str, dict] = {}

    async def connect(self) -> None:
        return None

    async def close(self) -> None:
        return None

    async def ping(self) -> str:
        return "connected"

    async def get_user_by_username(self, username: str):
        clean = username.lower().strip()
        return next((u for u in self.users if u["username"] == clean), None)

    async def get_user_by_id(self, user_id: int):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        return {"id": u["id"], "username": u["username"], "display_name": u["display_name"], "role": u["role"]}

    async def create_user(self, username: str, display_name: str, password_hash: str, role: str = "student"):
        user = {
            "id": len(self.users) + 1,
            "username": username.lower().strip(),
            "display_name": display_name.strip(),
            "password_hash": password_hash,
            "role": role,
        }
        self.users.append(user)
        return {"id": user["id"], "username": user["username"], "display_name": user["display_name"], "role": user["role"]}

    async def ensure_admin(self, username: str, password_hash: str) -> None:
        if await self.get_user_by_username(username) is None:
            await self.create_user(username, "Admin", password_hash, role="admin")

    async def get_user_progress(self, user_id: int):
        return self.user_progress.get(
            user_id,
            {"streak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None},
        )

    async def upsert_user_progress(self, user_id: int, streak: int, last_study_date: str, progress: dict):
        record = {
            "streak": streak,
            "lastStudyDate": last_study_date,
            "progress": progress,
            "updatedAt": "2026-12-26T00:00:00+00:00",
        }
        self.user_progress[user_id] = record
        return record

    async def list_student_streaks(self):
        out = []
        for u in self.users:
            if u["role"] != "student":
                continue
            prog = self.user_progress.get(u["id"], {})
            out.append(
                {
                    "id": u["id"],
                    "username": u["username"],
                    "displayName": u["display_name"],
                    "streak": prog.get("streak", 0),
                    "lastStudyDate": prog.get("lastStudyDate", ""),
                    "progress": prog.get("progress", {}),
                    "updatedAt": prog.get("updatedAt"),
                }
            )
        return out

    async def get_progress(self, device_id: str):
        return self.device_store.get(device_id)

    async def upsert_progress(self, device_id: str, nickname: str, progress: dict):
        record = {
            "deviceId": device_id,
            "nickname": nickname,
            "progress": progress,
            "updatedAt": "2026-12-26T00:00:00+00:00",
        }
        self.device_store[device_id] = record
        return record


def test_books_endpoints(tmp_path: Path) -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    pdf_path = tmp_path / "10th_Social Science_EM_Text.pdf"
    with pdf_path.open("wb") as f:
        writer.write(f)

    client = TestClient(create_app(settings=Settings(books_dir=str(tmp_path), database_url="")))
    assert client.get("/books").json() == [{"id": "em", "filename": "10th_Social Science_EM_Text.pdf", "pages": 1}]
    assert client.get("/books/em/pages?start=1&end=1").json()["totalPages"] == 1
    assert client.get("/books/unknown/pages").status_code == 404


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

    assert client.get("/chapters").json()[0]["id"] == "history-01"
    assert client.get("/chapters/history-01").status_code == 200
    assert client.get("/chapters/../secret").status_code == 404


def test_health_without_database() -> None:
    client = TestClient(create_app(settings=Settings(database_url="")))
    assert client.get("/").status_code == 200
    assert client.get("/health").json() == {"status": "ok", "database": "disabled"}


def test_student_and_admin_auth_and_streaks(tmp_path: Path) -> None:
    settings = Settings(
        content_dir=str(tmp_path),
        database_url="",
        jwt_secret="test-secret-key-for-jwt-1234567890",
        admin_username="admin",
        admin_password="secret-admin-password",
    )
    fake_db = FakeDatabase()
    with TestClient(create_app(settings=settings, database=fake_db)) as client:
        # Student registers
        reg = client.post(
            "/auth/register",
            json={"username": "arun10", "displayName": "Arun", "password": "pass1234"},
        )
        assert reg.status_code == 200
        student_token = reg.json()["token"]
        assert reg.json()["user"]["role"] == "student"

        # Student updates streak & progress
        put_prog = client.put(
            "/me/progress",
            headers={"Authorization": f"Bearer {student_token}"},
            json={"streak": 4, "lastStudyDate": "2026-12-26", "progress": {"history-01": {"notesRead": ["n1"]}}},
        )
        assert put_prog.status_code == 200
        assert put_prog.json()["streak"] == 4

        # Student cannot access admin endpoint
        assert (
            client.get("/admin/students", headers={"Authorization": f"Bearer {student_token}"}).status_code
            == 403
        )

        # Admin logs in and views student streaks
        admin_login = client.post(
            "/auth/login",
            json={"username": "admin", "password": "secret-admin-password"},
        )
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["token"]
        assert admin_login.json()["user"]["role"] == "admin"

        students = client.get("/admin/students", headers={"Authorization": f"Bearer {admin_token}"})
        assert students.status_code == 200
        assert len(students.json()) == 1
        assert students.json()[0]["username"] == "arun10"
        assert students.json()[0]["streak"] == 4
