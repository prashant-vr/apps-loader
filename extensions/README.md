# Apps Loader Browser Extensions (Chrome & Firefox)

Pre-configured for **`https://apps-loader.logicmesh.ovh`** (editable in Settings ⚙).

## Syncing Shared Files
Whenever you edit files in `extensions/shared/`, run:
```bash
npm run build:ext
```
This copies `popup.html`, `popup.css`, `popup.js`, `background.js`, and `icons/` into both `extensions/chrome/` and `extensions/firefox/`.

## Install in Firefox (Popup + Sidebar)
1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. **Recommended (fixes Flatpak/Snap sandbox issue!)**: Select the packaged archive **`extensions/dist/apps_loader_bookmarks-1.3.0.zip`** instead of `manifest.json`.
   *(Why? On Flatpak/Snap Firefox, picking `manifest.json` alone only grants sandbox access to that single file — causing `last updated: 1970`, missing icons, blank popup, and no right-click menu. Loading the `.zip` lets Firefox read every file inside.)*
   To rebuild the zip after edits: `npm run build:firefox-zip`.
4. Open the **Sidebar** with **`Alt+Shift+L`** (or the `▤` icon inside the popup, or View → Sidebar → Apps Loader, or right-click → **Open Apps Loader Sidebar**).

### Firefox Tip: Host Permissions
Firefox MV3 may prompt you to allow access to `apps-loader.logicmesh.ovh`. Click the **"Allow Access"** button if shown in the popup/sidebar banner (or go to `about:addons` → Apps Loader Bookmarks → **Permissions** and enable access to `https://apps-loader.logicmesh.ovh/*`).

### Firefox Debugging
If anything doesn't respond, open `about:debugging#/runtime/this-firefox` → click **Inspect** next to *Apps Loader Bookmarks* to view Console logs.

## Install in Chrome / Brave / Edge (Popup + Side Panel)
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select `extensions/chrome`
4. Click the `▤` button inside the popup (or right-click → **Open Apps Loader Sidebar**) to open the Chrome Side Panel.

## Authentication
- **Option A**: Sign in directly with your username & password inside the popup or sidebar — mints a revocable `alb_...` API token automatically.
- **Option B**: Create a token in `https://apps-loader.logicmesh.ovh/dashboard` → **Bookmarks** → **Extension API Tokens** and paste it under the **API Token** tab.

## Shortcuts & Features
- **`Alt+Shift+B`** — Open bookmark popup
- **`Alt+Shift+L`** — Toggle Firefox Sidebar
- **Right-click** page/frame/selection → **Save page to Apps Loader**
- **Right-click** link → **Save link to Apps Loader**
- **Sidebar mode** automatically follows your active tab as you browse
- Uses **Bearer API tokens** (SHA-256 hashed in SQLite, zero cookies)
