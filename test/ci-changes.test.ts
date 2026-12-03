// RELAY step 54: CI's `changes` job (.github/scripts/changes.mjs) on recorded pull requests' files,
// and on one path per package, so a new package (or a moved media test) needs a decision here.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// A plain ES module for the CI runner; its JSDoc gives the types (the root tsconfig checks JS).
import { jobsFor as jobs } from '../.github/scripts/changes.mjs';

const root = join(import.meta.dirname, '..');

/** The packages whose source the media job's tests exercise, and those left to the nightly run. */
const MEDIA_PACKAGES = ['core', 'crypto', 'data', 'player', 'platform-api', 'platform-browser', 'protocol'];
const NIGHTLY_PACKAGES = ['platform-tizen', 'platform-webos', 'ui'];

describe('the changes job', () => {
  it('runs nothing but docs for docs (PR #197)', () => {
    expect(jobs(['RELAY.md', 'docs/store/README.md', 'docs/store/beta.md'])).toEqual({ code: false, engines: false, media: false, web: false, relay: false });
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
    expect(jobs(pr195)).toEqual({ code: true, engines: true, media: false, web: true, relay: false });
    expect(jobs(['apps/tv/src/main.tsx', 'docs/architecture.md'])).toEqual({ code: true, engines: true, media: false, web: true, relay: false }); // PR #198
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
    for (const p of MEDIA_PACKAGES) expect(jobs([`packages/${p}/src/x.ts`]), p).toMatchObject({ media: true, engines: true, web: true });
    for (const p of NIGHTLY_PACKAGES) expect(jobs([`packages/${p}/src/x.ts`]), p).toMatchObject({ media: false, engines: true, web: true });
    // A package's own unit tests run in verify; web runs for them too (its filter takes tests).
    expect(jobs(['packages/data/src/epg-store.test.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false });
  });

  it('runs media for a media test or spec alone, and nothing else', () => {
    expect(jobs(['test/epg-declared-300mb.media.test.ts'])).toEqual({ code: true, engines: false, media: true, web: false, relay: false });
    expect(jobs(['e2e/player-media.spec.ts'])).toEqual({ code: true, engines: false, media: true, web: false, relay: false });
    expect(jobs(['vitest.media.config.ts']).media).toBe(true);
  });

  it('runs everything for the workspace, the lockfile and the workflow with its script', () => {
    for (const f of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.github/workflows/ci.yml', '.github/scripts/changes.mjs']) {
      expect(jobs([f]), f).toEqual({ code: true, engines: true, media: true, web: true, relay: true });
    }
  });

  it('runs the relay (and verify) for the relay, the relay for the packages it imports (step 77a), and the engines for its app', () => {
    // The vectors page's relay run (step 77c2b) runs the relay's app under wrangler dev in the engines job, and
    // e2e:web's remote page (step 77d2) in the web job.
    expect(jobs(['apps/relay/src/room.ts'])).toEqual({ code: true, engines: true, media: false, web: true, relay: true });
    expect(jobs(['apps/relay/wrangler.json', 'apps/relay/package.json'])).toEqual({ code: true, engines: true, media: false, web: true, relay: true });
    expect(jobs(['apps/relay/test/relay.relay.test.ts'])).toMatchObject({ engines: false, relay: true });
    expect(jobs(['vitest.relay.config.ts'])).toEqual({ code: true, engines: false, media: false, web: false, relay: true });
    // The load run (step 77e): its config, and its test file in the relay's app.
    expect(jobs(['vitest.relay-load.config.ts'])).toEqual({ code: true, engines: false, media: false, web: false, relay: true });
    expect(jobs(['apps/relay/test/relay.load.test.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true });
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
    expect(jobs(['apps/web/src/remote/phone-relay.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true });
    expect(jobs(['test/phone-relay.relay.test.ts']).relay).toBe(true);
    // The remote page (step 77d2): its files are the phone's client's folder; its e2e runs in the web job.
    expect(jobs(['apps/web/src/remote/RemotePage.tsx'])).toEqual({ code: true, engines: false, media: false, web: true, relay: true });
    expect(jobs(['e2e/remote-page-api.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false });
    expect(jobs(['e2e/remote-relay.ts']).web).toBe(true);
    expect(jobs(['e2e/remote-page.spec.ts', 'e2e/remote-page-api.spec.ts.snap']).web).toBe(false);
    // The TV's phone remote (step 78a1): its spec runs in the web job.
    expect(jobs(['e2e/phone-remote-api.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false });
    expect(jobs(['e2e/phone-remote.spec.ts']).web).toBe(false);
    // Its "no plaintext" run (step 78i), the shared search and the rows' reader: the web job (step 31e's spec too).
    expect(jobs(['e2e/relay-no-plaintext.spec.ts'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false });
    for (const file of ['e2e/no-plaintext.ts', 'e2e/no-plaintext.spec.ts', 'e2e/web-rows.ts']) expect(jobs([file]).web, file).toBe(true);
    expect(jobs(['e2e/relay-no-plaintext.ts', 'e2e/web-rows.spec.ts']).web).toBe(false);
    expect(jobs(['apps/web/src/phone/api.ts', 'apps/web/src/remoteness.ts', 'apps/web/test/phone-relay.test.ts']).relay).toBe(false);
    expect(jobs(['packages/data/src/relayed.ts', 'packages/data/src/relays/x.ts']).relay).toBe(false);
    expect(jobs(['packages/data/src/pair-service.ts', 'test/relay-bodies.test.ts']).relay).toBe(false);
    expect(jobs(['apps/web/src/app/page.tsx', 'apps/tv/src/main.tsx']).relay).toBe(false);
    expect(jobs(['docs/runbooks/relay.md']).relay).toBe(false);
  });

  it('runs only web for the backend', () => {
    expect(jobs(['apps/web/src/app/page.tsx'])).toEqual({ code: true, engines: false, media: false, web: true, relay: false });
  });

  it('prints one line per job for $GITHUB_OUTPUT', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-changes-'));
    try {
      const list = join(dir, 'changed.txt');
      writeFileSync(list, 'packages/ui/src/focus/text-editor.ts\r\nRELAY.md\n\n');
      const out = execFileSync(process.execPath, [join(root, '.github', 'scripts', 'changes.mjs'), list], { encoding: 'utf8' });
      expect(out).toBe('code=true\nengines=true\nmedia=false\nweb=true\nrelay=false\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
