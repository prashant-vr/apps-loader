import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.join(__dirname, '..');
export const APPS_DIR = path.join(PROJECT_ROOT, 'apps');
export const UPLOADS_DIR = path.join(PROJECT_ROOT, 'uploads');
export const CLIENT_DIST = path.join(PROJECT_ROOT, 'client', 'dist');
export const PORT_FILE = path.join(PROJECT_ROOT, 'port.txt');
export const ENV_FILE = path.join(PROJECT_ROOT, '.env');

// Minimal zero-dependency .env loader (does not overwrite existing process.env values)
const loadEnvFile = () => {
  if (!fs.existsSync(ENV_FILE)) return;
  try {
    const raw = fs.readFileSync(ENV_FILE, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.error('[Config] Failed to read .env file:', err.message);
  }
};

loadEnvFile();

export const isProd = process.env.NODE_ENV === 'production';

const resolveJwtSecret = () => {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv && fromEnv !== 'super-secret-key-change-this-in-prod') {
    return fromEnv;
  }
  if (isProd) {
    console.error('[Config] FATAL: JWT_SECRET must be set to a strong secret in production.');
    process.exit(1);
  }
  console.warn('[Config] WARNING: JWT_SECRET missing or default; generating ephemeral dev secret.');
  return crypto.randomBytes(32).toString('hex');
};

export const JWT_SECRET = resolveJwtSecret();
