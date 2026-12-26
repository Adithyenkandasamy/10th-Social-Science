from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import httpx
from pypdf import PdfWriter

from app.config import Settings
from app.google_oauth import create_oauth_state
from app.main import create_app


class FakeDatabase:
    def __init__(self) -> None:
        self.users: list[dict] = []
        self.user_progress: dict[int, dict] = {}
        self.device_store: dict[str, dict] = {}
        self.attempts: list[dict] = []
        self.classes: list[dict] = []
        self.memberships: list[tuple[int, int]] = []
        self.assignments: list[dict] = []
        self.user_badges: dict[int, set[str]] = {}
        self.audit_logs: list[dict] = []

    async def connect(self) -> None:
        return None

    async def close(self) -> None:
        return None

    async def ping(self) -> str:
        return "connected"

    async def log_audit(self, actor_id, action: str, target_type: str, target_id: str = "", meta=None) -> None:
        self.audit_logs.append(
            {
                "id": len(self.audit_logs) + 1,
                "actor": str(actor_id),
                "action": action,
                "targetType": target_type,
                "targetId": target_id,
                "meta": meta or {},
                "createdAt": "2026-12-26T00:00:00+00:00",
            }
        )

    async def get_user_by_username(self, username: str):
        clean = username.lower().strip()
        return next((u for u in self.users if u["username"] == clean), None)

    async def get_user_by_id(self, user_id: int):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        return {
            "id": u["id"],
            "username": u["username"],
            "display_name": u["display_name"],
            "role": u["role"],
            "is_active": u["is_active"],
            "google_sub": u.get("google_sub"),
            "school_name": u.get("school_name", ""),
            "standard": u.get("standard", "10"),
            "medium": u.get("medium", "en"),
            "onboarding_completed": u.get("onboarding_completed", False),
            "login_code": u.get("login_code"),
            "parent_consent": u.get("parent_consent", False),
        }

    async def get_user_by_login_code(self, login_code: str):
        clean = login_code.strip().upper()
        return next((u for u in self.users if (u.get("login_code") or "").upper() == clean), None)

    async def create_student_with_pin(
        self, login_code: str, display_name: str, school_name: str, pin_hash: str, parent_consent: bool
    ):
        user = {
            "id": len(self.users) + 1,
            "username": f"stu_{login_code.lower()}",
            "display_name": display_name.strip(),
            "password_hash": "",
            "role": "student",
            "is_active": True,
            "school_name": school_name.strip() or "Not added yet",
            "standard": "10",
            "medium": "en",
            "onboarding_completed": True,
            "login_code": login_code.upper(),
            "pin_hash": pin_hash,
            "failed_pin_attempts": 0,
            "locked_until": None,
            "parent_consent": parent_consent,
        }
        self.users.append(user)
        return user

    async def record_pin_failure(self, user_id: int):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        u["failed_pin_attempts"] = u.get("failed_pin_attempts", 0) + 1
        if u["failed_pin_attempts"] >= 5:
            from datetime import datetime, timedelta, timezone
            u["locked_until"] = datetime.now(timezone.utc) + timedelta(minutes=15)
        return {"failed_pin_attempts": u["failed_pin_attempts"], "locked_until": u["locked_until"]}

    async def clear_pin_failures(self, user_id: int) -> None:
        u = next((u for u in self.users if u["id"] == user_id), None)
        if u:
            u["failed_pin_attempts"] = 0
            u["locked_until"] = None

    async def reset_student_pin(self, user_id: int, pin_hash: str):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        u["pin_hash"] = pin_hash
        u["failed_pin_attempts"] = 0
        u["locked_until"] = None
        return u

    async def update_parent_consent(self, user_id: int, consent: bool):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        u["parent_consent"] = consent
        return u

    async def get_or_create_google_user(self, google_sub: str, default_name: str):
        existing = next((u for u in self.users if u.get("google_sub") == google_sub), None)
        if existing is not None:
            return existing
        user = {
            "id": len(self.users) + 1,
            "username": f"g_{google_sub[:20]}",
            "display_name": default_name,
            "password_hash": "",
            "role": "student",
            "is_active": True,
            "google_sub": google_sub,
            "school_name": "",
            "standard": "10",
            "medium": "en",
            "onboarding_completed": False,
        }
        self.users.append(user)
        return user

    async def complete_student_onboarding(self, user_id: int, display_name: str, school_name: str):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        u["display_name"] = display_name.strip()
        u["school_name"] = school_name.strip() or "Not added yet"
        u["standard"] = "10"
        u["medium"] = "en"
        u["onboarding_completed"] = True
        return u

    async def create_user(self, username: str, display_name: str, password_hash: str, role: str = "student"):
        user = {
            "id": len(self.users) + 1,
            "username": username.lower().strip(),
            "display_name": display_name.strip(),
            "password_hash": password_hash,
            "role": role,
            "is_active": True,
        }
        self.users.append(user)
        return {
            "id": user["id"],
            "username": user["username"],
            "display_name": user["display_name"],
            "role": user["role"],
            "is_active": True,
        }

    async def ensure_admin(self, username: str, password_hash: str) -> None:
        existing = await self.get_user_by_username(username)
        if existing is None:
            await self.create_user(username, "Admin", password_hash, role="admin")

    async def get_user_progress(self, user_id: int):
        return self.user_progress.get(
            user_id,
            {"streak": 0, "longestStreak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None},
        )

    async def upsert_user_progress(self, user_id: int, streak: int, longest_streak: int, last_study_date: str, progress: dict):
        record = {
            "streak": streak,
            "longestStreak": max(streak, longest_streak),
            "lastStudyDate": last_study_date,
            "progress": progress,
            "updatedAt": "2026-12-26T00:00:00+00:00",
        }
        self.user_progress[user_id] = record
        return record

    async def record_attempt(self, student_id: int, subject: str, chapter_id: str, activity: str, question_id: str, is_correct: bool, score: int):
        item = {
            "id": len(self.attempts) + 1,
            "studentId": student_id,
            "chapterId": chapter_id,
            "activity": activity,
            "questionId": question_id,
            "isCorrect": is_correct,
            "score": score,
            "createdAt": "2026-12-26T00:00:00+00:00",
        }
        self.attempts.append(item)
        return item

    async def sync_badges_for_user(self, user_id: int, earned_badge_ids: list[str]):
        earned = self.user_badges.setdefault(user_id, set())
        earned.update(earned_badge_ids)
        return [
            {"id": b, "title": b, "description": b, "earnedAt": "2026-12-26T00:00:00+00:00"}
            for b in sorted(earned)
        ]

    async def create_class(self, teacher_id: int, name: str, section: str):
        cls = {
            "id": len(self.classes) + 1,
            "name": name,
            "section": section,
            "joinCode": f"CLS{len(self.classes) + 1}00",
            "teacherId": teacher_id,
            "createdAt": "2026-12-26T00:00:00+00:00",
        }
        self.classes.append(cls)
        return cls

    async def list_teacher_classes(self, teacher_id: int):
        return [
            {
                "id": c["id"],
                "name": c["name"],
                "section": c["section"],
                "joinCode": c["joinCode"],
                "studentCount": sum(1 for cid, _ in self.memberships if cid == c["id"]),
            }
            for c in self.classes
            if c["teacherId"] == teacher_id
        ]

    async def join_class_by_code(self, student_id: int, join_code: str):
        cls = next((c for c in self.classes if c["joinCode"] == join_code.upper()), None)
        if not cls:
            return None
        if (cls["id"], student_id) not in self.memberships:
            self.memberships.append((cls["id"], student_id))
        return {"id": cls["id"], "name": cls["name"], "section": cls["section"], "joinCode": cls["joinCode"]}

    async def create_assignment(self, class_id: int, teacher_id: int, subject: str, chapter_id: str, activity: str, due_date: str):
        item = {
            "id": len(self.assignments) + 1,
            "classId": class_id,
            "subject": subject,
            "chapterId": chapter_id,
            "activity": activity,
            "dueDate": due_date,
            "createdAt": "2026-12-26T00:00:00+00:00",
        }
        self.assignments.append(item)
        return item

    async def get_student_assignments(self, student_id: int):
        my_classes = {cid for cid, sid in self.memberships if sid == student_id}
        return [a for a in self.assignments if a["classId"] in my_classes]

    async def get_teacher_class_overview(self, teacher_id: int, class_id: int):
        cls = next((c for c in self.classes if c["id"] == class_id and c["teacherId"] == teacher_id), None)
        if not cls:
            return None
        student_ids = [sid for cid, sid in self.memberships if cid == class_id]
        students = []
        for sid in student_ids:
            u = next(u for u in self.users if u["id"] == sid)
            p = self.user_progress.get(sid, {})
            students.append(
                {
                    "id": u["id"],
                    "username": u["username"],
                    "displayName": u["display_name"],
                    "streak": p.get("streak", 0),
                    "lastStudyDate": p.get("lastStudyDate", ""),
                    "progress": p.get("progress", {}),
                }
            )
        return {
            "class": cls,
            "students": students,
            "assignments": [a for a in self.assignments if a["classId"] == class_id],
        }

    async def list_student_streaks(self):
        return [
            {
                "id": u["id"],
                "username": u["username"],
                "displayName": u["display_name"],
                "streak": self.user_progress.get(u["id"], {}).get("streak", 0),
                "lastStudyDate": self.user_progress.get(u["id"], {}).get("lastStudyDate", ""),
                "progress": self.user_progress.get(u["id"], {}).get("progress", {}),
                "updatedAt": None,
            }
            for u in self.users
            if u["role"] == "student"
        ]

    async def admin_list_users(self):
        return [
            {
                "id": u["id"],
                "username": u["username"],
                "displayName": u["display_name"],
                "role": u["role"],
                "isActive": u["is_active"],
                "createdAt": "2026-12-26T00:00:00+00:00",
            }
            for u in self.users
        ]

    async def admin_update_user(self, user_id: int, is_active, role):
        u = next((u for u in self.users if u["id"] == user_id), None)
        if not u:
            return None
        if is_active is not None:
            u["is_active"] = is_active
        if role is not None:
            u["role"] = role
        return {"id": u["id"], "username": u["username"], "displayName": u["display_name"], "role": u["role"], "isActive": u["is_active"]}

    async def admin_list_classes(self):
        return self.classes

    async def admin_list_audit_logs(self, limit: int = 30):
        return self.audit_logs[:limit]


def test_books_endpoints(tmp_path: Path) -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    pdf_path = tmp_path / "10th_Social Science_EM_Text.pdf"
    with pdf_path.open("wb") as f:
        writer.write(f)

    client = TestClient(
        create_app(
            settings=Settings(
                books_dir=str(tmp_path),
                database_url="",
                jwt_secret="test-secret-1234567890",
                admin_password="test-admin-password",
            )
        )
    )
    assert client.get("/books").json() == [{"id": "em", "filename": "10th_Social Science_EM_Text.pdf", "pages": 1}]


def test_chapters_endpoints_hide_unpublished(tmp_path: Path) -> None:
    sample = {
        "id": "history-01",
        "subject": "history",
        "title": "Outbreak of World War I and Its Aftermath",
        "status": "in_review",
        "reviewed": False,
        "notes": [{"id": "n1", "text": "Sample note", "page": 1}],
        "words": [],
        "events": [],
        "questions": [],
        "matches": [],
    }
    (tmp_path / "history-01.json").write_text(json.dumps(sample), encoding="utf-8")
    client = TestClient(
        create_app(
            settings=Settings(
                content_dir=str(tmp_path),
                database_url="",
                jwt_secret="test-secret-1234567890",
                admin_password="test-admin-password",
            )
        )
    )
    assert client.get("/chapters").json() == []
    assert client.get("/chapters/history-01").status_code == 404


def test_health_without_database() -> None:
    client = TestClient(
        create_app(
            settings=Settings(
                database_url="",
                jwt_secret="test-secret-1234567890",
                admin_password="test-admin-password",
            )
        )
    )
    assert client.get("/").status_code == 200
    assert client.get("/health").json() == {"status": "ok", "database": "disabled"}


def test_missing_secrets_fails_startup() -> None:
    import pytest

    with pytest.raises(RuntimeError):
        create_app(settings=Settings(database_url="", jwt_secret="", admin_password=""))


def test_pilot_student_teacher_admin_flow(tmp_path: Path) -> None:
    sample = {
        "id": "history-01",
        "subject": "history",
        "title": "Outbreak of World War I and Its Aftermath",
        "status": "draft",
        "reviewed": False,
        "notes": [{"id": "n1", "text": "Sample", "page": 1}],
        "words": [],
        "events": [],
        "questions": [],
        "matches": [],
    }
    (tmp_path / "history-01.json").write_text(json.dumps(sample), encoding="utf-8")

    settings = Settings(
        content_dir=str(tmp_path),
        database_url="",
        jwt_secret="test-secret-key-for-jwt-1234567890",
        admin_username="admin",
        admin_password="secret-admin-password",
    )
    fake_db = FakeDatabase()
    with TestClient(create_app(settings=settings, database=fake_db)) as client:
        # Admin logs in and promotes a user to teacher (DB stays extendable for teachers)
        a_login = client.post("/auth/login", json={"username": "admin", "password": "secret-admin-password"})
        a_token = a_login.json()["token"]

        t_reg = client.post(
            "/auth/register",
            json={"username": "teacher1", "displayName": "Ms. Priya", "password": "pass1234"},
        )
        assert t_reg.status_code == 200
        assert t_reg.json()["user"]["role"] == "student"
        t_user_id = t_reg.json()["user"]["id"]
        client.patch(
            f"/admin/users/{t_user_id}",
            headers={"Authorization": f"Bearer {a_token}"},
            json={"role": "teacher"},
        )
        t_login = client.post("/auth/login", json={"username": "teacher1", "password": "pass1234"})
        t_token = t_login.json()["token"]

        cls_res = client.post(
            "/teacher/classes",
            headers={"Authorization": f"Bearer {t_token}"},
            json={"name": "10", "section": "A"},
        )
        assert cls_res.status_code == 200
        join_code = cls_res.json()["joinCode"]
        class_id = cls_res.json()["id"]

        assign_res = client.post(
            "/teacher/assignments",
            headers={"Authorization": f"Bearer {t_token}"},
            json={"classId": class_id, "chapterId": "history-01", "activity": "all", "dueDate": "2026-12-30"},
        )
        assert assign_res.status_code == 200

        # Student registers, joins class, records attempt, updates progress, earns badge
        s_reg = client.post(
            "/auth/register",
            json={"username": "arun10", "displayName": "Arun", "password": "pass1234", "role": "student"},
        )
        s_token = s_reg.json()["token"]

        join_res = client.post(
            "/me/classes/join",
            headers={"Authorization": f"Bearer {s_token}"},
            json={"joinCode": join_code},
        )
        assert join_res.status_code == 200

        att_res = client.post(
            "/me/attempts",
            headers={"Authorization": f"Bearer {s_token}"},
            json={"chapterId": "history-01", "activity": "mcq", "questionId": "q1", "isCorrect": True, "score": 1},
        )
        assert att_res.status_code == 200

        prog_res = client.put(
            "/me/progress",
            headers={"Authorization": f"Bearer {s_token}"},
            json={"streak": 3, "longestStreak": 3, "lastStudyDate": "2026-12-26", "progress": {"history-01": {"notesRead": ["n1"]}}},
        )
        assert prog_res.status_code == 200

        badges_res = client.get("/me/badges", headers={"Authorization": f"Bearer {s_token}"})
        assert badges_res.status_code == 200
        badge_ids = [b["id"] for b in badges_res.json()]
        assert "first-step" in badge_ids
        assert "consistent-learner" in badge_ids

        # Teacher sees student in class overview
        overview = client.get(f"/teacher/classes/{class_id}/overview", headers={"Authorization": f"Bearer {t_token}"})
        assert overview.status_code == 200
        assert len(overview.json()["students"]) == 1

        # Admin logs in, publishes chapter, and views audit logs
        a_login = client.post("/auth/login", json={"username": "admin", "password": "secret-admin-password"})
        a_token = a_login.json()["token"]

        pub = client.patch(
            "/admin/chapters/history-01/status",
            headers={"Authorization": f"Bearer {a_token}"},
            json={"status": "published", "reviewed": True},
        )
        assert pub.status_code == 200
        assert pub.json()["status"] == "published"

        logs = client.get("/admin/audit-logs", headers={"Authorization": f"Bearer {a_token}"})
        assert logs.status_code == 200
        assert len(logs.json()) >= 1


def test_google_oauth_and_student_onboarding(tmp_path: Path) -> None:
    async def mock_google_handler(request: httpx.Request) -> httpx.Response:
        if "oauth2.googleapis.com/token" in str(request.url):
            return httpx.Response(200, json={"access_token": "mock-google-access-token"})
        if "openidconnect.googleapis.com/v1/userinfo" in str(request.url):
            return httpx.Response(200, json={"sub": "google-sub-12345", "name": "Kavya", "email": "kavya@example.com"})
        return httpx.Response(404)

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(mock_google_handler))
    settings = Settings(
        content_dir=str(tmp_path),
        database_url="",
        jwt_secret="test-secret-key-for-jwt-1234567890",
        admin_password="test-admin-password",
        google_client_id="mock-client-id",
        google_client_secret="mock-client-secret",
        google_redirect_uri="http://127.0.0.1:8001/auth/google/callback",
        frontend_url="http://localhost:3000",
    )
    fake_db = FakeDatabase()
    with TestClient(create_app(settings=settings, database=fake_db, google_http_client=mock_http)) as client:
        assert client.get("/auth/google/status").json() == {"configured": True}

        state = create_oauth_state(settings.jwt_secret)
        cb = client.get(f"/auth/google/callback?code=abc&state={state}", follow_redirects=False)
        assert cb.status_code == 302
        location = cb.headers["location"]
        assert location.startswith("http://localhost:3000/auth/callback#token=")
        token = location.split("#token=", 1)[1]

        me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me.status_code == 200
        assert me.json()["role"] == "student"
        assert me.json()["onboardingCompleted"] is False

        onb = client.put(
            "/me/onboarding",
            headers={"Authorization": f"Bearer {token}"},
            json={"displayName": "Kavya R", "schoolName": "Not added yet"},
        )
        assert onb.status_code == 200
        assert onb.json()["displayName"] == "Kavya R"
        assert onb.json()["schoolName"] == "Not added yet"
        assert onb.json()["standard"] == "10"
        assert onb.json()["medium"] == "en"
        assert onb.json()["onboardingCompleted"] is True

        # Second Google login with same sub reuses existing account
        cb2 = client.get(f"/auth/google/callback?code=abc&state={state}", follow_redirects=False)
        assert cb2.status_code == 302
        assert len([u for u in fake_db.users if u.get("google_sub") == "google-sub-12345"]) == 1


def test_firebase_google_login(tmp_path: Path, monkeypatch) -> None:
    import app.main as main_mod

    monkeypatch.setattr(
        main_mod,
        "verify_firebase_id_token",
        lambda id_token, project_id="": {"sub": "fb-uid-999", "name": "Divya", "email": "divya@example.com"},
    )
    settings = Settings(
        content_dir=str(tmp_path),
        database_url="",
        jwt_secret="test-secret-key-for-jwt-1234567890",
        admin_password="test-admin-password",
        firebase_project_id="test-firebase-project",
    )
    fake_db = FakeDatabase()
    with TestClient(create_app(settings=settings, database=fake_db)) as client:
        res = client.post("/auth/firebase", json={"idToken": "x" * 32})
        assert res.status_code == 200
        body = res.json()
        assert body["user"]["role"] == "student"
        assert body["user"]["displayName"] == "Divya"
        assert body["user"]["onboardingCompleted"] is False

        # Re-login reuses the same student account
        res2 = client.post("/auth/firebase", json={"idToken": "x" * 32})
        assert res2.status_code == 200
        assert res2.json()["user"]["id"] == body["user"]["id"]


def test_student_pin_login_lockout_and_admin_csv(tmp_path: Path) -> None:
    settings = Settings(
        content_dir=str(tmp_path),
        database_url="",
        jwt_secret="test-secret-key-for-jwt-1234567890",
        admin_username="admin",
        admin_password="secret-admin-password",
    )
    fake_db = FakeDatabase()
    with TestClient(create_app(settings=settings, database=fake_db)) as client:
        a_login = client.post("/auth/login", json={"username": "admin", "password": "secret-admin-password"})
        a_token = a_login.json()["token"]

        created = client.post(
            "/admin/students",
            headers={"Authorization": f"Bearer {a_token}"},
            json={"displayName": "Karthik", "schoolName": "GHS Madurai", "parentConsent": True, "loginCode": "TN1001", "pin": "1234"},
        )
        assert created.status_code == 200
        assert created.json()["loginCode"] == "TN1001"
        stu_id = created.json()["student"]["id"]

        # Bulk CSV import
        csv_res = client.post(
            "/admin/students/csv",
            headers={"Authorization": f"Bearer {a_token}"},
            json={"csvText": "name,school,consent\nMeena,GHS Trichy,yes\nRavi,GHS Salem,no"},
        )
        assert csv_res.status_code == 200
        assert len(csv_res.json()["created"]) == 2

        # 5 wrong PIN attempts lock account
        for _ in range(4):
            r = client.post("/auth/student-login", json={"loginCode": "TN1001", "pin": "9999"})
            assert r.status_code == 401
        r5 = client.post("/auth/student-login", json={"loginCode": "TN1001", "pin": "9999"})
        assert r5.status_code == 423

        # Admin resets PIN & unlocks
        reset = client.post(
            f"/admin/students/{stu_id}/reset-pin",
            headers={"Authorization": f"Bearer {a_token}"},
            json={"pin": "5678"},
        )
        assert reset.status_code == 200

        ok_login = client.post("/auth/student-login", json={"loginCode": "TN1001", "pin": "5678"})
        assert ok_login.status_code == 200
        assert ok_login.json()["user"]["displayName"] == "Karthik"
