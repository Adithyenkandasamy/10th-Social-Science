from __future__ import annotations

import asyncio

from app.auth import hash_password
from app.config import Settings
from app.db import Database


async def seed_admin() -> None:
    """Connect to PostgreSQL and create or update the admin user from server/.env."""
    settings = Settings()
    if not settings.database_url.strip():
        raise RuntimeError("DATABASE_URL is empty in server/.env")
    if not settings.admin_username.strip() or not settings.admin_password.strip():
        raise RuntimeError("ADMIN_USERNAME and ADMIN_PASSWORD must be set in server/.env")

    db = Database(settings.database_url)
    await db.connect()
    try:
        await db.ensure_admin(settings.admin_username, hash_password(settings.admin_password))
        print(f"Seeded admin user '{settings.admin_username.lower().strip()}' successfully.")
    finally:
        await db.close()


if __name__ == "__main__":
    asyncio.run(seed_admin())
