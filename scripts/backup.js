import fs from 'fs';
import path from 'path';
import { PROJECT_ROOT } from '../src/config.js';
import { backupDatabase } from '../src/db.js';

const BACKUP_DIR = path.join(PROJECT_ROOT, 'backups');
const MAX_KEEP = 14;

const runBackup = async () => {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(BACKUP_DIR, `database-${stamp}.sqlite`);

  console.log(`[Backup] Starting online WAL-safe SQLite backup -> ${dest}`);
  await backupDatabase(dest);
  const sizeKb = (fs.statSync(dest).size / 1024).toFixed(1);
  console.log(`[Backup] Completed successfully (${sizeKb} KB)`);

  // Prune older backups, keeping newest MAX_KEEP
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('database-') && f.endsWith('.sqlite'))
    .sort()
    .reverse();

  for (const oldFile of files.slice(MAX_KEEP)) {
    fs.unlinkSync(path.join(BACKUP_DIR, oldFile));
    console.log(`[Backup] Pruned old backup: ${oldFile}`);
  }
};

runBackup().catch((err) => {
  console.error('[Backup] Failed:', err);
  process.exit(1);
});
