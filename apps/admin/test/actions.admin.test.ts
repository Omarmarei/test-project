import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import { failureAlert, loginAlert } from '../src/server/attempts';
import type { AdminDb } from '../src/server/db';
import type { PasskeyDeps } from '../src/server/factors';
import { PASSKEY_ALERT } from '../src/server/factors';
import { guardedRoute, pageSession, requirePageSession } from '../src/server/guarded';
import { LIMIT_FAILURES, LIMIT_MS } from '../src/server/limits';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, SESSION_IDLE_MS, STEP_UP_MS } from '../src/server/session';
import { issueSetupToken } from '../src/server/setup-token';
import { hotp, totpStep } from '../src/server/totp';
import { RUNTIME_ROLE } from './admin-db';
import { SoftAuthenticator } from './authenticator';

/**
 * The panel's server actions through the one wrapper (RELAY step 94a4), against a real Postgres as
 * the runtime role. Next's request (`next/headers`: the Origin and the cookie jar), its redirect
 * and the process's dependencies (`panelDeps`) are stood in for; everything else is the panel's.
 */

const request = vi.hoisted(() => ({
  origin: null as string | null,
  cookies: new Map<string, string>(),
  set: [] as { name: string; value: string; maxAge: number; secure?: boolean; path?: string; httpOnly?: boolean; sameSite?: string }[],
}));
const live = vi.hoisted(() => ({ deps: null as unknown }));
const Redirected = vi.hoisted(
  () =>
    class Redirected extends Error {
      constructor(readonly to: string) {
        super(`redirect to ${to}`);
      }
    },
);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(request.origin === null ? {} : { origin: request.origin })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = request.cookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (cookie: (typeof request.set)[number]) => {
        request.set.push(cookie);
        if (cookie.maxAge === 0) request.cookies.delete(cookie.name);
        else request.cookies.set(cookie.name, cookie.value);
      },
    }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));
vi.mock('../src/server/live', () => ({ panelDeps: () => live.deps }));

const url = inject('adminDatabaseUrl');
let owner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
const START = Date.UTC(2026, 11, 12, 9, 0, 0);
let clock = START;
let alerts: string[] = [];
let mark = 0n;
const KEY = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex'));
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const EVIL = 'https://evil.example';

beforeAll(async () => {
  owner = new pg.Client({ connectionString: url });
  await owner.connect();
  pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  const deps: PasskeyDeps = {
    db,
    totpKey: KEY,
    site: SITE,
    alert: (text) => {
      alerts.push(text);
      return Promise.resolve();
    },
    now: () => clock,
  };
  live.deps = deps;
});

afterAll(async () => {
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await owner.end();
});

beforeEach(async () => {
  clock = START;
  alerts = [];
  request.origin = SITE.origin;
  request.cookies.clear();
  request.set = [];
  // The audit can't be emptied (append-only, even for the owner): each test reads the rows after its mark.
  await owner.query(
    'DELETE FROM "AdminTotp"; DELETE FROM "AdminRecovery"; DELETE FROM "AdminSession"; DELETE FROM "AdminLock"; DELETE FROM "AdminChallenge"; DELETE FROM "AdminSetup"; DELETE FROM "AdminPasskey"; DELETE FROM "AdminFailure"',
  );
  mark = BigInt((await owner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

const ownerQuery = (sql: string, values?: unknown[]) => owner.query(sql, values);
const count = async (table: string): Promise<number> => (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0]?.n ?? -1;

interface AuditRow {
  id: string;
  action: string;
  outcome: string;
  reason: string | null;
  target: string | null;
  startId: string | null;
  sessionHash: string | null;
  after: unknown;
}
async function auditRows(): Promise<AuditRow[]> {
  // Ordered by the table's bigint id: a bare ORDER BY "id" would sort the text alias, putting 100 before 99.
  const { rows } = await owner.query<AuditRow>(
    'SELECT "id"::text AS id, "action", "outcome", "reason", "target", "startId"::text AS "startId", "sessionHash", "after" FROM "AdminAudit" WHERE "id" > $1 ORDER BY "AdminAudit"."id"',
    [mark.toString()],
  );
  return rows;
}
const brief = (rows: AuditRow[]) => rows.map((row) => `${row.action} ${row.outcome}${row.reason === null ? '' : ` ${row.reason}`}`);

function secretOf(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...text.replace(/ /g, '')].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Uint8Array.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

/** /setup through the actions, as the page does it: the session's cookie ends up in the jar. */
async function setUp(): Promise<{ auth: SoftAuthenticator; secret: Uint8Array; codes: readonly string[]; cookie: string }> {
  const issued = await issueSetupToken(ownerQuery, clock);
  const shown = await actions.startSetupAction(issued.token);
  if (!shown.ok) throw new Error('setup refused the token');
  const auth = new SoftAuthenticator(SITE);
  const secret = secretOf(shown.totp.text);
  const done = await actions.finishSetupAction({ token: issued.token, response: auth.register(shown.options.challenge), totpCode: hotp(secret, totpStep(clock)), passkeyLabel: 'Phone', totpLabel: 'App' });
  if (!done.ok) throw new Error(`setup refused: ${done.refused}`);
  const cookie = request.cookies.get(SESSION_COOKIE);
  if (cookie === undefined) throw new Error('setup set no cookie');
  alerts = [];
  // The setup used this step's code: the next one is the next step's.
  clock += 30_000;
  return { auth, secret, codes: done.codes, cookie };
}

/** Signs in with the passkey through the actions; gives the new cookie. */
async function passkeyLogin(auth: SoftAuthenticator): Promise<string> {
  const options = await actions.startPasskeyLoginAction();
  if (!('challenge' in options)) throw new Error('no challenge');
  expect(await actions.passkeyLoginAction(auth.answer(options.challenge))).toStrictEqual({ ok: true });
  return request.cookies.get(SESSION_COOKIE) ?? '';
}

describe('the Origin check on every action', () => {
  it('refuses a cross-origin or Origin-less POST to every export before anything else, and audits each', async () => {
    const { cookie } = await setUp();
    mark = BigInt((await auditRows()).at(-1)?.id ?? mark.toString());
    request.set = [];
    const challenges = await count('AdminChallenge');
    const names = Object.keys(actions);
    // 30, step 94c3b's block, unblock, freeze and unfreeze (a preview and a write each), step 94c5's Close,
    // step 94d2's batch make and close (a preview and a write each) and the code's reveal, and step
    // 94d3's key rotation (a preview and a write), step 94e2's five price writes (a preview and a write each),
    // step 94e3's portal tick (a preview and a write), step 94f3's red-list Close, step 94g2b's draft
    // start, save and discard, step 94g3's rollback and upload, step 94g4's takedown, step 94h2's store
    // status, step 94h3's notice set and end, step 94h5b's reports setting, the licence move (a
    // preview and a write), legal Task 13's takedown event and its code's stop (a preview and a write), and a warning's set and end
    // (a preview and a write each).
    expect(names.length).toBe(78);
    // A live, stepped-up session: only the Origin can refuse.
    for (const origin of [EVIL, null, `${SITE.origin}/`, 'http://joudy.lablo.example']) {
      request.origin = origin;
      for (const [name, action] of Object.entries(actions)) {
        request.cookies.set(SESSION_COOKIE, cookie);
        expect(await (action as (input?: unknown) => Promise<unknown>)({ token: 'x', code: '123456' }), `${name} from ${String(origin)}`).toStrictEqual({ ok: false, refused: 'origin' });
      }
    }
    expect(request.set).toStrictEqual([]);
    expect(await count('AdminChallenge')).toBe(challenges);
    expect(await count('AdminSession')).toBe(1);
    const rows = await auditRows();
    expect(rows).toHaveLength(4 * names.length);
    expect(new Set(rows.map((row) => `${row.outcome} ${row.reason}`))).toStrictEqual(new Set(['refused origin']));
    expect(alerts).toStrictEqual([]);
    // The panel's own origin passes.
    request.origin = SITE.origin;
    expect(await actions.signOutAction()).toStrictEqual({ ok: true });
  });
});

describe('sessions through the wrapper', () => {
  it('a session or write action without a live session is refused: no cookie, a stranger’s, an idle one or a signed-out one', async () => {
    const { auth, cookie } = await setUp();
    const guarded = [
      actions.startStepUpAction,
      actions.passkeyStepUpAction,
      actions.codeStepUpAction,
      actions.signOutAction,
      actions.signOutEverywhereAction,
      actions.deskSearchAction,
      actions.refundPreviewAction,
      actions.refundAction,
      actions.voucherClosePreviewAction,
      actions.voucherCloseAction,
      actions.seatRemovePreviewAction,
      actions.seatRemoveAction,
      actions.removalsResetPreviewAction,
      actions.removalsResetAction,
      actions.reissuePreviewAction,
      actions.reissueAction,
      actions.codeMailPreviewAction,
      actions.codeMailAction,
      actions.erasePreviewAction,
      actions.eraseAction,
      actions.forgetPreviewAction,
      actions.forgetAction,
      actions.emailHeldAction,
      actions.startAddPasskeyAction,
      actions.addPasskeyAction,
    ];
    const refusedAll = async (value: string | null): Promise<void> => {
      for (const action of guarded) {
        if (value === null) request.cookies.delete(SESSION_COOKIE);
        else request.cookies.set(SESSION_COOKIE, value);
        expect(await action({})).toStrictEqual({ ok: false, refused: 'session' });
      }
    };
    await refusedAll(null);
    await refusedAll('not-a-session');
    clock += SESSION_IDLE_MS;
    await refusedAll(cookie);
    // A new session, signed out: its cookie signs nothing in any more.
    const second = await passkeyLogin(auth);
    expect(await actions.signOutAction()).toStrictEqual({ ok: true });
    await refusedAll(second);
    expect(await count('AdminChallenge')).toBe(0);
  });

  it('signing out ends this session and its cookie; Sign out everywhere ends every session', async () => {
    const { auth, cookie: first } = await setUp();
    const second = await passkeyLogin(auth);
    const third = await passkeyLogin(auth);
    mark = BigInt((await auditRows()).at(-1)?.id ?? mark.toString());
    request.set = [];
    request.cookies.set(SESSION_COOKIE, third);
    expect(await actions.signOutAction()).toStrictEqual({ ok: true });
    // The browser's cookie ends with the same __Host- attributes.
    expect(request.set).toStrictEqual([{ name: SESSION_COOKIE, value: '', httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 0 }]);
    request.cookies.set(SESSION_COOKIE, third);
    expect(await pageSession()).toBeNull();
    request.cookies.set(SESSION_COOKIE, first);
    expect((await pageSession())?.tokenHash).toBe(secretHash(first));
    request.cookies.set(SESSION_COOKIE, second);
    expect(await actions.signOutEverywhereAction()).toStrictEqual({ ok: true });
    for (const value of [first, second, third]) {
      request.cookies.set(SESSION_COOKIE, value);
      expect(await pageSession()).toBeNull();
    }
    const { rows } = await owner.query<{ n: number }>('SELECT count(*)::int AS n FROM "AdminSession" WHERE "endedAt" IS NULL');
    expect(rows[0]?.n).toBe(0);
    const audit = await auditRows();
    expect(brief(audit)).toStrictEqual(['signout ok', 'signout.everywhere ok']);
    expect(audit.map((row) => row.sessionHash)).toStrictEqual([secretHash(third), secretHash(second)]);
    expect(audit[1]?.after).toStrictEqual({ ended: 2 });
  });

  it('a page without a session goes to /login; with one it gets the session', async () => {
    await expect(requirePageSession()).rejects.toMatchObject({ to: '/login' });
    request.cookies.set(SESSION_COOKIE, 'stranger');
    await expect(requirePageSession()).rejects.toMatchObject({ to: '/login' });
    const { cookie } = await setUp();
    request.cookies.set(SESSION_COOKIE, cookie);
    expect((await requirePageSession()).factor).toBe('passkey');
  });
});

describe('step-up and writes', () => {
  it('a write without a fresh step-up is refused; a passkey tap opens writes for 5 minutes; adding a passkey is audited in two rows and alerted', async () => {
    const { auth, cookie } = await setUp();
    clock = START + STEP_UP_MS;
    request.cookies.set(SESSION_COOKIE, cookie);
    mark = BigInt((await auditRows()).at(-1)?.id ?? mark.toString());
    expect(await actions.startAddPasskeyAction()).toStrictEqual({ ok: false, refused: 'stepup' });
    const spare = new SoftAuthenticator(SITE);
    expect(await actions.addPasskeyAction({ response: spare.register('made-up'), label: 'Spare' })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await count('AdminPasskey')).toBe(1);
    expect(await count('AdminChallenge')).toBe(0);
    const tap = await actions.startStepUpAction();
    if (!('challenge' in tap)) throw new Error('no challenge');
    expect(await actions.passkeyStepUpAction(auth.answer(tap.challenge))).toStrictEqual({ ok: true });
    const options = await actions.startAddPasskeyAction();
    if (!('challenge' in options)) throw new Error('no challenge');
    expect(await actions.addPasskeyAction({ response: spare.register(options.challenge), label: '  Spare key ' })).toStrictEqual({ ok: true });
    expect(await count('AdminPasskey')).toBe(2);
    expect(alerts).toStrictEqual([PASSKEY_ALERT]);
    const rows = await auditRows();
    expect(brief(rows)).toStrictEqual(['factor.add.start refused stepup', 'factor.add refused stepup', 'stepup ok', 'factor.add start', 'factor.add ok']);
    const [start, done] = rows.slice(3);
    expect(done?.startId).toBe(start?.id);
    expect(done?.after).toStrictEqual({ label: 'Spare key' });
    expect(new Set(rows.map((row) => row.sessionHash))).toStrictEqual(new Set([secretHash(cookie)]));
    // Five minutes after the tap, writes close again.
    clock += STEP_UP_MS;
    expect(await actions.startAddPasskeyAction()).toStrictEqual({ ok: false, refused: 'stepup' });
  });

  it('a TOTP code steps up; a wrong one is refused, recorded and alerted', async () => {
    const { secret, cookie } = await setUp();
    clock = START + STEP_UP_MS;
    request.cookies.set(SESSION_COOKIE, cookie);
    const right = hotp(secret, totpStep(clock));
    const wrong = right === '000000' ? '111111' : '000000';
    expect(await actions.codeStepUpAction(wrong)).toStrictEqual({ ok: false, refused: 'wrong' });
    expect(alerts).toStrictEqual([failureAlert('stepup', 'totp')]);
    expect(await count('AdminFailure')).toBe(1);
    expect(await actions.startAddPasskeyAction()).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await actions.codeStepUpAction(right)).toStrictEqual({ ok: true });
    expect(await actions.startAddPasskeyAction()).toHaveProperty('challenge');
    // The code is used up: it can't step up twice.
    expect(await actions.codeStepUpAction(right)).toStrictEqual({ ok: false, refused: 'wrong' });
  });
});

describe('logins: audit, alerts and limits', () => {
  it('a login is audited and alerted; a failure is recorded and alerted too', async () => {
    const { auth, secret } = await setUp();
    mark =BigInt((await auditRows()).at(-1)?.id ?? mark.toString());
    const cookie = await passkeyLogin(auth);
    const right = hotp(secret, totpStep(clock));
    expect(await actions.codeLoginAction({ kind: 'totp', code: right === '000000' ? '111111' : '000000' })).toStrictEqual({ ok: false, refused: 'wrong' });
    expect(await actions.codeLoginAction({ kind: 'totp', code: right })).toStrictEqual({ ok: true });
    expect(alerts).toStrictEqual([loginAlert('passkey'), failureAlert('login', 'totp'), loginAlert('totp')]);
    const rows = await auditRows();
    expect(brief(rows)).toStrictEqual(['login ok', 'login refused wrong', 'login ok']);
    expect(rows.map((row) => row.target)).toStrictEqual(['passkey', 'totp', 'totp']);
    expect(rows[0]?.sessionHash).toBe(secretHash(cookie));
  });

  it('/setup’s outcome is audited', async () => {
    await setUp();
    expect(brief(await auditRows())).toStrictEqual(['setup ok']);
    expect(await actions.finishSetupAction({ token: 'wrong' })).toStrictEqual({ ok: false, refused: 'token' });
    expect(brief(await auditRows())).toStrictEqual(['setup ok', 'setup refused token']);
  });

  it(`${LIMIT_FAILURES} failed passkeys within an hour close passkeys for an hour, even the right one; codes still work`, async () => {
    const { auth, secret } = await setUp();
    const stranger = new SoftAuthenticator(SITE);
    for (let i = 0; i < LIMIT_FAILURES; i += 1) {
      clock += 60_000;
      const options = await actions.startPasskeyLoginAction();
      if (!('challenge' in options)) throw new Error('no challenge');
      expect(await actions.passkeyLoginAction(stranger.answer(options.challenge))).toStrictEqual({ ok: false, refused: 'wrong' });
    }
    const last = clock;
    expect(alerts).toStrictEqual(Array.from({ length: LIMIT_FAILURES }, () => failureAlert('login', 'passkey')));
    alerts = [];
    const options = await actions.startPasskeyLoginAction();
    if (!('challenge' in options)) throw new Error('no challenge');
    expect(await actions.passkeyLoginAction(auth.answer(options.challenge))).toStrictEqual({ ok: false, refused: 'closed' });
    // Closed: the try added no failure and no alert.
    expect(await count('AdminFailure')).toBe(LIMIT_FAILURES);
    expect(alerts).toStrictEqual([]);
    expect(await actions.codeLoginAction({ kind: 'totp', code: hotp(secret, totpStep(clock)) })).toStrictEqual({ ok: true });
    // Still closed a minute before the hour is up; open on the hour.
    clock = last + LIMIT_MS - 60_000;
    const late = await actions.startPasskeyLoginAction();
    if (!('challenge' in late)) throw new Error('no challenge');
    expect(await actions.passkeyLoginAction(auth.answer(late.challenge))).toStrictEqual({ ok: false, refused: 'closed' });
    clock = last + LIMIT_MS;
    request.cookies.clear();
    await passkeyLogin(auth);
  });

  it('a route handler goes through the same wrapper', async () => {
    const seen: string[] = [];
    const handler = guardedRoute('session', 'test.read', ({ session }) => {
      seen.push(session.factor);
      return Promise.resolve(Response.json({ ok: true }));
    });
    const call = (method: string, headers: Record<string, string>) => handler(new Request(`${SITE.origin}/thing`, { method, headers }));
    expect((await call('GET', {})).status).toBe(401);
    const { cookie } = await setUp();
    const withCookie = { cookie: `${SESSION_COOKIE}=${cookie}` };
    const refused = await call('DELETE', { ...withCookie, origin: EVIL });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toStrictEqual({ ok: false, refused: 'origin' });
    expect((await call('DELETE', withCookie)).status).toBe(403);
    expect((await call('GET', { ...withCookie, origin: EVIL })).status).toBe(200);
    expect((await call('POST', { ...withCookie, origin: SITE.origin })).status).toBe(200);
    expect(seen).toStrictEqual(['passkey', 'passkey']);
  });
});
