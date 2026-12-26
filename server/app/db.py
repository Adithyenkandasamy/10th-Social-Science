from __future__ import annotations

import json
from typing import Any

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS device_progress (
    device_id TEXT PRIMARY KEY,
    nickname TEXT NOT NULL DEFAULT '',
    progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""


class Database:
    """PostgreSQL storage for student device progress."""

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
