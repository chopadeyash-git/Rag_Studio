/* history.js */
let currentPage = 1;
let totalPages = 1;
let deleteTargetId = null;
let searchTimeout = null;
const expandedConvs = new Set();

async function loadSidebar() {
  const res = await fetch('assets/sidebar.html');
  document.getElementById('sidebar-mount').innerHTML = await res.text();
  auth.populateSidebar();
  setActiveNav('history');
}

function buildQuery() {
  const search = document.getElementById('search-input').value.trim();
  const params = new URLSearchParams({ page: currentPage, limit: 15 });
  if (search) params.set('search', search);
  return `?${params.toString()}`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadHistory() {
  const container = document.getElementById('history-container');
  container.innerHTML = `<div style="text-align:center;padding:60px;"><div class="spinner spinner-lg" style="margin:0 auto;"></div></div>`;

  try {
    const data = await api.chat.conversations(buildQuery());
    const { conversations, pagination } = data.data;
    totalPages = pagination.pages;

    if (conversations.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
            <polyline points="12 8 12 12 14 14"/>
            <path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5"/>
          </svg>
          <div class="empty-state-title">No conversations yet</div>
          <div class="empty-state-text">Start chatting with your documents to build history.</div>
          <a href="chat.html" class="btn btn-primary">Open Chat</a>
        </div>`;
      return;
    }

    const convHtml = conversations.map(c => {
      const isOpen = expandedConvs.has(c._id);
      const msgPreview = c.messages && c.messages.length > 0
        ? escHtml(c.messages[0].content).substring(0, 120)
        : 'No messages';

      return `
        <div class="history-item" id="hist-${c._id}">
          <div class="history-item-header" onclick="toggleConversation('${c._id}')">
            <div>
              <div class="history-title">${escHtml(c.title)}</div>
              <div style="font-size:11px;color:var(--text-tertiary);margin-top:4px;font-family:var(--font-mono);">
                ${msgPreview}${c.messages && c.messages.length > 0 && c.messages[0].content.length > 120 ? '...' : ''}
              </div>
            </div>
            <div class="history-meta">
              <span class="badge badge-default" style="font-family:var(--font-mono);">${c.messageCount} msg</span>
              <span class="history-date">${fmt.relativeTime(c.lastMessageAt || c.createdAt)}</span>
              <div style="display:flex;gap:6px;">
                <a href="chat.html?conversation=${c._id}" class="btn btn-secondary btn-sm">Resume</a>
                <button class="btn btn-danger btn-sm" onclick="event.stopPropagation();openDeleteModal('${c._id}')">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                </button>
              </div>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transition:transform 200ms;transform:${isOpen ? 'rotate(180deg)' : 'rotate(0deg)'};" id="chevron-${c._id}">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>
          </div>
          <div class="collapsible-content ${isOpen ? 'open' : ''}" id="conv-content-${c._id}">
            <div class="collapsible-messages" id="conv-msgs-${c._id}">
              ${isOpen ? renderMessages(c.messages || []) : '<div style="padding:20px;text-align:center;"><div class="spinner" style="margin:0 auto;"></div></div>'}
            </div>
          </div>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">${convHtml}</div>
      <div class="pagination" style="margin-top:24px;">
        <span>${pagination.total} conversation${pagination.total !== 1 ? 's' : ''}</span>
        <div class="pagination-pages">
          ${Array.from({ length: totalPages }, (_, i) => i + 1).map(p => `
            <button class="page-btn ${p === currentPage ? 'active' : ''}" onclick="goToPage(${p})">${p}</button>
          `).join('')}
        </div>
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="empty-state"><div class="empty-state-title">Failed to load history</div></div>`;
  }
}

function renderMessages(messages) {
  if (!messages || messages.length === 0) {
    return '<div style="padding:16px;font-size:13px;color:var(--text-secondary);">No messages</div>';
  }
  return messages.map(m => `
    <div class="history-message">
      <div class="history-message-role">${m.role === 'user' ? 'You' : 'Assistant'}</div>
      <div class="history-message-content">
        ${escHtml(m.content)}
        ${m.sources && m.sources.length > 0 ? `
          <div class="message-sources" style="margin-top:8px;">
            ${m.sources.map(s => `
              <div class="source-tag">
                <strong>${escHtml(s.documentName || '')}</strong>
                &nbsp; Page ${s.pageNumber || '—'} &nbsp; ${escHtml(s.chunkId || '')}
              </div>`).join('')}
          </div>` : ''}
      </div>
    </div>`).join('');
}

async function toggleConversation(id) {
  const content = document.getElementById(`conv-content-${id}`);
  const chevron = document.getElementById(`chevron-${id}`);
  const msgsEl = document.getElementById(`conv-msgs-${id}`);

  if (expandedConvs.has(id)) {
    expandedConvs.delete(id);
    content.classList.remove('open');
    chevron.style.transform = 'rotate(0deg)';
  } else {
    expandedConvs.add(id);
    content.classList.add('open');
    chevron.style.transform = 'rotate(180deg)';

    // Load full conversation
    try {
      const data = await api.chat.conversation(id);
      msgsEl.innerHTML = renderMessages(data.data.messages || []);
    } catch (e) {
      msgsEl.innerHTML = `<div style="padding:16px;font-size:13px;color:var(--text-secondary);">Failed to load messages</div>`;
    }
  }
}

function goToPage(p) {
  currentPage = p;
  loadHistory();
}

function openDeleteModal(id) {
  deleteTargetId = id;
  document.getElementById('delete-modal').style.display = 'flex';
}

function closeDeleteModal() {
  deleteTargetId = null;
  document.getElementById('delete-modal').style.display = 'none';
}

async function confirmDelete() {
  if (!deleteTargetId) return;
  const btn = document.getElementById('confirm-delete-btn');
  btn.disabled = true;
  btn.textContent = 'Deleting...';
  try {
    await api.chat.deleteConversation(deleteTargetId);
    toast.success('Conversation deleted');
    closeDeleteModal();
    loadHistory();
  } catch (e) {
    toast.error(e.message || 'Delete failed');
    btn.disabled = false;
    btn.textContent = 'Delete';
  }
}

(async () => {
  if (!auth.requireAuth()) return;
  await loadSidebar();
  loadHistory();

  document.getElementById('search-input').addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => { currentPage = 1; loadHistory(); }, 400);
  });

  document.getElementById('delete-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeDeleteModal();
  });
})();
