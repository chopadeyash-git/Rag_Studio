/* chat.js */
let currentConversationId = null;
let isLoading = false;
let processedDocCount = 0;

async function loadSidebar() {
  const res = await fetch('assets/sidebar.html');
  document.getElementById('sidebar-mount').innerHTML = await res.text();
  auth.populateSidebar();
  setActiveNav('chat');
}

async function checkDocuments() {
  try {
    const data = await api.documents.list('?status=completed&limit=1');
    processedDocCount = data.data.pagination.total;
    const countEl = document.getElementById('chat-doc-count');
    const warning = document.getElementById('no-docs-warning');
    const sendBtn = document.getElementById('send-btn');

    if (processedDocCount === 0) {
      countEl.textContent = 'No processed documents';
      warning.style.display = 'flex';
      sendBtn.disabled = true;
    } else {
      countEl.textContent = `${processedDocCount} document${processedDocCount !== 1 ? 's' : ''} available`;
      warning.style.display = 'none';
      sendBtn.disabled = false;
    }
  } catch (e) {
    console.error('Doc check failed:', e);
  }
}

async function loadConversations() {
  const list = document.getElementById('conversation-list');
  try {
    const data = await api.chat.conversations('?limit=30');
    const convs = data.data.conversations;

    if (convs.length === 0) {
      list.innerHTML = `<div style="padding:20px 16px;font-size:12px;color:var(--text-tertiary);">No conversations yet.</div>`;
      return;
    }

    list.innerHTML = convs.map(c => `
      <div class="chat-list-item ${c._id === currentConversationId ? 'active' : ''}"
           id="conv-item-${c._id}"
           onclick="loadConversation('${c._id}')">
        <div class="chat-list-title">${escHtml(c.title)}</div>
        <div class="chat-list-meta">${c.messageCount} msg &nbsp; ${fmt.relativeTime(c.lastMessageAt || c.createdAt)}</div>
      </div>`).join('');
  } catch (e) {
    list.innerHTML = `<div style="padding:16px;font-size:12px;color:var(--text-secondary);">Failed to load</div>`;
  }
}

async function loadConversation(id) {
  currentConversationId = id;

  // Update active state
  document.querySelectorAll('.chat-list-item').forEach(el => el.classList.remove('active'));
  const item = document.getElementById(`conv-item-${id}`);
  if (item) item.classList.add('active');

  try {
    const data = await api.chat.conversation(id);
    const conv = data.data;
    const messagesEl = document.getElementById('chat-messages');
    document.getElementById('welcome-state').style.display = 'none';

    // Render all messages
    const msgHtml = conv.messages.map(m => renderMessage(m)).join('');
    messagesEl.innerHTML = msgHtml;
    scrollToBottom();
  } catch (e) {
    toast.error('Failed to load conversation');
  }
}

function newConversation() {
  currentConversationId = null;
  const messagesEl = document.getElementById('chat-messages');
  messagesEl.innerHTML = `
    <div id="welcome-state" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:16px;">
      <div style="font-size:16px;font-weight:600;">Ask your documents</div>
      <div style="font-size:13px;color:var(--text-secondary);max-width:360px;line-height:1.6;">
        Type a question below. The AI answers strictly from your uploaded documents.
      </div>
    </div>`;
  document.querySelectorAll('.chat-list-item').forEach(el => el.classList.remove('active'));
}

function buildSourcesHtml(sources) {
  if (!sources || sources.length === 0) return '';
  return `
    <div class="message-sources">
      ${sources.map(s => `
        <div class="source-tag">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          </svg>
          <strong>${escHtml(s.documentName || 'Unknown')}</strong>
          &nbsp; Page ${s.pageNumber || '—'} &nbsp; ${escHtml(s.chunkId || '')}
        </div>`).join('')}
    </div>`;
}

function renderMessage(msg) {
  const isUser = msg.role === 'user';
  const initials = isUser ? (auth.getUser()?.name?.charAt(0)?.toUpperCase() || 'U') : 'AI';

  return `
    <div class="message message-${msg.role}">
      <div class="message-avatar">${initials}</div>
      <div class="message-body">
        <div class="message-content">${isUser ? escHtml(msg.content) : formatAnswer(msg.content)}</div>
        ${buildSourcesHtml(msg.sources)}
        ${msg.createdAt ? `<div class="message-time">${fmt.datetime(msg.createdAt)}</div>` : ''}
      </div>
    </div>`;
}

function formatAnswer(text) {
  // Basic formatting: preserve line breaks, escape HTML
  return escHtml(text).replace(/\n/g, '<br>');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function addThinkingIndicator() {
  const messagesEl = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'message message-assistant';
  el.id = 'thinking-msg';
  el.innerHTML = `
    <div class="message-avatar">AI</div>
    <div class="message-body">
      <div class="thinking">
        <div class="thinking-dot"></div>
        <div class="thinking-dot"></div>
        <div class="thinking-dot"></div>
      </div>
    </div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
}

function removeThinkingIndicator() {
  const el = document.getElementById('thinking-msg');
  if (el) el.remove();
}

function scrollToBottom() {
  const el = document.getElementById('chat-messages');
  el.scrollTop = el.scrollHeight;
}

// Phase 10: creates the empty assistant bubble that tokens get streamed into.
// Same markup as renderMessage() produces for an assistant message, but
// starts with just a blinking cursor as content.
function createStreamingBubble(id) {
  const messagesEl = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'message message-assistant';
  el.id = id;
  el.innerHTML = `
    <div class="message-avatar">AI</div>
    <div class="message-body">
      <div class="message-content"><span class="stream-cursor">▍</span></div>
    </div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
  return el;
}

function updateStreamingBubble(id, accumulatedText) {
  const el = document.getElementById(id);
  if (!el) return;
  const contentEl = el.querySelector('.message-content');
  if (contentEl) {
    contentEl.innerHTML = formatAnswer(accumulatedText) + '<span class="stream-cursor">▍</span>';
  }
  scrollToBottom();
}

function finalizeStreamingBubble(id, fullText, sources) {
  const el = document.getElementById(id);
  if (!el) return;
  const body = el.querySelector('.message-body');
  body.innerHTML = `
    <div class="message-content">${formatAnswer(fullText)}</div>
    ${buildSourcesHtml(sources)}
    <div class="message-time">${fmt.datetime(new Date().toISOString())}</div>`;
  scrollToBottom();
}

async function sendMessage() {
  const input = document.getElementById('chat-input');
  const question = input.value.trim();
  if (!question || isLoading) return;

  isLoading = true;
  const sendBtn = document.getElementById('send-btn');
  sendBtn.disabled = true;
  input.value = '';
  input.style.height = 'auto';

  // Hide welcome state
  const welcomeState = document.getElementById('welcome-state');
  if (welcomeState) welcomeState.style.display = 'none';

  // Add user message to UI
  const messagesEl = document.getElementById('chat-messages');
  const userMsg = { role: 'user', content: question, createdAt: new Date().toISOString() };
  messagesEl.insertAdjacentHTML('beforeend', renderMessage(userMsg));
  scrollToBottom();

  addThinkingIndicator();

  const streamId = `stream-msg-${Date.now()}`;
  let bubbleCreated = false;
  let accumulated = '';

  try {
    await api.chat.stream(
      { question, conversationId: currentConversationId || undefined },
      {
        onToken: (token) => {
          if (!bubbleCreated) {
            removeThinkingIndicator();
            createStreamingBubble(streamId);
            bubbleCreated = true;
          }
          accumulated += token;
          updateStreamingBubble(streamId, accumulated);
        },
        onDone: (payload) => {
          removeThinkingIndicator();
          currentConversationId = payload.conversationId;

          if (!bubbleCreated) {
            // Model returned no tokens at all (e.g. empty/blocked response) —
            // still show something instead of leaving nothing on screen.
            createStreamingBubble(streamId);
          }
          finalizeStreamingBubble(streamId, accumulated || 'Not found in the provided documents', payload.sources);
          loadConversations();
        },
        onError: (payload) => {
          removeThinkingIndicator();
          const bubble = document.getElementById(streamId);
          if (bubble) bubble.remove();
          toast.error(payload.message || 'Failed to get response');
          input.value = question;
        },
      }
    );
  } catch (e) {
    removeThinkingIndicator();
    const bubble = document.getElementById(streamId);
    if (bubble) bubble.remove();
    toast.error(e.message || 'Failed to get response');
    input.value = question;
  } finally {
    isLoading = false;
    sendBtn.disabled = processedDocCount === 0;
  }
}

// Auto-resize textarea
function setupInputAutoResize() {
  const input = document.getElementById('chat-input');
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
}

(async () => {
  if (!auth.requireAuth()) return;
  await loadSidebar();
  setupInputAutoResize();
  await checkDocuments();
  await loadConversations();

  // Check for conversationId in URL params
  const params = new URLSearchParams(window.location.search);
  const convId = params.get('conversation');
  if (convId) loadConversation(convId);
})();