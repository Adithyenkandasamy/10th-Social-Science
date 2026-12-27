from pydantic import BaseModel, Field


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


class LessonProgressUpdate(BaseModel):
    learn_pct: int | None = Field(default=None, ge=0, le=100)
    completed_section_index: int | None = Field(default=None, ge=0)
    remember_pct: int | None = Field(default=None, ge=0, le=100)
    practice_pct: int | None = Field(default=None, ge=0, le=100)
    write_pct: int | None = Field(default=None, ge=0, le=100)


class LessonProgressOut(BaseModel):
    lesson_id: int
    learn_pct: int
    remember_pct: int
    practice_pct: int
    write_pct: int
    total_pct: int
    completed_sections: list[int] = Field(default_factory=list)
