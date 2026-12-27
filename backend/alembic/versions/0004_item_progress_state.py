"""Add completed_flashcards, practice_state, and written_state to lesson_progress

Revision ID: 0004_item_progress_state
Revises: 0003_sections_and_keys
Create Date: 2026-12-27

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_item_progress_state"
down_revision: Union[str, None] = "0003_sections_and_keys"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "lesson_progress",
        sa.Column("completed_flashcards", sa.Text(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("practice_state", sa.Text(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("written_state", sa.Text(), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_column("lesson_progress", "written_state")
    op.drop_column("lesson_progress", "practice_state")
    op.drop_column("lesson_progress", "completed_flashcards")
