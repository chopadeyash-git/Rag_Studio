"""CSV Parser — Phase 2, refined after live testing. Uses Python's built-in
csv module (not pandas — no need for a heavy dependency just to read rows
and flatten them to text). Header row, if present, is repeated with each
row's values to keep the row's fields identifiable after chunking.

Also returns `rows`: a list of individually-formatted row strings. This is
what document_processor uses to chunk one row (or a small group of rows)
per chunk instead of running the whole file through the generic sentence
chunker — see chunker.py's chunk_structured_rows(). Structured tabular data
loses row boundaries if the whole file becomes one prose blob and one
chunk; a live test on a 10-row employee CSV showed exactly this failure
mode (a Customer Support row leaking into a "Finance department" answer
because retrieval had no chunk-level row boundaries to separate on)."""

import csv
import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class CsvParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            with open(file_path, "r", encoding="utf-8", errors="replace", newline="") as f:
                reader = csv.reader(f)
                rows = list(reader)

            if not rows:
                return {"text": "", "page_count": 1, "ocr_used": False, "rows": []}

            header = rows[0]
            row_strings = []
            for row in rows[1:]:
                pairs = [
                    f"{header[i].strip()}: {value.strip()}"
                    for i, value in enumerate(row)
                    if i < len(header) and value.strip()
                ]
                if pairs:
                    row_strings.append(" | ".join(pairs))

            full_text = "\n".join(row_strings)
            return {
                "text": clean_text(full_text),
                "page_count": max(1, len(rows) // 100),
                "ocr_used": False,
                "rows": row_strings,
            }
        except Exception as e:
            logger.error(f"CSV extraction failed: {e}")
            raise