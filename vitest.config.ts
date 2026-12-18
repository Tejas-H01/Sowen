import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  resolve: {
    alias: {
      '@sowen/contracts': path.resolve(__dirname, 'packages/contracts/src/index.ts'),
      '@sowen/domain': path.resolve(__dirname, 'packages/domain/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/tests/**/*.test.ts', 'apps/*/tests/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
  },
});
