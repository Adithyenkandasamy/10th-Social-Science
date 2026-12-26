import os
import tempfile
from unittest.mock import patch

# Provide safe test-only defaults before importing app modules so tests never depend on .env secrets
_TEST_DB_FILE = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEST_DB_FILE.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_FILE.name}"
os.environ["JWT_SECRET"] = "test-only-jwt-secret-key-at-least-32-bytes"
os.environ["FIREBASE_PROJECT_ID"] = "test-project-id"
os.environ["ADMIN_EMAIL"] = "admin@example.edu"
os.environ["CORS_ORIGINS"] = "http://localhost:3000"

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.seed import seed_syllabus  # noqa: E402


get_settings.cache_clear()
engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestingSessionLocal() as db:
        seed_syllabus(db)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client


def test_google_login_onboarding_and_logout(client: TestClient):
    fake_claims = {
        "sub": "firebase-uid-123",
        "email": "student@example.edu",
        "name": "Ananya R",
    }
    with patch("app.routers.auth.verify_firebase_google_token", return_value=fake_claims):
        res = client.post("/auth/google", json={"id_token": "fake-firebase-id-token-value"})

    assert res.status_code == 200
    data = res.json()["user"]
    assert data["email"] == "student@example.edu"
    assert data["name"] == "Ananya R"
    assert data["school"] is None
    assert data["role"] == "student"
    assert data["onboarding_completed"] is False
    assert "session_token" in res.cookies

    me_res = client.get("/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["user"]["email"] == "student@example.edu"

    profile_res = client.patch(
        "/auth/profile",
        json={"name": "Ananya Raman", "school": "Govt Higher Secondary School, Madurai"},
    )
    assert profile_res.status_code == 200
    updated = profile_res.json()["user"]
    assert updated["name"] == "Ananya Raman"
    assert updated["school"] == "Govt Higher Secondary School, Madurai"
    assert updated["onboarding_completed"] is True

    logout_res = client.post("/auth/logout")
    assert logout_res.status_code == 200
    assert client.get("/auth/me").status_code == 401


def test_admin_email_gets_admin_role(client: TestClient):
    fake_claims = {
        "sub": "firebase-admin-1",
        "email": "admin@example.edu",
        "name": "Teacher Admin",
    }
    with patch("app.routers.auth.verify_firebase_google_token", return_value=fake_claims):
        res = client.post("/auth/google", json={"id_token": "fake-firebase-id-token-value"})

    assert res.status_code == 200
    assert res.json()["user"]["role"] == "admin"


def test_subjects_and_lessons_seeded_from_plan(client: TestClient):
    subjects_res = client.get("/subjects")
    assert subjects_res.status_code == 200
    subjects = subjects_res.json()
    assert [s["slug"] for s in subjects] == ["history", "geography", "civics", "economics"]
    assert [s["lesson_count"] for s in subjects] == [10, 7, 5, 5]
    assert all(s["published_count"] == 0 for s in subjects)

    history_res = client.get("/subjects/history")
    assert history_res.status_code == 200
    history = history_res.json()
    assert history["color_token"] == "amber"
    assert history["lessons"][0]["title"] == "Outbreak of World War I and Its Aftermath"
    assert history["lessons"][0]["total_pct"] == 0
    assert history["lessons"][0]["is_published"] is False
