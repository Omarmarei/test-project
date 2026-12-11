/**
 * The sign-in's rows (RELAY step 94a3; docs/design/admin-panel.md "Login layers"), in the panel's
 * own database as `lablo_admin_app`: the setup token, WebAuthn challenges, sessions, the
 * authenticator app, the recovery codes and the code lock. The rules for codes and sessions are in
 * `totp.ts`, `secrets.ts` and `session.ts`; this file only stores and reads.
 *
 * Every "works once" is a conditional write whose row count decides, so two requests racing with
 * one code can't both win.
 */
import type { AdminDb } from './db';
import { newRecoveryCodes, newToken, recoveryHash, secretHash } from './secrets';
import type { SessionFactor, SessionRow } from './session';
import { sessionState } from './session';
import { matchTotp, openSecret, sealSecret } from './totp';

/** What the sign-in needs besides the database. */
export interface FactorDeps {
  readonly db: AdminDb;
  /** `LABLO_ADMIN_TOTP_KEY`, 32 bytes. */
  readonly totpKey: Uint8Array;
  /** Pushes a line to Omar's phone; never rejects (`alerts.ts`). */
  readonly alert: (text: string) => Promise<void>;
  readonly now: () => number;
}

// --- The setup token -------------------------------------------------------------------------

/** Whether `token` is a setup token that hasn't expired (`pnpm admin:setup` writes it: setup-token.ts). */
export async function setupTokenValid(db: AdminDb, token: string, now: number): Promise<boolean> {
  const row = await db.adminSetup.findUnique({ where: { tokenHash: secretHash(token) } });
  return row !== null && row.expiresAt.getTime() > now;
}

// --- WebAuthn challenges ---------------------------------------------------------------------

export const CHALLENGE_MS = 5 * 60_000;
export type ChallengePurpose = 'setup' | 'register' | 'login' | 'stepup';

/** Keeps a challenge the panel handed out, with a setup's sealed TOTP secret. */
export async function saveChallenge(db: AdminDb, challenge: string, purpose: ChallengePurpose, now: number, sealed?: Uint8Array): Promise<void> {
  await db.adminChallenge.create({
    data: { challenge, purpose, sealed: sealed === undefined ? null : Uint8Array.from(sealed), createdAt: new Date(now), expiresAt: new Date(now + CHALLENGE_MS) },
  });
}

/**
 * Takes a challenge back, once: the row is deleted whatever happens next. Null when it was never
 * handed out, was taken already, is for something else, or has expired.
 */
export async function takeChallenge(db: AdminDb, challenge: string, purpose: ChallengePurpose, now: number): Promise<{ sealed: Uint8Array | null } | null> {
  const rows = await db.$queryRaw<{ purpose: string; sealed: Uint8Array | null; expiresAt: Date }[]>`
    DELETE FROM "AdminChallenge" WHERE "challenge" = ${challenge} RETURNING "purpose", "sealed", "expiresAt"`;
  const row = rows[0];
  if (row === undefined || row.purpose !== purpose || row.expiresAt.getTime() <= now) return null;
  return { sealed: row.sealed === null ? null : Uint8Array.from(row.sealed) };
}

// --- Sessions --------------------------------------------------------------------------------

export interface Session extends SessionRow {
  readonly tokenHash: string;
  readonly factor: string;
}

/**
 * Starts a session and gives the cookie's token (stored only as its hash). Signing in is a fresh
 * proof, so it counts as a step-up: after a recovery code, that is what lets Omar enrol a new factor.
 */
export async function createSession(db: AdminDb, factor: SessionFactor, now: number): Promise<string> {
  const token = newToken();
  const at = new Date(now);
  await db.adminSession.create({ data: { tokenHash: secretHash(token), factor, createdAt: at, lastSeenAt: at, stepUpAt: at } });
  return token;
}

/** The live session the cookie's token names, its last request moved to `now`; null for anything else. */
export async function findSession(db: AdminDb, token: string, now: number): Promise<Session | null> {
  if (token === '') return null;
  const row = await db.adminSession.findUnique({ where: { tokenHash: secretHash(token) } });
  if (row === null || sessionState(row, now) !== 'live') return null;
  await db.adminSession.update({ where: { tokenHash: row.tokenHash }, data: { lastSeenAt: new Date(now) } });
  return { ...row, lastSeenAt: new Date(now) };
}

/** Records a step-up (a passkey tap or a TOTP code) on a session. */
export async function markStepUp(db: AdminDb, tokenHash: string, now: number): Promise<void> {
  await db.adminSession.update({ where: { tokenHash }, data: { stepUpAt: new Date(now) } });
}

// --- The code lock ---------------------------------------------------------------------------

/** TOTP and recovery codes share one lock. */
export const CODE_LOCK = 'code';
/** Failures in a row that lock the codes until a passkey sign-in. */
export const CODE_LOCK_AFTER = 5;
export const LOCK_ALERT = `Lablo admin: TOTP and recovery codes are locked after ${CODE_LOCK_AFTER} wrong codes in a row. A passkey sign-in unlocks them.`;

/** Whether TOTP and recovery codes are locked. */
export async function codesLocked(db: AdminDb): Promise<boolean> {
  const row = await db.adminLock.findUnique({ where: { kind: CODE_LOCK } });
  return row?.lockedAt != null;
}

/** Counts a wrong code; the fifth in a row locks the codes and alerts Omar, once. */
async function codeFailed(deps: FactorDeps): Promise<void> {
  const row = await deps.db.adminLock.upsert({ where: { kind: CODE_LOCK }, create: { kind: CODE_LOCK, failuresInRow: 1 }, update: { failuresInRow: { increment: 1 } } });
  if (row.failuresInRow < CODE_LOCK_AFTER) return;
  const locked = await deps.db.adminLock.updateMany({ where: { kind: CODE_LOCK, lockedAt: null }, data: { lockedAt: new Date(deps.now()) } });
  if (locked.count === 1) await deps.alert(LOCK_ALERT);
}

/** A right code ends the run of failures; a passkey sign-in also lifts the lock. */
export async function codesCleared(db: AdminDb, byPasskey: boolean): Promise<void> {
  await db.adminLock.updateMany({ where: { kind: CODE_LOCK }, data: byPasskey ? { failuresInRow: 0, lockedAt: null } : { failuresInRow: 0 } });
}

export type CodeVerdict = 'ok' | 'wrong' | 'locked';

// --- The authenticator app -------------------------------------------------------------------

/** Enrols an authenticator app whose secret Omar's app now holds; gives the row's id. */
export async function addTotp(deps: Pick<FactorDeps, 'db' | 'totpKey'>, secret: Uint8Array, label: string, step: number | null, now: number): Promise<string> {
  const id = newToken().slice(0, 22);
  const sealedSecret = Uint8Array.from(sealSecret(deps.totpKey, secret, id));
  await deps.db.adminTotp.create({ data: { id, sealedSecret, label, lastStep: step, createdAt: new Date(now), lastUsedAt: step === null ? null : new Date(now) } });
  return id;
}

/**
 * Checks a TOTP code against every enrolled app. A right code is used up (its step kept, so it
 * can't work twice); a wrong one counts towards the lock. Nothing is checked while locked.
 */
export async function useTotp(deps: FactorDeps, code: string): Promise<CodeVerdict> {
  if (await codesLocked(deps.db)) return 'locked';
  const now = deps.now();
  for (const app of await deps.db.adminTotp.findMany()) {
    const secret = openSecret(deps.totpKey, app.sealedSecret, app.id);
    if (secret === null) continue;
    const step = matchTotp(secret, code, now, app.lastStep);
    if (step === null) continue;
    const used = await deps.db.adminTotp.updateMany({
      where: { id: app.id, OR: [{ lastStep: null }, { lastStep: { lt: step } }] },
      data: { lastStep: step, lastUsedAt: new Date(now) },
    });
    if (used.count === 1) {
      await codesCleared(deps.db, false);
      return 'ok';
    }
  }
  await codeFailed(deps);
  return 'wrong';
}

// --- Recovery codes --------------------------------------------------------------------------

/** Replaces every recovery code with a new set, and gives the new codes (shown once, never stored). */
export async function replaceRecoveryCodes(db: AdminDb, now: number): Promise<string[]> {
  const codes = newRecoveryCodes();
  const createdAt = new Date(now);
  await db.$transaction([
    db.adminRecovery.deleteMany({}),
    db.adminRecovery.createMany({ data: codes.map((code) => ({ id: newToken().slice(0, 22), codeHash: recoveryHash(code) ?? '', createdAt })) }),
  ]);
  return codes;
}

/** Uses a recovery code, once. A wrong or used code counts towards the lock. */
export async function useRecoveryCode(deps: FactorDeps, typed: string): Promise<CodeVerdict> {
  if (await codesLocked(deps.db)) return 'locked';
  const codeHash = recoveryHash(typed);
  if (codeHash !== null) {
    const used = await deps.db.adminRecovery.updateMany({ where: { codeHash, usedAt: null }, data: { usedAt: new Date(deps.now()) } });
    if (used.count === 1) {
      await codesCleared(deps.db, false);
      return 'ok';
    }
  }
  await codeFailed(deps);
  return 'wrong';
}
