import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * The admin panel (RELAY step 94a1, docs/design/admin-panel.md "Architecture"). Its security
 * headers are set per request by `src/proxy.ts` (the CSP carries a fresh nonce), so nothing here
 * sets headers. `poweredByHeader` off: the panel says nothing about itself to a stranger.
 */
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The licence logic comes as TypeScript source through @lablo/web/admin.
  transpilePackages: ['@lablo/web', '@lablo/protocol', '@lablo/crypto'],
  // The pnpm workspace's root, so Next doesn't guess from the lockfiles it finds.
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
};

export default config;
