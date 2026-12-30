import path from 'path';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import bcrypt from 'bcryptjs';
import { APPS_DIR } from './config.js';

// --- Async Password & PIN Hashing (scrypt, with legacy bcrypt compatibility) ---
const SCRYPT_KEYLEN = 64;

const scryptAsync = (plain, salt, keylen) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(plain, salt, keylen, { N: 16384, r: 8, p: 1 }, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });

export const hashSecret = async (plain) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(String(plain), salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString('hex')}`;
};

export const verifySecret = async (plain, stored) => {
  if (!plain || !stored || typeof stored !== 'string') {
    return { valid: false, needsRehash: false };
  }
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hexHash] = parts;
    const expected = Buffer.from(hexHash, 'hex');
    const derived = await scryptAsync(String(plain), salt, expected.length);
    const valid = expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
    return { valid, needsRehash: false };
  }
  // Legacy bcrypt hash support (auto-upgrades to scrypt on next successful login/check)
  const valid = await bcrypt.compare(String(plain), stored);
  return { valid, needsRehash: valid };
};

// --- Netscape Bookmark HTML Import / Export Helpers ---
export const parseNetscapeBookmarksHtml = (rawHtml) => {
  const results = [];
  const text = String(rawHtml || '');
  const anchorRegex = /<a\s+([^>]*?)>([\s\S]*?)<\/a>/gi;
  const categoryStack = [];

  // Track <H3> folders and </DL> pops in document order
  const tokenRegex = /<h3[^>]*>([\s\S]*?)<\/h3>|<\/dl>|<a\s+([^>]*?)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match[1] !== undefined) {
      const folderName = match[1].replace(/<[^>]*>/g, '').trim().slice(0, 40);
      categoryStack.push(folderName);
    } else if (match[0].toLowerCase() === '</dl>') {
      if (categoryStack.length > 0) categoryStack.pop();
    } else if (match[2] !== undefined) {
      const attrs = match[2];
      const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
      const iconMatch = attrs.match(/\bicon=["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      const url = hrefMatch[1].trim();
      const title = (match[3] || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim().slice(0, 120);
      const icon = iconMatch && /^https?:\/\//i.test(iconMatch[1]) ? iconMatch[1].trim() : '';
      const category = categoryStack.length > 0 ? categoryStack[categoryStack.length - 1] : '';
      results.push({ url, title, icon, category, isPublic: false, isProtected: false });
      if (results.length >= 2000) break;
    }
  }
  void anchorRegex;
  return results;
};

export const toNetscapeBookmarksHtml = (bookmarks) => {
  const items = (bookmarks || [])
    .map((bm) => {
      const url = escapeHtml(bm.url);
      const title = escapeHtml(bm.title || bm.url);
      const iconAttr = bm.icon && /^https?:\/\//i.test(bm.icon) ? ` ICON="${escapeHtml(bm.icon)}"` : '';
      const tagsAttr = bm.category ? ` TAGS="${escapeHtml(bm.category)}"` : '';
      const addDate = bm.created_at ? Math.floor(new Date(bm.created_at).getTime() / 1000) || 0 : 0;
      return `    <DT><A HREF="${url}" ADD_DATE="${addDate}"${iconAttr}${tagsAttr}>${title}</A>`;
    })
    .join('\n');

  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- Exported by Apps Loader -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Apps Loader Bookmarks</TITLE>
<H1>Apps Loader Bookmarks</H1>
<DL><p>
${items}
</DL><p>
`;
};

// --- HTML & Slug Helpers ---
export const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const createSlug = (str) => {
  if (!str) return '';
  return str
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
};

export const resolveSafeAppDir = (slug) => {
  if (!slug || typeof slug !== 'string') return null;
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return null;
  const base = path.resolve(APPS_DIR);
  const resolved = path.resolve(base, slug);
  if (!resolved.startsWith(base + path.sep)) return null;
  return resolved;
};

export const sanitizeUser = (user) => {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    is_approved: user.is_approved,
    hasPin: Boolean(user.pin)
  };
};

// --- Rate Limiter (Functional, In-Memory) ---
export const createRateLimiter = ({ windowMs = 15 * 60 * 1000, max = 10, name = 'limiter' } = {}) => {
  const hits = new Map();

  const prune = (now) => {
    for (const [k, entry] of hits.entries()) {
      if (now >= entry.resetAt) hits.delete(k);
    }
  };

  const check = (key) => {
    const now = Date.now();
    if (hits.size > 500) prune(now);
    const entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: max - 1, retryAfterSec: 0 };
    }
    if (entry.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      console.warn(`[RateLimit:${name}] Blocked key=${key}, retryAfter=${retryAfterSec}s`);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    entry.count += 1;
    return { allowed: true, remaining: max - entry.count, retryAfterSec: 0 };
  };

  const reset = (key) => {
    hits.delete(key);
  };

  return { check, reset };
};

// --- SSRF Protection ---
const ipv4ToInt = (ip) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
};

const isPrivateIpv4 = (ip) => {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  const ranges = [
    ['0.0.0.0', '0.255.255.255'],       // "This" network
    ['10.0.0.0', '10.255.255.255'],     // Private RFC1918
    ['100.64.0.0', '100.127.255.255'],  // CGNAT
    ['127.0.0.0', '127.255.255.255'],   // Loopback
    ['169.254.0.0', '169.254.255.255'], // Link-local / Cloud metadata
    ['172.16.0.0', '172.31.255.255'],   // Private RFC1918
    ['192.0.0.0', '192.0.0.255'],       // IETF protocol
    ['192.168.0.0', '192.168.255.255'], // Private RFC1918
    ['198.18.0.0', '198.19.255.255'],   // Benchmarking
    ['224.0.0.0', '255.255.255.255']    // Multicast & reserved
  ];
  return ranges.some(([start, end]) => num >= ipv4ToInt(start) && num <= ipv4ToInt(end));
};

export const isPrivateIp = (ip) => {
  if (!ip) return true;
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    return isPrivateIpv4(lower.slice(7));
  }
  if (net.isIPv4(lower)) return isPrivateIpv4(lower);
  if (net.isIPv6(lower)) {
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb') ||
      lower.startsWith('ff')
    );
  }
  return true;
};

export const validatePublicUrl = async (rawUrl) => {
  let normalized = String(rawUrl || '').trim();
  if (!normalized) throw new Error('URL is required');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(normalized)) {
    normalized = 'https://' + normalized;
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Internal or local hosts are blocked');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP addresses are blocked');
    return parsed.href;
  }

  const addresses = await dns.lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error('Resolved host points to a private or blocked address');
  }

  return parsed.href;
};

const readBodyCapped = async (response, maxBytes = 256 * 1024) => {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - (total - value.byteLength)));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf-8');
};

export const fetchUrlMetadata = async (targetUrl) => {
  let currentUrl = await validatePublicUrl(targetUrl);
  let response = null;

  for (let hop = 0; hop < 3; hop += 1) {
    response = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AppsLoaderMetadataBot/1.0)',
        Accept: 'text/html,application/xhtml+xml'
      }
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const nextUrl = new URL(location, currentUrl).href;
      currentUrl = await validatePublicUrl(nextUrl);
      continue;
    }
    break;
  }

  if (!response) throw new Error('No response from target URL');

  const finalParsed = new URL(currentUrl);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    return {
      title: finalParsed.hostname,
      icon: `${finalParsed.origin}/favicon.ico`,
      url: currentUrl
    };
  }

  const html = await readBodyCapped(response);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120)
    : finalParsed.hostname;

  let icon = `${finalParsed.origin}/favicon.ico`;
  const iconMatch = html.match(/<link[^>]*rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/i)
    || html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*icon[^"']*["']/i);

  if (iconMatch && iconMatch[1]) {
    try {
      const candidate = new URL(iconMatch[1], finalParsed.origin);
      if (candidate.protocol === 'http:' || candidate.protocol === 'https:') {
        icon = candidate.href;
      }
    } catch {
      // Keep default favicon
    }
  }

  return { title, icon, url: currentUrl };
};

// --- Security Headers & Same-Origin Guard ---
export const setSecurityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (!req.path.startsWith('/sites')) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  }
  next();
};

export const verifySameOrigin = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // Non-browser clients / same-origin fetch without Origin
  try {
    const originHost = new URL(origin).host;
    const reqHost = req.headers['x-forwarded-host'] || req.headers.host;
    if (originHost !== reqHost) {
      console.warn(`[Security] Blocked cross-origin mutation: origin=${originHost}, host=${reqHost}`);
      return res.status(403).json({ error: 'Cross-origin request blocked' });
    }
  } catch {
    return res.status(403).json({ error: 'Invalid Origin header' });
  }
  next();
};

// --- Fiddle HTML Parsing & Building ---
export const parseFileContent = (fullContent) => {
  let css = '';
  let js = '';

  let processed = fullContent.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (match, content) => {
    css += content.trim() + '\n\n';
    return '';
  });

  processed = processed.replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (match, attributes, content) => {
    if (attributes && /\bsrc\s*=/i.test(attributes)) {
      return match;
    }
    js += content.trim() + '\n\n';
    return '';
  });

  let html = processed;
  const bodyMatch = processed.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const headMatch = processed.match(/<head[^>]*>([\s\S]*?)<\/head>/i);

  if (bodyMatch) {
    let headElements = '';
    if (headMatch) {
      const headContent = headMatch[1]
        .replace(/<meta\s+charset=[^>]*>/gi, '')
        .replace(/<meta\s+name=["']viewport["'][^>]*>/gi, '')
        .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
        .trim();
      if (headContent) headElements = headContent + '\n\n';
    }
    html = headElements + bodyMatch[1].trim();
  } else {
    html = processed
      .replace(/<!DOCTYPE html>/i, '')
      .replace(/<html[^>]*>/i, '')
      .replace(/<\/html>/i, '')
      .trim();
  }

  return {
    html: html.trim(),
    css: css.trim(),
    js: js.trim()
  };
};

export const buildStandaloneHtml = ({ title, html, css, js }) => {
  const safeTitle = escapeHtml(title || 'Untitled Fiddle');
  const htmlStr = html || '';
  const cssStr = css || '';
  const jsStr = js || '';
  const isFullDoc = /^\s*<!DOCTYPE|^\s*<html/i.test(htmlStr);

  if (isFullDoc) {
    let finalHtml = htmlStr;
    if (cssStr.trim()) {
      const styleBlock = `<style>\n${cssStr.trim()}\n</style>\n`;
      finalHtml = /<\/head>/i.test(finalHtml)
        ? finalHtml.replace(/<\/head>/i, `${styleBlock}</head>`)
        : styleBlock + finalHtml;
    }
    if (jsStr.trim()) {
      const scriptBlock = `<script>\n${jsStr.trim()}\n</script>\n`;
      finalHtml = /<\/body>/i.test(finalHtml)
        ? finalHtml.replace(/<\/body>/i, `${scriptBlock}</body>`)
        : `${finalHtml}\n${scriptBlock}`;
    }
    return finalHtml;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
${cssStr}
  </style>
</head>
<body>
${htmlStr}
  <script>
${jsStr}
  </script>
</body>
</html>`;
};
