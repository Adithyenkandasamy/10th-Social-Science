"""Add session_version to users for server-side logout invalidation

Revision ID: 0005_user_session_version
Revises: 0004_item_progress_state
Create Date: 2026-12-28

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_user_session_version"
down_revision: Union[str, None] = "0004_item_progress_state"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("session_version", sa.Integer(), nullable=False, server_default="1"),
    )


def downgrade() -> None:
    op.drop_column("users", "session_version")
