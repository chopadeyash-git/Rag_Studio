"""HTML Parser — Phase 2. Uses BeautifulSoup to strip markup and scripts,
keeping only visible text content."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class HtmlParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            from bs4 import BeautifulSoup

            with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                raw_html = f.read()

            soup = BeautifulSoup(raw_html, "html.parser")

            # Strip non-content elements before extracting text
            for tag in soup(["script", "style", "noscript", "head"]):
                tag.decompose()

            text = soup.get_text(separator="\n")
            return {
                "text": clean_text(text),
                "page_count": max(1, len(text) // 3000),
                "ocr_used": False,
            }
        except Exception as e:
            logger.error(f"HTML extraction failed: {e}")
            raise
