/* api.js - Centralized API client */
const API_BASE = 'http://localhost:5001/api';

const api = {
  getHeaders() {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  },

  async request(method, endpoint, data = null, isFormData = false) {
    const url = `${API_BASE}${endpoint}`;
    const options = {
      method,
      headers: isFormData
        ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
        : this.getHeaders(),
    };

    if (data) {
      options.body = isFormData ? data : JSON.stringify(data);
    }

    const res = await fetch(url, options);
    const json = await res.json();

    if (!res.ok) {
      throw new Error(json.message || `HTTP ${res.status}`);
    }

    return json;
  },

  get: (ep) => api.request('GET', ep),
  post: (ep, data) => api.request('POST', ep, data),
  delete: (ep) => api.request('DELETE', ep),

  /**
   * Streams a chat response via SSE (Phase 10). Uses fetch + a manual
   * ReadableStream reader instead of EventSource, because EventSource
   * can't send a POST body or an Authorization header — both of which
   * this endpoint requires.
   *
   * handlers: { onToken(text), onDone(payload), onError(payload) }
   */
  async streamChat(data, handlers = {}) {
    const url = `${API_BASE}/chat/stream`;
    const res = await fetch(url, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const json = await res.json();
        message = json.message || message;
      } catch (e) {
        // response wasn't JSON (unlikely for an error before streaming starts)
      }
      throw new Error(message);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE messages are separated by a blank line ("\n\n")
      const messages = buffer.split('\n\n');
      buffer = messages.pop(); // last piece may be incomplete, keep for next read

      for (const raw of messages) {
        if (!raw.trim()) continue;

        let eventName = 'message';
        let dataLine = '';
        for (const line of raw.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }

        let payload;
        try {
          payload = JSON.parse(dataLine);
        } catch (e) {
          payload = dataLine;
        }

        if (eventName === 'token' && handlers.onToken) handlers.onToken(payload.token);
        else if (eventName === 'done' && handlers.onDone) handlers.onDone(payload);
        else if (eventName === 'error' && handlers.onError) handlers.onError(payload);
      }
    }
  },

  // Auth
  auth: {
    register: (data) => api.post('/auth/register', data),
    login: (data) => api.post('/auth/login', data),
    me: () => api.get('/auth/me'),
    logout: () => api.post('/auth/logout'),
  },

  // Documents
  documents: {
    upload: (formData) => api.request('POST', '/documents/upload', formData, true),
    list: (params = '') => api.get(`/documents${params}`),
    get: (id) => api.get(`/documents/${id}`),
    status: (id) => api.get(`/documents/${id}/status`),
    delete: (id) => api.delete(`/documents/${id}`),
  },

  // Chat
  chat: {
    send: (data) => api.post('/chat', data),
    stream: (data, handlers) => api.streamChat(data, handlers),
    conversations: (params = '') => api.get(`/chat/conversations${params}`),
    conversation: (id) => api.get(`/chat/conversations/${id}`),
    deleteConversation: (id) => api.delete(`/chat/conversations/${id}`),
    stats: () => api.get('/chat/stats'),
  },
};

window.api = api;

/**
 * Sidebar collapse toggle (visual restyle addition).
 *
 * Sidebar markup is injected into #sidebar-mount via innerHTML by each
 * page's own loadSidebar() function (dashboard.js, chat.js, etc). Putting
 * this logic here — in api.js, which every page already loads first —
 * means no other page script needs to change to pick it up. A
 * MutationObserver watches #sidebar-mount and applies the persisted
 * collapsed/expanded state the moment the sidebar's HTML actually lands
 * in the DOM, then disconnects (it only needs to fire once per page load).
 *
 * toggleSidebar() itself is called via the inline onclick on the toggle
 * button in sidebar.html — same pattern already used there for
 * onclick="auth.logout()".
 */
(function () {
  const STORAGE_KEY = 'sidebarCollapsed';

  window.toggleSidebar = function () {
    const layout = document.querySelector('.app-layout');
    if (!layout) return;
    const collapsed = layout.classList.toggle('sidebar-collapsed');
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
  };

  function applyPersistedState() {
    const layout = document.querySelector('.app-layout');
    if (!layout) return;
    const collapsed = localStorage.getItem(STORAGE_KEY) === '1';
    layout.classList.toggle('sidebar-collapsed', collapsed);
  }

  function watchSidebarMount() {
    const mount = document.getElementById('sidebar-mount');
    if (!mount) return;

    if (mount.children.length > 0) {
      applyPersistedState();
      return;
    }

    const observer = new MutationObserver(() => {
      if (mount.children.length > 0) {
        applyPersistedState();
        observer.disconnect();
      }
    });
    observer.observe(mount, { childList: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watchSidebarMount);
  } else {
    watchSidebarMount();
  }
})();