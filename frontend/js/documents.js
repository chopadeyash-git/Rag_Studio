/* documents.js */
let currentPage = 1;
let totalPages = 1;
let deleteTargetId = null;
let searchTimeout = null;

async function loadSidebar() {
  const res = await fetch('assets/sidebar.html');
  document.getElementById('sidebar-mount').innerHTML = await res.text();
  auth.populateSidebar();
  setActiveNav('documents');
}

function buildQueryString() {
  const search = document.getElementById('search-input').value.trim();
  const status = document.getElementById('status-filter').value;
  const type = document.getElementById('type-filter').value;
  const params = new URLSearchParams({ page: currentPage, limit: 20 });
  if (status) params.set('status', status);
  if (type) params.set('type', type);
  return `?${params.toString()}`;
}

async function loadDocuments() {
  const container = document.getElementById('docs-container');
  container.innerHTML = `<div style="text-align:center;padding:60px;"><div class="spinner spinner-lg" style="margin:0 auto;"></div></div>`;

  try {
    const data = await api.documents.list(buildQueryString());
    const { documents, pagination } = data.data;
    totalPages = pagination.pages;

    if (documents.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <div class="empty-state-title">No documents found</div>
          <div class="empty-state-text">Upload PDF, DOCX, or TXT files to start building your knowledge base.</div>
          <a href="upload.html" class="btn btn-primary">Upload Documents</a>
        </div>`;
      return;
    }

    const badgeMap = { completed: 'success', failed: 'error', processing: 'info', pending: 'warning' };

    container.innerHTML = `
      <div class="doc-grid" id="doc-grid">
        ${documents.map(d => `
          <div class="doc-card" id="doc-${d._id}">
            <div class="doc-card-header">
              <div class="doc-type-icon">${d.fileType.toUpperCase()}</div>
              <span class="badge badge-${badgeMap[d.processingStatus] || 'default'}">${d.processingStatus}</span>
            </div>
            <div class="doc-name" title="${d.originalName}">${d.originalName}</div>
            <div class="doc-meta">
              <div class="doc-meta-row">
                <span>Size</span>
                <span>${fmt.bytes(d.fileSize)}</span>
              </div>
              <div class="doc-meta-row">
                <span>Pages</span>
                <span>${d.pageCount || '—'}</span>
              </div>
              <div class="doc-meta-row">
                <span>Uploaded</span>
                <span>${fmt.date(d.createdAt)}</span>
              </div>
              ${d.isOcrProcessed ? `<div class="doc-meta-row"><span>OCR</span><span>Applied</span></div>` : ''}
              ${d.processingStatus === 'failed' ? `<div style="margin-top:8px;"><span class="badge badge-error">Processing failed</span></div>` : ''}
            </div>
            <div class="doc-actions">
              ${d.processingStatus === 'completed' ? `
                <a href="chat.html" class="btn btn-secondary btn-sm" style="flex:1;">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  Chat
                </a>` : ''}
              <button class="btn btn-danger btn-sm" onclick="openDeleteModal('${d._id}')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                Delete
              </button>
            </div>
            ${d.processingStatus === 'processing' ? `<div class="processing-bar"><div class="processing-bar-fill"></div></div>` : ''}
          </div>`).join('')}
      </div>
      <div class="pagination">
        <span>${pagination.total} document${pagination.total !== 1 ? 's' : ''}</span>
        <div class="pagination-pages">
          ${Array.from({ length: totalPages }, (_, i) => i + 1).map(p => `
            <button class="page-btn ${p === currentPage ? 'active' : ''}" onclick="goToPage(${p})">${p}</button>
          `).join('')}
        </div>
      </div>`;

    // Poll for processing docs
    const processing = documents.filter(d => d.processingStatus === 'processing' || d.processingStatus === 'pending');
    if (processing.length > 0) {
      setTimeout(loadDocuments, 5000);
    }
  } catch (e) {
    container.innerHTML = `<div class="empty-state"><div class="empty-state-title">Failed to load documents</div><div class="empty-state-text">${e.message}</div></div>`;
  }
}

function goToPage(p) {
  currentPage = p;
  loadDocuments();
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
    await api.documents.delete(deleteTargetId);
    toast.success('Document deleted');
    closeDeleteModal();
    loadDocuments();
  } catch (e) {
    toast.error(e.message || 'Delete failed');
    btn.disabled = false;
    btn.textContent = 'Delete';
  }
}

(async () => {
  if (!auth.requireAuth()) return;
  await loadSidebar();
  loadDocuments();

  document.getElementById('search-input').addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => { currentPage = 1; loadDocuments(); }, 400);
  });

  document.getElementById('status-filter').addEventListener('change', () => { currentPage = 1; loadDocuments(); });
  document.getElementById('type-filter').addEventListener('change', () => { currentPage = 1; loadDocuments(); });

  document.getElementById('delete-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeDeleteModal();
  });
})();
