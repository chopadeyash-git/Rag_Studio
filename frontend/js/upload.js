/* upload.js */
let selectedFiles = [];

async function loadSidebar() {
  const res = await fetch('assets/sidebar.html');
  document.getElementById('sidebar-mount').innerHTML = await res.text();
  auth.populateSidebar();
  setActiveNav('upload');
}

function renderFileQueue() {
  const queue = document.getElementById('file-queue');
  const uploadBtn = document.getElementById('upload-btn');
  const clearBtn = document.getElementById('clear-btn');

  if (selectedFiles.length === 0) {
    queue.innerHTML = '';
    uploadBtn.style.display = 'none';
    clearBtn.style.display = 'none';
    return;
  }

  uploadBtn.style.display = 'flex';
  clearBtn.style.display = 'flex';

  queue.innerHTML = selectedFiles.map((file, i) => {
    const ext = file.name.split('.').pop().toUpperCase();
    return `
    <div class="file-item" id="file-item-${i}">
      <div class="file-item-icon">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
      </div>
      <div class="file-item-info">
        <div class="file-item-name">${file.name}</div>
        <div class="file-item-size">${ext} &nbsp; ${fmt.bytes(file.size)}</div>
        <div class="file-progress"><div class="file-progress-bar" id="progress-${i}" style="width:0%"></div></div>
      </div>
      <div class="file-item-status" id="status-${i}">
        <span class="badge badge-default">queued</span>
      </div>
    </div>`;
  }).join('');
}

function clearQueue() {
  selectedFiles = [];
  document.getElementById('file-input').value = '';
  renderFileQueue();
}

async function uploadFiles() {
  if (selectedFiles.length === 0) return;

  const btn = document.getElementById('upload-btn');
  const label = document.getElementById('upload-btn-label');
  const spinner = document.getElementById('upload-spinner');

  btn.disabled = true;
  label.textContent = 'Uploading...';
  spinner.style.display = 'inline-block';

  const formData = new FormData();
  selectedFiles.forEach((file) => formData.append('files', file));

  try {
    selectedFiles.forEach((_, i) => {
      const bar = document.getElementById(`progress-${i}`);
      const status = document.getElementById(`status-${i}`);
      if (bar) bar.style.width = '70%';
      if (status) status.innerHTML = '<div class="spinner spinner-sm"></div>';
    });

    const data = await api.documents.upload(formData);

    selectedFiles.forEach((_, i) => {
      const bar = document.getElementById(`progress-${i}`);
      const status = document.getElementById(`status-${i}`);
      if (bar) bar.style.width = '100%';
      if (status) status.innerHTML = '<span class="badge badge-success">uploaded</span>';
    });

    toast.success(`${data.documents.length} file(s) uploaded. Processing in background.`);

    setTimeout(() => {
      clearQueue();
      loadRecentUploads();
    }, 1500);
  } catch (err) {
    selectedFiles.forEach((_, i) => {
      const status = document.getElementById(`status-${i}`);
      if (status) status.innerHTML = '<span class="badge badge-error">failed</span>';
    });
    toast.error(err.message || 'Upload failed');
  } finally {
    btn.disabled = false;
    label.textContent = 'Upload Files';
    spinner.style.display = 'none';
  }
}

async function loadRecentUploads() {
  const el = document.getElementById('recent-uploads');
  try {
    const data = await api.documents.list('?limit=5&sort=-createdAt');
    const docs = data.data.documents;

    if (docs.length === 0) {
      el.innerHTML = `
        <div class="empty-state" style="padding:40px;">
          <div class="empty-state-title">No documents yet</div>
          <div class="empty-state-text">Upload your first document above.</div>
        </div>`;
      return;
    }

    const badgeMap = { completed: 'success', failed: 'error', processing: 'info', pending: 'warning' };
    el.innerHTML = `<div class="table-container"><table>
      <thead><tr>
        <th>Name</th><th>Type</th><th>Size</th><th>Status</th><th>Uploaded</th>
      </tr></thead>
      <tbody>
        ${docs.map(d => `
          <tr>
            <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${d.originalName}</td>
            <td><span class="badge badge-default">${d.fileType.toUpperCase()}</span></td>
            <td style="font-family:var(--font-mono);font-size:12px;">${fmt.bytes(d.fileSize)}</td>
            <td><span class="badge badge-${badgeMap[d.processingStatus] || 'default'}">${d.processingStatus}</span></td>
            <td style="font-family:var(--font-mono);font-size:11px;color:var(--text-secondary);">${fmt.relativeTime(d.createdAt)}</td>
          </tr>`).join('')}
      </tbody>
    </table></div>`;
  } catch (e) {
    el.innerHTML = `<div style="padding:20px;color:var(--text-secondary);font-size:13px;text-align:center;">Failed to load</div>`;
  }
}

// File input handling
function setupFileInput() {
  const zone = document.getElementById('upload-zone');
  const input = document.getElementById('file-input');

  input.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    selectedFiles = [...selectedFiles, ...files].slice(0, 10);
    renderFileQueue();
  });

  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });

  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));

  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      ['.pdf', '.docx', '.txt', '.pptx', '.xlsx', '.csv', '.html', '.htm', '.md', '.markdown'].some((ext) => f.name.toLowerCase().endsWith(ext))
    );
    selectedFiles = [...selectedFiles, ...files].slice(0, 10);
    renderFileQueue();
  });
}

(async () => {
  if (!auth.requireAuth()) return;
  await loadSidebar();
  setupFileInput();
  loadRecentUploads();
})();