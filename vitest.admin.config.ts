import { defineConfig } from 'vitest/config';

/**
 * `pnpm test:admin` (RELAY step 94a2, docs/design/admin-panel.md): the admin panel's tests against
 * a real Postgres (`pnpm web:db` locally; CI's `admin` job from step 94a5). The global setup
 * migrates a fresh `lablo_admin_test` database first. Kept out of `pnpm test`, which needs no
 * database.
 */
export default defineConfig({
  test: {
    include: ['apps/admin/test/**/*.admin.test.ts'],
    globalSetup: ['apps/admin/test/global-setup.admin.ts'],
    // One database: the files run one after another.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
