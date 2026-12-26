"""Phase 2: Student login_code, hashed PIN, 5-try lockout, and parent consent."""

from __future__ import annotations

from alembic import op

revision = "0003_student_pin_accounts"
down_revision = "0002_google_onboarding"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users ADD COLUMN IF NOT EXISTS login_code TEXT UNIQUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT NOT NULL DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_pin_attempts INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_at TIMESTAMPTZ;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE users DROP COLUMN IF EXISTS parent_consent_at;
        ALTER TABLE users DROP COLUMN IF EXISTS parent_consent;
        ALTER TABLE users DROP COLUMN IF EXISTS locked_until;
        ALTER TABLE users DROP COLUMN IF EXISTS failed_pin_attempts;
        ALTER TABLE users DROP COLUMN IF EXISTS pin_hash;
        ALTER TABLE users DROP COLUMN IF EXISTS login_code;
        """
    )
