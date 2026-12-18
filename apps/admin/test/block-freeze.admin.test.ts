import type { MainDb } from '@lablo/web/admin';
import { createMainDb } from '@lablo/web/admin';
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
 * Block a TV and freeze a household (RELAY step 94c3b) through the actions and the one wrapper,
 * against both real databases: the panel's own as its runtime role (the audit), and the main one as
 * `lablo_admin` (the writes, inside migration `20261212130000_lablo_admin_tvs`'s two column grants).
 * Per write: the preview's counts and notes, the change, the audit's `start` and `ok` rows, a stale
 * preview refused with nothing written, a write that is no change refused, and a write without a
 * fresh step-up refused. That a blocked TV's check answers `blocked` is licence-household.web.test.ts'.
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
const REASON = 'Shared codes sold on a forum';

// Rows of this file only (the other desk files seed the same database with theirs and keep them).
/** A household with TV 1 and TV 2 seated; TV 3 is seated nowhere. */
const HOUSE = `q${'Q'.repeat(42)}`;
const TV_1 = `q1${'A'.repeat(41)}`;
const TV_2 = `q2${'B'.repeat(41)}`;
const TV_3 = `q3${'C'.repeat(41)}`;
const TVS = [TV_1, TV_2, TV_3];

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

async function seed(): Promise<void> {
  await owner.seat.deleteMany({ where: { householdId: HOUSE } });
  await owner.household.deleteMany({ where: { id: HOUSE } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  await owner.household.create({ data: { id: HOUSE, authHash: 'auth', createdAt: ago(30) } });
  for (const tvIdHash of TVS) await owner.trial.create({ data: { tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen: ago(20) } });
  await owner.seat.create({ data: { id: 'seat-q1', householdId: HOUSE, tvIdHash: TV_1, labelNonce: 'n', labelCt: 'c', addedAt: ago(19), seenAt: ago(1) } });
  await owner.seat.create({ data: { id: 'seat-q2', householdId: HOUSE, tvIdHash: TV_2, labelNonce: 'n', labelCt: 'c', addedAt: ago(9), seenAt: ago(1) } });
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
  mark = await lastAudit();
});

async function lastAudit(): Promise<bigint> {
  return BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
}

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
  expect(end).toMatchObject({ target, reason: REASON, sessionHash: secretHash(cookie), startId: start?.id });
  expect(end?.after).toStrictEqual(after);
}

const blockedAt = async (tvIdHash: string) => (await owner.trial.findUniqueOrThrow({ where: { tvIdHash }, select: { blockedAt: true } })).blockedAt;
const frozenAt = async () => (await owner.household.findUniqueOrThrow({ where: { id: HOUSE }, select: { frozenAt: true } })).frozenAt;
/** What these writes change, read as the owner. */
const state = async () => ({ blocked: await Promise.all(TVS.map(blockedAt)), frozen: await frozenAt() });

describe('block a TV (step 94c3b)', () => {
  const target = { tvIdHash: TV_1 };

  it('the preview counts it; the write blocks it at the clock, audited start then ok; an unblock clears it the same way', async () => {
    expect(await actions.blockPreviewAction({ target: { ...target, why: 'misuse' } })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [], notes: {} });
    expect(await auditRows()).toStrictEqual([]);
    clock += 60_000;
    expect(await actions.blockAction({ target: { ...target, why: 'misuse' }, counts: { tvs: 1 }, reason: `  ${REASON} ` })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [] });
    expect(await state()).toStrictEqual({ blocked: [new Date(clock), null, null], frozen: null });
    // The reason is kept beside the block (legal Task 13), and cleared with it.
    expect((await owner.trial.findUniqueOrThrow({ where: { tvIdHash: TV_1 } })).blockedWhy).toBe('misuse');
    await expectAudited('tv.block', `tv ${TV_1}`, { tvs: 1 }, 'ok', { counts: { tvs: 1 } });

    mark = await lastAudit();
    expect(await actions.unblockPreviewAction({ target })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [], notes: {} });
    expect(await actions.unblockAction({ target, counts: { tvs: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [] });
    expect(await state()).toStrictEqual({ blocked: [null, null, null], frozen: null });
    expect((await owner.trial.findUniqueOrThrow({ where: { tvIdHash: TV_1 } })).blockedWhy).toBeNull();
    await expectAudited('tv.unblock', `tv ${TV_1}`, { tvs: 1 }, 'ok', { counts: { tvs: 1 } });
  });

  it('refuses a block of a blocked TV and an unblock of one not blocked (`already`), writing and auditing nothing', async () => {
    await owner.trial.update({ where: { tvIdHash: TV_1 }, data: { blockedAt: ago(1) } });
    expect(await actions.blockPreviewAction({ target: { ...target, why: 'misuse' } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.blockAction({ target: { ...target, why: 'misuse' }, counts: { tvs: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.unblockPreviewAction({ target: { tvIdHash: TV_2 } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.unblockAction({ target: { tvIdHash: TV_2 }, counts: { tvs: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await state()).toStrictEqual({ blocked: [ago(1), null, null], frozen: null });
    expect(await auditRows()).toStrictEqual([]);
  });

  it('a do whose count differs from what it would change writes nothing: refused, audited with the count', async () => {
    expect(await actions.blockAction({ target: { ...target, why: 'misuse' }, counts: { tvs: 0 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await state()).toStrictEqual({ blocked: [null, null, null], frozen: null });
    await expectAudited('tv.block', `tv ${TV_1}`, { tvs: 0 }, 'refused', { changed: 'tvs', expected: 0, found: 1 });
  });

  it('warns that its household is frozen (it answers blocked whatever its own block says); a TV seated nowhere has no such note', async () => {
    await owner.household.update({ where: { id: HOUSE }, data: { frozenAt: ago(1) } });
    expect(await actions.blockPreviewAction({ target: { ...target, why: 'misuse' } })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [], notes: { frozenHousehold: 1 } });
    await owner.trial.update({ where: { tvIdHash: TV_1 }, data: { blockedAt: ago(1) } });
    expect(await actions.unblockPreviewAction({ target })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [], notes: { frozenHousehold: 1 } });
    expect(await actions.blockPreviewAction({ target: { tvIdHash: TV_3, why: 'misuse' } })).toStrictEqual({ ok: true, counts: { tvs: 1 }, alone: [], notes: {} });
  });
});

describe('freeze a household (step 94c3b)', () => {
  const target = { householdId: HOUSE };

  it('the preview counts it and its seated TVs and warns of one blocked on its own; the write freezes it, audited; an unfreeze clears it', async () => {
    await owner.trial.update({ where: { tvIdHash: TV_2 }, data: { blockedAt: ago(1) } });
    const counts = { households: 1, tvs: 2 };
    expect(await actions.freezePreviewAction({ target: { ...target, why: 'order' } })).toStrictEqual({ ok: true, counts, alone: [], notes: { blockedTvs: 1 } });
    clock += 60_000;
    expect(await actions.freezeAction({ target: { ...target, why: 'order' }, counts, reason: REASON })).toStrictEqual({ ok: true, counts, alone: [] });
    expect(await state()).toStrictEqual({ blocked: [null, ago(1), null], frozen: new Date(clock) });
    expect((await owner.household.findUniqueOrThrow({ where: { id: HOUSE } })).frozenWhy).toBe('order');
    await expectAudited('household.freeze', `household ${HOUSE}`, counts, 'ok', { counts });

    mark = await lastAudit();
    expect(await actions.freezePreviewAction({ target: { ...target, why: 'order' } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await actions.unfreezePreviewAction({ target })).toStrictEqual({ ok: true, counts, alone: [], notes: { blockedTvs: 1 } });
    expect(await actions.unfreezeAction({ target, counts, reason: REASON })).toStrictEqual({ ok: true, counts, alone: [] });
    // TV 2's own block stays.
    expect(await state()).toStrictEqual({ blocked: [null, ago(1), null], frozen: null });
    expect((await owner.household.findUniqueOrThrow({ where: { id: HOUSE } })).frozenWhy).toBeNull();
    await expectAudited('household.unfreeze', `household ${HOUSE}`, counts, 'ok', { counts });
    expect(await actions.unfreezeAction({ target, counts, reason: REASON })).toStrictEqual({ ok: false, reason: 'already' });
  });

  it('a stale preview writes nothing: a TV joined after it; a fresh one freezes the three', async () => {
    expect(await actions.freezePreviewAction({ target: { ...target, why: 'order' } })).toMatchObject({ counts: { households: 1, tvs: 2 } });
    await owner.seat.create({ data: { id: 'seat-q3', householdId: HOUSE, tvIdHash: TV_3, labelNonce: 'n', labelCt: 'c', addedAt: ago(0), seenAt: ago(0) } });
    expect(await actions.freezeAction({ target: { ...target, why: 'order' }, counts: { households: 1, tvs: 2 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await frozenAt()).toBeNull();
    await expectAudited('household.freeze', `household ${HOUSE}`, { households: 1, tvs: 2 }, 'refused', { changed: 'tvs', expected: 2, found: 3 });
    expect(await actions.freezePreviewAction({ target: { ...target, why: 'order' } })).toMatchObject({ counts: { households: 1, tvs: 3 } });
    expect(await actions.freezeAction({ target: { ...target, why: 'order' }, counts: { households: 1, tvs: 3 }, reason: REASON })).toMatchObject({ ok: true });
    expect(await frozenAt()).toStrictEqual(new Date(clock));
  });

  it('a do whose household count differs writes nothing', async () => {
    expect(await actions.freezeAction({ target: { ...target, why: 'order' }, counts: { households: 0, tvs: 2 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await frozenAt()).toBeNull();
    await expectAudited('household.freeze', `household ${HOUSE}`, { households: 0, tvs: 2 }, 'refused', { changed: 'households', expected: 0, found: 1 });
  });
});

describe('move the licences of a replaced Lablo code', () => {
  const NEW_HOUSE = `r${'R'.repeat(42)}`;
  const target = { householdId: HOUSE, to: NEW_HOUSE };
  const counts = { licences: 2, seats: 2 };
  const owners = async () => (await owner.licence.findMany({ where: { receiptHash: { in: ['mv-1', 'mv-2', 'mv-3'] } }, orderBy: { receiptHash: 'asc' }, select: { householdId: true, tvIdHash: true } })).map((row) => row.householdId ?? row.tvIdHash);
  const licence = (receiptHash: string, of: { householdId: string } | { tvIdHash: string }) => owner.licence.create({ data: { kind: 'one', store: 'paymentwall', receiptHash, createdAt: ago(3), ...of } });

  beforeEach(async () => {
    await owner.household.create({ data: { id: NEW_HOUSE, authHash: 'auth', createdAt: ago(1) } });
    await licence('mv-1', { householdId: HOUSE });
    await licence('mv-2', { householdId: HOUSE });
    await licence('mv-3', { tvIdHash: TV_3 });
  });
  afterEach(async () => {
    await owner.licence.deleteMany({ where: { receiptHash: { in: ['mv-1', 'mv-2', 'mv-3'] } } });
    await owner.household.deleteMany({ where: { id: NEW_HOUSE } });
  });

  it('the preview counts them and the TVs that leave; the write moves them as the panel’s role, audited', async () => {
    expect(await actions.licenceMovePreviewAction({ target })).toStrictEqual({ ok: true, counts, alone: [] });
    expect(await owners()).toStrictEqual([HOUSE, HOUSE, TV_3]);
    expect(await actions.licenceMoveAction({ target, counts, reason: REASON })).toStrictEqual({ ok: true, counts, alone: [] });
    expect(await owners()).toStrictEqual([NEW_HOUSE, NEW_HOUSE, TV_3]);
    expect(await owner.seat.count({ where: { householdId: HOUSE } })).toBe(0);
    expect((await owner.household.findUniqueOrThrow({ where: { id: HOUSE } })).movedTo).toBe(NEW_HOUSE);
    await expectAudited('licence.move', `household ${HOUSE} to household ${NEW_HOUSE}`, counts, 'ok', { counts });
    // Nothing is left to move.
    expect(await actions.licenceMovePreviewAction({ target })).toStrictEqual({ ok: false, reason: 'no-licence' });
  });

  it('moves a TV’s own licence; refuses a stale count, a missing reason, an old step-up and odd targets, with nothing moved', async () => {
    expect(await actions.licenceMoveAction({ target, counts: { licences: 1, seats: 2 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'changed' });
    expect(await actions.licenceMoveAction({ target, counts, reason: ' ' })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await actions.licenceMovePreviewAction({ target: { householdId: HOUSE, to: 'Z'.repeat(43) } })).toStrictEqual({ ok: false, reason: 'no-target' });
    expect(await actions.licenceMovePreviewAction({ target: { householdId: 'Z'.repeat(43), to: NEW_HOUSE } })).toStrictEqual({ ok: false, reason: 'not-found' });
    for (const odd of [{ to: NEW_HOUSE }, { householdId: HOUSE }, { householdId: HOUSE, tvIdHash: TV_3, to: NEW_HOUSE }, { householdId: HOUSE, to: 'a code' }]) expect(await actions.licenceMovePreviewAction({ target: odd }), JSON.stringify(odd)).toStrictEqual({ ok: false, reason: 'bad-input' });
    await owner.household.update({ where: { id: NEW_HOUSE }, data: { frozenAt: ago(1) } });
    expect(await actions.licenceMovePreviewAction({ target })).toStrictEqual({ ok: false, reason: 'stopped' });
    await owner.household.update({ where: { id: NEW_HOUSE }, data: { frozenAt: null } });
    expect(await owners()).toStrictEqual([HOUSE, HOUSE, TV_3]);

    const own = { target: { tvIdHash: TV_3, to: NEW_HOUSE }, counts: { licences: 1, seats: 0 }, reason: REASON };
    expect(await actions.licenceMoveAction(own)).toStrictEqual({ ok: true, counts: own.counts, alone: [] });
    expect(await owners()).toStrictEqual([HOUSE, HOUSE, NEW_HOUSE]);
    clock += 5 * 60_000 + 1;
    expect(await actions.licenceMoveAction({ target, counts, reason: REASON })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await owners()).toStrictEqual([HOUSE, HOUSE, NEW_HOUSE]);
  });
});

describe('block and freeze, every write (step 94c3b)', () => {
  const WRITES = [
    { name: 'block', write: actions.blockAction, input: { target: { tvIdHash: TV_1, why: 'security' }, counts: { tvs: 1 }, reason: REASON } },
    { name: 'unblock', write: actions.unblockAction, input: { target: { tvIdHash: TV_2 }, counts: { tvs: 1 }, reason: REASON } },
    { name: 'freeze', write: actions.freezeAction, input: { target: { householdId: HOUSE, why: 'notice' }, counts: { households: 1, tvs: 2 }, reason: REASON } },
    { name: 'unfreeze', write: actions.unfreezeAction, input: { target: { householdId: HOUSE }, counts: { households: 1, tvs: 2 }, reason: REASON } },
  ];

  it('without a fresh step-up each is refused with nothing written; the previews still answer', async () => {
    clock += STEP_UP_MS;
    for (const { name, write, input } of WRITES) expect(await write(input), name).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await state()).toStrictEqual({ blocked: [null, null, null], frozen: null });
    const rows = await auditRows();
    expect(rows.map((row) => `${row.action} ${row.outcome} ${row.reason}`)).toStrictEqual(['tv.block refused stepup', 'tv.unblock refused stepup', 'household.freeze refused stepup', 'household.unfreeze refused stepup']);
    expect(await actions.blockPreviewAction({ target: { tvIdHash: TV_1, why: 'misuse' } })).toMatchObject({ ok: true });
    expect(await actions.freezePreviewAction({ target: { householdId: HOUSE, why: 'misuse' } })).toMatchObject({ ok: true });
  });

  it('a change the log can’t record never runs: the start row comes first', async () => {
    live.deps = { ...deps, db: new Proxy(db, { get: (target, key) => (key === 'adminAudit' ? { create: () => Promise.reject(new Error('the audit is down')) } : Reflect.get(target, key)) }) };
    for (const { name, write, input } of [WRITES[0]!, WRITES[2]!]) await expect(write(input), name).rejects.toThrow('the audit is down');
    expect(await state()).toStrictEqual({ blocked: [null, null, null], frozen: null });
  });

  it('refuses bad input and a target that names nothing, writing and auditing nothing', async () => {
    for (const input of [undefined, {}, { target: { tvIdHash: 'short' } }, { target: { householdId: HOUSE } }]) {
      expect(await actions.blockPreviewAction(input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.blockAction({ target: { tvIdHash: TV_1, why: 'misuse' }, counts: { tvs: 1, households: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await actions.freezeAction({ target: { householdId: HOUSE, why: 'misuse' }, counts: { households: 1 }, reason: REASON })).toStrictEqual({ ok: false, reason: 'bad-input' });
    // A block or a freeze needs a reason from the terms' closed list (legal Task 13); an unblock or an unfreeze takes none.
    for (const why of [undefined, null, '', 'business', 'Misuse']) {
      expect(await actions.blockPreviewAction({ target: { tvIdHash: TV_1, why } }), String(why)).toStrictEqual({ ok: false, reason: 'bad-input' });
      expect(await actions.freezeAction({ target: { householdId: HOUSE, why }, counts: { households: 1, tvs: 2 }, reason: REASON }), String(why)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.unblockPreviewAction({ target: { tvIdHash: TV_1, why: 'misuse' } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await actions.unfreezePreviewAction({ target: { householdId: HOUSE, why: 'order' } })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await actions.blockAction({ target: { tvIdHash: TV_1, why: 'misuse' }, counts: { tvs: 1 }, reason: ' ' })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await actions.blockPreviewAction({ target: { tvIdHash: 'Z'.repeat(43), why: 'misuse' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await actions.freezePreviewAction({ target: { householdId: 'Z'.repeat(43), why: 'misuse' } })).toStrictEqual({ ok: false, reason: 'not-found' });
    expect(await state()).toStrictEqual({ blocked: [null, null, null], frozen: null });
    expect(await auditRows()).toStrictEqual([]);
  });
});

describe('warn a TV or a household (terms 20.3, legal Task 13)', () => {
  const warnOf = async (tvIdHash: string) => owner.trial.findUniqueOrThrow({ where: { tvIdHash }, select: { warnWhy: true, warnUntil: true } });
  const houseWarn = async () => owner.household.findUniqueOrThrow({ where: { id: HOUSE }, select: { warnWhy: true, warnUntil: true } });

  it('writes the reason and the days from the clock on a TV, audited start then ok; a new one replaces it; the end clears it', async () => {
    const target = { tvIdHash: TV_3, why: 'notice', days: '14' };
    expect(await actions.warnPreviewAction({ target })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [], notes: {} });
    expect(await auditRows()).toStrictEqual([]);
    clock += 60_000;
    expect(await actions.warnAction({ target, counts: { warnings: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [] });
    expect(await warnOf(TV_3)).toStrictEqual({ warnWhy: 'notice', warnUntil: new Date(clock + 14 * DAY) });
    await expectAudited('warn.set', `tv ${TV_3} notice 14 days`, { warnings: 1 }, 'ok', { counts: { warnings: 1 } });

    mark = await lastAudit();
    expect(await actions.warnAction({ target: { ...target, why: 'misuse', days: '1' }, counts: { warnings: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [] });
    expect(await warnOf(TV_3)).toStrictEqual({ warnWhy: 'misuse', warnUntil: new Date(clock + DAY) });

    mark = await lastAudit();
    expect(await actions.unwarnPreviewAction({ target: { tvIdHash: TV_3 } })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [] });
    expect(await actions.unwarnAction({ target: { tvIdHash: TV_3 }, counts: { warnings: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [] });
    expect(await warnOf(TV_3)).toStrictEqual({ warnWhy: null, warnUntil: null });
    await expectAudited('warn.clear', `tv ${TV_3}`, { warnings: 1 }, 'ok', { counts: { warnings: 1 } });
    // Nothing to end now: refused, nothing audited.
    mark = await lastAudit();
    expect(await actions.unwarnPreviewAction({ target: { tvIdHash: TV_3 } })).toStrictEqual({ ok: false, reason: 'already' });
    expect(await auditRows()).toStrictEqual([]);
  });

  it('on a household says how many TVs it reaches, and that a frozen one’s TVs are told the freeze instead', async () => {
    const target = { householdId: HOUSE, why: 'security', days: '30' };
    expect(await actions.warnPreviewAction({ target })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [], notes: { warnedTvs: 2 } });
    expect(await actions.warnAction({ target, counts: { warnings: 1 }, reason: REASON })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [] });
    expect(await houseWarn()).toStrictEqual({ warnWhy: 'security', warnUntil: new Date(clock + 30 * DAY) });
    // The TVs' own rows are untouched: the check reads the household's.
    expect(await warnOf(TV_1)).toStrictEqual({ warnWhy: null, warnUntil: null });
    await owner.household.update({ where: { id: HOUSE }, data: { frozenAt: ago(1) } });
    expect(await actions.warnPreviewAction({ target })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [], notes: { warnedTvs: 2, warnBlocked: 1 } });
    await owner.trial.update({ where: { tvIdHash: TV_3 }, data: { blockedAt: ago(1) } });
    expect(await actions.warnPreviewAction({ target: { tvIdHash: TV_3, why: 'misuse', days: '7' } })).toStrictEqual({ ok: true, counts: { warnings: 1 }, alone: [], notes: { warnBlocked: 1 } });
  });

  it('refuses a reason off the terms’ list, days outside 1 to 60, both targets or none, and a TV that isn’t there', async () => {
    for (const bad of [
      { tvIdHash: TV_3, why: 'business', days: '7' },
      { tvIdHash: TV_3, why: 'misuse', days: '0' },
      { tvIdHash: TV_3, why: 'misuse', days: '61' },
      { tvIdHash: TV_3, why: 'misuse', days: 7 },
      { tvIdHash: TV_3, householdId: HOUSE, why: 'misuse', days: '7' },
      { why: 'misuse', days: '7' },
    ]) {
      expect((await actions.warnPreviewAction({ target: bad })).ok, JSON.stringify(bad)).toBe(false);
    }
    expect(await actions.warnPreviewAction({ target: { tvIdHash: `q9${'Z'.repeat(41)}`, why: 'misuse', days: '7' } })).toMatchObject({ ok: false });
    expect(await actions.warnPreviewAction({ target: { tvIdHash: TV_3, why: 'misuse', days: '60' } })).toMatchObject({ ok: true });
    expect(await warnOf(TV_3)).toStrictEqual({ warnWhy: null, warnUntil: null });
  });

  it('a write without a fresh step-up is refused and writes nothing', async () => {
    clock += STEP_UP_MS + 1;
    expect(await actions.warnAction({ target: { tvIdHash: TV_3, why: 'misuse', days: '7' }, counts: { warnings: 1 }, reason: REASON })).toMatchObject({ ok: false });
    expect(await warnOf(TV_3)).toStrictEqual({ warnWhy: null, warnUntil: null });
  });
});
