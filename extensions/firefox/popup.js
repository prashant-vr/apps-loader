// Cross-browser MV3 popup & sidebar script (Chrome & Firefox)
// Pure functional ES6, native fetch, zero innerHTML with untrusted data.

const ext = globalThis.browser ?? globalThis.chrome;
const actionApi = ext.action ?? ext.browserAction;
const DEFAULT_SERVER_URL = 'https://apps-loader.logicmesh.ovh';
const STORAGE_KEYS = {
  serverUrl: 'appsLoaderServerUrl',
  token: 'appsLoaderToken',
  username: 'appsLoaderUsername'
};

const isSidebarMode = document.body?.classList?.contains('sidebar-mode')
  || window.location.pathname.endsWith('/sidebar.html');

const state = {
  serverUrl: DEFAULT_SERVER_URL,
  token: '',
  username: '',
  existingBookmark: null,
  activeTabId: null,
  activeFavicon: '',
  categories: [],
  bookmarks: []
};

const $ = (id) => document.getElementById(id);

const normalizeServerUrl = (raw) => {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  const u = new URL(cleaned);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Server URL must start with http:// or https://');
  }
  return u.origin;
};

const isSafeHttpUrl = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

const getHostLabel = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

const showStatus = (message, type = 'success', autoHideMs = 3200) => {
  const bar = $('statusBar');
  if (!bar) return;
  bar.textContent = message;
  bar.className = `status-bar ${type}`;
  if (autoHideMs > 0) {
    clearTimeout(showStatus._timer);
    showStatus._timer = setTimeout(() => {
      bar.classList.add('hidden');
    }, autoHideMs);
  }
};

const hideStatus = () => $('statusBar')?.classList.add('hidden');

const checkHostPermission = async (origin) => {
  if (!ext?.permissions?.contains) return true;
  try {
    return await ext.permissions.contains({ origins: [`${origin}/*`] });
  } catch {
    return true;
  }
};

const updatePermissionBanner = async () => {
  const banner = $('permissionBanner');
  if (!banner) return;
  const hasPerm = await checkHostPermission(state.serverUrl);
  if (hasPerm) {
    banner.classList.add('hidden');
  } else {
    $('permOriginLabel').textContent = getHostLabel(state.serverUrl);
    banner.classList.remove('hidden');
  }
};

const apiFetch = async (path, options = {}) => {
  const { method = 'GET', body, token = state.token } = options;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`${state.serverUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
  } catch (networkErr) {
    const err = new Error(`Network error reaching ${getHostLabel(state.serverUrl)}. Check server URL & permissions.`);
    err.cause = networkErr;
    throw err;
  }

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const fallbackMsg =
      res.status === 404
        ? `API endpoint not found (${path}). Ensure latest backend is deployed on ${getHostLabel(state.serverUrl)}.`
        : `Request failed (${res.status})`;
    const err = new Error(data?.error || fallbackMsg);
    err.status = res.status;
    throw err;
  }
  return data;
};

const setBadge = async (saved) => {
  if (!state.activeTabId || !actionApi?.setBadgeText) return;
  try {
    await actionApi.setBadgeText({ tabId: state.activeTabId, text: saved ? '✓' : '' });
    if (saved && actionApi.setBadgeBackgroundColor) {
      await actionApi.setBadgeBackgroundColor({ tabId: state.activeTabId, color: '#10b981' });
    }
  } catch {
    // Ignore badge errors on restricted tabs
  }
};

const requestHostPermissionIfNeeded = async (origin) => {
  if (!ext?.permissions?.request) return true;
  try {
    return await ext.permissions.request({ origins: [`${origin}/*`] });
  } catch {
    return false;
  }
};

const detectBrowserName = () => {
  const ua = navigator.userAgent || '';
  if (ua.includes('Firefox')) return 'Firefox Extension';
  if (ua.includes('Edg/')) return 'Edge Extension';
  return 'Chrome Extension';
};

const showView = (viewName) => {
  $('settingsView').classList.toggle('hidden', viewName !== 'settings');
  $('authView').classList.toggle('hidden', viewName !== 'auth');
  $('mainView').classList.toggle('hidden', viewName !== 'main');
};

const renderCategories = (categories) => {
  state.categories = categories || [];
  const datalist = $('categoryOptions');
  const chips = $('categoryChips');
  datalist.textContent = '';
  chips.textContent = '';

  state.categories.slice(0, 12).forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat;
    datalist.appendChild(opt);

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = cat;
    chip.addEventListener('click', () => {
      $('bmCategory').value = cat;
      chips.querySelectorAll('.chip').forEach((el) => el.classList.remove('active'));
      chip.classList.add('active');
    });
    chips.appendChild(chip);
  });
};

const getVisibilityValues = () => {
  const selected = document.querySelector('input[name="visibility"]:checked')?.value || 'public';
  if (selected === 'vault') return { isPublic: false, isProtected: true };
  if (selected === 'private') return { isPublic: false, isProtected: false };
  return { isPublic: true, isProtected: false };
};

const setVisibilityRadio = (bm) => {
  const val = bm.is_protected ? 'vault' : bm.is_public ? 'public' : 'private';
  const radio = document.querySelector(`input[name="visibility"][value="${val}"]`);
  if (radio) radio.checked = true;
};

const updateSavedBanner = (bookmark) => {
  state.existingBookmark = bookmark || null;
  $('alreadySavedBanner').classList.toggle('hidden', !bookmark);
  $('saveBookmarkBtn').textContent = bookmark ? 'Update Bookmark' : 'Save Bookmark';
  setBadge(Boolean(bookmark));
};

const checkCurrentUrl = async (url) => {
  if (!state.token || !isSafeHttpUrl(url)) return;
  try {
    const data = await apiFetch(`/api/bookmarks/check?url=${encodeURIComponent(url)}`);
    if (data.exists && data.bookmark) {
      $('bmTitle').value = data.bookmark.title || $('bmTitle').value;
      $('bmCategory').value = data.bookmark.category || '';
      if (data.bookmark.icon && isSafeHttpUrl(data.bookmark.icon)) {
        state.activeFavicon = data.bookmark.icon;
        $('bmIconPreview').src = data.bookmark.icon;
      }
      setVisibilityRadio(data.bookmark);
      updateSavedBanner(data.bookmark);
    } else {
      updateSavedBanner(null);
    }
  } catch (err) {
    if (err.status === 401) {
      await clearSession();
      showStatus('Session expired or token revoked. Sign in again.', 'error', 0);
    }
  }
};

const loadActiveTab = async () => {
  try {
    const tabs = await ext.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab) return;
    state.activeTabId = tab.id;
    const url = tab.url || '';
    if (isSafeHttpUrl(url)) {
      $('bmUrl').value = url;
      $('bmTitle').value = tab.title || '';
      if (tab.favIconUrl && isSafeHttpUrl(tab.favIconUrl)) {
        state.activeFavicon = tab.favIconUrl;
        $('bmIconPreview').src = tab.favIconUrl;
      } else {
        state.activeFavicon = '';
        $('bmIconPreview').src = 'icons/icon-32.png';
      }
      await checkCurrentUrl(url);
    } else {
      $('bmUrl').value = '';
      $('bmTitle').value = '';
      state.activeFavicon = '';
      $('bmIconPreview').src = 'icons/icon-32.png';
      updateSavedBanner(null);
    }
  } catch (err) {
    console.error('[Popup] Could not read active tab:', err);
  }
};

const renderBookmarksList = (list) => {
  const container = $('recentList');
  container.textContent = '';

  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No bookmarks found.';
    container.appendChild(empty);
    return;
  }

  list.forEach((bm) => {
    const row = document.createElement('div');
    row.className = 'bm-item';

    const img = document.createElement('img');
    img.className = 'favicon';
    img.src = bm.icon && isSafeHttpUrl(bm.icon) ? bm.icon : 'icons/icon-32.png';
    img.alt = '';
    img.addEventListener('error', () => {
      img.src = 'icons/icon-32.png';
    });

    const link = document.createElement('a');
    link.className = 'bm-item-main';
    link.href = isSafeHttpUrl(bm.url) ? bm.url : '#';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const titleEl = document.createElement('div');
    titleEl.className = 'bm-item-title';
    titleEl.textContent = bm.title || bm.url;

    const subEl = document.createElement('div');
    subEl.className = 'bm-item-sub';
    const badge = document.createElement('span');
    badge.className = `badge ${bm.is_protected ? 'vault' : bm.is_public ? 'public' : ''}`;
    badge.textContent = bm.is_protected ? 'Vault' : bm.is_public ? 'Public' : 'Private';
    subEl.appendChild(badge);
    if (bm.category) {
      const catSpan = document.createElement('span');
      catSpan.textContent = `${bm.category} · `;
      subEl.appendChild(catSpan);
    }
    subEl.appendChild(document.createTextNode(getHostLabel(bm.url)));

    link.appendChild(titleEl);
    link.appendChild(subEl);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'icon-btn';
    copyBtn.title = 'Copy URL';
    copyBtn.textContent = '⧉';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(bm.url);
        showStatus('Link copied');
      } catch {
        showStatus('Could not copy link', 'error');
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn';
    delBtn.title = 'Delete bookmark';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/bookmarks/${bm.id}`, { method: 'DELETE' });
        state.bookmarks = state.bookmarks.filter((item) => item.id !== bm.id);
        renderBookmarksList(state.bookmarks);
        if (state.existingBookmark?.id === bm.id) updateSavedBanner(null);
        showStatus('Bookmark deleted');
      } catch (err) {
        showStatus(err.message, 'error');
      }
    });

    row.appendChild(img);
    row.appendChild(link);
    row.appendChild(copyBtn);
    row.appendChild(delBtn);
    container.appendChild(row);
  });
};

const loadBookmarks = async (q = '') => {
  try {
    const query = q ? `?q=${encodeURIComponent(q)}` : '';
    const data = await apiFetch(`/api/bookmarks${query}`);
    state.bookmarks = data.bookmarks || [];
    if (data.categories) renderCategories(data.categories);
    renderBookmarksList(state.bookmarks);
  } catch (err) {
    showStatus(err.message, 'error');
  }
};

const saveSession = async ({ token, username }) => {
  state.token = token;
  state.username = username || '';
  await ext.storage.local.set({
    [STORAGE_KEYS.serverUrl]: state.serverUrl,
    [STORAGE_KEYS.token]: state.token,
    [STORAGE_KEYS.username]: state.username
  });
  $('accountName').textContent = state.username || 'User';
  $('accountBox').classList.remove('hidden');
};

const clearSession = async () => {
  state.token = '';
  state.username = '';
  state.existingBookmark = null;
  await ext.storage.local.remove([STORAGE_KEYS.token, STORAGE_KEYS.username]);
  $('accountBox').classList.add('hidden');
  showView('auth');
};

// In Sidebar mode, auto-follow active tab switches & page loads
const attachSidebarTabListeners = () => {
  if (!isSidebarMode || !ext?.tabs) return;
  if (ext.tabs.onActivated) {
    ext.tabs.onActivated.addListener(() => {
      if (state.token && !$('mainView').classList.contains('hidden')) {
        loadActiveTab();
      }
    });
  }
  if (ext.tabs.onUpdated) {
    ext.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (tabId === state.activeTabId && changeInfo.status === 'complete' && state.token) {
        loadActiveTab();
      }
    });
  }
};

const init = async () => {
  console.log('[AppsLoaderPopup] Initializing', isSidebarMode ? 'sidebar' : 'popup');
  try {
    // Show "Open Sidebar" button in popup mode when browser supports sidebar/sidePanel
    if (!isSidebarMode && (ext?.sidebarAction?.open || ext?.sidePanel?.open)) {
      $('openSidebarBtn').classList.remove('hidden');
    }

    $('bmIconPreview').addEventListener('error', () => {
      $('bmIconPreview').src = 'icons/icon-32.png';
    });

    if (!ext?.storage?.local) {
      throw new Error('Extension storage API unavailable in this browser context.');
    }

    const saved = await ext.storage.local.get([
      STORAGE_KEYS.serverUrl,
      STORAGE_KEYS.token,
      STORAGE_KEYS.username
    ]);

    state.serverUrl = saved?.[STORAGE_KEYS.serverUrl] || DEFAULT_SERVER_URL;
    state.token = saved?.[STORAGE_KEYS.token] || '';
    state.username = saved?.[STORAGE_KEYS.username] || '';

    $('serverUrlInput').value = state.serverUrl;
    $('serverBadge').textContent = getHostLabel(state.serverUrl);

    await updatePermissionBanner();
    attachSidebarTabListeners();

    if (!state.token) {
      showView('auth');
      return;
    }

    try {
      const me = await apiFetch('/api/ext/me');
      state.username = me.user?.username || state.username;
      $('accountName').textContent = state.username;
      $('accountBox').classList.remove('hidden');
      renderCategories(me.categories || []);
      showView('main');
      await loadActiveTab();
    } catch (err) {
      if (err.status === 401) {
        await clearSession();
        showStatus('Token invalid or revoked. Please sign in again.', 'error', 0);
      } else {
        showView('auth');
        showStatus(err.message, 'error', 0);
      }
    }
  } catch (fatalErr) {
    console.error('[Popup] Init error:', fatalErr);
    showView('auth');
    showStatus(`Extension init warning: ${fatalErr.message || fatalErr}`, 'error', 0);
  }
};

// --- Event Listeners ---
$('openSidebarBtn').addEventListener('click', async () => {
  try {
    if (ext.sidebarAction?.open) {
      await ext.sidebarAction.open();
      window.close();
    } else if (ext.sidePanel?.open) {
      const tabs = await ext.tabs.query({ active: true, currentWindow: true });
      if (tabs?.[0]?.windowId) {
        await ext.sidePanel.open({ windowId: tabs[0].windowId });
        window.close();
      }
    }
  } catch (err) {
    showStatus(`Could not open sidebar: ${err.message}`, 'error');
  }
});

$('grantPermissionBtn').addEventListener('click', async () => {
  const granted = await requestHostPermissionIfNeeded(state.serverUrl);
  if (granted) {
    await updatePermissionBanner();
    showStatus('Permission granted!');
    if (state.token) if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
  } else {
    showStatus('Permission was declined.', 'error');
  }
});

$('openDashboardBtn').addEventListener('click', () => {
  ext.tabs.create({ url: `${state.serverUrl}/dashboard` });
});

$('toggleSettingsBtn').addEventListener('click', () => {
  const isOpen = !$('settingsView').classList.contains('hidden');
  if (isOpen) {
    showView(state.token ? 'main' : 'auth');
  } else {
    showView('settings');
  }
});

$('closeSettingsBtn').addEventListener('click', () => {
  showView(state.token ? 'main' : 'auth');
});

$('saveSettingsBtn').addEventListener('click', async () => {
  hideStatus();
  try {
    const nextOrigin = normalizeServerUrl($('serverUrlInput').value);
    const granted = await requestHostPermissionIfNeeded(nextOrigin);
    if (!granted) {
      showStatus('Permission denied for that domain.', 'error');
      return;
    }
    state.serverUrl = nextOrigin;
    await ext.storage.local.set({ [STORAGE_KEYS.serverUrl]: nextOrigin });
    $('serverBadge').textContent = getHostLabel(nextOrigin);
    await updatePermissionBanner();
    showStatus('Server URL updated');
    showView(state.token ? 'main' : 'auth');
  } catch (err) {
    showStatus(err.message, 'error');
  }
});

$('logoutBtn').addEventListener('click', async () => {
  try {
    await apiFetch('/api/ext/logout', { method: 'POST' });
  } catch {
    // Still clear local token even if server unreachable
  }
  await clearSession();
  showStatus('Signed out and token revoked');
});

// Auth Tabs
$('authTabLogin').addEventListener('click', () => {
  $('authTabLogin').classList.add('active');
  $('authTabToken').classList.remove('active');
  $('loginForm').classList.remove('hidden');
  $('tokenForm').classList.add('hidden');
});

$('authTabToken').addEventListener('click', () => {
  $('authTabToken').classList.add('active');
  $('authTabLogin').classList.remove('active');
  $('tokenForm').classList.remove('hidden');
  $('loginForm').classList.add('hidden');
});

// Login Form
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideStatus();
  const btn = $('loginSubmitBtn');
  btn.disabled = true;
  try {
    const res = await apiFetch('/api/ext/auth/login', {
      method: 'POST',
      token: '',
      body: {
        username: $('loginUsername').value.trim(),
        password: $('loginPassword').value,
        deviceName: detectBrowserName()
      }
    });
    await saveSession({ token: res.token, username: res.user?.username });
    renderCategories(res.categories || []);
    $('loginPassword').value = '';
    showView('main');
    showStatus(`Connected as ${res.user?.username}`);
    await loadActiveTab();
  } catch (err) {
    showStatus(err.message, 'error', 0);
  } finally {
    btn.disabled = false;
  }
});

// Manual API Token Form
$('tokenForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideStatus();
  const btn = $('tokenSubmitBtn');
  const candidate = $('tokenInput').value.trim();
  btn.disabled = true;
  try {
    const me = await apiFetch('/api/ext/me', { token: candidate });
    await saveSession({ token: candidate, username: me.user?.username });
    renderCategories(me.categories || []);
    $('tokenInput').value = '';
    showView('main');
    showStatus(`Connected as ${me.user?.username}`);
    await loadActiveTab();
  } catch (err) {
    showStatus(err.message, 'error', 0);
  } finally {
    btn.disabled = false;
  }
});

// Main Tabs
$('tabSave').addEventListener('click', () => {
  $('tabSave').classList.add('active');
  $('tabRecent').classList.remove('active');
  $('saveForm').classList.remove('hidden');
  $('recentPane').classList.add('hidden');
});

$('tabRecent').addEventListener('click', () => {
  $('tabRecent').classList.add('active');
  $('tabSave').classList.remove('active');
  $('recentPane').classList.remove('hidden');
  $('saveForm').classList.add('hidden');
  loadBookmarks($('recentSearch').value.trim());
});

// Save / Update Bookmark
$('saveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideStatus();
  const btn = $('saveBookmarkBtn');
  const url = $('bmUrl').value.trim();
  if (!isSafeHttpUrl(url)) {
    showStatus('Enter a valid http:// or https:// URL', 'error');
    return;
  }

  const { isPublic, isProtected } = getVisibilityValues();
  const payload = {
    url,
    title: $('bmTitle').value.trim(),
    icon: state.activeFavicon && isSafeHttpUrl(state.activeFavicon) ? state.activeFavicon : '',
    category: $('bmCategory').value.trim(),
    isPublic,
    isProtected
  };

  btn.disabled = true;
  try {
    if (state.existingBookmark) {
      const res = await apiFetch(`/api/bookmarks/${state.existingBookmark.id}`, {
        method: 'PATCH',
        body: payload
      });
      updateSavedBanner(res.bookmark);
      showStatus('Bookmark updated!');
    } else {
      const res = await apiFetch('/api/bookmarks', { method: 'POST', body: payload });
      updateSavedBanner(res.bookmark);
      showStatus('Bookmark saved!');
    }
    if (payload.category && !state.categories.includes(payload.category)) {
      renderCategories([...state.categories, payload.category].sort());
    }
  } catch (err) {
    showStatus(err.message, 'error', 0);
  } finally {
    btn.disabled = false;
  }
});

// Delete existing bookmark on current tab
$('deleteExistingBtn').addEventListener('click', async () => {
  if (!state.existingBookmark) return;
  try {
    await apiFetch(`/api/bookmarks/${state.existingBookmark.id}`, { method: 'DELETE' });
    updateSavedBanner(null);
    showStatus('Bookmark removed');
  } catch (err) {
    showStatus(err.message, 'error');
  }
});

// Search saved bookmarks
let searchTimer;
$('recentSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadBookmarks(e.target.value.trim()), 180);
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
