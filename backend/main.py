import json
import os
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel, Field
from sqlalchemy import ForeignKey, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

load_dotenv()
CLIENT_ID = os.environ["GOOGLE_CLIENT_ID"]
SECRET = os.environ["JWT_SECRET"]
ADMIN = os.getenv("ADMIN_EMAIL", "").lower()
IST = ZoneInfo("Asia/Kolkata")
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./dev.db"))


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    school: Mapped[str] = mapped_column(default="")


class Activity(Base):
    __tablename__ = "activity_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    day: Mapped[str] = mapped_column(index=True)
    lesson: Mapped[str]
    kind: Mapped[str]
    amount: Mapped[int]


Base.metadata.create_all(engine)
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def db():
    with Session(engine) as session:
        yield session


def current_user(request: Request, s: Session = Depends(db)) -> User:
    try:
        data = jwt.decode(request.cookies.get("session", ""), SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Please log in")
    user = s.get(User, int(data["sub"]))
    if not user:
        raise HTTPException(401, "Please log in")
    return user


def public(u: User):
    return {"name": u.name, "email": u.email, "school": u.school, "admin": u.email == ADMIN}


class Login(BaseModel):
    credential: str


class Profile(BaseModel):
    school: str = Field(min_length=2, max_length=120)


class Done(BaseModel):
    lesson: str = Field(max_length=60)
    kind: Literal["minutes", "section", "question"]
    amount: int = Field(ge=1, le=10)


@app.post("/auth/google")
def google_login(body: Login, response: Response, s: Session = Depends(db)):
    try:
        info = id_token.verify_oauth2_token(body.credential, google_requests.Request(), CLIENT_ID)
    except ValueError:
        raise HTTPException(401, "Google sign-in failed")
    if not info.get("email_verified"):
        raise HTTPException(401, "Email not verified")
    email = info["email"].lower()
    user = s.scalar(select(User).where(User.email == email))
    if not user:
        user = User(email=email, name=info.get("name", "Student"))
        s.add(user)
        s.commit()
    token = jwt.encode(
        {"sub": str(user.id), "exp": datetime.now(timezone.utc) + timedelta(days=7)}, SECRET, "HS256")
    response.set_cookie("session", token, httponly=True, samesite="lax",
                        secure=os.getenv("COOKIE_SECURE") == "true", max_age=7 * 86400)
    return public(user)


@app.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie("session")
    return {"ok": True}


@app.get("/auth/me")
def me(user: User = Depends(current_user)):
    return public(user)


@app.put("/auth/profile")
def profile(body: Profile, user: User = Depends(current_user), s: Session = Depends(db)):
    user = s.merge(user)
    user.school = body.school
    s.commit()
    return public(user)


@app.post("/tracking/activity")
def track(body: Done, user: User = Depends(current_user), s: Session = Depends(db)):
    s.add(Activity(user_id=user.id, day=datetime.now(IST).date().isoformat(), **body.model_dump()))
    s.commit()
    return {"ok": True}


@app.get("/tracking/days")
def days(user: User = Depends(current_user), s: Session = Depends(db)):
    result = {}
    for a in s.scalars(select(Activity).where(Activity.user_id == user.id)):
        day = result.setdefault(a.day, {"minutes": 0, "section": 0, "question": 0})
        day[a.kind] += a.amount
    return result


@app.get("/content/{subject}/{number}")
def content(subject: Literal["history", "geography", "civics", "economics"], number: int,
            user: User = Depends(current_user)):
    path = Path(__file__).parent.parent / "content" / subject / f"{number:02d}" / "lesson.json"
    if not path.is_file():
        raise HTTPException(404, "This lesson is not added yet")
    data = json.loads(path.read_text(encoding="utf-8"))
    if not data.get("verified") and user.email != ADMIN:
        raise HTTPException(404, "This lesson is not verified yet")
    return data


@app.get("/admin/students")
def students(user: User = Depends(current_user), s: Session = Depends(db)):
    if user.email != ADMIN:
        raise HTTPException(403, "Admin only")
    return [public(u) for u in s.scalars(select(User))]
