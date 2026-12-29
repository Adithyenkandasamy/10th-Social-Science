from typing import Literal
from pydantic import BaseModel, Field


class MapPlaceOut(BaseModel):
    id: str
    name: str
    category: str
    lessons: list[str] = Field(default_factory=list)
    lat: float
    lon: float
    x: float
    y: float
    fact: str = ""
    page: int = 0


class MapSummaryOut(BaseModel):
    id: str
    title: str
    subtitle: str
    source: str
    place_count: int
    learned_count: int = 0
    tested_count: int = 0


class MapProgressOut(BaseModel):
    learned_ids: list[str] = Field(default_factory=list)
    correct_ids: list[str] = Field(default_factory=list)
    attempts: dict[str, int] = Field(default_factory=dict)


class MapDetailOut(BaseModel):
    id: str
    title: str
    subtitle: str
    source: str
    viewBox: dict[str, int]
    bounds: dict[str, float]
    places: list[MapPlaceOut]
    progress: MapProgressOut = Field(default_factory=MapProgressOut)


class MapCheckRequest(BaseModel):
    action: Literal["learn", "test"]
    place_id: str = Field(min_length=1, max_length=120)
    tapped_id: str | None = Field(default=None, max_length=120)


class MapCheckResponse(BaseModel):
    map_id: str
    action: str
    place_id: str
    tapped_id: str | None = None
    correct: bool = False
    points_delta: int = 0
    user_points: int = 0
    progress: MapProgressOut
