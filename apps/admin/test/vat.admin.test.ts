import type { MainDb, VatRow } from '@lablo/web/admin';
import { createMainDb, VAT_ALL, vatFacts, vatFromRows, vatPeriodOf } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { GET as vatRoute } from '../src/app/vat/csv/route';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { vatCsv } from '../src/server/vat-export';
import { asRole, RUNTIME_ROLE } from './admin-db';

/**
 * The VAT export (RELAY step 94f5): the period picked, the lines from the daily totals (pure), the
 * totals read as `lablo_admin` from finished days only, and the CSV route through the one wrapper,
 * audited. The seeds sit in 2034, a year no other admin file writes totals for.
 */

const request = vi.hoisted(() => ({ origin: null as string | null, cookies: new Map<string, string>() }));
const live = vi.hoisted(() => ({ deps: null as unknown, main: null as unknown }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(request.origin === null ? {} : { origin: request.origin })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = request.cookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: () => undefined,
    }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`);
  },
}));
vi.mock('../src/server/live', () => ({ panelDeps: () => live.deps }));
vi.mock('../src/server/desk', async (importOriginal) => ({ ...(await importOriginal<typeof DeskModule>()), panelMainDb: () => live.main }));

const adminUrl = inject('adminDatabaseUrl');
const mainUrl = inject('mainDatabaseUrl');
let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
let panel: MainDb;
let mark = 0n;
let cookie = '';

/** 10 August 2034, noon in Cairo: the second quarter is over. */
const START = Date.UTC(2034, 7, 10, 9, 0);
let clock = START;
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };

beforeAll(async () => {
  adminOwner = new pg.Client({ connectionString: adminUrl });
  await adminOwner.connect();
  pool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = { db, totpKey: new Uint8Array(32), site: SITE, alert: () => Promise.resolve(), now: () => clock };
  owner = createMainDb(mainUrl);
  panel = createMainDb(asRole(mainUrl));
});

const clear = () => owner.$executeRaw`DELETE FROM "DailyStat" WHERE "day" >= '2034-01-01'::date AND "day" < '2035-01-01'::date`;

afterAll(async () => {
  await clear();
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await panel.$disconnect();
});

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  request.origin = SITE.origin;
  await clear();
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

afterEach(() => {
  request.cookies.clear();
});

async function auditRows(): Promise<{ action: string; outcome: string; reason: string | null; target: string | null; after: unknown; sessionHash: string | null }[]> {
  const { rows } = await adminOwner.query('SELECT "action", "outcome", "reason", "target", "after", "sessionHash" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "id"', [mark.toString()]);
  return rows;
}

const row = (metric: string, key: string, count: number, sum: string | null): VatRow => ({ metric, key, count, sum });

describe('the VAT export (RELAY step 94f5)', () => {
  it('picks a month or the quarter holding it, in Cairo days; the last whole month when asked for none or a wrong one', () => {
    expect(vatPeriodOf({}, START)).toStrictEqual({ kind: 'month', label: '2034-07', from: '2034-07-01', to: '2034-07-31' });
    expect(vatPeriodOf({ period: 'month', month: '2034-02' }, START)).toStrictEqual({ kind: 'month', label: '2034-02', from: '2034-02-01', to: '2034-02-28' });
    expect(vatPeriodOf({ period: 'quarter', month: '2034-05' }, START)).toStrictEqual({ kind: 'quarter', label: '2034-Q2', from: '2034-04-01', to: '2034-06-30' });
    expect(vatPeriodOf({ period: 'quarter', month: '2034-12' }, START)).toStrictEqual({ kind: 'quarter', label: '2034-Q4', from: '2034-10-01', to: '2034-12-31' });
    expect(vatPeriodOf({ period: 'quarter', month: '2034-01' }, START)).toStrictEqual({ kind: 'quarter', label: '2034-Q1', from: '2034-01-01', to: '2034-03-31' });
    expect(vatPeriodOf({ period: 'year', month: '2034-13' }, START)).toStrictEqual({ kind: 'month', label: '2034-07', from: '2034-07-01', to: '2034-07-31' });
    expect(vatPeriodOf({ period: 'quarter', month: ['2034-05'] }, START)).toStrictEqual({ kind: 'quarter', label: '2034-Q3', from: '2034-07-01', to: '2034-09-30' });
    // 22:30 UTC on 31 January is 1 February in Cairo: January is the last whole month.
    expect(vatPeriodOf({}, Date.UTC(2034, 0, 31, 22, 30)).label).toBe('2034-01');
    expect(vatPeriodOf({}, Date.UTC(2034, 0, 31, 21, 30)).label).toBe('2033-12');
  });

  it('makes a line per country, channel, product and currency; the dollars on it when those sold in one currency, else on an `(all)` line', () => {
    const lines = vatFromRows([
      row('sales', 'web|one|SA|SAR', 2, '99.80'),
      row('refunds', 'web|one|SA|SAR', 1, '49.90'),
      row('sales.usd', 'web|one|SA', 2, '26.60'),
      row('refunds.usd', 'web|one|SA', 1, '13.30'),
      row('sales', 'samsung|home|AE|USD', 1, '24.99'),
      row('sales', 'samsung|home|AE|AED', 1, '91.99'),
      row('sales.usd', 'samsung|home|AE', 2, '49.98'),
      // A refund alone in the period (its sale was earlier): its line still comes, with nothing sold.
      row('refunds', 'lg|one|US|USD', 1, '12.99'),
      row('refunds.usd', 'lg|one|US', 1, '12.99'),
      // A currency with three decimals keeps its thousandths (step 94f6), a negative net too.
      row('sales', 'web|home|KW|KWD', 2, '15.750'),
      row('refunds', 'web|home|KW|KWD', 1, '7.875'),
      row('sales.usd', 'web|home|KW', 2, '51.30'),
      row('refunds', 'lg|one|KW|KWD', 1, '3.250'),
    ]);
    const blank = { sales: null, gross: null, refunds: null, refunded: null, net: null };
    const noUsd = { usdGross: null, usdRefunded: null, usdNet: null };
    expect(lines).toStrictEqual([
      { country: 'AE', channel: 'samsung', product: 'home', currency: 'AED', sales: 1, gross: '91.99', refunds: 0, refunded: '0.00', net: '91.99', ...noUsd },
      { country: 'AE', channel: 'samsung', product: 'home', currency: 'USD', sales: 1, gross: '24.99', refunds: 0, refunded: '0.00', net: '24.99', ...noUsd },
      { country: 'AE', channel: 'samsung', product: 'home', currency: VAT_ALL, ...blank, usdGross: '49.98', usdRefunded: '0.00', usdNet: '49.98' },
      { country: 'KW', channel: 'lg', product: 'one', currency: 'KWD', sales: 0, gross: '0.000', refunds: 1, refunded: '3.250', net: '-3.250', usdGross: '0.00', usdRefunded: '0.00', usdNet: '0.00' },
      { country: 'KW', channel: 'web', product: 'home', currency: 'KWD', sales: 2, gross: '15.750', refunds: 1, refunded: '7.875', net: '7.875', usdGross: '51.30', usdRefunded: '0.00', usdNet: '51.30' },
      { country: 'SA', channel: 'web', product: 'one', currency: 'SAR', sales: 2, gross: '99.80', refunds: 1, refunded: '49.90', net: '49.90', usdGross: '26.60', usdRefunded: '13.30', usdNet: '13.30' },
      { country: 'US', channel: 'lg', product: 'one', currency: 'USD', sales: 0, gross: '0.00', refunds: 1, refunded: '12.99', net: '-12.99', usdGross: '0.00', usdRefunded: '12.99', usdNet: '-12.99' },
    ]);
    expect(vatFromRows([])).toStrictEqual([]);
  });

  it('writes the CSV with the period first, empty cells where a line has nothing, a formula sign in the key made text, and a negative net a number', () => {
    const period = vatPeriodOf({ period: 'quarter', month: '2034-05' }, START);
    const lines = vatFromRows([
      row('sales', 'web|=SUM(A1)|SA|SAR', 1, '49.90'),
      row('sales.usd', 'web|=SUM(A1)|SA', 1, '13.30'),
      row('sales', 'web|one|EG|EGP', 1, '199.00'),
      row('sales', 'web|one|EG|USD', 1, '3.99'),
      row('sales.usd', 'web|one|EG', 2, '7.98'),
      row('refunds', 'lg|one|US|USD', 1, '12.99'),
      row('refunds.usd', 'lg|one|US', 1, '12.99'),
    ]);
    expect(vatCsv({ period, lines }).split('\r\n')).toStrictEqual([
      'period,country,channel,product,currency,sales,gross,refunds,refunded,net,usd_gross,usd_refunded,usd_net',
      '2034-Q2,EG,web,one,EGP,1,199.00,0,0.00,199.00,,,',
      '2034-Q2,EG,web,one,USD,1,3.99,0,0.00,3.99,,,',
      '2034-Q2,EG,web,one,(all),,,,,,7.98,0.00,7.98',
      "2034-Q2,SA,web,'=SUM(A1),SAR,1,49.90,0,0.00,49.90,13.30,0.00,13.30",
      '2034-Q2,US,lg,one,USD,0,0.00,1,12.99,-12.99,0.00,12.99,-12.99',
      '',
    ]);
  });

  it('sums only the days the daily job finished; a day with totals but no `day.done` is left out and counted missing, with the days still to come', async () => {
    const stat = (day: string, metric: string, key: string, count: number, sum: string | null = null) => ({ day: new Date(`${day}T00:00:00Z`), metric, key, count, sum });
    await owner.dailyStat.createMany({
      data: [
        stat('2034-04-10', 'day.done', '', 4),
        stat('2034-04-10', 'sales', 'web|one|SA|SAR', 1, '49.90'),
        stat('2034-04-10', 'sales.usd', 'web|one|SA', 1, '13.30'),
        stat('2034-04-10', 'trials', 'tizen|SA', 9),
        stat('2034-05-20', 'day.done', '', 4),
        stat('2034-05-20', 'sales', 'web|one|SA|SAR', 2, '99.80'),
        stat('2034-05-20', 'sales.usd', 'web|one|SA', 2, '26.60'),
        // The April sale refunded on its own day.
        stat('2034-06-01', 'day.done', '', 2),
        stat('2034-06-01', 'refunds', 'web|one|SA|SAR', 1, '49.90'),
        stat('2034-06-01', 'refunds.usd', 'web|one|SA', 1, '13.30'),
        // A day the job never marked done, and a day of the next quarter.
        stat('2034-05-21', 'sales', 'web|one|SA|SAR', 5, '249.50'),
        stat('2034-07-01', 'day.done', '', 1),
        stat('2034-07-01', 'sales', 'web|one|SA|SAR', 7, '349.30'),
      ],
    });
    const facts = await vatFacts(panel, vatPeriodOf({ period: 'quarter', month: '2034-04' }, START), START);
    expect(facts.lines).toStrictEqual([
      { country: 'SA', channel: 'web', product: 'one', currency: 'SAR', sales: 3, gross: '149.70', refunds: 1, refunded: '49.90', net: '99.80', usdGross: '39.90', usdRefunded: '13.30', usdNet: '26.60' },
    ]);
    expect(facts.days.stored).toBe(3);
    expect(facts.days.missing).toHaveLength(91 - 3);
    expect([facts.days.missing[0], facts.days.missing.at(-1), facts.days.missing.includes('2034-05-21'), facts.days.toCome]).toStrictEqual(['2034-04-01', '2034-06-30', true, 0]);
    // Inside the third quarter on 1 July: today's totals are never read, even marked done, and all 92 days are to come.
    const now = Date.UTC(2034, 6, 1, 12, 0);
    const third = await vatFacts(panel, vatPeriodOf({ period: 'quarter', month: '2034-07' }, now), now);
    expect([third.lines, third.days]).toStrictEqual([[], { stored: 0, missing: [], toCome: 92 }]);
  });

  it('downloads the CSV through the wrapper, audited with the period and its counts; refused without a fresh step-up (403) or a session (401)', async () => {
    await owner.dailyStat.createMany({
      data: [
        { day: new Date('2034-07-03T00:00:00Z'), metric: 'day.done', key: '', count: 2 },
        { day: new Date('2034-07-03T00:00:00Z'), metric: 'sales', key: 'samsung|home|AE|AED', count: 1, sum: '91.99' },
        { day: new Date('2034-07-03T00:00:00Z'), metric: 'sales.usd', key: 'samsung|home|AE', count: 1, sum: '25.05' },
      ],
    });
    const get = () => vatRoute(new Request(`${SITE.origin}/vat/csv?period=month&month=2034-07`, { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } }));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="lablo-vat-2034-07.csv"');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.text()).split('\r\n')).toStrictEqual([
      'period,country,channel,product,currency,sales,gross,refunds,refunded,net,usd_gross,usd_refunded,usd_net',
      '2034-07,AE,samsung,home,AED,1,91.99,0,0.00,91.99,25.05,0.00,25.05',
      '',
    ]);
    const audit = await auditRows();
    expect(audit.map((entry) => `${entry.action} ${entry.outcome} ${entry.target}`)).toStrictEqual(['vat.csv start vat 2034-07', 'vat.csv ok vat 2034-07']);
    expect(audit[1]?.after).toStrictEqual({ lines: 1, days: 1, missing: 30 });
    expect(audit[1]?.sessionHash).toBe(secretHash(cookie));

    mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
    clock += STEP_UP_MS;
    const stale = await get();
    expect(stale.status).toBe(403);
    expect(JSON.parse(await stale.text())).toStrictEqual({ ok: false, refused: 'stepup' });
    expect((await auditRows()).map((entry) => `${entry.action} ${entry.outcome} ${entry.reason}`)).toStrictEqual(['vat.csv refused stepup']);
    cookie = 'not-a-session';
    request.cookies.set(SESSION_COOKIE, cookie);
    expect((await get()).status).toBe(401);
  });
});
