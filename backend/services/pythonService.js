const axios = require('axios');
const config = require('../config');

const pythonClient = axios.create({
  baseURL: config.pythonService.url,
  timeout: config.pythonService.timeoutMs,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * Trigger document processing on the Python service.
 * documentName is passed through so extracted chunks can carry the real
 * filename in their metadata (previously omitted — see faiss_store fix).
 */
const processDocument = async (docId, filePath, fileType, documentName) => {
  const response = await pythonClient.post('/process', {
    doc_id: docId,
    file_path: filePath,
    file_type: fileType,
    document_name: documentName,
  });
  return response.data;
};

const searchSimilarChunks = async (query, docIds, topK = 5) => {
  const response = await pythonClient.post('/search', {
    query,
    doc_ids: docIds,
    top_k: topK,
  });
  return response.data.chunks || [];
};

const deleteDocumentIndex = async (docId) => {
  const response = await pythonClient.delete(`/index/${docId}`);
  return response.data;
};

const healthCheck = async () => {
  const response = await pythonClient.get('/health');
  return response.data;
};

module.exports = { processDocument, searchSimilarChunks, deleteDocumentIndex, healthCheck };
