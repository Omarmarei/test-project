/**
 * The sign-in's rows (RELAY step 94a3; docs/design/admin-panel.md "Login layers"), in the panel's
 * own database as `lablo_admin_app`: the setup token, WebAuthn challenges, sessions, the
 * authenticator app, the recovery codes and the code lock. The rules for codes and sessions are in
 * `totp.ts`, `secrets.ts` and `session.ts`; this file only stores and reads.
 *
 * Every "works once" is a conditional write whose row count decides, so two requests racing with
 * one code can't both win.
 *
 * The passkey ceremonies (sign-in, step-up, adding one, and /setup's first factors) are at the
 * end: each hands out a challenge, kept here, and takes it back once when the answer comes.
 */
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { AdminDb, AdminTx } from './db';
import type { AdminSite } from './env';
import type { NewPasskey, StoredPasskey } from './passkeys';
import { authenticationOptions, challengeOf, registrationOptions, verifyAuthentication, verifyRegistration } from './passkeys';
import { newRecoveryCodes, newToken, recoveryHash, secretHash } from './secrets';
import type { SessionFactor, SessionRow } from './session';
import { requireStepUp, sessionState } from './session';
import { matchTotp, newTotpSecret, openSecret, sealSecret } from './totp';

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

/** Keeps a challenge the panel handed out, with a setup's sealed TOTP secret; drops the expired ones nobody answered. */
export async function saveChallenge(db: AdminDb, challenge: string, purpose: ChallengePurpose, now: number, sealed?: Uint8Array): Promise<void> {
  await db.adminChallenge.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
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
export async function createSession(db: AdminTx, factor: SessionFactor, now: number): Promise<string> {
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

/** Signs one session out: its cookie signs nothing in from now on. The row stays (RELAY step 94a4). */
export async function endSession(db: AdminDb, tokenHash: string, now: number): Promise<void> {
  await db.adminSession.updateMany({ where: { tokenHash, endedAt: null }, data: { endedAt: new Date(now) } });
}

/** "Sign out everywhere": ends every session not ended yet, and gives how many rows it ended. */
export async function endAllSessions(db: AdminDb, now: number): Promise<number> {
  const ended = await db.adminSession.updateMany({ where: { endedAt: null }, data: { endedAt: new Date(now) } });
  return ended.count;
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

/** Locks the codes and alerts Omar, once. */
async function lockCodes(deps: FactorDeps): Promise<void> {
  const locked = await deps.db.adminLock.updateMany({ where: { kind: CODE_LOCK, lockedAt: null }, data: { lockedAt: new Date(deps.now()) } });
  if (locked.count === 1) await deps.alert(LOCK_ALERT);
}

/**
 * One try at a code, counted before the code is looked at, so tries sent together share the same
 * five: a sixth since the last right code locks the codes and isn't checked. A right code ends the
 * run; the fifth wrong one locks. Nothing is counted or checked while locked.
 */
async function tryCode(deps: FactorDeps, check: () => Promise<boolean>): Promise<CodeVerdict> {
  if (await codesLocked(deps.db)) return 'locked';
  const { failuresInRow: tries } = await deps.db.adminLock.upsert({ where: { kind: CODE_LOCK }, create: { kind: CODE_LOCK, failuresInRow: 1 }, update: { failuresInRow: { increment: 1 } } });
  if (tries <= CODE_LOCK_AFTER && (await check())) {
    await codesCleared(deps.db, false);
    return 'ok';
  }
  if (tries >= CODE_LOCK_AFTER) await lockCodes(deps);
  return tries > CODE_LOCK_AFTER ? 'locked' : 'wrong';
}

/** A right code ends the run of failures; a passkey sign-in also lifts the lock. */
export async function codesCleared(db: AdminTx, byPasskey: boolean): Promise<void> {
  await db.adminLock.updateMany({ where: { kind: CODE_LOCK }, data: byPasskey ? { failuresInRow: 0, lockedAt: null } : { failuresInRow: 0 } });
}

export type CodeVerdict = 'ok' | 'wrong' | 'locked';

// --- The authenticator app -------------------------------------------------------------------

/** The longest name Omar can give a factor. */
export const LABEL_MAX = 40;

/** A factor's name as typed, its spaces folded and cut to `LABEL_MAX`, or `fallback` when blank. */
export function factorLabel(typed: string, fallback: string): string {
  const label = typed.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX).trim();
  return label === '' ? fallback : label;
}

/** Enrols an authenticator app whose secret Omar's app now holds; gives the row's id. */
export async function addTotp(deps: { readonly db: AdminTx; readonly totpKey: Uint8Array }, secret: Uint8Array, label: string, step: number | null, now: number): Promise<string> {
  const id = newToken().slice(0, 22);
  const sealedSecret = Uint8Array.from(sealSecret(deps.totpKey, secret, id));
  await deps.db.adminTotp.create({
    data: { id, sealedSecret, label: factorLabel(label, 'Authenticator app'), lastStep: step, createdAt: new Date(now), lastUsedAt: step === null ? null : new Date(now) },
  });
  return id;
}

/**
 * Checks a TOTP code against every enrolled app. A right code is used up (its step kept, so it
 * can't work twice); a wrong one counts towards the lock. Nothing is checked while locked.
 */
export function useTotp(deps: FactorDeps, code: string): Promise<CodeVerdict> {
  return tryCode(deps, async () => {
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
      if (used.count === 1) return true;
    }
    return false;
  });
}

// --- Recovery codes --------------------------------------------------------------------------

/** Replaces every recovery code with a new set, and gives the new codes (shown once, never stored). */
export function replaceRecoveryCodes(db: AdminDb, now: number): Promise<string[]> {
  return db.$transaction((tx) => writeRecoveryCodes(tx, now));
}

/** `replaceRecoveryCodes` inside a transaction the caller holds. */
async function writeRecoveryCodes(tx: AdminTx, now: number): Promise<string[]> {
  const codes = newRecoveryCodes();
  const createdAt = new Date(now);
  await tx.adminRecovery.deleteMany({});
  await tx.adminRecovery.createMany({ data: codes.map((code) => ({ id: newToken().slice(0, 22), codeHash: recoveryHash(code) ?? '', createdAt })) });
  return codes;
}

/** Uses a recovery code, once. A wrong or used code counts towards the lock. */
export function useRecoveryCode(deps: FactorDeps, typed: string): Promise<CodeVerdict> {
  return tryCode(deps, async () => {
    const codeHash = recoveryHash(typed);
    if (codeHash === null) return false;
    const used = await deps.db.adminRecovery.updateMany({ where: { codeHash, usedAt: null }, data: { usedAt: new Date(deps.now()) } });
    return used.count === 1;
  });
}

// --- Signing in and stepping up with a code --------------------------------------------------

/** Signs in with a TOTP or a recovery code: the cookie's token, or why it was refused. */
export async function codeLogin(deps: FactorDeps, kind: 'totp' | 'recovery', code: string): Promise<{ token: string } | { refused: 'wrong' | 'locked' }> {
  const verdict = kind === 'totp' ? await useTotp(deps, code) : await useRecoveryCode(deps, code);
  if (verdict !== 'ok') return { refused: verdict };
  return { token: await createSession(deps.db, kind, deps.now()) };
}

/** A TOTP code as a step-up on a signed-in session (a recovery code is for signing in only). */
export async function codeStepUp(deps: FactorDeps, session: Pick<Session, 'tokenHash'>, code: string): Promise<CodeVerdict> {
  const verdict = await useTotp(deps, code);
  if (verdict === 'ok') await markStepUp(deps.db, session.tokenHash, deps.now());
  return verdict;
}

// --- Passkeys --------------------------------------------------------------------------------

/** The name a new passkey is saved under in Omar's password manager. */
export const PASSKEY_USER = 'Lablo admin';
export const SETUP_ALERT = 'Lablo admin: the setup token was used. A new passkey, authenticator app and recovery codes are enrolled.';
export const PASSKEY_ALERT = 'Lablo admin: a new passkey was added.';

/** The passkey ceremonies need the panel's origin and RP ID too (`readAdminEnv`'s `site`). */
export interface PasskeyDeps extends FactorDeps {
  readonly site: AdminSite;
}

/** What the security page lists (RELAY step 94a4): names and dates, never a key or a secret. */
export interface FactorList {
  readonly passkeys: readonly { readonly label: string; readonly createdAt: Date; readonly lastUsedAt: Date | null; readonly backedUp: boolean }[];
  readonly apps: readonly { readonly label: string; readonly createdAt: Date; readonly lastUsedAt: Date | null }[];
  /** Recovery codes not used yet. */
  readonly recoveryLeft: number;
}

export async function factorList(db: AdminDb): Promise<FactorList> {
  const passkeys = await db.adminPasskey.findMany({ select: { label: true, createdAt: true, lastUsedAt: true, backedUp: true }, orderBy: { createdAt: 'asc' } });
  const apps = await db.adminTotp.findMany({ select: { label: true, createdAt: true, lastUsedAt: true }, orderBy: { createdAt: 'asc' } });
  const recoveryLeft = await db.adminRecovery.count({ where: { usedAt: null } });
  return { passkeys, apps, recoveryLeft };
}

/** The passkeys enrolled, oldest first. */
function enrolled(db: AdminDb): Promise<StoredPasskey[]> {
  return db.adminPasskey.findMany({ select: { id: true, publicKey: true, counter: true, transports: true }, orderBy: { createdAt: 'asc' } });
}

/** Stores a new passkey; false when that credential is enrolled already (its counter is never reset). */
async function insertPasskey(db: AdminTx, passkey: NewPasskey, label: string, now: number): Promise<boolean> {
  const made = await db.adminPasskey.createMany({
    data: [
      {
        id: passkey.id,
        publicKey: Uint8Array.from(passkey.publicKey),
        counter: BigInt(passkey.counter),
        transports: passkey.transports,
        backedUp: passkey.backedUp,
        label: factorLabel(label, 'Passkey'),
        createdAt: new Date(now),
      },
    ],
    skipDuplicates: true,
  });
  return made.count === 1;
}

/** Hands out a challenge to sign in, or to step up, with any enrolled passkey. */
export async function beginPasskeyCheck(deps: PasskeyDeps, purpose: 'login' | 'stepup'): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const options = await authenticationOptions(deps.site, await enrolled(deps.db));
  await saveChallenge(deps.db, options.challenge, purpose, deps.now());
  return options;
}

/**
 * Whether a passkey's answer signs a challenge handed out for `purpose`. The challenge is spent
 * first, whatever follows, so a replayed answer finds nothing; the signature counter moves on with
 * a conditional write (one going back is refused by the library), so two uses of one answer can't
 * both pass.
 */
async function provePasskey(deps: PasskeyDeps, response: AuthenticationResponseJSON, purpose: 'login' | 'stepup'): Promise<boolean> {
  const challenge = challengeOf(response);
  if (challenge === null || (await takeChallenge(deps.db, challenge, purpose, deps.now())) === null) return false;
  if (typeof response.id !== 'string') return false;
  const passkey = await deps.db.adminPasskey.findUnique({ where: { id: response.id } });
  if (passkey === null) return false;
  const proved = await verifyAuthentication(deps.site, response, challenge, passkey);
  if (proved === null) return false;
  const moved = await deps.db.adminPasskey.updateMany({
    where: { id: passkey.id, counter: passkey.counter },
    data: { counter: BigInt(proved.counter), backedUp: proved.backedUp, lastUsedAt: new Date(deps.now()) },
  });
  return moved.count === 1;
}

/** Signs in with a passkey, which also lifts the code lock: the cookie's token, or null. */
export async function passkeyLogin(deps: PasskeyDeps, response: AuthenticationResponseJSON): Promise<string | null> {
  if (!(await provePasskey(deps, response, 'login'))) return null;
  await codesCleared(deps.db, true);
  return createSession(deps.db, 'passkey', deps.now());
}

/** A passkey tap as a step-up on a signed-in session. */
export async function passkeyStepUp(deps: PasskeyDeps, session: Pick<Session, 'tokenHash'>, response: AuthenticationResponseJSON): Promise<boolean> {
  if (!(await provePasskey(deps, response, 'stepup'))) return false;
  await markStepUp(deps.db, session.tokenHash, deps.now());
  return true;
}

/** Hands out a challenge to add a passkey. A factor change needs a fresh step-up (throws `StepUpNeeded`). */
export async function beginAddPasskey(deps: PasskeyDeps, session: Pick<SessionRow, 'stepUpAt'>): Promise<PublicKeyCredentialCreationOptionsJSON> {
  requireStepUp(session, deps.now());
  const options = await registrationOptions(deps.site, await enrolled(deps.db), PASSKEY_USER);
  await saveChallenge(deps.db, options.challenge, 'register', deps.now());
  return options;
}

/** Adds the passkey a registration answer proves, and alerts Omar. Needs a fresh step-up (throws `StepUpNeeded`). */
export async function addPasskey(deps: PasskeyDeps, session: Pick<SessionRow, 'stepUpAt'>, response: RegistrationResponseJSON, label: string): Promise<boolean> {
  requireStepUp(session, deps.now());
  const challenge = challengeOf(response);
  if (challenge === null || (await takeChallenge(deps.db, challenge, 'register', deps.now())) === null) return false;
  const passkey = await verifyRegistration(deps.site, response, challenge);
  if (passkey === null || !(await insertPasskey(deps.db, passkey, label, deps.now()))) return false;
  await deps.alert(PASSKEY_ALERT);
  return true;
}

// --- /setup: the first factors ---------------------------------------------------------------

/** A setup under way: the browser's options to make a passkey, and the new TOTP secret for Omar's app. */
export interface SetupStart {
  readonly options: PublicKeyCredentialCreationOptionsJSON;
  /** Shown once as a QR code and base32 text; kept only sealed in the challenge's row. */
  readonly totpSecret: Uint8Array;
}

export interface SetupAnswer {
  readonly token: string;
  readonly response: RegistrationResponseJSON;
  /** The code Omar's authenticator app shows for the new secret. */
  readonly totpCode: string;
  readonly passkeyLabel: string;
  readonly totpLabel: string;
}

/** Why /setup refused: the token, the challenge (unknown, spent or expired), the code, or the passkey's answer. */
export type SetupRefusal = 'token' | 'challenge' | 'code' | 'passkey';

/** The transaction's way out when another request used the token first, or the passkey is enrolled already. */
class SetupRaced extends Error {
  constructor(readonly refused: SetupRefusal) {
    super(refused);
  }
}

/** Starts /setup with a live token: a passkey challenge holding a new TOTP secret, sealed to it. Null for a bad token. */
export async function beginSetup(deps: PasskeyDeps, token: string): Promise<SetupStart | null> {
  const now = deps.now();
  if (!(await setupTokenValid(deps.db, token, now))) return null;
  const options = await registrationOptions(deps.site, await enrolled(deps.db), PASSKEY_USER);
  const totpSecret = newTotpSecret();
  await saveChallenge(deps.db, options.challenge, 'setup', now, sealSecret(deps.totpKey, totpSecret, options.challenge));
  return { options, totpSecret };
}

/**
 * Ends /setup: with a live token, the challenge's TOTP secret and a code from Omar's app for it,
 * and a passkey answering the challenge, it enrols both, makes 10 recovery codes, uses up the
 * token, lifts the code lock and signs in, in one transaction; then alerts Omar. A wrong code
 * leaves the challenge, so the code can be typed again; anything after it spends the challenge.
 * The token's row is deleted on a condition, so two answers racing with one token can't both win.
 */
export async function finishSetup(deps: PasskeyDeps, answer: SetupAnswer): Promise<{ sessionToken: string; codes: string[] } | { refused: SetupRefusal }> {
  const now = deps.now();
  if (!(await setupTokenValid(deps.db, answer.token, now))) return { refused: 'token' };
  const challenge = challengeOf(answer.response);
  const held = challenge === null ? null : await deps.db.adminChallenge.findUnique({ where: { challenge } });
  if (challenge === null || held === null || held.purpose !== 'setup' || held.sealed === null || held.expiresAt.getTime() <= now) return { refused: 'challenge' };
  const secret = openSecret(deps.totpKey, held.sealed, challenge);
  if (secret === null) return { refused: 'challenge' };
  const step = matchTotp(secret, answer.totpCode, now, null);
  if (step === null) return { refused: 'code' };
  if ((await takeChallenge(deps.db, challenge, 'setup', now)) === null) return { refused: 'challenge' };
  const passkey = await verifyRegistration(deps.site, answer.response, challenge);
  if (passkey === null) return { refused: 'passkey' };
  try {
    const done = await deps.db.$transaction(async (tx) => {
      const used = await tx.adminSetup.deleteMany({ where: { tokenHash: secretHash(answer.token), expiresAt: { gt: new Date(now) } } });
      if (used.count !== 1) throw new SetupRaced('token');
      if (!(await insertPasskey(tx, passkey, answer.passkeyLabel, now))) throw new SetupRaced('passkey');
      await addTotp({ db: tx, totpKey: deps.totpKey }, secret, answer.totpLabel, step, now);
      const codes = await writeRecoveryCodes(tx, now);
      await codesCleared(tx, true);
      return { sessionToken: await createSession(tx, 'passkey', now), codes };
    });
    await deps.alert(SETUP_ALERT);
    return done;
  } catch (error) {
    if (error instanceof SetupRaced) return { refused: error.refused };
    throw error;
  }
}
