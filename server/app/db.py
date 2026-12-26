from __future__ import annotations

import json
from typing import Any

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_progress (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    streak INTEGER NOT NULL DEFAULT 0,
    last_study_date TEXT NOT NULL DEFAULT '',
    progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_progress (
    device_id TEXT PRIMARY KEY,
    nickname TEXT NOT NULL DEFAULT '',
    progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""


class Database:
    """PostgreSQL storage for users, student progress, and streaks."""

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

    async def get_user_by_username(self, username: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT id, username, display_name, password_hash, role FROM users WHERE username = %s",
                    (username.lower().strip(),),
                )
                return await cur.fetchone()

    async def get_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT id, username, display_name, role FROM users WHERE id = %s",
                    (user_id,),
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
                    RETURNING id, username, display_name, role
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
                INSERT INTO users (username, display_name, password_hash, role)
                VALUES (%s, 'Admin', %s, 'admin')
                ON CONFLICT (username)
                DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin'
                """,
                (clean_username, password_hash),
            )

    async def get_user_progress(self, user_id: int) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT streak, last_study_date, progress_json, updated_at FROM user_progress WHERE user_id = %s",
                    (user_id,),
                )
                row = await cur.fetchone()
                if not row:
                    return {"streak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None}
                return {
                    "streak": row["streak"],
                    "lastStudyDate": row["last_study_date"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
                }

    async def upsert_user_progress(
        self, user_id: int, streak: int, last_study_date: str, progress: dict[str, Any]
    ) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        async with self._pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    """
                    INSERT INTO user_progress (user_id, streak, last_study_date, progress_json, updated_at)
                    VALUES (%s, %s, %s, %s::jsonb, NOW())
                    ON CONFLICT (user_id)
                    DO UPDATE SET
                        streak = EXCLUDED.streak,
                        last_study_date = EXCLUDED.last_study_date,
                        progress_json = EXCLUDED.progress_json,
                        updated_at = NOW()
                    RETURNING streak, last_study_date, progress_json, updated_at
                    """,
                    (user_id, streak, last_study_date, json.dumps(progress)),
                )
                row = await cur.fetchone()
                if not row:
                    return None
                return {
                    "streak": row["streak"],
                    "lastStudyDate": row["last_study_date"],
                    "progress": row["progress_json"],
                    "updatedAt": row["updated_at"].isoformat(),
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
