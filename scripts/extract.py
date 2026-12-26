"""Split the textbook into lessons: text (two-column order) and images.
Run from the project root:  .venv/bin/python scripts/extract.py
"""
import json
from pathlib import Path
import pymupdf

PDF = Path("Books/10th_Social Science_EM_Text.pdf")
OUT = Path("content")
# (first page, last page) in the PDF, counting from 1
RANGES = {
    "history": [(7, 21), (22, 32), (33, 45), (46, 58), (59, 68), (69, 80), (81, 94), (95, 110), (111, 120), (121, 133)],
    "geography": [(134, 149), (150, 159), (160, 175), (176, 191), (192, 205), (206, 224), (225, 243)],
    "civics": [(244, 253), (254, 264), (265, 274), (275, 283), (284, 296)],
    "economics": [(297, 308), (309, 316), (317, 326), (327, 333), (334, 343)],
}


def page_text(page):
    mid = page.rect.width / 2
    blocks = [
        b
        for b in page.get_text("blocks")
        if b[6] == 0 and b[4].strip() and "tntextbooks" not in b[4] and ".indd" not in b[4]
    ]
    wide_indices = [
        i for i, b in enumerate(blocks) if b[0] < mid - 25 and b[2] > mid + 25
    ]
    if not wide_indices:
        blocks.sort(key=lambda b: (b[0] >= mid, b[1], b[0]))
        return "\n".join(b[4].strip() for b in blocks)

    dividers = []
    table_rows = []
    used_in_table = set()
    for i in wide_indices:
        wb = blocks[i]
        overlapping = [
            j
            for j, b in enumerate(blocks)
            if j != i and min(b[3], wb[3]) - max(b[1], wb[1]) > 6
        ]
        if overlapping:
            group = sorted([i] + overlapping, key=lambda j: blocks[j][0])
            if not any(j in used_in_table for j in group):
                used_in_table.update(group)
                row_y = min(blocks[j][1] for j in group)
                row_y_end = max(blocks[j][3] for j in group)
                table_rows.append((row_y, row_y_end, [blocks[j] for j in group]))
        else:
            dividers.append(wb)

    milestones = [(wb[1], wb[3], [wb]) for wb in dividers] + table_rows
    milestones.sort(key=lambda m: m[0])

    assigned = set(used_in_table)
    for wb in dividers:
        for idx, b in enumerate(blocks):
            if b is wb:
                assigned.add(idx)

    remaining = [b for idx, b in enumerate(blocks) if idx not in assigned]

    out = []
    prev_y = -1e9
    for my0, my1, mblocks in milestones:
        band = [b for b in remaining if prev_y <= (b[1] + b[3]) / 2 < my0]
        if band:
            band.sort(key=lambda b: (b[0] >= mid, b[1], b[0]))
            out.extend(b[4].strip() for b in band)
        out.extend(b[4].strip() for b in mblocks)
        prev_y = my1

    tail = [b for b in remaining if (b[1] + b[3]) / 2 >= prev_y]
    if tail:
        tail.sort(key=lambda b: (b[0] >= mid, b[1], b[0]))
        out.extend(b[4].strip() for b in tail)

    return "\n".join(out)


def save_image(doc, xref, path):
    pix = pymupdf.Pixmap(doc, xref)
    if pix.width < 120 or pix.height < 120:  # skip icons
        return False
    if pix.colorspace is None:
        return False
    if pix.colorspace.name not in ("DeviceGray", "DeviceRGB"):
        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    if pix.alpha and pix.n > 4:
        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    pix.save(path)
    return True


def main():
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
                    name = f"p{n}_{xref}.png"
                    if save_image(doc, xref, folder / "images" / name):
                        images.append({"file": name, "page": n})
            (folder / "text.txt").write_text("".join(text), encoding="utf-8")
            (folder / "images.json").write_text(json.dumps(images, indent=2), encoding="utf-8")
            print(f"{subject} {number}: {end - start + 1} pages, {len(images)} images")


if __name__ == "__main__":
    main()
