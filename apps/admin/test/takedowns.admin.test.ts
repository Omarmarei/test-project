import { blocklistHash } from '@lablo/crypto';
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
import { dayOf, ruleState, takedownOf, takedownView } from '../src/server/takedowns';
import { asRole, MAIN_ROLE, RUNTIME_ROLE } from './admin-db';
import { committedDoc, DEV_KEY, signed } from './config-files';

/**
 * The takedown register (RELAY step 94g4) against both real databases: a notice recorded in the
 * main database's `Takedown` as `lablo_admin` through its action and the one wrapper, only once its
 * rule is in the draft (the panel's own `ConfigDraft`) or the live config; each field checked; a
 * step-up needed; audited without the host or the sender; and the page's rows with where each
 * rule is now.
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

const START = Date.UTC(2026, 11, 13, 9, 0, 0);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const SALT = (committedDoc.blocklist as { salt: string }).salt;

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
/** The main database as `lablo_admin`: the record's INSERT. */
let writer: MainDb;
let clock = START;
let mark = 0n;

/** A notice as the form sends it, with `over` on top. */
const notice = (over: Record<string, unknown> = {}) => ({ host: 'tv.example.net', requester: 'Northwind Rights Agency', reference: 'NW-2026-0042', receivedOn: '2026-12-12', action: 'blocklist', ruleId: '', ...over });

const ends = async () =>
  (await adminOwner.query<{ outcome: string; before: unknown; after: unknown }>(`SELECT a."outcome" AS outcome, a."before" AS before, a."after" AS after FROM "AdminAudit" AS a WHERE a."action" = 'takedown.add' AND a."outcome" <> 'start' AND a."id" > $1 ORDER BY a."id"`, [mark.toString()])).rows;

/** A draft started from the live config, then blocking `hosts`. */
async function draftBlocking(hosts: readonly string[]): Promise<string> {
  const started = (await actions.startDraftAction()) as { id: string };
  expect(await actions.saveDraftAction({ id: started.id, revision: 0, edit: { kind: 'block', hosts } })).toMatchObject({ ok: true, revision: 1 });
  return started.id;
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
  await owner.takedown.deleteMany({});
  await owner.configRelease.deleteMany({ where: { keyId: DEV_KEY } });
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
  await adminOwner.query('DELETE FROM "ConfigDraft"');
  await owner.takedown.deleteMany({});
  await owner.configRelease.deleteMany({ where: { keyId: DEV_KEY } });
  request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

describe('a record', () => {
  it('is stored as lablo_admin once its rule is in the draft, and audited without the host or the sender', async () => {
    await draftBlocking(['tv.example.net']);
    // Written the way a notice writes it: the host is stored as the blocklist reads it.
    const first = await actions.addTakedownAction(notice({ host: ' TV.Example.NET. ', requester: ' Northwind Rights Agency ' }));
    expect(first).toMatchObject({ ok: true });
    const id = (first as { id: string }).id;
    expect(id).toMatch(/^t[0-9a-f]{32}$/);
    expect(await owner.takedown.findUniqueOrThrow({ where: { id } })).toStrictEqual({
      id,
      host: 'tv.example.net',
      requester: 'Northwind Rights Agency',
      reference: 'NW-2026-0042',
      receivedOn: new Date('2026-12-12T00:00:00.000Z'),
      action: 'blocklist',
      ruleId: null,
      createdAt: new Date(START),
    });
    // A name under the blocked host is blocked too.
    expect(await actions.addTakedownAction(notice({ host: 'live.tv.example.net', reference: 'NW-2026-0043' }))).toMatchObject({ ok: true });
    // Neither the draft nor the live config blocks this host or holds this kill rule: refused, nothing stored.
    expect(await actions.addTakedownAction(notice({ host: 'other.example.org' }))).toStrictEqual({ ok: false, reason: 'not-linked' });
    expect(await actions.addTakedownAction(notice({ action: 'kill', ruleId: 'nw-notice' }))).toStrictEqual({ ok: false, reason: 'not-linked' });
    // No action needs no rule.
    expect(await actions.addTakedownAction(notice({ host: 'quiet.example.org', action: 'none', receivedOn: '2026-12-14' }))).toMatchObject({ ok: true });
    expect(await owner.takedown.count()).toBe(3);
    const said = (action: string, ruleId: string | null, receivedOn = '2026-12-12') => ({ action, ruleId, receivedOn });
    expect(await ends()).toStrictEqual([
      { outcome: 'ok', before: said('blocklist', null), after: said('blocklist', null) },
      { outcome: 'ok', before: said('blocklist', null), after: said('blocklist', null) },
      { outcome: 'refused', before: said('blocklist', null), after: { reason: 'not-linked' } },
      { outcome: 'refused', before: said('kill', 'nw-notice'), after: { reason: 'not-linked' } },
      { outcome: 'ok', before: said('none', null, '2026-12-14'), after: said('none', null, '2026-12-14') },
    ]);
    const all = await adminOwner.query<{ text: string }>(`SELECT a::text AS text FROM "AdminAudit" AS a WHERE a."id" > $1`, [mark.toString()]);
    expect(all.rows.length).toBeGreaterThan(0);
    expect(all.rows.filter((row) => /example|Northwind|NW-2026/.test(row.text))).toStrictEqual([]);
  });

  it('names the field it refuses, with no audit and nothing stored', async () => {
    await draftBlocking(['tv.example.net']);
    for (const input of [undefined, null, 'tv.example.net', [notice()]]) expect(await actions.addTakedownAction(input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    const cases: Array<[string, Record<string, unknown>]> = [
      ['host', { host: '' }],
      ['host', { host: 'tv example.net' }],
      ['host', { host: 'http://tv.example.net/live' }],
      ['host', { host: 5 }],
      ['requester', { requester: '   ' }],
      ['requester', { requester: 'x'.repeat(201) }],
      ['requester', { requester: 'Northwind\nRights' }],
      ['reference', { reference: '' }],
      ['reference', { reference: undefined }],
      ['receivedOn', { receivedOn: '2026-02-30' }],
      ['receivedOn', { receivedOn: '2025-12-31' }],
      ['receivedOn', { receivedOn: '12/12/2026' }],
      ['receivedOn', { receivedOn: '2026-12-15' }],
      ['action', { action: 'delete' }],
      ['action', { action: undefined }],
      ['ruleId', { action: 'kill', ruleId: '' }],
      ['ruleId', { action: 'kill', ruleId: 'NW-Notice' }],
      ['ruleId', { action: 'blocklist', ruleId: 'nw-notice' }],
      ['ruleId', { action: 'none', ruleId: 'nw-notice' }],
    ];
    for (const [field, over] of cases) expect(await actions.addTakedownAction(notice(over)), JSON.stringify(over)).toStrictEqual({ ok: false, reason: 'field', field });
    // The longest texts, and the day after the server's (a notice's time zone may be ahead of UTC).
    expect(await actions.addTakedownAction(notice({ requester: 'x'.repeat(200), reference: 'y'.repeat(200), receivedOn: '2026-12-14' }))).toMatchObject({ ok: true });
    expect(await owner.takedown.count()).toBe(1);
    expect((await ends()).map((row) => row.outcome)).toStrictEqual(['ok']);
  });

  it('needs a step-up from the last 5 minutes', async () => {
    await draftBlocking(['tv.example.net']);
    clock += STEP_UP_MS;
    expect(await actions.addTakedownAction(notice())).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await owner.takedown.count()).toBe(0);
  });
});

describe('the register’s rows', () => {
  it('say where each rule is now: live, in the draft only, or gone; newest day first', async () => {
    // A live release (dev-signed: the panel runs off Vercel here) with a kill rule and a blocked host.
    const release = signed(1, 'dev', { kill: [{ id: 'nw-notice', match: { countries: ['AQ'] }, mode: 'disable-playback' }], blocklist: { salt: SALT, hashes: [blocklistHash(SALT, 'live.example.net')] } });
    const { file: _file, ...row } = release;
    await owner.configRelease.create({ data: row });
    const draftId = await draftBlocking(['draft.example.net']);
    const record = async (over: Record<string, unknown>) => expect(await actions.addTakedownAction(notice(over))).toMatchObject({ ok: true });
    await record({ host: 'kill.example.net', action: 'kill', ruleId: 'nw-notice', receivedOn: '2026-12-10' });
    await record({ host: 'live.example.net', receivedOn: '2026-12-11' });
    await record({ host: 'draft.example.net', receivedOn: '2026-12-12' });
    await record({ host: 'quiet.example.net', action: 'none', receivedOn: '2026-12-09' });
    const view = async () => takedownView(db, writer, false);
    const states = async () => (await view()).rows.map((one) => `${one.receivedOn} ${one.host} ${one.action} ${String(one.ruleId)} ${String(one.state)}`);
    expect(await states()).toStrictEqual([
      '2026-12-12 draft.example.net blocklist null draft',
      '2026-12-11 live.example.net blocklist null live',
      '2026-12-10 kill.example.net kill nw-notice live',
      '2026-12-09 quiet.example.net none null null',
    ]);
    expect((await view()).total).toBe(4);
    // The draft discarded before it was signed: its host is no longer blocked anywhere.
    expect(await actions.discardDraftAction({ id: draftId })).toMatchObject({ ok: true });
    expect((await states())[0]).toBe('2026-12-12 draft.example.net blocklist null gone');
  });
});

describe('the checks, without a database', () => {
  it('take a day that exists, from 2026 to the day after the clock’s', () => {
    expect(dayOf('2026-01-01', START)).toBe(Date.UTC(2026, 0, 1));
    expect(dayOf('2026-12-14', START)).toBe(Date.UTC(2026, 11, 14));
    expect(dayOf('2028-02-29', Date.UTC(2028, 2, 1))).toBe(Date.UTC(2028, 1, 29));
    for (const text of ['2025-12-31', '2026-12-15', '2027-02-29', '2026-13-01', '2026-00-10', '2026-1-1', ' 2026-12-12', '']) expect(dayOf(text, START), text).toBeNull();
    expect(dayOf(Date.UTC(2026, 11, 12), START)).toBeNull();
  });

  it('read a form with its texts trimmed and its host as the blocklist writes it', () => {
    expect(takedownOf(notice({ host: 'TV.EXAMPLE.NET.', reference: ' NW-1 ', action: 'kill', ruleId: ' nw-notice ' }), START)).toStrictEqual({
      host: 'tv.example.net',
      requester: 'Northwind Rights Agency',
      reference: 'NW-1',
      receivedOn: Date.UTC(2026, 11, 12),
      action: 'kill',
      ruleId: 'nw-notice',
    });
    expect(takedownOf(notice({ host: '192.0.2.7', ruleId: null }), START)).toMatchObject({ host: '192.0.2.7', ruleId: null });
    expect(takedownOf(notice({ ruleId: undefined }), START)).toMatchObject({ action: 'blocklist', ruleId: null });
  });

  it('find a rule in the live config before the draft', () => {
    const rules = (hosts: readonly string[], kill: readonly string[]) => ({ blocklist: { salt: 's', hashes: hosts.map((host) => blocklistHash('s', host)) }, kill: kill.map((id) => ({ id })) });
    const blocked = { host: 'a.b.example.net', action: 'blocklist' as const, ruleId: null };
    expect(ruleState(blocked, rules(['b.example.net'], []), null)).toBe('live');
    expect(ruleState(blocked, rules([], []), rules(['example.net'], []))).toBe('draft');
    expect(ruleState(blocked, rules(['c.example.net'], []), rules([], ['a']))).toBe('gone');
    // Another salt's hash of the same host blocks nothing.
    expect(ruleState(blocked, { blocklist: { salt: 't', hashes: [blocklistHash('s', 'a.b.example.net')] }, kill: [] }, null)).toBe('gone');
    const kill = { host: 'x.example.net', action: 'kill' as const, ruleId: 'nw' };
    expect(ruleState(kill, rules(['x.example.net'], ['nw']), null)).toBe('live');
    expect(ruleState(kill, rules(['x.example.net'], ['nw-2']), rules([], ['nw']))).toBe('draft');
    expect(ruleState(kill, rules(['x.example.net'], []), rules([], []))).toBe('gone');
    expect(ruleState({ host: 'x.example.net', action: 'none', ruleId: null }, rules(['x.example.net'], []), null)).toBeNull();
  });
});
