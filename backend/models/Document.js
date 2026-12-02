const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema({
  chunkId: { type: String, required: true },
  content: { type: String, required: true },
  pageNumber: { type: Number, default: 1 },
  chunkIndex: { type: Number, required: true },
  startChar: { type: Number },
  endChar: { type: Number },
});

const documentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalName: {
      type: String,
      required: true,
    },
    storedName: {
      type: String,
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    fileType: {
      type: String,
      enum: ['pdf', 'docx', 'txt', 'pptx', 'xlsx', 'csv', 'html', 'htm', 'md', 'markdown'],
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    pageCount: {
      type: Number,
      default: 1,
    },
    wordCount: {
      type: Number,
      default: 0,
    },
    isOcrProcessed: {
      type: Boolean,
      default: false,
    },
    processingStatus: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    processingError: {
      type: String,
    },
    extractedText: {
      type: String,
    },
    chunks: [chunkSchema],
    // Phase 3: tables extracted from PDF pages (currently PDF-only; other
    // formats return an empty array). Stored as Mixed since row shape
    // (variable columns) doesn't fit a fixed schema well.
    tables: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    // Phase 3: per-page OCR metadata — whether OCR ran for that page and
    // Tesseract's average word-level confidence (0-100, null if OCR didn't run)
    ocrPageDetails: [
      {
        pageNumber: { type: Number },
        ocrUsed: { type: Boolean },
        confidence: { type: Number },
      },
    ],
    faissIndexId: {
      type: String,
    },
    embeddingsGenerated: {
      type: Boolean,
      default: false,
    },
    metadata: {
      type: Map,
      of: String,
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ user: 1, originalName: 1 });
documentSchema.index({ user: 1, processingStatus: 1 });

module.exports = mongoose.model('Document', documentSchema);
