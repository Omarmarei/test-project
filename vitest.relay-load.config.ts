import { defineConfig } from 'vitest/config';

/**
 * `pnpm load:relay` (RELAY step 77e, docs/runbooks/relay.md "Abuse and load"): many rooms, flooders
 * and the per-address limits against the relay under a `wrangler dev` of its own
 * (apps/relay/test/global-setup.load.ts). Each household and abuser is an address of its own, given
 * in `cf-connecting-ip` (local workerd keys the rate limits on the header; Cloudflare sets it), so
 * the run never touches `pnpm test:relay`'s. CI's `relay` job runs it after `pnpm test:relay`.
 */
export default defineConfig({
  test: {
    include: ['apps/relay/test/**/*.load.test.ts'],
    globalSetup: ['apps/relay/test/global-setup.load.ts'],
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
