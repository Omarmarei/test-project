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
import { releasesView } from '../src/server/releases';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { asRole, MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The release tracker (RELAY step 94h2) against both real databases: a version's store status set
 * through its action and the one wrapper into the panel's own `StoreSubmission` (as its runtime
 * role), each field checked, a step-up needed, audited with the statuses only; the table's CHECKs;
 * and the page's rows from the active TVs (main database, as `lablo_admin`) and the submissions.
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
const DAY = 86_400_000;
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
/** The trials this file seeds, by their 43-character ids. */
const TVS = ['A', 'B', 'C', 'D'].map((fill) => `rel${fill.repeat(40)}`);

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
let reader: MainDb;
let clock = START;
let mark = 0n;

/** A status as the form sends it, with `over` on top. */
const status = (over: Record<string, unknown> = {}) => ({ platform: 'webos', version: '7.8.0', status: 'submitted', note: '', ...over });

const audits = async () =>
  (
    await adminOwner.query<{ target: string; outcome: string; before: unknown; after: unknown }>(
      `SELECT a."target" AS target, a."outcome" AS outcome, a."before" AS before, a."after" AS after FROM "AdminAudit" AS a WHERE a."action" = 'release.status' AND a."outcome" <> 'start' AND a."id" > $1 ORDER BY a."id"`,
      [mark.toString()],
    )
  ).rows;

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
  await adminOwner.query('DELETE FROM "StoreSubmission"');
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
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
  await adminOwner.query('DELETE FROM "StoreSubmission"');
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

describe('a store status', () => {
  it('is added, then moved on, as the runtime role; audited with the statuses only', async () => {
    expect(await actions.setReleaseStatusAction(status({ version: ' 7.8.0 ', note: '  LG ref 4471  ' }))).toStrictEqual({ ok: true });
    expect(await db.storeSubmission.findMany()).toStrictEqual([{ platform: 'webos', version: '7.8.0', status: 'submitted', note: 'LG ref 4471', sessionHash: expect.any(String) as unknown, at: new Date(START) }]);
    clock += 60_000;
    expect(await actions.setReleaseStatusAction(status({ status: 'rejected', note: 'Icon too small' }))).toStrictEqual({ ok: true });
    // Another platform's same version is its own row; a note may be left out.
    expect(await actions.setReleaseStatusAction({ platform: 'tizen', version: '7.8.0', status: 'review' })).toStrictEqual({ ok: true });
    expect(await db.storeSubmission.findMany({ select: { platform: true, status: true, note: true, at: true }, orderBy: { platform: 'asc' } })).toStrictEqual([
      { platform: 'tizen', status: 'review', note: '', at: new Date(START + 60_000) },
      { platform: 'webos', status: 'rejected', note: 'Icon too small', at: new Date(START + 60_000) },
    ]);
    // The note stays out of the audit.
    expect(await audits()).toStrictEqual([
      { target: 'webos 7.8.0', outcome: 'ok', before: null, after: { status: 'submitted' } },
      { target: 'webos 7.8.0', outcome: 'ok', before: { status: 'submitted' }, after: { status: 'rejected' } },
      { target: 'tizen 7.8.0', outcome: 'ok', before: null, after: { status: 'review' } },
    ]);
  });

  it('refuses each field that is wrong, and stores nothing', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ platform: 'zetaos' }, 'platform'],
      [{ platform: undefined }, 'platform'],
      [{ version: '1.2' }, 'version'],
      [{ version: '1.2.3.4' }, 'version'],
      [{ version: '1000.0.0' }, 'version'],
      [{ version: 7 }, 'version'],
      [{ status: 'published' }, 'status'],
      [{ note: 'x'.repeat(501) }, 'note'],
      [{ note: 5 }, 'note'],
    ];
    for (const [over, field] of cases) expect(await actions.setReleaseStatusAction(status(over)), field).toStrictEqual({ ok: false, reason: 'bad-input', field });
    expect(await actions.setReleaseStatusAction(null)).toStrictEqual({ ok: false, reason: 'bad-input', field: 'platform' });
    // 500 characters is the most a note takes.
    expect(await actions.setReleaseStatusAction(status({ note: 'x'.repeat(500) }))).toStrictEqual({ ok: true });
    expect((await adminOwner.query('SELECT 1 FROM "StoreSubmission"')).rowCount).toBe(1);
  });

  it('needs a step-up from the last 5 minutes', async () => {
    clock += STEP_UP_MS;
    expect(await actions.setReleaseStatusAction(status())).toStrictEqual({ ok: false, refused: 'stepup' });
    expect((await adminOwner.query('SELECT 1 FROM "StoreSubmission"')).rowCount).toBe(0);
  });

  it('is held to its platforms, versions, statuses and note length by the table too', async () => {
    const row = (platform: string, version: string, state: string, note = '') =>
      adminOwner.query('INSERT INTO "StoreSubmission" ("platform", "version", "status", "note", "sessionHash") VALUES ($1, $2, $3, $4, $5)', [platform, version, state, note, 'h']);
    await expect(row('zetaos', '1.0.0', 'live')).rejects.toThrow(/StoreSubmission_platform/);
    await expect(row('tizen', '1.0', 'live')).rejects.toThrow(/StoreSubmission_version/);
    await expect(row('tizen', '1.0.0', 'published')).rejects.toThrow(/StoreSubmission_status/);
    await expect(row('tizen', '1.0.0', 'live', 'x'.repeat(501))).rejects.toThrow(/StoreSubmission_note/);
    await row('tizen', '1.0.0', 'live', 'x'.repeat(500));
    // Step 100b: the table takes Android's submissions (migration 20261230100000_android_platform).
    await row('android', '1.1.0', 'review');
    // The runtime role can't delete one.
    const runtime = await pool.connect();
    try {
      await runtime.query(`SET ROLE ${RUNTIME_ROLE}`);
      await expect(runtime.query('DELETE FROM "StoreSubmission"')).rejects.toThrow(/permission denied/);
    } finally {
      runtime.release();
    }
  });
});

describe('the release tracker’s rows', () => {
  it('lists each platform’s versions from the active TVs and the submissions, newest first', async () => {
    const trial = (tvIdHash: string, platform: string, version: string, checked: number) => ({ tvIdHash, secretHash: 's', platform, firstSeen: new Date(START - 100 * DAY), lastCheckAt: new Date(START - checked * DAY), lastAppVersion: version });
    const before = await releasesView(db, reader, false, START);
    await owner.trial.createMany({
      data: [trial(TVS[0] ?? '', 'webos', '7.7.2', 1), trial(TVS[1] ?? '', 'webos', '7.7.2', 2), trial(TVS[2] ?? '', 'webos', '7.10.0', 1), trial(TVS[3] ?? '', 'webos', '7.7.9', 40)],
    });
    await actions.setReleaseStatusAction(status({ version: '7.11.0', status: 'review' }));
    await actions.setReleaseStatusAction(status({ version: '7.7.2', status: 'live' }));
    const view = await releasesView(db, reader, false, START);
    expect(view.platforms.map((one) => one.platform)).toStrictEqual(['tizen', 'webos', 'android']);
    const webos = view.platforms[1];
    const row = (version: string) => webos?.rows.find((one) => one.version === version);
    // Newest first by version (7.11 after 7.10, not before 7.2); the TV last checked 40 days ago isn't active.
    const ours = webos?.rows.filter((one) => ['7.11.0', '7.10.0', '7.7.2', '7.7.9'].includes(one.version)).map((one) => one.version);
    expect(ours).toStrictEqual(['7.11.0', '7.10.0', '7.7.2']);
    expect(row('7.7.2')).toMatchObject({ tvs: 2, submission: { status: 'live', note: '' }, crashes: null });
    expect(row('7.10.0')).toMatchObject({ tvs: 1, submission: null });
    expect(row('7.11.0')).toMatchObject({ tvs: 0, share: 0, submission: { status: 'review' } });
    const webosBefore = before.platforms[1]?.rows.reduce((sum, one) => sum + one.tvs, 0) ?? 0;
    const sum = webos?.rows.reduce((total, one) => total + one.tvs, 0) ?? 0;
    expect(sum - webosBefore).toBe(3);
    // The 7 Cairo days before today.
    expect(view.window).toStrictEqual({ from: '2026-12-07', to: '2026-12-13', stored: expect.any(Number) as unknown });
  });
});
