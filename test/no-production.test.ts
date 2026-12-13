import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineRunArgs } from '../tools/engines/src/docker';
import { NO_PRODUCTION_FLAGS, PRODUCTION_API_BASE, PRODUCTION_DOMAIN, PRODUCTION_RELAY_BASE } from '../tv-defines.config';

/**
 * No test browser reaches production (RELAY step 95h). A TV build asks `PRODUCTION_API_BASE` when a
 * test gives it no `?api=`, and each licence check there writes a production `Trial` row, so every
 * Chromium the tests start resolves lablo.net to nothing. e2e/no-production.spec.ts checks that a
 * store build's start is refused in the browser; this file checks every place a browser starts.
 */
const root = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(root, file), 'utf8');
const FLAG = NO_PRODUCTION_FLAGS[0]!;

/** The specs and helpers of every Playwright config: `pnpm e2e`'s, e2e:web's phone pages and e2e:admin's. */
const E2E_DIRS = ['e2e', 'apps/web/e2e', 'apps/admin/e2e'];
const e2eFiles = (): string[] =>
  E2E_DIRS.flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts'))
      .map((name) => `${dir}/${name.replace(/\\/g, '/')}`),
  );

describe('no test browser reaches production (RELAY step 95h)', () => {
  it('maps lablo.net and every name under it to nothing, and every production address is under it', () => {
    expect(NO_PRODUCTION_FLAGS).toEqual(['--host-resolver-rules=MAP lablo.net ~NOTFOUND, MAP *.lablo.net ~NOTFOUND']);
    for (const base of [PRODUCTION_API_BASE, PRODUCTION_RELAY_BASE]) {
      expect(base).not.toBeNull();
      const host = new URL(base!).hostname;
      expect(host === PRODUCTION_DOMAIN || host.endsWith(`.${PRODUCTION_DOMAIN}`), host).toBe(true);
    }
  });

  it("starts every browser of pnpm e2e's projects with it", async () => {
    const { default: config } = await import('../playwright.config');
    expect(config.use?.launchOptions?.args ?? []).toContain(FLAG);
    // A project's own launch options would replace the shared ones.
    for (const project of config.projects ?? []) {
      if (project.use?.launchOptions !== undefined) expect(project.use.launchOptions.args, project.name).toContain(FLAG);
    }
  });

  it("starts every browser of e2e:web's and e2e:admin's projects with it, once in the shared options", () => {
    // Read as text: importing them loads the web and admin test databases' modules.
    for (const file of ['playwright.web.config.ts', 'playwright.admin.config.ts']) {
      const text = read(file);
      expect(text.split('launchOptions'), file).toHaveLength(2);
      expect(text, file).toContain('launchOptions: { args: [...NO_PRODUCTION_FLAGS] },');
      expect(text, file).toContain("import { NO_PRODUCTION_FLAGS } from './tv-defines.config';");
    }
  });

  it('keeps it in every spec that sets launch options of its own, and no spec starts a browser by hand', () => {
    const own: string[] = [];
    for (const file of e2eFiles()) {
      const lines = read(file).split('\n');
      for (const line of lines.filter((text) => text.includes('launchOptions'))) {
        own.push(file);
        expect(line, file).toContain('args: [...NO_PRODUCTION_FLAGS');
      }
      // A browser started outside the config's fixtures would miss the shared options.
      expect(lines.filter((text) => /\.launch\(|launchPersistentContext|connectOverCDP|launchServer/.test(text)), file).toEqual([]);
    }
    // The media specs (step 15c, 18, 69e2b) take AudioVideoTracks too.
    expect(own.sort()).toEqual(['e2e/lab-media.spec.ts', 'e2e/playback-media.spec.ts', 'e2e/player-media.spec.ts', 'e2e/prayer-media.spec.ts']);
  });

  it("starts every old engine with it, before the caller's own switches", () => {
    const base = { image: 'lablo-old-engines:test', zip: 'engine.zip', appDir: 'variants', name: 'lablo-chrome68' };
    for (const chromeFlags of [undefined, [], ['--kiosk']]) {
      const args = engineRunArgs({ ...base, ...(chromeFlags === undefined ? {} : { chromeFlags }) });
      // run-chrome.sh hands Chromium every argument after the image.
      expect(args.slice(args.indexOf(base.image) + 1)).toEqual([...NO_PRODUCTION_FLAGS, ...(chromeFlags ?? [])]);
    }
  });
});
