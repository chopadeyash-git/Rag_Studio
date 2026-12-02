/* dashboard.js */
async function loadSidebar() {
  const res = await fetch('assets/sidebar.html');
  const html = await res.text();
  document.getElementById('sidebar-mount').innerHTML = html;
  auth.populateSidebar();
  setActiveNav('dashboard');
}

async function loadStats() {
  try {
    const data = await api.chat.stats();
    const s = data.data;
    document.getElementById('stat-docs').textContent = s.totalDocuments;
    document.getElementById('stat-processed').textContent = s.documentsByStatus.completed || 0;
    document.getElementById('stat-convs').textContent = s.totalConversations;
    document.getElementById('stat-pending').textContent = (s.documentsByStatus.pending || 0) + (s.documentsByStatus.processing || 0);
  } catch (e) {
    console.error('Stats load failed:', e);
  }
}

async function loadRecentDocs() {
  const container = document.getElementById('recent-docs-content');
  try {
    const data = await api.documents.list('?limit=6');
    const docs = data.data.documents;

    if (docs.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding:40px 20px;">
          <div class="empty-state-title">No documents yet</div>
          <div class="empty-state-text">Upload your first document to get started.</div>
        </div>`;
      return;
    }

    const statusBadge = (s) => {
      const map = { completed: 'success', failed: 'error', processing: 'info', pending: 'warning' };
      return `<span class="badge badge-${map[s] || 'default'}">${s}</span>`;
    };

    container.innerHTML = docs.map(d => `
      <div class="activity-item">
        <div class="activity-dot upload"></div>
        <div class="activity-text">${d.originalName}</div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${statusBadge(d.processingStatus)}
          <span class="activity-time">${fmt.relativeTime(d.createdAt)}</span>
        </div>
      </div>`).join('');
  } catch (e) {
    container.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-secondary);font-size:13px;">Failed to load documents</div>`;
  }
}

(async () => {
  if (!auth.requireAuth()) return;
  await loadSidebar();
  loadStats();
  loadRecentDocs();
})();
