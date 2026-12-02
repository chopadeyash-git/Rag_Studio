const config = require('../config');

/**
 * Prompt Builder — Phase 8.
 *
 * Previously all prompt construction (system prompt + context formatting)
 * was baked directly into ollamaService.js. Pulled out here so prompt
 * engineering changes don't require touching the HTTP-calling code, and so
 * conversation-history formatting has one clear home.
 *
 * Scope note: this adds conversation history so follow-up questions work,
 * but deliberately skips LLM-based history summarization — that's an
 * extra API call per turn for a demo project, not worth the latency/cost.
 * History is just the last N raw messages, passed through as-is.
 */

const SYSTEM_PROMPT = `You are a precise document analysis assistant. Your ONLY job is to answer questions based on the document context provided to you.

STRICT RULES:
1. Answer ONLY from the provided document context.
2. If the answer is not found in the context, respond with exactly: "Not found in the provided documents"
3. Never use external knowledge or make assumptions beyond what the documents say.
4. Never hallucinate or fabricate information.
5. Be concise and accurate.
6. Always reference specific parts of the document when relevant.

CONVERSATION HISTORY:
You may see earlier turns of this conversation before the current question.
Use them ONLY to resolve what the current question is referring to (e.g. "what about Ian?" after a question about Finance employees means "tell me about Ian in the same way"). Do NOT use prior answers as a source of facts — every factual claim in your answer must still come from the Document Context given for the CURRENT question, not from what was said earlier in the conversation.`;

/**
 * Trim conversation history to the last N messages and strip everything
 * except role/content — sources, timestamps, and processing time metadata
 * don't belong in the prompt sent to the model.
 */
const formatHistory = (conversationMessages = []) => {
  if (!conversationMessages || conversationMessages.length === 0) return [];

  const recent = conversationMessages.slice(-config.chat.maxHistoryMessages);
  return recent.map((m) => ({ role: m.role, content: m.content }));
};

const buildContextBlock = (chunks) => {
  if (!chunks || chunks.length === 0) {
    return 'No relevant document sections found.';
  }

  return chunks
    .map(
      (chunk, i) =>
        `[Context ${i + 1}]
Document: ${chunk.documentName}
Page: ${chunk.pageNumber}
Chunk ID: ${chunk.chunkId}
Content: ${chunk.content}`
    )
    .join('\n\n');
};

/**
 * Builds the full messages array to send to Ollama's /api/chat:
 * [system, ...recent history, current question with retrieved context]
 */
const buildMessages = (question, retrievedChunks, conversationHistory = []) => {
  const historyMessages = formatHistory(conversationHistory);

  const currentTurn = {
    role: 'user',
    content: `Document Context:\n${buildContextBlock(retrievedChunks)}\n\nQuestion: ${question}\n\nAnswer based strictly on the above context:`,
  };

  return [{ role: 'system', content: SYSTEM_PROMPT }, ...historyMessages, currentTurn];
};

module.exports = { buildMessages, SYSTEM_PROMPT };