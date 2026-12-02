const path = require('path');
const fs = require('fs');
const Document = require('../models/Document');
const pythonService = require('../services/pythonService');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');

const uploadDocuments = asyncHandler(async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ success: false, message: 'No files uploaded' });
  }

  const createdDocs = [];

  for (const file of req.files) {
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    const doc = await Document.create({
      user: req.user._id,
      originalName: file.originalname,
      storedName: file.filename,
      filePath: file.path,
      fileType: ext,
      mimeType: file.mimetype,
      fileSize: file.size,
      processingStatus: 'pending',
    });
    createdDocs.push(doc);

    // Trigger async processing (fire-and-forget)
    processDocumentAsync(doc._id, file.path, ext, doc.originalName);
  }

  res.status(201).json({
    success: true,
    message: `${createdDocs.length} file(s) uploaded and queued for processing`,
    documents: createdDocs,
  });
});

const processDocumentAsync = async (docId, filePath, fileType, documentName) => {
  try {
    await Document.findByIdAndUpdate(docId, { processingStatus: 'processing' });

    // documentName is passed through so FAISS-stored chunks carry the real
    // filename in their metadata (fixes citations previously showing "Unknown")
    const result = await pythonService.processDocument(docId.toString(), filePath, fileType, documentName);

    await Document.findByIdAndUpdate(docId, {
      processingStatus: 'completed',
      extractedText: result.extractedText,
      chunks: result.chunks,
      pageCount: result.pageCount || 1,
      wordCount: result.wordCount || 0,
      isOcrProcessed: result.ocrUsed || false,
      embeddingsGenerated: true,
      faissIndexId: result.faissIndexId,
      tables: result.tables || [],
      ocrPageDetails: result.ocrPageDetails || [],
    });
  } catch (error) {
    logger.error(`Document processing failed for ${docId}`, error.message);
    await Document.findByIdAndUpdate(docId, {
      processingStatus: 'failed',
      processingError: error.message,
    });
  }
};

const getDocuments = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status, type } = req.query;
  const query = { user: req.user._id };

  if (status) query.processingStatus = status;
  if (type) query.fileType = type;

  const total = await Document.countDocuments(query);
  const documents = await Document.find(query)
    .select('-extractedText -chunks')
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(parseInt(limit));

  res.json({
    success: true,
    data: {
      documents,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / limit),
        limit: parseInt(limit),
      },
    },
  });
});

const getDocument = asyncHandler(async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, user: req.user._id }).select('-extractedText');

  if (!doc) {
    return res.status(404).json({ success: false, message: 'Document not found' });
  }

  res.json({ success: true, data: doc });
});

const deleteDocument = asyncHandler(async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, user: req.user._id });

  if (!doc) {
    return res.status(404).json({ success: false, message: 'Document not found' });
  }

  if (fs.existsSync(doc.filePath)) {
    fs.unlinkSync(doc.filePath);
  }

  if (doc.embeddingsGenerated) {
    try {
      await pythonService.deleteDocumentIndex(doc._id.toString());
    } catch (e) {
      logger.error('Failed to remove FAISS index', e.message);
    }
  }

  await doc.deleteOne();

  res.json({ success: true, message: 'Document deleted successfully' });
});

const getDocumentStatus = asyncHandler(async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, user: req.user._id }).select(
    'processingStatus processingError embeddingsGenerated'
  );

  if (!doc) {
    return res.status(404).json({ success: false, message: 'Document not found' });
  }

  res.json({ success: true, data: doc });
});

module.exports = { uploadDocuments, getDocuments, getDocument, deleteDocument, getDocumentStatus };
