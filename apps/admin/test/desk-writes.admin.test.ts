import { createHash } from 'node:crypto';
import type { MainDb } from '@lablo/web/admin';
import { createMainDb, REFUND_LINES_SHOWN, refundPushText } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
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
 * The desk's writes (RELAY step 94b2) through the actions and the one wrapper, against both real
 * databases: the panel's own as its runtime role (the audit), and the main one as `lablo_admin`
 * (the writes, inside migration `20261212120000_lablo_admin_desk`'s grants). Per action: the
 * preview's counts, the change, the audit's `start` and `ok` rows, a stale preview refused with
 * nothing written, and a write without a fresh step-up refused. Next's request and the process's
 * dependencies are stood in for, as in actions.admin.test.ts.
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

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 12, 9, 0, 0);
let clock = START;
const ago = (days: number) => new Date(START - days * DAY);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const REASON = 'Refund asked for by mail';

/** `voucherHash` and `storeRefHash` (apps/web): SHA-256 in unpadded base64url. */
const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

// Rows of this file only (desk.admin.test.ts seeds the same database with others and keeps them).
const HOUSE = 'W'.repeat(43);
const TV_1 = `x${'A'.repeat(42)}`;
const TV_2 = `y${'B'.repeat(42)}`;
const TV_3 = `z${'C'.repeat(42)}`;
const CODE = 'M4N7P2Q8R3S5';
const ORDER = `o${'cd'.repeat(16)}`;
const LICENCES = [101n, 102n, 103n];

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
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await panel.$disconnect();
});

/** This file's rows, made again: a household with two seats and three removals kept, a website order's voucher and buyer row, three licences. */
async function seed(): Promise<void> {
  await owner.buyerMail.deleteMany({ where: { OR: [{ orderId: ORDER }, { householdId: HOUSE }] } });
  await owner.licence.deleteMany({ where: { id: { in: LICENCES } } });
  await owner.seat.deleteMany({ where: { householdId: HOUSE } });
  await owner.webOrder.deleteMany({ where: { id: ORDER } });
  await owner.voucher.deleteMany({ where: { codeHash: sha(CODE) } });
  await owner.household.deleteMany({ where: { id: HOUSE } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: [TV_1, TV_2, TV_3] } } });
  await owner.household.create({ data: { id: HOUSE, authHash: 'auth', createdAt: ago(30), seatRemovals: [ago(40), ago(2), ago(1)] } });
  for (const tvIdHash of [TV_1, TV_2, TV_3]) await owner.trial.create({ data: { tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen: ago(20) } });
  await owner.seat.create({ data: { id: 'seat-1', householdId: HOUSE, tvIdHash: TV_1, labelNonce: 'n', labelCt: 'c', addedAt: ago(19), seenAt: ago(1) } });
  await owner.seat.create({ data: { id: 'seat-2', householdId: HOUSE, tvIdHash: TV_2, labelNonce: 'n', labelCt: 'c', addedAt: ago(9), seenAt: ago(1) } });
  await owner.voucher.create({ data: { codeHash: sha(CODE), kind: 'one', maxUses: 3, uses: 1, createdAt: ago(12) } });
  await owner.webOrder.create({ data: { id: ORDER, kind: 'one', codeHash: sha(CODE), refHash: sha('pw-order-2'), createdAt: ago(12), paidAt: ago(12) } });
  await owner.buyerMail.create({ data: { id: 'buyer-2', email: 'two@example.com', lang: 'en', orderId: ORDER, createdAt: ago(12), mailedAt: ago(11), mailTries: 1 } });
  // The household's One came from the order's code; its upgrade counts only beside it. TV 3 has a pass of its own.
  await owner.licence.create({ data: { id: 101n, householdId: HOUSE, kind: 'one', store: 'voucher', receiptHash: 'voucher-101', voucherHash: sha(CODE), createdAt: ago(11) } });
  await owner.licence.create({ data: { id: 102n, householdId: HOUSE, kind: 'upgrade', store: 'paymentwall', receiptHash: sha('pw-ref-102'), createdAt: ago(5) } });
  await owner.licence.create({ data: { id: 103n, tvIdHash: TV_3, kind: 'pass', until: ago(-30), store: 'samsung', receiptHash: sha('INV-103'), createdAt: ago(3) } });
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  request.origin = SITE.origin;
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await seed();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

interface AuditRow {
  id: string;
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  startId: string | null;
  sessionHash: string | null;
  before: unknown;
  after: unknown;
}
async function auditRows(): Promise<AuditRow[]> {
  const { rows } = await adminOwner.query<AuditRow>(
    'SELECT "id"::text AS id, "action", "outcome", "reason", "target", "startId"::text AS "startId", "sessionHash", "before", "after" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"',
    [mark.toString()],
  );
  return rows;
}

/** The two rows of one write: `start` with the counts and the reason, then its outcome pointing back at it. */
async function expectAudited(action: string, target: string, counts: object, outcome: 'ok' | 'refused', after: object): Promise<void> {
  const rows = await auditRows();
  expect(rows.map((row) => `${row.action} ${row.outcome}`)).toStrictEqual([`${action} start`, `${action} ${outcome}`]);
  const [start, end] = rows;
  expect(start).toMatchObject({ target, reason: REASON, sessionHash: secretHash(cookie), before: { counts }, startId: null, after: null });
  expect(end).toMatchObject({ target, reason: REASON, sessionHash: secretHash(cookie), startId: start?.id, after });
}

const refundedAt = async (id: bigint) => (await owner.licence.findUnique({ where: { id }, select: { refundedAt: true } }))?.refundedAt ?? null;
const buyerRows = () => owner.buyerMail.count({ where: { orderId: ORDER } });
const seatIds = async () => (await owner.seat.findMany({ where: { householdId: HOUSE }, orderBy: { id: 'asc' }, select: { id: true } })).map((row) => row.id);

describe('refund a licence (step 94b2)', () => {
  it('by its number: the preview counts it and its order’s buyer row, the write refunds and deletes them, audited start then ok', async () => {
    const target = { by: 'licence', id: '101' };
    // The household's upgrade would be left with no One beside it (the CLI's upgradesLeftAlone).
    expect(await actions.refundPreviewAction({ target })).toStrictEqual({ ok: true, counts: { licences: 1, buyerRows: 1 }, alone: ['102'] });
    expect(await auditRows()).toStrictEqual([]);
    clock += 60_000;
    expect(await actions.refundAction({ target, counts: { licences: 1, buyerRows: 1 }, reason: `  ${REASON} ` })).toStrictEqual({ ok: true, counts: { licences: 1, buyerRows: 1 }, alone: ['102'] });
    expect(await refundedAt(101n)).toStrictEqual(new Date(clock));
    expect(await refundedAt(102n)).toBeNull();
    expect(await buyerRows()).toBe(0);
    await expectAudited('licence.refund', 'licence 101', { licences: 1, buyerRows: 1 }, 'ok', { counts: { licences: 1, buyerRows: 1 } });
  });

  it('by its store and the store’s reference', async () => {
    const target = { by: 'receipt', store: 'paymentwall', ref: 'pw-ref-102' };
    expect(await actions.refundPreviewAction({ target })).toStrictEqual({ ok: true, counts: { licences: 1, buyerRows: 0 }, alone: [] });
    expect(await actions.refundAction({ target, counts: { licences: 1, buyerRows: 0 }, reason: REASON })).toStrictEqual({ ok: true, counts: { licences: 1, buyerRows: 0 }, alone: [] });
    expect(await refundedAt(102n)).toStrictEqual(new Date(clock));
    expect(await buyerRows()).toBe(1);
    await expectAudited('licence.refund', 'licence 102', { licences: 1, buyerRows: 0 }, 'ok', { counts: { licences: 1, buyerRows: 0 } });
  });

  it('a stale preview writes nothing: the licence was refunded meanwhile', async () => {
    const target = { by: 'licence', id: '101' };
    expect(await actions.refundPreviewAction({ target })).toMatchObject({ counts: { licences: 1, buyerRows: 1 } });
    await owner.licence.update({ where: { id: 101n }, data: { refundedAt: ago(1) } });
    expect(await actions.refundAction({ target, counts: { licences: 1, buyerRows: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await refundedAt(101n)).toStrictEqual(ago(1));
    expect(await buyerRows()).toBe(1);
    await expectAudited('licence.refund', 'licence 101', { licences: 1, buyerRows: 1 }, 'refused', { changed: 'licences', expected: 1, found: 0 });
  });

  it('a stale preview writes nothing: a buyer row came after it, and the licence’s refund rolls back', async () => {
    await owner.buyerMail.deleteMany({ where: { orderId: ORDER } });
    const target = { by: 'licence', id: '101' };
    expect(await actions.refundPreviewAction({ target })).toMatchObject({ counts: { licences: 1, buyerRows: 0 } });
    await owner.buyerMail.create({ data: { id: 'buyer-2', email: 'two@example.com', lang: 'en', orderId: ORDER, createdAt: ago(1) } });
    expect(await actions.refundAction({ target, counts: { licences: 1, buyerRows: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await refundedAt(101n)).toBeNull();
    expect(await buyerRows()).toBe(1);
    await expectAudited('licence.refund', 'licence 101', { licences: 1, buyerRows: 0 }, 'refused', { changed: 'buyerRows', expected: 0, found: 1 });
  });
});

describe('the desk refund’s push (step 94f6a)', () => {
  it('names each licence’s product, channel, country and amount (a website order’s from the order), never a code or an id; a refused write pushes nothing', async () => {
    const pushed: string[] = [];
    live.deps = { ...deps, alert: (text: string) => Promise.resolve(void pushed.push(text)) };
    await owner.webOrder.update({ where: { id: ORDER }, data: { amount: '12.99', currency: 'USD', usd: '12.99', country: 'AE' } });
    await owner.licence.update({ where: { id: 102n }, data: { channel: 'lg', country: 'SA', usd: '13.33' } });
    expect(await actions.refundAction({ target: { by: 'licence', id: '101' }, counts: { licences: 1, buyerRows: 1 }, reason: REASON })).toMatchObject({ ok: true });
    expect(await actions.refundAction({ target: { by: 'receipt', store: 'paymentwall', ref: 'pw-ref-102' }, counts: { licences: 1, buyerRows: 0 }, reason: REASON })).toMatchObject({ ok: true });
    // Refunded already: refused as changed, nothing pushed.
    expect(await actions.refundAction({ target: { by: 'licence', id: '102' }, counts: { licences: 1, buyerRows: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    // Its preview's counts now (none to refund): done, changing nothing, so nothing pushed.
    expect(await actions.refundAction({ target: { by: 'licence', id: '102' }, counts: { licences: 0, buyerRows: 0 }, reason: REASON })).toMatchObject({ ok: true });
    expect(pushed).toStrictEqual(['Lablo refund: one, web, AE, 12.99 USD (the desk)', 'Lablo refund: upgrade, lg, SA, US$13.33 (the desk)']);
    expect(pushed.join('\n')).not.toMatch(new RegExp(`${HOUSE}|${ORDER}|${CODE}|101|102`));
  });

  it(`names ${REFUND_LINES_SHOWN} licences at most, then how many more`, () => {
    const event = { kind: 'refund', product: 'one', channel: 'samsung', country: 'QA', amount: '45.50', currency: 'QAR', usd: null } as const;
    const text = refundPushText(Array.from({ length: REFUND_LINES_SHOWN + 2 }, () => event));
    expect(text.split('\n')).toStrictEqual([...Array.from({ length: REFUND_LINES_SHOWN }, () => 'Lablo refund: one, samsung, QA, 45.50 QAR (the desk)'), 'and 2 more']);
    expect(refundPushText([event])).toBe('Lablo refund: one, samsung, QA, 45.50 QAR (the desk)');
  });
});

describe('take a voucher back (step 94b2)', () => {
  it('by its typed code: closed, its licences refunded, its order’s buyer row deleted; the audit names its hash, never the code', async () => {
    const target = { by: 'voucher', code: 'm4n7-p2q8 r3s5' };
    expect(await actions.voucherClosePreviewAction({ target })).toStrictEqual({ ok: true, counts: { vouchers: 1, licences: 1, buyerRows: 1 }, alone: ['102'] });
    const counts = { vouchers: 1, licences: 1, buyerRows: 1 };
    expect(await actions.voucherCloseAction({ target, counts, reason: REASON })).toStrictEqual({ ok: true, counts, alone: ['102'] });
    expect(await owner.voucher.findUnique({ where: { codeHash: sha(CODE) }, select: { uses: true } })).toStrictEqual({ uses: 3 });
    expect(await refundedAt(101n)).toStrictEqual(new Date(clock));
    expect(await buyerRows()).toBe(0);
    await expectAudited('voucher.close', `voucher ${sha(CODE)}`, counts, 'ok', { counts });
    expect(JSON.stringify(await auditRows())).not.toContain(CODE);
  });

  it('by its code’s hash (an order’s page); a stale preview writes nothing, the voucher stays open', async () => {
    const target = { by: 'voucher', codeHash: sha(CODE) };
    const counts = { vouchers: 1, licences: 1, buyerRows: 1 };
    expect(await actions.voucherClosePreviewAction({ target })).toMatchObject({ ok: true, counts });
    await owner.licence.update({ where: { id: 101n }, data: { refundedAt: ago(1) } });
    expect(await actions.voucherCloseAction({ target, counts, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await owner.voucher.findUnique({ where: { codeHash: sha(CODE) }, select: { uses: true } })).toStrictEqual({ uses: 1 });
    expect(await buyerRows()).toBe(1);
    await expectAudited('voucher.close', `voucher ${sha(CODE)}`, counts, 'refused', { changed: 'licences', expected: 1, found: 0 });
  });
});

describe('stop a seller’s code (terms 9.3, legal Task 13)', () => {
  it('closes it and marks its licences stopped, refunding nothing and keeping the buyer row; a second stop marks none', async () => {
    const target = { by: 'voucher', code: 'm4n7-p2q8 r3s5' };
    const counts = { vouchers: 1, licences: 1 };
    expect(await actions.voucherStopPreviewAction({ target })).toStrictEqual({ ok: true, counts, alone: [] });
    expect(await actions.voucherStopAction({ target, counts, reason: REASON })).toStrictEqual({ ok: true, counts, alone: [] });
    expect(await owner.voucher.findUnique({ where: { codeHash: sha(CODE) }, select: { uses: true, closedAt: true } })).toStrictEqual({ uses: 3, closedAt: new Date(clock) });
    expect(await owner.licence.findUnique({ where: { id: 101n }, select: { stoppedAt: true, stopEnds: true, refundedAt: true } })).toStrictEqual({ stoppedAt: new Date(clock), stopEnds: null, refundedAt: null });
    expect(await buyerRows()).toBe(1);
    await expectAudited('voucher.stop', `voucher ${sha(CODE)}`, counts, 'ok', { counts });
    expect(JSON.stringify(await auditRows())).not.toContain(CODE);
    expect(await actions.voucherStopPreviewAction({ target })).toStrictEqual({ ok: true, counts: { vouchers: 1, licences: 0 }, alone: [] });
  });
});

describe('remove seats (step 94b2)', () => {
  it('one seat: counted, removed, audited; the other seat, the trials and the licences stay', async () => {
    const target = { householdId: HOUSE, seat: 'seat-1' };
    expect(await actions.seatRemovePreviewAction({ target })).toStrictEqual({ ok: true, counts: { seats: 1 }, alone: [] });
    expect(await actions.seatRemoveAction({ target, counts: { seats: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { seats: 1 }, alone: [] });
    expect(await seatIds()).toStrictEqual(['seat-2']);
    expect(await owner.trial.count({ where: { tvIdHash: TV_1 } })).toBe(1);
    expect(await owner.licence.count({ where: { householdId: HOUSE } })).toBe(2);
    await expectAudited('seat.remove', `household ${HOUSE} seat seat-1`, { seats: 1 }, 'ok', { counts: { seats: 1 } });
  });

  it('all seats: a stale preview writes nothing (a TV joined meanwhile); a fresh one removes all three', async () => {
    const target = { householdId: HOUSE, seat: null };
    expect(await actions.seatRemovePreviewAction({ target })).toMatchObject({ counts: { seats: 2 } });
    await owner.seat.create({ data: { id: 'seat-3', householdId: HOUSE, tvIdHash: TV_3, labelNonce: 'n', labelCt: 'c', addedAt: ago(0), seenAt: ago(0) } });
    expect(await actions.seatRemoveAction({ target, counts: { seats: 2 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await seatIds()).toStrictEqual(['seat-1', 'seat-2', 'seat-3']);
    await expectAudited('seat.remove', `household ${HOUSE}`, { seats: 2 }, 'refused', { changed: 'seats', expected: 2, found: 3 });
    expect(await actions.seatRemovePreviewAction({ target })).toMatchObject({ counts: { seats: 3 } });
    expect(await actions.seatRemoveAction({ target, counts: { seats: 3 }, reason: REASON })).toMatchObject({ ok: true, counts: { seats: 3 } });
    expect(await seatIds()).toStrictEqual([]);
  });
});

describe('reset a household’s removals (step 94b2)', () => {
  it('counts every removal kept; a stale preview writes nothing; a fresh one empties them, audited', async () => {
    const target = { householdId: HOUSE };
    expect(await actions.removalsResetPreviewAction({ target })).toStrictEqual({ ok: true, counts: { removals: 3 }, alone: [] });
    await owner.household.update({ where: { id: HOUSE }, data: { seatRemovals: { push: ago(0) } } });
    expect(await actions.removalsResetAction({ target, counts: { removals: 3 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect((await owner.household.findUnique({ where: { id: HOUSE }, select: { seatRemovals: true } }))?.seatRemovals).toHaveLength(4);
    await expectAudited('removals.reset', `household ${HOUSE}`, { removals: 3 }, 'refused', { changed: 'removals', expected: 3, found: 4 });
    mark = BigInt((await auditRows()).at(-1)?.id ?? '0');
    expect(await actions.removalsResetAction({ target, counts: { removals: 4 }, reason: REASON })).toStrictEqual({ ok: true, counts: { removals: 4 }, alone: [] });
    expect((await owner.household.findUnique({ where: { id: HOUSE }, select: { seatRemovals: true } }))?.seatRemovals).toStrictEqual([]);
    await expectAudited('removals.reset', `household ${HOUSE}`, { removals: 4 }, 'ok', { counts: { removals: 4 } });
  });
});

describe('every write (step 94b2)', () => {
  const WRITES = [
    { name: 'refund', write: actions.refundAction, input: { target: { by: 'licence', id: '101' }, counts: { licences: 1, buyerRows: 1 }, reason: REASON } },
    { name: 'voucher', write: actions.voucherCloseAction, input: { target: { by: 'voucher', codeHash: sha(CODE) }, counts: { vouchers: 1, licences: 1, buyerRows: 1 }, reason: REASON } },
    { name: 'seats', write: actions.seatRemoveAction, input: { target: { householdId: HOUSE, seat: null }, counts: { seats: 2 }, reason: REASON } },
    { name: 'removals', write: actions.removalsResetAction, input: { target: { householdId: HOUSE }, counts: { removals: 3 }, reason: REASON } },
  ];
  /** What the writes change, read as the owner. */
  const state = async () => ({
    refunded: await owner.licence.count({ where: { id: { in: LICENCES }, refundedAt: { not: null } } }),
    buyers: await buyerRows(),
    uses: (await owner.voucher.findUnique({ where: { codeHash: sha(CODE) }, select: { uses: true } }))?.uses,
    seats: (await seatIds()).length,
    removals: (await owner.household.findUnique({ where: { id: HOUSE }, select: { seatRemovals: true } }))?.seatRemovals.length,
  });
  const UNTOUCHED = { refunded: 0, buyers: 1, uses: 1, seats: 2, removals: 3 };

  it('without a fresh step-up is refused with nothing written; the previews still answer', async () => {
    clock += STEP_UP_MS;
    for (const { name, write, input } of WRITES) expect(await write(input), name).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await state()).toStrictEqual(UNTOUCHED);
    const rows = await auditRows();
    expect(rows.map((row) => `${row.action} ${row.outcome} ${row.reason}`)).toStrictEqual(['licence.refund refused stepup', 'voucher.close refused stepup', 'seat.remove refused stepup', 'removals.reset refused stepup']);
    expect(await actions.refundPreviewAction({ target: { by: 'licence', id: '101' } })).toMatchObject({ ok: true });
  });

  it('a change the log can’t record never runs: the start row comes first', async () => {
    live.deps = { ...deps, db: new Proxy(db, { get: (target, key) => (key === 'adminAudit' ? { create: () => Promise.reject(new Error('the audit is down')) } : Reflect.get(target, key)) }) };
    for (const { name, write, input } of WRITES) await expect(write(input), name).rejects.toThrow('the audit is down');
    expect(await state()).toStrictEqual(UNTOUCHED);
  });

  it('refuses bad input, a missing reason and a target that names nothing, writing and auditing nothing', async () => {
    const refund = { target: { by: 'licence', id: '101' }, counts: { licences: 1, buyerRows: 1 }, reason: REASON };
    for (const input of [undefined, 'x', {}, { ...refund, counts: { licences: 1 } }, { ...refund, counts: { licences: 1, buyerRows: -1 } }, { ...refund, counts: { licences: 1, buyerRows: 1, seats: 0 } }, { ...refund, target: { by: 'licence', id: '01' } }]) {
      expect(await actions.refundAction(input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.refundAction({ ...refund, reason: '   ' })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await actions.refundAction({ ...refund, reason: 'x'.repeat(501) })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await actions.refundPreviewAction({ target: { by: 'licence', id: '999' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.refundPreviewAction({ target: { by: 'receipt', store: 'paypal', ref: 'x' } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await actions.voucherClosePreviewAction({ target: { by: 'voucher', code: 'K7M39QZT2W4Y' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.voucherClosePreviewAction({ target: { by: 'voucher', code: CODE, codeHash: sha(CODE) } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await actions.seatRemovePreviewAction({ target: { householdId: HOUSE, seat: 'seat-9' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.removalsResetPreviewAction({ target: { householdId: 'H'.repeat(42) } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await state()).toStrictEqual(UNTOUCHED);
    expect(await auditRows()).toStrictEqual([]);
  });

  it('the panel’s role writes nothing outside the grants (42501)', async () => {
    await expect(panel.licence.updateMany({ where: { id: 101n }, data: { kind: 'home' } })).rejects.toThrow(/permission denied/);
    await expect(panel.voucher.updateMany({ where: { codeHash: sha(CODE) }, data: { maxUses: 9 } })).rejects.toThrow(/permission denied/);
    await expect(panel.trial.deleteMany({ where: { tvIdHash: TV_3 } })).rejects.toThrow(/permission denied/);
    expect(await state()).toStrictEqual(UNTOUCHED);
  });
});
