# RAG Studio — Architecture Diagram

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Client Layer (:3000)"]
        UI["Static Frontend (HTML / CSS / JS)<br/>login, register, dashboard, upload, documents, chat, history"]
    end

    subgraph Backend["Application Layer — Node.js / Express (:5001)"]
        GW["Express API + Middleware<br/>Helmet, CORS, Rate Limit, JWT protect"]
        AC["authController.js"]
        DC["documentController.js<br/>Multer upload + async pipeline"]
        CC["chatController.js<br/>RAG search + SSE streaming"]
        PS["pythonService.js (Axios)"]
        OS["ollamaService.js + promptBuilder.js"]
        GW --> AC
        GW --> DC
        GW --> CC
        DC --> PS
        CC --> PS
        CC --> OS
    end

    subgraph Python["AI / RAG Microservice — Python FastAPI (:8001)"]
        API["main.py (/process, /search, /index, /health)"]
        DP["DocumentProcessor (rag/parsers/)<br/>PDF+OCR, DOCX, TXT, PPTX, XLSX, CSV, HTML, MD"]
        CH["chunker.py<br/>Prose (500w/50w) + Row-level (CSV/XLSX/Tables)"]
        EM["embedder.py<br/>sentence-transformers (all-MiniLM-L6-v2, dim 384)"]
        FS["faiss_store.py<br/>IndexFlatIP (cosine similarity)"]
        API --> DP --> CH --> EM --> FS
    end

    subgraph Storage["Data & Model Stores"]
        MG[("MongoDB (:27017 / rag_studio)<br/>User, Document, Conversation")]
        UP[("Disk Uploads<br/>backend/uploads/")]
        VS[("FAISS Vector Store<br/>{doc_id}.index + .meta.json")]
        OL["Ollama Server (:11434)<br/>llama3.2:1b"]
    end

    UI -->|"REST & SSE (Bearer JWT)"| GW
    AC --> MG
    DC --> MG
    CC --> MG
    DC --> UP
    PS -->|"HTTP JSON"| API
    FS --> VS
    OS -->|"POST /api/chat (NDJSON stream)"| OL
```

---

## 2. Document Ingestion Flow (Upload → Index)

```mermaid
flowchart LR
    A["User uploads files<br/>(upload.html)"] --> B["Multer saves raw file<br/>(backend/uploads/)"]
    B --> C["MongoDB Document<br/>status: pending"]
    C --> D["Async trigger<br/>status: processing"]
    D --> E["Python POST /process"]
    E --> F["Format Parser<br/>(+ Tesseract OCR if PDF < 100 chars)"]
    F --> G["Chunker<br/>(Prose or Row-by-Row)"]
    G --> H["Embedder<br/>(all-MiniLM-L6-v2)"]
    H --> I["FAISS IndexFlatIP<br/>(.index + .meta.json)"]
    I --> J["MongoDB Document<br/>status: completed"]
```

---

## 3. Query & Streaming Chat Flow (Ask → Grounded Answer)

```mermaid
flowchart LR
    Q["User question<br/>(chat.html)"] --> R["POST /api/chat/stream"]
    R --> S["Load completed doc IDs<br/>& last 6 history msgs"]
    S --> T["Python POST /search<br/>(top 5 chunks across user docs)"]
    T --> U["promptBuilder.js<br/>(SYSTEM_PROMPT + history + context)"]
    U --> V["Ollama POST /api/chat<br/>(stream: true, temp 0.1)"]
    V --> W["SSE token events<br/>to browser"]
    W --> X["Save messages & sources<br/>to MongoDB Conversation"]
```
