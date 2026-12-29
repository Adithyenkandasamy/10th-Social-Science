"""Add points, one/two/five mark mode state, and global map progress

Revision ID: 0007_points_and_maps
Revises: 0006_progress_by_id
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0007_points_and_maps"
down_revision: Union[str, None] = "0006_progress_by_id"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("points", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "users",
        sa.Column("global_map_state", sa.Text(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("points_awarded", sa.Text(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("one_mark_studied", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("two_mark_state", sa.Text(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("five_mark_state", sa.Text(), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_column("lesson_progress", "five_mark_state")
    op.drop_column("lesson_progress", "two_mark_state")
    op.drop_column("lesson_progress", "one_mark_studied")
    op.drop_column("lesson_progress", "points_awarded")
    op.drop_column("users", "global_map_state")
    op.drop_column("users", "points")
