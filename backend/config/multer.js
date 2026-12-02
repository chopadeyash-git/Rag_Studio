const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('./index');

const uploadDir = path.join(__dirname, '..', config.upload.dir);
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}-${file.originalname}`);
  },
});

// Phase 2: extended to match the parsers now registered in
// python_service/rag/parsers/__init__.py. Each extension here has a
// corresponding parser on the Python side — don't add one without the other,
// or files will upload successfully and then fail during processing.
const allowedMimes = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', // .pptx
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
  'text/csv',
  'application/vnd.ms-excel', // some browsers report .csv as this
  'text/html',
];
const allowedExts = ['.pdf', '.docx', '.txt', '.pptx', '.xlsx', '.csv', '.html', '.htm', '.md', '.markdown'];

// Markdown mimetype reporting is genuinely inconsistent across OS/browsers
// (often sent as text/markdown, text/plain, or application/octet-stream).
// Rather than weakening the mimetype check for every extension, this
// fallback applies ONLY to .md/.markdown, and only accepts the mimetypes
// realistically sent for that extension — a spoofed .pdf still can't slip
// through as octet-stream.
const markdownExts = ['.md', '.markdown'];
const markdownFallbackMimes = ['text/markdown', 'text/plain', 'application/octet-stream'];

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();

  const isAllowedByMainList = allowedMimes.includes(file.mimetype) && allowedExts.includes(ext);
  const isAllowedMarkdown = markdownExts.includes(ext) && markdownFallbackMimes.includes(file.mimetype);

  if (isAllowedByMainList || isAllowedMarkdown) {
    cb(null, true);
  } else {
    cb(new Error('Unsupported file type. Allowed: PDF, DOCX, TXT, PPTX, XLSX, CSV, HTML, Markdown'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.upload.maxFileSize,
  },
});

module.exports = upload;
