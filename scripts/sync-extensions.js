import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const SHARED = path.join(ROOT, 'extensions', 'shared');
const TARGETS = [
  path.join(ROOT, 'extensions', 'chrome'),
  path.join(ROOT, 'extensions', 'firefox')
];

const copyDir = (src, dest) => {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

for (const target of TARGETS) {
  copyDir(SHARED, target);
  console.log(`[Extensions] Synced shared files -> ${path.relative(ROOT, target)}`);
}
