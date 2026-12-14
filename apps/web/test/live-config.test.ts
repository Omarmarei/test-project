import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigReleaseRow, LiveConfigDeps } from '../src/server/live-config';
import { bundledConfig, checkUpload, LIVE_CONFIG_READ_MS, LIVE_CONFIG_TTL_MS, liveConfig, liveConfigDeps, pickConfig, releaseKeys, resetLiveConfig, UPLOAD_AHEAD_MS, UPLOAD_MAX_CHARS, uploadKeys } from '../src/server/live-config';
import { committedConfig, committedDoc, CONFIG_DEV_PUBLIC_KEY, CONFIG_STRANGER_PUBLIC_KEY, configKeys, releaseRow, uploadText } from './config-release';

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

describe('checkUpload (step 94g1)', () => {
  /** The `stranger` key stands in for a production key: no test holds a production seed. */
  const PRODUCTION = [CONFIG_STRANGER_PUBLIC_KEY];
  const TOKEN_KEYS = committedDoc.licence.tokenKeys as string[];
  const check = (text: string, live = bundledConfig(), keys: readonly string[] = PRODUCTION) => checkUpload(text, live, clock, keys);
  const refusal = (got: ReturnType<typeof checkUpload>) => (got.ok ? 'ok' : got.refusal);

  it('takes a signed file newer than the live config: the row to store, its signing key, and its config', () => {
    const text = uploadText({ laterDays: 2 });
    const signed = JSON.parse(text) as { doc: string; sig: string };
    const got = check(text);
    if (!got.ok) throw new Error(`refused: ${got.refusal}`);
    const issuedAt = committedDoc.issuedAt + 2 * DAY;
    expect(got.release).toStrictEqual({ doc: signed.doc, sig: signed.sig, issuedAt: new Date(issuedAt), expiresAt: new Date(issuedAt + 180 * DAY), keyId: CONFIG_STRANGER_PUBLIC_KEY });
    expect(got.config).toMatchObject({ signed, source: 'release', releaseId: null, doc: { issuedAt } });
    expect(got.config.policy?.tokenKeys).toStrictEqual(TOKEN_KEYS);
  });

  it('the production keys only: keys.json’s, and never the dev key, even passed in or off Vercel', () => {
    expect(uploadKeys()).toStrictEqual(configKeys.production);
    expect(uploadKeys()).not.toContain(configKeys.dev);
    const dev = uploadText({ key: 'dev' });
    expect(refusal(checkUpload(dev, bundledConfig(), clock))).toBe('dev-key');
    expect(refusal(check(dev, bundledConfig(), [CONFIG_DEV_PUBLIC_KEY]))).toBe('dev-key');
    expect(refusal(check(dev, bundledConfig(), [CONFIG_DEV_PUBLIC_KEY, ...PRODUCTION]))).toBe('dev-key');
    // A key keys.json doesn't list is refused by the default keys.
    expect(refusal(checkUpload(uploadText(), bundledConfig(), clock))).toBe('signature');
    expect(refusal(check(uploadText()))).toBe('ok');
  });

  it('each check refuses its file', () => {
    const tampered = JSON.parse(uploadText()) as { doc: string; sig: string };
    const cases: Array<[ReturnType<typeof refusal>, string]> = [
      ['too-long', ' '.repeat(UPLOAD_MAX_CHARS + 1)],
      ['not-json', ' '.repeat(UPLOAD_MAX_CHARS)],
      ['not-json', '{"doc": "{}", "sig": '],
      ['not-signed-file', '[]'],
      ['not-signed-file', JSON.stringify({ doc: tampered.doc })],
      ['not-signed-file', JSON.stringify({ doc: tampered.doc, sig: tampered.sig.slice(1) })],
      ['signature', JSON.stringify({ doc: tampered.doc.replace('"v":1', '"v": 1'), sig: tampered.sig })],
      ['doc', uploadText({ text: '{"v":2}' })],
      ['trial-days', uploadText({ licence: { trialDays: 30 } })],
      ['token-keys', uploadText({ licence: { tokenKeys: [OTHER_KEY] } })],
      ['expired', uploadText({ doc: { expiresAt: clock } })],
      ['not-newer', uploadText({ laterDays: 0 })],
      ['not-newer', uploadText({ laterDays: -3 })],
      ['ahead', uploadText({ doc: { issuedAt: clock + UPLOAD_AHEAD_MS + 1 } })],
      ['ok', uploadText({ doc: { issuedAt: clock + UPLOAD_AHEAD_MS, expiresAt: clock + 9 * DAY } })],
      ['ok', uploadText({ doc: { expiresAt: clock + 1 } })],
    ];
    expect(tampered.doc).toContain('"v":1');
    expect(cases.map(([, text]) => refusal(check(text)))).toStrictEqual(cases.map(([why]) => why));
  });

  it('the token keys: the bundled file’s must all stay; others may be added', () => {
    expect(TOKEN_KEYS).toStrictEqual([SERVER_KEY]);
    expect(refusal(check(uploadText({ licence: { tokenKeys: [...TOKEN_KEYS, OTHER_KEY] } })))).toBe('ok');
    expect(refusal(check(uploadText({ licence: { tokenKeys: [OTHER_KEY, ...TOKEN_KEYS] } })))).toBe('ok');
  });

  it('newer than a live release too, and than the bundled file even when the live config passed in is older', () => {
    const live = check(uploadText({ laterDays: 5 }));
    if (!live.ok) throw new Error(`refused: ${live.refusal}`);
    expect(refusal(check(uploadText({ laterDays: 3 }), live.config))).toBe('not-newer');
    expect(refusal(check(uploadText({ laterDays: 5 }), live.config))).toBe('not-newer');
    expect(refusal(check(uploadText({ laterDays: 6 }), live.config))).toBe('ok');
    const older = { ...bundledConfig(), doc: { ...bundledConfig().doc, issuedAt: committedDoc.issuedAt - 30 * DAY } };
    expect(refusal(check(uploadText({ laterDays: 0 }), older))).toBe('not-newer');
  });

  it('runs the checks in order: the signature before the doc, the policy before the dates', () => {
    expect(refusal(check(uploadText({ key: 'dev', text: '{"v":2}' })))).toBe('dev-key');
    expect(refusal(check(uploadText({ key: 'dev', laterDays: 0 })))).toBe('dev-key');
    expect(refusal(check(uploadText({ licence: { trialDays: 30 }, laterDays: 0 })))).toBe('trial-days');
    expect(refusal(check(uploadText({ licence: { tokenKeys: [OTHER_KEY] }, doc: { expiresAt: clock } })))).toBe('token-keys');
    expect(refusal(check(uploadText({ laterDays: 0, doc: { expiresAt: clock } })))).toBe('expired');
  });
});
