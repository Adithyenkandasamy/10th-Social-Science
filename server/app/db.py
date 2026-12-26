from __future__ import annotations

import json
import secrets
import string
from typing import Any

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

DEFAULT_BADGES = [
    ("first-step", "First Step", "Started learning your first chapter.", "notes_1"),
    ("flashcard-finisher", "Flashcard Finisher", "Mastered at least 5 flashcards.", "flashcards_5"),
    ("quiz-starter", "Quiz Starter", "Answered 5 practice questions correctly.", "mcq_5"),
    ("map-explorer", "Map Explorer", "Completed a map locating activity.", "map_done"),
    ("timeline-pro", "Timeline Pro", "Completed a timeline ordering activity.", "timeline_done"),
    ("consistent-learner", "Consistent Learner", "Reached a 3-day study streak.", "streak_3"),
    ("7-day-learner", "7-Day Learner", "Reached a 7-day study streak.", "streak_7"),
]

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    google_sub TEXT UNIQUE,
    school_name TEXT NOT NULL DEFAULT '',
    standard TEXT NOT NULL DEFAULT '10',
    medium TEXT NOT NULL DEFAULT 'en',
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    login_code TEXT UNIQUE,
    pin_hash TEXT NOT NULL DEFAULT '',
    failed_pin_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    parent_consent BOOLEAN NOT NULL DEFAULT FALSE,
    parent_consent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS school_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS standard TEXT NOT NULL DEFAULT '10';
ALTER TABLE users ADD COLUMN IF NOT EXISTS medium TEXT NOT NULL DEFAULT 'en';
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_code TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_pin_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS classes (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    section TEXT NOT NULL DEFAULT '',
    join_code TEXT UNIQUE NOT NULL,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_memberships (
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (class_id, student_id)
);

CREATE TABLE IF NOT EXISTS user_progress (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    streak INTEGER NOT NULL DEFAULT 0,
    longest_streak INTEGER NOT NULL DEFAULT 0,
    last_study_date TEXT NOT NULL DEFAULT '',
    progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS longest_streak INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS attempts (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL DEFAULT 'social-science',
    chapter_id TEXT NOT NULL,
    activity TEXT NOT NULL,
    question_id TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignments (
    id SERIAL PRIMARY KEY,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL DEFAULT 'social-science',
    chapter_id TEXT NOT NULL,
    activity TEXT NOT NULL DEFAULT 'all',
    due_date TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS badges (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    rule_key TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_badges (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge_id TEXT NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, badge_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL DEFAULT '',
    meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_progress (
    device_id TEXT PRIMARY KEY,
    nickname TEXT NOT NULL DEFAULT '',
    progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""


def _generate_join_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(6))


class Database:
    """PostgreSQL storage for Phase 1 users, classes, progress, attempts, badges, and audit logs."""

    def __init__(self, database_url: str) -> None:
        self.database_url = database_url
        self._pool: AsyncConnectionPool | None = None

    async def connect(self) -> None:
        if not self.database_url.strip():
            return
        self._pool = AsyncConnectionPool(
            conninfo=self.database_url,
            min_size=1,
            max_size=5,
            open=False,
        )
        await self._pool.open(wait=True)
        async with self._pool.connection() as conn:
            await conn.execute(SCHEMA_SQL)
            for badge_id, title, desc, rule_key in DEFAULT_BADGES:
                await conn.execute(
                    """
                    INSERT INTO badges (id, title, description, rule_key)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (badge_id, title, desc, rule_key),
                )

    async def close(self) -> None:
        if self._pool is not None:
            await self._pool.close()
            self._pool = None

    async def ping(self) -> str:
        if self._pool is None:
            return "disabled"
        try:
            async with self._pool.connection() as conn:
                await conn.execute("SELECT 1")
            return "connected"
        except Exception:
            return "error"

    async def log_audit(
        self, actor_id: int | None, action: str, target_type: str, target_id: str = "", meta: dict[str, Any] | None = None
    ) -> None:
        if self._pool is None:
            return
        async with self._pool.connection() as conn:
            await conn.execute(
                """
                INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta_json)
                VALUES (%s, %s, %s, %s, %s::jsonb)
                """,
                (actor_id, action, target_type, target_id, json.dumps(meta or {})),
            )

    async def get_user_by_username(self, username: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT id, username, display_name, password_hash, role, is_active,
                           google_sub, school_name, standard, medium, onboarding_completed
                    FROM users WHERE username = %s
                    """,
                    (username.lower().strip(),),
                )
                return await cur.fetchone()

    async def get_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT id, username, display_name, role, is_active,
                           google_sub, school_name, standard, medium, onboarding_completed
                    FROM users WHERE id = %s
                    """,
                    (user_id,),
                )
                return await cur.fetchone()

    async def get_user_by_login_code(self, login_code: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT id, username, display_name, role, is_active,
                           google_sub, school_name, standard, medium, onboarding_completed,
                           login_code, pin_hash, failed_pin_attempts, locked_until, parent_consent
                    FROM users WHERE UPPER(login_code) = %s
                    """,
                    (login_code.strip().upper(),),
                )
                return await cur.fetchone()

    async def create_student_with_pin(
        self,
        login_code: str,
        display_name: str,
        school_name: str,
        pin_hash: str,
        parent_consent: bool,
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        clean_code = login_code.strip().upper()
        username = f"stu_{clean_code.lower()}"
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO users (
                        username, display_name, password_hash, role, is_active,
                        school_name, standard, medium, onboarding_completed,
                        login_code, pin_hash, parent_consent, parent_consent_at
                    )
                    VALUES (
                        %s, %s, '', 'student', TRUE,
                        %s, '10', 'en', TRUE,
                        %s, %s, %s, CASE WHEN %s THEN NOW() ELSE NULL END
                    )
                    RETURNING id, username, display_name, role, is_active,
                              school_name, standard, medium, onboarding_completed,
                              login_code, parent_consent
                    """,
                    (
                        username,
                        display_name.strip(),
                        school_name.strip() or "Not added yet",
                        clean_code,
                        pin_hash,
                        parent_consent,
                        parent_consent,
                    ),
                )
                return await cur.fetchone()

    async def record_pin_failure(self, user_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    UPDATE users
                    SET failed_pin_attempts = failed_pin_attempts + 1,
                        locked_until = CASE
                            WHEN failed_pin_attempts + 1 >= 5 THEN NOW() + INTERVAL '15 minutes'
                            ELSE locked_until
                        END,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING failed_pin_attempts, locked_until
                    """,
                    (user_id,),
                )
                return await cur.fetchone()

    async def clear_pin_failures(self, user_id: int) -> None:
        if self._pool is None:
            return
        async with self._pool.connection() as conn:
            await conn.execute(
                "UPDATE users SET failed_pin_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = %s",
                (user_id,),
            )

    async def reset_student_pin(self, user_id: int, pin_hash: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    UPDATE users
                    SET pin_hash = %s,
                        failed_pin_attempts = 0,
                        locked_until = NULL,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, username, display_name, login_code, parent_consent, is_active
                    """,
                    (pin_hash, user_id),
                )
                return await cur.fetchone()

    async def update_parent_consent(self, user_id: int, consent: bool) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    UPDATE users
                    SET parent_consent = %s,
                        parent_consent_at = CASE WHEN %s THEN NOW() ELSE NULL END,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, username, display_name, login_code, parent_consent, is_active
                    """,
                    (consent, consent, user_id),
                )
                return await cur.fetchone()

    async def get_or_create_google_user(self, google_sub: str, default_name: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT id, username, display_name, role, is_active,
                           google_sub, school_name, standard, medium, onboarding_completed
                    FROM users WHERE google_sub = %s
                    """,
                    (google_sub,),
                )
                existing = await cur.fetchone()
                if existing is not None:
                    return existing

                username = f"g_{google_sub[:20]}"
                await cur.execute(
                    """
                    INSERT INTO users (username, display_name, password_hash, role, google_sub, standard, medium, onboarding_completed)
                    VALUES (%s, %s, '', 'student', %s, '10', 'en', FALSE)
                    ON CONFLICT (google_sub) DO UPDATE SET updated_at = NOW()
                    RETURNING id, username, display_name, role, is_active,
                              google_sub, school_name, standard, medium, onboarding_completed
                    """,
                    (username, default_name.strip() or "Student", google_sub),
                )
                return await cur.fetchone()

    async def complete_student_onboarding(
        self, user_id: int, display_name: str, school_name: str
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    UPDATE users
                    SET display_name = %s,
                        school_name = %s,
                        standard = '10',
                        medium = 'en',
                        onboarding_completed = TRUE,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, username, display_name, role, is_active,
                              google_sub, school_name, standard, medium, onboarding_completed
                    """,
                    (display_name.strip(), school_name.strip() or "Not added yet", user_id),
                )
                return await cur.fetchone()

    async def create_user(
        self, username: str, display_name: str, password_hash: str, role: str = "student"
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        clean_username = username.lower().strip()
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO users (username, display_name, password_hash, role)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id, username, display_name, role, is_active
                    """,
                    (clean_username, display_name.strip(), password_hash, role),
                )
                return await cur.fetchone()

    async def ensure_admin(self, username: str, password_hash: str) -> None:
        if self._pool is None or not username.strip():
            return
        clean_username = username.lower().strip()
        async with self._pool.connection() as conn:
            await conn.execute(
                """
                INSERT INTO users (username, display_name, password_hash, role, is_active)
                VALUES (%s, 'Admin', %s, 'admin', TRUE)
                ON CONFLICT (username)
                DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', is_active = TRUE
                """,
                (clean_username, password_hash),
            )

    async def get_user_progress(self, user_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT streak, longest_streak, last_study_date, progress_json, updated_at FROM user_progress WHERE user_id = %s",
                    (user_id,),
                )
                row = await cur.fetchone()
                if not row:
                    return {"streak": 0, "longestStreak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None}
                return {
                    "streak": row["streak"],
                    "longestStreak": row["longest_streak"],
                    "lastStudyDate": row["last_study_date"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
                }

    async def upsert_user_progress(
        self, user_id: int, streak: int, longest_streak: int, last_study_date: str, progress: dict[str, Any]
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO user_progress (user_id, streak, longest_streak, last_study_date, progress_json, updated_at)
                    VALUES (%s, %s, GREATEST(%s, %s), %s, %s::jsonb, NOW())
                    ON CONFLICT (user_id)
                    DO UPDATE SET
                        streak = EXCLUDED.streak,
                        longest_streak = GREATEST(user_progress.longest_streak, EXCLUDED.longest_streak, EXCLUDED.streak),
                        last_study_date = EXCLUDED.last_study_date,
                        progress_json = EXCLUDED.progress_json,
                        updated_at = NOW()
                    RETURNING streak, longest_streak, last_study_date, progress_json, updated_at
                    """,
                    (user_id, streak, streak, longest_streak, last_study_date, json.dumps(progress)),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "streak": row["streak"],
                    "longestStreak": row["longest_streak"],
                    "lastStudyDate": row["last_study_date"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
                }

    async def record_attempt(
        self, student_id: int, subject: str, chapter_id: str, activity: str, question_id: str, is_correct: bool, score: int
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO attempts (student_id, subject, chapter_id, activity, question_id, is_correct, score)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, student_id, subject, chapter_id, activity, question_id, is_correct, score, created_at
                    """,
                    (student_id, subject, chapter_id, activity, question_id, is_correct, score),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "id": row["id"],
                    "chapterId": row["chapter_id"],
                    "activity": row["activity"],
                    "questionId": row["question_id"],
                    "isCorrect": row["is_correct"],
                    "score": row["score"],
                    "createdAt": row["created_at"].isoformat(),
                }

    async def sync_badges_for_user(self, user_id: int, earned_badge_ids: list[str]) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            for badge_id in earned_badge_ids:
                await conn.execute(
                    """
                    INSERT INTO user_badges (user_id, badge_id)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id, badge_id) DO NOTHING
                    """,
                    (user_id, badge_id),
                )
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT b.id, b.title, b.description, ub.earned_at
                    FROM badges b
                    LEFT JOIN user_badges ub ON ub.badge_id = b.id AND ub.user_id = %s
                    ORDER BY b.id ASC
                    """,
                    (user_id,),
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": row["id"],
                        "title": row["title"],
                        "description": row["description"],
                        "earnedAt": row["earned_at"].isoformat() if row["earned_at"] else None,
                    }
                    for row in rows
                ]

    async def create_class(self, teacher_id: int, name: str, section: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        code = _generate_join_code()
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO classes (name, section, join_code, teacher_id)
                    VALUES (%s, %s, %s, %s)
                    RETURNING id, name, section, join_code, teacher_id, created_at
                    """,
                    (name.strip(), section.strip(), code, teacher_id),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "id": row["id"],
                    "name": row["name"],
                    "section": row["section"],
                    "joinCode": row["join_code"],
                    "teacherId": row["teacher_id"],
                    "createdAt": row["created_at"].isoformat(),
                }

    async def list_teacher_classes(self, teacher_id: int) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT c.id, c.name, c.section, c.join_code, COUNT(m.student_id) AS student_count
                    FROM classes c
                    LEFT JOIN class_memberships m ON m.class_id = c.id
                    WHERE c.teacher_id = %s
                    GROUP BY c.id
                    ORDER BY c.id DESC
                    """,
                    (teacher_id,),
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": row["id"],
                        "name": row["name"],
                        "section": row["section"],
                        "joinCode": row["join_code"],
                        "studentCount": row["student_count"],
                    }
                    for row in rows
                ]

    async def join_class_by_code(self, student_id: int, join_code: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT id, name, section, join_code FROM classes WHERE join_code = %s",
                    (join_code.strip().upper(),),
                )
                cls = await cur.fetchone()
                if not cls:
                    return None
                await cur.execute(
                    """
                    INSERT INTO class_memberships (class_id, student_id)
                    VALUES (%s, %s)
                    ON CONFLICT (class_id, student_id) DO NOTHING
                    """,
                    (cls["id"], student_id),
                )
                return {"id": cls["id"], "name": cls["name"], "section": cls["section"], "joinCode": cls["join_code"]}

    async def create_assignment(
        self, class_id: int, teacher_id: int, subject: str, chapter_id: str, activity: str, due_date: str
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO assignments (class_id, teacher_id, subject, chapter_id, activity, due_date)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id, class_id, subject, chapter_id, activity, due_date, created_at
                    """,
                    (class_id, teacher_id, subject, chapter_id, activity, due_date),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "id": row["id"],
                    "classId": row["class_id"],
                    "subject": row["subject"],
                    "chapterId": row["chapter_id"],
                    "activity": row["activity"],
                    "dueDate": row["due_date"],
                    "createdAt": row["created_at"].isoformat(),
                }

    async def get_student_assignments(self, student_id: int) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT a.id, c.name AS class_name, c.section, a.subject, a.chapter_id, a.activity, a.due_date
                    FROM assignments a
                    JOIN class_memberships m ON m.class_id = a.class_id
                    JOIN classes c ON c.id = a.class_id
                    WHERE m.student_id = %s
                    ORDER BY a.id DESC
                    """,
                    (student_id,),
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": row["id"],
                        "className": row["class_name"],
                        "section": row["section"],
                        "subject": row["subject"],
                        "chapterId": row["chapter_id"],
                        "activity": row["activity"],
                        "dueDate": row["due_date"],
                    }
                    for row in rows
                ]

    async def get_teacher_class_overview(self, teacher_id: int, class_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT id, name, section, join_code FROM classes WHERE id = %s AND teacher_id = %s",
                    (class_id, teacher_id),
                )
                cls = await cur.fetchone()
                if not cls:
                    return None

                await cur.execute(
                    """
                    SELECT
                        u.id,
                        u.username,
                        u.display_name,
                        COALESCE(p.streak, 0) AS streak,
                        COALESCE(p.last_study_date, '') AS last_study_date,
                        COALESCE(p.progress_json, '{}'::jsonb) AS progress_json
                    FROM class_memberships m
                    JOIN users u ON u.id = m.student_id
                    LEFT JOIN user_progress p ON p.user_id = u.id
                    WHERE m.class_id = %s
                    ORDER BY u.display_name ASC
                    """,
                    (class_id,),
                )
                students = await cur.fetchall()

                await cur.execute(
                    "SELECT id, chapter_id, activity, due_date FROM assignments WHERE class_id = %s ORDER BY id DESC",
                    (class_id,),
                )
                assignments = await cur.fetchall()

                return {
                    "class": {
                        "id": cls["id"],
                        "name": cls["name"],
                        "section": cls["section"],
                        "joinCode": cls["join_code"],
                    },
                    "students": [
                        {
                            "id": s["id"],
                            "username": s["username"],
                            "displayName": s["display_name"],
                            "streak": s["streak"],
                            "lastStudyDate": s["last_study_date"],
                            "progress": s["progress_json"],
                        }
                        for s in students
                    ],
                    "assignments": [
                        {
                            "id": a["id"],
                            "chapterId": a["chapter_id"],
                            "activity": a["activity"],
                            "dueDate": a["due_date"],
                        }
                        for a in assignments
                    ],
                }

    async def list_student_streaks(self) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT
                        u.id,
                        u.username,
                        u.display_name,
                        COALESCE(p.streak, 0) AS streak,
                        COALESCE(p.last_study_date, '') AS last_study_date,
                        COALESCE(p.progress_json, '{}'::jsonb) AS progress_json,
                        p.updated_at
                    FROM users u
                    LEFT JOIN user_progress p ON p.user_id = u.id
                    WHERE u.role = 'student'
                    ORDER BY COALESCE(p.streak, 0) DESC, p.updated_at DESC NULLS LAST, u.id ASC
                    """
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": row["id"],
                        "username": row["username"],
                        "displayName": row["display_name"],
                        "streak": row["streak"],
                        "lastStudyDate": row["last_study_date"],
                        "progress": row["progress_json"],
                        "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else None,
                    }
                    for row in rows
                ]

    async def admin_list_users(self) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT id, username, display_name, role, is_active,
                           login_code, parent_consent, failed_pin_attempts, locked_until, created_at
                    FROM users ORDER BY id ASC
                    """
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": r["id"],
                        "username": r["username"],
                        "displayName": r["display_name"],
                        "role": r["role"],
                        "isActive": r["is_active"],
                        "loginCode": r["login_code"],
                        "parentConsent": bool(r["parent_consent"]),
                        "failedPinAttempts": r["failed_pin_attempts"],
                        "lockedUntil": r["locked_until"].isoformat() if r["locked_until"] else None,
                        "createdAt": r["created_at"].isoformat(),
                    }
                    for r in rows
                ]

    async def admin_update_user(self, user_id: int, is_active: bool | None, role: str | None) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    UPDATE users
                    SET is_active = COALESCE(%s, is_active),
                        role = COALESCE(%s, role)
                    WHERE id = %s
                    RETURNING id, username, display_name, role, is_active
                    """,
                    (is_active, role, user_id),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "id": row["id"],
                    "username": row["username"],
                    "displayName": row["display_name"],
                    "role": row["role"],
                    "isActive": row["is_active"],
                }

    async def admin_list_classes(self) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT c.id, c.name, c.section, c.join_code, u.display_name AS teacher_name, COUNT(m.student_id) AS student_count
                    FROM classes c
                    JOIN users u ON u.id = c.teacher_id
                    LEFT JOIN class_memberships m ON m.class_id = c.id
                    GROUP BY c.id, u.display_name
                    ORDER BY c.id DESC
                    """
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": r["id"],
                        "name": r["name"],
                        "section": r["section"],
                        "joinCode": r["join_code"],
                        "teacherName": r["teacher_name"],
                        "studentCount": r["student_count"],
                    }
                    for r in rows
                ]

    async def admin_list_audit_logs(self, limit: int = 30) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    SELECT l.id, u.username AS actor_username, l.action, l.target_type, l.target_id, l.meta_json, l.created_at
                    FROM audit_logs l
                    LEFT JOIN users u ON u.id = l.actor_id
                    ORDER BY l.id DESC
                    LIMIT %s
                    """,
                    (limit,),
                )
                rows = await cur.fetchall()
                return [
                    {
                        "id": r["id"],
                        "actor": r["actor_username"] or "system",
                        "action": r["action"],
                        "targetType": r["target_type"],
                        "targetId": r["target_id"],
                        "meta": r["meta_json"],
                        "createdAt": r["created_at"].isoformat(),
                    }
                    for r in rows
                ]

    async def get_progress(self, device_id: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT device_id, nickname, progress_json, updated_at FROM device_progress WHERE device_id = %s",
                    (device_id,),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "deviceId": row["device_id"],
                    "nickname": row["nickname"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
                }

    async def upsert_progress(
        self, device_id: str, nickname: str, progress: dict[str, Any]
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO device_progress (device_id, nickname, progress_json, updated_at)
                    VALUES (%s, %s, %s::jsonb, NOW())
                    ON CONFLICT (device_id)
                    DO UPDATE SET
                        nickname = EXCLUDED.nickname,
                        progress_json = EXCLUDED.progress_json,
                        updated_at = NOW()
                    RETURNING device_id, nickname, progress_json, updated_at
                    """,
                    (device_id, nickname, json.dumps(progress)),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "deviceId": row["device_id"],
                    "nickname": row["nickname"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
                }
