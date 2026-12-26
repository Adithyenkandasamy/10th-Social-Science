"""Split the textbook into lessons: text (two-column order) and images.
Run from the project root:  pip install pymupdf && python scripts/extract.py
"""
import json
from pathlib import Path
import pymupdf

PDF = Path("Books/10th_Social Science_EM_Text.pdf")
OUT = Path("content")
# (first page, last page) in the PDF, counting from 1
RANGES = {
    "history": [(7,21),(22,32),(33,45),(46,58),(59,68),(69,80),(81,94),(95,110),(111,120),(121,133)],
    "geography": [(134,149),(150,159),(160,175),(176,191),(192,205),(206,224),(225,243)],
    "civics": [(244,253),(254,264),(265,274),(275,283),(284,296)],
    "economics": [(297,308),(309,316),(317,326),(327,333),(334,343)],
}

def page_text(page):
    mid = page.rect.width / 2
    blocks = [b for b in page.get_text("blocks") if b[6] == 0
              and "tntextbooks" not in b[4] and ".indd" not in b[4]]
    blocks.sort(key=lambda b: (b[0] >= mid, b[1], b[0]))
    return "\n".join(b[4].strip() for b in blocks)

doc = pymupdf.open(PDF)
for subject, lessons in RANGES.items():
    for number, (start, end) in enumerate(lessons, 1):
        folder = OUT / subject / f"{number:02d}"
        (folder / "images").mkdir(parents=True, exist_ok=True)
        text, images, seen = [], [], set()
        for n in range(start, end + 1):
            page = doc[n - 1]
            text.append(f"\n=== PDF page {n} ===\n{page_text(page)}")
            for img in page.get_images(full=True):
                xref = img[0]
                if xref in seen:
                    continue
                seen.add(xref)
                pix = pymupdf.Pixmap(doc, xref)
                if pix.width < 120 or pix.height < 120:  # skip icons
                    continue
                if pix.colorspace is None:
                    continue
                if pix.colorspace.n > 3:
                    pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                name = f"p{n}_{xref}.png"
                pix.save(folder / "images" / name)
                images.append({"file": name, "page": n})
        (folder / "text.txt").write_text("".join(text), encoding="utf-8")
        (folder / "images.json").write_text(json.dumps(images, indent=2))
        print(f"{subject} {number}: {end - start + 1} pages, {len(images)} images")
