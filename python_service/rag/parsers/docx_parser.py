"""DOCX Parser — extracted verbatim from the original
DocumentProcessor._extract_docx, behavior unchanged."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class DocxParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            from docx import Document

            doc = Document(file_path)
            paragraphs = []
            for para in doc.paragraphs:
                if para.text.strip():
                    paragraphs.append(para.text.strip())

            for table in doc.tables:
                for row in table.rows:
                    row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                    if row_text:
                        paragraphs.append(row_text)

            full_text = "\n\n".join(paragraphs)
            return {
                "text": clean_text(full_text),
                "page_count": max(1, len(paragraphs) // 25),
                "ocr_used": False,
            }
        except Exception as e:
            logger.error(f"DOCX extraction failed: {e}")
            raise
