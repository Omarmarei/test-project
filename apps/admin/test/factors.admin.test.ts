import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { AdminDb } from '../src/server/db';
import type { FactorDeps, PasskeyDeps, SetupAnswer } from '../src/server/factors';
import {
  addPasskey,
  addTotp,
  beginAddPasskey,
  beginPasskeyCheck,
  beginSetup,
  CHALLENGE_MS,
  CODE_LOCK_AFTER,
  codeLogin,
  codesCleared,
  codesLocked,
  codeStepUp,
  createSession,
  finishSetup,
  findSession,
  LABEL_MAX,
  LOCK_ALERT,
  markStepUp,
  PASSKEY_ALERT,
  passkeyLogin,
  passkeyStepUp,
  replaceRecoveryCodes,
  saveChallenge,
  SETUP_ALERT,
  setupTokenValid,
  takeChallenge,
  useRecoveryCode,
  useTotp,
} from '../src/server/factors';
import { PrismaClient } from '../src/generated/prisma/client';
import { RECOVERY_CODES, secretHash } from '../src/server/secrets';
import { SESSION_IDLE_MS, SESSION_MAX_MS, STEP_UP_MS, StepUpNeeded } from '../src/server/session';
import { issueSetupToken, SETUP_TOKEN_MS } from '../src/server/setup-token';
import { hotp, newTotpSecret, totpStep } from '../src/server/totp';
import { RUNTIME_ROLE } from './admin-db';
import { SoftAuthenticator } from './authenticator';

/**
 * The sign-in's rows against a real Postgres (RELAY step 94a3), written and read as the panel's
 * runtime role, so a grant the code needs and the migration lacks fails here. `pnpm admin:setup`'s
 * token is written as the owner, as on Omar's PC.
 */

const url = inject('adminDatabaseUrl');
let owner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
const START = Date.UTC(2026, 11, 11, 9, 0, 0);
let clock = START;
let alerts: string[] = [];
const KEY = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex'));
let deps: FactorDeps;

beforeAll(async () => {
  owner = new pg.Client({ connectionString: url });
  await owner.connect();
  pool = new pg.Pool({ connectionString: url, max: 2 });
  // Every connection runs as the panel's role before Prisma's first query on it.
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = {
    db,
    totpKey: KEY,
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
  await owner.query('DELETE FROM "AdminTotp"; DELETE FROM "AdminRecovery"; DELETE FROM "AdminSession"; DELETE FROM "AdminLock"; DELETE FROM "AdminChallenge"; DELETE FROM "AdminSetup"; DELETE FROM "AdminPasskey"');
});

const ownerQuery = (sql: string, values?: unknown[]) => owner.query(sql, values);

describe('the setup token (pnpm admin:setup, /setup)', () => {
  it('works for an hour, and only its hash is stored', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    expect(issued.expiresAt.getTime()).toBe(START + SETUP_TOKEN_MS);
    expect(issued.factors).toBe(0);
    const { rows } = await owner.query<{ tokenHash: string }>('SELECT "tokenHash" FROM "AdminSetup"');
    expect(rows).toStrictEqual([{ tokenHash: secretHash(issued.token) }]);
    expect(await setupTokenValid(db, issued.token, START + SETUP_TOKEN_MS - 1)).toBe(true);
    expect(await setupTokenValid(db, issued.token, START + SETUP_TOKEN_MS)).toBe(false);
    expect(await setupTokenValid(db, `${issued.token}x`, START)).toBe(false);
  });

  it('a new run replaces the token before it, and counts the factors already there', async () => {
    const first = await issueSetupToken(ownerQuery, START);
    await addTotp(deps, newTotpSecret(), 'phone', null, START);
    const second = await issueSetupToken(ownerQuery, START);
    expect(second.factors).toBe(1);
    expect(await setupTokenValid(db, first.token, START)).toBe(false);
    expect(await setupTokenValid(db, second.token, START)).toBe(true);
  });

  it('a used token is gone: the panel deletes it, and can’t write one', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    await db.adminSetup.deleteMany({});
    expect(await setupTokenValid(db, issued.token, START)).toBe(false);
    await expect(db.adminSetup.create({ data: { tokenHash: 'mine', expiresAt: new Date(START + 1000) } })).rejects.toThrow();
  });
});

describe('WebAuthn challenges', () => {
  it('are taken back once, with a setup’s sealed secret', async () => {
    await saveChallenge(db, 'c-1', 'setup', START, Uint8Array.from([1, 2, 3]));
    expect(await takeChallenge(db, 'c-1', 'setup', START + 1000)).toStrictEqual({ sealed: Uint8Array.from([1, 2, 3]) });
    expect(await takeChallenge(db, 'c-1', 'setup', START + 1000)).toBeNull();
    await saveChallenge(db, 'c-2', 'login', START);
    expect(await takeChallenge(db, 'c-2', 'login', START)).toStrictEqual({ sealed: null });
  });

  it('refuse one for another purpose or past 5 minutes, and it is spent either way', async () => {
    await saveChallenge(db, 'c-3', 'login', START);
    expect(await takeChallenge(db, 'c-3', 'stepup', START)).toBeNull();
    expect(await takeChallenge(db, 'c-3', 'login', START)).toBeNull();
    await saveChallenge(db, 'c-4', 'login', START);
    expect(await takeChallenge(db, 'c-4', 'login', START + CHALLENGE_MS)).toBeNull();
    expect(await takeChallenge(db, 'never', 'login', START)).toBeNull();
  });

  it('a new one drops the expired ones nobody answered, and keeps the live ones', async () => {
    await saveChallenge(db, 'old', 'login', START);
    await saveChallenge(db, 'live', 'login', START + 60_000);
    await saveChallenge(db, 'new', 'stepup', START + CHALLENGE_MS);
    const { rows } = await owner.query<{ challenge: string }>('SELECT "challenge" FROM "AdminChallenge" ORDER BY "challenge"');
    expect(rows.map((row) => row.challenge)).toStrictEqual(['live', 'new']);
  });
});

describe('sessions', () => {
  it('store only the token’s hash, start stepped up, and move their last request', async () => {
    const token = await createSession(db, 'passkey', START);
    const { rows } = await owner.query<{ tokenHash: string; factor: string }>('SELECT "tokenHash", "factor" FROM "AdminSession"');
    expect(rows).toStrictEqual([{ tokenHash: secretHash(token), factor: 'passkey' }]);
    const found = await findSession(db, token, START + 60_000);
    expect(found?.stepUpAt?.getTime()).toBe(START);
    expect(found?.lastSeenAt.getTime()).toBe(START + 60_000);
    const stored = await db.adminSession.findUnique({ where: { tokenHash: secretHash(token) } });
    expect(stored?.lastSeenAt.getTime()).toBe(START + 60_000);
  });

  it('end after 30 idle minutes or 8 hours, and an unknown token finds nothing', async () => {
    const idle = await createSession(db, 'totp', START);
    expect(await findSession(db, idle, START + SESSION_IDLE_MS)).toBeNull();
    const busy = await createSession(db, 'totp', START);
    for (let at = START + 20 * 60_000; at < START + SESSION_MAX_MS; at += 20 * 60_000) expect(await findSession(db, busy, at)).not.toBeNull();
    expect(await findSession(db, busy, START + SESSION_MAX_MS)).toBeNull();
    expect(await findSession(db, 'not-a-token', START)).toBeNull();
    expect(await findSession(db, '', START)).toBeNull();
  });

  it('record a step-up', async () => {
    const token = await createSession(db, 'recovery', START);
    await markStepUp(db, secretHash(token), START + 10 * 60_000);
    expect((await findSession(db, token, START + 10 * 60_000))?.stepUpAt?.getTime()).toBe(START + 10 * 60_000);
  });
});

describe('the authenticator app and the code lock', () => {
  it('takes a right code once (its step kept), then the next step’s code', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const code = hotp(secret, totpStep(START));
    expect(await useTotp(deps, code)).toBe('ok');
    expect(await useTotp(deps, code)).toBe('wrong');
    clock = START + 30_000;
    expect(await useTotp(deps, hotp(secret, totpStep(clock)))).toBe('ok');
    const { rows } = await owner.query<{ lastStep: number }>('SELECT "lastStep" FROM "AdminTotp"');
    expect(rows).toStrictEqual([{ lastStep: totpStep(clock) }]);
  });

  it('stores the secret sealed: the database alone holds no secret', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const { rows } = await owner.query<{ sealedSecret: Buffer }>('SELECT "sealedSecret" FROM "AdminTotp"');
    expect(rows[0]?.sealedSecret.includes(Buffer.from(secret))).toBe(false);
    expect(await useTotp({ ...deps, totpKey: Uint8Array.from(KEY).fill(7) }, hotp(secret, totpStep(START)))).toBe('wrong');
  });

  it(`locks TOTP and recovery codes after ${CODE_LOCK_AFTER} wrong codes in a row, alerts once, and only a passkey sign-in unlocks`, async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const [recovery] = await replaceRecoveryCodes(db, START);
    for (let index = 0; index < CODE_LOCK_AFTER - 1; index += 1) expect(await useTotp(deps, '000000')).toBe('wrong');
    expect(await codesLocked(db)).toBe(false);
    expect(await useRecoveryCode(deps, 'AAAA-AAAA-AAAA-AAAA')).toBe('wrong');
    expect(await codesLocked(db)).toBe(true);
    expect(alerts).toStrictEqual([LOCK_ALERT]);
    // Right codes are refused while locked, and more failures don't alert again.
    expect(await useTotp(deps, hotp(secret, totpStep(START)))).toBe('locked');
    expect(await useRecoveryCode(deps, recovery ?? '')).toBe('locked');
    expect(await useTotp(deps, '000000')).toBe('locked');
    expect(alerts).toHaveLength(1);
    await codesCleared(db, false);
    expect(await codesLocked(db)).toBe(true);
    expect(await useTotp(deps, hotp(secret, totpStep(START)))).toBe('locked');
    await codesCleared(db, true);
    expect(await useTotp(deps, hotp(secret, totpStep(START)))).toBe('ok');
    expect(await useRecoveryCode(deps, recovery ?? '')).toBe('ok');
  });

  it('a right code ends the run of failures', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    for (let index = 0; index < CODE_LOCK_AFTER - 1; index += 1) await useTotp(deps, '000000');
    expect(await useTotp(deps, hotp(secret, totpStep(START)))).toBe('ok');
    for (let index = 0; index < CODE_LOCK_AFTER - 1; index += 1) await useTotp(deps, '000000');
    expect(await codesLocked(db)).toBe(false);
    expect(alerts).toStrictEqual([]);
  });

  it('codes sent together share the same five tries: the rest aren’t looked at, the right one among them included', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const [recovery] = await replaceRecoveryCodes(db, START);
    const right = hotp(secret, totpStep(START));
    const wrong = right === '000000' ? '111111' : '000000';
    const apps = await Promise.all([...Array.from({ length: 20 }, () => useTotp(deps, wrong)), useTotp(deps, right)]);
    expect(apps.filter((verdict) => verdict === 'wrong')).toHaveLength(CODE_LOCK_AFTER);
    expect(apps.filter((verdict) => verdict === 'locked')).toHaveLength(21 - CODE_LOCK_AFTER);
    expect(await codesLocked(db)).toBe(true);
    expect(alerts).toStrictEqual([LOCK_ALERT]);
    // Neither was used up: both sign in once a passkey has lifted the lock.
    await codesCleared(db, true);
    const codes = await Promise.all([...Array.from({ length: 20 }, () => useRecoveryCode(deps, 'AAAA-AAAA-AAAA-AAAA')), useRecoveryCode(deps, recovery ?? '')]);
    expect(codes.filter((verdict) => verdict === 'wrong')).toHaveLength(CODE_LOCK_AFTER);
    expect(codes.at(-1)).toBe('locked');
    await codesCleared(db, true);
    expect(await useTotp(deps, right)).toBe('ok');
    expect(await useRecoveryCode(deps, recovery ?? '')).toBe('ok');
  });

  it('one right code sent several times at once signs in once', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const answers = await Promise.all(Array.from({ length: CODE_LOCK_AFTER }, () => useTotp(deps, hotp(secret, totpStep(START)))));
    expect(answers.filter((verdict) => verdict === 'ok')).toHaveLength(1);
  });

  it('a right code doesn’t lift a lock that came while it was looked at', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const apps = {
      findMany: async () => {
        await ownerQuery('UPDATE "AdminLock" SET "lockedAt" = now()');
        return db.adminTotp.findMany();
      },
      updateMany: db.adminTotp.updateMany.bind(db.adminTotp),
    };
    const meanwhile = new Proxy(db, { get: (target, name) => (name === 'adminTotp' ? apps : Reflect.get(target, name)) as unknown });
    expect(await useTotp({ ...deps, db: meanwhile }, hotp(secret, totpStep(START)))).toBe('ok');
    expect(await codesLocked(db)).toBe(true);
  });

  it('a sixth try locks the codes even when the five before it never answered', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    await ownerQuery('INSERT INTO "AdminLock" ("kind", "failuresInRow") VALUES ($1, $2)', ['code', CODE_LOCK_AFTER]);
    expect(await useTotp(deps, hotp(secret, totpStep(START)))).toBe('locked');
    expect(await codesLocked(db)).toBe(true);
    expect(alerts).toStrictEqual([LOCK_ALERT]);
  });
});

describe('recovery codes', () => {
  it('each works once, stored only as hashes', async () => {
    const codes = await replaceRecoveryCodes(db, START);
    expect(codes).toHaveLength(10);
    const { rows } = await owner.query<{ codeHash: string }>('SELECT "codeHash" FROM "AdminRecovery"');
    expect(rows).toHaveLength(10);
    for (const row of rows) expect(codes.some((code) => row.codeHash.includes(code.replace(/-/g, '')))).toBe(false);
    const [first, second] = codes;
    expect(await useRecoveryCode(deps, (first ?? '').toLowerCase())).toBe('ok');
    expect(await useRecoveryCode(deps, first ?? '')).toBe('wrong');
    expect(await useRecoveryCode(deps, second ?? '')).toBe('ok');
  });

  it('a new set replaces the old one', async () => {
    const [old] = await replaceRecoveryCodes(db, START);
    const fresh = await replaceRecoveryCodes(db, START);
    expect(await useRecoveryCode(deps, old ?? '')).toBe('wrong');
    expect(await useRecoveryCode(deps, fresh[0] ?? '')).toBe('ok');
    const { rows } = await owner.query<{ n: number }>('SELECT count(*)::int AS n FROM "AdminRecovery"');
    expect(rows[0]?.n).toBe(10);
  });
});

describe('signing in with a code', () => {
  it('a TOTP or a recovery code starts a session of its kind; a wrong one is refused', async () => {
    const secret = newTotpSecret();
    await addTotp(deps, secret, 'phone', null, START);
    const [recovery] = await replaceRecoveryCodes(db, START);
    const totp = await codeLogin(deps, 'totp', hotp(secret, totpStep(START)));
    const byCode = await codeLogin(deps, 'recovery', recovery ?? '');
    if (!('token' in totp) || !('token' in byCode)) throw new Error('a right code was refused');
    expect((await findSession(db, totp.token, START))?.factor).toBe('totp');
    expect((await findSession(db, byCode.token, START))?.factor).toBe('recovery');
    expect(await codeLogin(deps, 'recovery', recovery ?? '')).toStrictEqual({ refused: 'wrong' });
  });
});

const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };
const passkeyDeps = (): PasskeyDeps => ({ ...deps, site: SITE });

/** Runs /setup from `pnpm admin:setup` to its end; gives the passkey, the app's secret and the session. */
async function enrol(): Promise<{ auth: SoftAuthenticator; secret: Uint8Array; codes: string[]; sessionToken: string }> {
  const issued = await issueSetupToken(ownerQuery, clock);
  const start = await beginSetup(passkeyDeps(), issued.token);
  if (start === null) throw new Error('beginSetup refused a new token');
  const auth = new SoftAuthenticator(SITE);
  const done = await finishSetup(passkeyDeps(), answerFor(issued.token, auth, start.options.challenge, hotp(start.totpSecret, totpStep(clock))));
  if ('refused' in done) throw new Error(`setup refused: ${done.refused}`);
  alerts = [];
  return { auth, secret: start.totpSecret, codes: done.codes, sessionToken: done.sessionToken };
}

function answerFor(token: string, auth: SoftAuthenticator, challenge: string, totpCode: string, origin?: string): SetupAnswer {
  return { token, response: auth.register(challenge, origin === undefined ? {} : { origin }), totpCode, passkeyLabel: 'Phone', totpLabel: 'Phone app' };
}

const count = async (table: string): Promise<number> => (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0]?.n ?? -1;

describe('/setup: the first passkey, authenticator app and recovery codes', () => {
  it('enrols all three, uses up the token, signs in with a passkey and alerts; a mistyped code can be typed again', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    const start = await beginSetup(passkeyDeps(), issued.token);
    if (start === null) throw new Error('beginSetup refused a new token');
    expect(start.options.rp.id).toBe(SITE.rpID);
    const auth = new SoftAuthenticator(SITE, { backedUp: true });
    const code = hotp(start.totpSecret, totpStep(START));
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, auth, start.options.challenge, '000000'))).toStrictEqual({ refused: 'code' });
    expect(await count('AdminChallenge')).toBe(1);
    const done = await finishSetup(passkeyDeps(), answerFor(issued.token, auth, start.options.challenge, code));
    if ('refused' in done) throw new Error(`setup refused: ${done.refused}`);
    expect(done.codes).toHaveLength(RECOVERY_CODES);
    expect(alerts).toStrictEqual([SETUP_ALERT]);
    expect(await count('AdminSetup')).toBe(0);
    expect(await count('AdminChallenge')).toBe(0);
    expect((await findSession(db, done.sessionToken, START))?.factor).toBe('passkey');
    const { rows } = await owner.query<{ id: string; label: string; counter: string; backedUp: boolean; transports: string[] }>(
      'SELECT "id", "label", "counter"::text AS "counter", "backedUp", "transports" FROM "AdminPasskey"',
    );
    expect(rows).toStrictEqual([{ id: auth.id, label: 'Phone', counter: '0', backedUp: true, transports: ['internal'] }]);
    // The code typed at setup is used up; the next step's works, and so does a recovery code.
    expect(await useTotp(deps, code)).toBe('wrong');
    clock = START + 30_000;
    expect(await useTotp(deps, hotp(start.totpSecret, totpStep(clock)))).toBe('ok');
    expect(await useRecoveryCode(deps, done.codes[0] ?? '')).toBe('ok');
    // The token is spent: the same setup can't run again.
    const again = await beginSetup(passkeyDeps(), issued.token);
    expect(again).toBeNull();
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, new SoftAuthenticator(SITE), start.options.challenge, code))).toStrictEqual({ refused: 'token' });
    expect(alerts).toHaveLength(1);
  });

  it('refuses a bad or expired token, another purpose’s challenge and an answer for another site; nothing is enrolled', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    expect(await beginSetup(passkeyDeps(), `${issued.token}x`)).toBeNull();
    const start = await beginSetup(passkeyDeps(), issued.token);
    if (start === null) throw new Error('beginSetup refused a new token');
    const auth = new SoftAuthenticator(SITE);
    const code = hotp(start.totpSecret, totpStep(START));
    expect(await finishSetup(passkeyDeps(), { ...answerFor(issued.token, auth, start.options.challenge, code), token: `${issued.token}x` })).toStrictEqual({ refused: 'token' });
    // A sign-in challenge holds no TOTP secret, and isn't a setup's.
    const login = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, auth, login.challenge, code))).toStrictEqual({ refused: 'challenge' });
    // An answer made for another origin spends the challenge.
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, auth, start.options.challenge, code, 'https://joudy.lablo.example.evil'))).toStrictEqual({ refused: 'passkey' });
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, auth, start.options.challenge, code))).toStrictEqual({ refused: 'challenge' });
    // A passkey without user verification is refused too.
    const second = await beginSetup(passkeyDeps(), issued.token);
    if (second === null) throw new Error('beginSetup refused a live token');
    const tapOnly = new SoftAuthenticator(SITE, { userVerified: false });
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, tapOnly, second.options.challenge, hotp(second.totpSecret, totpStep(START))))).toStrictEqual({ refused: 'passkey' });
    // Past the token's hour, a right answer is refused.
    const third = await beginSetup(passkeyDeps(), issued.token);
    if (third === null) throw new Error('beginSetup refused a live token');
    clock = START + SETUP_TOKEN_MS;
    expect(await finishSetup(passkeyDeps(), answerFor(issued.token, auth, third.options.challenge, hotp(third.totpSecret, totpStep(clock))))).toStrictEqual({ refused: 'token' });
    for (const table of ['AdminPasskey', 'AdminTotp', 'AdminRecovery', 'AdminSession']) expect(await count(table)).toBe(0);
    expect(await count('AdminSetup')).toBe(1);
    expect(alerts).toStrictEqual([]);
  });

  it('two answers racing with one token: one wins, the other enrols nothing', async () => {
    const issued = await issueSetupToken(ownerQuery, START);
    const one = await beginSetup(passkeyDeps(), issued.token);
    const two = await beginSetup(passkeyDeps(), issued.token);
    if (one === null || two === null) throw new Error('beginSetup refused a live token');
    const results = await Promise.all(
      [one, two].map((start) => finishSetup(passkeyDeps(), answerFor(issued.token, new SoftAuthenticator(SITE), start.options.challenge, hotp(start.totpSecret, totpStep(START))))),
    );
    expect(results.filter((result) => 'codes' in result)).toHaveLength(1);
    expect(results.filter((result) => 'refused' in result)).toStrictEqual([{ refused: 'token' }]);
    expect(await count('AdminPasskey')).toBe(1);
    expect(await count('AdminTotp')).toBe(1);
    expect(await count('AdminRecovery')).toBe(RECOVERY_CODES);
    expect(await count('AdminSession')).toBe(1);
    expect(alerts).toStrictEqual([SETUP_ALERT]);
  });

  it('lifts the code lock', async () => {
    for (let index = 0; index < CODE_LOCK_AFTER; index += 1) await useRecoveryCode(deps, 'AAAA-AAAA-AAAA-AAAA');
    expect(await codesLocked(db)).toBe(true);
    await enrol();
    expect(await codesLocked(db)).toBe(false);
  });
});

describe('signing in with a passkey', () => {
  it('signs in once per challenge, moves the counter and lifts the code lock', async () => {
    const { auth } = await enrol();
    for (let index = 0; index < CODE_LOCK_AFTER; index += 1) await useTotp(deps, '000000');
    expect(await codesLocked(db)).toBe(true);
    clock = START + 60_000;
    const options = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(options.allowCredentials?.map((key) => key.id)).toStrictEqual([auth.id]);
    const answer = auth.answer(options.challenge);
    const token = await passkeyLogin(passkeyDeps(), answer);
    if (token === null) throw new Error('a right passkey answer was refused');
    expect((await findSession(db, token, clock))?.factor).toBe('passkey');
    expect(await codesLocked(db)).toBe(false);
    // Read through Prisma: pg reads a timestamp without a zone as local time.
    expect(await db.adminPasskey.findMany({ select: { counter: true, lastUsedAt: true } })).toStrictEqual([{ counter: 1n, lastUsedAt: new Date(clock) }]);
    // The same answer again finds its challenge spent.
    expect(await passkeyLogin(passkeyDeps(), answer)).toBeNull();
    expect(await count('AdminSession')).toBe(2);
  });

  it('refuses a counter going back, an unknown passkey, another purpose’s challenge and another site, spending the challenge', async () => {
    const { auth } = await enrol();
    const first = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyLogin(passkeyDeps(), auth.answer(first.challenge))).not.toBeNull();
    const back = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyLogin(passkeyDeps(), auth.answer(back.challenge, { counter: 1 }))).toBeNull();
    expect(await passkeyLogin(passkeyDeps(), auth.answer(back.challenge))).toBeNull();
    const unknown = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyLogin(passkeyDeps(), new SoftAuthenticator(SITE).answer(unknown.challenge))).toBeNull();
    const stepUp = await beginPasskeyCheck(passkeyDeps(), 'stepup');
    expect(await passkeyLogin(passkeyDeps(), auth.answer(stepUp.challenge))).toBeNull();
    const elsewhere = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyLogin(passkeyDeps(), auth.answer(elsewhere.challenge, { origin: 'https://lablo.example' }))).toBeNull();
    expect(await count('AdminChallenge')).toBe(0);
    expect(await count('AdminSession')).toBe(2);
  });
});

describe('step-up and adding a passkey', () => {
  it('a passkey tap or a TOTP code steps up; adding a passkey needs one within 5 minutes, and alerts', async () => {
    const { auth, secret, sessionToken } = await enrol();
    const tokenHash = secretHash(sessionToken);
    clock = START + STEP_UP_MS;
    const stale = await findSession(db, sessionToken, clock);
    if (stale === null) throw new Error('the session ended early');
    await expect(beginAddPasskey(passkeyDeps(), stale)).rejects.toBeInstanceOf(StepUpNeeded);
    // A sign-in challenge doesn't step up.
    const login = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyStepUp(passkeyDeps(), { tokenHash }, auth.answer(login.challenge))).toBe(false);
    const tap = await beginPasskeyCheck(passkeyDeps(), 'stepup');
    expect(await passkeyStepUp(passkeyDeps(), { tokenHash }, auth.answer(tap.challenge))).toBe(true);
    const fresh = await findSession(db, sessionToken, clock);
    if (fresh === null) throw new Error('the session ended early');
    expect(fresh.stepUpAt?.getTime()).toBe(clock);
    const options = await beginAddPasskey(passkeyDeps(), fresh);
    expect(options.excludeCredentials?.map((key) => key.id)).toStrictEqual([auth.id]);
    const spare = new SoftAuthenticator(SITE);
    expect(await addPasskey(passkeyDeps(), fresh, spare.register(options.challenge), `  Spare\n key ${'x'.repeat(LABEL_MAX)}`)).toBe(true);
    expect(alerts).toStrictEqual([PASSKEY_ALERT]);
    const { rows } = await owner.query<{ label: string }>('SELECT "label" FROM "AdminPasskey" WHERE "id" = $1', [spare.id]);
    expect(rows).toStrictEqual([{ label: `Spare key ${'x'.repeat(LABEL_MAX - 10)}` }]);
    // An enrolled passkey can't be added again (its counter would start over).
    const twice = await beginAddPasskey(passkeyDeps(), fresh);
    expect(await addPasskey(passkeyDeps(), fresh, spare.register(twice.challenge), 'again')).toBe(false);
    const login2 = await beginPasskeyCheck(passkeyDeps(), 'login');
    expect(await passkeyLogin(passkeyDeps(), spare.answer(login2.challenge))).not.toBeNull();
    // Five minutes later, the step-up has aged out, even with a challenge in hand; a TOTP code renews it.
    const late = await beginAddPasskey(passkeyDeps(), fresh);
    clock += STEP_UP_MS;
    await expect(addPasskey(passkeyDeps(), fresh, new SoftAuthenticator(SITE).register(late.challenge), 'late')).rejects.toBeInstanceOf(StepUpNeeded);
    expect(await codeStepUp(deps, { tokenHash }, hotp(secret, totpStep(clock)))).toBe('ok');
    expect((await findSession(db, sessionToken, clock))?.stepUpAt?.getTime()).toBe(clock);
    expect(await codeStepUp(deps, { tokenHash }, hotp(secret, totpStep(clock)))).toBe('wrong');
    expect(alerts).toStrictEqual([PASSKEY_ALERT]);
    expect(await count('AdminPasskey')).toBe(2);
  });
});
