import { defineConfig } from 'vitest/config';

/**
 * `pnpm test:relay` (RELAY step 77a, docs/runbooks/relay.md): the relay under a real `wrangler dev`
 * (apps/relay/test/global-setup.relay.ts), with WebSockets from Node. Kept out of `pnpm test`,
 * whose run of the room's logic needs no workerd. CI's `relay` job runs it.
 */
export default defineConfig({
  test: {
    include: ['apps/relay/test/**/*.relay.test.ts'],
    globalSetup: ['apps/relay/test/global-setup.relay.ts'],
    // One server, one address's rate limits: the files run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
