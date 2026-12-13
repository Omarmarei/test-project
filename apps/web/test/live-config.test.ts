import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigReleaseRow, LiveConfigDeps } from '../src/server/live-config';
import { bundledConfig, LIVE_CONFIG_READ_MS, LIVE_CONFIG_TTL_MS, liveConfig, liveConfigDeps, pickConfig, releaseKeys, resetLiveConfig } from '../src/server/live-config';
import { committedConfig, committedDoc, CONFIG_DEV_PUBLIC_KEY, configKeys, releaseRow } from './config-release';

/**
 * The live config (RELAY step 94f1, review lines 1, 2, 10, 11): which release `/v1/config` and the
 * licence server use, the bundled file when none passes, the instance's kept read, and never a failure.
 */

const SERVER_KEY = 'bnD_KQ-9CR7uhghFsEOpqQxbdoskR8SHZQKr5oBjG8s';
const OTHER_KEY = 'A'.repeat(43);
const DAY = 86_400_000;

let clock: number;
let logged: string[];

function deps(rows: readonly ConfigReleaseRow[] | (() => Promise<readonly ConfigReleaseRow[]>), changes: Partial<LiveConfigDeps> = {}): LiveConfigDeps {
  return {
    releases: typeof rows === 'function' ? rows : () => Promise.resolve(rows),
    now: () => clock,
    production: false,
    licenceKey: () => SERVER_KEY,
    log: (line) => logged.push(line),
    ...changes,
  };
}

const pick = (rows: readonly ConfigReleaseRow[], changes: Partial<LiveConfigDeps> = {}) => pickConfig(rows, deps(rows, changes));

beforeEach(() => {
  clock = committedDoc.issuedAt + 10 * DAY;
  logged = [];
  resetLiveConfig();
});

afterEach(() => {
  vi.useRealTimers();
  resetLiveConfig();
});

describe('the keys', () => {
  it('the test signs with the config dev key keys.json lists; production takes only its own keys', () => {
    expect(CONFIG_DEV_PUBLIC_KEY).toBe(configKeys.dev);
    expect(releaseKeys(true)).toStrictEqual(configKeys.production);
    expect(releaseKeys(false)).toStrictEqual([...configKeys.production, configKeys.dev]);
  });

  it('the bundled file is the committed one', () => {
    expect(bundledConfig()).toMatchObject({ signed: committedConfig, source: 'bundled', releaseId: null });
    expect(bundledConfig().policy).toStrictEqual(committedDoc.licence);
  });
});

describe('pickConfig', () => {
  it('serves the newest release that passes, its exact text and signature, and its policy', () => {
    const rule = { id: 'all', match: {}, lock: true, from: committedDoc.issuedAt };
    const row = releaseRow({ licence: { rules: [rule] } });
    const got = pick([row]);
    expect(got).toMatchObject({ signed: { doc: row.doc, sig: row.sig }, source: 'release', releaseId: row.id });
    expect(got.policy?.rules).toStrictEqual([rule]);
    expect(logged).toStrictEqual([]);
  });

  it('no release: the bundled file', () => {
    expect(pick([])).toBe(bundledConfig());
  });

  it('a release no newer than the bundled file is never used', () => {
    expect(pick([releaseRow({ laterDays: 0 })])).toBe(bundledConfig());
    expect(pick([releaseRow({ laterDays: -3 })])).toBe(bundledConfig());
    expect(logged).toStrictEqual([]);
  });

  it('each check skips a row with a log line naming it, and the next row that passes is served', () => {
    const good = releaseRow({ laterDays: 1 });
    const rows: Array<[string, ConfigReleaseRow]> = [
      ['signature', releaseRow({ laterDays: 7, key: 'stranger' })],
      ['signature', { ...releaseRow({ laterDays: 6 }), doc: releaseRow({ laterDays: 6, doc: { flags: { tampered: true } } }).doc }],
      ['doc', releaseRow({ laterDays: 5, text: '{"v":2}' })],
      ['times', { ...releaseRow({ laterDays: 4 }), issuedAt: new Date(committedDoc.issuedAt + 4.5 * DAY) }],
      ['times', { ...releaseRow({ laterDays: 4 }), expiresAt: new Date(committedDoc.issuedAt + 400 * DAY) }],
      ['trial-days', releaseRow({ laterDays: 3, licence: { trialDays: 30 } })],
      ['token-keys', releaseRow({ laterDays: 2, licence: { tokenKeys: [OTHER_KEY] } })],
    ];
    expect(pick([...rows.map(([, row]) => row), good])).toMatchObject({ source: 'release', releaseId: good.id });
    expect(logged).toStrictEqual(rows.map(([why, row]) => `live config: release ${row.id} skipped (${why})`));
  });

  it('on Vercel a release signed with the dev key is skipped (production keys only)', () => {
    const row = releaseRow();
    expect(pick([row], { production: true })).toBe(bundledConfig());
    expect(logged).toStrictEqual([`live config: release ${row.id} skipped (signature)`]);
  });

  it('the token keys are not checked while the server has no licence key to check them against', () => {
    const row = releaseRow({ licence: { tokenKeys: [OTHER_KEY] } });
    expect(pick([row], { licenceKey: () => null })).toMatchObject({ releaseId: row.id });
  });

  it('an expired newest release still decides: the TVs keep it in force and refuse an older doc (review line 1)', () => {
    const row = releaseRow({ licence: { rules: [{ id: 'all', match: {}, lock: true, from: committedDoc.issuedAt }] } });
    clock = row.expiresAt.getTime() + 30 * DAY;
    expect(pick([row])).toMatchObject({ releaseId: row.id, source: 'release' });
  });

  it('a release with no licence block turns the lock off everywhere (policy null)', () => {
    const row = releaseRow({ doc: { licence: undefined } });
    expect(JSON.parse(row.doc)).not.toHaveProperty('licence');
    expect(pick([row])).toMatchObject({ releaseId: row.id, policy: null });
  });
});

describe('liveConfig', () => {
  it('keeps a read for LIVE_CONFIG_TTL_MS, then reads again and serves a new release', async () => {
    const first = releaseRow({ laterDays: 1 });
    const second = releaseRow({ laterDays: 2 });
    let rows: ConfigReleaseRow[] = [first];
    const reads = vi.fn(() => Promise.resolve(rows));
    const d = (): LiveConfigDeps => deps(reads);
    expect((await liveConfig(d)).releaseId).toBe(first.id);
    rows = [second, first];
    clock += LIVE_CONFIG_TTL_MS - 1;
    expect((await liveConfig(d)).releaseId).toBe(first.id);
    expect(reads).toHaveBeenCalledTimes(1);
    clock += 1;
    expect((await liveConfig(d)).releaseId).toBe(second.id);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('a clock that went back reads again: a kept read never outlives its time', async () => {
    const row = releaseRow();
    const reads = vi.fn(() => Promise.resolve([row]));
    const d = (): LiveConfigDeps => deps(reads);
    await liveConfig(d);
    clock -= 1;
    expect((await liveConfig(d)).releaseId).toBe(row.id);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('only the production keys on Vercel: the process’s deps take production from VERCEL', () => {
    expect(liveConfigDeps({ VERCEL: '1' }).production).toBe(true);
    expect(liveConfigDeps({}).production).toBe(false);
    expect(liveConfigDeps({ VERCEL: '' }).production).toBe(false);
  });

  it('calls that arrive during a read share it', async () => {
    let release!: (rows: ConfigReleaseRow[]) => void;
    const reads = vi.fn(() => new Promise<ConfigReleaseRow[]>((resolve) => (release = resolve)));
    const row = releaseRow();
    const d = (): LiveConfigDeps => deps(reads);
    const both = Promise.all([liveConfig(d), liveConfig(d), liveConfig(d)]);
    release([row]);
    expect((await both).map((got) => got.releaseId)).toStrictEqual([row.id, row.id, row.id]);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('a failed read serves the last good value at any age, else the bundled file, and is never kept', async () => {
    const row = releaseRow();
    let fail = true;
    const reads = vi.fn(() => (fail ? Promise.reject(new Error('down')) : Promise.resolve([row])));
    const d = (): LiveConfigDeps => deps(reads);
    expect(await liveConfig(d)).toBe(bundledConfig());
    fail = false;
    expect((await liveConfig(d)).releaseId).toBe(row.id);
    expect(reads).toHaveBeenCalledTimes(2);
    fail = true;
    clock += 30 * DAY;
    expect((await liveConfig(d)).releaseId).toBe(row.id);
    expect((await liveConfig(d)).releaseId).toBe(row.id);
    expect(reads).toHaveBeenCalledTimes(4);
    expect(logged.filter((line) => line.startsWith('live config: read failed'))).toHaveLength(3);
  });

  it('a read that hangs answers after LIVE_CONFIG_READ_MS', async () => {
    vi.useFakeTimers();
    const got = liveConfig(() => deps(() => new Promise<never>(() => undefined)));
    await vi.advanceTimersByTimeAsync(LIVE_CONFIG_READ_MS - 1);
    let settled = false;
    void got.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await got).toBe(bundledConfig());
    expect(logged).toStrictEqual(['live config: read failed (LIVE_CONFIG_TIMEOUT)']);
  });

  it('a setup that throws (no database) serves the bundled file', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(
      await liveConfig(() => {
        throw new Error('DATABASE_URL is not set');
      }),
    ).toBe(bundledConfig());
    errors.mockRestore();
  });
});
