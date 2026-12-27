from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class LessonSummaryOut(BaseModel):
    id: int
    lesson_number: int
    slug: str
    title: str
    is_published: bool
    has_content: bool = False
    can_open: bool = False
    has_map: bool
    learn_pct: int = 0
    remember_pct: int = 0
    practice_pct: int = 0
    write_pct: int = 0
    total_pct: int = 0


class SubjectOut(BaseModel):
    id: int
    slug: str
    name: str
    color_token: str
    display_order: int
    lesson_count: int
    published_count: int
    completion_pct: int


class SubjectDetailOut(SubjectOut):
    lessons: list[LessonSummaryOut]


class PracticeFillEntryOut(BaseModel):
    text: str
    checked: bool


class PracticeStateOut(BaseModel):
    mcq: dict[str, str] = Field(default_factory=dict)
    fill: dict[str, PracticeFillEntryOut] = Field(default_factory=dict)
    stmt: dict[str, str] = Field(default_factory=dict)
    match: dict[str, str] = Field(default_factory=dict)
    match_checked: bool = False


class WrittenItemStateOut(BaseModel):
    draft: str = ""
    revealed: bool = False
    completed: bool = False


class PracticeItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["mcq", "fill", "stmt", "match"]
    index: int = Field(ge=0)
    answer: str = Field(default="", max_length=2000)
    checked: bool = True


class WrittenItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    index: int = Field(ge=0)
    draft: str | None = Field(default=None, max_length=10000)
    revealed: bool | None = None
    completed: bool | None = None


class LessonProgressUpdate(BaseModel):
    """Only accepts concrete study actions; percentages are computed strictly on the server."""

    model_config = ConfigDict(extra="forbid")

    completed_section_index: int | None = Field(default=None, ge=0)
    completed_flashcard: str | None = Field(default=None, min_length=1, max_length=255)
    practice_items: list[PracticeItemUpdate] | None = Field(default=None, max_length=100)
    match_checked: bool | None = None
    written_item: WrittenItemUpdate | None = None


class LessonProgressOut(BaseModel):
    lesson_id: int
    learn_pct: int
    remember_pct: int
    practice_pct: int
    write_pct: int
    total_pct: int
    completed_sections: list[int] = Field(default_factory=list)
    completed_flashcards: list[str] = Field(default_factory=list)
    practice_state: PracticeStateOut = Field(default_factory=PracticeStateOut)
    written_state: dict[str, WrittenItemStateOut] = Field(default_factory=dict)
