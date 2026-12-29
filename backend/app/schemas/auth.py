from datetime import datetime
from pydantic import BaseModel, Field, field_validator


class GoogleLoginRequest(BaseModel):
    id_token: str = Field(..., min_length=10)


class ProfileUpdateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    school: str = Field(..., min_length=1, max_length=200)

    @field_validator("name", "school")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    school: str | None
    role: str
    onboarding_completed: bool
    points: int = 0
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    user: UserOut
