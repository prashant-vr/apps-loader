import express from 'express';
import path from 'path';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import apiRouter from './routes/api.js';
import { APPS_DIR, CLIENT_DIST, PORT_FILE } from './config.js';
import { setSecurityHeaders } from './security.js';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(setSecurityHeaders);
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// --- JSON API ---
app.use('/api', apiRouter);

// --- Hosted Static Sites (/sites/<slug>/) ---
if (!fs.existsSync(APPS_DIR)) fs.mkdirSync(APPS_DIR, { recursive: true });
app.use('/sites/:slug', (req, res, next) => {
  if (!req.originalUrl.split('?')[0].endsWith('/')) {
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(301, `${req.baseUrl}/${query}`);
  }
  next();
});
app.use('/sites', express.static(APPS_DIR, { fallthrough: true }));

// --- Built React PWA Static Assets ---
if (fs.existsSync(CLIENT_DIST)) {
  app.use(
    '/assets',
    express.static(path.join(CLIENT_DIST, 'assets'), {
      maxAge: '1y',
      immutable: true
    })
  );

  // Instant-update policy: never let browser or proxy cache SW, manifest, or index.html
  app.get(['/sw.js', '/manifest.webmanifest'], (req, res, next) => {
    const filePath = path.join(CLIENT_DIST, req.path.slice(1));
    if (!fs.existsSync(filePath)) return next();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (req.path === '/manifest.webmanifest') {
      res.type('application/manifest+json');
    }
    return res.sendFile(filePath);
  });

  app.use(
    express.static(CLIENT_DIST, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        } else if (filePath.includes(`${path.sep}icons${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        }
      }
    })
  );

  // Express 5 SPA fallback (/{*splat})
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API route not found' });
    }
    if (req.path.startsWith('/sites/')) {
      return res.status(404).send('Hosted app not found');
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else {
  app.get('/{*splat}', (_req, res) => {
    res.status(503).send('React client not built yet. Run "npm run build" first.');
  });
}

// --- Global Error Handler ---
app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// --- START SERVER (Guideline 6: use port.txt, else find/save available port) ---
const startServer = (preferredPort) => {
  const server = app.listen(preferredPort, function () {
    const address = this.address();
    if (!address) return;
    const actualPort = address.port;
    console.log(`[Server] Apps Loader running at http://localhost:${actualPort}`);
    try {
      fs.writeFileSync(PORT_FILE, actualPort.toString(), 'utf-8');
      console.log(`[Server] Saved active port ${actualPort} to ${PORT_FILE}`);
    } catch (err) {
      console.error('[Server] Could not write to port file:', err.message);
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Server] Port ${preferredPort} in use, finding available dynamic port...`);
      startServer(0);
    } else {
      console.error('[Server] Unexpected server error:', err);
    }
  });
};

let portToUse = 3000;
if (fs.existsSync(PORT_FILE)) {
  try {
    const saved = parseInt(fs.readFileSync(PORT_FILE, 'utf-8').trim(), 10);
    if (!Number.isNaN(saved) && saved > 0) portToUse = saved;
  } catch {
    console.error('[Server] Failed to read port.txt, falling back to 3000');
  }
}
startServer(portToUse);
