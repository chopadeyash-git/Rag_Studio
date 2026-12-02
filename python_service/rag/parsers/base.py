"""
Base interface for document parsers.

Every format-specific parser (PDF, DOCX, TXT, and — from Phase 2 onward —
PPTX/XLSX/CSV/HTML/Markdown) implements this same contract, so
DocumentProcessor can dispatch by file extension without knowing anything
about the format internals.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict


class BaseParser(ABC):
    @abstractmethod
    def extract(self, file_path: str) -> Dict[str, Any]:
        """
        Extract text and metadata from a file.

        Must return a dict with at least:
            - text (str): full extracted text, cleaned
            - page_count (int): best-effort page/section count
            - ocr_used (bool): whether OCR was invoked for any part of this file
        """
        raise NotImplementedError
