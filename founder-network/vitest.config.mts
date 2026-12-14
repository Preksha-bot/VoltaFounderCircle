/**
 * Vitest configuration. Every test lives under `tests/`, so `src/` holds only the code that is
 * integrated: `tests/unit/` mirrors the folders of `src/` and needs no database,
 * `tests/integration/` runs against an in-memory Postgres, and `tests/dataset/` scores the made-up
 * dataset. Every test runs in Node, with the app's `@/` path alias and a
 * stand-in for the `server-only` package.
 */

import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The real package throws outside Next.js's server bundler; see the stand-in's comment.
      'server-only': fileURLToPath(new URL('./tests/support/server-only.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    // Standards, section 9: no test calls a real outside service. The app's AI seam is Claude by
    // default (C1); every test runs with the local stand-in, whatever the shell has set.
    env: { AI_SERVICE: 'standin' },
    include: ['tests/**/*.test.ts'],
    // Each database test file builds its own in-memory Postgres, which takes a second or two.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
