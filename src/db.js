import Database from 'better-sqlite3';
import Keyv from 'keyv';

const db = new Database('database.sqlite');
const cache = new Keyv();

// --- OPTIMIZATIONS ---
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = 64000');

// --- CACHE KEYS ---
const CACHE_KEYS = {
  FEATURED_APPS: 'featured_apps',
  PUBLIC_BOOKMARKS: 'public_bookmarks'
};

const invalidateCache = async (keys) => {
  try {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) await cache.delete(k);
  } catch (err) {
    console.error('[Cache] Error invalidating cache:', err.message);
  }
};

// Initialize Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    role TEXT DEFAULT 'user',
    is_approved INTEGER DEFAULT 0,
    pin TEXT
  );

  CREATE TABLE IF NOT EXISTS apps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    slug TEXT UNIQUE,
    original_name TEXT,
    title TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_featured INTEGER DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    url TEXT NOT NULL,
    title TEXT,
    icon TEXT,
    category TEXT DEFAULT '',
    is_public INTEGER DEFAULT 0,
    is_protected INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_approve', '0');

  CREATE TABLE IF NOT EXISTS api_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    token_prefix TEXT NOT NULL,
    token_hash TEXT UNIQUE NOT NULL,
    scope TEXT DEFAULT 'bookmarks',
    last_used_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Auto-migration helper for existing legacy databases
const ensureColumn = (table, column, definition) => {
  try {
    const tableInfo = db.prepare(`PRAGMA table_info(${table})`).all();
    const exists = tableInfo.some((col) => col.name === column);
    if (!exists) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      console.log(`[DB Migration] Added missing column '${column}' to '${table}' table.`);
    }
  } catch (err) {
    console.error(`[DB Migration] Error checking column '${column}' in '${table}':`, err.message);
  }
};

ensureColumn('users', 'pin', 'TEXT');
ensureColumn('users', 'role', "TEXT DEFAULT 'user'");
ensureColumn('users', 'is_approved', 'INTEGER DEFAULT 0');
ensureColumn('apps', 'is_featured', 'INTEGER DEFAULT 0');
ensureColumn('apps', 'updated_at', 'DATETIME');
ensureColumn('bookmarks', 'is_public', 'INTEGER DEFAULT 0');
ensureColumn('bookmarks', 'is_protected', 'INTEGER DEFAULT 0');
ensureColumn('bookmarks', 'category', "TEXT DEFAULT ''");

// Backfill updated_at for legacy rows where it's NULL
db.exec('UPDATE apps SET updated_at = created_at WHERE updated_at IS NULL');

// Create Performance Indexes safely after columns are guaranteed to exist
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_apps_user ON apps(user_id);
  CREATE INDEX IF NOT EXISTS idx_apps_featured ON apps(is_featured);
  CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(user_id);
  CREATE INDEX IF NOT EXISTS idx_bookmarks_public ON bookmarks(is_public, is_protected);
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
`);

// --- User Functions ---
export const createUser = (username, password, isApproved = 0, role = 'user') => {
  const stmt = db.prepare('INSERT INTO users (username, password, is_approved, role) VALUES (?, ?, ?, ?)');
  return stmt.run(username, password, isApproved, role);
};

export const findUserByUsername = (username) => {
  const stmt = db.prepare('SELECT * FROM users WHERE username = ?');
  return stmt.get(username);
};

export const findUserById = (id) => {
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  return stmt.get(id);
};

export const getAllUsers = () => {
  const stmt = db.prepare(`
    SELECT id, username, role, is_approved, (pin IS NOT NULL AND pin != '') as has_pin
    FROM users ORDER BY id DESC
  `);
  return stmt.all();
};

export const updateUserStatus = (userId, isApproved) => {
  const stmt = db.prepare('UPDATE users SET is_approved = ? WHERE id = ?');
  return stmt.run(isApproved, userId);
};

export const updateUserPassword = (userId, hashedPassword) => {
  const stmt = db.prepare('UPDATE users SET password = ? WHERE id = ?');
  return stmt.run(hashedPassword, userId);
};

// --- App Functions ---
export const createApp = (userId, slug, originalName, title) => {
  const stmt = db.prepare(
    'INSERT INTO apps (user_id, slug, original_name, title, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)'
  );
  const res = stmt.run(userId, slug, originalName, title);
  invalidateCache([CACHE_KEYS.FEATURED_APPS]);
  return res;
};

export const getAppsByUser = (userId) => {
  const stmt = db.prepare('SELECT * FROM apps WHERE user_id = ? ORDER BY COALESCE(updated_at, created_at) DESC');
  return stmt.all(userId);
};

export const getAppBySlug = (slug) => {
  const stmt = db.prepare('SELECT * FROM apps WHERE slug = ?');
  return stmt.get(slug);
};

export const getAppById = (id) => {
  const stmt = db.prepare('SELECT * FROM apps WHERE id = ?');
  return stmt.get(id);
};

export const updateApp = (slug, title, originalName) => {
  if (originalName) {
    const stmt = db.prepare(
      'UPDATE apps SET title = ?, original_name = ?, updated_at = CURRENT_TIMESTAMP WHERE slug = ?'
    );
    stmt.run(title, originalName, slug);
  } else {
    const stmt = db.prepare(
      'UPDATE apps SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE slug = ?'
    );
    stmt.run(title, slug);
  }
  invalidateCache([CACHE_KEYS.FEATURED_APPS]);
};

export const deleteApp = (slug, userId) => {
  const stmt = db.prepare('DELETE FROM apps WHERE slug = ? AND user_id = ?');
  const res = stmt.run(slug, userId);
  invalidateCache([CACHE_KEYS.FEATURED_APPS]);
  return res;
};

export const getAllApps = () => {
  const stmt = db.prepare(`
    SELECT apps.*, users.username as author
    FROM apps
    JOIN users ON apps.user_id = users.id
    ORDER BY COALESCE(apps.updated_at, apps.created_at) DESC
  `);
  return stmt.all();
};

export const getFeaturedApps = async () => {
  const cached = await cache.get(CACHE_KEYS.FEATURED_APPS);
  if (cached) return cached;

  const stmt = db.prepare(`
    SELECT apps.id, apps.slug, apps.title, apps.original_name, apps.created_at, apps.updated_at,
           apps.is_featured, users.username as author
    FROM apps
    JOIN users ON apps.user_id = users.id
    WHERE apps.is_featured = 1
    ORDER BY COALESCE(apps.updated_at, apps.created_at) DESC
  `);
  const data = stmt.all();
  await cache.set(CACHE_KEYS.FEATURED_APPS, data, 1000 * 60 * 60 * 24);
  return data;
};

export const updateAppFeatured = (appId, isFeatured) => {
  const stmt = db.prepare('UPDATE apps SET is_featured = ? WHERE id = ?');
  const res = stmt.run(isFeatured, appId);
  invalidateCache([CACHE_KEYS.FEATURED_APPS]);
  return res;
};

// --- Settings Functions ---
export const getSetting = (key) => {
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const result = stmt.get(key);
  return result ? result.value : null;
};

export const setSetting = (key, value) => {
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  return stmt.run(key, value);
};

// --- Bookmark Functions ---
export const createBookmark = (userId, url, title, icon, isPublic, isProtected = 0, category = '') => {
  const stmt = db.prepare(
    'INSERT INTO bookmarks (user_id, url, title, icon, category, is_public, is_protected) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const res = stmt.run(userId, url, title, icon, category, isPublic, isProtected);
  invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return res;
};

export const getBookmarksByUser = (userId) => {
  const stmt = db.prepare('SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC');
  return stmt.all(userId);
};

export const getBookmarkById = (id, userId) => {
  const stmt = db.prepare('SELECT * FROM bookmarks WHERE id = ? AND user_id = ?');
  return stmt.get(id, userId);
};

export const updateBookmark = (id, userId, { url, title, icon, category, isPublic, isProtected }) => {
  const stmt = db.prepare(`
    UPDATE bookmarks
    SET url = ?, title = ?, icon = ?, category = ?, is_public = ?, is_protected = ?
    WHERE id = ? AND user_id = ?
  `);
  const res = stmt.run(url, title, icon, category, isPublic, isProtected, id, userId);
  invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return res;
};

export const getPublicBookmarks = async () => {
  const cached = await cache.get(CACHE_KEYS.PUBLIC_BOOKMARKS);
  if (cached) return cached;

  const data = db.prepare(`
    SELECT bookmarks.id, bookmarks.url, bookmarks.title, bookmarks.icon, bookmarks.category,
           bookmarks.created_at, users.username as author
    FROM bookmarks
    JOIN users ON bookmarks.user_id = users.id
    WHERE bookmarks.is_public = 1 AND bookmarks.is_protected = 0
    ORDER BY bookmarks.created_at DESC
  `).all();

  await cache.set(CACHE_KEYS.PUBLIC_BOOKMARKS, data, 1000 * 60 * 60 * 24);
  return data;
};

export const deleteBookmark = (id, userId) => {
  const stmt = db.prepare('DELETE FROM bookmarks WHERE id = ? AND user_id = ?');
  const res = stmt.run(id, userId);
  invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return res;
};

export const bulkDeleteBookmarks = (userId, ids) => {
  const del = db.prepare('DELETE FROM bookmarks WHERE id = ? AND user_id = ?');
  let count = 0;
  const runTx = db.transaction((list) => {
    for (const id of list) {
      count += del.run(id, userId).changes;
    }
  });
  runTx(ids);
  if (count > 0) invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return count;
};

export const bulkUpdateBookmarksVisibility = (userId, ids, { isPublic, isProtected }) => {
  const upd = db.prepare(
    'UPDATE bookmarks SET is_public = ?, is_protected = ? WHERE id = ? AND user_id = ?'
  );
  let count = 0;
  const runTx = db.transaction((list) => {
    for (const id of list) {
      count += upd.run(isPublic ? 1 : 0, isProtected ? 1 : 0, id, userId).changes;
    }
  });
  runTx(ids);
  if (count > 0) invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return count;
};

export const setUserPin = (userId, hashedPin) => {
  const stmt = db.prepare('UPDATE users SET pin = ? WHERE id = ?');
  return stmt.run(hashedPin, userId);
};

export const getProtectedBookmarks = (userId) => {
  return db.prepare(`
    SELECT bookmarks.id, bookmarks.url, bookmarks.title, bookmarks.icon, bookmarks.category,
           bookmarks.created_at, users.username as author
    FROM bookmarks
    JOIN users ON bookmarks.user_id = users.id
    WHERE bookmarks.is_protected = 1 AND bookmarks.user_id = ?
    ORDER BY bookmarks.created_at DESC
  `).all(userId);
};

export const getBookmarkByUrl = (userId, url) => {
  const clean = String(url || '').trim();
  const alt = clean.endsWith('/') ? clean.slice(0, -1) : `${clean}/`;
  return db.prepare(`
    SELECT * FROM bookmarks
    WHERE user_id = ? AND (url = ? OR url = ?)
    ORDER BY created_at DESC LIMIT 1
  `).get(userId, clean, alt);
};

export const getBookmarkCategories = (userId) => {
  return db.prepare(`
    SELECT DISTINCT category FROM bookmarks
    WHERE user_id = ? AND category IS NOT NULL AND TRIM(category) != ''
    ORDER BY category COLLATE NOCASE ASC
  `).all(userId).map((r) => r.category.trim());
};

export const createBookmarksBulk = (userId, items) => {
  const insert = db.prepare(
    'INSERT INTO bookmarks (user_id, url, title, icon, category, is_public, is_protected) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const existsStmt = db.prepare('SELECT id FROM bookmarks WHERE user_id = ? AND (url = ? OR url = ?) LIMIT 1');
  let imported = 0;
  let skipped = 0;

  const runTx = db.transaction((list) => {
    for (const item of list) {
      const clean = item.url.trim();
      const alt = clean.endsWith('/') ? clean.slice(0, -1) : `${clean}/`;
      if (existsStmt.get(userId, clean, alt)) {
        skipped += 1;
        continue;
      }
      insert.run(userId, clean, item.title, item.icon, item.category, item.isPublic ? 1 : 0, item.isProtected ? 1 : 0);
      imported += 1;
    }
  });

  runTx(items);
  if (imported > 0) invalidateCache([CACHE_KEYS.PUBLIC_BOOKMARKS]);
  return { imported, skipped };
};

export const backupDatabase = async (destPath) => {
  return db.backup(destPath);
};

// --- API Token Functions (Store SHA-256 hash only) ---
export const createApiToken = (userId, name, tokenPrefix, tokenHash, scope = 'bookmarks') => {
  const stmt = db.prepare(`
    INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, scope)
    VALUES (?, ?, ?, ?, ?)
  `);
  return stmt.run(userId, name, tokenPrefix, tokenHash, scope);
};

export const listApiTokensByUser = (userId) => {
  return db.prepare(`
    SELECT id, name, token_prefix, scope, last_used_at, created_at
    FROM api_tokens
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(userId);
};

export const findApiTokenWithUser = (tokenHash) => {
  return db.prepare(`
    SELECT api_tokens.id as token_id, api_tokens.user_id, api_tokens.name as token_name,
           api_tokens.scope, users.id, users.username, users.role, users.is_approved, users.pin
    FROM api_tokens
    JOIN users ON api_tokens.user_id = users.id
    WHERE api_tokens.token_hash = ?
  `).get(tokenHash);
};

export const touchApiToken = (tokenId) => {
  return db.prepare('UPDATE api_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?').run(tokenId);
};

export const deleteApiToken = (id, userId) => {
  return db.prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').run(id, userId);
};

export const deleteApiTokenByHash = (tokenHash) => {
  return db.prepare('DELETE FROM api_tokens WHERE token_hash = ?').run(tokenHash);
};
