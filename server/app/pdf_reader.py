from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pypdf import PdfReader

BOOK_MAP: dict[str, str] = {
    "em": "10th_Social Science_EM_Text.pdf",
    "tm": "10th_Social Science_TM_Text.pdf",
}


class BookNotFoundError(FileNotFoundError):
    """Raised when a requested textbook PDF is not found."""


@dataclass(frozen=True)
class PdfPageText:
    page: int
    text: str


def _resolve_book_path(books_dir: Path, book_id: str) -> Path:
    filename = BOOK_MAP.get(book_id.lower())
    if not filename:
        raise BookNotFoundError(f"Unknown book id '{book_id}'. Use 'em' or 'tm'.")
    path = (books_dir / filename).resolve()
    if not path.is_file():
        raise BookNotFoundError(f"Textbook PDF not found: {filename}")
    return path


def list_books(books_dir: Path) -> list[dict[str, Any]]:
    """List available textbook PDFs and their total page counts."""
    books: list[dict[str, Any]] = []
    for book_id, filename in BOOK_MAP.items():
        path = books_dir / filename
        if path.is_file():
            reader = PdfReader(str(path))
            books.append(
                {
                    "id": book_id,
                    "filename": filename,
                    "pages": len(reader.pages),
                }
            )
    return books


def read_book_pages(books_dir: Path, book_id: str, start: int, end: int) -> dict[str, Any]:
    """Extract text for a 1-indexed inclusive page range (capped at 15 pages per request)."""
    path = _resolve_book_path(books_dir, book_id)
    reader = PdfReader(str(path))
    total_pages = len(reader.pages)

    if start < 1 or end < start or start > total_pages:
        raise ValueError(f"Invalid page range {start}..{end} for {total_pages} pages.")

    capped_end = min(end, start + 14, total_pages)
    pages = [
        {"page": page_num, "text": (reader.pages[page_num - 1].extract_text() or "").strip()}
        for page_num in range(start, capped_end + 1)
    ]
    return {
        "bookId": book_id.lower(),
        "totalPages": total_pages,
        "start": start,
        "end": capped_end,
        "pages": pages,
    }


def search_book(books_dir: Path, book_id: str, query: str, limit: int = 10) -> dict[str, Any]:
    """Search for a keyword across all pages of a textbook PDF."""
    needle = query.strip().lower()
    if not needle:
        return {"bookId": book_id.lower(), "query": query, "matches": []}

    path = _resolve_book_path(books_dir, book_id)
    reader = PdfReader(str(path))
    matches: list[dict[str, Any]] = []

    for idx, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        pos = text.lower().find(needle)
        if pos != -1:
            snippet_start = max(0, pos - 80)
            snippet_end = min(len(text), pos + len(needle) + 120)
            snippet = " ".join(text[snippet_start:snippet_end].split())
            matches.append({"page": idx, "snippet": snippet})
            if len(matches) >= limit:
                break

    return {"bookId": book_id.lower(), "query": query, "matches": matches}
