"""Markdown Parser — Phase 2. Renders Markdown to HTML then strips tags,
so headings/emphasis/links syntax doesn't pollute the extracted text or
get chunked as noise."""

import logging
from typing import Any, Dict

from .base import BaseParser
from ..text_utils import clean_text

logger = logging.getLogger(__name__)


class MarkdownParser(BaseParser):
    def extract(self, file_path: str) -> Dict[str, Any]:
        try:
            with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                raw_md = f.read()

            try:
                import markdown as md_lib
                from bs4 import BeautifulSoup

                html = md_lib.markdown(raw_md, extensions=["tables", "fenced_code"])
                text = BeautifulSoup(html, "html.parser").get_text(separator="\n")
            except ImportError:
                # Fall back to raw markdown text if the markdown/bs4 libs
                # aren't installed — still usable, just with syntax noise
                logger.warning("markdown/beautifulsoup4 not available, using raw text")
                text = raw_md

            return {
                "text": clean_text(text),
                "page_count": max(1, len(text) // 3000),
                "ocr_used": False,
            }
        except Exception as e:
            logger.error(f"Markdown extraction failed: {e}")
            raise
