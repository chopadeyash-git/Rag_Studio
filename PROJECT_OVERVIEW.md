# RAG Studio — Complete Project Guide & Overview

**RAG Studio** is a full-stack, 100% local **Retrieval-Augmented Generation (RAG)** Document Intelligence Platform. It lets users upload documents across 8 file formats and ask natural-language questions whose answers are **strictly grounded** in the uploaded documents—with live streaming responses, page/chunk citations, and conversation memory, running completely offline on your machine.

---

## 1. Why This Project Was Introduced

### Problems with Standard LLMs
Out-of-the-box Large Language Models (LLMs) struggle on real-world document tasks for four core reasons:
1. **Frozen Knowledge**: Pretrained models know nothing about your private files (resumes, contracts, internal SOPs, spreadsheets).
2. **Impractical Retraining**: Fine-tuning a model every time a document is added or edited is slow, expensive, and still cannot guarantee accurate source citations.
3. **Context Window Limits**: You cannot paste dozens of PDFs or large spreadsheets into a single prompt.
4. **Hallucinations & Privacy Risk**: Standard LLMs often fabricate plausible-sounding answers when unsure, and cloud AI APIs require uploading sensitive files to external servers.

### How RAG Studio Solves Them
RAG Studio introduces an **open-book AI pipeline** that runs locally:
- **External Searchable Memory**: Documents are parsed, split into chunks, converted to semantic embeddings (`all-MiniLM-L6-v2`), and indexed locally in **FAISS**.
- **Strict Grounding**: At query time, only the top matching snippets (`top_k = 5`) are retrieved and passed to a local **Ollama** LLM with a strict system prompt (`backend/services/promptBuilder.js`). If the answer is missing from the retrieved context, the model responds `"Not found in the provided documents"`.
- **Verifiable Citations**: Every answer returns source metadata (`documentName`, `pageNumber`, `chunkId`, `relevanceScore`).
- **Complete Data Privacy**: Files, MongoDB records, FAISS vector indexes, and LLM inference all stay on your local machine with zero cloud API fees.

---

## 2. Real-Life Use Cases

| Use Case | Example Workflow |
|---|---|
| **HR & Resume Screening** | Upload candidate resumes (PDF/DOCX) and query skills, internships, or projects with exact page citations. |
| **Enterprise Policy & SOP Assistant** | Upload employee handbooks, security policies, or onboarding docs so staff can query rules instantly without reading 200-page PDFs. |
| **Legal & Contract Review** | Upload NDAs or vendor agreements and ask about termination clauses, liabilities, or renewal dates grounded strictly in contract text. |
| **Spreadsheet & Table Lookup** | Upload CSV/XLSX reports or PDFs containing embedded tables; per-row chunking keeps each record independently searchable. |
| **Academic & Research Study** | Upload lecture decks (`.pptx`), papers (`.pdf`), and notes (`.md`/`.txt`) to query concepts and trace citations offline. |

---

## 3. System Architecture & Technology Stack

```mermaid
flowchart TB
    UI["Frontend UI (:3000)<br/>Vanilla HTML / CSS / JS"] -->|"REST + SSE (Bearer JWT)"| API["Node.js + Express API (:5001)<br/>Auth, Upload, Chat, Prompting"]
    API -->|"User, Document, Conversation"| DB[("MongoDB (:27017 / rag_studio)")]
    API -->|"Raw Files"| UP[("backend/uploads/")]
    API -->|"HTTP JSON (/process, /search, /index)"| PY["Python FastAPI Service (:8001)<br/>Parsers, OCR, Chunking, Embeddings"]
    PY -->|"IndexFlatIP + Metadata"| VS[("FAISS Vector Store<br/>.index & .meta.json")]
    API -->|"NDJSON Stream (/api/chat)"| OL["Ollama Local LLM (:11434)<br/>llama3.2:1b"]
```

### Stack Breakdown
- **Frontend (`frontend/`, port `3000`)**:
  - Multi-page static app (`login.html`, `register.html`, `dashboard.html`, `upload.html`, `documents.html`, `chat.html`, `history.html`) powered by `api.js` (including custom `fetch` + `ReadableStream` SSE reader in `streamChat` because `EventSource` does not support `POST` bodies or `Authorization` headers).
- **Backend (`backend/`, port `5001`)**:
  - Node.js + Express MVC architecture (`config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `services/`, `utils/`).
  - Security & reliability: `helmet`, `cors`, `express-rate-limit` (`200` requests / `15` min on `/api/`), `express-validator`, JWT authentication (`jsonwebtoken`), bcrypt password hashing (`bcryptjs`, cost `12`), Multer disk uploads (`multer`), and `morgan` logging.
- **Python RAG Service (`python_service/`, port `8001`)**:
  - FastAPI + Uvicorn serving `/process`, `/search`, `/index/{doc_id}`, and `/health`.
  - Document parsing: `pdfplumber`, `pdf2image`, `pytesseract`, `python-docx`, `python-pptx`, `openpyxl`, `beautifulsoup4`, `Markdown`, and Python's stdlib `csv`.
  - Embeddings & Vector DB: `sentence-transformers` (`all-MiniLM-L6-v2`, `torch`) and `faiss-cpu` (`IndexFlatIP`).
- **Database (`mongodb://localhost:27017/rag_studio`)**:
  - MongoDB via Mongoose (`User`, `Document`, `Conversation`).
- **Local LLM (`http://localhost:11434`)**:
  - Ollama serving `llama3.2:1b` (configured in `backend/.env`; `backend/.env.example` defaults to `llama3`).

> **Why Node.js + Python?** Node.js excels at non-blocking API orchestration, file streaming, and SSE connections, while Python provides the document-parsing, OCR, embedding, and FAISS ML ecosystem.

---

## 4. Supported Document Formats & Extraction

Configured identically in `backend/config/multer.js` and `python_service/rag/parsers/__init__.py` (`PARSER_REGISTRY`):

| Format | Extensions | Parser / Method | Special Handling |
|---|---|---|---|
| **PDF** | `.pdf` | `PDFParser` (`pdfplumber`) | Per-page text extraction; falls back to Tesseract OCR (`200` DPI, `--psm 6`) if page text `< 100` chars; extracts tables via `page.extract_tables()`. |
| **Word** | `.docx` | `DocxParser` (`python-docx`) | Extracts document text. |
| **PowerPoint** | `.pptx` | `PptxParser` (`python-pptx`) | Extracts slides, tables, and speaker notes. |
| **Excel** | `.xlsx` | `XlsxParser` (`openpyxl`) | Extracts every sheet row-by-row (`header:value` format). |
| **CSV** | `.csv` | `CsvParser` (stdlib `csv`) | Header-aware row-by-row extraction. |
| **HTML** | `.html`, `.htm` | `HtmlParser` (`BeautifulSoup`) | Strips scripts/styles and extracts visible text only. |
| **Markdown** | `.md`, `.markdown` | `MarkdownParser` (`Markdown`) | Parses Markdown to clean text; MIME fallback supports OS/browser variance (`text/markdown`, `text/plain`, `application/octet-stream`). |
| **Plain Text** | `.txt` | `TxtParser` | Direct text extraction + whitespace normalization. |

Upload limits (`backend/routes/documents.js`, `backend/config/index.js`): up to **10 files per upload**, **50 MB** (`52428800` bytes) max per file.

---

## 5. End-to-End RAG Pipeline

### Phase 1: Authentication (`authController.js`)
1. Register (`POST /api/auth/register`) or log in (`POST /api/auth/login`).
2. Passwords are hashed with `bcryptjs` (`12` salt rounds).
3. Returns a signed JWT (`JWT_EXPIRES_IN=7d`), stored in `localStorage` and verified by `middleware/auth.js` (`protect`).

### Phase 2: Document Upload & Indexing (`documentController.js` → `python_service/main.py`)
1. **Upload**: Multer saves files to `backend/uploads/` and creates a MongoDB `Document` with `processingStatus: "pending"`.
2. **Async Processing**: Node sets status to `"processing"` and calls Python `POST /process` (`120s` timeout).
3. **Extraction & Cleaning**: Dispatches to `PARSER_REGISTRY` and cleans text via `clean_text()` (`text_utils.py`).
4. **Chunking (`rag/chunker.py`)**:
   - **Prose (`chunk_text`)**: Sentence-aware splitting (`(?<=[.!?])\s+`), max `500` words per chunk (`CHUNK_SIZE_WORDS`) with `50`-word overlap (`CHUNK_OVERLAP_WORDS`).
   - **Structured (`chunk_structured_rows`)**: `rows_per_chunk = 1` so each CSV/XLSX row and each extracted PDF table row is its own chunk (preserving accurate `pageNumber` for PDF tables).
5. **Embedding (`rag/embedder.py`)**: Encodes all chunks in batches of `32` with `all-MiniLM-L6-v2` (`normalize_embeddings=True`, `384` dimensions).
6. **FAISS Storage (`rag/faiss_store.py`)**: Builds a `faiss.IndexFlatIP(384)` index per document (inner product on normalized vectors = cosine similarity) and writes `{doc_id}.index` + `{doc_id}.meta.json` to `FAISS_INDEX_DIR`.
7. **Completion**: MongoDB `Document` updates to `processingStatus: "completed"`, `embeddingsGenerated: true`, along with extracted text, chunks, tables, and `ocrPageDetails`.

### Phase 3: Retrieval, Prompting & Streaming Chat (`chatController.js` → `ollamaService.js`)
1. **Scope Check**: Selects all user documents with `processingStatus: "completed"` and `embeddingsGenerated: true` (or filtered by `documentIds`).
2. **FAISS Search (`POST /search`)**: Embeds the user's question, searches each in-scope document's FAISS index (`k = min(top_k, index.ntotal)`), merges results by descending score, and returns the **top 5** (`defaultTopK: 5`) chunks.
3. **Prompt Assembly (`backend/services/promptBuilder.js`)**:
   - Prepends `SYSTEM_PROMPT` enforcing strict grounding (no external knowledge, no fabrication, reply `"Not found in the provided documents"` when unsupported).
   - Appends up to the last **6 messages** (`maxHistoryMessages: 6` = last 3 turns) from MongoDB `Conversation` so follow-up questions work without an extra LLM summarization call.
   - Formats the 5 retrieved chunks as `[Context 1..5]` (`Document`, `Page`, `Chunk ID`, `Content`) + the user `Question`.
4. **Streaming Generation**: Calls Ollama `POST /api/chat` (`stream: true`, `temperature: 0.1`, `top_p: 0.9`, `num_predict: 1024`, `timeoutMs: 60000`). `consumeNdjsonChunk` parses NDJSON lines and pushes SSE `event: token` chunks to the browser, then saves both messages + sources to MongoDB and emits `event: done`.

---

## 6. MongoDB Data Models (`backend/models/`)

- **`User` (`User.js`)**: `name`, `email` (unique, lowercase), `password` (hashed, `select: false`), `role` (`user`/`admin`), `isActive`, `lastLogin`, timestamps.
- **`Document` (`Document.js`)**: `user` (ref `User`), `originalName`, `storedName`, `filePath`, `fileType`, `mimeType`, `fileSize`, `pageCount`, `wordCount`, `isOcrProcessed`, `processingStatus` (`pending`/`processing`/`completed`/`failed`), `processingError`, `extractedText`, `chunks` (`chunkId`, `content`, `pageNumber`, `chunkIndex`, `startChar`, `endChar`), `tables` (Mixed, PDF-only), `ocrPageDetails` (`pageNumber`, `ocrUsed`, `confidence`), `faissIndexId`, `embeddingsGenerated`.
- **`Conversation` (`Conversation.js`)**: `user` (ref `User`), `title` (auto-generated from the first question up to 80 chars), `messages` (`role`, `content`, `sources` [`documentId`, `documentName`, `pageNumber`, `chunkId`, `relevanceScore`], `processingTimeMs`), `documentScope`, `isActive`, `messageCount`, `lastMessageAt`.

---

## 7. API Endpoints Reference

### Auth (`/api/auth`)
| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Create account and issue JWT |
| `POST` | `/api/auth/login` | Authenticate user and issue JWT |
| `GET` | `/api/auth/me` | Return current user profile (protected) |
| `POST` | `/api/auth/logout` | Logout confirmation (protected) |

### Documents (`/api/documents`, all protected)
| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/documents/upload` | Upload up to 10 files (`files` field) and trigger async indexing |
| `GET` | `/api/documents` | Paginated list (`page`, `limit`, `status`, `type`) |
| `GET` | `/api/documents/:id` | Get document details + chunks (excludes `extractedText`) |
| `GET` | `/api/documents/:id/status` | Poll `processingStatus`, `processingError`, `embeddingsGenerated` |
| `DELETE` | `/api/documents/:id` | Delete raw upload, FAISS index, and MongoDB document |

### Chat (`/api/chat`, all protected)
| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/chat` | Single-shot JSON RAG answer (`{ question, conversationId?, documentIds? }`) |
| `POST` | `/api/chat/stream` | SSE token-streaming RAG answer (`token`, `done`, `error` events) |
| `GET` | `/api/chat/conversations` | List saved conversations |
| `GET` | `/api/chat/conversations/:id` | Fetch full message thread + citations |
| `DELETE` | `/api/chat/conversations/:id` | Delete conversation |
| `GET` | `/api/chat/stats` | Dashboard metrics |

### Health & Internal Python Service
- `GET http://localhost:5001/api/health` — Node.js API health check.
- `POST http://localhost:8001/process`, `POST /search`, `DELETE /index/{doc_id}`, `GET /health` — Python FastAPI service.

---

## 8. Notable Engineering Decisions & Lessons Learned

From `README.md` and the codebase:
1. **`documentName` Citation Fix**: Chunks initially lacked the source filename, causing all UI citations to show `"Unknown"`. Fixed by passing `documentName` end-to-end (`documentController.js` → `pythonService.js` → `main.py` → `chunker.py`).
2. **Row-Level Structured Chunking**: A 10-row CSV and a 3-table PDF previously collapsed into a single `chunk_0`, mixing unrelated rows during retrieval. Fixed via `chunk_structured_rows` (`rows_per_chunk = 1`) for CSV/XLSX and extracted PDF tables.
3. **Retrieval (`top_k`) vs. Aggregation**: Broad aggregation questions (*"how many..."*, *"average..."*) can miss rows when `top_k = 5`; tuning `top_k` upward is the lever for multi-row reasoning.
4. **No Extra Summarization Call for History**: `promptBuilder.js` passes the last `6` raw messages directly to Ollama rather than adding a separate LLM summarization request per turn, keeping local latency low.

---

## 9. Local Configuration & Storage Layout (Current Setup)

- **Port `5001` Override**: macOS `ControlCe` (AirPlay Receiver) listens on port `5000`, so `backend/.env` sets `PORT=5001` and `frontend/js/api.js` sets `API_BASE = 'http://localhost:5001/api'`.
- **Active Model**: `OLLAMA_MODEL=llama3.2:1b` in `backend/.env` (tip: start a **New chat** rather than sending `"hi"` before a question, since small models can echo an earlier `"Not found in the provided documents"` turn).
- **Storage Locations**:
  - **Source & Raw Uploads**: `/Volumes/Pokodon/ProjectOllma /RAG-Studio/` (`backend/uploads/`)
  - **MongoDB (`rag_studio`)**: `/Volumes/RAGEnv/mongodb/` (via `rag_env.sparseimage`)
  - **Backend `node_modules`**: `/Volumes/RAGEnv/backend/node_modules/`
  - **Python 3.11 `venv`**: `/Users/yashchopade/.rag_studio/venv/`
  - **FAISS Vector Store**: `/Users/yashchopade/.rag_studio/vector_store/`
  - **HuggingFace Cache**: `/Users/yashchopade/.rag_studio/hf_cache/`
  - **Ollama Models**: `/Users/yashchopade/.rag_studio/ollama/`
