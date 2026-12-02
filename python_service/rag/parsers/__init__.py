"""
Parser registry.

Maps a file extension to a parser instance. DocumentProcessor looks up the
right parser here instead of branching on file_type itself. Adding a new
format is: write a new parser file implementing BaseParser, then add one
line here.
"""

from .pdf_parser import PDFParser
from .docx_parser import DocxParser
from .txt_parser import TxtParser
from .pptx_parser import PptxParser
from .xlsx_parser import XlsxParser
from .csv_parser import CsvParser
from .html_parser import HtmlParser
from .markdown_parser import MarkdownParser

PARSER_REGISTRY = {
    "pdf": PDFParser(),
    "docx": DocxParser(),
    "txt": TxtParser(),
    "pptx": PptxParser(),
    "xlsx": XlsxParser(),
    "csv": CsvParser(),
    "html": HtmlParser(),
    "htm": HtmlParser(),
    "md": MarkdownParser(),
    "markdown": MarkdownParser(),
}


def get_parser(file_type: str):
    parser = PARSER_REGISTRY.get(file_type.lower())
    if parser is None:
        raise ValueError(f"Unsupported file type: {file_type}")
    return parser
