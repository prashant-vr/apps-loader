import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PORT_FILE = path.join(PROJECT_ROOT, 'port.txt');

const getBackendPort = () => {
  try {
    if (fs.existsSync(PORT_FILE)) {
      const val = parseInt(fs.readFileSync(PORT_FILE, 'utf-8').trim(), 10);
      if (!Number.isNaN(val) && val > 0) return val;
    }
  } catch {
    // Fallback below
  }
  return 3000;
};

const backendTarget = `http://localhost:${getBackendPort()}`;

export default defineConfig({
  root: __dirname,
  publicDir: path.join(__dirname, 'public'),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: path.join(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query'],
          codemirror: [
            '@uiw/react-codemirror',
            '@codemirror/lang-html',
            '@codemirror/lang-css',
            '@codemirror/lang-javascript',
            '@codemirror/theme-one-dark'
          ],
          icons: ['lucide-react']
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: backendTarget, changeOrigin: true },
      '/sites': { target: backendTarget, changeOrigin: true }
    }
  }
});
