import { createHash } from 'node:crypto';
import type { MainDb } from '@lablo/web/admin';
import { createMainDb, eraseHouseholdIn, MemoryBlobStore, recipientHash } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import { panelBlobs, resetPanelBlobs } from '../src/server/blobs';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { resetPanelMail } from '../src/server/mail';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { asRole, RUNTIME_ROLE } from './admin-db';

/**
 * The desk's compliance actions (RELAY step 94b4; docs/design/admin-panel.md "### 10. Compliance")
 * through the actions and the one wrapper, against both real databases (as desk-mail.admin.test.ts):
 * the main one as `lablo_admin`, inside migration `20261212120000_lablo_admin_desk`'s grants. The
 * sync blobs are the panel's own store (a memory store off Vercel); "not set up" is the panel on
 * Vercel without the R2 values.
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
const REASON = 'Deletion request from the buyer';
const MAIL_SECRET = 'a-test-mail-secret-of-forty-characters-x';
const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

// Rows of this file only (the other desk files seed the same database with theirs and keep them).
/** The household erased: two sync slots, two TVs, two licences (one from a website order's code, one refunded), a payment started 2 days ago. */
const HOUSE = `k${'K'.repeat(42)}`;
/** A household beside it: its slot, its blob and its buyer row stay. */
const OTHER = `m${'M'.repeat(42)}`;
const TV_1 = `k1${'A'.repeat(41)}`;
const TV_2 = `k2${'B'.repeat(41)}`;
const ORDER = `o${'c4'.repeat(16)}`;
const ORDER_CODE = 'C4C4C4C4C4C4';
const OTHER_ORDER = `o${'c5'.repeat(16)}`;
const OTHER_CODE = 'C5C5C5C5C5C5';
const ERASE_EMAIL = 'erase-me@example.com';
const FORGET_EMAIL = 'forget-me@example.com';
const KEEP_EMAIL = 'keep-me@example.com';
const BUYERS = { houseRow: `b${'c4'.repeat(16)}`, orderRow: `b${'c5'.repeat(16)}`, forgetOrder: `b${'c6'.repeat(16)}`, forgetHouse: `b${'c7'.repeat(16)}`, keep: `b${'c8'.repeat(16)}` };
const SUBSCRIBERS = { forget: `s${'c4'.repeat(16)}`, keep: `s${'c5'.repeat(16)}` };
const LICENCES = [9401n, 9402n];
const SLOTS = [
  { slot: 'favs', blob: 'blobFavs1' },
  { slot: 'prefs', blob: 'blobPrefs1' },
];
const blobKey = (householdId: string, slot: string, blob: string) => `sync/${householdId}/${slot}/${blob}`;
const HOUSE_KEYS = SLOTS.map(({ slot, blob }) => blobKey(HOUSE, slot, blob));
const OTHER_KEY = blobKey(OTHER, 'favs', 'blobOther1');

/**
 * Payments refused by a block or a freeze (step 94c3a), by their reference's hash: HOUSE's own, its
 * TV 2's own purchase (no household), and one TV 2 made for the household beside it.
 */
/** What a check records on a TV's row (legal run Task 11). */
const CHECKED = { country: 'EG', storeCountry: 'EG', lastAppVersion: '1.1.0', lastCheckAt: ago(1), vpnSeenAt: ago(2), failedCodes: 2, failedTryAt: ago(3) };

const ISSUES = { house: sha('pi-house'), tvOwn: sha('pi-tv2-own'), other: sha('pi-tv2-other') };

/** Everything an erase of HOUSE deletes (its payment issues are kept, unlinked: step 94c3b; its TVs' records are cleared, legal run Task 11). */
const ERASED = { blobs: 2, syncSlots: 2, buyerRows: 2, reminders: 1, paymentStarts: 1, paymentIssues: 2, tvRecords: 2, tvCountries: 3, licences: 2, seats: 2, households: 1 };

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

/** The panel's blob store: the memory store here, off Vercel. */
function store(): MemoryBlobStore {
  const blobs = panelBlobs();
  if (!(blobs instanceof MemoryBlobStore)) throw new Error('the panel’s blobs should be the memory store here');
  return blobs;
}

async function seed(): Promise<void> {
  const houses = [HOUSE, OTHER];
  await owner.buyerMail.deleteMany({ where: { id: { in: Object.values(BUYERS) } } });
  await owner.buyerReminder.deleteMany({ where: { owner: { in: houses } } });
  await owner.syncSlot.deleteMany({ where: { householdId: { in: houses } } });
  await owner.paymentStart.deleteMany({ where: { householdId: { in: houses } } });
  await owner.paymentIssue.deleteMany({ where: { refHash: { in: Object.values(ISSUES) } } });
  await owner.licence.deleteMany({ where: { id: { in: LICENCES } } });
  await owner.seat.deleteMany({ where: { householdId: { in: houses } } });
  await owner.household.deleteMany({ where: { id: { in: houses } } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: [TV_1, TV_2] } } });
  await owner.webOrder.deleteMany({ where: { id: { in: [ORDER, OTHER_ORDER] } } });
  await owner.voucher.deleteMany({ where: { codeHash: { in: [ORDER_CODE, OTHER_CODE].map(sha) } } });
  await owner.subscriber.deleteMany({ where: { id: { in: Object.values(SUBSCRIBERS) } } });

  for (const id of houses) await owner.household.create({ data: { id, authHash: 'auth', createdAt: ago(30) } });
  // What a check records (legal run Task 11: the erase clears it), and what keeps a trial from starting again (it stays).
  for (const tvIdHash of [TV_1, TV_2]) await owner.trial.create({ data: { tvIdHash, secretHash: 'secret', platform: 'webos', firstSeen: ago(40), lockFrom: ago(40), lockCountry: 'EG', ...CHECKED } });
  await owner.tvCountry.createMany({ data: [{ tvIdHash: TV_1, country: 'EG' }, { tvIdHash: TV_2, country: 'EG' }, { tvIdHash: TV_2, country: 'SA', checks: 3 }] });
  await owner.seat.create({ data: { id: 'seat-k1', householdId: HOUSE, tvIdHash: TV_1, labelNonce: 'n', labelCt: 'c', addedAt: ago(29) } });
  await owner.seat.create({ data: { id: 'seat-k2', householdId: HOUSE, tvIdHash: TV_2, labelNonce: 'n', labelCt: 'c', addedAt: ago(10) } });
  for (const [id, code] of [
    [ORDER, ORDER_CODE],
    [OTHER_ORDER, OTHER_CODE],
  ] as const) {
    await owner.voucher.create({ data: { codeHash: sha(code), kind: 'home', maxUses: 1, uses: id === ORDER ? 1 : 0, createdAt: ago(20) } });
    await owner.webOrder.create({ data: { id, kind: 'home', codeHash: sha(code), refHash: sha(`ref-${id}`), createdAt: ago(20), paidAt: ago(20) } });
  }
  await owner.licence.create({ data: { id: 9401n, householdId: HOUSE, kind: 'home', store: 'voucher', receiptHash: 'voucher-9401', voucherHash: sha(ORDER_CODE), createdAt: ago(19) } });
  await owner.licence.create({ data: { id: 9402n, householdId: HOUSE, kind: 'upgrade', store: 'paymentwall', receiptHash: sha('pw-9402'), refundedAt: ago(4), createdAt: ago(5) } });
  await owner.paymentStart.create({ data: { householdId: HOUSE, tvIdHash: TV_1, createdAt: ago(2) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'paymentwall', refHash: ISSUES.house, householdId: HOUSE, tvIdHash: TV_1, at: ago(3) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'samsung', refHash: ISSUES.tvOwn, tvIdHash: TV_2, at: ago(3) } });
  await owner.paymentIssue.create({ data: { kind: 'blocked', store: 'paymentwall', refHash: ISSUES.other, householdId: OTHER, tvIdHash: TV_2, at: ago(3) } });
  for (const { slot, blob } of SLOTS) await owner.syncSlot.create({ data: { householdId: HOUSE, slot, rev: 3, blob, size: 100, updatedAt: ago(1) } });
  await owner.syncSlot.create({ data: { householdId: OTHER, slot: 'favs', rev: 1, blob: 'blobOther1', size: 50, updatedAt: ago(1) } });
  // The erased household's buyer row, and the buyer row of the order whose code gave its licence.
  await owner.buyerMail.create({ data: { id: BUYERS.houseRow, email: ERASE_EMAIL, lang: 'en', householdId: HOUSE, createdAt: ago(18), confirmedAt: ago(18) } });
  await owner.buyerMail.create({ data: { id: BUYERS.orderRow, email: ERASE_EMAIL, lang: 'en', orderId: ORDER, createdAt: ago(20), mailedAt: ago(20) } });
  await owner.buyerReminder.create({ data: { owner: HOUSE, recipientHash: recipientHash(ERASE_EMAIL, MAIL_SECRET), endsAt: ago(-10), stage: 30, sentAt: ago(3) } });
  // The address forgotten: an order's buyer row (its code still waiting), the other household's, a reminder claim and a news sign-up.
  await owner.buyerMail.create({ data: { id: BUYERS.forgetOrder, email: FORGET_EMAIL, lang: 'fr', orderId: OTHER_ORDER, gift: true, createdAt: ago(20), sealedCode: 'sealed-c6', mailTries: 2 } });
  await owner.buyerMail.create({ data: { id: BUYERS.forgetHouse, email: FORGET_EMAIL, lang: 'fr', householdId: OTHER, createdAt: ago(15) } });
  await owner.buyerReminder.create({ data: { owner: OTHER, recipientHash: recipientHash(FORGET_EMAIL, MAIL_SECRET), endsAt: ago(-5), stage: 7, sentAt: ago(1) } });
  await owner.subscriber.create({ data: { id: SUBSCRIBERS.forget, email: FORGET_EMAIL, lang: 'fr', confirmTokenHash: sha('confirm-c4'), createdAt: ago(60), confirmedAt: ago(59) } });
  // Another address: nothing of it goes.
  await owner.buyerMail.create({ data: { id: BUYERS.keep, email: KEEP_EMAIL, lang: 'en', householdId: OTHER, createdAt: ago(15) } });
  await owner.subscriber.create({ data: { id: SUBSCRIBERS.keep, email: KEEP_EMAIL, lang: 'en', confirmTokenHash: sha('confirm-c5'), createdAt: ago(60) } });

  for (const key of [...HOUSE_KEYS, OTHER_KEY]) await store().put(key, new Uint8Array([1, 2, 3]));
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = panel;
  request.origin = SITE.origin;
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LABLO_MAIL_SECRET', MAIL_SECRET);
  vi.stubEnv('LABLO_SITE_ORIGIN', 'https://lablo.example');
  resetPanelMail();
  resetPanelBlobs();
  await adminOwner.query('DELETE FROM "AdminSession"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await seed();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetPanelMail();
  resetPanelBlobs();
});

interface AuditRow {
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  startId: string | null;
  sessionHash: string | null;
  before: unknown;
  after: unknown;
  id: string;
}
async function auditRows(): Promise<AuditRow[]> {
  const { rows } = await adminOwner.query<AuditRow>(
    'SELECT "id"::text AS id, "action", "outcome", "reason", "target", "startId"::text AS "startId", "sessionHash", "before", "after" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"',
    [mark.toString()],
  );
  return rows;
}

/** A change's two audit rows, and never an address in any column of them. */
async function expectAudited(action: string, target: string, before: object | null, outcome: 'ok' | 'failed' | 'refused', after: object, reason: string | null = REASON): Promise<void> {
  const rows = await auditRows();
  expect(rows.map((row) => `${row.action} ${row.outcome}`)).toStrictEqual([`${action} start`, `${action} ${outcome}`]);
  const [start, end] = rows;
  expect(start).toMatchObject({ target, reason, sessionHash: secretHash(cookie), before, startId: null, after: null });
  expect(end).toMatchObject({ target, sessionHash: secretHash(cookie), startId: start?.id });
  expect(end?.after).toStrictEqual(after);
  const text = JSON.stringify(rows).toLowerCase();
  for (const email of [ERASE_EMAIL, FORGET_EMAIL, KEEP_EMAIL]) expect(text).not.toContain(email);
}

/** What is left of HOUSE's rows, by table (the erase's keys, the blobs as the store holds them). */
async function houseLeft(): Promise<Record<string, number>> {
  const keys = new Set(store().keys());
  return {
    blobs: HOUSE_KEYS.filter((key) => keys.has(key)).length,
    syncSlots: await owner.syncSlot.count({ where: { householdId: HOUSE } }),
    buyerRows: await owner.buyerMail.count({ where: { id: { in: [BUYERS.houseRow, BUYERS.orderRow] } } }),
    reminders: await owner.buyerReminder.count({ where: { owner: HOUSE } }),
    paymentStarts: await owner.paymentStart.count({ where: { householdId: HOUSE } }),
    paymentIssues: await owner.paymentIssue.count({ where: { OR: [{ householdId: HOUSE }, { householdId: null, tvIdHash: { in: [TV_1, TV_2] } }] } }),
    tvRecords: await owner.trial.count({ where: { tvIdHash: { in: [TV_1, TV_2] }, OR: [{ country: { not: null } }, { storeCountry: { not: null } }, { lastAppVersion: { not: null } }, { lastCheckAt: { not: null } }, { vpnSeenAt: { not: null } }, { failedCodes: { not: 0 } }, { failedTryAt: { not: null } }] } }),
    tvCountries: await owner.tvCountry.count({ where: { tvIdHash: { in: [TV_1, TV_2] } } }),
    licences: await owner.licence.count({ where: { householdId: HOUSE } }),
    seats: await owner.seat.count({ where: { householdId: HOUSE } }),
    households: await owner.household.count({ where: { id: HOUSE } }),
  };
}

const NONE = Object.fromEntries(Object.keys(ERASED).map((key) => [key, 0]));

/** The seeded payment issues' owners, by reference hash: every row stays, whatever an erase does. */
async function issueOwners(): Promise<Record<string, [string | null, string | null]>> {
  const rows = await owner.paymentIssue.findMany({ where: { refHash: { in: Object.values(ISSUES) } }, select: { refHash: true, householdId: true, tvIdHash: true } });
  return Object.fromEntries(rows.map((row) => [row.refHash, [row.householdId, row.tvIdHash]]));
}
const SEEDED_OWNERS = { [ISSUES.house]: [HOUSE, TV_1], [ISSUES.tvOwn]: [null, TV_2], [ISSUES.other]: [OTHER, TV_2] };

describe('erase a household (step 94b4)', () => {
  const target = { householdId: HOUSE };

  it('deletes its sync blobs from the site’s store, then its rows in one transaction; trials, orders, codes and the household beside it stay', async () => {
    // The seeded blobs are in the very store the erase deletes from, or "gone" would pass on an empty one.
    expect(store().keys()).toStrictEqual([...HOUSE_KEYS, OTHER_KEY].sort());
    expect(await houseLeft()).toStrictEqual(ERASED);
    expect(await actions.erasePreviewAction({ target })).toStrictEqual({ ok: true, counts: ERASED, alone: [], notes: { paidLicences: 1, recentPayments: 1 } });
    expect(await auditRows()).toStrictEqual([]);
    clock += 60_000;
    const answer = await actions.eraseAction({ target, counts: ERASED, reason: REASON });
    expect(answer).toStrictEqual({ ok: true, counts: ERASED, alone: [], at: new Date(clock).toISOString() });
    expect(await houseLeft()).toStrictEqual(NONE);
    expect(store().keys()).toStrictEqual([OTHER_KEY]);
    expect(await owner.trial.count({ where: { tvIdHash: { in: [TV_1, TV_2] } } })).toBe(2);
    // Its TVs keep what keeps their trials from starting again (legal run Task 11).
    expect(await owner.trial.findMany({ where: { tvIdHash: { in: [TV_1, TV_2] } }, select: { lockFrom: true, lockCountry: true } })).toStrictEqual([
      { lockFrom: ago(40), lockCountry: 'EG' },
      { lockFrom: ago(40), lockCountry: 'EG' },
    ]);
    expect(await owner.webOrder.count({ where: { id: ORDER } })).toBe(1);
    expect(await owner.voucher.findUnique({ where: { codeHash: sha(ORDER_CODE) }, select: { uses: true } })).toStrictEqual({ uses: 1 });
    expect(await owner.syncSlot.count({ where: { householdId: OTHER } })).toBe(1);
    expect(await owner.buyerMail.count({ where: { id: { in: [BUYERS.forgetOrder, BUYERS.forgetHouse, BUYERS.keep] } } })).toBe(3);
    // Its payment issue and its TV's own keep their rows without the household or the TV (step 94c3b); the one TV 2 made for the household beside it stays whole.
    expect(await issueOwners()).toStrictEqual({ [ISSUES.house]: [null, null], [ISSUES.tvOwn]: [null, null], [ISSUES.other]: [OTHER, TV_2] });
    await expectAudited('household.erase', `household ${HOUSE}`, { counts: ERASED }, 'ok', { counts: ERASED, at: new Date(clock).toISOString() });
    // The household is gone: a second erase finds nothing.
    expect(await actions.erasePreviewAction({ target })).toStrictEqual({ ok: false, reason: 'not-found' });
  });

  it('a blob that can’t be deleted: no row is deleted, and the audit says failed', async () => {
    const blobs = store();
    const real = blobs.delete.bind(blobs);
    vi.spyOn(blobs, 'delete').mockImplementationOnce(real).mockRejectedValueOnce(new Error('R2 is down'));
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toStrictEqual({ ok: false, reason: 'blob-failed' });
    // The first blob went before the failure; every row stays, the slots included.
    expect(await houseLeft()).toStrictEqual({ ...ERASED, blobs: 1 });
    await expectAudited('household.erase', `household ${HOUSE}`, { counts: ERASED }, 'failed', { counts: { blobs: 1 } });
  });

  it('a stale preview erases nothing, not even a blob', async () => {
    await owner.syncSlot.create({ data: { householdId: HOUSE, slot: 'later', rev: 1, blob: 'blobLater1', size: 10, updatedAt: new Date(clock) } });
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    // Every row stays, the new slot's too (its blob was never stored, so `blobs` counts the two seeded).
    expect(await houseLeft()).toStrictEqual({ ...ERASED, syncSlots: 3 });
    expect(store().keys()).toStrictEqual([...HOUSE_KEYS, OTHER_KEY].sort());
    await expectAudited('household.erase', `household ${HOUSE}`, { counts: ERASED }, 'refused', { changed: 'blobs', expected: 2, found: 3 });
  });

  it('needs a step-up from the last 5 minutes, and the sync store: on Vercel without the R2 values it answers no-blobs', async () => {
    clock += STEP_UP_MS;
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await houseLeft()).toStrictEqual(ERASED);
    clock = START;
    vi.stubEnv('VERCEL', '1');
    resetPanelBlobs();
    expect(await actions.erasePreviewAction({ target })).toStrictEqual({ ok: false, reason: 'no-blobs' });
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-blobs' });
    expect(await owner.syncSlot.count({ where: { householdId: HOUSE } })).toBe(2);
    expect(await owner.household.count({ where: { id: HOUSE } })).toBe(1);
  });

  it('refuses a frozen household (unfreeze first, step 94c3b): at its preview, at its do, and under its lock for a freeze after the do’s read', async () => {
    await owner.household.update({ where: { id: HOUSE }, data: { frozenAt: ago(1) } });
    expect(await actions.erasePreviewAction({ target })).toStrictEqual({ ok: false, reason: 'frozen' });
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toStrictEqual({ ok: false, reason: 'frozen' });
    expect(await auditRows()).toStrictEqual([]);
    // The transaction itself, as the panel's role: refused under the household's lock, before a blob or a row goes.
    await expect(panel.$transaction((tx) => eraseHouseholdIn(tx, HOUSE, store(), clock, ERASED))).rejects.toMatchObject({ name: 'CountChanged', what: 'frozen', expected: 0, found: 1 });
    expect(await houseLeft()).toStrictEqual(ERASED);
    expect(store().keys()).toStrictEqual([...HOUSE_KEYS, OTHER_KEY].sort());
    expect(await issueOwners()).toStrictEqual(SEEDED_OWNERS);
    // Unfrozen, it erases.
    await owner.household.update({ where: { id: HOUSE }, data: { frozenAt: null } });
    expect(await actions.eraseAction({ target, counts: ERASED, reason: REASON })).toMatchObject({ ok: true, counts: ERASED });
    expect(await houseLeft()).toStrictEqual(NONE);
  });
});

describe('forget an email (step 94b4)', () => {
  const COUNTS = { buyerRows: 2, reminders: 1, subscribers: 1 };

  it('deletes its buyer rows, its reminder claims and its news sign-up; the audit names it by its keyed hash only', async () => {
    // Typed as a person might: the address is normalized first.
    const target = { email: '  Forget-Me@Example.com ' };
    expect(await actions.forgetPreviewAction({ target })).toStrictEqual({ ok: true, counts: COUNTS, alone: [] });
    const answer = await actions.forgetAction({ target, counts: COUNTS, reason: REASON });
    expect(answer).toStrictEqual({ ok: true, counts: COUNTS, alone: [] });
    expect(await owner.buyerMail.count({ where: { email: FORGET_EMAIL } })).toBe(0);
    expect(await owner.buyerReminder.count({ where: { recipientHash: recipientHash(FORGET_EMAIL, MAIL_SECRET) } })).toBe(0);
    expect(await owner.subscriber.count({ where: { email: FORGET_EMAIL } })).toBe(0);
    // Another address, and the rows the address pointed at, stay.
    expect(await owner.buyerMail.count({ where: { email: KEEP_EMAIL } })).toBe(1);
    expect(await owner.subscriber.count({ where: { email: KEEP_EMAIL } })).toBe(1);
    expect(await owner.webOrder.count({ where: { id: OTHER_ORDER } })).toBe(1);
    expect(await owner.household.count({ where: { id: OTHER } })).toBe(1);
    await expectAudited('email.forget', `email ${recipientHash(FORGET_EMAIL, MAIL_SECRET)}`, { counts: COUNTS }, 'ok', { counts: COUNTS });
  });

  it('a stale preview forgets nothing; an unknown address is not found; without the mail secret on Vercel it answers no-mail', async () => {
    await owner.subscriber.delete({ where: { id: SUBSCRIBERS.forget } });
    expect(await actions.forgetAction({ target: { email: FORGET_EMAIL }, counts: COUNTS, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await owner.buyerMail.count({ where: { email: FORGET_EMAIL } })).toBe(2);
    expect(await owner.buyerReminder.count({ where: { owner: OTHER } })).toBe(1);
    expect(await actions.forgetPreviewAction({ target: { email: 'nobody@example.com' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.forgetPreviewAction({ target: { email: 'not an address' } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('LABLO_MAIL_SECRET', '');
    resetPanelMail();
    expect(await actions.forgetPreviewAction({ target: { email: FORGET_EMAIL } })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await actions.forgetAction({ target: { email: FORGET_EMAIL }, counts: { buyerRows: 2, reminders: 1, subscribers: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect(await owner.buyerMail.count({ where: { email: FORGET_EMAIL } })).toBe(2);
  });
});

describe('what we hold about an email (step 94b4)', () => {
  it('shows its rows and what they link to, never a sealed code; a reveal audited by the keyed hash, after a step-up', async () => {
    const answer = await actions.emailHeldAction({ email: 'FORGET-ME@example.com' });
    expect(answer).toStrictEqual({
      ok: true,
      held: {
        subscriber: { lang: 'fr', createdAt: ago(60).toISOString(), confirmedAt: ago(59).toISOString() },
        buyerRows: [
          { orderId: OTHER_ORDER, householdId: null, lang: 'fr', gift: true, createdAt: ago(20).toISOString(), confirmedAt: null, mailedAt: null, mailTries: 2, codeWaiting: true, lostLinkAt: null },
          { orderId: null, householdId: OTHER, lang: 'fr', gift: false, createdAt: ago(15).toISOString(), confirmedAt: null, mailedAt: null, mailTries: 0, codeWaiting: false, lostLinkAt: null },
        ],
        orders: [{ id: OTHER_ORDER, kind: 'home', createdAt: ago(20).toISOString(), paidAt: ago(20).toISOString(), refundedAt: null }],
        households: [{ id: OTHER, createdAt: ago(30).toISOString(), licences: 0 }],
        reminders: [{ owner: OTHER, endsAt: ago(-5).toISOString(), stage: 7, sentAt: ago(1).toISOString() }],
      },
    });
    expect(JSON.stringify(answer)).not.toContain('sealed-c6');
    await expectAudited('email.held', `email ${recipientHash(FORGET_EMAIL, MAIL_SECRET)}`, null, 'ok', { subscriber: 1, buyerRows: 2, orders: 1, households: 1, reminders: 1 }, null);
  });

  it('is refused without a step-up, for a text that isn’t an address, and on Vercel without the mail secret', async () => {
    expect(await actions.emailHeldAction({ email: 'not an address' })).toStrictEqual({ ok: false, reason: 'bad-input' });
    clock += STEP_UP_MS;
    expect(await actions.emailHeldAction({ email: FORGET_EMAIL })).toStrictEqual({ ok: false, refused: 'stepup' });
    clock = START;
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('LABLO_MAIL_SECRET', '');
    resetPanelMail();
    expect(await actions.emailHeldAction({ email: FORGET_EMAIL })).toStrictEqual({ ok: false, reason: 'no-mail' });
    expect((await auditRows()).filter((row) => row.action === 'email.held' && row.outcome !== 'refused')).toStrictEqual([]);
  });
});
