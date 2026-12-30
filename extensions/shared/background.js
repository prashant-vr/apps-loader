// Cross-browser MV3 background script (Chrome service worker & Firefox event page)
const ext = globalThis.browser ?? globalThis.chrome;
const DEFAULT_SERVER_URL = 'https://apps-loader.logicmesh.ovh';
const MENU_PAGE = 'apps-loader-save-page';
const MENU_LINK = 'apps-loader-save-link';
const MENU_SIDEBAR = 'apps-loader-open-sidebar';

const flashBadge = async (tabId, text, color) => {
  if (!ext.action?.setBadgeText) return;
  try {
    const target = typeof tabId === 'number' ? { tabId } : {};
    await ext.action.setBadgeText({ ...target, text });
    if (ext.action.setBadgeBackgroundColor) {
      await ext.action.setBadgeBackgroundColor({ ...target, color });
    }
    setTimeout(() => {
      Promise.resolve(ext.action.setBadgeText({ ...target, text: '' })).catch(() => {});
    }, 2400);
  } catch {
    // Ignore badge errors on restricted browser pages
  }
};

const createMenuItem = async (props) => {
  try {
    await ext.contextMenus.create(props);
  } catch (err) {
    // Ignore duplicate id errors during rapid reloads
    if (!String(err?.message || '').includes('duplicate')) {
      console.warn('[AppsLoaderExt] Menu create note:', err?.message || err);
    }
  }
};

let settingUpMenus = false;
const setupMenus = async () => {
  if (!ext.contextMenus || settingUpMenus) return;
  settingUpMenus = true;
  try {
    // NOTE: In Firefox MV3, browser.contextMenus.removeAll() returns a Promise
    // and does NOT invoke a callback argument. Always await it!
    await ext.contextMenus.removeAll();

    await createMenuItem({
      id: MENU_PAGE,
      title: 'Save page to Apps Loader',
      contexts: ['page', 'frame', 'selection']
    });
    await createMenuItem({
      id: MENU_LINK,
      title: 'Save link to Apps Loader',
      contexts: ['link']
    });
    if (ext.sidebarAction?.open || ext.sidePanel?.open) {
      await createMenuItem({
        id: MENU_SIDEBAR,
        title: 'Open Apps Loader Sidebar',
        contexts: ['page', 'action']
      });
    }
    console.log('[AppsLoaderExt] Context menus registered');
  } catch (err) {
    console.error('[AppsLoaderExt] Failed to register context menus:', err);
  } finally {
    settingUpMenus = false;
  }
};

// Register listeners synchronously at top level for MV3 event page / service worker
ext.runtime.onInstalled.addListener(() => {
  setupMenus();
});

if (ext.runtime.onStartup) {
  ext.runtime.onStartup.addListener(() => {
    setupMenus();
  });
}

// Also run on initial load so Firefox temporary add-on reloads always have menus immediately
setupMenus();

if (ext.contextMenus?.onClicked) {
  ext.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === MENU_SIDEBAR) {
      try {
        if (ext.sidebarAction?.open) {
          await ext.sidebarAction.open();
        } else if (ext.sidePanel?.open && tab?.windowId) {
          await ext.sidePanel.open({ windowId: tab.windowId });
        }
      } catch (err) {
        console.error('[AppsLoaderExt] Sidebar open error:', err);
      }
      return;
    }

    const url = info.menuItemId === MENU_LINK ? info.linkUrl : info.pageUrl || tab?.url;
    if (!url || !/^https?:\/\//i.test(url)) {
      await flashBadge(tab?.id, 'URL', '#f59e0b');
      return;
    }

    try {
      const stored = await ext.storage.local.get(['appsLoaderServerUrl', 'appsLoaderToken']);
      const serverUrl = stored.appsLoaderServerUrl || DEFAULT_SERVER_URL;
      const token = stored.appsLoaderToken;

      if (!token) {
        await flashBadge(tab?.id, 'LOG', '#f59e0b');
        if (ext.sidebarAction?.open) {
          ext.sidebarAction.open().catch(() => {});
        }
        return;
      }

      const title =
        info.menuItemId === MENU_LINK
          ? info.linkText || info.selectionText || ''
          : tab?.title || '';
      const icon = info.menuItemId === MENU_LINK ? '' : tab?.favIconUrl || '';

      const res = await fetch(`${serverUrl}/api/bookmarks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          url,
          title: String(title || '').trim(),
          icon: /^https?:\/\//i.test(icon) ? icon : '',
          isPublic: true,
          isProtected: false
        })
      });

      if (res.ok) {
        await flashBadge(tab?.id, '✓', '#10b981');
      } else {
        console.error('[AppsLoaderExt] Save failed status:', res.status);
        await flashBadge(tab?.id, '!', '#ef4444');
      }
    } catch (err) {
      console.error('[AppsLoaderExt] Context save error:', err);
      await flashBadge(tab?.id, '!', '#ef4444');
    }
  });
}
