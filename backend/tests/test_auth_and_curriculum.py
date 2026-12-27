import os
import shutil
import tempfile
from pathlib import Path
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
import json  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

import app.routers.curriculum as curriculum_router  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.seed import seed_syllabus  # noqa: E402


get_settings.cache_clear()
engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def client(tmp_path: Path, monkeypatch):
    # Isolate content files in tmp_path with verified=False so tests are independent of live disk state
    temp_content = tmp_path / "content"
    shutil.copytree(curriculum_router.CONTENT_ROOT, temp_content)
    for lesson_file in temp_content.glob("*/*/lesson.json"):
        data = json.loads(lesson_file.read_text(encoding="utf-8"))
        data["verified"] = False
        lesson_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
    monkeypatch.setattr(curriculum_router, "CONTENT_ROOT", temp_content)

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


def _login(client: TestClient, sub: str, email: str, name: str):
    claims = {"sub": sub, "email": email, "name": name}
    with patch("app.routers.auth.verify_firebase_google_token", return_value=claims):
        return client.post("/auth/google", json={"id_token": "fake-firebase-id-token-value"})


def test_google_login_onboarding_and_logout(client: TestClient):
    res = _login(client, "firebase-uid-123", "student@example.edu", "Ananya R")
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
    res = _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    assert res.status_code == 200
    assert res.json()["user"]["role"] == "admin"
    assert res.json()["user"]["onboarding_completed"] is True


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
    assert history["lessons"][0]["has_content"] is True
    assert history["lessons"][0]["can_open"] is False


def test_unverified_lesson_access_restricted_to_admin(client: TestClient):
    # Unauthenticated request rejected
    assert client.get("/lessons/history/1").status_code == 401
    assert client.get("/lessons/history/1/images/p10_20640.png").status_code == 401

    # Normal student blocked from unverified lesson & image
    _login(client, "firebase-student-1", "student@example.edu", "Student One")
    assert client.get("/lessons/history/1").status_code == 403
    assert client.get("/lessons/history/1/images/p10_20640.png").status_code == 403

    # Admin email can access unverified lesson & image
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    subject_res = client.get("/subjects/history")
    assert subject_res.status_code == 200
    assert subject_res.json()["lessons"][0]["can_open"] is True

    lesson_res = client.get("/lessons/history/1")
    assert lesson_res.status_code == 200
    payload = lesson_res.json()
    assert payload["verified"] is False
    assert payload["is_admin_preview"] is True
    assert len(payload["sections"]) == 33

    img_res = client.get("/lessons/history/1/images/p10_20640.png")
    assert img_res.status_code == 200
    assert img_res.headers["content-type"].startswith("image/")

    # Every image referenced in lesson.json loads for admin and is blocked for non-admin
    referenced_images = {
        *(s["image"] for s in payload["sections"] if s.get("image")),
        *(p["image"] for p in payload["people"] if p.get("image")),
    }
    assert len(referenced_images) == 9
    for img_name in referenced_images:
        assert client.get(f"/lessons/history/1/images/{img_name}").status_code == 200

    # Non-admin student cannot access any of those images or save progress on unverified lesson
    _login(client, "firebase-student-1", "student@example.edu", "Student One")
    for img_name in referenced_images:
        assert client.get(f"/lessons/history/1/images/{img_name}").status_code == 403
    assert client.post("/lessons/history/1/progress", json={"learn_pct": 100}).status_code == 403

    # Re-login as admin for path-traversal test
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")

    # Path traversal and invalid filenames rejected
    assert client.get("/lessons/history/1/images/..%2Flesson.json").status_code in (400, 404)
    assert client.get("/lessons/history/1/images/lesson.json").status_code == 400


def test_lesson_progress_and_daily_activity_saved(client: TestClient):
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")

    prog_res = client.post(
        "/lessons/history/1/progress",
        json={"learn_pct": 50, "remember_pct": 100, "practice_pct": 50, "write_pct": 0},
    )
    assert prog_res.status_code == 200
    # 0.4*50 + 0.2*100 + 0.2*50 + 0.2*0 = 20 + 20 + 10 + 0 = 50
    assert prog_res.json()["total_pct"] == 50

    # Progress does not regress
    prog_res2 = client.post("/lessons/history/1/progress", json={"learn_pct": 20})
    assert prog_res2.status_code == 200
    assert prog_res2.json()["learn_pct"] == 50

    # Persists across refresh on lesson, subject, and overview subject list
    assert client.get("/lessons/history/1").json()["progress"]["total_pct"] == 50
    history_subj = client.get("/subjects/history").json()
    assert history_subj["lessons"][0]["total_pct"] == 50
    assert history_subj["completion_pct"] == 5  # 50 / 10 lessons = 5%

    # Record section + question + minute activity
    act1 = client.post(
        "/tracking/activity",
        json={"subject": "history", "lesson_number": 1, "kind": "section", "amount": 1},
    )
    assert act1.status_code == 200
    assert act1.json()["sections_completed"] == 1
    assert act1.json()["streak_qualified"] is True
    assert act1.json()["streak_days"] == 1

    act2 = client.post(
        "/tracking/activity",
        json={"subject": "history", "lesson_number": 1, "kind": "question", "amount": 5, "correct_count": 4},
    )
    assert act2.status_code == 200

    act3 = client.post(
        "/tracking/activity",
        json={"subject": "history", "lesson_number": 1, "kind": "minutes", "amount": 3},
    )
    assert act3.status_code == 200

    today = client.get("/tracking/today").json()
    assert today["minutes_spent"] == 3
    assert today["questions_answered"] == 5
    assert today["questions_correct"] == 4
    assert today["score_pct"] == 80
    assert today["streak_days"] == 1


def test_history_lesson_2_access_images_and_progress(client: TestClient):
    # Unauthenticated and student blocked on unverified Lesson 2
    assert client.get("/lessons/history/2").status_code == 401
    _login(client, "firebase-student-2", "student2@example.edu", "Student Two")
    assert client.get("/lessons/history/2").status_code == 403
    assert client.get("/lessons/history/2/images/p23_20772.png").status_code == 403

    # Admin can open Lesson 2, load all 11 referenced images, and save progress
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    subject_res = client.get("/subjects/history")
    assert subject_res.status_code == 200
    assert subject_res.json()["lessons"][1]["can_open"] is True

    lesson_res = client.get("/lessons/history/2")
    assert lesson_res.status_code == 200
    payload = lesson_res.json()
    assert payload["verified"] is False
    assert payload["number"] == 2
    assert len(payload["sections"]) == 20
    assert len(payload["mcq"]) == 5
    assert len(payload["fill"]) == 7
    assert len(payload["statements"]) == 2
    assert len(payload["match"]) == 4
    assert len(payload["written"]) == 7

    referenced_images = {
        *(s["image"] for s in payload["sections"] if s.get("image")),
        *(p["image"] for p in payload["people"] if p.get("image")),
    }
    assert len(referenced_images) == 11
    for img_name in referenced_images:
        assert client.get(f"/lessons/history/2/images/{img_name}").status_code == 200

    prog_res = client.post(
        "/lessons/history/2/progress",
        json={"learn_pct": 100, "remember_pct": 50, "practice_pct": 50, "write_pct": 0},
    )
    assert prog_res.status_code == 200
    assert prog_res.json()["total_pct"] == 60


def test_admin_review_edit_verify_and_student_visibility(client: TestClient):

    # Non-admin student cannot access any /admin endpoints or unverified lessons
    _login(client, "firebase-student-3", "student3@example.edu", "Student Three")
    assert client.get("/admin/lessons").status_code == 403
    assert client.get("/admin/lessons/history/1").status_code == 403
    assert client.post("/admin/lessons/history/1/verify", json={"verified": True}).status_code == 403
    assert client.get("/lessons/history/1").status_code == 403
    assert client.get("/lessons/history/2").status_code == 403

    # Admin lists, reviews, edits Lesson 2, and verifies ONLY Lesson 1
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    list_res = client.get("/admin/lessons")
    assert list_res.status_code == 200
    listed = list_res.json()
    assert [(i["subject"], i["number"], i["verified"]) for i in listed] == [
        ("history", 1, False),
        ("history", 2, False),
    ]

    l2 = client.get("/admin/lessons/history/2").json()
    assert l2["statements"][1]["answer"] == "A is right but R is not the right reason"
    assert l2["statements"][1]["check"] is True
    assert any("1823" in b for s in l2["sections"] for b in s["bullets"])

    # Admin edits Lesson 2 word meaning and saves
    l2["words"][0]["meaning"] = "A strong bond of unity for a shared cause"
    save_res = client.put(
        "/admin/lessons/history/2",
        json={
            "title": l2["title"],
            "sections": l2["sections"],
            "words": l2["words"],
            "people": l2["people"],
            "timeline": l2["timeline"],
            "mcq": l2["mcq"],
            "fill": l2["fill"],
            "statements": l2["statements"],
            "match": l2["match"],
            "written": l2["written"],
        },
    )
    assert save_res.status_code == 200
    assert save_res.json()["words"][0]["meaning"] == "A strong bond of unity for a shared cause"

    # Admin verifies ONLY Lesson 1
    verify_res = client.post("/admin/lessons/history/1/verify", json={"verified": True})
    assert verify_res.status_code == 200
    assert verify_res.json()["verified"] is True

    # Student now sees Lesson 1 ONLY, while Lesson 2 stays hidden/forbidden
    _login(client, "firebase-student-3", "student3@example.edu", "Student Three")
    subj = client.get("/subjects/history").json()
    assert subj["published_count"] == 1
    assert subj["lessons"][0]["is_published"] is True
    assert subj["lessons"][0]["can_open"] is True
    assert subj["lessons"][1]["is_published"] is False
    assert subj["lessons"][1]["can_open"] is False

    assert client.get("/lessons/history/1").status_code == 200
    assert client.get("/lessons/history/1/images/p10_20640.png").status_code == 200
    assert client.get("/lessons/history/2").status_code == 403
    assert client.get("/lessons/history/2/images/p23_20772.png").status_code == 403


def test_admin_dashboard_students_progress_and_blocking(client: TestClient):

    # Verify History Lesson 1 so a student can study it
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    assert client.post("/admin/lessons/history/1/verify", json={"verified": True}).status_code == 200

    # Student logs in, completes onboarding, studies Lesson 1, and records activity
    s_res = _login(client, "firebase-stud-99", "kavya@example.edu", "Kavya S")
    student_id = s_res.json()["user"]["id"]
    client.patch("/auth/profile", json={"name": "Kavya S", "school": "Govt Girls HSS, Trichy"})
    client.post("/lessons/history/1/progress", json={"learn_pct": 100, "remember_pct": 50})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "section", "amount": 1})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "question", "amount": 4, "correct_count": 3})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "minutes", "amount": 12})

    # Student cannot access admin dashboard or student list
    assert client.get("/admin/dashboard").status_code == 403
    assert client.get("/admin/students").status_code == 403
    assert client.get(f"/admin/students/{student_id}").status_code == 403
    assert client.post(f"/admin/students/{student_id}/block", json={"blocked": True}).status_code == 403

    # Admin inspects dashboard and individual student progress
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    dash = client.get("/admin/dashboard").json()
    assert dash["total_students"] == 1
    assert dash["active_today"] == 1
    assert dash["verified_lessons"] == 1
    assert len(dash["hardest_lessons"]) == 1
    assert dash["hardest_lessons"][0]["accuracy_pct"] == 75

    students = client.get("/admin/students").json()
    assert len(students) == 1
    assert students[0]["school"] == "Govt Girls HSS, Trichy"
    assert students[0]["today_minutes"] == 12
    assert students[0]["today_sections"] == 1
    assert students[0]["today_questions"] == 4
    assert students[0]["today_score_pct"] == 75
    assert students[0]["streak_days"] == 1

    detail = client.get(f"/admin/students/{student_id}").json()
    assert detail["lessons"][0]["learn_pct"] == 100
    assert detail["lessons"][0]["remember_pct"] == 50
    assert detail["lessons"][0]["total_pct"] == 50
    assert len(detail["recent_days"]) == 1

    # Admin blocks student -> student can no longer log in or call /auth/me
    blk = client.post(f"/admin/students/{student_id}/block", json={"blocked": True})
    assert blk.status_code == 200
    assert blk.json()["is_blocked"] is True
    assert _login(client, "firebase-stud-99", "kavya@example.edu", "Kavya S").status_code == 403


def test_non_google_or_unverified_email_cannot_login(client: TestClient):
    with patch(
        "app.security.google_id_token.verify_firebase_token",
        return_value={
            "sub": "uid-unverified",
            "email": "unverified@example.edu",
            "email_verified": False,
            "firebase": {"sign_in_provider": "google.com"},
        },
    ):
        assert client.post("/auth/google", json={"id_token": "valid-shape-token-1"}).status_code == 401

    with patch(
        "app.security.google_id_token.verify_firebase_token",
        return_value={
            "sub": "uid-password",
            "email": "pwuser@example.edu",
            "email_verified": True,
            "firebase": {"sign_in_provider": "password"},
        },
    ):
        assert client.post("/auth/google", json={"id_token": "valid-shape-token-2"}).status_code == 401

    with patch(
        "app.security.google_id_token.verify_firebase_token",
        return_value={
            "sub": "uid-no-provider",
            "email": "noprovider@example.edu",
            "email_verified": True,
        },
    ):
        assert client.post("/auth/google", json={"id_token": "valid-shape-token-3"}).status_code == 401

    with patch(
        "app.security.google_id_token.verify_firebase_token",
        return_value={
            "sub": "uid-google-ok",
            "email": "realgoogle@example.edu",
            "name": "Google User",
            "email_verified": True,
            "firebase": {"sign_in_provider": "google.com"},
        },
    ):
        ok_res = client.post("/auth/google", json={"id_token": "valid-shape-token-4"})
        assert ok_res.status_code == 200
        assert ok_res.json()["user"]["email"] == "realgoogle@example.edu"


def test_last_section_only_does_not_give_100_percent(client: TestClient):
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")

    # History Lesson 1 has 33 sections; finishing only section 32 (the last one) must NOT give 100%
    res1 = client.post("/lessons/history/1/progress", json={"completed_section_index": 32})
    assert res1.status_code == 200
    assert res1.json()["learn_pct"] == 3  # round(1 / 33 * 100)
    assert res1.json()["completed_sections"] == [32]

    # Completing section 32 again stays 3%
    res1_repeat = client.post("/lessons/history/1/progress", json={"completed_section_index": 32})
    assert res1_repeat.status_code == 200
    assert res1_repeat.json()["learn_pct"] == 3

    # History Lesson 2 has 20 sections; finishing only section 19 (the last one) gives 5%
    res2 = client.post("/lessons/history/2/progress", json={"completed_section_index": 19})
    assert res2.status_code == 200
    assert res2.json()["learn_pct"] == 5
    assert res2.json()["completed_sections"] == [19]


def test_same_question_not_counted_twice_in_a_day(client: TestClient):
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")

    r1 = client.post(
        "/tracking/activity",
        json={
            "subject": "history",
            "lesson_number": 1,
            "kind": "question",
            "amount": 1,
            "correct_count": 1,
            "item_key": "mcq-0",
        },
    )
    assert r1.status_code == 200
    assert r1.json()["questions_answered"] == 1
    assert r1.json()["questions_correct"] == 1

    # Submitting the exact same question again today must NOT increment counts
    r2 = client.post(
        "/tracking/activity",
        json={
            "subject": "history",
            "lesson_number": 1,
            "kind": "question",
            "amount": 1,
            "correct_count": 1,
            "item_key": "mcq-0",
        },
    )
    assert r2.status_code == 200
    assert r2.json()["questions_answered"] == 1
    assert r2.json()["questions_correct"] == 1

    # Batch match items also deduplicate partially overlapping keys
    r3 = client.post(
        "/tracking/activity",
        json={
            "subject": "history",
            "lesson_number": 1,
            "kind": "question",
            "amount": 2,
            "correct_count": 2,
            "item_keys": ["match-0", "match-1"],
            "item_correct": [True, False],
        },
    )
    assert r3.json()["questions_answered"] == 3
    assert r3.json()["questions_correct"] == 2

    r4 = client.post(
        "/tracking/activity",
        json={
            "subject": "history",
            "lesson_number": 1,
            "kind": "question",
            "amount": 3,
            "correct_count": 3,
            "item_keys": ["match-0", "match-1", "match-2"],
            "item_correct": [True, True, True],
        },
    )
    assert r4.json()["questions_answered"] == 4
    assert r4.json()["questions_correct"] == 3

    lesson_payload = client.get("/lessons/history/1").json()
    assert lesson_payload["progress"]["answered_keys_today"] == ["match-0", "match-1", "match-2", "mcq-0"]


def test_admin_save_preserves_every_note_and_field(client: TestClient):
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    l2 = client.get("/admin/lessons/history/2").json()

    # Add a note on an MCQ and a custom field on section 0 to verify nothing is stripped
    l2["mcq"][0]["note"] = "Lateran Treaty signed in 1929"
    l2["sections"][0]["custom_tag"] = "intro-tag"
    original_notes_count = sum(1 for s in l2["sections"] if s.get("note"))

    res = client.put(
        "/admin/lessons/history/2",
        json={
            "title": l2["title"],
            "sections": l2["sections"],
            "words": l2["words"],
            "people": l2["people"],
            "timeline": l2["timeline"],
            "mcq": l2["mcq"],
            "fill": l2["fill"],
            "statements": l2["statements"],
            "match": l2["match"],
            "written": l2["written"],
        },
    )
    assert res.status_code == 200
    saved = client.get("/admin/lessons/history/2").json()
    assert saved["page_range"] == l2["page_range"]
    assert saved["verified"] is False
    assert sum(1 for s in saved["sections"] if s.get("note")) == original_notes_count
    assert saved["statements"][1]["check"] is True
    assert "note" in saved["statements"][1] and len(saved["statements"][1]["note"]) > 10
    assert saved["mcq"][0]["note"] == "Lateran Treaty signed in 1929"
    assert saved["sections"][0]["custom_tag"] == "intro-tag"
