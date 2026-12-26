from pydantic import BaseModel


class LessonSummaryOut(BaseModel):
    id: int
    lesson_number: int
    slug: str
    title: str
    is_published: bool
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
