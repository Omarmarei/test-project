import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/{src,test}/**/*.test.ts',
      'apps/*/{src,test}/**/*.test.ts',
      'tools/*/{src,test}/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    // ffmpeg-backed tests run with `pnpm test:media` (vitest.media.config.ts), the backend's
    // database tests with `pnpm test:web` (vitest.web.config.ts), the relay under wrangler dev
    // with `pnpm test:relay` (vitest.relay.config.ts), the relay's load run with `pnpm load:relay`
    // (vitest.relay-load.config.ts), the admin panel's database tests with `pnpm test:admin`
    // (vitest.admin.config.ts).
    exclude: [...configDefaults.exclude, '**/*.media.test.ts', '**/*.web.test.ts', '**/*.relay.test.ts', '**/*.load.test.ts', '**/*.admin.test.ts'],
    // The ESLint API tests load the TypeScript resolver on first use.
    testTimeout: 30_000,
    // The TV app's Arabic catalog is in, as on a TV once ar.js has loaded (RELAY step 61d).
    setupFiles: ['test/vitest-setup.ts'],
  },
});
