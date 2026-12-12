/**
 * The security page's actions (RELAY step 94a4), kept free of Next like `sign-in.ts`: stepping up
 * (a passkey tap or a TOTP code), adding a passkey (a write: the wrapper asks for a fresh step-up
 * first), signing out and "Sign out everywhere". Each gets the session the wrapper found.
 *
 * Inputs arrive as `unknown`; the answers never carry a token or a key.
 */
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { underLimits } from './attempts';
import { audited, auditEvent } from './audit';
import type { PasskeyDeps, Session } from './factors';
import { addPasskey, beginAddPasskey, beginPasskeyCheck, codeStepUp, endAllSessions, endSession, passkeyStepUp } from './factors';
import { field, fields } from './sign-in';

type Signed = Pick<Session, 'tokenHash' | 'stepUpAt'>;

export type StepUpAnswer = { readonly ok: true } | { readonly ok: false; readonly refused: 'wrong' | 'locked' | 'closed' };

/** The step-up's passkey challenge. */
export function stepUpStart(deps: PasskeyDeps): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return beginPasskeyCheck(deps, 'stepup');
}

/** Steps the session up with a passkey's answer, under the login limits. */
export async function stepUpWithPasskey(deps: PasskeyDeps, session: Signed, response: unknown): Promise<StepUpAnswer> {
  const done = await underLimits(deps, 'stepup', 'passkey', session.tokenHash, async () =>
    (await passkeyStepUp(deps, session, fields(response) as unknown as AuthenticationResponseJSON)) ? { ok: true, sessionHash: session.tokenHash, value: null } : { ok: false, refused: 'wrong' },
  );
  return done.ok ? { ok: true } : { ok: false, refused: done.refused };
}

/** Steps the session up with a code from the authenticator app (a recovery code only signs in). */
export async function stepUpWithCode(deps: PasskeyDeps, session: Signed, code: unknown): Promise<StepUpAnswer> {
  const typed = field(code);
  if (typed === null || typed === '') return { ok: false, refused: 'wrong' };
  const done = await underLimits(deps, 'stepup', 'totp', session.tokenHash, async () => {
    const verdict = await codeStepUp(deps, session, typed);
    return verdict === 'ok' ? { ok: true, sessionHash: session.tokenHash, value: null } : { ok: false, refused: verdict };
  });
  return done.ok ? { ok: true } : { ok: false, refused: done.refused };
}

/** The challenge to make a new passkey (needs the fresh step-up the wrapper checked). */
export function addPasskeyStart(deps: PasskeyDeps, session: Signed): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return beginAddPasskey(deps, session);
}

/** Adds the passkey the browser made, between the audit's two rows; Omar's phone hears of it (`addPasskey`). */
export async function addPasskeyFinish(deps: PasskeyDeps, session: Signed, input: unknown): Promise<{ readonly ok: boolean }> {
  const form = fields(input);
  const label = field(form.label) ?? '';
  const ok = await audited(deps.db, { action: 'factor.add', target: 'passkey', before: { label }, sessionHash: session.tokenHash }, deps.now, async () => {
    const added = await addPasskey(deps, session, fields(form.response) as unknown as RegistrationResponseJSON, label);
    return { outcome: added ? 'ok' : 'refused', value: added, ...(added ? { after: { label } } : {}) };
  });
  return { ok };
}

/** Signs this session out, and ends its cookie. */
export async function signOut(deps: PasskeyDeps, session: Pick<Session, 'tokenHash'>, clearCookie: () => void): Promise<{ readonly ok: true }> {
  await endSession(deps.db, session.tokenHash, deps.now());
  await auditEvent(deps.db, { action: 'signout', sessionHash: session.tokenHash }, 'ok', deps.now());
  clearCookie();
  return { ok: true };
}

/** Ends every session, this one too ("Sign out everywhere"). */
export async function signOutEverywhere(deps: PasskeyDeps, session: Pick<Session, 'tokenHash'>, clearCookie: () => void): Promise<{ readonly ok: true }> {
  const ended = await endAllSessions(deps.db, deps.now());
  await auditEvent(deps.db, { action: 'signout.everywhere', after: { ended }, sessionHash: session.tokenHash }, 'ok', deps.now());
  clearCookie();
  return { ok: true };
}
