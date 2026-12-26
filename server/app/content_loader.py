from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

CHAPTER_ID_PATTERN = re.compile(r"^[a-z0-9-]+$")


@dataclass(frozen=True)
class ChapterItem:
    """Resolved textbook item from a chapter JSON file."""

    chapter_id: str
    chapter_title: str
    item_id: str
    kind: str
    source_text: str
    fallback_text: str


class ChapterNotFoundError(FileNotFoundError):
    """Raised when a chapter JSON file does not exist or its ID is invalid."""


class ItemNotFoundError(KeyError):
    """Raised when an item ID does not exist inside a chapter JSON file."""


def _format_question(item: dict[str, Any]) -> tuple[str, str]:
    q_text = str(item.get("q", "")).strip()
    answer = str(item.get("answer", "")).strip()
    key_points = item.get("keyPoints") or []
    hint = str(item.get("hint", "")).strip()
    note = str(item.get("note", "")).strip()

    source_parts = [f"Question: {q_text}"]
    if answer:
        source_parts.append(f"Answer: {answer}")
    if key_points:
        points = "; ".join(str(p).strip() for p in key_points if str(p).strip())
        if points:
            source_parts.append(f"Key points: {points}")
    if hint:
        source_parts.append(f"Hint: {hint}")

    fallback_parts = []
    if note:
        fallback_parts.append(note)
    if answer:
        fallback_parts.append(f"Answer: {answer}")
    elif key_points:
        fallback_parts.append("Key points: " + "; ".join(str(p).strip() for p in key_points if str(p).strip()))
    elif hint:
        fallback_parts.append(f"Hint: {hint}")

    fallback = " ".join(fallback_parts).strip() or q_text
    return "\n".join(source_parts), fallback


def load_chapter_item(content_dir: Path, chapter_id: str, item_id: str) -> ChapterItem:
    """Load a specific item from a chapter JSON file on disk."""
    if not CHAPTER_ID_PATTERN.match(chapter_id):
        raise ChapterNotFoundError(f"Invalid chapterId: {chapter_id}")

    chapter_path = (content_dir / f"{chapter_id}.json").resolve()
    if content_dir.resolve() not in chapter_path.parents or not chapter_path.is_file():
        raise ChapterNotFoundError(f"Chapter not found: {chapter_id}")

    data = json.loads(chapter_path.read_text(encoding="utf-8"))
    chapter_title = str(data.get("title", chapter_id)).strip()

    for note in data.get("notes", []):
        if note.get("id") == item_id:
            text = str(note.get("text", "")).strip()
            return ChapterItem(
                chapter_id=chapter_id,
                chapter_title=chapter_title,
                item_id=item_id,
                kind="note",
                source_text=text,
                fallback_text=text,
            )

    for question in data.get("questions", []):
        if question.get("id") == item_id:
            source_text, fallback_text = _format_question(question)
            return ChapterItem(
                chapter_id=chapter_id,
                chapter_title=chapter_title,
                item_id=item_id,
                kind="question",
                source_text=source_text,
                fallback_text=fallback_text,
            )

    for event in data.get("events", []):
        if event.get("id") == item_id:
            date = str(event.get("date", "")).strip()
            text = str(event.get("text", "")).strip()
            trick = str(event.get("trick", "")).strip()
            combined = f"{date}: {text}" if date else text
            fallback = f"{combined} ({trick})" if trick else combined
            return ChapterItem(
                chapter_id=chapter_id,
                chapter_title=chapter_title,
                item_id=item_id,
                kind="event",
                source_text=combined,
                fallback_text=fallback,
            )

    for word in data.get("words", []):
        if word.get("id") == item_id or word.get("word") == item_id:
            term = str(word.get("word", "")).strip()
            meaning = str(word.get("meaning", "")).strip()
            combined = f"{term}: {meaning}" if term else meaning
            return ChapterItem(
                chapter_id=chapter_id,
                chapter_title=chapter_title,
                item_id=item_id,
                kind="word",
                source_text=combined,
                fallback_text=combined,
            )

    raise ItemNotFoundError(f"Item '{item_id}' not found in chapter '{chapter_id}'")
