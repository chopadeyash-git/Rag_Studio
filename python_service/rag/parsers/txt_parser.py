"""TXT Parser — extracted verbatim from the original
DocumentProcessor._extract_txt, behavior unchanged."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class TxtParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                text = f.read()
            return {
                "text": clean_text(text),
                "page_count": max(1, len(text) // 3000),
                "ocr_used": False,
            }
        except Exception as e:
            logger.error(f"TXT extraction failed: {e}")
            raise
