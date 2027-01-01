import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import * as db from '../db.js';
import { UPLOADS_DIR } from '../config.js';
import {
  generateToken,
  generateApiToken,
  getCookieOptions,
  isExtensionOrigin,
  optionalAuth,
  requireAuthApi,
  requireCookieSessionApi,
  requireAdminApi,
  requireApprovalApi
} from '../middleware.js';
import {
  createRateLimiter,
  createSlug,
  resolveSafeAppDir,
  sanitizeUser,
  fetchUrlMetadata,
  parseFileContent,
  buildStandaloneHtml,
  verifySameOrigin,
  hashSecret,
  verifySecret,
  parseNetscapeBookmarksHtml,
  toNetscapeBookmarksHtml
} from '../security.js';

const router = express.Router();

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.html' && ext !== '.htm') {
      return cb(new Error('Only .html or .htm files are allowed'));
    }
    cb(null, true);
  }
});

// Rate limiters
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, name: 'auth' });
const pinLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 6, name: 'pin' });
const previewLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 25, name: 'preview' });

const getClientIp = (req) =>
  (req.headers['x-forwarded-for']?.toString().split(',')[0] || req.ip || 'unknown').trim();

const moveFileToApp = (tempPath, slug) => {
  const appDir = resolveSafeAppDir(slug);
  if (!appDir) throw new Error('Invalid app slug');
  if (!fs.existsSync(appDir)) fs.mkdirSync(appDir, { recursive: true });
  fs.renameSync(tempPath, path.join(appDir, 'index.html'));
};

const writeHtmlToApp = (content, slug) => {
  const appDir = resolveSafeAppDir(slug);
  if (!appDir) throw new Error('Invalid app slug');
  if (!fs.existsSync(appDir)) fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(appDir, 'index.html'), content, 'utf-8');
};

const safeUnlink = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.error('[Upload] Temp cleanup error:', err.message);
  }
};

const isSafeHttpUrl = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

const normalizeUrl = (raw) => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

// Disable caching for all API responses so PWA is always live
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Strict CORS for browser extensions (Bearer token auth only, NO cookies/credentials)
router.use((req, res, next) => {
  const origin = req.headers.origin;
  const isExtAllowedPath =
    req.path.startsWith('/ext/') ||
    req.path.startsWith('/bookmarks') ||
    req.path === '/preview-url' ||
    req.path === '/health';

  if (isExtensionOrigin(origin) && isExtAllowedPath) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  }

  // Standard web dashboard routes keep same-origin CSRF guard
  if (req.headers.authorization?.toLowerCase().startsWith('bearer ') && isExtAllowedPath) {
    return next();
  }

  return verifySameOrigin(req, res, next);
});

// --- Health ---
router.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

// --- Auth ---
router.get('/auth/me', optionalAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.post('/auth/login', async (req, res) => {
  const ip = getClientIp(req);
  const limit = authLimiter.check(`login:${ip}`);
  if (!limit.allowed) {
    res.setHeader('Retry-After', limit.retryAfterSec);
    return res.status(429).json({ error: `Too many login attempts. Try again in ${limit.retryAfterSec}s.` });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const user = db.findUserByUsername(username);
  const check = user ? await verifySecret(password, user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    console.log('[Auth] Login failed for user:', username);
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  if (check.needsRehash) {
    db.updateUserPassword(user.id, await hashSecret(password));
    console.log('[Auth] Upgraded password hash to scrypt for:', username);
  }

  authLimiter.reset(`login:${ip}`);
  const token = generateToken(user);
  res.cookie('token', token, getCookieOptions(req));
  console.log('[Auth] Login success:', username);
  return res.json({ user: sanitizeUser(user) });
});

router.post('/auth/register', async (req, res) => {
  const ip = getClientIp(req);
  const limit = authLimiter.check(`register:${ip}`);
  if (!limit.allowed) {
    res.setHeader('Retry-After', limit.retryAfterSec);
    return res.status(429).json({ error: `Too many requests. Try again in ${limit.retryAfterSec}s.` });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    return res.status(400).json({
      error: 'Username must be 3–32 characters (letters, numbers, ., _, -).'
    });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  try {
    const hashed = await hashSecret(password);
    const isApproved = db.getSetting('auto_approve') === '1' ? 1 : 0;
    const info = db.createUser(username, hashed, isApproved);
    const user = db.findUserById(info.lastInsertRowid);
    const token = generateToken(user);
    res.cookie('token', token, getCookieOptions(req));
    console.log('[Auth] Registered user:', username, 'approved:', isApproved);
    return res.status(201).json({ user: sanitizeUser(user), autoApproved: isApproved === 1 });
  } catch (err) {
    console.error('[Auth] Register error:', err.message);
    return res.status(409).json({ error: 'Username is already taken' });
  }
});

router.post('/auth/logout', (_req, res) => {
  res.clearCookie('token', { path: '/' });
  return res.json({ success: true });
});

// --- Public Hub ---
router.get('/hub', optionalAuth, async (req, res) => {
  try {
    const [featuredApps, publicBookmarks] = await Promise.all([
      db.getFeaturedApps(),
      db.getPublicBookmarks()
    ]);
    res.json({
      featuredApps: featuredApps || [],
      publicBookmarks: publicBookmarks || [],
      user: sanitizeUser(req.user)
    });
  } catch (err) {
    console.error('[API /hub] Error:', err);
    res.status(500).json({ error: 'Failed to load hub data' });
  }
});

// --- Apps CRUD ---
router.get('/apps', requireAuthApi, (req, res) => {
  const apps = db.getAppsByUser(req.user.id);
  res.json({ apps });
});

const handleUploadSingle = (req, res, next) => {
  upload.single('htmlFile')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large. Maximum size is 5MB.' });
    }
    return res.status(400).json({ error: err.message || 'Invalid file upload' });
  });
};

router.post('/apps', requireAuthApi, requireApprovalApi, handleUploadSingle, (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Please select an .html file to deploy' });

  let safeSlug = createSlug(req.body?.slug);
  if (!safeSlug) {
    safeSlug = createSlug(path.basename(file.originalname, path.extname(file.originalname))) || `app-${Date.now()}`;
  }
  const appTitle = String(req.body?.title || '').trim() || safeSlug;

  try {
    const existing = db.getAppBySlug(safeSlug);
    if (existing) {
      safeUnlink(file.path);
      return res.status(409).json({ error: `Slug "${safeSlug}" is already in use.` });
    }
    moveFileToApp(file.path, safeSlug);
    db.createApp(req.user.id, safeSlug, file.originalname, appTitle);
    const created = db.getAppBySlug(safeSlug);
    console.log(`[Apps] Deployed '${safeSlug}' by ${req.user.username}`);
    return res.status(201).json({ app: created });
  } catch (err) {
    console.error('[Apps] Upload error:', err);
    safeUnlink(file.path);
    return res.status(500).json({ error: 'Failed to deploy application' });
  }
});

router.put('/apps/:slug', requireAuthApi, requireApprovalApi, handleUploadSingle, (req, res) => {
  const { slug } = req.params;
  const file = req.file;
  const title = String(req.body?.title || '').trim();

  const appData = db.getAppBySlug(slug);
  if (!appData) {
    safeUnlink(file?.path);
    return res.status(404).json({ error: 'Application not found' });
  }
  if (appData.user_id !== req.user.id && req.user.role !== 'admin') {
    safeUnlink(file?.path);
    return res.status(403).json({ error: 'Not authorized to edit this application' });
  }
  if (!title) {
    safeUnlink(file?.path);
    return res.status(400).json({ error: 'Title is required' });
  }

  try {
    if (file) {
      moveFileToApp(file.path, slug);
      db.updateApp(slug, title, file.originalname);
    } else {
      db.updateApp(slug, title, null);
    }
    const updated = db.getAppBySlug(slug);
    console.log(`[Apps] Updated '${slug}' by ${req.user.username}`);
    return res.json({ app: updated });
  } catch (err) {
    console.error('[Apps] Update error:', err);
    safeUnlink(file?.path);
    return res.status(500).json({ error: 'Failed to update application' });
  }
});

router.delete('/apps/:slug', requireAuthApi, requireApprovalApi, (req, res) => {
  const { slug } = req.params;
  const appData = db.getAppBySlug(slug);
  if (!appData) return res.status(404).json({ error: 'Application not found' });
  if (appData.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to delete this application' });
  }

  try {
    db.deleteApp(slug, appData.user_id);
    const appDir = resolveSafeAppDir(slug);
    if (appDir && fs.existsSync(appDir)) {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
    console.log(`[Apps] Deleted '${slug}' by ${req.user.username}`);
    return res.json({ success: true, slug });
  } catch (err) {
    console.error('[Apps] Delete error:', err);
    return res.status(500).json({ error: 'Failed to delete application' });
  }
});

router.get('/apps/:slug/download', requireAuthApi, (req, res) => {
  const { slug } = req.params;
  const appData = db.getAppBySlug(slug);
  if (!appData) return res.status(404).json({ error: 'Application not found' });
  if (appData.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  const appDir = resolveSafeAppDir(slug);
  const filePath = appDir ? path.join(appDir, 'index.html') : null;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Source file not found' });
  }
  res.download(filePath, `${slug}.html`);
});

// --- Fiddle ---
router.get('/fiddle/:slug', requireAuthApi, (req, res) => {
  const { slug } = req.params;
  const appData = db.getAppBySlug(slug);
  if (!appData) return res.status(404).json({ error: 'Application not found' });
  if (appData.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to edit this application' });
  }

  const appDir = resolveSafeAppDir(slug);
  const filePath = appDir ? path.join(appDir, 'index.html') : null;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Application source file missing' });
  }

  const fullContent = fs.readFileSync(filePath, 'utf-8');
  const { html, css, js } = parseFileContent(fullContent);
  return res.json({
    slug: appData.slug,
    title: appData.title,
    html,
    css,
    js,
    updated_at: appData.updated_at || appData.created_at
  });
});

router.post('/fiddle/save', requireAuthApi, requireApprovalApi, (req, res) => {
  const { html, css, js, slug, title } = req.body || {};

  let safeSlug = createSlug(slug);
  if (!safeSlug) safeSlug = `fiddle-${Math.random().toString(36).substring(2, 8)}`;
  const appTitle = String(title || '').trim() || 'Untitled Fiddle';

  try {
    const existing = db.getAppBySlug(safeSlug);
    if (existing && existing.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Slug exists and belongs to another user.' });
    }

    const finalHtml = buildStandaloneHtml({ title: appTitle, html, css, js });
    writeHtmlToApp(finalHtml, safeSlug);

    if (existing) {
      db.updateApp(safeSlug, appTitle, 'index.html');
      console.log(`[Fiddle] Updated '${safeSlug}' by ${req.user.username}`);
    } else {
      db.createApp(req.user.id, safeSlug, 'Fiddle Project', appTitle);
      console.log(`[Fiddle] Created '${safeSlug}' by ${req.user.username}`);
    }

    const savedApp = db.getAppBySlug(safeSlug);
    return res.json({
      success: true,
      slug: safeSlug,
      title: appTitle,
      url: `/sites/${safeSlug}/`,
      app: savedApp
    });
  } catch (err) {
    console.error('[Fiddle] Save error:', err);
    return res.status(500).json({ error: 'Failed to save fiddle' });
  }
});

// --- API Tokens (Web Dashboard Session Only) ---
router.get('/tokens', requireCookieSessionApi, (req, res) => {
  const tokens = db.listApiTokensByUser(req.user.id);
  return res.json({ tokens });
});

router.post('/tokens', requireCookieSessionApi, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60) || 'Browser Extension';
  const existing = db.listApiTokensByUser(req.user.id);
  if (existing.length >= 20) {
    return res.status(400).json({ error: 'Maximum of 20 active API tokens reached. Revoke an unused token first.' });
  }
  const { raw, prefix, hash } = generateApiToken();
  const info = db.createApiToken(req.user.id, name, prefix, hash, 'bookmarks');
  const created = db.listApiTokensByUser(req.user.id).find((t) => t.id === Number(info.lastInsertRowid));
  console.log(`[Token] Created API token '${name}' for ${req.user.username}`);
  return res.status(201).json({ token: raw, meta: created });
});

router.delete('/tokens/:id', requireCookieSessionApi, (req, res) => {
  const id = Number(req.params.id);
  const info = db.deleteApiToken(id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Token not found' });
  console.log(`[Token] Revoked API token ID ${id} for ${req.user.username}`);
  return res.json({ success: true, id });
});

// --- Browser Extension Auth Endpoints (Bearer Token Based) ---
router.post('/ext/auth/login', async (req, res) => {
  const ip = getClientIp(req);
  const limit = authLimiter.check(`ext-login:${ip}`);
  if (!limit.allowed) {
    res.setHeader('Retry-After', limit.retryAfterSec);
    return res.status(429).json({ error: `Too many login attempts. Try again in ${limit.retryAfterSec}s.` });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const deviceName = String(req.body?.deviceName || 'Browser Extension').trim().slice(0, 60) || 'Browser Extension';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const user = db.findUserByUsername(username);
  const check = user ? await verifySecret(password, user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    console.log('[ExtAuth] Failed login for user:', username);
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  if (check.needsRehash) {
    db.updateUserPassword(user.id, await hashSecret(password));
  }

  authLimiter.reset(`ext-login:${ip}`);
  const { raw, prefix, hash } = generateApiToken();
  db.createApiToken(user.id, deviceName, prefix, hash, 'bookmarks');
  console.log(`[ExtAuth] Issued token '${deviceName}' for ${user.username}`);

  return res.json({
    token: raw,
    user: sanitizeUser(user),
    categories: db.getBookmarkCategories(user.id)
  });
});

router.get('/ext/me', requireAuthApi, (req, res) => {
  return res.json({
    user: sanitizeUser(req.user),
    categories: db.getBookmarkCategories(req.user.id),
    serverTime: Date.now()
  });
});

router.post('/ext/logout', requireAuthApi, (req, res) => {
  if (req.apiTokenHash) {
    db.deleteApiTokenByHash(req.apiTokenHash);
    console.log(`[ExtAuth] Revoked extension token for ${req.user.username}`);
  }
  return res.json({ success: true });
});

// --- Bookmarks ---
router.get('/bookmarks', requireAuthApi, (req, res) => {
  let bookmarks = db.getBookmarksByUser(req.user.id);
  const q = String(req.query?.q || '').trim().toLowerCase();
  const category = String(req.query?.category || '').trim();
  const visibility = String(req.query?.visibility || '').trim().toLowerCase();

  if (category) {
    bookmarks = bookmarks.filter((b) => (b.category || '').trim().toLowerCase() === category.toLowerCase());
  }
  if (visibility === 'public') {
    bookmarks = bookmarks.filter((b) => b.is_public === 1 && b.is_protected === 0);
  } else if (visibility === 'private') {
    bookmarks = bookmarks.filter((b) => b.is_public === 0 && b.is_protected === 0);
  } else if (visibility === 'vault') {
    bookmarks = bookmarks.filter((b) => b.is_protected === 1);
  }
  if (q) {
    bookmarks = bookmarks.filter(
      (b) =>
        (b.title || '').toLowerCase().includes(q) ||
        (b.url || '').toLowerCase().includes(q) ||
        (b.category || '').toLowerCase().includes(q)
    );
  }

  const categories = db.getBookmarkCategories(req.user.id);
  res.json({ bookmarks, categories });
});

router.get('/bookmarks/categories', requireAuthApi, (req, res) => {
  res.json({ categories: db.getBookmarkCategories(req.user.id) });
});

router.get('/bookmarks/check', requireAuthApi, (req, res) => {
  const url = normalizeUrl(req.query?.url);
  if (!url || !isSafeHttpUrl(url)) {
    return res.status(400).json({ error: 'Valid http(s) URL query param required' });
  }
  const existing = db.getBookmarkByUrl(req.user.id, url);
  return res.json({ exists: Boolean(existing), bookmark: existing || null });
});

// Export bookmarks (JSON or Chrome/Firefox Netscape HTML)
router.get('/bookmarks/export', requireAuthApi, (req, res) => {
  const format = String(req.query?.format || 'json').toLowerCase();
  const bookmarks = db.getBookmarksByUser(req.user.id);
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="apps-loader-bookmarks-${stamp}.html"`);
    return res.send(toNetscapeBookmarksHtml(bookmarks));
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="apps-loader-bookmarks-${stamp}.json"`);
  return res.send(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        version: 1,
        bookmarks: bookmarks.map((b) => ({
          url: b.url,
          title: b.title || '',
          icon: b.icon || '',
          category: b.category || '',
          isPublic: b.is_public === 1,
          isProtected: b.is_protected === 1
        }))
      },
      null,
      2
    )
  );
});

// Import bookmarks (JSON array or Chrome/Firefox Netscape HTML)
router.post('/bookmarks/import', requireAuthApi, requireApprovalApi, (req, res) => {
  let rawItems = [];
  if (typeof req.body?.html === 'string' && req.body.html.trim()) {
    rawItems = parseNetscapeBookmarksHtml(req.body.html);
  } else if (Array.isArray(req.body?.bookmarks)) {
    rawItems = req.body.bookmarks;
  } else {
    return res.status(400).json({ error: 'Provide either a bookmarks JSON array or Netscape HTML content.' });
  }

  const sanitized = [];
  for (const item of rawItems.slice(0, 2000)) {
    const url = normalizeUrl(item?.url);
    if (!url || !isSafeHttpUrl(url)) continue;
    const isProtected = item?.isProtected ? true : false;
    const isPublic = isProtected ? false : Boolean(item?.isPublic);
    const rawIcon = String(item?.icon || '').trim();
    sanitized.push({
      url,
      title: String(item?.title || '').trim().slice(0, 120),
      icon: rawIcon && isSafeHttpUrl(rawIcon) ? rawIcon : '',
      category: String(item?.category || '').trim().slice(0, 40),
      isPublic,
      isProtected
    });
  }

  if (sanitized.length === 0) {
    return res.status(400).json({ error: 'No valid http(s) bookmarks found to import.' });
  }

  try {
    const result = db.createBookmarksBulk(req.user.id, sanitized);
    console.log(`[Bookmark] Imported ${result.imported} (skipped ${result.skipped}) for ${req.user.username}`);
    return res.json({ success: true, ...result, total: sanitized.length });
  } catch (err) {
    console.error('[Bookmark] Import error:', err);
    return res.status(500).json({ error: 'Failed to import bookmarks' });
  }
});

router.post('/preview-url', requireAuthApi, async (req, res) => {
  const limit = previewLimiter.check(`preview:${req.user.id}`);
  if (!limit.allowed) {
    return res.status(429).json({ error: 'Too many preview requests. Slow down briefly.' });
  }
  const rawUrl = String(req.body?.url || '').trim();
  if (!rawUrl) return res.status(400).json({ error: 'URL is required' });

  try {
    const data = await fetchUrlMetadata(rawUrl);
    return res.json(data);
  } catch (err) {
    console.error('[Metadata] Blocked or failed:', rawUrl, err.message);
    return res.status(400).json({ error: err.message || 'Could not fetch URL metadata' });
  }
});

router.post('/bookmarks', requireAuthApi, requireApprovalApi, (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url || !isSafeHttpUrl(url)) {
    return res.status(400).json({ error: 'Please provide a valid http(s) URL' });
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const rawIcon = String(req.body?.icon || '').trim();
  const icon = rawIcon && isSafeHttpUrl(rawIcon) ? rawIcon : '';
  const category = String(req.body?.category || '').trim().slice(0, 40);
  const isProtected = req.body?.isProtected ? 1 : 0;
  // Private by default; protected vault items are never shown publicly
  const wantsPublic =
    req.body?.isPublic === true ||
    req.body?.isPublic === 1 ||
    req.body?.isPublic === '1' ||
    req.body?.isPublic === 'on';
  const isPublic = isProtected ? 0 : (wantsPublic ? 1 : 0);

  try {
    const info = db.createBookmark(req.user.id, url, title, icon, isPublic, isProtected, category);
    const created = db.getBookmarkById(info.lastInsertRowid, req.user.id);
    console.log(`[Bookmark] Created ID ${info.lastInsertRowid} by ${req.user.username}`);
    return res.status(201).json({ bookmark: created });
  } catch (err) {
    console.error('[Bookmark] Create error:', err);
    return res.status(500).json({ error: 'Failed to save bookmark' });
  }
});

// Bulk update bookmark visibility (public / private / vault)
router.patch('/bookmarks/bulk', requireAuthApi, requireApprovalApi, (req, res) => {
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = [...new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one bookmark to update.' });
  }

  let isPublic = 0;
  let isProtected = 0;
  const vis = String(req.body?.visibility || '').toLowerCase();
  if (vis === 'vault') {
    isPublic = 0;
    isProtected = 1;
  } else if (vis === 'public') {
    isPublic = 1;
    isProtected = 0;
  } else if (vis === 'private') {
    isPublic = 0;
    isProtected = 0;
  } else if (req.body?.isProtected !== undefined || req.body?.isPublic !== undefined) {
    isProtected = req.body?.isProtected ? 1 : 0;
    isPublic = isProtected ? 0 : (req.body?.isPublic ? 1 : 0);
  } else {
    return res.status(400).json({ error: 'Specify visibility: public, private, or vault.' });
  }

  const updated = db.bulkUpdateBookmarksVisibility(req.user.id, ids, { isPublic, isProtected });
  console.log(`[Bookmark] Bulk updated ${updated} bookmark(s) to ${vis || (isProtected ? 'vault' : isPublic ? 'public' : 'private')} by ${req.user.username}`);
  return res.json({ success: true, updated, isPublic, isProtected });
});

// Bulk delete bookmarks
router.post('/bookmarks/bulk-delete', requireAuthApi, (req, res) => {
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = [...new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (ids.length === 0) {
    return res.status(400).json({ error: 'Select at least one bookmark to delete.' });
  }

  const deleted = db.bulkDeleteBookmarks(req.user.id, ids);
  console.log(`[Bookmark] Bulk deleted ${deleted} bookmark(s) by ${req.user.username}`);
  return res.json({ success: true, deleted });
});

router.patch('/bookmarks/:id', requireAuthApi, requireApprovalApi, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.getBookmarkById(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Bookmark not found' });

  const url = req.body?.url !== undefined ? normalizeUrl(req.body.url) : existing.url;
  if (!isSafeHttpUrl(url)) return res.status(400).json({ error: 'Invalid URL' });

  const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 120) : existing.title;
  const rawIcon = req.body?.icon !== undefined ? String(req.body.icon).trim() : existing.icon;
  const icon = rawIcon && isSafeHttpUrl(rawIcon) ? rawIcon : '';
  const category = req.body?.category !== undefined ? String(req.body.category).trim().slice(0, 40) : (existing.category || '');
  const isProtected = req.body?.isProtected !== undefined ? (req.body.isProtected ? 1 : 0) : existing.is_protected;
  const isPublic = isProtected
    ? 0
    : (req.body?.isPublic !== undefined ? (req.body.isPublic ? 1 : 0) : existing.is_public);

  db.updateBookmark(id, req.user.id, { url, title, icon, category, isPublic, isProtected });
  const updated = db.getBookmarkById(id, req.user.id);
  return res.json({ bookmark: updated });
});

router.delete('/bookmarks/:id', requireAuthApi, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.getBookmarkById(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Bookmark not found' });
  db.deleteBookmark(id, req.user.id);
  console.log(`[Bookmark] Deleted ID ${id} by ${req.user.username}`);
  return res.json({ success: true, id });
});

// --- Vault PIN ---
router.put('/settings/pin', requireAuthApi, async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!/^\d{4,8}$/.test(pin)) {
    return res.status(400).json({ error: 'PIN must be 4 to 8 numeric digits.' });
  }
  const hashed = await hashSecret(pin);
  db.setUserPin(req.user.id, hashed);
  console.log(`[Pin] Updated PIN for ${req.user.username}`);
  return res.json({ success: true, hasPin: true });
});

router.delete('/settings/pin', requireAuthApi, (req, res) => {
  db.setUserPin(req.user.id, null);
  console.log(`[Pin] Removed PIN for ${req.user.username}`);
  return res.json({ success: true, hasPin: false });
});

router.post('/verify-pin', optionalAuth, async (req, res) => {
  const ip = getClientIp(req);
  const pin = String(req.body?.pin || '').trim();
  const username = String(req.body?.username || '').trim();

  if (!pin) return res.status(400).json({ error: 'PIN is required' });

  const targetUser = req.user || (username ? db.findUserByUsername(username) : null);
  if (!targetUser) {
    return res.status(400).json({ error: 'Please sign in or enter your username to unlock your vault.' });
  }

  const rateKey = `pin:${ip}:${targetUser.username}`;
  const limit = pinLimiter.check(rateKey);
  if (!limit.allowed) {
    res.setHeader('Retry-After', limit.retryAfterSec);
    return res.status(429).json({
      error: `Too many wrong PIN attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.`
    });
  }

  if (!targetUser.pin) {
    return res.status(403).json({ error: 'No vault PIN configured for this account.' });
  }

  const check = await verifySecret(pin, targetUser.pin);
  if (!check.valid) {
    return res.status(403).json({ error: 'Incorrect PIN' });
  }

  if (check.needsRehash) {
    db.setUserPin(targetUser.id, await hashSecret(pin));
  }

  pinLimiter.reset(rateKey);
  const links = db.getProtectedBookmarks(targetUser.id);
  return res.json({ success: true, links, author: targetUser.username });
});

// --- Admin ---
router.get('/admin/overview', requireAuthApi, requireAdminApi, (_req, res) => {
  const users = db.getAllUsers();
  const apps = db.getAllApps();
  const autoApprove = db.getSetting('auto_approve') === '1';
  res.json({ users, apps, autoApprove });
});

router.patch('/admin/users/:id', requireAuthApi, requireAdminApi, (req, res) => {
  const userId = Number(req.params.id);
  const target = db.findUserById(userId);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'admin') return res.status(400).json({ error: 'Cannot modify admin account status' });

  const isApproved = req.body?.isApproved ? 1 : 0;
  db.updateUserStatus(userId, isApproved);
  console.log(`[Admin] User ${target.username} (ID ${userId}) approved=${isApproved}`);
  return res.json({ success: true, userId, is_approved: isApproved });
});

router.put('/admin/settings', requireAuthApi, requireAdminApi, (req, res) => {
  const autoApprove = Boolean(req.body?.autoApprove);
  db.setSetting('auto_approve', autoApprove ? '1' : '0');
  console.log('[Admin] auto_approve =', autoApprove);
  return res.json({ success: true, autoApprove });
});

router.patch('/admin/apps/:id', requireAuthApi, requireAdminApi, (req, res) => {
  const appId = Number(req.params.id);
  const appData = db.getAppById(appId);
  if (!appData) return res.status(404).json({ error: 'App not found' });

  const isFeatured = req.body?.isFeatured ? 1 : 0;
  db.updateAppFeatured(appId, isFeatured);
  console.log(`[Admin] App '${appData.slug}' featured=${isFeatured}`);
  return res.json({ success: true, appId, is_featured: isFeatured });
});

router.delete('/admin/apps/:slug', requireAuthApi, requireAdminApi, (req, res) => {
  const { slug } = req.params;
  const appData = db.getAppBySlug(slug);
  if (!appData) return res.status(404).json({ error: 'App not found' });

  db.deleteApp(slug, appData.user_id);
  const appDir = resolveSafeAppDir(slug);
  if (appDir && fs.existsSync(appDir)) {
    fs.rmSync(appDir, { recursive: true, force: true });
  }
  console.log(`[Admin] Force-deleted app '${slug}'`);
  return res.json({ success: true, slug });
});

export default router;
