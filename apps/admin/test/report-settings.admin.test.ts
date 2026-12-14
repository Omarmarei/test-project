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
import { homeView } from '../src/server/home';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { reportSettings } from '../src/server/settings';
import { asRole, MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The reports' time zone and week start (RELAY step 94h5b) against both real databases: the setting
 * written through its action into the panel's own `AdminSetting` (as its runtime role), each field
 * checked, a step-up needed, audited with both values before and after; the table's CHECKs; and the
 * home's today and yesterday read live in the zone set (main database, as `lablo_admin`).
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

const START = Date.UTC(2026, 11, 14, 9, 0, 0);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
/** The trial this file seeds, by its 43-character id. */
const TV = `zon${'A'.repeat(40)}`;

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
let reader: MainDb;
let clock = START;
let mark = 0n;

const audits = async () =>
  (
    await adminOwner.query<{ target: string; outcome: string; before: unknown; after: unknown }>(
      `SELECT a."target" AS target, a."outcome" AS outcome, a."before" AS before, a."after" AS after FROM "AdminAudit" AS a WHERE a."action" = 'settings.reports' AND a."outcome" <> 'start' AND a."id" > $1 ORDER BY a."id"`,
      [mark.toString()],
    )
  ).rows;

const rows = async () => (await adminOwner.query<{ zone: string; weekStart: number }>('SELECT "zone" AS zone, "weekStart" AS "weekStart" FROM "AdminSetting"')).rows;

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
  reader = createMainDb(asRole(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  // Other files read the home and the weeks: leave Cairo and Sunday behind.
  await adminOwner.query('DELETE FROM "AdminSetting"');
  await owner.trial.deleteMany({ where: { tvIdHash: TV } });
  await reader.$disconnect();
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
});

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = reader;
  request.origin = SITE.origin;
  await adminOwner.query('DELETE FROM "AdminSession"');
  await adminOwner.query('DELETE FROM "AdminSetting"');
  await owner.trial.deleteMany({ where: { tvIdHash: TV } });
  request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

describe('the reports’ setting', () => {
  it('reads Cairo and Sunday with no row; is added, then changed, as the runtime role; audited with both values', async () => {
    expect(await reportSettings(db)).toStrictEqual({ zone: 'Africa/Cairo', weekStart: 0 });
    expect(await actions.setReportSettingsAction({ zone: '  asia/dubai ', weekStart: 'monday' })).toStrictEqual({ ok: true });
    expect(await db.adminSetting.findMany()).toStrictEqual([{ id: 'reports', zone: 'Asia/Dubai', weekStart: 1, sessionHash: expect.any(String) as unknown, at: new Date(START) }]);
    expect(await reportSettings(db)).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 1 });
    clock += 60_000;
    expect(await actions.setReportSettingsAction({ zone: 'UTC', weekStart: 'saturday' })).toStrictEqual({ ok: true });
    expect(await rows()).toStrictEqual([{ zone: 'UTC', weekStart: 6 }]);
    expect(await reportSettings(db)).toStrictEqual({ zone: 'UTC', weekStart: 6 });
    expect(await audits()).toStrictEqual([
      { target: 'reports', outcome: 'ok', before: { zone: 'Africa/Cairo', weekStart: 'sunday' }, after: { zone: 'Asia/Dubai', weekStart: 'monday' } },
      { target: 'reports', outcome: 'ok', before: { zone: 'Asia/Dubai', weekStart: 'monday' }, after: { zone: 'UTC', weekStart: 'saturday' } },
    ]);
  });

  it('refuses each field that is wrong, and stores nothing', async () => {
    const cases: [unknown, string][] = [
      [null, 'zone'],
      [{ zone: 'Not/AZone', weekStart: 'monday' }, 'zone'],
      [{ zone: '', weekStart: 'monday' }, 'zone'],
      [{ weekStart: 'monday' }, 'zone'],
      [{ zone: 'Asia/Dubai', weekStart: 'funday' }, 'weekStart'],
      [{ zone: 'Asia/Dubai', weekStart: 1 }, 'weekStart'],
    ];
    for (const [input, field] of cases) expect(await actions.setReportSettingsAction(input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input', field });
    expect(await rows()).toStrictEqual([]);
    expect(await audits()).toStrictEqual([]);
  });

  it('needs a step-up from the last 5 minutes', async () => {
    clock += STEP_UP_MS;
    expect(await actions.setReportSettingsAction({ zone: 'Asia/Dubai', weekStart: 'monday' })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await rows()).toStrictEqual([]);
  });

  it('is held to one row, a zone’s shape and a weekday by the table too', async () => {
    const row = (id: string, zone: string, weekStart: number) =>
      adminOwner.query('INSERT INTO "AdminSetting" ("id", "zone", "weekStart", "sessionHash") VALUES ($1, $2, $3, $4)', [id, zone, weekStart, 'h']);
    await expect(row('other', 'Asia/Dubai', 1)).rejects.toThrow(/AdminSetting_id/);
    await expect(row('reports', 'Asia/Dubai; DROP', 1)).rejects.toThrow(/AdminSetting_zone/);
    await expect(row('reports', '+02:00', 1)).rejects.toThrow(/AdminSetting_zone/);
    await expect(row('reports', `Asia/${'x'.repeat(60)}`, 1)).rejects.toThrow(/AdminSetting_zone/);
    await expect(row('reports', 'Asia/Dubai', 7)).rejects.toThrow(/AdminSetting_weekStart/);
    await expect(row('reports', 'Asia/Dubai', -1)).rejects.toThrow(/AdminSetting_weekStart/);
    await row('reports', 'Asia/Dubai', 6);
    await expect(row('reports', 'UTC', 0)).rejects.toThrow(/AdminSetting_pkey/);
    // The runtime role can't delete it.
    const runtime = await pool.connect();
    try {
      await runtime.query(`SET ROLE ${RUNTIME_ROLE}`);
      await expect(runtime.query('DELETE FROM "AdminSetting"')).rejects.toThrow(/permission denied/);
    } finally {
      runtime.release();
    }
  });
});

describe('the home’s today and yesterday', () => {
  it('are days of the zone set, read live', async () => {
    // A trial at 20:30 UTC on 7 January 2031: 22:30 in Cairo (UTC+2), 00:30 the next day in Dubai (UTC+4).
    const firstSeen = new Date(Date.UTC(2031, 0, 7, 20, 30));
    await owner.trial.create({ data: { tvIdHash: TV, secretHash: 's', platform: 'webos', firstSeen, lastCheckAt: firstSeen, lastAppVersion: '1.0.0' } });
    // Noon UTC on 8 January: the same day's text in both zones, but not the same hours.
    const now = Date.UTC(2031, 0, 8, 12, 0);
    const cairo = await homeView(db, reader, now);
    expect(cairo.zone).toBe('Africa/Cairo');
    expect([cairo.facts.today, cairo.facts.yesterday]).toStrictEqual(['2031-01-08', '2031-01-07']);
    expect([cairo.facts.totals.today.trials, cairo.facts.totals.yesterday.trials]).toStrictEqual([0, 1]);
    await adminOwner.query(`INSERT INTO "AdminSetting" ("id", "zone", "weekStart", "sessionHash") VALUES ('reports', 'Asia/Dubai', 1, 'h')`);
    const dubai = await homeView(db, reader, now);
    expect(dubai.zone).toBe('Asia/Dubai');
    expect([dubai.facts.today, dubai.facts.yesterday]).toStrictEqual(['2031-01-08', '2031-01-07']);
    expect([dubai.facts.totals.today.trials, dubai.facts.totals.yesterday.trials]).toStrictEqual([1, 0]);
    // 21:00 UTC: 01:00 on the 9th in Dubai, still 23:00 on the 8th in Cairo (UTC+2 in January).
    const late = Date.UTC(2031, 0, 8, 21, 0);
    expect((await homeView(db, reader, late)).facts.today).toBe('2031-01-09');
    await adminOwner.query('DELETE FROM "AdminSetting"');
    expect((await homeView(db, reader, late)).facts.today).toBe('2031-01-08');
  });
});
