const Conversation = require('../models/Conversation');
const Document = require('../models/Document');
const pythonService = require('../services/pythonService');
const ollamaService = require('../services/ollamaService');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const config = require('../config');

const chat = asyncHandler(async (req, res) => {
  const { question, conversationId, documentIds } = req.body;
  const startTime = Date.now();

  let docQuery = { user: req.user._id, processingStatus: 'completed', embeddingsGenerated: true };
  if (documentIds && documentIds.length > 0) {
    docQuery._id = { $in: documentIds };
  }

  const availableDocs = await Document.find(docQuery).select('_id originalName');
  if (availableDocs.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No processed documents available. Please upload and wait for processing to complete.',
    });
  }

  const docIds = availableDocs.map((d) => d._id.toString());

  let retrievedChunks = [];
  try {
    retrievedChunks = await pythonService.searchSimilarChunks(question, docIds, config.chat.defaultTopK);
  } catch (e) {
    logger.error('FAISS search error', e.message);
  }

  // Resolve the conversation BEFORE generating the answer, so its existing
  // messages can be passed as history to the LLM (Phase 8). Capturing
  // history here — before this turn's messages are pushed below — is what
  // lets a follow-up like "what about Ian?" be understood in context of
  // the previous question, without the new turn appearing twice.
  let conversation;
  if (conversationId) {
    conversation = await Conversation.findOne({ _id: conversationId, user: req.user._id });
  }
  if (!conversation) {
    conversation = new Conversation({
      user: req.user._id,
      documentScope: docIds,
    });
  }
  const conversationHistory = conversation.messages;

  const { answer, sources } = await ollamaService.generateAnswer(
    question,
    retrievedChunks,
    availableDocs,
    conversationHistory
  );

  const processingTime = Date.now() - startTime;

  conversation.messages.push({
    role: 'user',
    content: question,
    createdAt: new Date(),
  });

  conversation.messages.push({
    role: 'assistant',
    content: answer,
    sources,
    processingTimeMs: processingTime,
    createdAt: new Date(),
  });

  await conversation.save();

  res.json({
    success: true,
    data: {
      conversationId: conversation._id,
      answer,
      sources,
      processingTimeMs: processingTime,
    },
  });
});

const chatStream = asyncHandler(async (req, res) => {
  const { question, conversationId, documentIds } = req.body;
  const startTime = Date.now();

  let docQuery = { user: req.user._id, processingStatus: 'completed', embeddingsGenerated: true };
  if (documentIds && documentIds.length > 0) {
    docQuery._id = { $in: documentIds };
  }

  const availableDocs = await Document.find(docQuery).select('_id originalName');
  if (availableDocs.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'No processed documents available. Please upload and wait for processing to complete.',
    });
  }

  const docIds = availableDocs.map((d) => d._id.toString());

  let retrievedChunks = [];
  try {
    retrievedChunks = await pythonService.searchSimilarChunks(question, docIds, config.chat.defaultTopK);
  } catch (e) {
    logger.error('FAISS search error', e.message);
  }

  let conversation;
  if (conversationId) {
    conversation = await Conversation.findOne({ _id: conversationId, user: req.user._id });
  }
  if (!conversation) {
    conversation = new Conversation({
      user: req.user._id,
      documentScope: docIds,
    });
  }
  const conversationHistory = conversation.messages;

  // SSE headers. helmet doesn't interfere with these, but they must be set
  // (and headers flushed) before any res.write() call, or the client sees
  // nothing until the connection closes instead of a live stream.
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // If the client navigates away or closes the tab mid-stream, stop trying
  // to write to a socket that's no longer there.
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  try {
    const { answer, sources } = await ollamaService.streamAnswer(
      question,
      retrievedChunks,
      availableDocs,
      conversationHistory,
      (token) => {
        if (!clientClosed) sendEvent('token', { token });
      }
    );

    if (clientClosed) return;

    const processingTime = Date.now() - startTime;

    conversation.messages.push({
      role: 'user',
      content: question,
      createdAt: new Date(),
    });
    conversation.messages.push({
      role: 'assistant',
      content: answer,
      sources,
      processingTimeMs: processingTime,
      createdAt: new Date(),
    });
    await conversation.save();

    sendEvent('done', {
      conversationId: conversation._id,
      sources,
      processingTimeMs: processingTime,
    });
    res.end();
  } catch (error) {
    logger.error('Chat stream failed', error.message);
    if (!clientClosed) {
      sendEvent('error', { message: error.message || 'Failed to generate answer' });
      res.end();
    }
  }
});

const getConversations = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search } = req.query;
  const query = { user: req.user._id, isActive: true };

  if (search) {
    query.$or = [
      { title: { $regex: search, $options: 'i' } },
      { 'messages.content': { $regex: search, $options: 'i' } },
    ];
  }

  const total = await Conversation.countDocuments(query);
  const conversations = await Conversation.find(query)
    .select('-messages.sources')
    .sort({ lastMessageAt: -1, createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(parseInt(limit))
    .populate('documentScope', 'originalName');

  res.json({
    success: true,
    data: {
      conversations,
      pagination: { total, page: parseInt(page), pages: Math.ceil(total / limit), limit: parseInt(limit) },
    },
  });
});

const getConversation = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findOne({
    _id: req.params.id,
    user: req.user._id,
  }).populate('documentScope', 'originalName');

  if (!conversation) {
    return res.status(404).json({ success: false, message: 'Conversation not found' });
  }

  res.json({ success: true, data: conversation });
});

const deleteConversation = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findOne({ _id: req.params.id, user: req.user._id });

  if (!conversation) {
    return res.status(404).json({ success: false, message: 'Conversation not found' });
  }

  await conversation.deleteOne();
  res.json({ success: true, message: 'Conversation deleted' });
});

const getStats = asyncHandler(async (req, res) => {
  const [docCount, convCount, docsByStatus] = await Promise.all([
    Document.countDocuments({ user: req.user._id }),
    Conversation.countDocuments({ user: req.user._id, isActive: true }),
    Document.aggregate([
      { $match: { user: req.user._id } },
      { $group: { _id: '$processingStatus', count: { $sum: 1 } } },
    ]),
  ]);

  const statusMap = {};
  docsByStatus.forEach((s) => (statusMap[s._id] = s.count));

  res.json({
    success: true,
    data: {
      totalDocuments: docCount,
      totalConversations: convCount,
      documentsByStatus: statusMap,
    },
  });
});

module.exports = { chat, chatStream, getConversations, getConversation, deleteConversation, getStats };