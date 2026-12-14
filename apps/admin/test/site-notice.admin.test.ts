import type { MainDb } from '@lablo/web/admin';
import { createMainDb } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { NOTICE_ROWS, noticeView } from '../src/server/site-notice';
import { asRole, MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The website notice (RELAY step 94h3) against both real databases: a notice set and ended in the
 * main database's `SiteNotice` as `lablo_admin` through its actions and the one wrapper; one live at
 * a time (a new one ends the live one at its start, and is refused over a scheduled one); each field
 * checked; a step-up needed; audited without its text; and the page's rows with their states.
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

/** 2026-12-20 10:00 UTC, 12:00 in Cairo. */
const START = Date.UTC(2026, 11, 20, 10);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const TEXT = 'The store pages are being updated tonight.';

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
/** The main database as `lablo_admin`: the notice's INSERT and its end's UPDATE. */
let writer: MainDb;
let clock = START;
let mark = 0n;

/** A notice as the form sends it, with `over` on top. */
const form = (over: Record<string, unknown> = {}) => ({ en: TEXT, ar: '', fr: '', es: '', startsAt: '', endsAt: '', ...over });

const audits = async () =>
  (
    await adminOwner.query<{ action: string; outcome: string; target: string | null; before: unknown; after: unknown }>(
      `SELECT a."action" AS action, a."outcome" AS outcome, a."target" AS target, a."before" AS before, a."after" AS after FROM "AdminAudit" AS a WHERE a."action" LIKE 'notice.%' AND a."outcome" <> 'start' AND a."id" > $1 ORDER BY a."id"`,
      [mark.toString()],
    )
  ).rows;

/** Each notice as `startsAt endsAt en`, by start. */
const windows = async (): Promise<string[]> =>
  (await owner.siteNotice.findMany({ orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }] })).map((row) => `${row.startsAt.toISOString()} ${row.endsAt?.toISOString() ?? 'none'} ${row.en}`);

const iso = (at: number): string => new Date(at).toISOString();

/** The clock at `time`, with a session signed in then (a step-up lasts `STEP_UP_MS`). */
async function at(time: number): Promise<void> {
  clock = time;
  request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
}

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
  writer = createMainDb(asRole(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await owner.siteNotice.deleteMany({});
  await writer.$disconnect();
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
});

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = writer;
  request.origin = SITE.origin;
  await adminOwner.query('DELETE FROM "AdminSession"');
  await owner.siteNotice.deleteMany({});
  request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

describe('setting a notice', () => {
  it('stores it as lablo_admin with its texts and window, and audits the window and languages, never the text', async () => {
    const answer = await actions.setNoticeAction(form({ ar: ' صفحات المتجر قيد التحديث. ', es: 'Las páginas se actualizan.', endsAt: '2026-12-20T20:00' }));
    expect(answer).toMatchObject({ ok: true });
    const id = (answer as { id: string }).id;
    expect(id).toMatch(/^n[0-9a-f]{32}$/);
    expect(await owner.siteNotice.findUniqueOrThrow({ where: { id } })).toStrictEqual({
      id,
      en: TEXT,
      ar: 'صفحات المتجر قيد التحديث.',
      fr: null,
      es: 'Las páginas se actualizan.',
      startsAt: new Date(START),
      endsAt: new Date(START + 8 * HOUR),
      createdAt: new Date(START),
    });
    const said = { startsAt: iso(START), endsAt: iso(START + 8 * HOUR), langs: ['en', 'ar', 'es'] };
    expect(await audits()).toStrictEqual([{ action: 'notice.set', outcome: 'ok', target: id, before: said, after: { ...said, ended: 0 } }]);
    expect(JSON.stringify(await audits())).not.toMatch(/store|صفحات|páginas/i);
  });

  it('ends the notice live at the new one’s start, now or later', async () => {
    expect(await actions.setNoticeAction(form({ en: 'first' }))).toMatchObject({ ok: true });
    clock += MINUTE;
    expect(await actions.setNoticeAction(form({ en: 'second' }))).toMatchObject({ ok: true });
    // A notice that starts later ends the live one then, not now.
    clock += MINUTE;
    expect(await actions.setNoticeAction(form({ en: 'third', startsAt: '2026-12-20T15:00' }))).toMatchObject({ ok: true });
    expect(await windows()).toStrictEqual([`${iso(START)} ${iso(START + MINUTE)} first`, `${iso(START + MINUTE)} ${iso(START + 3 * HOUR)} second`, `${iso(START + 3 * HOUR)} none third`]);
    expect((await audits()).map((row) => (row.after as { ended: number }).ended)).toStrictEqual([0, 1, 1]);
  });

  it('is refused over a notice scheduled inside its window, and stores nothing; one that ends before it starts is fine', async () => {
    expect(await actions.setNoticeAction(form({ en: 'tonight', startsAt: '2026-12-20T20:00', endsAt: '2026-12-20T23:00' }))).toMatchObject({ ok: true });
    expect(await actions.setNoticeAction(form({ en: 'now, until ended' }))).toStrictEqual({ ok: false, reason: 'overlap' });
    expect(await actions.setNoticeAction(form({ en: 'until inside it', endsAt: '2026-12-20T21:00' }))).toStrictEqual({ ok: false, reason: 'overlap' });
    expect(await windows()).toStrictEqual([`${iso(START + 8 * HOUR)} ${iso(START + 11 * HOUR)} tonight`]);
    // Ending before the scheduled one starts, or starting at its end: no overlap.
    expect(await actions.setNoticeAction(form({ en: 'until then', endsAt: '2026-12-20T20:00' }))).toMatchObject({ ok: true });
    expect(await actions.setNoticeAction(form({ en: 'after', startsAt: '2026-12-20T23:00' }))).toMatchObject({ ok: true });
    expect(await windows()).toStrictEqual([`${iso(START)} ${iso(START + 8 * HOUR)} until then`, `${iso(START + 8 * HOUR)} ${iso(START + 11 * HOUR)} tonight`, `${iso(START + 11 * HOUR)} none after`]);
    expect((await audits()).map((row) => row.outcome)).toStrictEqual(['ok', 'refused', 'refused', 'ok', 'ok']);
    expect((await audits())[1]?.after).toStrictEqual({ reason: 'overlap' });
  });

  it('names a field it refuses, with no audit and nothing stored', async () => {
    expect(await actions.setNoticeAction(form({ en: '' }))).toStrictEqual({ ok: false, reason: 'field', field: 'en' });
    expect(await actions.setNoticeAction(form({ fr: 'deux\nlignes' }))).toStrictEqual({ ok: false, reason: 'field', field: 'fr' });
    expect(await actions.setNoticeAction(form({ endsAt: '2026-12-20T11:00' }))).toStrictEqual({ ok: false, reason: 'field', field: 'endsAt' });
    expect(await actions.setNoticeAction('nope')).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await owner.siteNotice.count()).toBe(0);
    expect(await audits()).toStrictEqual([]);
  });
});

describe('ending a notice', () => {
  it('ends a live one now and cancels a scheduled one at its start; then refuses it again; audited', async () => {
    const now = (await actions.setNoticeAction(form({ en: 'live', endsAt: '2026-12-20T18:00' }))) as { id: string };
    const later = (await actions.setNoticeAction(form({ en: 'later', startsAt: '2026-12-20T19:00' }))) as { id: string };
    await at(START + 5 * MINUTE);
    expect(await actions.endNoticeAction({ id: now.id })).toStrictEqual({ ok: true, id: now.id });
    expect(await actions.endNoticeAction({ id: later.id })).toStrictEqual({ ok: true, id: later.id });
    expect(await windows()).toStrictEqual([`${iso(START)} ${iso(START + 5 * MINUTE)} live`, `${iso(START + 7 * HOUR)} ${iso(START + 7 * HOUR)} later`]);
    expect(await actions.endNoticeAction({ id: now.id })).toStrictEqual({ ok: false, reason: 'ended' });
    expect(await actions.endNoticeAction({ id: later.id })).toStrictEqual({ ok: false, reason: 'ended' });
    expect(await actions.endNoticeAction({ id: `n${'0'.repeat(32)}` })).toStrictEqual({ ok: false, reason: 'not-found' });
    const ends = (await audits()).filter((row) => row.action === 'notice.end');
    expect(ends).toStrictEqual([
      { action: 'notice.end', outcome: 'ok', target: now.id, before: null, after: { endsAt: iso(START + 5 * MINUTE), cancelled: false } },
      { action: 'notice.end', outcome: 'ok', target: later.id, before: null, after: { endsAt: iso(START + 7 * HOUR), cancelled: true } },
      { action: 'notice.end', outcome: 'refused', target: now.id, before: null, after: { reason: 'ended' } },
      { action: 'notice.end', outcome: 'refused', target: later.id, before: null, after: { reason: 'ended' } },
      { action: 'notice.end', outcome: 'refused', target: `n${'0'.repeat(32)}`, before: null, after: { reason: 'not-found' } },
    ]);
    // A cancelled notice's window is empty: a new one across its start overlaps nothing.
    expect(await actions.setNoticeAction(form({ en: 'across it', endsAt: '2026-12-20T22:00' }))).toMatchObject({ ok: true });
    // A notice past its end is ended already.
    await at(START + 20 * HOUR);
    const past = (await actions.setNoticeAction(form({ en: 'short', endsAt: '2026-12-21T08:30' }))) as { id: string };
    expect(past).toMatchObject({ ok: true });
    await at(START + 21 * HOUR);
    expect(await actions.endNoticeAction({ id: past.id })).toStrictEqual({ ok: false, reason: 'ended' });
  });

  it('refuses an id that isn’t one, with no audit', async () => {
    for (const input of [{ id: 'n1' }, { id: `t${'0'.repeat(32)}` }, {}, null, 'n'] as const) expect(await actions.endNoticeAction(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await audits()).toStrictEqual([]);
  });
});

describe('the step-up', () => {
  it('is needed for a set and an end', async () => {
    const set = (await actions.setNoticeAction(form())) as { id: string };
    clock += STEP_UP_MS;
    expect(await actions.setNoticeAction(form({ en: 'again' }))).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await actions.endNoticeAction({ id: set.id })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await windows()).toStrictEqual([`${iso(START)} none ${TEXT}`]);
  });
});

describe('the page’s rows', () => {
  it('lists the newest starts first, each with its state, and counts them all', async () => {
    expect(await actions.setNoticeAction(form({ en: 'old', endsAt: '2026-12-20T12:30' }))).toMatchObject({ ok: true });
    await at(START + HOUR);
    expect(await actions.setNoticeAction(form({ en: 'live', fr: 'en direct' }))).toMatchObject({ ok: true });
    // A scheduled one ends `live` at its start; cancelling it leaves that end as it is.
    expect(await actions.setNoticeAction(form({ en: 'cancelled', startsAt: '2026-12-22T10:00', endsAt: '2026-12-22T11:00' }))).toMatchObject({ ok: true });
    const cancelled = (await owner.siteNotice.findFirstOrThrow({ where: { en: 'cancelled' } })).id;
    expect(await actions.endNoticeAction({ id: cancelled })).toMatchObject({ ok: true });
    expect((await owner.siteNotice.findFirstOrThrow({ where: { en: 'live' } })).endsAt).toStrictEqual(new Date(Date.UTC(2026, 11, 22, 8)));
    clock += MINUTE;
    expect(await actions.setNoticeAction(form({ en: 'scheduled', startsAt: '2026-12-23T10:00' }))).toMatchObject({ ok: true });
    const { rows, total } = await noticeView(owner, clock);
    expect(rows.map((row) => `${row.texts.en} ${row.state}`)).toStrictEqual(['scheduled scheduled', 'cancelled cancelled', 'live live', 'old ended']);
    expect(rows.find((row) => row.texts.en === 'live')?.texts).toStrictEqual({ en: 'live', ar: null, fr: 'en direct', es: null });
    expect(total).toBe(4);
    expect(NOTICE_ROWS).toBe(50);
  });
});
