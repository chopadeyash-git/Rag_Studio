"""
RAG Studio - Python Document Processing & FAISS Service
FastAPI service for document processing, embedding generation, and vector search
"""

import os
import logging
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import uvicorn

from rag.config import config
from rag.document_processor import DocumentProcessor
from rag.embedder import Embedder
from rag.faiss_store import FAISSStore

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(title="RAG Studio Python Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize services
processor = DocumentProcessor()
embedder = Embedder()
faiss_store = FAISSStore(index_dir=config.FAISS_INDEX_DIR)


class ProcessRequest(BaseModel):
    doc_id: str
    file_path: str
    file_type: str
    document_name: Optional[str] = ""


class SearchRequest(BaseModel):
    query: str
    doc_ids: List[str]
    top_k: int = config.DEFAULT_TOP_K


class ProcessResponse(BaseModel):
    doc_id: str
    extractedText: str
    chunks: List[dict]
    pageCount: int
    wordCount: int
    ocrUsed: bool
    faissIndexId: str
    chunkCount: int
    tables: List[dict] = []
    ocrPageDetails: List[dict] = []


@app.get("/health")
async def health():
    return {"status": "healthy", "service": "rag-studio-python"}


@app.post("/process", response_model=ProcessResponse)
async def process_document(req: ProcessRequest):
    logger.info(f"Processing document: {req.doc_id} ({req.file_type})")

    if not os.path.exists(req.file_path):
        raise HTTPException(status_code=404, detail=f"File not found: {req.file_path}")

    try:
        extraction = processor.extract(req.file_path, req.file_type)

        if processor.is_structured(req.file_type):
            # CSV/XLSX: the whole "text" field IS just the rows joined
            # together, so chunking both text AND rows would duplicate
            # every row. Rows-only, no prose chunk_text call.
            rows = extraction.get("rows", [])
            if rows:
                chunks = processor.chunk_structured(
                    rows=rows,
                    doc_id=req.doc_id,
                    document_name=req.document_name or "",
                )
            else:
                chunks = processor.chunk_text(
                    text=extraction["text"],
                    doc_id=req.doc_id,
                    document_name=req.document_name or "",
                )
        else:
            # PDF/DOCX/TXT/PPTX/HTML/MD: prose chunking as before. PDFs may
            # ALSO return `rows` (formatted table rows extracted separately
            # from the page text) — those get appended as additional chunks
            # so table data is independently retrievable instead of buried
            # inside one large prose chunk alongside everything else on the
            # page. Confirmed via live testing: a 3-table PDF previously
            # produced a single chunk_0 for the entire document.
            chunks = processor.chunk_text(
                text=extraction["text"],
                doc_id=req.doc_id,
                document_name=req.document_name or "",
            )
            table_rows = extraction.get("rows", [])
            if table_rows:
                chunks.extend(
                    processor.chunk_structured(
                        rows=table_rows,
                        doc_id=req.doc_id,
                        document_name=req.document_name or "",
                        start_index=len(chunks),
                    )
                )

        texts = [c["content"] for c in chunks]
        embeddings = embedder.encode(texts)

        faiss_store.add_document(req.doc_id, chunks, embeddings)

        return ProcessResponse(
            doc_id=req.doc_id,
            extractedText=extraction["text"],
            chunks=chunks,
            pageCount=extraction.get("page_count", 1),
            wordCount=len(extraction["text"].split()),
            ocrUsed=extraction.get("ocr_used", False),
            faissIndexId=req.doc_id,
            chunkCount=len(chunks),
            tables=extraction.get("tables", []),
            ocrPageDetails=extraction.get("ocr_page_details", []),
        )

    except Exception as e:
        logger.error(f"Processing failed for {req.doc_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/search")
async def search_chunks(req: SearchRequest):
    logger.info(f"Searching across {len(req.doc_ids)} documents for: {req.query[:50]}")

    try:
        query_embedding = embedder.encode([req.query])[0]
        results = faiss_store.search(query_embedding, req.doc_ids, top_k=req.top_k)
        return {"chunks": results, "query": req.query}
    except Exception as e:
        logger.error(f"Search failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/index/{doc_id}")
async def delete_index(doc_id: str):
    try:
        faiss_store.remove_document(doc_id)
        return {"success": True, "doc_id": doc_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=config.PORT, reload=False)