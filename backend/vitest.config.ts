import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@avizaa/dpp-core': path.resolve(__dirname, '../packages/dpp-core/src/index.ts'),
    },
  },
});
