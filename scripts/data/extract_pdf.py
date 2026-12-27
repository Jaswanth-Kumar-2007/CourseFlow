"""Extract text and tables from a PDF into JSON (the deterministic first step of the data pipeline).

usage: python scripts/data/extract_pdf.py <input.pdf> <output.json>
Output: {"file": name, "pages": [{"page": 1, "text": "...", "tables": [[[cell, ...], ...]], "ocr": false}]}
Cells are whitespace-normalised strings ("" for empty); line breaks inside a cell are kept as "\n".

Pages with no text layer (scanned) fall back to OCR when pytesseract + Pillow and the Tesseract binary are
installed; such pages are marked "ocr": true so later steps treat them as lower confidence. If OCR is not
available the page is left empty and marked "ocr_unavailable": true, and the pipeline reports it.
"""
import json
import sys
from pathlib import Path

import pdfplumber


def clean(cell):
    if cell is None:
        return ""
    return "\n".join(line.strip() for line in str(cell).splitlines() if line.strip())


def ocr_page(page):
    try:
        import pytesseract
        image = page.to_image(resolution=300).original
        return pytesseract.image_to_string(image, config="--psm 6")
    except Exception:
        return None


def main(src: str, dst: str) -> None:
    pages = []
    with pdfplumber.open(src) as pdf:
        for i, page in enumerate(pdf.pages, start=1):
            tables = [[[clean(c) for c in row] for row in t] for t in (page.extract_tables() or [])]
            entry = {"page": i, "text": page.extract_text() or "", "tables": tables, "ocr": False}
            if len(entry["text"].strip()) < 20 and page.images:
                text = ocr_page(page)
                if text and text.strip():
                    entry["text"], entry["ocr"] = text, True
                else:
                    entry["ocr_unavailable"] = True
            pages.append(entry)
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    Path(dst).write_text(json.dumps({"file": Path(src).name, "pages": pages}, ensure_ascii=False), encoding="utf-8")
    scanned = sum(1 for p in pages if p["ocr"] or p.get("ocr_unavailable"))
    print(f"extracted {len(pages)} page(s) from {Path(src).name}" + (f" ({scanned} scanned)" if scanned else ""))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
