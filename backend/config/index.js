/**
 * Centralized configuration.
 *
 * Every environment variable the backend depends on is read exactly once,
 * here, with an explicit default. Other modules import `config` instead of
 * touching `process.env` directly — this makes every tunable value
 * discoverable in one place and easy to change without hunting through
 * controllers/services.
 */

require('dotenv').config();

const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 5000,

  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/rag_studio',

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  ollama: {
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    model: process.env.OLLAMA_MODEL || 'llama3',
    temperature: 0.1,
    topP: 0.9,
    numPredict: 1024,
    timeoutMs: 60000,
  },

  pythonService: {
    url: process.env.PYTHON_SERVICE_URL || 'http://localhost:8001',
    timeoutMs: 120000, // document processing (OCR especially) can be slow
  },

  upload: {
    dir: process.env.UPLOAD_DIR || 'uploads',
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE, 10) || 52428800, // 50MB
  },

  frontendUrl: process.env.FRONTEND_URL || '*',

  rateLimit: {
    windowMs: 15 * 60 * 1000,
    max: 200,
  },

  chat: {
    defaultTopK: 5,
    // Phase 8: how many prior messages (user+assistant combined) to include
    // as conversation history in the prompt, so follow-up questions like
    // "what about Ian?" resolve correctly. 6 = last 3 exchanges. Kept small
    // deliberately — no summarization step, so this goes straight into the
    // prompt verbatim; too high and prompts get slow/expensive for a local
    // Ollama setup.
    maxHistoryMessages: 6,
  },
};

// Fail loudly and immediately if required secrets are missing, rather than
// letting the app start and produce confusing auth failures later.
if (!config.jwt.secret) {
  throw new Error('JWT_SECRET is not set. Check your .env file.');
}

module.exports = config;