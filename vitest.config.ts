import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@playverse/shared-types': path.resolve(__dirname, 'packages/shared-types/src/index.ts'),
      '@playverse/game-protocol': path.resolve(__dirname, 'packages/game-protocol/src/index.ts'),
      '@playverse/game-registry': path.resolve(__dirname, 'packages/game-registry/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts', 'tests/load/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 20000,
  },
});
