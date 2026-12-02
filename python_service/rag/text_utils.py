"""Shared text-cleaning helper used by every parser."""

import re


def clean_text(text: str) -> str:
    """Clean and normalize extracted text (unchanged behavior from original
    DocumentProcessor._clean_text)."""
    if not text:
        return ""
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r" {2,}", " ", text)
    text = re.sub(r"\t", " ", text)
    text = re.sub(r"[^\S\n]+", " ", text)
    text = text.strip()
    return text
