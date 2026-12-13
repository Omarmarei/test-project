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
  // The control room's upload (step 94g3) sends the signed file's text. A file `checkUpload` takes
  // holds a doc of at most `CONFIG_DOC_MAX_CHARS` (1 MiB of characters), and each of its characters
  // takes at most 4 bytes in the action's request (a `"`: `\"` in the file, `\\\"` once the request
  // escapes it again; a non-ASCII one 3 at most), so 5 MB holds every file it could take. Next's
  // default (1 MB) would refuse a large one before the panel could say why.
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
};

export default config;
