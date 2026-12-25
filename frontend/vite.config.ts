import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@avizaa/dpp-core': path.resolve(__dirname, '../packages/dpp-core/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
    proxy: {
      '/api': 'http://localhost:3000',
      '/01': {
        target: 'http://localhost:3000',
        bypass(req) {
          // Let Vite serve the SPA on browser navigation unless explicitly requesting JSON or QR
          if (req.url?.includes('/qr') || req.url?.includes('format=json')) {
            return undefined;
          }
          if (req.headers.accept?.includes('text/html')) {
            return '/index.html';
          }
          return undefined;
        },
      },
    },
  },
});
