// Cross-browser MV3 background script (Chrome service worker & Firefox background script)
const ext = globalThis.browser ?? globalThis.chrome;
const DEFAULT_SERVER_URL = 'https://apps-loader.logicmesh.ovh';
const MENU_PAGE = 'apps-loader-save-page';
const MENU_LINK = 'apps-loader-save-link';

const flashBadge = async (tabId, text, color) => {
  if (!ext.action?.setBadgeText) return;
  try {
    const target = tabId ? { tabId } : {};
    await ext.action.setBadgeText({ ...target, text });
    await ext.action.setBadgeBackgroundColor({ ...target, color });
    setTimeout(() => {
      ext.action.setBadgeText({ ...target, text: '' }).catch(() => {});
    }, 2200);
  } catch {
    // Ignore badge errors on restricted pages
  }
};

const setupMenus = () => {
  if (!ext.contextMenus) return;
  ext.contextMenus.removeAll(() => {
    ext.contextMenus.create({
      id: MENU_PAGE,
      title: 'Save page to Apps Loader',
      contexts: ['page']
    });
    ext.contextMenus.create({
      id: MENU_LINK,
      title: 'Save link to Apps Loader',
      contexts: ['link']
    });
  });
};

ext.runtime.onInstalled.addListener(setupMenus);
if (ext.runtime.onStartup) {
  ext.runtime.onStartup.addListener(setupMenus);
}

ext.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.menuItemId === MENU_LINK ? info.linkUrl : info.pageUrl || tab?.url;
  if (!url || !/^https?:\/\//i.test(url)) return;

  const stored = await ext.storage.local.get(['appsLoaderServerUrl', 'appsLoaderToken']);
  const serverUrl = stored.appsLoaderServerUrl || DEFAULT_SERVER_URL;
  const token = stored.appsLoaderToken;

  if (!token) {
    await flashBadge(tab?.id, 'AUTH', '#f59e0b');
    return;
  }

  try {
    const title = info.menuItemId === MENU_LINK ? info.selectionText || '' : tab?.title || '';
    const icon = info.menuItemId === MENU_LINK ? '' : tab?.favIconUrl || '';
    const res = await fetch(`${serverUrl}/api/bookmarks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url,
        title: title.trim(),
        icon: /^https?:\/\//i.test(icon) ? icon : '',
        isPublic: true,
        isProtected: false
      })
    });

    if (res.ok) {
      await flashBadge(tab?.id, '✓', '#10b981');
    } else {
      await flashBadge(tab?.id, '!', '#ef4444');
    }
  } catch (err) {
    console.error('[AppsLoaderExt] Context save error:', err);
    await flashBadge(tab?.id, '!', '#ef4444');
  }
});
