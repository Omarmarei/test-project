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
import { dayOf, eventAllowed, hourOf, hoursLeft, ruleState, takedownNow, takedownOf, takedownView, workingDaysOn } from '../src/server/takedowns';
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
const notice = (over: Record<string, unknown> = {}) => ({ host: 'tv.example.net', requester: 'Northwind Rights Agency', reference: 'NW-2026-0042', receivedOn: '2026-12-12', receivedAt: '2026-12-12T10:30', action: 'blocklist', ruleId: '', by: 'Duty officer', ...over });
/** 2026-12-12 10:30 in Cairo (UTC+2 in December). */
const CAME = Date.UTC(2026, 11, 12, 8, 30);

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
  await owner.takedownEvent.deleteMany({});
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
  await owner.takedownEvent.deleteMany({});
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
      about: 'host',
      named: null,
      source: 'notice',
      facts: null,
      known: false,
    });
    // The hour it came and the decision, each an event of its own.
    expect((await owner.takedownEvent.findMany({ where: { takedownId: id }, orderBy: { at: 'asc' } })).map(({ kind, at, by, reason, action, ruleId }) => ({ kind, at, by, reason, action, ruleId }))).toStrictEqual([
      { kind: 'received', at: new Date(CAME), by: 'Duty officer', reason: null, action: null, ruleId: null },
      { kind: 'decided', at: new Date(START), by: 'Duty officer', reason: null, action: 'blocklist', ruleId: null },
    ]);
    // A name under the blocked host is blocked too.
    expect(await actions.addTakedownAction(notice({ host: 'live.tv.example.net', reference: 'NW-2026-0043' }))).toMatchObject({ ok: true });
    // Neither the draft nor the live config blocks this host or holds this kill rule: refused, nothing stored.
    expect(await actions.addTakedownAction(notice({ host: 'other.example.org' }))).toStrictEqual({ ok: false, reason: 'not-linked' });
    expect(await actions.addTakedownAction(notice({ action: 'kill', ruleId: 'nw-notice' }))).toStrictEqual({ ok: false, reason: 'not-linked' });
    // No action needs no rule, and a reason.
    expect(await actions.addTakedownAction(notice({ host: 'quiet.example.org', action: 'none', receivedOn: '2026-12-14', reason: 'Northwind holds no right in it' }))).toMatchObject({ ok: true });
    expect(await owner.takedown.count()).toBe(3);
    const said = (action: string, ruleId: string | null, receivedOn = '2026-12-12') => ({ action, ruleId, about: 'host', source: 'notice', receivedOn });
    expect(await ends()).toStrictEqual([
      { outcome: 'ok', before: said('blocklist', null), after: said('blocklist', null) },
      { outcome: 'ok', before: said('blocklist', null), after: said('blocklist', null) },
      { outcome: 'refused', before: said('blocklist', null), after: { reason: 'not-linked' } },
      { outcome: 'refused', before: said('kill', 'nw-notice'), after: { reason: 'not-linked' } },
      { outcome: 'ok', before: said('none', null, '2026-12-14'), after: said('none', null, '2026-12-14') },
    ]);
    const all = await adminOwner.query<{ text: string }>(`SELECT a::text AS text FROM "AdminAudit" AS a WHERE a."id" > $1`, [mark.toString()]);
    expect(all.rows.length).toBeGreaterThan(0);
    expect(all.rows.filter((row) => /example|Northwind|NW-2026|Duty/.test(row.text))).toStrictEqual([]);
  });

  it('keeps a notice about a code or a seller, an order, and our own finding with its facts', async () => {
    // A code's notice names its household by ID: a Lablo code typed there is refused.
    expect(await actions.addTakedownAction(notice({ about: 'code', host: '', named: 'K7QW-M2TZ-9XBP', action: 'pending' }))).toStrictEqual({ ok: false, reason: 'field', field: 'named' });
    const code = await actions.addTakedownAction(notice({ about: 'code', host: '', named: 'HH7kQ2mZ9xBpW4tY6cN8vR3sL5jD1fG0aE_uI-oPq2w', action: 'pending' }));
    expect(code).toMatchObject({ ok: true });
    expect(await owner.takedown.findUniqueOrThrow({ where: { id: (code as { id: string }).id } })).toMatchObject({ about: 'code', host: null, named: 'HH7kQ2mZ9xBpW4tY6cN8vR3sL5jD1fG0aE_uI-oPq2w', action: 'pending' });
    // Only the hour it came: the decision waits.
    expect(await owner.takedownEvent.count({ where: { takedownId: (code as { id: string }).id } })).toBe(1);
    expect(await actions.addTakedownAction(notice({ about: 'seller', host: '', named: 'Contoso Streams', source: 'order', action: 'none', reason: 'The order names no address we can block' }))).toMatchObject({ ok: true });
    const finding = await actions.addTakedownAction(notice({ host: 'quiet.example.org', source: 'finding', facts: 'Its own page sells sports channels\nwithout a licence', known: 'on', action: 'pending' }));
    expect(await owner.takedown.findUniqueOrThrow({ where: { id: (finding as { id: string }).id } })).toMatchObject({ source: 'finding', facts: 'Its own page sells sports channels\nwithout a licence', known: true });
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
      ['receivedAt', { receivedAt: '' }],
      ['receivedAt', { receivedAt: undefined }],
      ['receivedAt', { receivedAt: '2026-12-13T11:30' }],
      ['receivedAt', { receivedAt: '2025-12-31T23:00' }],
      ['action', { action: 'delete' }],
      ['action', { action: undefined }],
      ['about', { about: 'provider' }],
      ['named', { about: 'code', named: '' }],
      ['named', { named: 'K7QW-M2TZ-9XBP' }],
      ['action', { about: 'code', host: '', named: 'HH7kQ2mZ9xBpW4tY6cN8vR3sL5jD1fG0aE_uI-oPq2w' }],
      ['source', { source: 'rumour' }],
      ['facts', { source: 'finding' }],
      ['facts', { facts: 'x'.repeat(1001) }],
      ['by', { by: '' }],
      ['by', { by: 'x'.repeat(81) }],
      ['reason', { action: 'none' }],
      ['reason', { reason: 'x'.repeat(501) }],
      ['ruleId', { action: 'kill', ruleId: '' }],
      ['ruleId', { action: 'kill', ruleId: 'NW-Notice' }],
      ['ruleId', { action: 'blocklist', ruleId: 'nw-notice' }],
      ['ruleId', { action: 'none', ruleId: 'nw-notice' }],
    ];
    for (const [field, over] of cases) expect(await actions.addTakedownAction(notice(over)), JSON.stringify(over)).toStrictEqual({ ok: false, reason: 'field', field });
    // The longest texts, and the day after the server's (a notice's time zone may be ahead of UTC).
    expect(await actions.addTakedownAction(notice({ requester: 'x'.repeat(200), reference: 'y'.repeat(200), receivedOn: '2026-12-14', receivedAt: '2026-12-13T11:00' }))).toMatchObject({ ok: true });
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
    await record({ host: 'quiet.example.net', action: 'none', receivedOn: '2026-12-09', reason: 'Not a host we can reach' });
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

describe('what happens later', () => {
  const HOUR = 3_600_000;
  const later = (takedownId: string, over: Record<string, unknown>) => actions.addTakedownEventAction({ takedownId, by: 'Deputy', ...over });
  const rowOf = async (id: string) => (await takedownView(db, writer, false, clock)).rows.find((row) => row.id === id)!;

  it('counts the hours left of 48 for a pending notice, weekends counted, red at 24, until it is decided', async () => {
    // The notice came on Thursday 2026-12-10 at 20:00 UTC; the weekend is counted like any day.
    const thursday = Date.UTC(2026, 11, 10, 20, 0);
    clock = thursday + 10 * 60_000;
    request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
    const id = ((await actions.addTakedownAction(notice({ receivedOn: '2026-12-10', receivedAt: '2026-12-10T22:00', action: 'pending' }))) as { id: string }).id;
    expect((await rowOf(id)).hoursLeft).toBe(47);
    expect((await rowOf(id)).allowed).toStrictEqual(['decided']);
    clock = thursday + 24 * HOUR;
    expect((await rowOf(id)).hoursLeft).toBe(24);
    clock = thursday + 49 * HOUR;
    expect((await rowOf(id)).hoursLeft).toBe(-1);
    // Decided on Saturday: a block needs its rule, "no action" a reason.
    request.cookies.set(SESSION_COOKIE, await createSession(db, 'passkey', clock));
    expect(await later(id, { kind: 'decided', action: 'blocklist' })).toStrictEqual({ ok: false, reason: 'not-linked' });
    expect(await later(id, { kind: 'decided', action: 'none' })).toStrictEqual({ ok: false, reason: 'field', field: 'reason' });
    expect(await later(id, { kind: 'live' })).toStrictEqual({ ok: false, reason: 'not-now' });
    await draftBlocking(['tv.example.net']);
    expect(await later(id, { kind: 'decided', action: 'blocklist' })).toMatchObject({ ok: true });
    const decided = await rowOf(id);
    expect(decided).toMatchObject({ action: 'blocklist', state: 'draft', hoursLeft: null, allowed: ['live', 'objection', 'removed'] });
    expect(decided.now.decidedAt).toStrictEqual(new Date(thursday + 49 * HOUR));
    // Decided once only.
    expect(await later(id, { kind: 'decided', action: 'none', reason: 'changed my mind' })).toStrictEqual({ ok: false, reason: 'not-now' });
  });

  it('gives an objection’s lift day 10 working days on, needs a reason for a lift, and never offers one for a known address', async () => {
    await draftBlocking(['tv.example.net', 'known.example.net']);
    const id = ((await actions.addTakedownAction(notice())) as { id: string }).id;
    expect(await later(id, { kind: 'objection' })).toStrictEqual({ ok: false, reason: 'field', field: 'reason' });
    // Passed on on Sunday 2026-12-13 (Cairo): Monday 14 to Thursday 17 is 4, Sunday 20 to Thursday 24 is 9, Sunday 27 the 10th.
    expect(await later(id, { kind: 'objection', reason: 'The provider says it holds a licence' })).toMatchObject({ ok: true });
    expect((await rowOf(id)).liftOn).toBe('2026-12-27');
    expect(await later(id, { kind: 'removed' })).toStrictEqual({ ok: false, reason: 'field', field: 'reason' });
    expect(await later(id, { kind: 'removed', reason: '10 working days passed with no court asked' })).toMatchObject({ ok: true });
    expect(await rowOf(id)).toMatchObject({ liftOn: null, allowed: [] });
    expect(await later(id, { kind: 'removed', reason: 'again' })).toStrictEqual({ ok: false, reason: 'not-now' });
    // An address known to infringe: an objection is kept, a lift is never offered nor taken.
    const known = ((await actions.addTakedownAction(notice({ host: 'known.example.net', known: 'on' }))) as { id: string }).id;
    expect((await rowOf(known)).allowed).toStrictEqual(['live', 'objection']);
    expect(await later(known, { kind: 'removed', reason: 'objection' })).toStrictEqual({ ok: false, reason: 'not-now' });
    expect(await later(`t${'0'.repeat(32)}`, { kind: 'live' })).toStrictEqual({ ok: false, reason: 'not-found' });
    for (const input of [undefined, { takedownId: 'x', kind: 'live', by: 'D' }, { takedownId: known, kind: 'received', by: 'D' }]) expect(await actions.addTakedownEventAction(input), JSON.stringify(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    expect(await later(known, { kind: 'live', by: '' })).toStrictEqual({ ok: false, reason: 'field', field: 'by' });
    // Audited with ids only.
    const events = await adminOwner.query<{ text: string }>(`SELECT a::text AS text FROM "AdminAudit" AS a WHERE a."action" = 'takedown.event' AND a."id" > $1`, [mark.toString()]);
    expect(events.rows.length).toBeGreaterThan(0);
    expect(events.rows.filter((row) => /example|licence|court|Deputy/.test(row.text))).toStrictEqual([]);
  });

  it('shows an old notice, with no events, as before the hours were kept', async () => {
    await owner.takedown.create({ data: { id: `t${'a'.repeat(32)}`, host: 'old.example.net', requester: 'R', reference: 'F', receivedOn: new Date(Date.UTC(2026, 11, 1)), action: 'none' } });
    const old = await rowOf(`t${'a'.repeat(32)}`);
    expect(old).toMatchObject({ events: [], hoursLeft: null, allowed: [] });
    expect(old.now.receivedAt).toBeNull();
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
      about: 'host',
      host: 'tv.example.net',
      named: null,
      source: 'notice',
      facts: null,
      known: false,
      requester: 'Northwind Rights Agency',
      reference: 'NW-1',
      receivedOn: Date.UTC(2026, 11, 12),
      receivedAt: CAME,
      action: 'kill',
      ruleId: 'nw-notice',
      by: 'Duty officer',
      reason: null,
    });
    expect(takedownOf(notice({ host: '192.0.2.7', ruleId: null }), START)).toMatchObject({ host: '192.0.2.7', ruleId: null });
    expect(takedownOf(notice({ ruleId: undefined }), START)).toMatchObject({ action: 'blocklist', ruleId: null });
  });

  it('read the hour a notice came in Cairo time, never later than now', () => {
    expect(hourOf('2026-12-12T10:30', START)).toBe(CAME);
    // Summer time: Cairo is UTC+3.
    expect(hourOf('2026-07-01T12:00', START)).toBe(Date.UTC(2026, 6, 1, 9, 0));
    for (const text of ['', '2026-12-12', '2026-12-13T11:11', '2025-12-31T23:59', 'soon']) expect(hourOf(text, START), text).toBeNull();
  });

  it('count the 48 hours with weekends, and 10 working days from Sunday to Thursday', () => {
    expect(hoursLeft(CAME, CAME)).toBe(48);
    expect(hoursLeft(CAME, CAME + 1)).toBe(47);
    expect(hoursLeft(CAME, CAME + 48 * 3_600_000)).toBe(0);
    expect(hoursLeft(CAME, CAME + 48 * 3_600_000 + 1)).toBe(-1);
    // Passed on on a Thursday (Cairo): Sunday 20 to Thursday 24 is 5, Sunday 27 to Thursday 31 is 10.
    expect(workingDaysOn(Date.UTC(2026, 11, 17, 12), 10)).toBe('2026-12-31');
    // On a Friday evening in UTC that is already Saturday in Cairo: the count starts on Sunday either way.
    expect(workingDaysOn(Date.UTC(2026, 11, 18, 23), 1)).toBe('2026-12-20');
    // Sunday 23:30 in Cairo is still Sunday: the next working day is Monday.
    expect(workingDaysOn(Date.UTC(2026, 11, 20, 21, 30), 1)).toBe('2026-12-21');
  });

  it('allow a decision only while pending, and a lift only of a block, not twice, never of a known address', () => {
    const at = new Date(CAME);
    const event = (kind: 'received' | 'decided' | 'live' | 'objection' | 'removed', action: 'blocklist' | 'kill' | 'none' | null = null) => ({ kind, at, by: 'D', reason: null, action, ruleId: action === 'kill' ? 'nw' : null });
    const pending = takedownNow({ action: 'pending', ruleId: null }, [event('received')]);
    expect(pending.action).toBe('pending');
    expect(['decided', 'live', 'objection', 'removed'].filter((kind) => eventAllowed(kind as 'decided', pending, false))).toStrictEqual(['decided']);
    const blocked = takedownNow({ action: 'pending', ruleId: null }, [event('received'), event('decided', 'kill')]);
    expect(blocked).toMatchObject({ action: 'kill', ruleId: 'nw' });
    expect(['decided', 'live', 'objection', 'removed'].filter((kind) => eventAllowed(kind as 'decided', blocked, false))).toStrictEqual(['live', 'objection', 'removed']);
    expect(eventAllowed('removed', blocked, true)).toBe(false);
    const none = takedownNow({ action: 'none', ruleId: null }, []);
    expect(['decided', 'live', 'objection', 'removed'].filter((kind) => eventAllowed(kind as 'decided', none, false))).toStrictEqual([]);
    const lifted = takedownNow({ action: 'blocklist', ruleId: null }, [event('live'), event('removed')]);
    expect(['decided', 'live', 'objection', 'removed'].filter((kind) => eventAllowed(kind as 'decided', lifted, false))).toStrictEqual([]);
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
