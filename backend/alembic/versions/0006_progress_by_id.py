"""Add remember_state, map_state and migrate old index-based progress to permanent IDs

Revision ID: 0006_progress_by_id
Revises: 0005_user_session_version
Create Date: 2026-12-28

"""
import json
from pathlib import Path
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0006_progress_by_id"
down_revision: Union[str, None] = "0005_user_session_version"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CONTENT_ROOT = Path(__file__).resolve().parents[3] / "content"


def _item_id(prefix: str, item: dict, idx: int) -> str:
    if isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"]:
        return item["id"]
    return f"{prefix}-{idx}"


def migrate_progress_payloads(
    lesson_data: dict | None,
    raw_sections: str | None,
    raw_flashcards: str | None,
    raw_practice: str | None,
    raw_written: str | None,
) -> tuple[str, str, str, str]:
    """Convert legacy integer/index-keyed progress JSON strings to permanent item IDs."""
    data = lesson_data or {}

    # 1. Sections
    sec_list = data.get("sections", [])
    sec_ids: list[str] = []
    seen_sec: set[str] = set()
    try:
        parsed_sec = json.loads(raw_sections or "[]")
    except (json.JSONDecodeError, TypeError):
        parsed_sec = []
    if isinstance(parsed_sec, list):
        for entry in parsed_sec:
            sid: str | None = None
            if isinstance(entry, int) and 0 <= entry < len(sec_list):
                sid = _item_id("sec", sec_list[entry], entry)
            elif isinstance(entry, int) and entry >= 0:
                sid = f"sec-{entry}"
            elif isinstance(entry, str) and entry:
                sid = entry
            if sid and sid not in seen_sec:
                seen_sec.add(sid)
                sec_ids.append(sid)

    # 2. Flashcards
    words_list = data.get("words", [])
    word_to_id = {
        w["word"].strip().lower(): _item_id("word", w, idx)
        for idx, w in enumerate(words_list)
        if isinstance(w, dict) and w.get("word")
    }
    valid_word_ids = {_item_id("word", w, idx) for idx, w in enumerate(words_list)}
    card_ids: list[str] = []
    seen_cards: set[str] = set()
    try:
        parsed_cards = json.loads(raw_flashcards or "[]")
    except (json.JSONDecodeError, TypeError):
        parsed_cards = []
    if isinstance(parsed_cards, list):
        for entry in parsed_cards:
            if not isinstance(entry, str) or not entry:
                continue
            cid = entry if entry in valid_word_ids else word_to_id.get(entry.strip().lower(), entry)
            if cid not in seen_cards:
                seen_cards.add(cid)
                card_ids.append(cid)

    # 3. Practice
    try:
        parsed_practice = json.loads(raw_practice or "{}")
    except (json.JSONDecodeError, TypeError):
        parsed_practice = {}
    if not isinstance(parsed_practice, dict):
        parsed_practice = {}

    answers = dict(parsed_practice.get("answers", {})) if isinstance(parsed_practice.get("answers"), dict) else {}
    need_again = list(parsed_practice.get("need_again", [])) if isinstance(parsed_practice.get("need_again"), list) else []

    mcq_list = data.get("mcq", [])
    fill_list = data.get("fill", [])
    stmt_list = data.get("statements", [])
    match_list = data.get("match", [])

    for k, val in (parsed_practice.get("mcq") or {}).items():
        if str(k).isdigit():
            idx = int(k)
            qid = _item_id("mcq", mcq_list[idx], idx) if idx < len(mcq_list) else f"mcq-{idx}"
            if qid not in answers and isinstance(val, str) and val:
                expected = mcq_list[idx].get("answer") if idx < len(mcq_list) else None
                answers[qid] = {"answer": val, "correct": val == expected if expected else False, "attempts": 1}

    for k, val in (parsed_practice.get("fill") or {}).items():
        if str(k).isdigit() and isinstance(val, dict):
            idx = int(k)
            qid = _item_id("fill", fill_list[idx], idx) if idx < len(fill_list) else f"fill-{idx}"
            if qid not in answers and val.get("checked"):
                ans_text = str(val.get("text", ""))
                answers[qid] = {"answer": ans_text, "correct": False, "attempts": 1}

    for k, val in (parsed_practice.get("stmt") or {}).items():
        if str(k).isdigit():
            idx = int(k)
            qid = _item_id("stmt", stmt_list[idx], idx) if idx < len(stmt_list) else f"stmt-{idx}"
            if qid not in answers and isinstance(val, str) and val:
                expected = stmt_list[idx].get("answer") if idx < len(stmt_list) else None
                answers[qid] = {"answer": val, "correct": val == expected if expected else False, "attempts": 1}

    if parsed_practice.get("match_checked"):
        for k, val in (parsed_practice.get("match") or {}).items():
            if str(k).isdigit() and isinstance(val, str) and val:
                idx = int(k)
                qid = _item_id("match", match_list[idx], idx) if idx < len(match_list) else f"match-{idx}"
                if qid not in answers:
                    expected = match_list[idx].get("right") if idx < len(match_list) else None
                    answers[qid] = {"answer": val, "correct": val == expected if expected else False, "attempts": 1}

    migrated_practice = {
        "answers": answers,
        "need_again": need_again,
        # Preserve legacy keys for any un-migrated Lessons 02-10 client reads
        "mcq": parsed_practice.get("mcq", {}),
        "fill": parsed_practice.get("fill", {}),
        "stmt": parsed_practice.get("stmt", {}),
        "match": parsed_practice.get("match", {}),
        "match_checked": bool(parsed_practice.get("match_checked", False)),
    }

    # 4. Written
    try:
        parsed_written = json.loads(raw_written or "{}")
    except (json.JSONDecodeError, TypeError):
        parsed_written = {}
    if not isinstance(parsed_written, dict):
        parsed_written = {}

    written_list = data.get("written", [])
    migrated_written: dict[str, dict] = {}
    for k, val in parsed_written.items():
        if not isinstance(val, dict):
            continue
        if str(k).isdigit():
            idx = int(k)
            qid = _item_id("written", written_list[idx], idx) if idx < len(written_list) else f"written-{idx}"
        else:
            qid = str(k)
        migrated_written[qid] = {
            "revealed_points": val.get("revealed_points", []),
            "arranged": bool(val.get("arranged", False)),
            "trick_shown": bool(val.get("trick_shown", False)),
            "status": val.get("status") or ("got_it" if val.get("completed") else None),
            "completed": bool(val.get("completed", False)),
            "draft": str(val.get("draft", "")),
            "revealed": bool(val.get("revealed", False)),
        }

    return (
        json.dumps(sec_ids),
        json.dumps(card_ids),
        json.dumps(migrated_practice),
        json.dumps(migrated_written),
    )


def upgrade() -> None:
    op.add_column(
        "lesson_progress",
        sa.Column("remember_state", sa.Text(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "lesson_progress",
        sa.Column("map_state", sa.Text(), nullable=False, server_default="{}"),
    )

    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            """
            SELECT lp.id, s.slug, l.lesson_number,
                   lp.completed_sections, lp.completed_flashcards,
                   lp.practice_state, lp.written_state
            FROM lesson_progress lp
            JOIN lessons l ON l.id = lp.lesson_id
            JOIN subjects s ON s.id = l.subject_id
            """
        )
    ).fetchall()

    for row in rows:
        lp_id, subject_slug, lesson_num, r_sec, r_cards, r_prac, r_writ = row
        json_path = CONTENT_ROOT / subject_slug / f"{int(lesson_num):02d}" / "lesson.json"
        lesson_data = None
        if json_path.is_file():
            try:
                lesson_data = json.loads(json_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                lesson_data = None
        new_sec, new_cards, new_prac, new_writ = migrate_progress_payloads(
            lesson_data, r_sec, r_cards, r_prac, r_writ
        )
        conn.execute(
            sa.text(
                """
                UPDATE lesson_progress
                SET completed_sections = :sec,
                    completed_flashcards = :cards,
                    practice_state = :prac,
                    written_state = :writ
                WHERE id = :id
                """
            ),
            {
                "id": lp_id,
                "sec": new_sec,
                "cards": new_cards,
                "prac": new_prac,
                "writ": new_writ,
            },
        )


def downgrade() -> None:
    op.drop_column("lesson_progress", "map_state")
    op.drop_column("lesson_progress", "remember_state")
