/**
 * The daily job's pushes (RELAY step 94f6b), the parts that read no database: the state's shape,
 * the words and the week. The runs themselves are in daily-pushes.web.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { Digest } from '../src/server/daily-pushes';
import { digestText, flagHash, lastWeek, pushStateOf, storedText, watchText } from '../src/server/daily-pushes';
import { BLOBS_CAP, DATABASE_CAP, storedLevel } from '../src/server/stored';

describe('the state', () => {
  it('keeps a flag as 16 hex characters of its kind and subject, never the subject', () => {
    const hash = flagHash('refused-joins', 'h-made-up-household');
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(flagHash('refused-joins', 'h-made-up-household')).toBe(hash);
    expect(flagHash('removals', 'h-made-up-household')).not.toBe(hash);
    expect(flagHash('refused-joins', 'h-made-up-other')).not.toBe(hash);
    expect(hash).not.toContain('made');
  });

  it('reads a stored state, dropping what is not a hash or a day; anything else is an empty state', () => {
    const hash = flagHash('removals', 'x');
    expect(pushStateOf({ watch: [hash, 'not-a-hash', 7], digest: '2031-03-02' })).toStrictEqual({ watch: [hash], digest: '2031-03-02', stored: { database: 0, blobs: 0 } });
    expect(pushStateOf({ stored: { database: 80, blobs: 50 } }).stored).toStrictEqual({ database: 80, blobs: 50 });
    expect(pushStateOf({ stored: { database: '80', blobs: null } }).stored).toStrictEqual({ database: 0, blobs: 0 });
    expect(pushStateOf({ watch: 'x', digest: '2031-3-2' })).toStrictEqual({ watch: [], digest: null, stored: { database: 0, blobs: 0 } });
    for (const value of [null, undefined, [], 'state', 3]) expect(pushStateOf(value)).toStrictEqual({ watch: [], digest: null, stored: { database: 0, blobs: 0 } });
  });
});

describe('the words', () => {
  it('count the new watch flags by kind, in the watch page’s order', () => {
    expect(watchText(['failed-codes', 'removals', 'failed-codes'])).toBe("Lablo watch: 3 new flags (removals 1, failed-codes 2). Look at the panel's watch page.");
    expect(watchText(['batch-burst'])).toBe("Lablo watch: 1 new flag (batch-burst 1). Look at the panel's watch page.");
  });

  const DIGEST: Digest = {
    week: { kind: 'week', from: '2031-03-02', to: '2031-03-08' },
    sales: 7,
    usd: '120.50',
    byChannel: [
      { key: 'web', sales: 4 },
      { key: 'lg', sales: 0 },
      { key: 'samsung', sales: 3 },
    ],
    refunds: 1,
    refundsUsd: '12.99',
    rate: 1 / 7,
    trials: 40,
    trialToPurchase: { started: 38, paid: 5 },
    crashes: 3,
    activeTvs: 120,
    topVersion: { platform: 'tizen', version: '1.1.0', share: 0.8 },
    configDaysLeft: 175,
    newRed: 2,
  };

  it('give the week: sales by channel, refunds and their rate, trials, crashes, TVs, the config and the red list', () => {
    expect(digestText(DIGEST).split('\n')).toStrictEqual([
      'Lablo week 2031-03-02 to 2031-03-08',
      'Sales: 7 (web 4, samsung 3), US$120.50',
      'Refunds: 1 (14.3% of sales), US$12.99',
      'Trials: 40; 5 of the 38 TVs first seen that week have bought',
      'Crashes: 3',
      'Active TVs: 120; top version tizen 1.1.0 (80.0%)',
      'Config: 175 days left',
      'New red-list items: 2',
    ]);
  });

  it('say a quiet week plainly: no sale, no rate, no version, no config known', () => {
    const quiet = { ...DIGEST, sales: 0, usd: '0.00', byChannel: [], refunds: 0, refundsUsd: '0.00', rate: null, topVersion: null, configDaysLeft: null };
    const lines = digestText(quiet).split('\n');
    expect(lines[1]).toBe('Sales: 0, US$0.00');
    expect(lines[2]).toBe('Refunds: 0, US$0.00');
    expect(lines[5]).toBe('Active TVs: 120');
    expect(lines[6]).toBe('Config: not known');
    expect(digestText({ ...DIGEST, configDaysLeft: 0 }).split('\n')[6]).toBe('Config: 0 days left');
    expect(digestText({ ...DIGEST, configDaysLeft: -3 }).split('\n')[6]).toBe('Config: expired 3 days ago');
  });
});

describe('what is stored', () => {
  it('is at a share from its very byte on: 50% and 80% of the plan', () => {
    expect([DATABASE_CAP, BLOBS_CAP]).toStrictEqual([1e9, 1e10]);
    expect([0, 499_999_999, 500_000_000, 799_999_999, 800_000_000, 2_000_000_000].map((bytes) => storedLevel(bytes, DATABASE_CAP))).toStrictEqual([0, 0, 50, 50, 80, 80]);
  });

  it('is said for each that passed a share it wasn’t at before, and not when it fell or stayed', () => {
    const none = { database: 0, blobs: 0 };
    const head = 'Lablo storage (runbook web.md, "Near a plan\'s limit"):';
    const database = 'the database (telemetry 301 MB): 512 MB, over 50% of the plan\'s 1.0 GB';
    const blobs = 'the backups and sync: 8.2 GB, over 80% of the plan\'s 10.0 GB';
    const full = { database: 512_300_000, telemetry: 300_700_000, blobs: 8_200_000_000 };
    expect(storedText(full, none)).toBe([head, database, blobs].join('\n'));
    expect(storedText(full, { database: 50, blobs: 50 })).toBe([head, blobs].join('\n'));
    expect(storedText(full, { database: 0, blobs: 80 })).toBe([head, database].join('\n'));
    expect(storedText(full, { database: 80, blobs: 80 })).toBeNull();
    expect(storedText({ database: 10_000_000, telemetry: 0, blobs: 0 }, none)).toBeNull();
  });
});

describe('the week', () => {
  it('is the Sunday-to-Saturday week before the Cairo day of now', () => {
    // 00:30 on Sunday 9 March in Cairo (UTC+2): the week before is 2 to 8 March.
    expect(lastWeek(Date.UTC(2031, 2, 8, 22, 30))).toStrictEqual({ kind: 'week', from: '2031-03-02', to: '2031-03-08' });
    // 23:30 on Saturday 8 March in Cairo: still the week of 2 March, so the one before it.
    expect(lastWeek(Date.UTC(2031, 2, 8, 21, 30))).toStrictEqual({ kind: 'week', from: '2031-02-23', to: '2031-03-01' });
  });
});
