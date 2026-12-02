# RAG Studio — End-to-End Workflow

This document explains how **RAG Studio** works end-to-end across its frontend, Node.js backend, Python RAG service, MongoDB, FAISS vector store, and local Ollama LLM.

---

## 1. System Architecture & Local Setup

```mermaid
flowchart LR
    U["Browser UI (:3000)"] -->|"REST + SSE (Bearer JWT)"| N["Node.js / Express API (:5001)"]
    N -->|"User, Document, Conversation"| M["MongoDB (:27017 / rag_studio)"]
    N -->|"Raw Uploaded Files"| D["backend/uploads/"]
    N -->|"POST /process, /search, DELETE /index"| P["Python FastAPI RAG Service (:8001)"]
    P -->|"Read/Write .index & .meta.json"| F["FAISS Vector Store"]
    N -->|"POST /api/chat (stream & non-stream)"| O["Ollama Server (:11434 / llama3.2:1b)"]
```

### Components
| Layer | Location / Entry Point | Port | Responsibility |
|---|---|---|---|
| **Frontend** | `frontend/` (`api.js`, `auth.js`, `upload.js`, `documents.js`, `chat.js`, `history.js`, `dashboard.js`) | `3000` | Static HTML/CSS/JS UI calling `http://localhost:5001/api` |
| **Node.js API** | `backend/server.js` | `5001` | Auth (JWT), file upload (Multer), orchestration, MongoDB persistence, Ollama streaming |
| **Python RAG Service** | `python_service/main.py` | `8001` | Format parsing, OCR fallback, chunking, `all-MiniLM-L6-v2` embeddings, FAISS search |
| **MongoDB** | `mongodb://localhost:27017/rag_studio` | `27017` | Stores `User`, `Document`, and `Conversation` collections |
| **Ollama** | `http://localhost:11434` (`llama3.2:1b`) | `11434` | Local LLM inference for grounded Q&A |

> **Why port `5001`?** On macOS, AirPlay Receiver (`ControlCe`) listens on port `5000`, so `backend/.env` sets `PORT=5001` and `frontend/js/api.js` sets `API_BASE = 'http://localhost:5001/api'`.

---

## 2. Step-by-Step End-to-End Workflow

### Phase A: Authentication (`register.html` / `login.html`)
1. User signs up (`POST /api/auth/register`) or logs in (`POST /api/auth/login`) via `authController.js`.
2. MongoDB stores the user (`User` model with hashed password).
3. The backend returns a signed JWT (`JWT_EXPIRES_IN=7d`).
4. The frontend stores the token in `localStorage` and attaches `Authorization: Bearer <token>` on all subsequent `/api/documents` and `/api/chat` requests (`middleware/auth.js` `protect`).

---

### Phase B: Document Upload & Indexing (`upload.html` → `documents.html`)

```mermaid
sequenceDiagram
    participant UI as Frontend (upload.js)
    participant API as Node Backend (documentController.js)
    participant DB as MongoDB
    participant PY as Python Service (main.py)
    participant FS as FAISS Store

    UI->>API: POST /api/documents/upload (multipart files, max 10, 50MB/file)
    API->>API: Multer saves file to backend/uploads/
    API->>DB: Create Document (processingStatus: "pending")
    API-->>UI: 201 Created (queued for processing)
    API->>DB: Update status -> "processing"
    API->>PY: POST /process { doc_id, file_path, file_type, document_name }
    PY->>PY: Parse format (parsers/) + OCR fallback if PDF page < 100 chars
    PY->>PY: Chunk (500 words/50 overlap prose OR row-by-row for CSV/XLSX/tables)
    PY->>PY: Encode normalized embeddings (all-MiniLM-L6-v2, dim=384)
    PY->>FS: Write {doc_id}.index (IndexFlatIP) + {doc_id}.meta.json
    PY-->>API: extractedText, chunks, pageCount, wordCount, ocrUsed, tables
    API->>DB: Update Document -> processingStatus: "completed", embeddingsGenerated: true
    UI->>API: Poll GET /api/documents or GET /api/documents/:id/status
```

1. **Upload (`POST /api/documents/upload`)**:
   - Multer (`backend/config/multer.js`) validates extension + MIME type and saves files to `backend/uploads/` (up to `10` files per request, `50 MB` max file size by default).
   - Supported types (`PARSER_REGISTRY` in `python_service/rag/parsers/__init__.py`): `.pdf`, `.docx`, `.txt`, `.pptx`, `.xlsx`, `.csv`, `.html`/`.htm`, `.md`/`.markdown`.
   - `documentController.js` creates a MongoDB `Document` record with `processingStatus: 'pending'`, immediately triggers `processDocumentAsync(...)` in the background, and returns `201`.
2. **Parsing & Extraction (`python_service/rag/document_processor.py`)**:
   - Updates MongoDB status to `'processing'` and calls Python `POST /process`.
   - Dispatches to the format-specific parser (`pdf_parser.py`, `docx_parser.py`, `pptx_parser.py`, `xlsx_parser.py`, `csv_parser.py`, `html_parser.py`, `markdown_parser.py`, `txt_parser.py`).
   - For PDFs, `pdfplumber` extracts text and tables; pages with fewer than `100` extracted characters trigger OCR fallback (`pdf2image` + `pytesseract` at `200` DPI).
3. **Chunking (`rag/chunker.py`)**:
   - **Prose formats** (PDF, DOCX, TXT, PPTX, HTML, MD): sentence-aware chunks of `500` words with `50`-word overlap.
   - **Structured data** (CSV/XLSX rows and extracted PDF table rows): row-based chunks (`rows_per_chunk=1`) so individual rows stay independently searchable.
4. **Embeddings & Vector Index (`rag/embedder.py`, `rag/faiss_store.py`)**:
   - `Embedder` encodes chunks using `sentence-transformers` (`all-MiniLM-L6-v2`) with `normalize_embeddings=True`.
   - `FAISSStore` builds a `faiss.IndexFlatIP` index (cosine similarity via inner product on normalized vectors) and writes `<doc_id>.index` and `<doc_id>.meta.json` into `FAISS_INDEX_DIR`.
5. **Completion**:
   - Node.js updates MongoDB with `processingStatus: 'completed'`, `embeddingsGenerated: true`, `extractedText`, `chunks`, `pageCount`, `wordCount`, `isOcrProcessed`, `tables`, and `ocrPageDetails` (or `'failed'` with `processingError` if an error occurred).

---

### Phase C: Grounded Q&A & Streaming Chat (`chat.html` → `history.html`)

```mermaid
sequenceDiagram
    participant UI as Frontend (chat.js / api.js)
    participant API as Node Backend (chatController.js)
    participant DB as MongoDB
    participant PY as Python Service (/search)
    participant LLM as Ollama (/api/chat)

    UI->>API: POST /api/chat/stream { question, conversationId?, documentIds? }
    API->>DB: Find user's completed documents (processingStatus="completed", embeddingsGenerated=true)
    API->>PY: POST /search { query: question, doc_ids, top_k: 5 }
    PY->>PY: Embed question -> search each doc's FAISS index -> top 5 chunks
    PY-->>API: Ranked chunks with documentName, pageNumber, chunkId, score
    API->>DB: Load Conversation (last 6 messages max) or create new Conversation
    API->>API: promptBuilder.buildMessages(SYSTEM_PROMPT, history, context, question)
    API->>LLM: POST /api/chat { model, messages, stream: true, temperature: 0.1 }
    loop NDJSON stream
        LLM-->>API: Token chunk
        API-->>UI: SSE event: token { token }
    end
    API->>DB: Save user + assistant messages & sources to Conversation
    API-->>UI: SSE event: done { conversationId, sources, processingTimeMs }
```

1. **Document Scope**:
   - `chat.js` checks `GET /api/documents?status=completed&limit=1` to confirm at least one document is processed before enabling chat.
   - `chatController.js` (`chat` for JSON, `chatStream` for SSE) queries all user documents with `processingStatus: 'completed'` and `embeddingsGenerated: true` (or filtered by `documentIds` if provided).
2. **Semantic Retrieval (`POST /search`)**:
   - Python embeds the user's question and searches across each selected document's FAISS index, returning the top `5` (`DEFAULT_TOP_K = 5`) chunks sorted by cosine similarity score descending.
3. **Prompt Assembly (`backend/services/promptBuilder.js`)**:
   - Prepends `SYSTEM_PROMPT`, which enforces:
     - Answer **only** from the retrieved document context.
     - Never hallucinate or use external knowledge.
     - Reply `"Not found in the provided documents"` if the answer isn't in the retrieved context.
   - Includes up to the last `6` messages (`maxHistoryMessages: 6`, i.e., last 3 exchanges) from the MongoDB `Conversation` so follow-up questions resolve in context.
   - Appends the formatted `[Context 1..N]` chunks (with `Document`, `Page`, `Chunk ID`, `Content`) and the current `Question`.
4. **LLM Generation & Live Streaming (`backend/services/ollamaService.js`)**:
   - Calls Ollama `POST /api/chat` (`temperature: 0.1`, `top_p: 0.9`, `num_predict: 1024`) with `stream: true`.
   - Parses Ollama's NDJSON stream (`consumeNdjsonChunk`) and forwards tokens to the browser over SSE (`event: token`, `event: done`, `event: error`).
   - Persists both the user question and the assistant answer + source citations (`documentId`, `documentName`, `pageNumber`, `chunkId`, `relevanceScore`) into MongoDB (`Conversation`).
5. **Tip for Small Models (`llama3.2:1b`)**:
   - Avoid sending greetings like `"hi"` in a thread before document questions; if the previous assistant turn in history is `"Not found in the provided documents"`, small models can echo that fallback on the next turn. Start a **New chat** for a clean context window.

---

### Phase D: Document Deletion & History Management
- **Delete Document (`DELETE /api/documents/:id`)**: Removes the raw file from `backend/uploads/`, calls Python `DELETE /index/:doc_id` to remove `.index` and `.meta.json` from FAISS storage (and its in-memory cache), and deletes the MongoDB `Document` record.
- **Conversation History (`history.html`)**: Lists (`GET /api/chat/conversations`), opens (`GET /api/chat/conversations/:id`), and deletes (`DELETE /api/chat/conversations/:id`) saved chats, while `GET /api/chat/stats` powers dashboard metrics (`dashboard.html`).

---

## 3. Where Everything Is Stored Locally

| Data | Current Path |
|---|---|
| **Source Code** | `/Volumes/Pokodon/ProjectOllma /RAG-Studio/` |
| **Uploaded Raw Files** | `/Volumes/Pokodon/ProjectOllma /RAG-Studio/backend/uploads/` |
| **MongoDB (`rag_studio`)** | `/Volumes/RAGEnv/mongodb/` (backed by `/Volumes/Pokodon/ProjectOllma /rag_env.sparseimage`) |
| **Backend `node_modules`** | `/Volumes/RAGEnv/backend/node_modules/` |
| **Python 3.11 `venv`** | `/Users/yashchopade/.rag_studio/venv/` |
| **FAISS Indexes (`.index`, `.meta.json`)** | `/Users/yashchopade/.rag_studio/vector_store/` |
| **HuggingFace Embedding Cache** | `/Users/yashchopade/.rag_studio/hf_cache/` |
| **Ollama Models (`llama3.2:1b`)** | `/Users/yashchopade/.rag_studio/ollama/` |
