import type { MainDb } from '@lablo/web/admin';
import { createMainDb, SITE_ENV } from '@lablo/web/admin';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { FORBIDDEN_ENV } from '../src/server/env';
import { settingsView } from '../src/server/settings';
import { MAIN_ROLE } from './admin-db';

/**
 * The settings page's reads (RELAY step 94h5a) against the main database as `lablo_admin`, read
 * only: the site's env names from the daily job's last good run, and the price book's charge.
 */

const mainUrl = inject('mainDatabaseUrl');

function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

const STARTED = Date.UTC(2026, 11, 14, 6, 0, 0);
const PRICE_ID = 'settings-test-web-price';
const OTHER_ID = 'settings-test-lg-price';
let owner: MainDb;
let reader: MainDb;

/** Every site name off but these. */
const noted = (on: readonly string[]): Record<string, boolean> => Object.fromEntries(SITE_ENV.map((name) => [name, on.includes(name)]));

async function clear(): Promise<void> {
  await owner.jobRun.deleteMany({ where: { name: 'daily' } });
  // Any website price another file left would put the book in charge (files run one at a time).
  await owner.priceBook.deleteMany({ where: { OR: [{ channel: 'web' }, { id: OTHER_ID }] } });
}

const daily = (data: { readonly ok: boolean | null; readonly counts?: object }) =>
  owner.jobRun.create({ data: { name: 'daily', startedAt: new Date(STARTED), finishedAt: data.ok === null ? null : new Date(STARTED + 5000), ok: data.ok, ...(data.counts === undefined ? {} : { counts: data.counts }) } });

beforeAll(() => {
  owner = createMainDb(mainUrl);
  reader = createMainDb(readOnlyAs(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await clear();
  await owner.$disconnect();
  await reader.$disconnect();
});

beforeEach(clear);

describe('the panel’s own part of the view (step 94h5a)', () => {
  it('takes the panel’s names from the env given, and names what it never holds and the zone', async () => {
    const view = await settingsView(reader, { ADMIN_DATABASE_URL: 'postgres://x', R2_BUCKET: '' });
    const set = view.panel.filter((line) => line.set).map((line) => line.name);
    expect(set).toStrictEqual(['ADMIN_DATABASE_URL']);
    expect(view.panel.map((line) => line.name)).toContain('R2_BUCKET');
    expect(view.forbidden).toStrictEqual([...FORBIDDEN_ENV]);
    // The reports' setting as given; Cairo and Sunday when none is (step 94h5b).
    expect(view.reports).toStrictEqual({ zone: 'Africa/Cairo', weekStart: 0 });
    expect((await settingsView(reader, {}, { zone: 'Asia/Dubai', weekStart: 1 })).reports).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 1 });
  });
});

describe('the website’s env names, as its daily job noted them (step 94h5a)', () => {
  it('reads the last good run’s names in SITE_ENV’s order, with its start; a name it lacks is not noted', async () => {
    const { DATABASE_URL: _left, ...env } = noted(['CRON_SECRET', 'LABLO_STORE_WEBOS']);
    await daily({ ok: true, counts: { codesExpired: 0, env: { ...env, NOT_A_SITE_NAME: true, LABLO_WEB_PRICES: 'yes' } } });
    const view = await settingsView(reader, {});
    expect(view.site?.at).toBe(STARTED);
    expect(view.site?.names.map((line) => line.name)).toStrictEqual([...SITE_ENV]);
    const set = Object.fromEntries((view.site?.names ?? []).map((line) => [line.name, line.set]));
    expect(set).toStrictEqual({ ...noted(['CRON_SECRET', 'LABLO_STORE_WEBOS']), DATABASE_URL: null, LABLO_WEB_PRICES: null });
    expect(view.switches).toStrictEqual({ sale: 'unknown', storeTizen: 'off', storeWebos: 'on', storeAndroid: 'off' });
  });

  it('notes none with no run, a run going, a failed run, or a good run from before the names were noted', async () => {
    expect((await settingsView(reader, {})).site).toBeNull();
    await daily({ ok: null });
    expect((await settingsView(reader, {})).site).toBeNull();
    await owner.jobRun.update({ where: { name: 'daily' }, data: { ok: false, finishedAt: new Date(STARTED + 5000), error: 'DB_GONE' } });
    expect((await settingsView(reader, {})).site).toBeNull();
    // A failed run's counts are never read, even if a row held some (job-run.ts clears them at the start).
    await owner.jobRun.update({ where: { name: 'daily' }, data: { counts: { env: noted(['CRON_SECRET']) } } });
    expect((await settingsView(reader, {})).site).toBeNull();
    await owner.jobRun.update({ where: { name: 'daily' }, data: { ok: true, error: null, counts: { codesExpired: 0 } } });
    const view = await settingsView(reader, {});
    expect(view.site).toBeNull();
    expect(view.switches).toStrictEqual({ sale: 'unknown', storeTizen: 'unknown', storeWebos: 'unknown', storeAndroid: 'unknown' });
  });

  it('says the sale follows LABLO_WEB_PRICES until the price book has a website price, then the book', async () => {
    await daily({ ok: true, counts: { env: noted(['LABLO_WEB_PRICES']) } });
    expect((await settingsView(reader, {})).switches.sale).toBe('on');
    await owner.jobRun.update({ where: { name: 'daily' }, data: { counts: { env: noted([]) } } });
    expect((await settingsView(reader, {})).switches.sale).toBe('off');
    // A store's price is no website price: the book is not in charge yet.
    await owner.priceBook.create({ data: { id: OTHER_ID, product: 'one', channel: 'lg', country: '*', currency: 'USD', amount: '12.99', usd: '12.99', validFrom: new Date(STARTED) } });
    expect((await settingsView(reader, {})).switches.sale).toBe('off');
    await owner.priceBook.create({ data: { id: PRICE_ID, product: 'one', channel: 'web', country: '*', currency: 'USD', amount: '12.99', usd: '12.99', validFrom: new Date(STARTED) } });
    expect((await settingsView(reader, {})).switches.sale).toBe('book');
  });
});
