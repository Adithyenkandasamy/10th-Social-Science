from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class StarDetailsOut(BaseModel):
    learn: bool = False
    questions: bool = False
    timeline_map: bool = False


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
    stars: int = 0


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


class PracticeAnswerEntryOut(BaseModel):
    answer: str = ""
    correct: bool = False
    attempts: int = 1


class PracticeStateOut(BaseModel):
    answers: dict[str, PracticeAnswerEntryOut] = Field(default_factory=dict)
    need_again: list[str] = Field(default_factory=list)
    mcq: dict[str, str] = Field(default_factory=dict)
    fill: dict[str, PracticeFillEntryOut] = Field(default_factory=dict)
    stmt: dict[str, str] = Field(default_factory=dict)
    match: dict[str, str] = Field(default_factory=dict)
    match_checked: bool = False


class WrittenItemStateOut(BaseModel):
    revealed_points: list[str] = Field(default_factory=list)
    arranged: bool = False
    trick_shown: bool = False
    status: Literal["got_it", "need_again"] | None = None
    completed: bool = False
    draft: str = ""
    revealed: bool = False


class TwoMarkStateOut(BaseModel):
    flashcards_known: list[str] = Field(default_factory=list)
    bowl_solved: list[str] = Field(default_factory=list)
    bowl_attempts: dict[str, int] = Field(default_factory=dict)


class FiveMarkStateOut(BaseModel):
    studied_ids: list[str] = Field(default_factory=list)
    match_done: list[str] = Field(default_factory=list)
    choose_done: list[str] = Field(default_factory=list)
    arrange_done: list[str] = Field(default_factory=list)
    attempts: dict[str, int] = Field(default_factory=dict)


class RememberStateOut(BaseModel):
    timeline_explored: list[str] = Field(default_factory=list)
    timeline_match_done: bool = False
    timeline_order_done: bool = False
    timeline_attempts: dict[str, int] = Field(default_factory=dict)


class MapStateOut(BaseModel):
    checked_ids: list[str] = Field(default_factory=list)
    correct_ids: list[str] = Field(default_factory=list)
    attempts: dict[str, int] = Field(default_factory=dict)
    completed: bool = False


class PracticeAnswerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=100)
    kind: Literal["mcq", "fill", "stmt", "match"]
    answer: str = Field(default="", max_length=2000)
    is_correct: bool | None = None
    need_again: bool | None = None


class PracticeItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["mcq", "fill", "stmt", "match"]
    index: int = Field(ge=0)
    answer: str = Field(default="", max_length=2000)
    checked: bool = True


class WrittenProgressUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=100)
    revealed_point_id: str | None = Field(default=None, max_length=100)
    arranged: bool | None = None
    trick_shown: bool | None = None
    status: Literal["got_it", "need_again"] | None = None


class WrittenItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    index: int = Field(ge=0)
    draft: str | None = Field(default=None, max_length=10000)
    revealed: bool | None = None
    completed: bool | None = None


class TwoMarkActionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=100)
    mode: Literal["flashcard", "bowl"]
    is_correct: bool = True


class FiveMarkActionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=100)
    step: Literal["studied", "match", "choose", "arrange"]
    is_correct: bool = True


class MapCheckUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    location_id: str = Field(min_length=1, max_length=100)
    tapped_id: str = Field(min_length=1, max_length=100)


class NeedAgainUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_id: str = Field(min_length=1, max_length=100)
    need_again: bool


class LessonProgressUpdate(BaseModel):
    """Only accepts concrete study actions by ID; percentages, points, and stars are computed server-side."""

    model_config = ConfigDict(extra="forbid")

    completed_section_id: str | None = Field(default=None, min_length=1, max_length=100)
    completed_section_index: int | None = Field(default=None, ge=0)
    completed_flashcard_id: str | None = Field(default=None, min_length=1, max_length=255)
    completed_flashcard: str | None = Field(default=None, min_length=1, max_length=255)
    one_mark_studied: bool | None = None
    practice_answer: PracticeAnswerUpdate | None = None
    practice_items: list[PracticeItemUpdate] | None = Field(default=None, max_length=100)
    match_checked: bool | None = None
    written_progress: WrittenProgressUpdate | None = None
    written_item: WrittenItemUpdate | None = None
    two_mark_action: TwoMarkActionUpdate | None = None
    five_mark_action: FiveMarkActionUpdate | None = None
    timeline_explored_id: str | None = Field(default=None, min_length=1, max_length=100)
    timeline_match_done: bool | None = None
    timeline_match_correct: bool | None = None
    timeline_order_done: bool | None = None
    timeline_order_correct: bool | None = None
    map_check: MapCheckUpdate | None = None
    need_again_update: NeedAgainUpdate | None = None


class LessonProgressOut(BaseModel):
    lesson_id: int
    learn_pct: int
    remember_pct: int
    practice_pct: int
    write_pct: int
    total_pct: int
    stars: int = 0
    star_details: StarDetailsOut = Field(default_factory=StarDetailsOut)
    completed_sections: list[str] = Field(default_factory=list)
    completed_flashcards: list[str] = Field(default_factory=list)
    one_mark_studied: bool = False
    practice_state: PracticeStateOut = Field(default_factory=PracticeStateOut)
    written_state: dict[str, WrittenItemStateOut] = Field(default_factory=dict)
    two_mark_state: TwoMarkStateOut = Field(default_factory=TwoMarkStateOut)
    five_mark_state: FiveMarkStateOut = Field(default_factory=FiveMarkStateOut)
    remember_state: RememberStateOut = Field(default_factory=RememberStateOut)
    map_state: MapStateOut = Field(default_factory=MapStateOut)
    revision_items: list[str] = Field(default_factory=list)
    points_awarded: dict[str, int] = Field(default_factory=dict)
    points_delta: int = 0
    user_points: int = 0


class RevisionItemOut(BaseModel):
    subject: str
    subject_name: str
    lesson_number: int
    lesson_title: str
    item_id: str
    item_type: Literal["practice", "written"]
    label: str


class HomeTaskOut(BaseModel):
    id: str
    title: str
    done: bool
    progress_text: str


class HomeRecentLessonOut(BaseModel):
    subject: str
    subject_name: str
    lesson_number: int
    title: str
    total_pct: int
    stars: int


class HomeOut(BaseModel):
    points: int
    streak_days: int
    active_dates: list[str]
    today_minutes: int
    today_sections: int
    today_questions: int
    today_tasks: list[HomeTaskOut]
    recently_studied: list[HomeRecentLessonOut]
    subjects: list[SubjectOut]


class TestQuestionOut(BaseModel):
    id: str
    kind: Literal["mcq", "fill", "stmt", "match", "timeline"]
    prompt: str
    items: list[str] = Field(default_factory=list)
    options: list[str]
    page: int = 0
    correct_answer: str = ""
    accepted: list[str] = Field(default_factory=list)
    explanation: str = ""


class TestOptionLessonOut(BaseModel):
    lesson_number: int
    title: str
    question_count: int
    kinds: list[str] = Field(default_factory=list)


class TestOptionSubjectOut(BaseModel):
    slug: str
    name: str
    lessons: list[TestOptionLessonOut]


class TestOptionsOut(BaseModel):
    subjects: list[TestOptionSubjectOut]


class TestStartRequest(BaseModel):
    subject: str = "history"
    lesson_numbers: list[int] = Field(default_factory=list)
    kinds: list[str] = Field(default_factory=list)
    count: int = Field(default=10, ge=1, le=30)


class TestPaperOut(BaseModel):
    test_id: str = ""
    subject: str
    lesson_number: int
    lesson_title: str
    questions: list[TestQuestionOut]


class TestAnswerSubmission(BaseModel):
    id: str
    answer: str


class TestSubmitRequest(BaseModel):
    test_id: str | None = None
    answers: list[TestAnswerSubmission]


class TestQuestionResultOut(BaseModel):
    id: str
    prompt: str
    chosen: str
    correct_answer: str
    is_correct: bool
    explanation: str = ""
    points_earned: int = 0


class TestSubmitResultOut(BaseModel):
    score: int
    total: int
    pct: int
    points_delta: int
    user_points: int
    results: list[TestQuestionResultOut]
