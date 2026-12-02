"""
PDF Parser — extracts text from PDF files, with OCR fallback for scanned pages.

Phase 3: extended with table extraction (pdfplumber's built-in table
detection) and per-page OCR metadata (whether OCR ran, and Tesseract's
average word-level confidence for that page). Phase 1's text-extraction
and OCR-fallback logic is otherwise unchanged.
"""

import logging
from typing import Any, Dict, List

from .base import BaseParser
from ..text_utils import clean_text
from ..config import config

logger = logging.getLogger(__name__)


class PDFParser(BaseParser):
    def __init__(self, min_text_length: int = None):
        self.min_text_length = min_text_length or config.MIN_TEXT_LENGTH_FOR_NO_OCR

    def extract(self, file_path: str) -> Dict[str, Any]:
        import pdfplumber

        text_parts = []
        page_count = 0
        ocr_used = False
        tables: List[Dict[str, Any]] = []
        ocr_page_details: List[Dict[str, Any]] = []
        row_items: List[Dict[str, Any]] = []  # for structured (per-row) chunking

        try:
            with pdfplumber.open(file_path) as pdf:
                page_count = len(pdf.pages)
                for page in pdf.pages:
                    page_num = page.page_number
                    page_text = page.extract_text() or ""
                    page_text = page_text.strip()
                    page_ocr_used = False
                    page_confidence = None

                    if len(page_text) < self.min_text_length:
                        logger.info(f"Sparse text on page {page_num}, attempting OCR")
                        ocr_text, page_confidence = self._ocr_page(file_path, page_num - 1)
                        if len(ocr_text) > len(page_text):
                            page_text = ocr_text
                            ocr_used = True
                            page_ocr_used = True

                    ocr_page_details.append({
                        "pageNumber": page_num,
                        "ocrUsed": page_ocr_used,
                        "confidence": page_confidence,
                    })

                    if page_text:
                        text_parts.append(page_text)

                    # Table extraction — pdfplumber's built-in table detection
                    # runs on the same page object, no extra parsing pass needed
                    try:
                        page_tables = page.extract_tables()
                        for t_idx, table_rows in enumerate(page_tables):
                            cleaned_rows = [
                                [cell.strip() if cell else "" for cell in row]
                                for row in table_rows
                            ]
                            if cleaned_rows:
                                tables.append({
                                    "pageNumber": page_num,
                                    "tableIndex": t_idx,
                                    "rows": cleaned_rows,
                                })
                                # Also produce one formatted row-string per data
                                # row for structured chunking (see chunker.py's
                                # chunk_structured_rows). Without this, every
                                # table on this page collapsed into the same
                                # single prose chunk as the rest of the page —
                                # confirmed by live testing, where every
                                # citation for a 3-table PDF pointed at the
                                # same "chunk_0".
                                row_items.extend(
                                    self._table_to_row_items(cleaned_rows, page_num, t_idx)
                                )
                    except Exception as e:
                        logger.warning(f"Table extraction failed on page {page_num}: {e}")

        except Exception as e:
            logger.error(f"pdfplumber failed: {e}, trying OCR only")
            full_text = self._ocr_full_pdf(file_path)
            return {
                "text": clean_text(full_text),
                "page_count": 1,
                "ocr_used": True,
                "tables": [],
                "ocr_page_details": [],
                "rows": [],
            }

        full_text = "\n\n".join(text_parts)
        return {
            "text": clean_text(full_text),
            "page_count": page_count,
            "ocr_used": ocr_used,
            "tables": tables,
            "ocr_page_details": ocr_page_details,
            "rows": row_items,
        }

    def _table_to_row_items(
        self, cleaned_rows: List[List[str]], page_num: int, table_index: int
    ) -> List[Dict[str, Any]]:
        """
        Convert one extracted table into a list of {content, pageNumber}
        items — one per data row — for structured chunking. Mirrors the
        same header:value formatting used by CsvParser/XlsxParser, so a
        table row and a spreadsheet row look the same to the retriever.
        """
        if not cleaned_rows:
            return []

        header = cleaned_rows[0]
        items = []
        for row in cleaned_rows[1:]:
            pairs = [
                f"{header[i]}: {value}"
                for i, value in enumerate(row)
                if i < len(header) and header[i] and value
            ]
            if pairs:
                content = f"[Table {table_index + 1}, Page {page_num}] " + " | ".join(pairs)
                items.append({"content": content, "pageNumber": page_num})
        return items

    def _ocr_page(self, file_path: str, page_index: int):
        """OCR a single PDF page. Returns (text, average_confidence_or_None)."""
        try:
            from pdf2image import convert_from_path
            import pytesseract
            from pytesseract import Output

            images = convert_from_path(
                file_path, first_page=page_index + 1, last_page=page_index + 1, dpi=config.OCR_DPI
            )
            if images:
                text = pytesseract.image_to_string(images[0], config=config.OCR_TESSERACT_CONFIG)
                data = pytesseract.image_to_data(
                    images[0], config=config.OCR_TESSERACT_CONFIG, output_type=Output.DICT
                )
                confidences = [int(c) for c in data.get("conf", []) if str(c).isdigit() and int(c) >= 0]
                avg_confidence = round(sum(confidences) / len(confidences), 1) if confidences else None
                return text.strip(), avg_confidence
        except Exception as e:
            logger.warning(f"OCR page failed: {e}")
        return "", None

    def _ocr_full_pdf(self, file_path: str) -> str:
        try:
            from pdf2image import convert_from_path
            import pytesseract

            images = convert_from_path(file_path, dpi=config.OCR_DPI)
            texts = [pytesseract.image_to_string(img, config=config.OCR_TESSERACT_CONFIG) for img in images]
            return "\n\n".join(texts)
        except Exception as e:
            logger.error(f"Full OCR failed: {e}")
            return ""