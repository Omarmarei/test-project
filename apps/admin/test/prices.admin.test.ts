import type { MainDb, PortalTaskListed } from '@lablo/web/admin';
import { cairoDayAfterMonths, cairoText, cairoTime, CountChanged, createMainDb, portalDoneIn, portalDoneScope, portalTasks } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { asRole, RUNTIME_ROLE } from './admin-db';

/**
 * The price book in the panel (RELAY step 94e2) through the actions and the one wrapper, against
 * both real databases (as batches.admin.test.ts): the main one as `lablo_admin`, inside migration
 * `20261213130000_price_book`'s grants. Only this file writes the price tables.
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
/** The main database as its owner (seeds, and the changes made behind a preview's back). */
let owner: MainDb;
/** The main database as the panel's role. */
let panel: MainDb;
let mark = 0n;
let cookie = '';

/** 13 December 2026, 11:00 in Cairo (UTC+2 in winter). */
const START = Date.UTC(2026, 11, 13, 9, 0, 0);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let clock = START;
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const REASON = 'Prices for the launch';
/** A new price's form: the website's One at US$12.99 for every country, from now, open. */
const FORM = { product: 'one', channel: 'web', country: 'US', currency: 'USD', amount: '12.99', usd: '', from: '', to: '', note: '' };
type Form = Partial<typeof FORM>;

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

afterAll(async () => {
  await wipe();
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await panel.$disconnect();
});

/** The price tables as the migration leaves them: no prices or floors, Egypt QR-only. */
async function wipe(): Promise<void> {
  await owner.portalTask.deleteMany({});
  await owner.priceBook.deleteMany({});
  await owner.priceFloor.deleteMany({});
  await owner.priceCountry.deleteMany({ where: { country: { not: 'EG' } } });
  await owner.priceCountry.upsert({ where: { country: 'EG' }, create: { country: 'EG', qrOnly: true }, update: { lock: false, qrOnly: true } });
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  request.origin = SITE.origin;
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('DATABASE_URL', mainUrl);
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await wipe();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

interface AuditRow {
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  before: unknown;
  after: unknown;
  sessionHash: string | null;
}
async function auditRows(): Promise<AuditRow[]> {
  const { rows } = await adminOwner.query<AuditRow>('SELECT "action", "outcome", "reason", "target", "before", "after", "sessionHash" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"', [
    mark.toString(),
  ]);
  return rows;
}

/** The book's rows, oldest start first, as `country product channel amount currency usd from→to`. */
async function book(): Promise<string[]> {
  const rows = await owner.priceBook.findMany({ orderBy: [{ validFrom: 'asc' }, { country: 'asc' }, { product: 'asc' }, { channel: 'asc' }] });
  const at = (date: Date | null): string => (date === null ? 'open' : date.toISOString().slice(0, 16));
  return rows.map((row) => `${row.country} ${row.product} ${row.channel} ${row.amount} ${row.currency} ${Number(String(row.usd)).toFixed(2)} ${at(row.validFrom)}→${at(row.validTo)}`);
}

/** A new price written through the preview and the do. */
async function priced(form: Form = {}): Promise<unknown> {
  const target = { ...FORM, ...form };
  const preview = await actions.priceChangePreviewAction({ target });
  if (typeof preview !== 'object' || preview === null || !('ok' in preview) || !preview.ok) return preview;
  return actions.priceChangeAction({ target, counts: preview.counts, reason: REASON });
}

/** A row's id by its country, product, channel and start. */
async function idOf(country: string, product: string, channel: string, from: number = START): Promise<string> {
  const row = await owner.priceBook.findFirst({ where: { country, product, channel, validFrom: new Date(from) }, select: { id: true } });
  if (row === null) throw new Error(`no row ${country} ${product} ${channel}`);
  return row.id;
}

/** A Cairo `datetime-local` value `ms` after START. */
const cairoField = (ms: number): string => cairoText(START + ms).slice(0, 16).replace(' ', 'T');

describe('Cairo time (review line 11)', () => {
  it('reads a datetime-local field as Cairo time, summer and winter, and shows an instant the same way', () => {
    expect(cairoTime('2027-01-10T12:00')).toBe(Date.UTC(2027, 0, 10, 10, 0));
    // Egypt keeps summer time since 2023 (UTC+3 from the last Friday of April to the last Thursday of October).
    expect(cairoTime('2027-07-10T12:00')).toBe(Date.UTC(2027, 6, 10, 9, 0));
    expect(cairoText(Date.UTC(2027, 6, 10, 9, 0))).toBe('2027-07-10 12:00 Cairo');
    expect(cairoText(new Date(START))).toBe('2026-12-13 11:00 Cairo');
    for (const bad of ['2027-02-30T12:00', '2027-01-10T24:00', '2027-01-10 12:00', '2027-01-10', '']) expect(cairoTime(bad), bad).toBeNull();
  });
});

describe('a new price (step 94e2)', () => {
  it('writes the book’s first website price as lablo_admin: the preview’s counts and warnings, then the row and its audit', async () => {
    const target = { ...FORM, note: 'launch' };
    expect(await actions.priceChangePreviewAction({ target })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 0 }, alone: [], notes: { firstWeb: 1, opensSale: 1 } });
    expect(await actions.priceChangeAction({ target, counts: { closed: 0, added: 1, tasks: 0 }, reason: REASON })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 0 }, alone: [] });
    expect(await book()).toStrictEqual(['US one web 12.99 USD 12.99 2026-12-13T09:00→open']);
    const id = await idOf('US', 'one', 'web');
    const audit = await auditRows();
    expect(audit.map((row) => `${row.action} ${row.outcome} ${row.target}`)).toStrictEqual([`price.change start price ${id} one web US 12.99 USD (US$12.99)`, `price.change ok price ${id} one web US 12.99 USD (US$12.99)`]);
    expect(audit[1]).toMatchObject({ reason: REASON, sessionHash: secretHash(cookie), before: { counts: { closed: 0, added: 1, tasks: 0 } }, after: { counts: { closed: 0, added: 1, tasks: 0 } } });
    // A second website price warns of neither: the book is in charge and a website price is live.
    expect(await actions.priceChangePreviewAction({ target: { ...FORM, product: 'home', amount: '24.99' } })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 0 }, alone: [], notes: {} });
    // A store price says nothing of the website's sale (and makes a portal task, step 94e3).
    await owner.priceBook.deleteMany({});
    expect(await actions.priceChangePreviewAction({ target: { ...FORM, channel: 'lg' } })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 1 }, alone: [], notes: {} });
  });

  it('closes the live price at a new one’s start, returns after a price test, and refuses a scheduled price inside a period', async () => {
    await priced();
    // A new price from tomorrow 11:00 Cairo: today's closes there.
    expect(await priced({ amount: '14.99', from: cairoField(DAY) })).toStrictEqual({ ok: true, counts: { closed: 1, added: 1, tasks: 0 }, alone: [] });
    // A week's test at 9.99 from the day after: 14.99 closes at its start and comes back at its end.
    expect(await priced({ amount: '9.99', from: cairoField(2 * DAY), to: cairoField(9 * DAY), note: 'test' })).toStrictEqual({ ok: true, counts: { closed: 1, added: 2, tasks: 0 }, alone: [] });
    expect(await book()).toStrictEqual([
      'US one web 12.99 USD 12.99 2026-12-13T09:00→2026-12-14T09:00',
      'US one web 14.99 USD 14.99 2026-12-14T09:00→2026-12-15T09:00',
      'US one web 9.99 USD 9.99 2026-12-15T09:00→2026-12-22T09:00',
      'US one web 14.99 USD 14.99 2026-12-22T09:00→open',
    ]);
    // A period that would hold the scheduled ones: cancel them first.
    expect(await priced({ amount: '11.99', from: cairoField(HOUR), to: cairoField(3 * DAY) })).toStrictEqual({ ok: false, reason: 'overlap' });
    expect(await priced({ amount: '11.99', from: cairoField(HOUR) })).toStrictEqual({ ok: false, reason: 'overlap' });
    // A start that has passed, or an end not after the start.
    expect(await priced({ from: cairoField(-HOUR) })).toStrictEqual({ ok: false, reason: 'past-date' });
    expect(await priced({ from: cairoField(30 * DAY), to: cairoField(30 * DAY) })).toStrictEqual({ ok: false, reason: 'past-date' });
    expect(await book()).toHaveLength(4);
  });

  it('writes nothing when the live price changed after the preview, and audits the refusal', async () => {
    await priced();
    const target = { ...FORM, amount: '14.99', from: cairoField(DAY) };
    expect(await actions.priceChangePreviewAction({ target })).toMatchObject({ ok: true, counts: { closed: 1, added: 1, tasks: 0 } });
    // Behind the preview's back the live price is ended.
    await owner.priceBook.updateMany({ data: { validTo: new Date(START + HOUR) } });
    mark = BigInt((await adminOwner.query<{ id: string }>('SELECT max("id")::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
    expect(await actions.priceChangeAction({ target, counts: { closed: 1, added: 1, tasks: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await book()).toStrictEqual(['US one web 12.99 USD 12.99 2026-12-13T09:00→2026-12-13T10:00']);
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome}`)).toStrictEqual(['price.change start', 'price.change refused']);
    expect((await auditRows())[1]?.after).toStrictEqual({ changed: 'closed', expected: 1, found: 0 });
  });

  it('refuses a form out of shape', async () => {
    for (const change of [{ product: 'pass' }, { channel: 'roku' }, { country: 'sa' }, { country: '*' }, { country: 'SAU' }, { currency: 'usd' }, { amount: '12.9' }, { amount: '0.00' }, { amount: '1234567.00' }, { usd: '13.99' }, { currency: 'SAR', amount: '49.00', usd: '' }, { from: '2026-12-14 11:00' }, { to: 'soon' }, { note: 'n'.repeat(201) }]) {
      expect(await actions.priceChangePreviewAction({ target: { ...FORM, ...change } }), JSON.stringify(change)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.priceChangePreviewAction({ target: { ...FORM, usd: '12.99', note: 'n'.repeat(200) } })).toMatchObject({ ok: true });
    expect(await actions.priceChangePreviewAction({ target: { ...FORM, country: 'SA', currency: 'SAR', amount: '49.00', usd: '13.07' } })).toMatchObject({ ok: true });
    expect(await book()).toStrictEqual([]);
  });

  it('keeps one currency per channel and country, and a website Upgrade beside a One or Home', async () => {
    await priced({ country: 'SA', currency: 'SAR', amount: '49.00', usd: '13.07' });
    expect(await priced({ country: 'SA', product: 'home', currency: 'USD', amount: '24.99' })).toStrictEqual({ ok: false, reason: 'two-currencies' });
    // Another channel, or the same product's next price, may change the currency.
    expect(await priced({ country: 'SA', product: 'home', channel: 'lg', currency: 'USD', amount: '24.99' })).toMatchObject({ ok: true });
    expect(await priced({ country: 'SA', currency: 'USD', amount: '12.99', from: cairoField(DAY) })).toMatchObject({ ok: true });
    // An Upgrade needs a live One or Home of its country at its start (the website only).
    expect(await priced({ country: 'AE', product: 'upgrade', currency: 'AED', amount: '30.00', usd: '8.17' })).toStrictEqual({ ok: false, reason: 'no-base' });
    expect(await priced({ country: 'AE', product: 'upgrade', channel: 'lg', currency: 'AED', amount: '30.00', usd: '8.17' })).toMatchObject({ ok: true });
    await priced({ country: 'AE', currency: 'AED', amount: '45.00', usd: '12.25' });
    expect(await priced({ country: 'AE', product: 'upgrade', currency: 'AED', amount: '30.00', usd: '8.17' })).toMatchObject({ ok: true });
    // Ending the One would leave the Upgrade alone.
    expect(await actions.priceEndPreviewAction({ target: { id: await idOf('AE', 'one', 'web') } })).toStrictEqual({ ok: false, reason: 'no-base' });
  });
});

describe('end or cancel a price (step 94e2)', () => {
  it('ends a live price now and cancels a scheduled one, warns when the sale ends, then says it has ended', async () => {
    await priced();
    await priced({ amount: '14.99', from: cairoField(DAY) });
    const scheduled = await idOf('US', 'one', 'web', START + DAY);
    expect(await actions.priceEndPreviewAction({ target: { id: scheduled } })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [], notes: {} });
    expect(await actions.priceEndAction({ target: { id: scheduled }, counts: { prices: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [] });
    const first = await idOf('US', 'one', 'web');
    // A minute later (the step-up holds 5 minutes): the live price ends now.
    clock += 60_000;
    expect(await actions.priceEndPreviewAction({ target: { id: first } })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [], notes: { endsSale: 1 } });
    expect(await actions.priceEndAction({ target: { id: first }, counts: { prices: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [] });
    expect(await book()).toStrictEqual(['US one web 12.99 USD 12.99 2026-12-13T09:00→2026-12-13T09:01', 'US one web 14.99 USD 14.99 2026-12-14T09:00→2026-12-14T09:00']);
    expect((await auditRows()).filter((row) => row.action === 'price.end').map((row) => `${row.outcome} ${row.target}`)).toStrictEqual([`start price ${scheduled} one web US`, `ok price ${scheduled} one web US`, `start price ${first} one web US`, `ok price ${first} one web US`]);
    for (const id of [first, scheduled]) expect(await actions.priceEndPreviewAction({ target: { id } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.priceEndPreviewAction({ target: { id: 'n'.repeat(22) } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.priceEndPreviewAction({ target: { id: 'not an id' } })).toStrictEqual({ ok: false, reason: 'bad-input' });
  });
});

describe('the floors (step 94e2, review line 3)', () => {
  /** A floor written through the preview and the do. */
  async function floored(product: string, usd: string): Promise<unknown> {
    const preview = await actions.priceFloorPreviewAction({ target: { product, usd } });
    if (typeof preview !== 'object' || preview === null || !('ok' in preview) || !preview.ok) return preview;
    return actions.priceFloorAction({ target: { product, usd }, counts: preview.counts, reason: REASON });
  }
  const floors = async (): Promise<string[]> => (await owner.priceFloor.findMany({ orderBy: { product: 'asc' } })).map((row) => `${row.product} ${Number(String(row.usd)).toFixed(2)}`);

  it('refuses a floor under US$0.30, above two-thirds of the lowest website or LG price, or raised with no live LG price', async () => {
    expect(await floored('one', '0.29')).toStrictEqual({ ok: false, reason: 'floor-low' });
    // Lowering the built-in US$3 needs no LG price; it is then written.
    expect(await floored('one', '0.30')).toStrictEqual({ ok: true, counts: { floors: 1 }, alone: [] });
    expect(await floored('one', '0.30')).toStrictEqual({ ok: false, reason: 'already' });
    // Raising needs a live LG price of the product (a scheduled one doesn't count).
    expect(await floored('one', '4.00')).toStrictEqual({ ok: false, reason: 'no-lg' });
    await priced({ channel: 'lg', amount: '15.00', from: cairoField(DAY) });
    expect(await floored('one', '4.00')).toStrictEqual({ ok: false, reason: 'no-lg' });
    await priced({ channel: 'lg', country: 'SA', currency: 'SAR', amount: '60.00', usd: '16.00' });
    // Two-thirds of the lowest live or scheduled US dollars (15.00, the scheduled LG row): 10.00 fits, 10.01 doesn't.
    // Compared as numbers: '10.01' is over '9.00' though it sorts under it as text.
    expect(await floored('one', '10.01')).toStrictEqual({ ok: false, reason: 'floor-high' });
    expect(await floored('one', '10.00')).toStrictEqual({ ok: true, counts: { floors: 1 }, alone: [] });
    // A website price counts too; a Samsung price doesn't.
    await priced({ channel: 'samsung', amount: '3.00' });
    expect(await floored('one', '9.00')).toMatchObject({ ok: true });
    expect(await floors()).toStrictEqual(['one 9.00']);
    expect((await auditRows()).filter((row) => row.action === 'price.floor' && row.outcome === 'ok').map((row) => row.target)).toStrictEqual(['floor one US$3.00 to US$0.30', 'floor one US$0.30 to US$10.00', 'floor one US$10.00 to US$9.00']);
  });

  it('refuses a website or LG price its floor doesn’t fit, the built-in floor while the table has none', async () => {
    // One's built-in floor is US$3: a price needs at least US$4.50.
    expect(await priced({ amount: '4.49' })).toStrictEqual({ ok: false, reason: 'under-floor' });
    expect(await priced({ channel: 'lg', amount: '4.49' })).toStrictEqual({ ok: false, reason: 'under-floor' });
    expect(await priced({ channel: 'samsung', amount: '4.49' })).toMatchObject({ ok: true });
    expect(await priced({ country: 'EG', currency: 'EGP', amount: '200.00', usd: '4.49' })).toStrictEqual({ ok: false, reason: 'under-floor' });
    expect(await priced({ amount: '4.50' })).toMatchObject({ ok: true });
    // A floor set in the book: 2.00 lets a US$3.00 Home in (the built-in 5.00 wouldn't).
    expect(await priced({ product: 'home', amount: '3.00' })).toStrictEqual({ ok: false, reason: 'under-floor' });
    expect(await floored('home', '2.00')).toMatchObject({ ok: true });
    expect(await priced({ product: 'home', amount: '3.00' })).toMatchObject({ ok: true });
  });

  it('refuses a floor out of shape', async () => {
    for (const target of [{ product: 'pass', usd: '1.00' }, { product: 'one', usd: '1' }, { product: 'one', usd: 1 }, { product: 'one' }]) {
      expect(await actions.priceFloorPreviewAction({ target }), JSON.stringify(target)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
  });
});

describe('a country’s rules (step 94e2)', () => {
  it('sets a country’s lock and QR-only rules, then says they are those already', async () => {
    const target = { country: 'SA', lock: true, qrOnly: false };
    expect(await actions.priceCountryPreviewAction({ target })).toStrictEqual({ ok: true, counts: { countries: 1 }, alone: [] });
    expect(await actions.priceCountryAction({ target, counts: { countries: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { countries: 1 }, alone: [] });
    expect(await actions.priceCountryPreviewAction({ target })).toStrictEqual({ ok: false, reason: 'already' });
    // Egypt's QR-only rule cleared.
    expect(await actions.priceCountryAction({ target: { country: 'EG', lock: false, qrOnly: false }, counts: { countries: 1 }, reason: REASON })).toMatchObject({ ok: true });
    expect((await owner.priceCountry.findMany({ orderBy: { country: 'asc' } })).map((row) => `${row.country} ${row.lock} ${row.qrOnly} ${row.updatedAt.getTime() === START}`)).toStrictEqual(['EG false false true', 'SA true false true']);
    // A country without a row has neither rule.
    expect(await actions.priceCountryPreviewAction({ target: { country: 'AE', lock: false, qrOnly: false } })).toStrictEqual({ ok: false, reason: 'already' });
    for (const bad of [{ country: '*', lock: true, qrOnly: false }, { country: 'SA', lock: 'yes', qrOnly: false }, { country: 'SA', lock: true }]) {
      expect(await actions.priceCountryPreviewAction({ target: bad }), JSON.stringify(bad)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect((await auditRows()).filter((row) => row.outcome === 'ok').map((row) => row.target)).toStrictEqual(['country SA lock true qrOnly false', 'country EG lock false qrOnly false']);
  });
});

describe('copy from LABLO_WEB_PRICES (step 94e2)', () => {
  const VALUE = JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, SA: { currency: 'SAR', one: '49.00', home: '94.00', lock: true }, EG: { currency: 'EGP', one: '299.00', home: '499.00' } });

  it('copies the env’s prices live from now with their dollars and its countries’ rules, once', async () => {
    const target = { value: VALUE, rates: 'SAR=0.2667, EGP=0.0201' };
    expect(await actions.priceCopyPreviewAction({ target: { value: VALUE, rates: 'SAR=0.2667' } })).toStrictEqual({ ok: false, reason: 'no-rate' });
    expect(await actions.priceCopyPreviewAction({ target })).toStrictEqual({ ok: true, counts: { prices: 6, countries: 2 }, alone: [], notes: { firstWeb: 1, opensSale: 1 } });
    expect(await actions.priceCopyAction({ target, counts: { prices: 6, countries: 2 }, reason: REASON })).toStrictEqual({ ok: true, counts: { prices: 6, countries: 2 }, alone: [] });
    expect(await book()).toStrictEqual([
      'EG home web 499.00 EGP 10.03 2026-12-13T09:00→open',
      'EG one web 299.00 EGP 6.01 2026-12-13T09:00→open',
      'SA home web 94.00 SAR 25.07 2026-12-13T09:00→open',
      'SA one web 49.00 SAR 13.07 2026-12-13T09:00→open',
      'US home web 24.99 USD 24.99 2026-12-13T09:00→open',
      'US one web 12.99 USD 12.99 2026-12-13T09:00→open',
    ]);
    expect((await owner.priceCountry.findMany({ orderBy: { country: 'asc' } })).map((row) => `${row.country} ${row.lock} ${row.qrOnly}`)).toStrictEqual(['EG false true', 'SA true false']);
    expect(await actions.priceCopyPreviewAction({ target })).toStrictEqual({ ok: false, reason: 'already' });
  });

  it('refuses a malformed or empty value, bad rates, and a row its floor doesn’t fit', async () => {
    for (const target of [{ value: '{', rates: '' }, { value: '{}', rates: '' }, { value: VALUE, rates: 'SAR:0.27' }, { value: VALUE, rates: 'SAR=0' }, { value: 12, rates: '' }]) {
      expect(await actions.priceCopyPreviewAction({ target }), JSON.stringify(target)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.priceCopyPreviewAction({ target: { value: JSON.stringify({ US: { currency: 'USD', one: '4.00' } }), rates: '' } })).toStrictEqual({ ok: false, reason: 'under-floor' });
    expect(await book()).toStrictEqual([]);
  });
});

describe('the store portals (step 94e3)', () => {
  /** The tasks as `channel country product amount currency open|done`, by their price's start, then channel. */
  async function tasks(): Promise<string[]> {
    const rows = await owner.portalTask.findMany({ include: { price: true }, orderBy: [{ price: { validFrom: 'asc' } }, { channel: 'asc' }] });
    return rows.map((task) => {
      expect([task.channel, task.country, task.product, task.createdAt.getTime()]).toStrictEqual([task.price.channel, task.price.country, task.price.product, START]);
      return `${task.channel} ${task.country} ${task.product} ${task.price.amount} ${task.price.currency} ${task.doneAt === null ? 'open' : 'done'}`;
    });
  }
  /** A task's id by its price's channel, country and start. */
  async function taskOf(channel: string, country: string, from: number = START): Promise<string> {
    const task = await owner.portalTask.findFirst({ where: { channel, country, price: { validFrom: new Date(from) } }, select: { id: true } });
    if (task === null) throw new Error(`no task ${channel} ${country}`);
    return task.id;
  }
  /** A task ticked through the preview and the do. */
  async function ticked(id: string): Promise<unknown> {
    const preview = await actions.portalDonePreviewAction({ target: { id } });
    if (typeof preview !== 'object' || preview === null || !('ok' in preview) || !preview.ok) return preview;
    return actions.portalDoneAction({ target: { id }, counts: preview.counts, reason: REASON });
  }
  const notesOf = async (form: Form): Promise<unknown> => {
    const preview = await actions.priceChangePreviewAction({ target: { ...FORM, channel: 'samsung', ...form } });
    return typeof preview === 'object' && preview !== null && 'notes' in preview ? preview.notes : preview;
  };

  it('makes a task for each LG or Samsung row a price adds (a price test’s return too), none for the website’s, and checks the count', async () => {
    expect(await priced()).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 0 }, alone: [] });
    expect(await priced({ channel: 'lg', country: 'SA', currency: 'SAR', amount: '60.00', usd: '16.00' })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 1 }, alone: [] });
    expect(await priced({ channel: 'samsung' })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 1 }, alone: [] });
    // A week's Samsung test: its own row and the return to 12.99 after it, each set in the portal.
    expect(await priced({ channel: 'samsung', amount: '9.99', from: cairoField(DAY), to: cairoField(8 * DAY) })).toStrictEqual({ ok: true, counts: { closed: 1, added: 2, tasks: 2 }, alone: [] });
    expect(await tasks()).toStrictEqual(['lg SA one 60.00 SAR open', 'samsung US one 12.99 USD open', 'samsung US one 9.99 USD open', 'samsung US one 12.99 USD open']);
    // A do whose tasks count isn't the preview's writes nothing, and the audit says why.
    const target = { ...FORM, channel: 'lg', product: 'home', amount: '24.99' };
    expect(await actions.priceChangePreviewAction({ target })).toMatchObject({ ok: true, counts: { closed: 0, added: 1, tasks: 1 } });
    mark = BigInt((await adminOwner.query<{ id: string }>('SELECT max("id")::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
    expect(await actions.priceChangeAction({ target, counts: { closed: 0, added: 1, tasks: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect((await auditRows()).map((row) => row.outcome)).toStrictEqual(['start', 'refused']);
    expect((await auditRows())[1]?.after).toStrictEqual({ changed: 'tasks', expected: 0, found: 1 });
    expect(await owner.priceBook.count({ where: { product: 'home' } })).toBe(0);
    expect(await tasks()).toHaveLength(4);
  });

  it('lists the open tasks of prices live or scheduled, ticks one once with its audit, and refuses a stale tick', async () => {
    await priced({ channel: 'samsung', from: cairoField(DAY) });
    await priced({ channel: 'lg', country: 'SA', currency: 'SAR', amount: '60.00', usd: '16.00' });
    // A cancelled price's task and an ended one's leave the open list: nothing is left to set.
    await priced({ channel: 'lg', country: 'AE', currency: 'AED', amount: '60.00', usd: '16.34', from: cairoField(2 * DAY) });
    await priced({ channel: 'lg', country: 'EG', currency: 'EGP', amount: '700.00', usd: '14.07' });
    // AE's is cancelled (its end is its start, still ahead); a minute on, EG's ends (its end has passed).
    expect(await actions.priceEndAction({ target: { id: await idOf('AE', 'one', 'lg', START + 2 * DAY) }, counts: { prices: 1 }, reason: REASON })).toMatchObject({ ok: true });
    clock += 60_000;
    expect(await actions.priceEndAction({ target: { id: await idOf('EG', 'one', 'lg') }, counts: { prices: 1 }, reason: REASON })).toMatchObject({ ok: true });
    const sa = await taskOf('lg', 'SA');
    const samsung = await taskOf('samsung', 'US', START + DAY);
    const list = async (): Promise<{ open: string[]; done: string[] }> => {
      const found = await portalTasks(panel, clock);
      const line = (task: PortalTaskListed): string => `${task.channel} ${task.country} ${task.price.amount} ${task.price.usd} ${task.doneAt?.getTime() ?? 'open'} ${task.nextChange ?? '-'}`;
      return { open: found.open.map(line), done: found.done.map(line) };
    };
    // Oldest start first: SA's LG price is live now, Samsung's from tomorrow.
    expect(await list()).toStrictEqual({ open: ['lg SA 60.00 16.00 open -', 'samsung US 12.99 12.99 open -'], done: [] });
    expect(await actions.portalDonePreviewAction({ target: { id: sa } })).toStrictEqual({ ok: true, counts: { tasks: 1 }, alone: [] });
    expect(await ticked(sa)).toStrictEqual({ ok: true, counts: { tasks: 1 }, alone: [] });
    expect(await ticked(sa)).toStrictEqual({ ok: false, reason: 'already' });
    const saPrice = (await owner.portalTask.findUniqueOrThrow({ where: { id: sa } })).priceId;
    expect((await auditRows()).filter((row) => row.action === 'portal.done').map((row) => `${row.outcome} ${row.target}`)).toStrictEqual([`start portal task ${sa} lg SA one price ${saPrice}`, `ok portal task ${sa} lg SA one price ${saPrice}`]);
    // Ticked behind a preview's back: the do reads it ticked and writes nothing; ticked between the
    // do's read and its transaction, the transaction finds nothing open and throws.
    expect(await actions.portalDonePreviewAction({ target: { id: samsung } })).toMatchObject({ ok: true });
    const stale = await portalDoneScope(panel, samsung);
    await owner.portalTask.update({ where: { id: samsung }, data: { doneAt: new Date(START + HOUR) } });
    expect(await actions.portalDoneAction({ target: { id: samsung }, counts: { tasks: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'already' });
    if (stale === null || stale === 'already') throw new Error('the task was open');
    await expect(panel.$transaction((tx) => portalDoneIn(tx, stale, clock, 1))).rejects.toThrow(CountChanged);
    expect((await owner.portalTask.findUniqueOrThrow({ where: { id: samsung } })).doneAt?.getTime()).toBe(START + HOUR);
    // Ticked, latest first; a Samsung tick says when its price may change again (three months, in Cairo days).
    expect(await list()).toStrictEqual({ open: [], done: [`samsung US 12.99 12.99 ${START + HOUR} 20270313`, `lg SA 60.00 16.00 ${START + 60_000} -`] });
    expect(await actions.portalDonePreviewAction({ target: { id: 'n'.repeat(22) } })).toStrictEqual({ ok: false, reason: 'not-found' });
    for (const target of [{ id: 'not an id' }, { id: 12 }, {}]) expect(await actions.portalDonePreviewAction({ target }), JSON.stringify(target)).toStrictEqual({ ok: false, reason: 'bad-input' });
  });

  it('warns of a Samsung price inside three months of its key’s last tick with the first allowed day, and of a US one; neither refuses', async () => {
    // Three calendar months in Cairo days, the month's last day when it is shorter.
    expect(cairoDayAfterMonths(START, 3)).toStrictEqual({ day: 20270313, from: cairoTime('2027-03-13T00:00') });
    expect(cairoDayAfterMonths(Date.UTC(2026, 10, 30, 10), 3).day).toBe(20270228);
    expect(cairoDayAfterMonths(Date.UTC(2026, 11, 31, 23), 3).day).toBe(20270401);
    await priced({ channel: 'samsung', country: 'SA', currency: 'SAR', amount: '49.00', usd: '13.07' });
    const sa = { country: 'SA', currency: 'SAR', amount: '45.00', usd: '12.00' };
    // Its task is open: nothing set in the portal yet, so no wait.
    expect(await notesOf({ ...sa, from: cairoField(DAY) })).toStrictEqual({});
    await ticked(await taskOf('samsung', 'SA'));
    expect(await notesOf({ ...sa, from: cairoField(DAY) })).toStrictEqual({ samsungWait: 20270313 });
    expect(await notesOf({ ...sa, from: '2027-03-12T23:59' })).toStrictEqual({ samsungWait: 20270313 });
    expect(await notesOf({ ...sa, from: '2027-03-13T00:00' })).toStrictEqual({});
    // Another country's or product's Samsung price, or the same key on LG, isn't held.
    expect(await notesOf({ country: 'AE', currency: 'AED', amount: '45.00', usd: '12.25', from: cairoField(DAY) })).toStrictEqual({});
    expect(await notesOf({ ...sa, product: 'home', amount: '90.00', usd: '24.00', from: cairoField(DAY) })).toStrictEqual({});
    expect(await notesOf({ ...sa, channel: 'lg', from: cairoField(DAY) })).toStrictEqual({});
    // The latest tick counts: a later price's task ticked ten days on moves the day to 23 March.
    await priced({ channel: 'samsung', ...sa, from: '2027-04-01T00:00' });
    // Its task still open doesn't hide the tick before it (an open task sorts first by `doneAt` descending).
    expect(await notesOf({ ...sa, amount: '40.00', usd: '10.67', from: cairoField(DAY), to: cairoField(2 * DAY) })).toStrictEqual({ samsungWait: 20270313 });
    await owner.portalTask.update({ where: { id: await taskOf('samsung', 'SA', cairoTime('2027-04-01T00:00') ?? 0) }, data: { doneAt: new Date(START + 10 * DAY) } });
    expect(await notesOf({ ...sa, amount: '40.00', usd: '10.67', from: '2027-03-20T00:00', to: '2027-03-25T00:00' })).toStrictEqual({ samsungWait: 20270323 });
    // A US price asks for Samsung's OK; it is still written, with its task.
    expect(await notesOf({ country: 'US' })).toStrictEqual({ samsungUs: 1 });
    expect(await priced({ channel: 'samsung', country: 'US' })).toStrictEqual({ ok: true, counts: { closed: 0, added: 1, tasks: 1 }, alone: [] });
    expect(await priced({ channel: 'samsung', ...sa, from: cairoField(DAY), to: cairoField(2 * DAY) })).toMatchObject({ ok: true, counts: { tasks: 2 } });
  });

  it('warns when ending a store price whose task is ticked: the portal still holds it', async () => {
    await priced({ channel: 'lg', country: 'SA', currency: 'SAR', amount: '60.00', usd: '16.00' });
    const id = await idOf('SA', 'one', 'lg');
    expect(await actions.priceEndPreviewAction({ target: { id } })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [], notes: {} });
    await ticked(await taskOf('lg', 'SA'));
    expect(await actions.priceEndPreviewAction({ target: { id } })).toStrictEqual({ ok: true, counts: { prices: 1 }, alone: [], notes: { portalBack: 1 } });
  });
});

describe('every price write (step 94e2)', () => {
  it('without a fresh step-up is refused with a refused audit row and nothing written; the previews still answer', async () => {
    await priced();
    await priced({ channel: 'lg' });
    const id = await idOf('US', 'one', 'web');
    const task = (await owner.portalTask.findFirstOrThrow({ select: { id: true } })).id;
    mark = BigInt((await adminOwner.query<{ id: string }>('SELECT max("id")::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
    const before = await book();
    clock += STEP_UP_MS;
    const writes = [
      actions.priceChangeAction({ target: { ...FORM, amount: '14.99' }, counts: { closed: 1, added: 1, tasks: 0 }, reason: REASON }),
      actions.priceEndAction({ target: { id }, counts: { prices: 1 }, reason: REASON }),
      actions.priceCountryAction({ target: { country: 'SA', lock: true, qrOnly: false }, counts: { countries: 1 }, reason: REASON }),
      actions.priceFloorAction({ target: { product: 'one', usd: '1.00' }, counts: { floors: 1 }, reason: REASON }),
      actions.priceCopyAction({ target: { value: '{}', rates: '' }, counts: { prices: 0, countries: 0 }, reason: REASON }),
      actions.portalDoneAction({ target: { id: task }, counts: { tasks: 1 }, reason: REASON }),
    ];
    for (const answer of await Promise.all(writes)) expect(answer).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await book()).toStrictEqual(before);
    expect(await owner.priceFloor.count()).toBe(0);
    expect(await owner.priceCountry.count({ where: { country: 'SA' } })).toBe(0);
    expect(await owner.portalTask.count({ where: { doneAt: { not: null } } })).toBe(0);
    expect((await auditRows()).map((row) => `${row.action} ${row.outcome} ${row.reason}`).sort()).toStrictEqual(
      ['price.change refused stepup', 'price.end refused stepup', 'price.country refused stepup', 'price.floor refused stepup', 'price.copy refused stepup', 'portal.done refused stepup'].sort(),
    );
    expect(await actions.priceEndPreviewAction({ target: { id } })).toMatchObject({ ok: true });
    expect(await actions.portalDonePreviewAction({ target: { id: task } })).toMatchObject({ ok: true });
  });

  it('the panel’s role can’t delete a price, edit one but its end, or write a portal task’s price (42501)', async () => {
    await priced();
    const id = await idOf('US', 'one', 'web');
    await expect(panel.priceBook.deleteMany({ where: { id } })).rejects.toThrow(/permission denied/);
    await expect(panel.priceBook.updateMany({ where: { id }, data: { amount: '1.00' } })).rejects.toThrow(/permission denied/);
    await expect(panel.priceFloor.deleteMany({})).rejects.toThrow(/permission denied/);
    await expect(panel.portalTask.deleteMany({})).rejects.toThrow(/permission denied/);
    expect(await book()).toStrictEqual(['US one web 12.99 USD 12.99 2026-12-13T09:00→open']);
  });
});
