"""XLSX Parser — Phase 2, refined after live testing. Extracts text from
spreadsheets using openpyxl.

Also returns `rows`: a flat list of individually-formatted row strings
(prefixed with sheet name), used for per-row chunking instead of the
generic sentence chunker — same fix applied to CsvParser after a live
test showed row-boundary bleed when an entire sheet became one chunk."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class XlsxParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            from openpyxl import load_workbook

            wb = load_workbook(file_path, data_only=True, read_only=True)
            sheet_sections = []
            row_strings = []

            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                rows = list(ws.iter_rows(values_only=True))
                if not rows:
                    continue

                header = [str(c).strip() if c is not None else "" for c in rows[0]]
                sheet_rows_text = []

                for row in rows[1:]:
                    pairs = [
                        f"{header[i]}: {str(value).strip()}"
                        for i, value in enumerate(row)
                        if i < len(header) and value is not None and str(value).strip()
                    ]
                    if pairs:
                        row_line = " | ".join(pairs)
                        sheet_rows_text.append(row_line)
                        row_strings.append(f"[Sheet: {sheet_name}] {row_line}")

                if sheet_rows_text:
                    sheet_sections.append(f"[Sheet: {sheet_name}]\n" + "\n".join(sheet_rows_text))

            full_text = "\n\n".join(sheet_sections)
            return {
                "text": clean_text(full_text),
                "page_count": len(wb.sheetnames),
                "ocr_used": False,
                "rows": row_strings,
            }
        except Exception as e:
            logger.error(f"XLSX extraction failed: {e}")
            raise