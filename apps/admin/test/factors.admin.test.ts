import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { AdminDb } from '../src/server/db';
import type { FactorDeps } from '../src/server/factors';
import {
  addTotp,
  CHALLENGE_MS,
  CODE_LOCK_AFTER,
  codesCleared,
  codesLocked,
  createSession,
  findSession,
  LOCK_ALERT,
  markStepUp,
  replaceRecoveryCodes,
  saveChallenge,
  setupTokenValid,
  takeChallenge,
  useRecoveryCode,
  useTotp,
} from '../src/server/factors';
import { PrismaClient } from '../src/generated/prisma/client';
import { secretHash } from '../src/server/secrets';
import { SESSION_IDLE_MS, SESSION_MAX_MS } from '../src/server/session';
import { issueSetupToken, SETUP_TOKEN_MS } from '../src/server/setup-token';
import { hotp, newTotpSecret, totpStep } from '../src/server/totp';
import { RUNTIME_ROLE } from './admin-db';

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
