"""Phase 3: Google OAuth identity and student onboarding fields on users."""

from __future__ import annotations

from alembic import op

revision = "0002_google_onboarding"
down_revision = "0001_phase1_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS school_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS standard TEXT NOT NULL DEFAULT '10';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS medium TEXT NOT NULL DEFAULT 'en';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE users DROP COLUMN IF EXISTS updated_at;
        ALTER TABLE users DROP COLUMN IF EXISTS onboarding_completed;
        ALTER TABLE users DROP COLUMN IF EXISTS medium;
        ALTER TABLE users DROP COLUMN IF EXISTS standard;
        ALTER TABLE users DROP COLUMN IF EXISTS school_name;
        ALTER TABLE users DROP COLUMN IF EXISTS google_sub;
        """
    )
