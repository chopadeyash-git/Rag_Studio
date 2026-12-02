"""
Centralized configuration for the Python service.

Every environment variable is read once, here, with an explicit default,
mirroring the same pattern used on the Node side (backend/config/index.js).
Other modules import from here instead of calling os.environ.get() directly.
"""

import os


class Config:
    PORT = int(os.environ.get("PYTHON_SERVICE_PORT", 8001))
    FAISS_INDEX_DIR = os.environ.get("FAISS_INDEX_DIR", "./vector_store")
    EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "all-MiniLM-L6-v2")

    # Chunking defaults (unchanged from original behavior in Phase 1;
    # Phase 4 replaces the chunking strategy entirely)
    CHUNK_SIZE_WORDS = 500
    CHUNK_OVERLAP_WORDS = 50

    # OCR fallback threshold: pages with less extracted text than this
    # (in characters) trigger an OCR attempt
    MIN_TEXT_LENGTH_FOR_NO_OCR = 100
    OCR_DPI = 200
    OCR_TESSERACT_CONFIG = "--psm 6"

    # Retrieval defaults
    DEFAULT_TOP_K = 5


config = Config()
