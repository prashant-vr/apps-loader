import jwt from 'jsonwebtoken';
import * as db from './db.js';
import { JWT_SECRET } from './config.js';

const COOKIE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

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

const readUserFromCookie = (req) => {
  const token = req.cookies?.token;
  if (!token) return null;
  const payload = jwt.verify(token, JWT_SECRET);
  return db.findUserById(payload.id) || null;
};

export const optionalAuth = (req, _res, next) => {
  try {
    req.user = readUserFromCookie(req);
  } catch {
    req.user = null;
  }
  next();
};

export const requireAuthApi = (req, res, next) => {
  try {
    const user = readUserFromCookie(req);
    if (!user) {
      res.clearCookie('token', { path: '/' });
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    next();
  } catch (err) {
    console.error('[Auth] Token verification failed:', err.message);
    res.clearCookie('token', { path: '/' });
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
};

export const requireAdminApi = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).json({ error: 'Access denied: admins only' });
};

export const requireApprovalApi = (req, res, next) => {
  if (req.user && req.user.is_approved === 1) return next();
  return res.status(403).json({ error: 'Account pending admin approval' });
};
