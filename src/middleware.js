import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import * as db from './db.js';
import { JWT_SECRET } from './config.js';

const COOKIE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

export const hashApiToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');

export const generateApiToken = () => {
  const raw = `alb_${crypto.randomBytes(32).toString('base64url')}`;
  return {
    raw,
    prefix: `${raw.slice(0, 10)}...${raw.slice(-4)}`,
    hash: hashApiToken(raw)
  };
};

export const generateToken = (user) =>
  jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '60d' });

export const getCookieOptions = (req) => {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isHttps),
    maxAge: COOKIE_MAX_AGE_MS,
    path: '/'
  };
};

export const isExtensionOrigin = (origin) =>
  typeof origin === 'string' &&
  (origin.startsWith('chrome-extension://') ||
    origin.startsWith('moz-extension://') ||
    origin.startsWith('safari-web-extension://'));

const extractBearerToken = (req) => {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
};

const readUserFromBearer = (req) => {
  const raw = extractBearerToken(req);
  if (!raw) return { provided: false, user: null, tokenId: null, tokenHash: null };
  const tokenHash = hashApiToken(raw);
  const record = db.findApiTokenWithUser(tokenHash);
  if (!record) return { provided: true, user: null, tokenId: null, tokenHash };
  db.touchApiToken(record.token_id);
  return {
    provided: true,
    tokenId: record.token_id,
    tokenHash,
    scope: record.scope || 'bookmarks',
    user: {
      id: record.id,
      username: record.username,
      role: record.role,
      is_approved: record.is_approved,
      pin: record.pin
    }
  };
};

const isBookmarksScopeAllowedPath = (reqPath) =>
  reqPath === '/health' ||
  reqPath === '/preview-url' ||
  reqPath.startsWith('/bookmarks') ||
  reqPath.startsWith('/ext/');

const readUserFromCookie = (req) => {
  // Never accept cookies from extension origins (prevents cross-extension CSRF)
  if (isExtensionOrigin(req.headers.origin)) return null;
  const token = req.cookies?.token;
  if (!token) return null;
  const payload = jwt.verify(token, JWT_SECRET);
  return db.findUserById(payload.id) || null;
};

export const optionalAuth = (req, _res, next) => {
  try {
    const bearer = readUserFromBearer(req);
    if (bearer.provided) {
      req.user = bearer.user;
      req.authMethod = 'token';
      req.apiTokenId = bearer.tokenId;
      req.apiTokenHash = bearer.tokenHash;
      req.apiTokenScope = bearer.scope;
    } else {
      req.user = readUserFromCookie(req);
      req.authMethod = req.user ? 'cookie' : null;
    }
  } catch {
    req.user = null;
  }
  next();
};

export const requireAuthApi = (req, res, next) => {
  try {
    const bearer = readUserFromBearer(req);
    if (bearer.provided) {
      if (!bearer.user) {
        return res.status(401).json({ error: 'Invalid or revoked API token' });
      }
      // Enforce Bearer token scope strictly (prevents extension tokens from accessing apps/fiddle/admin/PIN)
      if (bearer.scope === 'bookmarks' && !isBookmarksScopeAllowedPath(req.path)) {
        console.warn(`[Security] Blocked out-of-scope token (${bearer.scope}) on ${req.path}`);
        return res.status(403).json({ error: 'API token scope does not permit access to this endpoint' });
      }
      req.user = bearer.user;
      req.authMethod = 'token';
      req.apiTokenId = bearer.tokenId;
      req.apiTokenHash = bearer.tokenHash;
      req.apiTokenScope = bearer.scope;
      return next();
    }

    const user = readUserFromCookie(req);
    if (!user) {
      if (!isExtensionOrigin(req.headers.origin)) {
        res.clearCookie('token', { path: '/' });
      }
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    req.authMethod = 'cookie';
    return next();
  } catch (err) {
    console.error('[Auth] Token verification failed:', err.message);
    if (!isExtensionOrigin(req.headers.origin)) {
      res.clearCookie('token', { path: '/' });
    }
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
};

export const requireCookieSessionApi = (req, res, next) => {
  if (isExtensionOrigin(req.headers.origin) || req.headers.authorization) {
    return res.status(403).json({ error: 'API tokens can only be managed from the web dashboard.' });
  }
  return requireAuthApi(req, res, next);
};

export const requireAdminApi = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).json({ error: 'Access denied: admins only' });
};

export const requireApprovalApi = (req, res, next) => {
  if (req.user && req.user.is_approved === 1) return next();
  return res.status(403).json({ error: 'Account pending admin approval' });
};
