/**
 * One sign-in or step-up attempt (RELAY step 94a4), under the login limits (`limits.ts`), with its
 * audit row and Omar's alert:
 *
 * - a closed kind is refused without trying, with an audit row and no alert (a burst of tries
 *   doesn't flood his phone);
 * - a wrong passkey or code records a failure, an audit row and an alert;
 * - "locked" (the code lock) is refused without a check, so it isn't a failure;
 * - a success gets an audit row, and a sign-in an alert.
 */
import { auditEvent } from './audit';
import type { FactorDeps } from './factors';
import type { FactorKind } from './limits';
import { kindClosed, recordFailure } from './limits';

export type AttemptPurpose = 'login' | 'stepup';

/** How Omar's alerts name a factor. */
const KIND_WORDS: Readonly<Record<FactorKind, string>> = { passkey: 'a passkey', totp: 'an authenticator app code', recovery: 'a recovery code' };

export function loginAlert(kind: FactorKind): string {
  return `Lablo admin: signed in with ${KIND_WORDS[kind]}.`;
}

export function failureAlert(purpose: AttemptPurpose, kind: FactorKind): string {
  return `Lablo admin: a ${purpose === 'login' ? 'sign-in' : 'step-up'} with ${KIND_WORDS[kind]} failed.`;
}

/** What the attempt itself gave: the session it signed in or stepped up, or why not. */
export type Tried<T> = { readonly ok: true; readonly sessionHash: string; readonly value: T } | { readonly ok: false; readonly refused: 'wrong' | 'locked' };

export type Attempted<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refused: 'wrong' | 'locked' | 'closed' };

/** Runs `attempt` unless `kind` is closed, and records how it went. `sessionHash` is the session stepping up (null for a sign-in). */
export async function underLimits<T>(deps: FactorDeps, purpose: AttemptPurpose, kind: FactorKind, sessionHash: string | null, attempt: () => Promise<Tried<T>>): Promise<Attempted<T>> {
  if (await kindClosed(deps.db, kind, deps.now())) {
    await auditEvent(deps.db, { action: purpose, target: kind, reason: 'closed', sessionHash }, 'refused', deps.now());
    return { ok: false, refused: 'closed' };
  }
  const tried = await attempt();
  if (tried.ok) {
    await auditEvent(deps.db, { action: purpose, target: kind, sessionHash: tried.sessionHash }, 'ok', deps.now());
    if (purpose === 'login') await deps.alert(loginAlert(kind));
    return { ok: true, value: tried.value };
  }
  await auditEvent(deps.db, { action: purpose, target: kind, reason: tried.refused, sessionHash }, 'refused', deps.now());
  if (tried.refused === 'wrong') {
    await recordFailure(deps.db, kind, deps.now());
    await deps.alert(failureAlert(purpose, kind));
  }
  return { ok: false, refused: tried.refused };
}
