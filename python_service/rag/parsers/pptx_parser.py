"""PPTX Parser — Phase 2. Extracts text from slides (titles, body text,
tables, and speaker notes) using python-pptx."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class PptxParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            from pptx import Presentation

            prs = Presentation(file_path)
            slide_texts = []

            for i, slide in enumerate(prs.slides, start=1):
                parts = []
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        for para in shape.text_frame.paragraphs:
                            text = "".join(run.text for run in para.runs).strip()
                            if text:
                                parts.append(text)
                    if shape.has_table:
                        for row in shape.table.rows:
                            row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                            if row_text:
                                parts.append(row_text)

                # Speaker notes carry useful context for Q&A retrieval
                if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                    notes = slide.notes_slide.notes_text_frame.text.strip()
                    if notes:
                        parts.append(f"[Speaker notes: {notes}]")

                if parts:
                    slide_texts.append(f"[Slide {i}]\n" + "\n".join(parts))

            full_text = "\n\n".join(slide_texts)
            return {
                "text": clean_text(full_text),
                "page_count": len(prs.slides),
                "ocr_used": False,
            }
        except Exception as e:
            logger.error(f"PPTX extraction failed: {e}")
            raise
