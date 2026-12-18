import type { ReleaseFacts } from '@lablo/web/admin';
import { byVersionDesc, versionCrashes } from '@lablo/web/admin';
import { describe, expect, it } from 'vitest';
import { submissionInput } from '../src/server/release-status';
import { releaseRows } from '../src/server/releases';
import { minVersionDefaults, minVersionLink } from '../src/ui/control-form';

/**
 * The release tracker's pure parts (RELAY step 94h2): the crash rate per version, the rows per
 * platform with the live minimum, the form's check, and the link that fills the control room's
 * forced-update form in.
 */

describe('the crash rate', () => {
  it('sums a version’s crashes over its places and signatures and its TV-days over both platforms', () => {
    const crashes = [
      { key: '1.1.0|player|abc', count: 4 },
      { key: '1.1.0|boot|def', count: 1 },
      { key: '1.0.0|boot|def', count: 2 },
      { key: '0.9.0|boot|def', count: 3 },
    ];
    const tvs = [
      { key: 'tizen|1.1.0', count: 60 },
      { key: 'webos|1.1.0', count: 40 },
      { key: 'tizen|1.0.0', count: 8 },
      { key: 'webos|1.2.0', count: 5 },
    ];
    expect(versionCrashes(crashes, tvs)).toStrictEqual([
      { version: '1.2.0', crashes: 0, tvDays: 5, perHundred: 0 },
      { version: '1.1.0', crashes: 5, tvDays: 100, perHundred: 5 },
      { version: '1.0.0', crashes: 2, tvDays: 8, perHundred: 25 },
      // Crashes from a version no reporting TV ran over the days: no rate.
      { version: '0.9.0', crashes: 3, tvDays: 0, perHundred: null },
    ]);
    expect(versionCrashes([], [])).toStrictEqual([]);
  });

  it('orders versions newest first by number, and puts what isn’t a version last', () => {
    expect(['1.2.0', '-', '1.10.0', '1.9.3', 'x', '2.0.0'].sort(byVersionDesc)).toStrictEqual(['2.0.0', '1.10.0', '1.9.3', '1.2.0', '-', 'x']);
  });
});

const facts = (over: Partial<ReleaseFacts> = {}): ReleaseFacts => ({
  today: '2026-12-14',
  window: { from: '2026-12-07', to: '2026-12-13', stored: 7 },
  active: {
    total: 10,
    versions: [
      { platform: 'tizen', version: '1.1.0', tvs: 6, share: 0.75 },
      { platform: 'tizen', version: '1.0.0', tvs: 2, share: 0.25 },
      { platform: 'webos', version: '1.1.0', tvs: 1, share: 0.5 },
      { platform: 'webos', version: '-', tvs: 1, share: 0.5 },
    ],
  },
  crashes: [{ version: '1.1.0', crashes: 3, tvDays: 60, perHundred: 5 }],
  ...over,
});

describe('the rows', () => {
  it('join each platform’s adoption, the version’s crash rate and its submission, and mark the versions below the minimum', () => {
    const at = new Date('2026-12-12T10:00:00Z');
    const rows = releaseRows(facts(), [{ platform: 'tizen', version: '1.2.0', status: 'review', note: 'ref 9', at }, { platform: 'webos', version: '1.1.0', status: 'live', note: '', at }], { tizen: '1.1.0' });
    expect(rows).toStrictEqual([
      {
        platform: 'tizen',
        minVersion: '1.1.0',
        rows: [
          { version: '1.2.0', tvs: 0, share: 0, crashes: null, submission: { status: 'review', note: 'ref 9', at }, belowMinimum: false },
          { version: '1.1.0', tvs: 6, share: 0.75, crashes: { version: '1.1.0', crashes: 3, tvDays: 60, perHundred: 5 }, submission: null, belowMinimum: false },
          { version: '1.0.0', tvs: 2, share: 0.25, crashes: null, submission: null, belowMinimum: true },
        ],
      },
      {
        platform: 'webos',
        minVersion: null,
        rows: [
          { version: '1.1.0', tvs: 1, share: 0.5, crashes: { version: '1.1.0', crashes: 3, tvDays: 60, perHundred: 5 }, submission: { status: 'live', note: '', at }, belowMinimum: false },
          // A TV that never told its version: listed last, never "below".
          { version: '-', tvs: 1, share: 0.5, crashes: null, submission: null, belowMinimum: false },
        ],
      },
      // Step 100b: Android's, empty until its app is out.
      { platform: 'android', minVersion: null, rows: [] },
    ]);
  });

  it('list a submitted version no TV runs yet, and show no status for one the panel doesn’t know', () => {
    const rows = releaseRows(facts(), [{ platform: 'webos', version: '1.0.0', status: 'pending', note: '', at: new Date(0) }], { webos: '1.1.0' });
    const webos = rows[1]?.rows ?? [];
    expect(webos.map((row) => [row.version, row.belowMinimum, row.submission])).toStrictEqual([
      ['1.1.0', false, null],
      ['1.0.0', true, null],
      ['-', false, null],
    ]);
  });
});

describe('the form’s check', () => {
  it('takes a platform, a version, a status and an optional note, trimmed', () => {
    expect(submissionInput({ platform: 'tizen', version: ' 1.2.0 ', status: 'approved', note: ' ok ' })).toStrictEqual({ platform: 'tizen', version: '1.2.0', status: 'approved', note: 'ok' });
    expect(submissionInput({ platform: 'webos', version: '1.2.0', status: 'withdrawn' })).toStrictEqual({ platform: 'webos', version: '1.2.0', status: 'withdrawn', note: '' });
    expect(submissionInput('tizen')).toStrictEqual({ field: 'platform' });
    expect(submissionInput({ platform: 'tizen', version: '', status: 'live' })).toStrictEqual({ field: 'version' });
  });
});

describe('“Set as minimum”', () => {
  it('opens the control room with the forced-update form filled in, and the page reads it back', () => {
    const link = minVersionLink('webos', '1.2.0');
    expect(link).toBe('/control?minPlatform=webos&minVersion=1.2.0#control-min-version');
    const params = Object.fromEntries(new URL(link, 'https://joudy.lablo.example').searchParams);
    expect(minVersionDefaults(params)).toStrictEqual({ forPlatform: 'webos', version: '1.2.0' });
  });

  it('fills nothing in from an address that names no platform or a wrong version', () => {
    expect(minVersionDefaults({})).toBeNull();
    expect(minVersionDefaults({ minPlatform: 'zetaos', minVersion: '1.2.0' })).toBeNull();
    // Step 100b: Android's minimum is set as the TVs' are.
    expect(minVersionDefaults({ minPlatform: 'android', minVersion: '1.2.0' })).toStrictEqual({ forPlatform: 'android', version: '1.2.0' });
    expect(minVersionDefaults({ minPlatform: 'tizen', minVersion: '1.2' })).toBeNull();
    expect(minVersionDefaults({ minPlatform: 'tizen', minVersion: ['1.2.0', '1.3.0'] })).toBeNull();
    expect(minVersionDefaults({ minPlatform: 'tizen', minVersion: '<b>' })).toBeNull();
  });
});
