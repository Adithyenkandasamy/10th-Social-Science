from datetime import date
from typing import Literal
from pydantic import BaseModel, Field


class ActivityCreateRequest(BaseModel):
    subject: str | None = Field(default=None, max_length=50)
    lesson_number: int | None = Field(default=None, ge=1, le=20)
    kind: Literal["minutes", "section", "question"]
    amount: int = Field(default=1, ge=1, le=60)
    correct_count: int = Field(default=0, ge=0, le=60)
    item_key: str | None = Field(default=None, max_length=100)
    item_keys: list[str] | None = Field(default=None, max_length=60)
    item_correct: list[bool] | None = Field(default=None, max_length=60)


class DailySummaryOut(BaseModel):
    study_date: date
    minutes_spent: int
    sections_completed: int
    questions_answered: int
    questions_correct: int
    score_pct: int | None
    streak_qualified: bool
    streak_days: int
    active_dates: list[str]
