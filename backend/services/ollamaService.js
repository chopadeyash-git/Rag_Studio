const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');
const promptBuilder = require('./promptBuilder');

const buildSources = (retrievedChunks) =>
  retrievedChunks.map((chunk) => ({
    documentId: chunk.documentId,
    documentName: chunk.documentName,
    pageNumber: chunk.pageNumber,
    chunkId: chunk.chunkId,
    relevanceScore: chunk.score,
  }));

/**
 * Feeds one raw chunk of Ollama's NDJSON stream (one JSON object per line,
 * but chunk boundaries from the HTTP stream do NOT line up with line
 * boundaries — a line can be split across two chunks, or one chunk can
 * contain several lines) into a buffer, extracts every complete line,
 * parses it, and calls onObj for each. Returns the leftover partial line
 * to prepend to the next chunk.
 *
 * Exported separately from streamAnswer so this parsing logic — the part
 * most likely to have a subtle bug — can be unit tested without needing a
 * real Ollama connection.
 */
const consumeNdjsonChunk = (buffer, rawChunk, onObj) => {
  buffer += rawChunk;
  const lines = buffer.split('\n');
  const remainder = lines.pop(); // last element has no trailing \n yet — may be incomplete

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      onObj(JSON.parse(trimmed));
    } catch (e) {
      logger.warn('Skipping malformed NDJSON line from Ollama', trimmed.slice(0, 100));
    }
  }

  return remainder;
};

/**
 * Non-streaming answer generation (used by the original /api/chat endpoint,
 * kept for any caller that wants a single JSON response instead of SSE).
 */
const generateAnswer = async (question, retrievedChunks, availableDocs, conversationHistory = []) => {
  const messages = promptBuilder.buildMessages(question, retrievedChunks, conversationHistory);

  let answer = 'Not found in the provided documents';

  try {
    const response = await axios.post(
      `${config.ollama.baseUrl}/api/chat`,
      {
        model: config.ollama.model,
        messages,
        stream: false,
        options: {
          temperature: config.ollama.temperature,
          top_p: config.ollama.topP,
          num_predict: config.ollama.numPredict,
        },
      },
      { timeout: config.ollama.timeoutMs }
    );

    if (response.data && response.data.message && response.data.message.content) {
      answer = response.data.message.content.trim();
    }
  } catch (error) {
    logger.error('Ollama error', error.message);
    if (retrievedChunks.length === 0) {
      answer = 'Not found in the provided documents';
    } else {
      throw new Error(`Failed to generate answer: ${error.message}`);
    }
  }

  return { answer, sources: buildSources(retrievedChunks) };
};

/**
 * Streaming answer generation — Phase 10. Calls Ollama with stream: true,
 * and invokes onToken(text) for each piece of content as it arrives.
 * Returns the same shape as generateAnswer once the stream ends, so the
 * caller can still save the full answer + sources to the conversation.
 */
const streamAnswer = async (question, retrievedChunks, availableDocs, conversationHistory = [], onToken) => {
  const messages = promptBuilder.buildMessages(question, retrievedChunks, conversationHistory);
  let fullAnswer = '';

  const response = await axios.post(
    `${config.ollama.baseUrl}/api/chat`,
    {
      model: config.ollama.model,
      messages,
      stream: true,
      options: {
        temperature: config.ollama.temperature,
        top_p: config.ollama.topP,
        num_predict: config.ollama.numPredict,
      },
    },
    {
      timeout: config.ollama.timeoutMs,
      responseType: 'stream',
    }
  );

  let buffer = '';

  await new Promise((resolve, reject) => {
    response.data.on('data', (chunk) => {
      buffer = consumeNdjsonChunk(buffer, chunk.toString('utf8'), (obj) => {
        const piece = obj?.message?.content || '';
        if (piece) {
          fullAnswer += piece;
          onToken(piece);
        }
      });
    });

    response.data.on('end', () => {
      // Flush any final partial line still sitting in the buffer
      const trimmed = buffer.trim();
      if (trimmed) {
        try {
          const obj = JSON.parse(trimmed);
          const piece = obj?.message?.content || '';
          if (piece) {
            fullAnswer += piece;
            onToken(piece);
          }
        } catch (e) {
          logger.warn('Skipping malformed final NDJSON line from Ollama', trimmed.slice(0, 100));
        }
      }
      resolve();
    });

    response.data.on('error', (err) => {
      logger.error('Ollama stream error', err.message);
      reject(err);
    });
  });

  if (!fullAnswer) {
    fullAnswer = 'Not found in the provided documents';
  }

  return { answer: fullAnswer, sources: buildSources(retrievedChunks) };
};

module.exports = { generateAnswer, streamAnswer, consumeNdjsonChunk };