"""Add completed_sections to lesson_progress and item_key to activity_log

Revision ID: 0003_progress_sections_and_activity_keys
Revises: 0002_activity_and_completion
Create Date: 2026-12-27

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_sections_and_keys"
down_revision: Union[str, None] = "0002_activity_and_completion"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "lesson_progress",
        sa.Column("completed_sections", sa.Text(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "activity_log",
        sa.Column("item_key", sa.String(length=100), nullable=True),
    )
    op.create_index("ix_activity_log_item_key", "activity_log", ["item_key"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_activity_log_item_key", table_name="activity_log")
    op.drop_column("activity_log", "item_key")
    op.drop_column("lesson_progress", "completed_sections")
