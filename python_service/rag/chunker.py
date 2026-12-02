"""
Chunker — splits extracted text into overlapping chunks.

Phase 1: extracted verbatim from the original DocumentProcessor.chunk_text,
with one bug fix: chunks now carry `documentName`, which previously was
never set. faiss_store.py reads chunk.get("documentName", "Unknown") when
building search results, so its absence meant every citation returned to
the frontend showed "Unknown" as the source document name. Chunking
algorithm and output shape are otherwise unchanged; Phase 4 replaces this
strategy with heading-aware/semantic chunking.
"""

import re
from typing import Any, Dict, List

from .config import config


def chunk_text(
    text: str,
    doc_id: str,
    document_name: str = "",
    chunk_size: int = None,
    overlap: int = None,
) -> List[Dict[str, Any]]:
    """Split text into overlapping chunks."""
    if not text:
        return []

    chunk_size = chunk_size or config.CHUNK_SIZE_WORDS
    overlap = overlap or config.CHUNK_OVERLAP_WORDS

    sentences = re.split(r"(?<=[.!?])\s+", text)
    chunks = []
    current_chunk = []
    current_size = 0
    chunk_index = 0
    char_pos = 0

    def make_chunk(words, index, pos):
        text_joined = " ".join(words)
        return {
            "chunkId": f"{doc_id}_chunk_{index}",
            "content": text_joined,
            "chunkIndex": index,
            "pageNumber": max(1, (pos // 2500) + 1),
            "startChar": pos - len(text_joined),
            "endChar": pos,
            "documentName": document_name,
        }

    for sentence in sentences:
        sentence_words = sentence.split()
        sentence_size = len(sentence_words)

        if current_size + sentence_size > chunk_size and current_chunk:
            chunks.append(make_chunk(current_chunk, chunk_index, char_pos))

            overlap_words = current_chunk[-overlap:] if overlap < len(current_chunk) else current_chunk
            current_chunk = overlap_words + sentence_words
            current_size = len(current_chunk)
            chunk_index += 1
        else:
            current_chunk.extend(sentence_words)
            current_size += sentence_size

        char_pos += len(sentence) + 1

    if current_chunk:
        chunks.append(make_chunk(current_chunk, chunk_index, char_pos))

    return chunks


def chunk_structured_rows(
    rows: List[Any],
    doc_id: str,
    document_name: str = "",
    rows_per_chunk: int = 1,
    start_index: int = 0,
) -> List[Dict[str, Any]]:
    """
    Chunk structured tabular data (CSV/XLSX rows, or PDF table rows) by row
    instead of running it through the sentence-based chunker.

    Why this exists: the generic chunker groups text by word count. A small
    table (e.g. 10 employee rows, or a few small tables in a PDF) easily
    fits under the word limit and becomes a single chunk — which destroys
    row boundaries. Live testing showed this twice: once on a CSV (an
    unrelated "Customer Support" row leaking into a "Finance department"
    answer), and again on a PDF containing three separate tables (every
    citation pointed at the same "chunk_0" because the tables were extracted
    but never actually used for chunking — only the raw page text was).
    Chunking by row (or a small fixed group of rows) keeps each row/group
    independently retrievable.

    `rows` items can be either a plain string (CSV/XLSX — no real page
    concept, pageNumber defaults to 1) or a dict {"content": ..., "pageNumber": ...}
    (PDF table rows, where the real page number matters for citations).

    `start_index` lets this be combined with a document's other chunks
    (e.g. PDF prose chunks from chunk_text()) without chunkId collisions —
    pass len(existing_chunks) so numbering continues instead of restarting at 0.

    rows_per_chunk=1 is the safest default for correctness on lookups and
    exact-match questions. Raise it (e.g. 5-10) only if you have a very
    large table and are hitting per-document chunk-count limits — that
    trades some retrieval precision for fewer chunks. Note: grouping rows
    from different PDF pages together uses the first row's page number as
    the group's citation, since a single chunk can only report one page.
    """
    if not rows:
        return []

    chunks = []
    chunk_index = start_index

    for i in range(0, len(rows), rows_per_chunk):
        group = rows[i : i + rows_per_chunk]
        contents = []
        page_numbers = []
        for item in group:
            if isinstance(item, dict):
                contents.append(item.get("content", ""))
                page_numbers.append(item.get("pageNumber", 1))
            else:
                contents.append(item)
                page_numbers.append(1)

        content = "\n".join(contents)
        page_number = page_numbers[0] if page_numbers else 1

        chunks.append({
            "chunkId": f"{doc_id}_chunk_{chunk_index}",
            "content": content,
            "chunkIndex": chunk_index,
            "pageNumber": page_number,
            "startChar": 0,
            "endChar": len(content),
            "documentName": document_name,
        })
        chunk_index += 1

    return chunks