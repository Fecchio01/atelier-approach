import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.dirname(fileURLToPath(import.meta.url)) } },
  test: {
    setupFiles: ['./tests/setup-tenant.ts'],
    exclude: ['tests/e2e/**', '**/*.integration.test.ts', 'node_modules/**', '.next/**', '**/.next*/**', '**/.worktrees/**', '.superpowers/**'],
    fileParallelism: false
  }
});
