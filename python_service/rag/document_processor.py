"""
DocumentProcessor — thin orchestrator.

Phase 1 refactor: this class used to contain extraction logic for every
format plus the chunking algorithm, all in one file. That logic now lives
in rag/parsers/ (one file per format, registered in parsers/__init__.py)
and rag/chunker.py. This class just routes to the right parser and calls
the chunker — this is what makes Phase 2 (adding PPTX/XLSX/CSV/HTML/MD)
a matter of adding new parser files, not touching this orchestrator.
"""

import logging
from typing import Any, Dict, List

from .parsers import get_parser
from .chunker import chunk_text as _chunk_text, chunk_structured_rows as _chunk_structured_rows

logger = logging.getLogger(__name__)


class DocumentProcessor:
    # File types whose parsers return a `rows` list — these get chunked
    # per-row instead of via the generic sentence chunker
    STRUCTURED_TYPES = {"csv", "xlsx"}

    def extract(self, file_path: str, file_type: str) -> Dict[str, Any]:
        """Main extraction entry point — dispatches to the registered parser."""
        parser = get_parser(file_type)
        return parser.extract(file_path)

    def is_structured(self, file_type: str) -> bool:
        return file_type.lower() in self.STRUCTURED_TYPES

    def chunk_text(
        self,
        text: str,
        doc_id: str,
        document_name: str = "",
        chunk_size: int = 500,
        overlap: int = 50,
    ) -> List[Dict[str, Any]]:
        return _chunk_text(text, doc_id, document_name, chunk_size, overlap)

    def chunk_structured(
        self,
        rows: List[Any],
        doc_id: str,
        document_name: str = "",
        rows_per_chunk: int = 1,
        start_index: int = 0,
    ) -> List[Dict[str, Any]]:
        return _chunk_structured_rows(rows, doc_id, document_name, rows_per_chunk, start_index)