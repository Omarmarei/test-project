import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { audited, auditEvent } from '../src/server/audit';
import type { AdminDb } from '../src/server/db';
import type { PasskeyDeps } from '../src/server/factors';
import { PrismaClient } from '../src/generated/prisma/client';
import { secretHash } from '../src/server/secrets';
import { addPasskeyFinish, addPasskeyStart, signOut, signOutEverywhere, stepUpWithCode } from '../src/server/security';
import { HISTORY_ACTIONS, SECURITY_ROWS, SESSION_TAG_LENGTH, sessionLines, sessionTag, signInHistory } from '../src/server/security-log';
import { SESSION_IDLE_MS, SESSION_MAX_MS } from '../src/server/session';
import type { SetCookie } from '../src/server/sign-in';
import { loginWithCode, setupFinish, setupStart, signedIn } from '../src/server/sign-in';
import { issueSetupToken } from '../src/server/setup-token';
import { hotp, totpStep } from '../src/server/totp';
import { RUNTIME_ROLE } from './admin-db';
import { SoftAuthenticator } from './authenticator';

/**
 * The security page's sessions and sign-in history (RELAY step 94h4), read as the panel's runtime
 * role after the sign-in's own actions wrote them, so a history that misses what they write, or a
 * grant the reads need, fails here.
 *
 * The audit's rows are never deleted, so each test runs at a time later than every other file's
 * (2095 on), and its rows are the newest.
 */

const url = inject('adminDatabaseUrl');
let owner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
const START = Date.UTC(2095, 0, 10, 9, 0, 0);
let clock = START;
const KEY = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex'));
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
let deps: PasskeyDeps;
let jar: Parameters<SetCookie>[0][] = [];
const setCookie: SetCookie = (cookie) => {
  jar.push(cookie);
};
const noCookie = () => undefined;

beforeAll(async () => {
  owner = new pg.Client({ connectionString: url });
  await owner.connect();
  pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = { db, totpKey: KEY, site: SITE, alert: () => Promise.resolve(), now: () => clock };
});

afterAll(async () => {
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await owner.end();
});

beforeEach(async () => {
  jar = [];
  await owner.query('DELETE FROM "AdminTotp"; DELETE FROM "AdminRecovery"; DELETE FROM "AdminSession"; DELETE FROM "AdminLock"; DELETE FROM "AdminChallenge"; DELETE FROM "AdminSetup"; DELETE FROM "AdminPasskey"; DELETE FROM "AdminFailure"');
});

const ownerQuery = (sql: string, values?: unknown[]) => owner.query(sql, values);

/** The secret the setup page shows as text, read back the way Omar's app reads it. */
function secretOf(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...text.replace(/ /g, '')].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Uint8Array.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

/** The token of the cookie set last. */
function lastToken(): string {
  const cookie = jar[jar.length - 1];
  if (cookie === undefined) throw new Error('no cookie was set');
  return cookie.value;
}

describe('the sessions and the sign-in history', () => {
  it('lists what the sign-in writes, newest first, each row with its session’s tag and never its whole hash', async () => {
    clock = START;
    // The setup signs session 1 in with its passkey.
    const issued = await issueSetupToken(ownerQuery, clock);
    const shown = await setupStart(deps, issued.token);
    if (!shown.ok) throw new Error('setupStart refused a new token');
    const secret = secretOf(shown.totp.text);
    const setup = await setupFinish(deps, setCookie, { token: issued.token, response: new SoftAuthenticator(SITE).register(shown.options.challenge), totpCode: hotp(secret, totpStep(clock)), passkeyLabel: 'Phone', totpLabel: 'App' });
    expect(setup.ok).toBe(true);
    const first = secretHash(lastToken());

    // A wrong code, then session 2 by the app's code, which steps up and adds a passkey.
    clock += 60_000;
    const right = hotp(secret, totpStep(clock));
    expect(await loginWithCode(deps, setCookie, { kind: 'totp', code: right === '000000' ? '111111' : '000000' })).toMatchObject({ ok: false, refused: 'wrong' });
    clock += 60_000;
    expect(await loginWithCode(deps, setCookie, { kind: 'totp', code: hotp(secret, totpStep(clock)) })).toStrictEqual({ ok: true });
    const second = await signedIn(deps, lastToken());
    if (second === null) throw new Error('session 2 is not signed in');
    clock += 60_000;
    expect(await stepUpWithCode(deps, second, hotp(secret, totpStep(clock)))).toStrictEqual({ ok: true });
    const options = await addPasskeyStart(deps, { ...second, stepUpAt: new Date(clock) });
    expect(await addPasskeyFinish(deps, { ...second, stepUpAt: new Date(clock) }, { label: 'Spare key', response: new SoftAuthenticator(SITE).register(options.challenge) })).toStrictEqual({ ok: true });

    // An action the history leaves out, session 1 signed out, then everywhere from session 2.
    clock += 60_000;
    await auditEvent(db, { action: 'notice.set', sessionHash: second.tokenHash }, 'ok', clock);
    await signOut(deps, { tokenHash: first }, noCookie);
    clock += 60_000;
    const lines = await sessionLines(db, second.tokenHash, clock);
    expect(lines.map((line) => [line.tag, line.factor, line.state, line.current])).toStrictEqual([
      [sessionTag(second.tokenHash), 'totp', 'live', true],
      [sessionTag(first), 'passkey', 'ended', false],
    ]);
    expect(lines[0]).toMatchObject({ createdAt: new Date(START + 120_000), lastSeenAt: new Date(START + 120_000), stepUpAt: new Date(START + 180_000), endedAt: null });
    expect(lines[1]).toMatchObject({ createdAt: new Date(START), endedAt: new Date(START + 240_000) });
    await signOutEverywhere(deps, second, noCookie);

    const history = await signInHistory(db);
    const ours = history.filter((line) => line.at.getTime() >= START);
    expect(ours.map((line) => [line.at.getTime() - START, line.action, line.kind, line.outcome, line.reason, line.label, line.ended, line.tag])).toStrictEqual([
      [300_000, 'signout.everywhere', null, 'ok', null, null, 1, sessionTag(second.tokenHash)],
      [240_000, 'signout', null, 'ok', null, null, null, sessionTag(first)],
      [180_000, 'factor.add', 'passkey', 'ok', null, 'Spare key', null, sessionTag(second.tokenHash)],
      [180_000, 'stepup', 'totp', 'ok', null, null, null, sessionTag(second.tokenHash)],
      [120_000, 'login', 'totp', 'ok', null, null, null, sessionTag(second.tokenHash)],
      [60_000, 'login', 'totp', 'refused', 'wrong', null, null, null],
      [0, 'setup', 'passkey', 'ok', null, null, null, sessionTag(first)],
    ]);
    // The newest rows are ours: nothing from another file sits between them.
    expect(history.slice(0, ours.length)).toStrictEqual(ours);
    for (const hash of [first, second.tokenHash]) {
      expect(sessionTag(hash)).toHaveLength(SESSION_TAG_LENGTH);
      expect(JSON.stringify([lines, history])).not.toContain(hash);
    }
  });

  it('gives each session’s state now: open, idle after 30 minutes, over after 8 hours, or signed out', async () => {
    clock = Date.UTC(2096, 0, 10, 9);
    const at = (ms: number) => new Date(clock - ms).toISOString();
    await owner.query(
      `INSERT INTO "AdminSession" ("tokenHash", "factor", "createdAt", "lastSeenAt", "stepUpAt", "endedAt") VALUES
        ('${'a'.repeat(64)}', 'passkey', $1, $2, NULL, NULL),
        ('${'b'.repeat(64)}', 'totp', $3, $4, NULL, NULL),
        ('${'c'.repeat(64)}', 'recovery', $5, $6, NULL, NULL),
        ('${'d'.repeat(64)}', 'passkey', $7, $8, NULL, $9),
        ('${'e'.repeat(64)}', 'totp', $10, $11, NULL, NULL)`,
      [at(60_000), at(SESSION_IDLE_MS - 1), at(120_000), at(SESSION_IDLE_MS), at(SESSION_MAX_MS), at(1000), at(180_000), at(1000), at(1000), at(SESSION_MAX_MS - 1), at(0)],
    );
    const lines = await sessionLines(db, 'e'.repeat(64), clock);
    expect(lines.map((line) => [line.tag, line.state, line.current])).toStrictEqual([
      ['aaaaaa', 'live', false],
      ['bbbbbb', 'idle', false],
      ['dddddd', 'ended', false],
      ['eeeeee', 'live', true],
      ['cccccc', 'expired', false],
    ]);
  });

  it('shows only the newest 50 of each, leaves out a change’s start row and every other action, and keeps a failure’s error', async () => {
    clock = Date.UTC(2097, 0, 10, 9);
    const base = clock;
    const values = Array.from({ length: SECURITY_ROWS + 5 }, (_, i) => `('${String(i).padStart(64, '0')}', 'totp', '${new Date(base + i * 60_000).toISOString()}', '${new Date(base + i * 60_000).toISOString()}')`);
    await owner.query(`INSERT INTO "AdminSession" ("tokenHash", "factor", "createdAt", "lastSeenAt") VALUES ${values.join(', ')}`);
    const lines = await sessionLines(db, '', base + 60 * 60_000);
    expect(lines).toHaveLength(SECURITY_ROWS);
    expect(lines[0]?.createdAt).toStrictEqual(new Date(base + (SECURITY_ROWS + 4) * 60_000));
    expect(lines[SECURITY_ROWS - 1]?.createdAt).toStrictEqual(new Date(base + 5 * 60_000));
    expect(lines.some((line) => line.current)).toBe(false);

    for (let i = 0; i < SECURITY_ROWS + 5; i += 1) await auditEvent(db, { action: HISTORY_ACTIONS[i % HISTORY_ACTIONS.length] ?? 'login', target: 'totp' }, 'ok', base + i * 1000);
    const later = base + 3_600_000;
    clock = later;
    // A change refused, and one that throws: their start rows stay out; the failure keeps its error's name.
    await audited(db, { action: 'factor.add', target: 'passkey', before: { label: 'Key' } }, () => clock, () => Promise.resolve({ outcome: 'refused', value: false }));
    clock += 1000;
    await expect(audited(db, { action: 'factor.add', target: 'passkey' }, () => clock, () => Promise.reject(new TypeError('the key broke')))).rejects.toThrow('the key broke');
    clock += 1000;
    await auditEvent(db, { action: 'voucher.reveal', target: 'x' }, 'ok', clock);
    await auditEvent(db, { action: 'Login', target: 'x' }, 'ok', clock);

    const history = await signInHistory(db);
    expect(history).toHaveLength(SECURITY_ROWS);
    expect(history.slice(0, 2).map((line) => [line.at.getTime() - later, line.action, line.outcome, line.reason, line.label])).toStrictEqual([
      [1000, 'factor.add', 'failed', 'TypeError', null],
      [0, 'factor.add', 'refused', null, null],
    ]);
    // Then the newest 48 of the 55 events, newest first.
    expect(history.slice(2).map((line) => line.at.getTime() - base)).toStrictEqual(Array.from({ length: SECURITY_ROWS - 2 }, (_, i) => (SECURITY_ROWS + 4 - i) * 1000));
    expect(history.every((line) => line.outcome !== 'start' && HISTORY_ACTIONS.includes(line.action))).toBe(true);
  });
});
