import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The website's build makes its own Prisma client (RELAY step 34, leg 426). The client is generated
 * into `src/generated/prisma` (gitignored), and the install's `postinstall` alone isn't enough:
 * Vercel restores `node_modules` from the last deploy's cache, pnpm then has nothing to install
 * and runs no `postinstall`, and the build fails on `../generated/prisma/client` (the production
 * deploy of d775123, 2026-12-09).
 */
describe("apps/web's build", () => {
  const pkg = JSON.parse(readFileSync(path.join(import.meta.dirname, '../package.json'), 'utf8')) as { scripts: Record<string, string> };

  it('generates the Prisma client before next build', () => {
    expect(pkg.scripts.build).toBe('prisma generate && next build');
  });

  it('still generates it on install, for tests and the dev server', () => {
    expect(pkg.scripts.postinstall).toBe('prisma generate');
  });
});
