import type { MainDb, TvGroup } from '@lablo/web/admin';
import { activeTvGroups, createMainDb, panelLiveConfig, tvsBelow, tvsMatching } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import { controlView, currentDraft } from '../src/server/control';
import { draftOf, draftText } from '../src/server/control-draft';
import type { AdminDb } from '../src/server/db';
import type * as DeskModule from '../src/server/desk';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The control room (RELAY step 94g2b) against both real databases: the active TVs grouped by what a
 * rule matches (the main database as `lablo_admin`, in sessions that refuse a write) and the counts
 * made from them; then the draft's Start, save and Discard through their actions and the one
 * wrapper into the panel's own `ConfigDraft` (as its runtime role): one draft at a time, a save at
 * a stale revision refused, a step-up needed, every change audited without the hosts it names.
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

/** `url` with every session started as `role` and refusing writes (`default_transaction_read_only`). */
function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let readOnlyPool: pg.Pool;
let adminReader: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
let reader: MainDb;
let cookie = '';
let mark = 0n;

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 13, 9, 0, 0);
let clock = START;
const ago = (days: number) => new Date(START - days * DAY);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };

// This file's TVs, 43 characters each, on a version (9.8.x) and in a country (AQ) no other file seeds.
const key = (tag: string) => `${tag}${'K'.repeat(43 - tag.length)}`;
const TVS = ['ct1', 'ct2', 'ct3', 'ct4', 'ct5', 'ct6'].map(key);
const mine = (groups: readonly TvGroup[]): TvGroup[] => groups.filter((group) => group.country === 'AQ' || group.version.startsWith('9.8.'));
const byKey = (groups: readonly TvGroup[]) => [...groups].sort((a, b) => `${a.platform}|${a.version}|${a.country}`.localeCompare(`${b.platform}|${b.version}|${b.country}`));

beforeAll(async () => {
  adminOwner = new pg.Client({ connectionString: adminUrl });
  await adminOwner.connect();
  pool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  readOnlyPool = new pg.Pool({ connectionString: readOnlyAs(adminUrl, RUNTIME_ROLE), max: 2 });
  adminReader = new PrismaClient({ adapter: new PrismaPg(readOnlyPool) });
  deps = { db, totpKey: new Uint8Array(32), site: SITE, alert: () => Promise.resolve(), now: () => clock };
  owner = createMainDb(mainUrl);
  reader = createMainDb(readOnlyAs(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  await db.$disconnect();
  await adminReader.$disconnect();
  await pool.end().catch(() => undefined);
  await readOnlyPool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await reader.$disconnect();
});

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  live.main = reader;
  request.origin = SITE.origin;
  await adminOwner.query('DELETE FROM "AdminSession"');
  await adminOwner.query('DELETE FROM "ConfigDraft"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  const trial = (tvIdHash: string, platform: string, lastAppVersion: string | null, country: string | null, lastCheckAt: Date) => ({ tvIdHash, secretHash: 'secret', platform, firstSeen: ago(60), lastAppVersion, country, lastCheckAt });
  await owner.trial.createMany({
    data: [
      trial(TVS[0]!, 'webos', '9.8.7', 'AQ', ago(1)),
      // Exactly 14 days ago: still active.
      trial(TVS[1]!, 'webos', '9.8.7', 'AQ', ago(14)),
      // 15 days ago: no longer active.
      trial(TVS[2]!, 'webos', '9.8.7', 'AQ', ago(15)),
      trial(TVS[3]!, 'tizen', '9.8.6', 'AQ', ago(2)),
      // Never sent its version.
      trial(TVS[4]!, 'tizen', null, 'AQ', ago(2)),
      // No country known.
      trial(TVS[5]!, 'tizen', '9.8.7', null, ago(1)),
    ],
  });
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

describe('the impact preview', () => {
  it('groups the active TVs by platform, version and country, reading with no write', async () => {
    await expect(reader.trial.updateMany({ where: { tvIdHash: TVS[0]! }, data: { country: null } })).rejects.toThrow(/read-only/);
    const groups = mine(await activeTvGroups(reader, START));
    expect(byKey(groups)).toStrictEqual([
      { platform: 'tizen', version: '', country: 'AQ', tvs: 1 },
      { platform: 'tizen', version: '9.8.6', country: 'AQ', tvs: 1 },
      { platform: 'tizen', version: '9.8.7', country: null, tvs: 1 },
      { platform: 'webos', version: '9.8.7', country: 'AQ', tvs: 2 },
    ]);
  });

  it('counts about how many TVs a rule takes in, and how many a forced update asks', async () => {
    const groups = mine(await activeTvGroups(reader, START));
    expect(tvsMatching(groups, {})).toBe(5);
    expect(tvsMatching(groups, { countries: ['AQ'] })).toBe(4);
    expect(tvsMatching(groups, { platform: 'webos' })).toBe(2);
    expect(tvsMatching(groups, { platform: 'tizen', countries: ['AQ', 'ZW'] })).toBe(2);
    // A TV with no version is in no version range, either end.
    expect(tvsMatching(groups, { versions: { min: '9.8.7' } })).toBe(3);
    expect(tvsMatching(groups, { versions: { max: '9.8.6' } })).toBe(1);
    expect(tvsBelow(groups, 'tizen', '9.8.7')).toBe(1);
    expect(tvsBelow(groups, 'webos', '9.8.7')).toBe(0);
    expect(tvsBelow(groups, 'webos', '9.8.8')).toBe(2);
  });
});

describe('the draft', () => {
  const audits = async () =>
    (await adminOwner.query<{ action: string; outcome: string; after: unknown; session: boolean }>(`SELECT a."action" AS action, a."outcome" AS outcome, a."after" AS after, a."sessionHash" = $1 AS session FROM "AdminAudit" AS a WHERE a."action" LIKE 'control.%' AND a."id" > $2 ORDER BY a."id"`, [secretHash(cookie), mark.toString()])).rows;
  const lockRule = { id: 'aq-lock', match: { countries: ['AQ'] }, lock: true, from: Date.UTC(2027, 0, 1) };

  it('starts from the live config, one at a time, and the page reads it with no write', async () => {
    const started = await actions.startDraftAction();
    expect(started).toMatchObject({ ok: true, revision: 0 });
    const id = (started as { id: string }).id;
    expect(id).toMatch(/^d[0-9a-f]{32}$/);
    const live = await panelLiveConfig(reader, false);
    const row = await db.configDraft.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ doc: draftText(draftOf(live.doc)), baseId: live.releaseId ?? 'bundled', baseIssuedAt: new Date(live.doc.issuedAt), revision: 0, sessionHash: secretHash(cookie), updatedAt: new Date(START) });
    expect(await actions.startDraftAction()).toStrictEqual({ ok: false, reason: 'exists' });
    expect(await db.configDraft.count()).toBe(1);
    const view = await controlView(adminReader, reader, false, START);
    expect(view.draft).toMatchObject({ id, revision: 0, problems: [] });
    expect(view.draft?.draft).toStrictEqual(draftOf(live.doc));
    expect(view.live.doc).toStrictEqual(live.doc);
    expect(mine(view.groups)).toHaveLength(4);
    expect(await audits()).toStrictEqual([
      { action: 'control.start', outcome: 'start', after: null, session: true },
      { action: 'control.start', outcome: 'ok', after: { baseId: live.releaseId ?? 'bundled', revision: 0 }, session: true },
      { action: 'control.start', outcome: 'start', after: null, session: true },
      { action: 'control.start', outcome: 'refused', after: { reason: 'exists' }, session: true },
    ]);
  });

  it('saves an edit at the revision shown, refuses a stale one and a refused edit, and audits no host', async () => {
    const { id } = (await actions.startDraftAction()) as { id: string };
    clock += 1000;
    expect(await actions.saveDraftAction({ id, revision: 0, edit: { kind: 'lock.add', place: 'first', rule: lockRule } })).toStrictEqual({ ok: true, id, revision: 1 });
    expect((await currentDraft(db))?.draft?.licence?.rules).toStrictEqual([lockRule]);
    expect(await db.configDraft.findUniqueOrThrow({ where: { id } })).toMatchObject({ revision: 1, updatedAt: new Date(START + 1000) });
    // A form from the page before that save: refused, and the draft is as it was.
    expect(await actions.saveDraftAction({ id, revision: 0, edit: { kind: 'grace', days: 3 } })).toStrictEqual({ ok: false, reason: 'stale' });
    // An announcement without its message: refused with the module's reason.
    expect(await actions.saveDraftAction({ id, revision: 1, edit: { kind: 'kill.add', rule: { id: 'hello', match: {}, mode: 'notice' } } })).toMatchObject({ ok: false, reason: 'refused', refused: 'bad-rule' });
    expect(await actions.saveDraftAction({ id, revision: 1, edit: { kind: 'block', hosts: ['provider.example'] } })).toStrictEqual({ ok: true, id, revision: 2, hosts: { changed: ['provider.example'], unchanged: [] } });
    const draft = (await currentDraft(db))?.draft;
    expect(draft?.licence?.graceDays).toBe(7);
    expect(draft?.kill).toStrictEqual([]);
    expect(draft?.blocklist.hashes).toHaveLength(1);
    // No draft of that id.
    expect(await actions.saveDraftAction({ id: `d${'0'.repeat(32)}`, revision: 0, edit: { kind: 'grace', days: 3 } })).toStrictEqual({ ok: false, reason: 'no-draft' });
    const rows = (await audits()).filter((row) => row.action === 'control.save');
    expect(rows).toStrictEqual([
      { action: 'control.save', outcome: 'start', after: null, session: true },
      { action: 'control.save', outcome: 'ok', after: { kind: 'lock.add', revision: 1 }, session: true },
      { action: 'control.save', outcome: 'start', after: null, session: true },
      { action: 'control.save', outcome: 'refused', after: { kind: 'grace', reason: 'stale' }, session: true },
      { action: 'control.save', outcome: 'start', after: null, session: true },
      { action: 'control.save', outcome: 'refused', after: { kind: 'kill.add', reason: 'bad-rule' }, session: true },
      { action: 'control.save', outcome: 'start', after: null, session: true },
      { action: 'control.save', outcome: 'ok', after: { kind: 'block', revision: 2 }, session: true },
      { action: 'control.save', outcome: 'start', after: null, session: true },
      { action: 'control.save', outcome: 'refused', after: { kind: 'grace', reason: 'no-draft' }, session: true },
    ]);
    const all = await adminOwner.query<{ text: string }>(`SELECT a::text AS text FROM "AdminAudit" AS a WHERE a."id" > $1`, [mark.toString()]);
    expect(all.rows.some((row) => row.text.includes('provider.example'))).toBe(false);
  });

  it('refuses a bad input and writes nothing', async () => {
    const { id } = (await actions.startDraftAction()) as { id: string };
    const before = (await audits()).length;
    for (const input of [
      undefined,
      { id: 'd123', revision: 0, edit: { kind: 'grace', days: 3 } },
      { id, revision: -1, edit: { kind: 'grace', days: 3 } },
      { id, revision: 0.5, edit: { kind: 'grace', days: 3 } },
      { id, revision: '0', edit: { kind: 'grace', days: 3 } },
      { id, revision: 0, edit: { kind: 'nope' } },
      { id, revision: 0, edit: { kind: 'grace', days: '3' } },
      { id, revision: 0, edit: { kind: 'block', hosts: [] } },
      { id, revision: 0, edit: { kind: 'block', hosts: Array.from({ length: 101 }, (_, i) => `h${i}.example`) } },
      { id, revision: 0, edit: { kind: 'lock.add', rule: lockRule, place: 'middle' } },
      { id, revision: 0, edit: { kind: 'minVersion', platform: 'browser', version: '1.0.0' } },
    ]) {
      expect(await actions.saveDraftAction(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await actions.discardDraftAction({ id: 'nope' })).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await audits()).toHaveLength(before);
    expect(await db.configDraft.findUniqueOrThrow({ where: { id } })).toMatchObject({ revision: 0 });
  });

  it('discards the draft, then Start may make another', async () => {
    const { id } = (await actions.startDraftAction()) as { id: string };
    expect(await actions.discardDraftAction({ id })).toStrictEqual({ ok: true, id, revision: 0 });
    expect(await db.configDraft.count()).toBe(0);
    expect(await actions.discardDraftAction({ id })).toStrictEqual({ ok: false, reason: 'no-draft' });
    expect(await currentDraft(db)).toBeNull();
    expect(await actions.startDraftAction()).toMatchObject({ ok: true });
    expect((await audits()).filter((row) => row.action === 'control.discard')).toStrictEqual([
      { action: 'control.discard', outcome: 'start', after: null, session: true },
      { action: 'control.discard', outcome: 'ok', after: { revision: 0 }, session: true },
      { action: 'control.discard', outcome: 'start', after: null, session: true },
      { action: 'control.discard', outcome: 'refused', after: { reason: 'no-draft' }, session: true },
    ]);
  });

  it('needs a step-up from the last 5 minutes for each', async () => {
    const { id } = (await actions.startDraftAction()) as { id: string };
    clock += STEP_UP_MS;
    const stepUp = { ok: false, refused: 'stepup' };
    expect(await actions.startDraftAction()).toStrictEqual(stepUp);
    expect(await actions.saveDraftAction({ id, revision: 0, edit: { kind: 'grace', days: 3 } })).toStrictEqual(stepUp);
    expect(await actions.discardDraftAction({ id })).toStrictEqual(stepUp);
    expect(await db.configDraft.findUniqueOrThrow({ where: { id } })).toMatchObject({ revision: 0 });
  });

  it('keeps a draft row to its CHECKs: the id’s form and a revision of 0 or more', async () => {
    const row = (id: string, revision: number) => db.configDraft.create({ data: { id, doc: '{}', baseId: 'bundled', baseIssuedAt: new Date(START), revision, sessionHash: 'h' } });
    await expect(row('d123', 0)).rejects.toThrow(/ConfigDraft_id/);
    await expect(row(`D${'a'.repeat(32)}`, 0)).rejects.toThrow(/ConfigDraft_id/);
    await expect(row(`d${'a'.repeat(32)}`, -1)).rejects.toThrow(/ConfigDraft_revision/);
    await row(`d${'a'.repeat(32)}`, 0);
    expect(await db.configDraft.count()).toBe(1);
  });
});
