// RELAY step 54: CI's `changes` job (.github/scripts/changes.mjs) on recorded pull requests' files,
// and on one path per package, so a new package (or a moved media test) needs a decision here.
// Step 78ci: its `tv` output, checked against what the TV e2e actually imports, and the workflow's use of it.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
// A plain ES module for the CI runner; its JSDoc gives the types (the root tsconfig checks JS).
import { jobsFor as jobs } from '../.github/scripts/changes.mjs';

const root = join(import.meta.dirname, '..');

/** The packages whose source the media job's tests exercise, and those left to the nightly run. */
const MEDIA_PACKAGES = ['core', 'crypto', 'data', 'player', 'platform-api', 'platform-browser', 'protocol'];
const NIGHTLY_PACKAGES = ['platform-android', 'platform-tizen', 'platform-webos', 'ui'];

/** A relative import or re-export, `import()` or side-effect import; a query (`?raw`, `?worker`) dropped. */
const RELATIVE_IMPORT = /(?:^(?:import|export)\b[^;]*?\bfrom\s*|^import\s*|\bimport\(\s*)['"](\.{1,2}\/[^'"?]+)(?:\?[^'"]*)?['"]/gm;

/** The repository file an import names, as TypeScript and Vite find it. */
function resolveImport(from: string, specifier: string): string | undefined {
  const base = posix.join(posix.dirname(from), specifier);
  return [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, base.replace(/\.js$/, '.ts'), `${base}/index.ts`].find((candidate) => {
    const path = join(root, candidate);
    return existsSync(path) && statSync(path).isFile();
  });
}

/**
 * The files `entries` load through relative imports, type imports included, to the end: the
 * packages' own imports (`@lablo/…`) are all the TV side's anyway, apart from the two apps, which
 * none may import (`tvSide`). A file `descend` refuses is kept but not read.
 */
function importClosure(entries: readonly string[], descend: (file: string) => boolean = () => true, tvSide = true): Set<string> {
  const seen = new Set<string>();
  const pending = [...entries];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(tsx?|mjs)$/.test(file) || !descend(file)) continue;
    // Comment lines dropped: JSDoc quotes imports as examples.
    const code = readFileSync(join(root, file), 'utf8')
      .split('\n')
      .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
      .join('\n');
    if (tvSide) expect(code, file).not.toMatch(/['"]@lablo\/(web|relay)['"/]/);
    for (const m of code.matchAll(RELATIVE_IMPORT)) {
      const found = resolveImport(file, m[1] ?? '');
      if (found === undefined) throw new Error(`${file}: can't find ${m[1]}`);
      pending.push(found);
    }
  }
  return seen;
}

describe('the changes job', () => {
  it('runs nothing but docs for docs (PR #197)', () => {
    expect(jobs(['RELAY.md', 'docs/store/README.md', 'docs/store/beta.md'])).toEqual({ code: false, engines: false, media: false, web: false, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
  });

  it('leaves media out of a change to the screens (PR #195, the keyboard)', () => {
    const pr195 = [
      'HANDOVER.md',
      'RELAY.md',
      'docs/architecture.md',
      'e2e/keyboard.spec.ts',
      'packages/ui/src/components/ScreenKeyboard.css',
      'packages/ui/src/components/TextField.css',
      'packages/ui/src/components/TextField.tsx',
      'packages/ui/src/components/components.test.ts',
      'packages/ui/src/focus/binding.ts',
      'packages/ui/src/focus/screen-keyboard.test.ts',
      'packages/ui/src/focus/screen-keyboard.ts',
      'packages/ui/src/focus/text-editor-own.test.ts',
      'packages/ui/src/focus/text-editor.ts',
    ];
    expect(jobs(pr195)).toEqual({ code: true, engines: true, media: false, web: true, relay: false, admin: false, tv: true, android: true, ffmpeg: false });
    expect(jobs(['apps/tv/src/main.tsx', 'docs/architecture.md'])).toEqual({ code: true, engines: true, media: false, web: true, relay: false, admin: false, tv: true, android: true, ffmpeg: false }); // PR #198
  });

  it('runs media for the player (PR #196) and for the lab and the mock (PR #194)', () => {
    expect(jobs(['packages/player/src/ladder.ts', 'packages/platform-tizen/src/avplay-engine.ts', 'tools/tv/src/soak.ts']).media).toBe(true);
    expect(jobs(['apps/mock-provider/src/lab-media.ts', 'apps/tv/src/lab/held-socket.ts', 'packages/platform-tizen/src/avplay.ts']).media).toBe(true);
    expect(jobs(['apps/tv/src/data/refresh-hold.ts']).media).toBe(true);
    // A prayer alert pauses and mutes the player (step 69e2b, prayer-media.spec.ts).
    expect(jobs(['apps/tv/src/prayer/prayer-clock.ts']).media).toBe(true);
    expect(jobs(['apps/tv/src/settings/connection-check.ts']).media).toBe(false);
  });

  it('runs media for each package its tests exercise, and not for the others', () => {
    const packages = readdirSync(join(root, 'packages'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    // A new package must be put in one list or the other.
    expect(packages).toEqual([...MEDIA_PACKAGES, ...NIGHTLY_PACKAGES].sort());
    for (const p of MEDIA_PACKAGES) expect(jobs([`packages/${p}/src/x.ts`]), p).toMatchObject({ media: true, engines: true, web: true, tv: true, android: true, ffmpeg: false });
    for (const p of NIGHTLY_PACKAGES) expect(jobs([`packages/${p}/src/x.ts`]), p).toMatchObject({ media: false, engines: true, web: true, tv: true, android: true, ffmpeg: false });
    // A package's own unit tests run in verify; web runs for them too (its filter takes tests), the TV e2e not (step 78ci).
    expect(jobs(['packages/data/src/epg-store.test.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
  });

  it('runs media for a media test or spec alone, and nothing else', () => {
    expect(jobs(['test/epg-declared-300mb.media.test.ts'])).toEqual({ code: true, engines: false, media: true, web: false, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['e2e/player-media.spec.ts'])).toEqual({ code: true, engines: false, media: true, web: false, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['vitest.media.config.ts']).media).toBe(true);
  });

  it('runs everything for the workspace, the lockfile and the workflow with its script', () => {
    for (const f of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.github/workflows/ci.yml', '.github/scripts/changes.mjs']) {
      expect(jobs([f]), f).toEqual({ code: true, engines: true, media: true, web: true, relay: true, admin: true, tv: true, android: true, ffmpeg: true });
    }
  });

  it('runs the relay (and verify) for the relay, the relay for the packages it imports (step 77a), and the engines for its app', () => {
    // The vectors page's relay run (step 77c2b) runs the relay's app under wrangler dev in the engines job, and
    // e2e:web's remote page (step 77d2) in the web job.
    expect(jobs(['apps/relay/src/room.ts'])).toEqual({ code: true, engines: true, media: false, web: true, relay: true, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['apps/relay/wrangler.json', 'apps/relay/package.json'])).toEqual({ code: true, engines: true, media: false, web: true, relay: true, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['apps/relay/test/relay.relay.test.ts'])).toMatchObject({ engines: false, relay: true });
    expect(jobs(['vitest.relay.config.ts'])).toEqual({ code: true, engines: false, media: false, web: false, relay: true, admin: false, tv: false, android: false, ffmpeg: false });
    // The load run (step 77e): its config, and its test file in the relay's app.
    expect(jobs(['vitest.relay-load.config.ts'])).toEqual({ code: true, engines: false, media: false, web: false, relay: true, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['apps/relay/test/relay.load.test.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['vitest.relay-loads.config.ts']).relay).toBe(false);
    expect(jobs(['packages/protocol/src/relay.ts'])).toMatchObject({ relay: true, web: true });
    expect(jobs(['packages/crypto/src/hash.ts']).relay).toBe(true);
    for (const p of ['core', 'data', 'ui', 'player']) expect(jobs([`packages/${p}/src/x.ts`]).relay, p).toBe(false);
    // The TV's client (step 77c1) and its test against the relay.
    expect(jobs(['packages/data/src/relay-service.ts']).relay).toBe(true);
    expect(jobs(['packages/data/src/relay-service.test.ts']).relay).toBe(true);
    expect(jobs(['test/relay-client.relay.test.ts'])).toMatchObject({ code: true, relay: true });
    // Its worker (step 77c2a) and the bundled worker's test against the relay.
    expect(jobs(['packages/data/src/relay.worker.ts']).relay).toBe(true);
    expect(jobs(['test/relay-worker.relay.test.ts']).relay).toBe(true);
    // The phone's client (step 77d1) and its test against the relay.
    expect(jobs(['apps/web/src/remote/phone-relay.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true, admin: true, tv: false, android: false, ffmpeg: false });
    expect(jobs(['test/phone-relay.relay.test.ts']).relay).toBe(true);
    // The remote page (step 77d2): its files are the phone's client's folder; its e2e runs in the web job.
    expect(jobs(['apps/web/src/remote/RemotePage.tsx'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true, admin: true, tv: false, android: false, ffmpeg: false });
    expect(jobs(['e2e/remote-page-api.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['e2e/remote-relay.ts']).web).toBe(true);
    expect(jobs(['e2e/remote-page.spec.ts', 'e2e/remote-page-api.spec.ts.snap']).web).toBe(false);
    // The TV's phone remote (step 78a1): its spec runs in the web job.
    expect(jobs(['e2e/phone-remote-api.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    expect(jobs(['e2e/phone-remote.spec.ts']).web).toBe(false);
    // Sync's routes over HTTP (step 80b2): the web job alone.
    expect(jobs(['e2e/sync-api.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    // Its "no plaintext" run (step 78i), the shared search and the rows' reader: the web job (step 31e's spec too).
    expect(jobs(['e2e/relay-no-plaintext.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    // The helper's "no plaintext" run (step 79e2) and the wire's recorder both runs share: the web job alone.
    for (const file of ['e2e/helper-no-plaintext.spec.ts', 'e2e/relay-wire.ts']) expect(jobs([file]), file).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: false, tv: false, android: false, ffmpeg: false });
    for (const file of ['e2e/no-plaintext.ts', 'e2e/no-plaintext.spec.ts', 'e2e/web-rows.ts']) expect(jobs([file]).web, file).toBe(true);
    expect(jobs(['e2e/relay-no-plaintext.ts', 'e2e/web-rows.spec.ts']).web).toBe(false);
    expect(jobs(['apps/web/src/phone/api.ts', 'apps/web/src/remoteness.ts', 'apps/web/test/phone-relay.test.ts']).relay).toBe(false);
    expect(jobs(['packages/data/src/relayed.ts', 'packages/data/src/relays/x.ts']).relay).toBe(false);
    expect(jobs(['packages/data/src/pair-service.ts', 'test/relay-bodies.test.ts']).relay).toBe(false);
    expect(jobs(['apps/web/src/app/page.tsx', 'apps/tv/src/main.tsx']).relay).toBe(false);
    expect(jobs(['docs/runbooks/relay.md']).relay).toBe(false);
  });

  it('runs only web for the backend', () => {
    expect(jobs(['apps/web/src/app/page.tsx'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: true, tv: false, android: false, ffmpeg: false });
  });

  it('runs the TV e2e only for a change it can load (step 78ci)', () => {
    // Web-only pull requests: the backend with its tests and phone specs, e2e:web's specs and config.
    const pr306 = [
      'HANDOVER.md',
      'RELAY.md',
      'apps/web/e2e/buy.spec.ts',
      'apps/web/src/buy/BuyPage.tsx',
      'apps/web/src/buy/buy.css',
      'apps/web/src/buy/flow.ts',
      'apps/web/src/buy/format.ts',
      'apps/web/src/buy/keep.ts',
      'apps/web/src/phone/catalog.ts',
      'apps/web/src/server/sale.ts',
      'apps/web/test/buy.test.ts',
      'docs/adr/ADR-016-licence-trial-token-household.md',
      'docs/architecture.md',
      'docs/runbooks/web.md',
    ];
    expect(jobs(pr306)).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: true, tv: false, android: false, ffmpeg: false });
    const pr304 = [
      'apps/web/.env.example',
      'apps/web/admin/licence-cli.ts',
      'apps/web/prisma/migrations/20261203120000_web_orders/migration.sql',
      'apps/web/prisma/schema.prisma',
      'apps/web/src/app/v1/licence/order/[id]/route.ts',
      'apps/web/test/sale.web.test.ts',
      'apps/web/test/web-db.ts',
      'playwright.web.config.ts',
    ];
    expect(jobs(pr304)).toEqual({ code: true, engines: false, media: false, web: true, relay: false, admin: true, tv: false, android: false, ffmpeg: false });
    const pr302 = [
      'apps/web/e2e/support.ts',
      'apps/web/src/remote/RemotePage.tsx',
      'apps/web/src/remote/pad.ts',
      'apps/web/test/remote-pad.test.ts',
      'e2e/phone-remote-api.spec.ts',
      'e2e/remote-page-api.spec.ts',
    ];
    expect(jobs(pr302)).toEqual({ code: true, engines: false, media: false, web: true, relay: true, admin: true, tv: false, android: false, ffmpeg: false });
    // One file the TV app builds from among them runs it (PR #301: the phone's line-up, and the frames both sides share).
    expect(jobs([...pr302, 'apps/tv/src/remote/phone-lineup.ts']).tv).toBe(true);
    expect(jobs([...pr302, 'packages/protocol/src/relay-frames.ts', 'test/relay-bodies.test.ts']).tv).toBe(true);
    // e2e:web's specs and the helpers only they import; the TV's specs and the helpers both share.
    for (const file of [
      'e2e/pairing-api.spec.ts',
      'e2e/licence-buy-api.spec.ts',
      'e2e/no-plaintext.spec.ts',
      'e2e/relay-no-plaintext.spec.ts',
      'e2e/helper-no-plaintext.spec.ts',
      'e2e/relay-wire.ts',
      'e2e/backup-logins.spec.ts',
      'e2e/api-front.ts',
      'e2e/remote-relay.ts',
      'e2e/web-rows.ts',
    ]) {
      expect(jobs([file]).tv, file).toBe(false);
    }
    for (const file of [
      'e2e/keyboard.spec.ts',
      'e2e/live-throttled.spec.ts',
      'e2e/backup-logins-xa.spec.ts',
      'e2e/licence-buy.spec.ts',
      'e2e/api.spec.ts',
      'e2e/no-plaintext.ts',
      'e2e/onboard.ts',
      'e2e/lablo-test.d.ts',
    ]) {
      expect(jobs([file]).tv, file).toBe(true);
    }
    // The media specs (`pnpm verify:media`) and unit tests anywhere; the files beside them that the TV e2e opens.
    for (const file of ['e2e/lab-media.spec.ts', 'apps/tv/src/guide/guide-grid.test.tsx', 'test/tv-bundle.test.ts', 'test/realm-support.ts']) {
      expect(jobs([file]).tv, file).toBe(false);
    }
    for (const file of ['apps/mock-provider/test/helpers.ts', 'packages/crypto/test/vectors.json', 'apps/mock-provider/src/server.ts', 'tools/build/src/bundle.ts', 'tools/engines/src/config.ts']) {
      expect(jobs([file]).tv, file).toBe(true);
    }
    // The other runs' configs; the TV's own, the shared files, and anything new.
    for (const file of ['vitest.config.ts', 'vitest.web.config.ts', 'vitest.media.config.ts', 'vitest.relay-load.config.ts', 'playwright.web.config.ts']) {
      expect(jobs([file]).tv, file).toBe(false);
    }
    // The retry report (step 95b): the three Playwright configs load it by path, not by an import the walks below see.
    expect(jobs(['e2e/retry-summary-reporter.ts'])).toMatchObject({ web: true, admin: true, tv: true, android: false, ffmpeg: false });
    // The admin panel (step 94a): its own job (94a5), never the TV e2e or web.
    for (const file of ['apps/admin/src/server/totp.ts', 'apps/admin/prisma/schema.prisma', 'apps/admin/e2e/walk.spec.ts', 'vitest.admin.config.ts', 'playwright.admin.config.ts']) {
      expect(jobs([file]), file).toEqual({ code: true, engines: false, media: false, web: false, relay: false, admin: true, tv: false, android: false, ffmpeg: false });
    }
    for (const file of [
      'playwright.config.ts',
      'tv-defines.config.ts',
      'tv-css.config.ts',
      'tsconfig.base.json',
      'config/config.signed.json',
      'platforms/tizen/config.xml',
      'pnpm-lock.yaml',
      '.github/workflows/ci.yml',
      'new-folder/x.ts',
    ]) {
      expect(jobs([file]).tv, file).toBe(true);
    }
  });

  it('counts as the TV side every file the TV e2e and its build load (step 78ci)', async () => {
    // The specs `pnpm e2e` runs in CI: the chromium project's, then the throttled ones.
    const { default: config } = await import('../playwright.config');
    const project = (name: string) => {
      const found = config.projects?.find((p) => p.name === name);
      if (found === undefined) throw new Error(`no ${name} project`);
      return found;
    };
    const ignored = project('chromium').testIgnore;
    const throttled = project('throttled').testMatch;
    if (!(ignored instanceof RegExp) || !(throttled instanceof RegExp)) throw new Error('expected one pattern each');
    const specs = readdirSync(join(root, 'e2e'))
      .filter((name) => name.endsWith('.spec.ts'))
      .map((name) => `e2e/${name}`)
      .filter((file) => !ignored.test(file) || throttled.test(file));
    expect(specs.length).toBeGreaterThan(100);
    expect(specs).toContain('e2e/live-throttled.spec.ts');
    expect(specs).not.toContain('e2e/pairing-api.spec.ts');
    const loaded = importClosure([...specs, 'playwright.config.ts', 'tools/build/build-tv.ts']);
    // The walk leaves e2e/ (the mock, the TV's catalogs, the harness's config, the build's modules).
    for (const file of ['apps/mock-provider/test/helpers.ts', 'apps/tv/src/i18n/ar.ts', 'tools/engines/src/config.ts', 'tools/build/src/bundle.ts']) {
      expect(loaded, file).toContain(file);
    }
    expect([...loaded].filter((file) => !jobs([file]).tv)).toEqual([]);
  });

  it('runs web for every file the specs `pnpm e2e:web` runs from e2e/ load (step 80h3)', () => {
    // (Before step 80h3, WEB named six of e2e:web's `-api` specs: a change to another alone ran it nowhere in CI.)
    // The config's projects' patterns, read from its text: importing it asks for a database (the unit job has none).
    const text = readFileSync(join(root, 'playwright.web.config.ts'), 'utf8');
    const matches = [...text.matchAll(/testMatch: \/((?:\\.|[^/\n])+)\/([a-z]*)/g)].map((m) => new RegExp(m[1] ?? '', m[2]));
    expect(matches.length).toBeGreaterThanOrEqual(3);
    const specs = readdirSync(join(root, 'e2e'))
      .filter((name) => name.endsWith('.spec.ts'))
      .map((name) => `e2e/${name}`)
      .filter((file) => matches.some((m) => m.test(file)));
    for (const spec of ['e2e/sync-tvs-api.spec.ts', 'e2e/licence-two-tvs-api.spec.ts', 'e2e/remote-page-api.spec.ts', 'e2e/no-plaintext.spec.ts']) expect(specs).toContain(spec);
    expect(specs).not.toContain('e2e/licence-two-tvs.spec.ts');
    // The apps' and the packages' folders count whole (WEB names them): the walk stops at them.
    const loaded = importClosure([...specs, 'playwright.web.config.ts'], (file) => !/^(apps|packages)\//.test(file), false);
    expect(loaded).toContain('e2e/two-tvs.ts');
    expect([...loaded].filter((file) => !jobs([file]).web)).toEqual([]);
  });

  it('runs the admin job for the panel and what it imports from apps/web, and not for the rest of apps/web (step 94a5)', () => {
    // `@lablo/web/admin` and the files it reaches in apps/web/src, the main database's migrations (the panel's role), the packages apps/web imports.
    for (const file of ['apps/web/admin/index.ts', 'apps/web/src/server/reissue.ts', 'apps/web/prisma/migrations/20261211130000_lablo_admin_role/migration.sql', 'apps/web/package.json', 'packages/protocol/src/licence.ts', 'packages/crypto/src/household.ts', 'config/config.signed.json']) {
      expect(jobs([file]).admin, file).toBe(true);
    }
    // apps/web's own tests and specs, the other packages, the TV and the relay.
    for (const file of ['apps/web/test/sale.web.test.ts', 'apps/web/e2e/phone.spec.ts', 'packages/data/src/epg-store.ts', 'packages/core/src/m3u.ts', 'apps/tv/src/main.tsx', 'apps/relay/src/room.ts', 'e2e/sync-api.spec.ts', 'docs/runbooks/admin.md']) {
      expect(jobs([file]).admin, file).toBe(false);
    }
    // Every file the walk and its config load outside apps/admin counts (the walk stops at the apps' and packages' folders).
    const loaded = importClosure(['playwright.admin.config.ts', 'apps/admin/e2e/walk.spec.ts', 'apps/admin/e2e/global-setup.ts', 'apps/admin/e2e/access-stand-in.ts'], (file) => !/^(apps|packages)\//.test(file) || file.startsWith('apps/admin/'), false);
    expect(loaded).toContain('apps/admin/test/access-token.ts');
    expect([...loaded].filter((file) => !jobs([file]).admin)).toEqual([]);
  });

  it('runs the Android jobs for the shell, the web app inside it, its build, the walk and the mock (step 101b)', () => {
    for (const file of [
      'platforms/android/app/src/main/kotlin/net/lablo/player/MainActivity.kt',
      'platforms/android/app/src/test/kotlin/net/lablo/player/NetRulesTest.kt',
      'platforms/android/app/build.gradle.kts',
      'platforms/android/app/src/main/res/drawable-xhdpi/banner.png',
      'apps/tv/src/main.tsx',
      'packages/ui/src/focus/binding.ts',
      'tools/build/src/android-package.ts',
      'tools/engines/src/android-walk.ts',
      'tools/engines/android-dns.ts',
      'tools/fonts/src/subset.ts',
      'apps/mock-provider/src/lab-source.ts',
      'tv-defines.config.ts',
      'tv-css.config.ts',
    ]) {
      expect(jobs([file]).android, file).toBe(true);
    }
    // The backend, the relay, the panel, the other TVs' own folders, tests, specs and docs: neither job.
    for (const file of [
      'apps/web/src/app/page.tsx',
      'apps/relay/src/room.ts',
      'apps/admin/src/server/totp.ts',
      'platforms/tizen/config.xml',
      'tools/engines/src/android-walk.test.ts',
      'test/ci-changes.test.ts',
      'e2e/onboarding.spec.ts',
      'docs/runbooks/android-build.md',
      'platforms/android/README.md',
    ]) {
      expect(jobs([file]).android, file).toBe(false);
    }
  });

  it('runs the ffmpeg job for the Docker build, the committed libraries, their hashes and the check (step 101g)', () => {
    for (const file of [
      'platforms/android/ffmpeg/native/Dockerfile',
      'platforms/android/ffmpeg/native/build.sh',
      'platforms/android/ffmpeg/native/ffmpeg_jni.cc',
      'platforms/android/ffmpeg/libs.sha256',
      'platforms/android/ffmpeg/src/main/jniLibs/arm64-v8a/libavcodec.so',
      'tools/build/android-ffmpeg.ts',
      'tools/build/src/android-ffmpeg.ts',
      'package.json',
    ]) {
      expect(jobs([file]).ffmpeg, file).toBe(true);
    }
    // The module's Java classes and Gradle file go into the app (the android job), the check's tests into the unit tests.
    for (const file of [
      'platforms/android/ffmpeg/src/main/java/androidx/media3/decoder/ffmpeg/FfmpegLibrary.java',
      'platforms/android/ffmpeg/build.gradle.kts',
      'platforms/android/app/src/main/kotlin/net/lablo/player/ShellPlayer.kt',
      'tools/build/src/android-ffmpeg.test.ts',
      'tools/build/src/android-package.ts',
      'docs/runbooks/android-build.md',
    ]) {
      expect(jobs([file]).ffmpeg, file).toBe(false);
    }
    expect(jobs(['platforms/android/ffmpeg/src/main/java/androidx/media3/decoder/ffmpeg/FfmpegLibrary.java']).android).toBe(true);
  });

  it("gate, the one check main's ruleset requires, waits for every other job and fails on any failure or cancel", () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const ids = [...(workflow.split(/^jobs:\n/m)[1] ?? '').matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]);
    expect(ids).toContain('gate');
    const gate = /\n {2}gate:\n([\s\S]*?)(?=\n {2}[\w-]+:\n|$)/.exec(workflow)?.[1] ?? '';
    const needs = /^ {4}needs: \[(.*)\]$/m.exec(gate)?.[1]?.split(', ') ?? [];
    expect([...needs].sort()).toEqual(ids.filter((id) => id !== 'gate').sort());
    // It runs whatever the others did (a skipped one included), but not for the nightly run.
    expect(gate).toMatch(/^ {4}if: always\(\) && github\.event_name != 'schedule'$/m);
    expect(gate).toContain("RESULTS: ${{ join(needs.*.result, ' ') }}");
    expect(gate).toContain('*" failure "* | *" cancelled "*) echo "A job failed or was cancelled."; exit 1 ;;');
  });

  it('stops a pull request run on the private repository before any other job starts (step 95a)', () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const jobsText = workflow.split(/^jobs:\n/m)[1] ?? '';
    const job = (id: string) => new RegExp(`(?:^|\\n) {2}${id}:\\n([\\s\\S]*?)(?=\\n {2}[\\w-]+:\\n|$)`).exec(jobsText)?.[1] ?? '';
    const first = job('changes').split(/^ {4}steps:\n/m)[1]?.split(/^ {6}- /m)[1] ?? '';
    expect(first).toContain("if: github.event_name == 'pull_request' && github.event.repository.private");
    expect(first).toMatch(/^ {10}exit 1$/m);
    // Each job but the secrets scan and gate waits for `changes`, so none starts on a private run
    // (android-emulator also waits for the test copy `android` builds, step 101b).
    const ids = [...jobsText.matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1] ?? '');
    for (const id of ids.filter((id) => !['changes', 'secrets', 'gate'].includes(id))) expect(job(id), id).toMatch(/^ {4}needs: (changes|\[changes(, [\w-]+)+\])$/m);
    expect(job('android-emulator')).toMatch(/^ {4}needs: \[changes, android\]$/m);
  });

  it('walks the Android app on the API 28 TV image and the API 36 phone image, each to its end (step 101h)', () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const emulator = /\n {2}android-emulator:\n([\s\S]*?)(?=\n {2}[\w-]+:\n)/.exec(workflow)?.[1] ?? '';
    const images = [...emulator.matchAll(/^ {12}image: (\S+)$/gm)].map((m) => m[1]);
    expect(images).toEqual(['system-images;android-28;android-tv;x86', 'system-images;android-36;google_apis;x86_64']);
    // One device failing never cancels the other's walk.
    expect(emulator).toMatch(/^ {6}fail-fast: false$/m);
    expect(emulator).toContain('create avd -n lablo-walk -k "$IMAGE" -d "$PROFILE"');
    expect(emulator).toContain('emulator -avd lablo-walk ');
  });

  it("names each of the job's outputs in the workflow, and gates only the TV e2e parts on tv (step 78ci)", () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const keys = Object.keys(jobs([]));
    const outputs = [...workflow.matchAll(/^ {6}(\w+): \$\{\{ steps\.diff\.outputs\.(\w+) \}\}$/gm)];
    expect(outputs.map((m) => m[1])).toEqual(keys);
    for (const m of outputs) expect(m[2]).toBe(m[1]);
    // The fixed lines of the nightly run (media alone) and of a run by hand (everything).
    const fixed = [...workflow.matchAll(/printf '([^']*)'/g)].map((m) => m[1]);
    const line = (on: (key: string) => boolean) => keys.map((key) => `${key}=${on(key)}`).join('\\n') + '\\n';
    expect(fixed).toEqual([line((key) => key === 'media'), line(() => true)]);
    // verify's matrix: the e2e parts carry `tv: true`, lint and unit don't (the chromium e2e in
    // six parts from .github/scripts/e2e-parts.mjs since step 95a; test/ci-e2e-parts.test.ts).
    const verifyJob = /^ {2}verify:\n([\s\S]*?)\n {2}\w+:\n/m.exec(workflow)?.[1] ?? '';
    const parts = [...verifyJob.matchAll(/^ {10}- part: (.+)\n((?: {12}\w+: .+\n)*)/gm)].map((m) => [m[1], /^ {12}tv: true$/m.test(m[2] ?? '')]);
    expect(parts).toEqual([
      ['lint', false],
      ['unit', false],
      ['e2e 1/4', true],
      ['e2e 2/4', true],
      ['e2e 3/4', true],
      ['e2e 4/4', true],
      ['text-fit 1/2', true],
      ['text-fit 2/2', true],
      ['e2e throttled', true],
    ]);
    expect(workflow).not.toContain('--shard=');
    expect(workflow).toContain("PART_RUNS: ${{ matrix.tv != true || needs.changes.outputs.tv != 'false' }}");
    // Each of verify's steps: the notice when a part has nothing to run, then each step the
    // e2e parts can run only when it has (lint's and unit's own steps, and a failure's report, aside).
    const verify = verifyJob;
    const steps = verify.split(/^ {4}steps:\n/m)[1]?.split(/^ {6}- /m).slice(1) ?? [];
    const conditions = steps.map((step) => /^(?: {8})?if: (.+)$/m.exec(step)?.[1] ?? 'none');
    expect(conditions[0]).toBe("env.PART_RUNS != 'true'");
    expect(conditions.length).toBeGreaterThan(10);
    for (const condition of conditions.slice(1)) {
      expect(condition).toMatch(/env\.PART_RUNS == 'true'|^matrix\.part == '(lint|unit)'$|^failure\(\) && /);
    }
  });

  it('prints one line per job for $GITHUB_OUTPUT', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-changes-'));
    try {
      const list = join(dir, 'changed.txt');
      writeFileSync(list, 'packages/ui/src/focus/text-editor.ts\r\nRELAY.md\n\n');
      const out = execFileSync(process.execPath, [join(root, '.github', 'scripts', 'changes.mjs'), list], { encoding: 'utf8' });
      expect(out).toBe('code=true\nengines=true\nmedia=false\nweb=true\nrelay=false\nadmin=false\ntv=true\nandroid=true\nffmpeg=false\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('pnpm verify:media on a cold cache', () => {
  it('generates the fixtures and the media before any media test reads them', () => {
    // A fresh repo's media job starts with no `.cache/media` (Actions cache): scale.media.test.ts
    // reads its manifest at once while ffprobe.media.test.ts would still be generating it.
    const scripts = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    const steps = (scripts['verify:media'] ?? '').split(' && ');
    expect(steps.indexOf('pnpm fixtures')).toBe(0);
    expect(steps.indexOf('pnpm mock:media')).toBe(1);
    expect(steps.indexOf('pnpm test:media')).toBeGreaterThan(1);
    expect(scripts['mock:media']).toContain('media-cli.ts generate');
  });
});

describe("the media job's ffmpeg (step 84ci)", () => {
  const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');
  // The job's text, to the next job or the end of the file.
  const jobIn = (workflow: string, id: string) => new RegExp(`\\n {2}${id}:\\n([\\s\\S]*?)(?=\\n {2}[\\w-]+:\\n|$)`).exec(workflow)?.[1] ?? '';
  const media = jobIn(read('.github', 'workflows', 'ci.yml'), 'media');
  // Its other half since step 95a: the benchmarks and the Docker image, whose probe needs ffprobe.
  const mediaImage = jobIn(read('.github', 'workflows', 'ci.yml'), 'media-image');
  // Since step 101e the emulator walk plays the mock's media: it encodes on a miss of main's copy.
  const emulator = jobIn(read('.github', 'workflows', 'ci.yml'), 'android-emulator');
  const action = read('.github', 'actions', 'ffmpeg-debs', 'action.yml');
  /** The two package names of each `sudo apt-get install` line, its options left out. */
  const packages = (text: string) =>
    [...text.matchAll(/^\s+sudo apt-get install (.*)$/gm)].map((m) =>
      (m[1] ?? '')
        .split(' ')
        .filter((word) => !word.startsWith('-'))
        .slice(0, 2)
        .join(' '),
    );

  it('installs from the cached packages, fetched before the install', () => {
    for (const job of [media, mediaImage, emulator]) {
      const cached = job.indexOf('- uses: ./.github/actions/ffmpeg-debs');
      const install = job.indexOf('- name: Install ffmpeg');
      expect(cached).toBeGreaterThan(0);
      expect(install).toBeGreaterThan(cached);
      // The install itself never asks the mirror for a fresh index: the action's plan did.
      expect(job).not.toContain('apt-get update');
    }
    expect(mediaImage).toContain('docker build -f apps/mock-provider/Dockerfile');
    expect(mediaImage).toContain('pnpm bench');
  });

  it('plans, fetches and installs the same packages', () => {
    const planned = packages(action);
    expect(planned).toEqual(['ffmpeg fonts-dejavu-core', 'ffmpeg fonts-dejavu-core']);
    expect(packages(media)).toEqual(planned.slice(0, 1));
    expect(packages(mediaImage)).toEqual(planned.slice(0, 1));
    expect(packages(emulator)).toEqual(planned.slice(0, 1));
  });

  it("restores main's generated media and saves none (step 95a): main's run saves it, with the same key", () => {
    const key = (text: string) => [...text.matchAll(/^ {10}key: (media-.+)$/gm)].map((m) => m[1]);
    const main = jobIn(read('.github', 'workflows', 'ffmpeg-debs.yml'), 'media');
    expect(key(media)).toHaveLength(1);
    expect(key(main)).toEqual([key(media)[0], key(media)[0]]);
    expect(media).toContain('uses: actions/cache/restore@');
    expect(media).not.toMatch(/uses: actions\/cache(\/save)?@/);
    // On main only: a pull request that changes the workflow saves nothing.
    expect(main).toContain("if: steps.restore.outputs.cache-hit != 'true' && github.ref == 'refs/heads/main'");
  });

  it("gives the emulator walk main's generated media before the mock starts, encoding only on a miss (step 101e)", () => {
    const key = (text: string) => [...text.matchAll(/^ {10}key: (media-.+)$/gm)].map((m) => m[1]);
    expect(key(emulator)).toEqual(key(media));
    expect(emulator).toContain('uses: actions/cache/restore@');
    expect(emulator).not.toMatch(/uses: actions\/cache(\/save)?@/);
    const restored = emulator.indexOf('- name: Restore the generated media');
    const encoded = emulator.indexOf('run: pnpm mock:media');
    const mock = emulator.indexOf('nohup pnpm mock >');
    expect(restored).toBeGreaterThan(0);
    expect(encoded).toBeGreaterThan(restored);
    expect(mock).toBeGreaterThan(encoded);
    // ffmpeg's two steps and the encode run only on a miss.
    expect(emulator.match(/if: steps\.media\.outputs\.cache-hit != 'true'/g)).toHaveLength(3);
    // A mock on placeholder bytes stops the job before the walk.
    expect(emulator).toContain("grep -q '^Media: files' \"$RUNNER_TEMP/mock.log\"");
  });

  it("keeps main's copy fresh: after each merge to main, and by hand", () => {
    const workflow = read('.github', 'workflows', 'ffmpeg-debs.yml');
    expect(workflow).toMatch(/^ {2}push:\n {4}branches: \[main\]$/m);
    expect(workflow).toMatch(/^ {2}workflow_dispatch:$/m);
    expect(workflow).toContain('- uses: ./.github/actions/ffmpeg-debs');
    // The same folder restored and saved, outside the Docker build's context.
    const paths = [...action.matchAll(/^ {8}path: (.+)$/gm)].map((m) => m[1]);
    expect(paths).toEqual(['~/.cache/ffmpeg-debs', '~/.cache/ffmpeg-debs']);
  });
});
