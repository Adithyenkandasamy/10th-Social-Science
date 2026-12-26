from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

CHAPTER_ID_PATTERN = re.compile(r"^[a-z0-9-]+$")
VALID_STATUSES = {"draft", "in_review", "approved", "published", "archived"}


class ChapterNotFoundError(FileNotFoundError):
    """Raised when a chapter JSON file does not exist or its ID is invalid."""


def list_chapters(content_dir: Path, include_unpublished: bool = False) -> list[dict[str, Any]]:
    """Return metadata summaries for chapter JSON files in content_dir."""
    if not content_dir.is_dir():
        return []

    summaries: list[dict[str, Any]] = []
    for path in sorted(content_dir.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        status = str(data.get("status", "draft"))
        if not include_unpublished and status != "published":
            continue
        summaries.append(
            {
                "id": str(data.get("id", path.stem)),
                "subject": str(data.get("subject", "")),
                "title": str(data.get("title", path.stem)),
                "status": status,
                "reviewed": bool(data.get("reviewed", False)),
                "counts": {
                    "notes": len(data.get("notes", [])),
                    "words": len(data.get("words", [])),
                    "events": len(data.get("events", [])),
                    "questions": len(data.get("questions", [])),
                    "matches": len(data.get("matches", [])),
                },
            }
        )
    return summaries


def load_chapter(
    content_dir: Path, chapter_id: str, include_unpublished: bool = False
) -> dict[str, Any]:
    """Load a full chapter JSON object by its ID."""
    if not CHAPTER_ID_PATTERN.match(chapter_id):
        raise ChapterNotFoundError(f"Invalid chapterId: {chapter_id}")

    chapter_path = (content_dir / f"{chapter_id}.json").resolve()
    if content_dir.resolve() not in chapter_path.parents or not chapter_path.is_file():
        raise ChapterNotFoundError(f"Chapter not found: {chapter_id}")

    data = json.loads(chapter_path.read_text(encoding="utf-8"))
    if not include_unpublished and str(data.get("status", "draft")) != "published":
        raise ChapterNotFoundError(f"Chapter is not published yet: {chapter_id}")
    return data


def update_chapter_status(
    content_dir: Path, chapter_id: str, status: str, reviewed: bool | None = None
) -> dict[str, Any]:
    """Update publish status in the chapter JSON file (never auto-marks reviewed)."""
    if status not in VALID_STATUSES:
        raise ValueError(f"Invalid status '{status}'.")
    data = load_chapter(content_dir, chapter_id, include_unpublished=True)
    data["status"] = status
    if reviewed is not None:
        data["reviewed"] = reviewed

    chapter_path = (content_dir / f"{chapter_id}.json").resolve()
    chapter_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {
        "id": data.get("id", chapter_id),
        "title": data.get("title", chapter_id),
        "status": data["status"],
        "reviewed": bool(data.get("reviewed", False)),
    }
