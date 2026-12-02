# RAG Studio — Document Intelligence Platform

A full-stack Retrieval-Augmented Generation (RAG) web application.
Upload PDFs, Word docs, PowerPoint decks, Excel sheets, CSVs, HTML, or
Markdown — then ask questions. Answers are grounded strictly in your
documents, with live streaming responses and conversation memory. No
hallucinated facts, no external knowledge.

---

## Architecture

```
rag-studio/
├── backend/                     Node.js + Express API (MVC)
│   ├── config/                  Centralized config, DB connection, Multer setup
│   │   ├── index.js             Single source of truth for all env-derived settings
│   │   ├── database.js
│   │   └── multer.js
│   ├── controllers/             authController, documentController, chatController
│   ├── middleware/               auth, errorHandler, validation
│   ├── models/                  User, Document, Conversation (MongoDB)
│   ├── routes/                  auth, documents, chat
│   ├── services/
│   │   ├── pythonService.js     Talks to the Python RAG service
│   │   ├── ollamaService.js     LLM calls — both single-shot and streaming
│   │   └── promptBuilder.js     System prompt + conversation history assembly
│   ├── utils/
│   │   ├── logger.js            Leveled logging (replaces raw console.*)
│   │   └── asyncHandler.js      Wraps async route handlers
│   ├── uploads/                 Stored document files
│   └── server.js
│
├── python_service/               FastAPI RAG service
│   ├── rag/
│   │   ├── config.py            Centralized config (mirrors backend/config/index.js)
│   │   ├── text_utils.py        Shared text-cleaning helper
│   │   ├── chunker.py           Prose chunking (sentence-aware) + structured
│   │   │                        row-based chunking (CSV/XLSX rows, PDF tables)
│   │   ├── document_processor.py  Thin orchestrator — dispatches to parsers
│   │   ├── embedder.py          sentence-transformers embeddings
│   │   ├── faiss_store.py       FAISS vector store
│   │   └── parsers/             One file per supported format
│   │       ├── base.py          Shared parser interface
│   │       ├── pdf_parser.py    Text + OCR fallback + table extraction +
│   │       │                    per-page OCR confidence
│   │       ├── docx_parser.py
│   │       ├── txt_parser.py
│   │       ├── pptx_parser.py   Slides, tables, and speaker notes
│   │       ├── xlsx_parser.py   Every sheet, row-by-row
│   │       ├── csv_parser.py    Row-by-row, header-aware
│   │       ├── html_parser.py   Visible text only (scripts/styles stripped)
│   │       └── markdown_parser.py
│   ├── main.py                  FastAPI app (process / search / stream)
│   └── requirements.txt
│
└── frontend/                     Vanilla HTML/CSS/JS
    ├── login.html / register.html
    ├── dashboard.html
    ├── upload.html
    ├── documents.html
    ├── chat.html
    ├── history.html
    ├── css/                      style.css, components.css
    ├── assets/                   sidebar.html (shared nav, collapsible)
    └── js/                       api.js, auth.js, dashboard.js, upload.js,
                                   documents.js, chat.js, history.js
```

---

## Features

- **Multi-format document processing** — PDF, DOCX, TXT, PPTX, XLSX, CSV, HTML, Markdown, each with a dedicated parser behind a common interface (`rag/parsers/`)
- **OCR fallback** for scanned PDF pages, with per-page confidence scoring (`pytesseract`)
- **Table extraction** from PDFs (`pdfplumber`), independently retrievable from surrounding prose
- **Row-level chunking for structured data** — CSV/XLSX rows and PDF-embedded tables are chunked one row at a time rather than as a single blob, so a query about one row doesn't pull in unrelated rows (see *Notable Engineering Decisions* below)
- **Conversation memory** — recent turns are passed to the LLM so follow-up questions ("what about Ian?") resolve correctly, without adding a separate summarization call
- **Streaming responses** — answers render token-by-token via Server-Sent Events instead of waiting for the full response
- **Strict grounding** — the system prompt enforces that answers come only from retrieved document context; unsupported questions get an explicit "Not found in the provided documents"

---

## Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| Node.js | 18+ | https://nodejs.org |
| Python | 3.10+ | https://python.org |
| MongoDB | 6+ | https://mongodb.com or MongoDB Atlas |
| Ollama | latest | https://ollama.ai |
| Tesseract OCR | 5+ | For scanned PDF support |
| Poppler | latest | For pdf2image (PDF → image conversion) |

---

## Setup Instructions

### 1. Clone the project

```bash
git clone <your-repo-url>
cd rag-studio
```

### 2. Install system dependencies

**macOS:**
```bash
brew install tesseract poppler
```

**Ubuntu / Debian:**
```bash
sudo apt-get update
sudo apt-get install -y tesseract-ocr poppler-utils
```

**Windows:**
- Tesseract: https://github.com/UB-Mannheim/tesseract/wiki
- Poppler: https://github.com/oschwartz10612/poppler-windows/releases

### 3. Install and start Ollama

```bash
# macOS / Linux
curl -fsSL https://ollama.ai/install.sh | sh

# Pull the model (choose one)
ollama pull llama3
# or
ollama pull mistral

# Start Ollama server (it usually auto-starts)
ollama serve
```

### 4. Configure the Backend

```bash
cd backend
cp .env.example .env
```

Edit `backend/.env`:
```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/rag_studio
JWT_SECRET=your_very_long_random_secret_here
OLLAMA_MODEL=llama3
PYTHON_SERVICE_URL=http://localhost:8001
```

Install dependencies:
```bash
npm install
```

### 5. Configure and Start the Python Service

```bash
cd ../python_service
cp .env.example .env

# Create a virtual environment (recommended)
python3 -m venv venv
source venv/bin/activate          # Linux/macOS
# venv\Scripts\activate           # Windows

# Install dependencies
pip install -r requirements.txt
```

> **Note:** `torch` can be large (~2GB). For CPU-only environments use:
> ```bash
> pip install torch --index-url https://download.pytorch.org/whl/cpu
> pip install -r requirements.txt
> ```

Start the Python service:
```bash
python main.py
# Service runs on http://localhost:8001
```

### 6. Start the Backend

```bash
cd ../backend
npm start
# API runs on http://localhost:5000
```

For development with auto-reload:
```bash
npm run dev
```

### 7. Serve the Frontend

The frontend is pure static HTML — serve it with any static server:

```bash
# Using Node.js serve package
npx serve frontend -p 3000

# Using Python
cd frontend && python3 -m http.server 3000
```

Visit: **http://localhost:3000**

---

## Usage Flow

1. **Register** a new account at `/register.html`
2. **Upload** documents (PDF, DOCX, TXT, PPTX, XLSX, CSV, HTML, or Markdown) at `/upload.html`
3. **Wait** for processing (status changes from `pending` → `processing` → `completed`)
4. **Chat** at `/chat.html` — ask questions, with answers streaming in live and follow-up questions understood in context
5. View **history** at `/history.html`

---

## API Reference

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/auth/logout` | Logout |

### Documents
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/documents/upload` | Upload files (multipart/form-data, field: `files`) |
| GET | `/api/documents` | List documents (query: `page`, `limit`, `status`, `type`) |
| GET | `/api/documents/:id` | Get single document |
| GET | `/api/documents/:id/status` | Poll processing status |
| DELETE | `/api/documents/:id` | Delete document |

### Chat
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/chat` | Send question, get full JSON response (body: `{ question, conversationId? }`) |
| POST | `/api/chat/stream` | Same, but streams the answer via Server-Sent Events |
| GET | `/api/chat/conversations` | List conversations |
| GET | `/api/chat/conversations/:id` | Get full conversation |
| DELETE | `/api/chat/conversations/:id` | Delete conversation |
| GET | `/api/chat/stats` | Dashboard stats |

### Python Service (internal)
| Method | Endpoint | Description |
|---|---|---|
| POST | `/process` | Process document (extraction + chunking + embedding) |
| POST | `/search` | Similarity search |
| DELETE | `/index/:doc_id` | Remove document index |
| GET | `/health` | Health check |

---

## RAG Pipeline Details

```
Document Upload
     ↓
Format Dispatch (rag/parsers/ — PDF, DOCX, TXT, PPTX, XLSX, CSV, HTML, MD)
     ↓
Text Extraction
     ├─ PDF: pdfplumber, OCR fallback if page text < 100 chars,
     │       table extraction (page.extract_tables())
     ├─ Office formats: python-docx / python-pptx / openpyxl
     └─ CSV/HTML/MD: stdlib csv / BeautifulSoup / markdown → text
     ↓
Text Cleaning (whitespace normalization, char filtering)
     ↓
Chunking
     ├─ Prose (PDF/DOCX/TXT/PPTX/HTML/MD): sentence-aware, 500 words,
     │   50-word overlap
     └─ Structured (CSV/XLSX rows, PDF tables): one row per chunk —
         keeps individual rows independently retrievable instead of
         collapsing an entire table into a single chunk
     ↓
Embedding Generation (sentence-transformers: all-MiniLM-L6-v2)
     ↓
FAISS Index (IndexFlatIP, cosine similarity via normalized embeddings)
     ↓
Saved to disk (/vector_store/{doc_id}.index + .meta.json)
```

```
User Question
     ↓
Query Embedding
     ↓
FAISS Search across all user's processed documents (top-K chunks)
     ↓
Conversation history (last few turns) + retrieved context assembled
into the prompt (services/promptBuilder.js)
     ↓
Ollama generates the answer
     ├─ /api/chat        → full response returned as one JSON payload
     └─ /api/chat/stream → tokens streamed to the client via SSE as
                            they're generated
     ↓
If no supporting context → "Not found in the provided documents"
     ↓
Answer + Sources returned, saved to MongoDB (Conversation model)
```

---

## Notable Engineering Decisions

A few things worth calling out that came from actually testing the system
against real data, not just designing it on paper:

- **`documentName` bug**: chunks were originally stored without the source
  filename, so every citation shown to the user read "Unknown." Traced to
  a missing field in the chunking step and fixed by threading the
  filename through the whole pipeline (Node → FastAPI → chunker).
- **Row-collapse in structured data**: a 10-row CSV and a 3-table PDF both
  initially collapsed into a single chunk each, since they were small
  enough to fit under the prose chunker's word limit. This caused
  retrieval to blend unrelated rows together (e.g. a Customer Support
  employee's row appearing in a "Finance department" answer). Fixed with
  a dedicated row-based chunking path for CSV/XLSX and PDF tables,
  verified with targeted before/after tests.
- **Retrieval vs. reasoning**: aggregation questions (counts, averages,
  "which is highest") depend on the LLM correctly reasoning over multiple
  retrieved rows — that's a distinct failure mode from retrieval itself,
  and increasing `top_k` for that class of question (rather than trusting
  the default of 5) is the next lever, not further chunking changes.

---

## Environment Variables

### backend/.env
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/rag_studio
JWT_SECRET=change_me_to_a_long_random_string
JWT_EXPIRES_IN=7d
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3
PYTHON_SERVICE_URL=http://localhost:8001
MAX_FILE_SIZE=52428800
UPLOAD_DIR=uploads
FRONTEND_URL=http://localhost:3000
```

### python_service/.env
```env
PYTHON_SERVICE_PORT=8001
FAISS_INDEX_DIR=./vector_store
EMBEDDING_MODEL=all-MiniLM-L6-v2
```

---

## Troubleshooting

**MongoDB connection fails:**
- Ensure MongoDB is running: `sudo systemctl start mongod` (Linux) or `brew services start mongodb-community` (macOS)

**Ollama not responding:**
- Start it: `ollama serve`
- Test: `curl http://localhost:11434/api/tags`

**Python service crashes on import:**
- Activate your virtualenv: `source venv/bin/activate`
- Reinstall: `pip install -r requirements.txt`
- New dependencies were added for multi-format support (`python-pptx`, `openpyxl`, `beautifulsoup4`, `Markdown`) — re-run `pip install -r requirements.txt` if upgrading from an earlier version

**OCR not working:**
- Verify Tesseract: `tesseract --version`
- Verify Poppler: `pdftoppm -v`

**Embeddings slow on first use:**
- The sentence-transformer model (~90MB) downloads automatically on first run. Subsequent runs use the cache.

**CORS errors in browser:**
- Ensure `FRONTEND_URL` in `backend/.env` matches your actual frontend URL

**Streaming responses don't appear (chat.html hangs on "thinking"):**
- Confirm the Node backend and Python service were restarted after pulling streaming-related changes
- Check the browser console — SSE parsing errors surface there, not as a toast

---

## Production Notes

- Use `NODE_ENV=production` and a process manager like PM2
- Store secrets in environment variables, never in code — double-check `.env` is in `.gitignore` before pushing
- Use MongoDB Atlas or a managed database service
- Add HTTPS via nginx or a reverse proxy
- FAISS indices are stored on disk — back them up alongside MongoDB