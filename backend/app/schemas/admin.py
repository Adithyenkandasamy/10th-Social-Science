from pydantic import BaseModel, Field


class AdminSectionItem(BaseModel):
    title: str = Field(..., min_length=1)
    bullets: list[str] = Field(default_factory=list)
    note: str | None = None
    image: str | None = None
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminWordItem(BaseModel):
    word: str = Field(..., min_length=1)
    meaning: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminPersonItem(BaseModel):
    name: str = Field(..., min_length=1)
    role: str = Field(..., min_length=1)
    image: str | None = None
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminTimelineItem(BaseModel):
    year: str = Field(..., min_length=1)
    event: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminMcqItem(BaseModel):
    q: str = Field(..., min_length=1)
    options: list[str] = Field(..., min_length=2)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminFillItem(BaseModel):
    q: str = Field(..., min_length=1)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminStatementItem(BaseModel):
    q: str = Field(..., min_length=1)
    items: list[str] = Field(default_factory=list)
    options: list[str] = Field(..., min_length=2)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminMatchItem(BaseModel):
    left: str = Field(..., min_length=1)
    right: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminWrittenItem(BaseModel):
    q: str = Field(..., min_length=1)
    marks: int = Field(..., ge=1, le=10)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminLessonUpdateRequest(BaseModel):
    title: str = Field(..., min_length=1)
    sections: list[AdminSectionItem]
    words: list[AdminWordItem]
    people: list[AdminPersonItem]
    timeline: list[AdminTimelineItem]
    mcq: list[AdminMcqItem]
    fill: list[AdminFillItem]
    statements: list[AdminStatementItem]
    match: list[AdminMatchItem]
    written: list[AdminWrittenItem]


class AdminVerifyRequest(BaseModel):
    verified: bool


class AdminLessonListItem(BaseModel):
    subject: str
    subject_name: str
    number: int
    title: str
    verified: bool
    sections_count: int
    check_count: int
    notes_count: int
    page_range: dict[str, int] | None = None
