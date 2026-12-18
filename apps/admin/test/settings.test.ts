import { SITE_ENV, siteEnvOf } from '@lablo/web/admin';
import { describe, expect, it } from 'vitest';
import { ADMIN_ENV, ALERT_ENV, FORBIDDEN_ENV, SEAL_ENV } from '../src/server/env';
import { PANEL_ENV, panelEnvLines, switchesOf } from '../src/server/settings';
import { WORDS } from '../src/ui/words';

/** The settings page's pure parts (RELAY step 94h5a): the panel's names, the site's noted names, the switches, the words. */

const words = WORDS.settings;
const AT = Date.UTC(2026, 11, 14, 6);
const siteWith = (set: Readonly<Record<string, boolean>>) => siteEnvOf({ env: set }, AT);

describe('the panel’s env names', () => {
  it('lists every name the panel reads, each once, grouped by what reads it', () => {
    const names = PANEL_ENV.flatMap((group) => group.names);
    for (const name of [...ADMIN_ENV, ALERT_ENV, SEAL_ENV, 'RESEND_API_KEY', 'LABLO_MAIL_FROM', 'LABLO_MAIL_SECRET', 'LABLO_SITE_ORIGIN', 'LABLO_MAIL_REPLY_TO', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) expect(names).toContain(name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of FORBIDDEN_ENV) expect(names).not.toContain(name);
    for (const { group } of PANEL_ENV) expect(words.groups[group], group).toBeTruthy();
  });

  it('says set or not set, an empty value not set, and carries no value', () => {
    const secret = 'postgres://lablo_admin:pw-0123456789@db.example/lablo';
    const lines = panelEnvLines({ DATABASE_URL: secret, LABLO_ADMIN_EMAIL: '', LABLO_ALERT_NTFY_URL: 'https://ntfy.sh/topic-xyz', OTHER: 'x' });
    const set = Object.fromEntries(lines.map((line) => [line.name, line.set]));
    expect(set.DATABASE_URL).toBe(true);
    expect(set.LABLO_ALERT_NTFY_URL).toBe(true);
    expect(set.LABLO_ADMIN_EMAIL).toBe(false);
    expect(set.ADMIN_SEAL_KEYS).toBe(false);
    expect(lines.filter((line) => line.set)).toHaveLength(2);
    expect(lines.find((line) => line.name === 'DATABASE_URL')?.group).toBe('signIn');
    expect(lines.find((line) => line.name === 'R2_BUCKET')?.group).toBe('blobs');
    expect(JSON.stringify(lines)).not.toMatch(/pw-0123456789|topic-xyz|OTHER/);
  });
});

describe('the site’s noted names', () => {
  it('reads booleans only, in SITE_ENV’s order; a missing or non-boolean name is not noted; no env, no note', () => {
    const got = siteEnvOf({ codesExpired: 3, env: { CRON_SECRET: true, LABLO_WEB_PRICES: false, R2_BUCKET: 'yes', EXTRA: true } }, AT);
    expect(got?.at).toBe(AT);
    expect(got?.names.map((line) => line.name)).toStrictEqual([...SITE_ENV]);
    const set = Object.fromEntries((got?.names ?? []).map((line) => [line.name, line.set]));
    expect(set.CRON_SECRET).toBe(true);
    expect(set.LABLO_WEB_PRICES).toBe(false);
    expect(set.R2_BUCKET).toBeNull();
    expect(set.DATABASE_URL).toBeNull();
    expect('EXTRA' in set).toBe(false);
    for (const counts of [null, 'env', [], { codesExpired: 3 }, { env: null }, { env: [true] }, { env: 'all' }]) expect(siteEnvOf(counts, AT), JSON.stringify(counts)).toBeNull();
  });
});

describe('the switches', () => {
  it('lets the price book decide the sale once it is in charge, whatever LABLO_WEB_PRICES is', () => {
    expect(switchesOf(siteWith({ LABLO_WEB_PRICES: true }), true).sale).toBe('book');
    expect(switchesOf(null, true).sale).toBe('book');
    expect(switchesOf(siteWith({ LABLO_WEB_PRICES: true }), false).sale).toBe('on');
    expect(switchesOf(siteWith({ LABLO_WEB_PRICES: false }), false).sale).toBe('off');
    expect(switchesOf(siteWith({}), false).sale).toBe('unknown');
    expect(switchesOf(null, false).sale).toBe('unknown');
  });

  it('reads each store link from its own name', () => {
    expect(switchesOf(siteWith({ LABLO_STORE_TIZEN: true, LABLO_STORE_WEBOS: false }), false)).toStrictEqual({ sale: 'unknown', storeTizen: 'on', storeWebos: 'off', storeAndroid: 'unknown' });
    expect(switchesOf(siteWith({ LABLO_STORE_TIZEN: false, LABLO_STORE_WEBOS: true }), false)).toStrictEqual({ sale: 'unknown', storeTizen: 'off', storeWebos: 'on', storeAndroid: 'unknown' });
    expect(switchesOf(null, false)).toStrictEqual({ sale: 'unknown', storeTizen: 'unknown', storeWebos: 'unknown', storeAndroid: 'unknown' });
    // Step 100b: Android's link by its own name.
    expect(switchesOf(siteWith({ LABLO_STORE_ANDROID: true }), false).storeAndroid).toBe('on');
    expect(switchesOf(siteWith({ LABLO_STORE_ANDROID: false }), false).storeAndroid).toBe('off');
  });

  it('has words for every state', () => {
    for (const state of ['book', 'on', 'off', 'unknown']) expect(words.saleState[state], state).toBeTruthy();
    for (const state of ['on', 'off', 'unknown']) expect(words.storeState[state], state).toBeTruthy();
    expect([words.set(true), words.set(false), words.set(null)]).toStrictEqual(['Set', 'Not set', 'Not noted']);
    expect(words.forbidden(FORBIDDEN_ENV)).toContain(FORBIDDEN_ENV.join(', '));
    expect(words.zone('Africa/Cairo', 0)).toContain('Sunday to Saturday');
  });
});
