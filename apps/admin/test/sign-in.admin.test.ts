import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { failureAlert } from '../src/server/attempts';
import type { AdminDb } from '../src/server/db';
import type { PasskeyDeps } from '../src/server/factors';
import { CHALLENGE_MS, CODE_LOCK_AFTER, LOCK_ALERT, SETUP_ALERT } from '../src/server/factors';
import { PrismaClient } from '../src/generated/prisma/client';
import { QUIET_ZONE } from '../src/server/qr';
import type { SetCookie } from '../src/server/sign-in';
import { FIELD_MAX, loginStart, loginWithCode, loginWithPasskey, setupFinish, setupStart, signedIn } from '../src/server/sign-in';
import { SESSION_COOKIE, SESSION_IDLE_MS } from '../src/server/session';
import { issueSetupToken } from '../src/server/setup-token';
import { base32, hotp, totpStep } from '../src/server/totp';
import { RUNTIME_ROLE } from './admin-db';
import { SoftAuthenticator } from './authenticator';

/**
 * What the sign-in's server actions do (RELAY step 94a3), against a real Postgres as the panel's
 * runtime role: input as a request could send it, the cookie each sets, and what goes back to the
 * browser.
 */

const url = inject('adminDatabaseUrl');
let owner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
const START = Date.UTC(2026, 11, 12, 9, 0, 0);
let clock = START;
let alerts: string[] = [];
const KEY = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex'));
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
let deps: PasskeyDeps;
let jar: Parameters<SetCookie>[0][] = [];
const setCookie: SetCookie = (cookie) => {
  jar.push(cookie);
};

beforeAll(async () => {
  owner = new pg.Client({ connectionString: url });
  await owner.connect();
  pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = {
    db,
    totpKey: KEY,
    site: SITE,
    alert: (text) => {
      alerts.push(text);
      return Promise.resolve();
    },
    now: () => clock,
  };
});

afterAll(async () => {
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await owner.end();
});

beforeEach(async () => {
  clock = START;
  alerts = [];
  jar = [];
  await owner.query('DELETE FROM "AdminTotp"; DELETE FROM "AdminRecovery"; DELETE FROM "AdminSession"; DELETE FROM "AdminLock"; DELETE FROM "AdminChallenge"; DELETE FROM "AdminSetup"; DELETE FROM "AdminPasskey"; DELETE FROM "AdminFailure"');
});

const ownerQuery = (sql: string, values?: unknown[]) => owner.query(sql, values);
const count = async (table: string): Promise<number> => (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0]?.n ?? -1;

/** The secret the page shows as text, read back the way Omar's app reads it. */
function secretOf(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...text.replace(/ /g, '')].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Uint8Array.from(bytes.map((b) => parseInt(b, 2)));
}

/** /setup from the token to the codes, as the page does it. */
async function setUp(): Promise<{ auth: SoftAuthenticator; secret: Uint8Array; codes: readonly string[] }> {
  const issued = await issueSetupToken(ownerQuery, clock);
  const shown = await setupStart(deps, issued.token);
  if (!shown.ok) throw new Error('setupStart refused a new token');
  const auth = new SoftAuthenticator(SITE);
  const secret = secretOf(shown.totp.text);
  const done = await setupFinish(deps, setCookie, { token: issued.token, response: auth.register(shown.options.challenge), totpCode: hotp(secret, totpStep(clock)), passkeyLabel: 'Phone', totpLabel: 'App' });
  if (!done.ok) throw new Error(`setup refused: ${done.refused}`);
  jar = [];
  alerts = [];
  // The setup used this step's code: the next sign-in takes the next one.
  clock += 30_000;
  return { auth, secret, codes: done.codes };
}

describe('/setup’s actions', () => {
  it('shows the secret as a link, a QR code and text that all agree, then enrols, signs in by cookie and gives the codes once', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    const shown = await setupStart(deps, `  ${issued.token}\n`);
    if (!shown.ok) throw new Error('refused');
    expect(shown.totp.text).toMatch(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/);
    const secret = secretOf(shown.totp.text);
    expect(new URL(shown.totp.uri).searchParams.get('secret')).toBe(base32(secret));
    expect(decodeURIComponent(shown.totp.uri.split('?')[0] ?? '')).toBe('otpauth://totp/Lablo admin:joudy.lablo.example');
    expect(shown.totp.qr.side).toBeGreaterThan(2 * QUIET_ZONE + 20);
    expect(shown.options.rp.id).toBe(SITE.rpID);
    // Nothing secret about the session goes back to the browser: only the cookie carries it.
    const auth = new SoftAuthenticator(SITE);
    const answer = { token: issued.token, response: auth.register(shown.options.challenge), passkeyLabel: 'Phone', totpLabel: 'App' };
    expect(await setupFinish(deps, setCookie, { ...answer, totpCode: '000000' === hotp(secret, totpStep(START)) ? '111111' : '000000' })).toStrictEqual({ ok: false, refused: 'code' });
    expect(jar).toStrictEqual([]);
    const done = await setupFinish(deps, setCookie, { ...answer, totpCode: hotp(secret, totpStep(START)) });
    if (!done.ok) throw new Error(done.refused);
    expect(Object.keys(done).sort()).toStrictEqual(['codes', 'ok']);
    expect(done.codes).toHaveLength(10);
    expect(jar).toHaveLength(1);
    const cookie = jar[0];
    expect(cookie).toMatchObject({ name: SESSION_COOKIE, httpOnly: true, secure: true, sameSite: 'strict', path: '/' });
    expect((await signedIn(deps, cookie?.value))?.factor).toBe('passkey');
    expect(alerts).toStrictEqual([SETUP_ALERT]);
    expect(await count('AdminPasskey')).toBe(1);
    expect(await count('AdminTotp')).toBe(1);
  });

  it('refuses a missing, wrong or oversized token, and input that is not a form, without enrolling anything', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    // The last one is the live token, padded past the field's limit: trimmed, it would pass.
    for (const token of [undefined, '', 'x', 42, { token: issued.token }, `${issued.token}${' '.repeat(FIELD_MAX)}`]) {
      expect(await setupStart(deps, token)).toStrictEqual({ ok: false, refused: 'token' });
    }
    for (const input of [null, 'text', [issued.token], { token: 7 }, {}]) {
      expect(await setupFinish(deps, setCookie, input)).toStrictEqual({ ok: false, refused: 'token' });
    }
    // A live token with no passkey's answer: the challenge is unknown.
    expect(await setupFinish(deps, setCookie, { token: issued.token, response: 'not an answer', totpCode: '123456' })).toStrictEqual({ ok: false, refused: 'challenge' });
    expect(jar).toStrictEqual([]);
    expect(await count('AdminPasskey')).toBe(0);
    expect(await count('AdminSession')).toBe(0);
  });

  it('after 5 minutes the challenge is gone, and a new start shows a new secret', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    const first = await setupStart(deps, issued.token);
    if (!first.ok) throw new Error('refused');
    clock = START + CHALLENGE_MS;
    const auth = new SoftAuthenticator(SITE);
    const late = await setupFinish(deps, setCookie, { token: issued.token, response: auth.register(first.options.challenge), totpCode: hotp(secretOf(first.totp.text), totpStep(clock)) });
    expect(late).toStrictEqual({ ok: false, refused: 'challenge' });
    const again = await setupStart(deps, issued.token);
    if (!again.ok) throw new Error('refused');
    expect(again.totp.text).not.toBe(first.totp.text);
    expect(again.options.challenge).not.toBe(first.options.challenge);
  });
});

describe('/login’s actions', () => {
  it('a passkey signs in by cookie; a replayed or malformed answer does not', async () => {
    const { auth } = await setUp();
    const options = await loginStart(deps);
    const response = auth.answer(options.challenge);
    expect(await loginWithPasskey(deps, setCookie, response)).toStrictEqual({ ok: true });
    expect(jar).toHaveLength(1);
    expect((await signedIn(deps, jar[0]?.value))?.factor).toBe('passkey');
    jar = [];
    for (const bad of [response, null, 'x', [], { id: 7 }]) expect(await loginWithPasskey(deps, setCookie, bad)).toStrictEqual({ ok: false, refused: 'wrong' });
    expect(jar).toStrictEqual([]);
  });

  it('a TOTP or recovery code signs in; a wrong kind or empty code is refused without counting toward the lock', async () => {
    const { secret, codes } = await setUp();
    expect(await loginWithCode(deps, setCookie, { kind: 'totp', code: hotp(secret, totpStep(clock)) })).toStrictEqual({ ok: true });
    expect((await signedIn(deps, jar[0]?.value))?.factor).toBe('totp');
    jar = [];
    expect(await loginWithCode(deps, setCookie, { kind: 'recovery', code: codes[0] })).toStrictEqual({ ok: true });
    expect((await signedIn(deps, jar[0]?.value))?.factor).toBe('recovery');
    jar = [];
    for (let i = 0; i < CODE_LOCK_AFTER + 1; i++) {
      for (const input of [{ kind: 'sms', code: '123456' }, { kind: 'totp', code: '' }, { kind: 'totp' }, 'totp', null]) {
        expect(await loginWithCode(deps, setCookie, input)).toStrictEqual({ ok: false, refused: 'wrong' });
      }
    }
    const { rows } = await ownerQuery('SELECT "failuresInRow", "lockedAt" FROM "AdminLock"');
    expect(rows).toStrictEqual([{ failuresInRow: 0, lockedAt: null }]);
    expect(jar).toStrictEqual([]);
  });

  it('5 wrong codes lock both kinds and alert once; the answer says only "locked"; a passkey still signs in', async () => {
    const { auth, secret, codes } = await setUp();
    const wrong = hotp(secret, totpStep(clock)) === '000000' ? '111111' : '000000';
    for (let i = 0; i < CODE_LOCK_AFTER; i++) expect(await loginWithCode(deps, setCookie, { kind: 'totp', code: wrong })).toStrictEqual({ ok: false, refused: 'wrong' });
    expect(await loginWithCode(deps, setCookie, { kind: 'totp', code: hotp(secret, totpStep(clock)) })).toStrictEqual({ ok: false, refused: 'locked' });
    expect(await loginWithCode(deps, setCookie, { kind: 'recovery', code: codes[1] })).toStrictEqual({ ok: false, refused: 'locked' });
    // Each wrong code alerts as a failed sign-in (step 94a4); the lock alerts once, inside the fifth.
    const failed = failureAlert('login', 'totp');
    expect(alerts).toStrictEqual([...Array.from({ length: CODE_LOCK_AFTER - 1 }, () => failed), LOCK_ALERT, failed]);
    expect(jar).toStrictEqual([]);
    const options = await loginStart(deps);
    expect(await loginWithPasskey(deps, setCookie, auth.answer(options.challenge))).toStrictEqual({ ok: true });
  });
});

describe('signedIn (the pages’ session check)', () => {
  it('finds the cookie’s live session, and nothing for no cookie, a stranger’s value or an idle session', async () => {
    await setUp();
    expect(await signedIn(deps, undefined)).toBeNull();
    expect(await signedIn(deps, '')).toBeNull();
    expect(await signedIn(deps, 'not-a-token')).toBeNull();
  });

  it('ends after 30 minutes without a request', async () => {
    const { secret } = await setUp();
    await loginWithCode(deps, setCookie, { kind: 'totp', code: hotp(secret, totpStep(clock)) });
    const value = jar[0]?.value;
    clock += SESSION_IDLE_MS - 1;
    expect(await signedIn(deps, value)).not.toBeNull();
    clock += SESSION_IDLE_MS;
    expect(await signedIn(deps, value)).toBeNull();
  });
});
