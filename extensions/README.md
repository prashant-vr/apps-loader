# Apps Loader Browser Extensions (Chrome & Firefox)

Pre-configured for **`https://apps-loader.logicmesh.ovh`** (changeable in the extension's ⚙ Settings).

## Syncing Shared Files
Whenever you edit files in `extensions/shared/`, run:
```bash
npm run build:ext
```
This copies `popup.html`, `popup.css`, `popup.js`, `background.js`, and `icons/` into both `extensions/chrome/` and `extensions/firefox/`.

## Install in Chrome / Brave / Edge
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `extensions/chrome` folder

## Install in Firefox
1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Select `extensions/firefox/manifest.json`

*(For permanent installation in Firefox, zip the contents of `extensions/firefox/` and submit it as an unlisted self-distributed add-on on `addons.mozilla.org`.)*

## Authentication
- **Option A (Quickest)**: Sign in with your username and password directly inside the popup — it creates a dedicated revocable API token (`alb_...`) automatically.
- **Option B (Recommended for shared machines)**: Go to `https://apps-loader.logicmesh.ovh/dashboard` → **Bookmarks** → **Extension API Tokens**, create a token, copy it once, and paste it under the **API Token** tab in the extension.

## Shortcuts & Features
- **`Alt+Shift+B`** opens the bookmark popup on the current tab.
- **Right-click** any page or link → **Save page / link to Apps Loader**.
- Automatically detects if the current URL is already saved and lets you **Update** or **Delete** it.
- Supports **Public**, **Private**, and **PIN Vault** visibility plus category chips.
- Uses **Bearer API tokens** (SHA-256 hashed on the server, never cookies) so cross-site CSRF is impossible.
