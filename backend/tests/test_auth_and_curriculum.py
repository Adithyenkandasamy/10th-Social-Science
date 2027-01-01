from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch

# Provide safe test-only defaults before importing app modules so tests never depend on .env secrets
_TEST_DB_FILE = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEST_DB_FILE.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_FILE.name}"
os.environ["REDIS_URL"] = ""
os.environ["JWT_SECRET"] = "test-only-jwt-secret-key-at-least-32-bytes"
os.environ["FIREBASE_PROJECT_ID"] = "test-project-id"
os.environ["ADMIN_EMAIL"] = "admin@example.edu"
os.environ["CORS_ORIGINS"] = "http://localhost:3000"

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

import app.cache as app_cache  # noqa: E402
import app.routers.curriculum as curriculum_router  # noqa: E402
import app.routers.maps as maps_router  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.user import User  # noqa: E402
from app.seed import seed_syllabus  # noqa: E402


get_settings.cache_clear()
engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def client(tmp_path: Path, monkeypatch):
    app_cache.reset_cache_client()
    temp_content = tmp_path / "content"
    shutil.copytree(curriculum_router.CONTENT_ROOT, temp_content)
    monkeypatch.setattr(curriculum_router, "CONTENT_ROOT", temp_content)
    if (temp_content / "maps").is_dir():
        monkeypatch.setattr(maps_router, "MAPS_ROOT", temp_content / "maps")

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
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app_cache.reset_cache_client()


def _login(client: TestClient, sub: str, email: str, name: str):
    claims = {
        "sub": sub,
        "email": email,
        "name": name,
        "email_verified": True,
        "firebase": {"sign_in_provider": "google.com"},
    }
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

    saved_token = res.cookies.get("session_token")
    assert saved_token

    logout_res = client.post("/auth/logout")
    assert logout_res.status_code == 200
    assert client.get("/auth/me").status_code == 401

    # Replaying the pre-logout cookie must also fail (server-side session_version bumped)
    client.cookies.set("session_token", saved_token)
    assert client.get("/auth/me").status_code == 401
    assert client.get("/lessons/history/1").status_code == 401


def test_admin_email_gets_admin_role(client: TestClient):
    res = _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    assert res.status_code == 200
    assert res.json()["user"]["role"] == "admin"
    assert res.json()["user"]["onboarding_completed"] is True


def test_subjects_and_lessons_open_when_lesson_json_exists(client: TestClient):
    subjects_res = client.get("/subjects")
    assert subjects_res.status_code == 200
    subjects = subjects_res.json()
    assert [s["slug"] for s in subjects] == ["history", "geography", "civics", "economics"]
    assert [s["lesson_count"] for s in subjects] == [10, 7, 5, 5]
    expected_history_available = sum(
        1
        for n in range(1, 11)
        if (curriculum_router.CONTENT_ROOT / "history" / f"{n:02d}" / "lesson.json").is_file()
    )
    assert subjects[0]["published_count"] == expected_history_available

    history_res = client.get("/subjects/history")
    assert history_res.status_code == 200
    history = history_res.json()
    assert history["color_token"] == "amber"
    assert history["lessons"][0]["title"] == "Outbreak of World War I and Its Aftermath"
    for idx, lesson in enumerate(history["lessons"], start=1):
        exists = (curriculum_router.CONTENT_ROOT / "history" / f"{idx:02d}" / "lesson.json").is_file()
        assert lesson["has_content"] is exists
        assert lesson["can_open"] is exists


def test_logged_in_student_can_open_lessons_1_and_2_without_verified_gate(client: TestClient):
    # Unauthenticated still rejected
    assert client.get("/lessons/history/1").status_code == 401
    assert client.get("/lessons/history/2").status_code == 401
    assert client.get("/lessons/history/1/images/p10_20640.png").status_code == 401

    # Even if lesson.json has verified=false, any logged-in student can study it
    l2_path = curriculum_router.CONTENT_ROOT / "history" / "02" / "lesson.json"
    l2_data = json.loads(l2_path.read_text(encoding="utf-8"))
    assert l2_data["verified"] is False

    _login(client, "firebase-student-1", "student@example.edu", "Student One")
    for lesson_path in sorted(curriculum_router.CONTENT_ROOT.glob("history/*/lesson.json")):
        num = int(lesson_path.parent.name)
        res = client.get(f"/lessons/history/{num}")
        assert res.status_code == 200
        payload = res.json()
        assert payload["number"] == num
        for sec in payload.get("sections", []):
            if sec.get("image"):
                img = client.get(f"/lessons/history/{num}/images/{sec['image']}")
                assert img.status_code == 200
                assert img.headers["content-type"].startswith("image/")
        for person in payload.get("people", []):
            if person.get("image"):
                img = client.get(f"/lessons/history/{num}/images/{person['image']}")
                assert img.status_code == 200
                assert img.headers["content-type"].startswith("image/")

    # Missing lesson returns 404
    assert client.get("/lessons/geography/1").status_code == 404
    assert client.get("/lessons/history/99").status_code == 404
    # Path traversal / non-image rejected
    assert client.get("/lessons/history/1/images/..%2Flesson.json").status_code in (400, 404)
    assert client.get("/lessons/history/1/images/lesson.json").status_code == 400


def test_students_cannot_call_admin_endpoints_and_old_review_routes_removed(client: TestClient):
    # Unauthenticated -> 401
    assert client.get("/admin/dashboard").status_code == 401
    assert client.get("/admin/students").status_code == 401
    assert client.get("/admin/students/1").status_code == 401

    # Logged-in student -> 403 on all read-only admin endpoints
    _login(client, "firebase-student-1", "student@example.edu", "Student One")
    assert client.get("/admin/dashboard").status_code == 403
    assert client.get("/admin/students").status_code == 403
    assert client.get("/admin/students/1").status_code == 403

    # Removed lesson review / edit / verify / block endpoints -> 404 even for admin
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    assert client.get("/admin/lessons").status_code == 404
    assert client.get("/admin/lessons/history/1").status_code == 404
    assert client.post("/admin/lessons/history/1/verify", json={"verified": True}).status_code == 404
    assert client.post("/admin/students/1/block", json={"blocked": True}).status_code == 404


def test_read_only_admin_dashboard_and_student_progress(client: TestClient):
    # Create an active student and an inactive (3+ days old) student
    s1 = _login(client, "firebase-stud-1", "kavya@example.edu", "Kavya S")
    s1_id = s1.json()["user"]["id"]
    client.patch("/auth/profile", json={"name": "Kavya S", "school": "Govt Girls HSS, Trichy"})
    # Complete all 33 sections and half of the flashcards -> learn_pct=100, remember_pct=50 -> total_pct=50
    for idx in range(33):
        client.post("/lessons/history/1/progress", json={"completed_section_index": idx})
    l1_words = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )["words"]
    for word_item in l1_words[: len(l1_words) // 2]:
        client.post("/lessons/history/1/progress", json={"completed_flashcard": word_item["word"]})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "section", "amount": 1, "item_key": "sec-0"})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "question", "amount": 4, "correct_count": 3, "item_keys": ["mcq-0", "mcq-1", "mcq-2", "mcq-3"], "item_correct": [True, True, True, False]})
    client.post("/tracking/activity", json={"subject": "history", "lesson_number": 1, "kind": "minutes", "amount": 12})

    s2 = _login(client, "firebase-stud-2", "arjun@example.edu", "Arjun K")
    s2_id = s2.json()["user"]["id"]
    client.patch("/auth/profile", json={"name": "Arjun K", "school": "GHSS Salem"})
    with TestingSessionLocal() as db:
        u2 = db.get(User, s2_id)
        u2.created_at = datetime.now(timezone.utc) - timedelta(days=4)
        db.commit()

    # Admin inspects dashboard and students
    _login(client, "firebase-admin-1", "admin@example.edu", "Teacher Admin")
    dash = client.get("/admin/dashboard").json()
    assert dash["total_students"] == 2
    assert dash["active_today"] == 1
    expected_available = len(list(curriculum_router.CONTENT_ROOT.glob("*/*/lesson.json")))
    assert dash["available_lessons"] == expected_available
    assert dash["inactive_3_plus_count"] == 1
    assert len(dash["hardest_lessons"]) == 1
    assert dash["hardest_lessons"][0]["accuracy_pct"] == 75

    students = client.get("/admin/students").json()
    assert len(students) == 2
    by_email = {row["email"]: row for row in students}
    assert by_email["kavya@example.edu"]["school"] == "Govt Girls HSS, Trichy"
    assert by_email["kavya@example.edu"]["today_minutes"] == 12
    assert by_email["kavya@example.edu"]["streak_days"] == 1
    assert by_email["kavya@example.edu"]["last_active_date"] is not None
    assert by_email["kavya@example.edu"]["inactive_3_plus_days"] is False
    assert by_email["arjun@example.edu"]["last_active_date"] is None
    assert by_email["arjun@example.edu"]["inactive_3_plus_days"] is True

    # Verify search (name, email, school) and inactive_only query filters on GET /admin/students
    by_name = client.get("/admin/students", params={"search": "KAVYA"}).json()
    assert [row["email"] for row in by_name] == ["kavya@example.edu"]
    by_school = client.get("/admin/students", params={"search": "salem"}).json()
    assert [row["email"] for row in by_school] == ["arjun@example.edu"]
    by_email_q = client.get("/admin/students", params={"search": "arjun@"}).json()
    assert [row["email"] for row in by_email_q] == ["arjun@example.edu"]
    inactive_only = client.get("/admin/students", params={"inactive_only": "true"}).json()
    assert [row["email"] for row in inactive_only] == ["arjun@example.edu"]
    combined = client.get("/admin/students", params={"search": "kavya", "inactive_only": "true"}).json()
    assert combined == []

    detail = client.get(f"/admin/students/{s1_id}").json()
    assert detail["lessons"][0]["learn_pct"] == 100
    assert detail["lessons"][0]["remember_pct"] == 50
    assert detail["lessons"][0]["total_pct"] == 50
    assert len(detail["recent_days"]) == 1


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
    _login(client, "firebase-stud-1", "student1@example.edu", "Student One")

    res1 = client.post("/lessons/history/1/progress", json={"completed_section_index": 32})
    assert res1.status_code == 200
    assert res1.json()["learn_pct"] == 3
    assert res1.json()["completed_sections"] == ["h1-sec-33"]

    res1_repeat = client.post("/lessons/history/1/progress", json={"completed_section_id": "h1-sec-33"})
    assert res1_repeat.status_code == 200
    assert res1_repeat.json()["learn_pct"] == 3

    res2 = client.post("/lessons/history/2/progress", json={"completed_section_index": 19})
    assert res2.status_code == 200
    assert res2.json()["learn_pct"] == 5
    assert res2.json()["completed_sections"] == ["sec-19"]


def test_same_question_not_counted_twice_in_a_day(client: TestClient):
    _login(client, "firebase-stud-1", "student1@example.edu", "Student One")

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


def test_browser_percentages_are_rejected(client: TestClient):
    _login(client, "firebase-stud-pct", "pct@example.edu", "Student Pct")

    for payload in [
        {"learn_pct": 100},
        {"remember_pct": 80},
        {"practice_pct": 90},
        {"write_pct": 100},
        {"total_pct": 100},
        {"completed_section_index": 0, "learn_pct": 100},
    ]:
        res = client.post("/lessons/history/1/progress", json=payload)
        assert res.status_code == 422

    lesson = client.get("/lessons/history/1").json()
    assert lesson["progress"]["learn_pct"] == 0
    assert lesson["progress"]["remember_pct"] == 0
    assert lesson["progress"]["practice_pct"] == 0
    assert lesson["progress"]["write_pct"] == 0
    assert lesson["progress"]["total_pct"] == 0


def test_flashcards_practice_written_persist_per_user_and_compute_pct(client: TestClient):
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    total_sections = len(l1["sections"])
    total_words = len(l1["words"])
    total_exercises = len(l1["mcq"]) + len(l1["fill"]) + len(l1["statements"]) + len(l1["match"])
    total_written = len(l1["written"])

    # Student A completes items across all 4 tabs
    _login(client, "firebase-stud-a", "studa@example.edu", "Student A")

    # Learn: 2 sections
    client.post("/lessons/history/1/progress", json={"completed_section_index": 0})
    client.post("/lessons/history/1/progress", json={"completed_section_index": 5})

    # Remember: 3 flashcards (+ invalid word rejected)
    assert client.post("/lessons/history/1/progress", json={"completed_flashcard": "NotARealTerm"}).status_code == 400
    for w in l1["words"][:3]:
        res = client.post("/lessons/history/1/progress", json={"completed_flashcard": w["word"]})
        assert res.status_code == 200

    # Practice: MCQ 0, Fill 0 draft (unchecked -> doesn't count), Fill 1 checked, Stmt 0, Match 0..1 checked
    client.post(
        "/lessons/history/1/progress",
        json={
            "practice_items": [
                {"kind": "mcq", "index": 0, "answer": l1["mcq"][0]["options"][0], "checked": True},
                {"kind": "fill", "index": 0, "answer": "189", "checked": False},
                {"kind": "fill", "index": 1, "answer": "Treaty of London", "checked": True},
                {"kind": "stmt", "index": 0, "answer": l1["statements"][0]["options"][0], "checked": True},
                {"kind": "match", "index": 0, "answer": l1["match"][0]["right"], "checked": True},
                {"kind": "match", "index": 1, "answer": l1["match"][1]["right"], "checked": True},
            ],
            "match_checked": True,
        },
    )

    # Written: too short to complete -> 400; saving draft without completing keeps write_pct=0
    assert (
        client.post(
            "/lessons/history/1/progress",
            json={"written_item": {"index": 0, "draft": "ab", "completed": True}},
        ).status_code
        == 400
    )
    draft_res = client.post(
        "/lessons/history/1/progress",
        json={"written_item": {"index": 0, "draft": "Work in progress draft"}},
    )
    assert draft_res.status_code == 200
    assert draft_res.json()["write_pct"] == 0

    # Complete question 1 with a real draft
    comp_res = client.post(
        "/lessons/history/1/progress",
        json={
            "written_item": {
                "index": 1,
                "draft": "European powers competed for colonies in Asia and Africa.",
                "revealed": True,
                "completed": True,
            }
        },
    )
    assert comp_res.status_code == 200

    # Verify backend-calculated percentages and full restoration after "refresh" (GET)
    restored = client.get("/lessons/history/1").json()["progress"]
    expected_learn = round((2 / total_sections) * 100)
    expected_remember = round((3 / total_words) * 100)
    # mcq(1) + fill checked(1) + stmt(1) + match checked with answers(2) = 5
    expected_practice = round((5 / total_exercises) * 100)
    expected_write = round((1 / total_written) * 100)
    expected_total = round(
        0.4 * expected_learn + 0.2 * expected_remember + 0.2 * expected_practice + 0.2 * expected_write
    )

    assert restored["learn_pct"] == expected_learn
    assert restored["remember_pct"] == expected_remember
    assert restored["practice_pct"] == expected_practice
    assert restored["write_pct"] == expected_write
    assert restored["total_pct"] == expected_total
    assert restored["completed_sections"] == ["h1-sec-01", "h1-sec-06"]
    assert restored["completed_flashcards"] == [w["id"] for w in l1["words"][:3]]
    assert restored["practice_state"]["mcq"] == {"0": l1["mcq"][0]["options"][0]}
    assert restored["practice_state"]["fill"] == {
        "0": {"text": "189", "checked": False},
        "1": {"text": "London", "checked": True}
        if False
        else {"text": "Treaty of London", "checked": True},
    }
    assert restored["practice_state"]["stmt"] == {"0": l1["statements"][0]["options"][0]}
    assert restored["practice_state"]["match"] == {
        "0": l1["match"][0]["right"],
        "1": l1["match"][1]["right"],
    }
    assert restored["practice_state"]["match_checked"] is True
    assert restored["practice_state"]["answers"]["h1-mcq-01"]["answer"] == l1["mcq"][0]["options"][0]
    assert restored["written_state"]["h1-w2-01"]["draft"] == "Work in progress draft"
    assert restored["written_state"]["h1-w2-01"]["completed"] is False
    assert restored["written_state"]["h1-w2-02"]["completed"] is True

    # Student B has completely isolated empty state
    _login(client, "firebase-stud-b", "studb@example.edu", "Student B")
    other = client.get("/lessons/history/1").json()["progress"]
    assert other["learn_pct"] == 0
    assert other["remember_pct"] == 0
    assert other["practice_pct"] == 0
    assert other["write_pct"] == 0
    assert other["total_pct"] == 0
    assert other["completed_sections"] == []
    assert other["completed_flashcards"] == []
    assert other["practice_state"] == {
        "answers": {},
        "need_again": [],
        "mcq": {},
        "fill": {},
        "stmt": {},
        "match": {},
        "match_checked": False,
    }
    assert other["written_state"] == {}


def test_lesson_1_id_progress_revision_map_timeline_and_three_stars(client: TestClient):
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    _login(client, "firebase-star-1", "star1@example.edu", "Star Student")

    # Star 1: complete all 33 sections by permanent id
    for sec in l1["sections"]:
        r = client.post("/lessons/history/1/progress", json={"completed_section_id": sec["id"]})
        assert r.status_code == 200
    prog = client.get("/lessons/history/1").json()["progress"]
    assert prog["learn_pct"] == 100
    assert prog["stars"] == 1
    assert prog["star_details"] == {"learn": True, "questions": False, "timeline_map": False}

    # Practice: answer all MCQ, Fill (with options), Statements, Match by ID; mark 1 Need again
    for i, q in enumerate(l1["mcq"]):
        client.post(
            "/lessons/history/1/progress",
            json={
                "practice_answer": {
                    "question_id": q["id"],
                    "kind": "mcq",
                    "answer": q["answer"],
                    "need_again": i == 0,
                }
            },
        )
    for q in l1["fill"]:
        client.post(
            "/lessons/history/1/progress",
            json={"practice_answer": {"question_id": q["id"], "kind": "fill", "answer": q["answer"]}},
        )
    for q in l1["statements"]:
        client.post(
            "/lessons/history/1/progress",
            json={"practice_answer": {"question_id": q["id"], "kind": "stmt", "answer": q["answer"]}},
        )
    for q in l1["match"]:
        client.post(
            "/lessons/history/1/progress",
            json={"practice_answer": {"question_id": q["id"], "kind": "match", "answer": q["right"]}},
        )

    # Written: mark first 2-mark as Need again, then all as Got it; complete 5-mark reveal+arrange+trick+Got it
    first_2m = l1["written"][0]
    client.post(
        "/lessons/history/1/progress",
        json={"written_progress": {"question_id": first_2m["id"], "revealed_point_id": first_2m["points"][0]["id"]}},
    )
    client.post(
        "/lessons/history/1/progress",
        json={"written_progress": {"question_id": first_2m["id"], "status": "need_again"}},
    )
    rev = client.get("/revision").json()
    rev_ids = {item["item_id"] for item in rev}
    assert l1["mcq"][0]["id"] in rev_ids
    assert first_2m["id"] in rev_ids

    # Resolve all written items as Got it -> Star 2 earned!
    for w in l1["written"]:
        for pt in w["points"]:
            client.post(
                "/lessons/history/1/progress",
                json={"written_progress": {"question_id": w["id"], "revealed_point_id": pt["id"]}},
            )
        client.post(
            "/lessons/history/1/progress",
            json={
                "written_progress": {
                    "question_id": w["id"],
                    "arranged": True if w["marks"] == 5 else None,
                    "trick_shown": True if w["marks"] == 5 else None,
                    "status": "got_it",
                }
            },
        )
    prog2 = client.get("/lessons/history/1").json()["progress"]
    assert prog2["practice_pct"] == 100
    assert prog2["write_pct"] == 100
    assert prog2["stars"] == 2
    assert prog2["star_details"]["questions"] is True

    # Timeline explored + ordered -> still 2 stars until map done on Lesson 1!
    client.post("/lessons/history/1/progress", json={"timeline_explored_id": l1["timeline"][0]["id"]})
    client.post("/lessons/history/1/progress", json={"timeline_order_done": True})
    assert client.get("/lessons/history/1").json()["progress"]["stars"] == 2

    # Check all 12 map locations -> 3 stars!
    for loc in l1["map"]["locations"]:
        client.post(
            "/lessons/history/1/progress",
            json={"map_check": {"location_id": loc["id"], "tapped_id": loc["id"]}},
        )
    prog3 = client.get("/lessons/history/1").json()["progress"]
    assert prog3["map_state"]["completed"] is True
    assert prog3["stars"] == 3
    assert prog3["star_details"] == {"learn": True, "questions": True, "timeline_map": True}

    # Verify non-penalisation on Lesson 2 (no map -> Timeline order alone earns Star 3!)
    _login(client, "firebase-star-2", "star2@example.edu", "Star Student 2")
    client.post("/lessons/history/2/progress", json={"timeline_order_done": True})
    l2_prog = client.get("/lessons/history/2").json()["progress"]
    assert l2_prog["star_details"]["timeline_map"] is True
    assert l2_prog["stars"] == 1


def test_migration_0006_migrates_old_index_progress_to_ids():
    import importlib.util

    mig_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0006_progress_by_id.py"
    )
    spec = importlib.util.spec_from_file_location("mig0006", mig_path)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)

    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    sec, cards, prac, writ = mod.migrate_progress_payloads(
        l1,
        json.dumps([0, 32]),
        json.dumps(["Monopoly", "Kultur"]),
        json.dumps(
            {
                "mcq": {"0": l1["mcq"][0]["answer"]},
                "fill": {"0": {"text": "1894", "checked": True}},
                "stmt": {"0": l1["statements"][0]["answer"]},
                "match": {"0": l1["match"][0]["right"]},
                "match_checked": True,
            }
        ),
        json.dumps({"0": {"draft": "Old draft", "revealed": True, "completed": True}}),
    )
    assert json.loads(sec) == ["h1-sec-01", "h1-sec-33"]
    assert json.loads(cards) == ["h1-word-01", "h1-word-05"]
    prac_obj = json.loads(prac)
    assert prac_obj["answers"]["h1-mcq-01"]["correct"] is True
    assert prac_obj["answers"]["h1-fill-01"]["answer"] == "1894"
    assert prac_obj["answers"]["h1-stmt-01"]["correct"] is True
    assert prac_obj["answers"]["h1-match-01"]["correct"] is True
    writ_obj = json.loads(writ)
    assert writ_obj["h1-w2-01"]["completed"] is True
    assert writ_obj["h1-w2-01"]["status"] == "got_it"
    assert writ_obj["h1-w2-01"]["draft"] == "Old draft"


def test_fill_accepted_lists_and_clean_student_notes():
    for lesson_path in sorted(curriculum_router.CONTENT_ROOT.glob("history/*/lesson.json")):
        data = json.loads(lesson_path.read_text(encoding="utf-8"))
        for fill_item in data.get("fill", []):
            if "accepted" in fill_item:
                assert isinstance(fill_item["accepted"], list)
                assert all(isinstance(ans, str) and ans.strip() for ans in fill_item["accepted"])
        for stmt in data.get("statements", []):
            assert "check: true" not in stmt.get("note", "").lower()


def test_points_first_try_retry_no_minus_home_test_and_four_maps(client: TestClient):
    _login(client, "firebase-pts-1", "points1@example.edu", "Points Student")
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )

    # First-try correct MCQ -> +10 points
    mcq0 = l1["mcq"][0]
    r1 = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq0["id"], "kind": "mcq", "answer": mcq0["answer"]}},
    )
    assert r1.status_code == 200
    assert r1.json()["points_delta"] == 10
    assert r1.json()["user_points"] == 10

    # Repeating the exact same MCQ -> +0 points (no farming)
    r1_repeat = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq0["id"], "kind": "mcq", "answer": mcq0["answer"]}},
    )
    assert r1_repeat.json()["points_delta"] == 0
    assert r1_repeat.json()["user_points"] == 10

    # Wrong MCQ -> 0 points (no minus), then retry right -> +5 points
    mcq1 = l1["mcq"][1]
    wrong_opt = next(opt for opt in mcq1["options"] if opt != mcq1["answer"])
    r_wrong = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq1["id"], "kind": "mcq", "answer": wrong_opt}},
    )
    assert r_wrong.json()["points_delta"] == 0
    assert r_wrong.json()["user_points"] == 10

    r_retry = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq1["id"], "kind": "mcq", "answer": mcq1["answer"]}},
    )
    assert r_retry.json()["points_delta"] == 5
    assert r_retry.json()["user_points"] == 15

    # 2-mark bowl + 5-mark steps + timeline match
    w2 = next(w for w in l1["written"] if w["marks"] == 2)
    r_bowl = client.post(
        "/lessons/history/1/progress",
        json={"two_mark_action": {"question_id": w2["id"], "mode": "bowl", "is_correct": True}},
    )
    assert r_bowl.status_code == 200
    assert r_bowl.json()["points_delta"] == 10

    w5 = next(w for w in l1["written"] if w["marks"] == 5)
    for step in ("studied", "match", "choose", "arrange"):
        rs = client.post(
            "/lessons/history/1/progress",
            json={"five_mark_action": {"question_id": w5["id"], "step": step, "is_correct": True}},
        )
        assert rs.status_code == 200

    # All 4 compulsory maps
    maps_res = client.get("/maps")
    assert maps_res.status_code == 200
    map_ids = [m["id"] for m in maps_res.json()]
    assert map_ids == ["world", "india_political", "india_rivers_lakes", "tamil_nadu"]

    tn_detail = client.get("/maps/tamil_nadu")
    assert tn_detail.status_code == 200
    tn_places = tn_detail.json()["places"]
    assert any(p["category"] == "sanctuary" for p in tn_places)

    first_tn = tn_places[0]["id"]
    map_hit = client.post(
        "/maps/tamil_nadu/check",
        json={"action": "test", "place_id": first_tn, "tapped_id": first_tn},
    )
    assert map_hit.status_code == 200
    assert map_hit.json()["correct"] is True
    assert map_hit.json()["points_delta"] == 10

    # Mixed lesson test
    test_paper = client.get("/test/history/1")
    assert test_paper.status_code == 200
    qs = test_paper.json()["questions"]
    assert len(qs) >= 5
    test_sub = client.post(
        "/test/history/1/submit",
        json={"answers": [{"id": qs[0]["id"], "answer": l1["mcq"][0]["answer"]}]},
    )
    assert test_sub.status_code == 200
    assert test_sub.json()["score"] >= 1
    assert test_sub.json()["points_delta"] == 10

    # Home endpoint
    home = client.get("/home")
    assert home.status_code == 200
    home_data = home.json()
    assert home_data["points"] == test_sub.json()["user_points"]
    assert home_data["streak_days"] >= 1
    assert len(home_data["today_tasks"]) == 3
    assert len(home_data["recently_studied"]) >= 1


def test_redis_caching_hit_and_invalidation(client: TestClient):
    class FakeRedis:
        def __init__(self):
            self.store: dict[str, str] = {}
            self.gets = 0
            self.sets = 0
            self.deletes = 0

        def ping(self):
            return True

        def get(self, key: str):
            self.gets += 1
            return self.store.get(key)

        def set(self, key: str, value: str, ex: int | None = None):
            self.sets += 1
            self.store[key] = value
            return True

        def delete(self, *keys: str):
            self.deletes += 1
            for k in keys:
                self.store.pop(k, None)
            return len(keys)

    fake = FakeRedis()
    app_cache.set_cache_client_for_tests(fake)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["redis"] == "connected"

    login_res = _login(client, "firebase-cache-1", "cache@example.edu", "Cache User")
    uid = login_res.json()["user"]["id"]

    # First /home populates cache
    h1 = client.get("/home")
    assert h1.status_code == 200
    assert h1.json()["points"] == 0
    assert f"home:{uid}" in fake.store

    # Second /home hits cache directly
    sets_before = fake.sets
    h2 = client.get("/home")
    assert h2.status_code == 200
    assert fake.sets == sets_before

    # Earning points via Lesson 1 progress invalidates home:{uid}
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    mcq0 = l1["mcq"][0]
    p_res = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq0["id"], "kind": "mcq", "answer": mcq0["answer"]}},
    )
    assert p_res.status_code == 200
    assert p_res.json()["points_delta"] == 10
    assert f"home:{uid}" not in fake.store

    # Next /home gets fresh 10 points from DB and re-caches
    h3 = client.get("/home")
    assert h3.status_code == 200
    assert h3.json()["points"] == 10
    assert f"home:{uid}" in fake.store

    # Same cache invalidation behavior for maps
    m1 = client.get("/maps")
    assert m1.status_code == 200
    assert f"maps:list:{uid}" in fake.store

    tn = client.get("/maps/tamil_nadu").json()
    first_place = tn["places"][0]["id"]
    client.post("/maps/tamil_nadu/check", json={"action": "test", "place_id": first_place, "tapped_id": first_place})
    assert f"maps:list:{uid}" not in fake.store
    assert "map:lookup:tamil_nadu" in fake.store
    assert f"map:userstate:{uid}" in fake.store

    # Random test with subject/topic selection + Redis test session answer key cache
    opts_res = client.get("/test/options")
    assert opts_res.status_code == 200
    assert any(s["slug"] == "history" for s in opts_res.json()["subjects"])

    start_res = client.post(
        "/test/start",
        json={"subject": "history", "lesson_numbers": [1], "kinds": ["mcq"], "count": 4},
    )
    assert start_res.status_code == 200
    test_payload = start_res.json()
    tid = test_payload["test_id"]
    assert f"test:session:{uid}:{tid}" in fake.store
    cached_session = json.loads(fake.store[f"test:session:{uid}:{tid}"])
    q0 = test_payload["questions"][0]
    ans0 = cached_session["answers"][q0["id"]]["answer"]

    sub_res = client.post(
        "/test/submit",
        json={"test_id": tid, "answers": [{"id": q0["id"], "answer": ans0}]},
    )
    assert sub_res.status_code == 200
    assert sub_res.json()["score"] >= 1
    assert sub_res.json()["points_delta"] >= 5

    app_cache.reset_cache_client()


def test_redis_circuit_breaker_l1_fallback_and_recovery(client: TestClient, monkeypatch):
    class FlakyRedis:
        def __init__(self):
            self.fail = True
            self.calls = 0
            self.store: dict[str, str] = {}

        def ping(self):
            self.calls += 1
            if self.fail:
                raise ConnectionError("NXDOMAIN / connection refused")
            return True

        def get(self, key: str):
            self.calls += 1
            if self.fail:
                raise ConnectionError("NXDOMAIN / connection refused")
            return self.store.get(key)

        def set(self, key: str, value: str, ex: int | None = None):
            self.calls += 1
            if self.fail:
                raise ConnectionError("NXDOMAIN / connection refused")
            self.store[key] = value
            return True

        def delete(self, *keys: str):
            self.calls += 1
            if self.fail:
                raise ConnectionError("NXDOMAIN / connection refused")
            for k in keys:
                self.store.pop(k, None)
            return len(keys)

    now = [1000.0]
    monkeypatch.setattr(app_cache.time, "monotonic", lambda: now[0])

    flaky = FlakyRedis()
    app_cache.set_cache_client_for_tests(flaky)

    # First call hits Redis once, fails, and trips the 60s circuit breaker
    health1 = client.get("/health")
    assert health1.status_code == 200
    assert health1.json()["redis"] == "unavailable"
    assert flaky.calls == 1

    # Subsequent calls during cooldown must NOT call Redis at all, and static L1 cache works
    _login(client, "firebase-cb-1", "cb@example.edu", "Circuit User")
    calls_after_login = flaky.calls
    assert calls_after_login == 1

    assert client.get("/health").json()["redis"] == "unavailable"
    assert client.get("/subjects").status_code == 200
    assert client.get("/subjects/history").status_code == 200
    assert client.get("/home").status_code == 200
    assert client.get("/maps").status_code == 200
    assert client.get("/maps/tamil_nadu").status_code == 200
    assert flaky.calls == 1  # Zero Redis attempts during 60s cooldown

    # Verify L1 RAM cache serves lesson & map JSON without re-reading disk
    with patch.object(Path, "read_text", side_effect=AssertionError("Should hit L1 cache")):
        assert client.get("/subjects").status_code == 200
        assert client.get("/maps/tamil_nadu").status_code == 200

    # Advance past 60s cooldown while Redis is still down: retries ONCE, then re-opens
    now[0] += 61.0
    assert client.get("/health").json()["redis"] == "unavailable"
    assert flaky.calls == 2
    assert client.get("/health").json()["redis"] == "unavailable"
    assert flaky.calls == 2

    # Advance past second 60s cooldown after Redis recovers -> circuit closes
    flaky.fail = False
    now[0] += 61.0
    assert client.get("/health").json()["redis"] == "connected"
    assert flaky.calls == 3


def test_auth_cache_hit_and_invalidation(client: TestClient):
    res = _login(client, "firebase-auth-cache", "authcache@example.edu", "Auth Cache User")
    uid = res.json()["user"]["id"]

    # First /auth/me populates L1 auth cache
    me1 = client.get("/auth/me")
    assert me1.status_code == 200
    assert me1.json()["user"]["name"] == "Auth Cache User"
    assert app_cache.l1_get(f"l1:auth:user:{uid}") is not app_cache._CACHE_MISS

    # Profile update invalidates auth cache immediately
    upd = client.patch("/auth/profile", json={"name": "Updated Name", "school": "GHSS Chennai"})
    assert upd.status_code == 200
    assert app_cache.l1_get(f"l1:auth:user:{uid}") is app_cache._CACHE_MISS

    me2 = client.get("/auth/me")
    assert me2.status_code == 200
    assert me2.json()["user"]["name"] == "Updated Name"

    # Points update invalidates auth cache immediately
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    mcq0 = l1["mcq"][0]
    p_res = client.post(
        "/lessons/history/1/progress",
        json={"practice_answer": {"question_id": mcq0["id"], "kind": "mcq", "answer": mcq0["answer"]}},
    )
    assert p_res.json()["user_points"] == 10
    assert client.get("/auth/me").json()["user"]["points"] == 10


def test_fresh_student_test_submit_no_500_and_unanswered_not_penalized(client: TestClient):
    # Regression test: brand new user with no DailySummary row submitting a multi-question test
    _login(client, "firebase-fresh-test", "freshtest@example.edu", "Fresh Tester")
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )

    # 1) Mixed lesson test submit on fresh user (submitting only 2 answers out of ~20 questions)
    paper = client.get("/test/history/1").json()
    q0 = paper["questions"][0]
    q1 = paper["questions"][1]
    q2 = paper["questions"][2]
    mcq0 = next(m for m in l1["mcq"] if m["id"] == q0["id"])
    mcq1 = next(m for m in l1["mcq"] if m["id"] == q1["id"])
    mcq2 = next(m for m in l1["mcq"] if m["id"] == q2["id"])
    wrong_opt1 = next(opt for opt in mcq1["options"] if opt != mcq1["answer"])

    sub1 = client.post(
        "/test/history/1/submit",
        json={
            "answers": [
                {"id": q0["id"], "answer": mcq0["answer"]},
                {"id": q1["id"], "answer": wrong_opt1},
            ]
        },
    )
    assert sub1.status_code == 200
    d1 = sub1.json()
    assert d1["score"] == 1
    assert d1["points_delta"] == 10
    assert d1["user_points"] == 10

    # DailySummary must count ONLY the 2 answered questions, NOT the unanswered ones
    today_summary = client.get("/tracking/today").json()
    assert today_summary["questions_answered"] == 2
    assert today_summary["questions_correct"] == 1

    # Retrying q1 gets +5, answering previously-skipped q2 still gets +10 (first try!), repeating q0 gets 0
    sub2 = client.post(
        "/test/history/1/submit",
        json={
            "answers": [
                {"id": q0["id"], "answer": mcq0["answer"]},
                {"id": q1["id"], "answer": mcq1["answer"]},
                {"id": q2["id"], "answer": mcq2["answer"]},
            ]
        },
    )
    assert sub2.status_code == 200
    d2 = sub2.json()
    assert d2["points_delta"] == 15
    assert d2["user_points"] == 25

    # 2) Random test submit on a second fresh user with duplicate lesson_numbers deduplicated
    _login(client, "firebase-fresh-rand", "freshrand@example.edu", "Fresh Random")
    start = client.post(
        "/test/start",
        json={"subject": "history", "lesson_numbers": [1, 1], "kinds": ["mcq"], "count": 5},
    )
    assert start.status_code == 200
    rpaper = start.json()
    ids = [q["id"] for q in rpaper["questions"]]
    assert len(ids) == len(set(ids))
    mcq_by_id = {f"history:1:{m['id']}": m for m in l1["mcq"]}
    for q in rpaper["questions"]:
        assert q["correct_answer"] == mcq_by_id[q["id"]]["answer"]
        assert q["explanation"] == mcq_by_id[q["id"]].get("explanation", "")
        assert q["accepted"] == []

    # Also verify fill questions in /test/start include correct_answer, accepted, and explanation
    fill_start = client.post(
        "/test/start",
        json={"subject": "history", "lesson_numbers": [1], "kinds": ["fill"], "count": 10},
    )
    assert fill_start.status_code == 200
    fill_qs = fill_start.json()["questions"]
    assert len(fill_qs) > 0
    assert any(q["correct_answer"] for q in fill_qs)
    fill_with_accepted = next((f for f in l1["fill"] if f.get("accepted")), None)
    if fill_with_accepted is not None:
        match_q = next(q for q in fill_qs if q["id"] == f"history:1:{fill_with_accepted['id']}")
        assert match_q["accepted"] == fill_with_accepted["accepted"]
        assert match_q["explanation"] == fill_with_accepted.get("explanation", "")

    ans_lookup = {f"history:1:{m['id']}": m["answer"] for m in l1["mcq"]}
    rsub = client.post(
        "/test/submit",
        json={
            "test_id": rpaper["test_id"],
            "answers": [
                {"id": ids[0], "answer": ans_lookup[ids[0]]},
                {"id": ids[1], "answer": ans_lookup[ids[1]]},
            ],
        },
    )
    assert rsub.status_code == 200
    assert rsub.json()["points_delta"] == 20
    assert client.get("/tracking/today").json()["questions_answered"] == 2


def test_fill_server_side_grading_and_tracking_streak_preservation(client: TestClient):
    _login(client, "firebase-sec-1", "sec1@example.edu", "Security Student")
    l1 = json.loads(
        (curriculum_router.CONTENT_ROOT / "history" / "01" / "lesson.json").read_text(encoding="utf-8")
    )
    fill0 = l1["fill"][0]
    wrong_fill = next(opt for opt in fill0["options"] if opt != fill0["answer"])

    # Spoofed is_correct=True on a wrong fill answer must NOT award points
    spoof = client.post(
        "/lessons/history/1/progress",
        json={
            "practice_answer": {
                "question_id": fill0["id"],
                "kind": "fill",
                "answer": wrong_fill,
                "is_correct": True,
            }
        },
    )
    assert spoof.status_code == 200
    assert spoof.json()["points_delta"] == 0
    assert spoof.json()["practice_state"]["answers"][fill0["id"]]["correct"] is False

    # Answer 2 more questions -> 3 questions today qualifies streak
    for q in l1["mcq"][:2]:
        client.post(
            "/lessons/history/1/progress",
            json={"practice_answer": {"question_id": q["id"], "kind": "mcq", "answer": q["answer"]}},
        )
    assert client.get("/tracking/today").json()["streak_qualified"] is True

    # Posting minutes via /tracking/activity must preserve streak_qualified=True
    tr = client.post(
        "/tracking/activity",
        json={"subject": "history", "lesson_number": 1, "kind": "minutes", "amount": 2},
    )
    assert tr.status_code == 200
    assert tr.json()["streak_qualified"] is True
    assert tr.json()["minutes_spent"] == 2
