/**
 * What the sign-in's server actions do (RELAY step 94a3; `src/app/actions.ts` hands in the
 * process's dependencies and Next's cookies), kept free of Next so the tests drive it against
 * Postgres:
 *
 * - `/setup`: `setupStart` checks the token and shows a new TOTP secret (link, QR code and text)
 *   with the passkey's options; `setupFinish` enrols both and gives the recovery codes, once.
 * - `/login`: a passkey (`loginStart`, `loginWithPasskey`), or a TOTP or recovery code (`loginWithCode`).
 *
 * Since 94a4 each sign-in runs under the login limits with an audit row and an alert
 * (`attempts.ts`), and /setup's outcome is audited.
 *
 * A server action's arguments are whatever a request sends, so each input arrives as `unknown`.
 * The answers go back to the browser: they never carry the session's token (only `setCookie`
 * does) nor more of a refusal than the page says.
 */
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { underLimits } from './attempts';
import { auditEvent } from './audit';
import type { PasskeyDeps, Session, SetupRefusal } from './factors';
import { beginPasskeyCheck, beginSetup, codeLogin, findSession, finishSetup, passkeyLogin } from './factors';
import type { QrPicture } from './qr';
import { qrPicture } from './qr';
import { secretHash } from './secrets';
import { sessionCookie } from './session';
import { base32, otpauthUri } from './totp';

/** Sets the session's cookie (Next's `cookies().set` in an action). */
export type SetCookie = (cookie: ReturnType<typeof sessionCookie>) => void;

/** The longest text a form field takes: a setup token is 43 characters, a recovery code 16, a label is cut to 40. */
export const FIELD_MAX = 200;

/** A typed field, trimmed; null when it isn't text or is too long. */
export function field(value: unknown): string | null {
  return typeof value === 'string' && value.length <= FIELD_MAX ? value.trim() : null;
}

/** The fields an object sent; an empty set for anything else. */
export function fields(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The new TOTP secret three ways: the link, its QR code, and the base32 text in groups of 4 to type. */
export interface TotpShown {
  readonly uri: string;
  readonly text: string;
  readonly qr: QrPicture;
}

export type SetupShown =
  | { readonly ok: true; readonly options: PublicKeyCredentialCreationOptionsJSON; readonly totp: TotpShown }
  | { readonly ok: false; readonly refused: 'token' };

/** /setup's first step: a live token gives the passkey's options and a new TOTP secret (sealed in the challenge's row). */
export async function setupStart(deps: PasskeyDeps, token: unknown): Promise<SetupShown> {
  const typed = field(token);
  const start = typed === null || typed === '' ? null : await beginSetup(deps, typed);
  if (start === null) return { ok: false, refused: 'token' };
  // The app shows "Lablo admin: <host>", so a second panel (a test one) reads apart.
  const uri = otpauthUri(start.totpSecret, deps.site.rpID);
  const text = (base32(start.totpSecret).match(/.{1,4}/g) ?? []).join(' ');
  return { ok: true, options: start.options, totp: { uri, text, qr: qrPicture(uri) } };
}

export type SetupDone = { readonly ok: true; readonly codes: readonly string[] } | { readonly ok: false; readonly refused: SetupRefusal };

/**
 * /setup's end: the token again, the browser's new passkey, a code from the app and the two
 * labels. Signs in and gives the 10 recovery codes, shown this once. A wrong code (`code`) keeps
 * the challenge, so the page keeps the passkey's answer and asks only for the code again.
 */
export async function setupFinish(deps: PasskeyDeps, setCookie: SetCookie, input: unknown): Promise<SetupDone> {
  const form = fields(input);
  const token = field(form.token);
  if (token === null || token === '') return { ok: false, refused: 'token' };
  const done = await finishSetup(deps, {
    token,
    response: fields(form.response) as unknown as RegistrationResponseJSON,
    totpCode: field(form.totpCode) ?? '',
    passkeyLabel: field(form.passkeyLabel) ?? '',
    totpLabel: field(form.totpLabel) ?? '',
  });
  if ('refused' in done) {
    await auditEvent(deps.db, { action: 'setup', reason: done.refused }, 'refused', deps.now());
    return { ok: false, refused: done.refused };
  }
  await auditEvent(deps.db, { action: 'setup', target: 'passkey', sessionHash: secretHash(done.sessionToken) }, 'ok', deps.now());
  setCookie(sessionCookie(done.sessionToken));
  return { ok: true, codes: done.codes };
}

/** /login's passkey button: a challenge for any enrolled passkey. */
export function loginStart(deps: PasskeyDeps): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return beginPasskeyCheck(deps, 'login');
}

export type PasskeySignIn = { readonly ok: true } | { readonly ok: false; readonly refused: 'wrong' | 'closed' };

/**
 * Signs in with the passkey's answer, under the login limits (RELAY step 94a4: audited, alerted).
 * A refusal says nothing more than wrong, or closed for the hour.
 */
export async function loginWithPasskey(deps: PasskeyDeps, setCookie: SetCookie, response: unknown): Promise<PasskeySignIn> {
  const signed = await underLimits(deps, 'login', 'passkey', null, async () => {
    const token = await passkeyLogin(deps, fields(response) as unknown as AuthenticationResponseJSON);
    return token === null ? { ok: false, refused: 'wrong' } : { ok: true, sessionHash: secretHash(token), value: token };
  });
  if (!signed.ok) return { ok: false, refused: signed.refused === 'closed' ? 'closed' : 'wrong' };
  setCookie(sessionCookie(signed.value));
  return { ok: true };
}

export type CodeSignIn = { readonly ok: true } | { readonly ok: false; readonly refused: 'wrong' | 'locked' | 'closed' };

/**
 * Signs in with a code from the authenticator app (`kind: 'totp'`) or a recovery code, under the
 * login limits. "Locked" means only a passkey signs in now; "closed", that this kind waits an hour.
 */
export async function loginWithCode(deps: PasskeyDeps, setCookie: SetCookie, input: unknown): Promise<CodeSignIn> {
  const form = fields(input);
  const code = field(form.code);
  const kind = form.kind;
  if ((kind !== 'totp' && kind !== 'recovery') || code === null || code === '') return { ok: false, refused: 'wrong' };
  const signed = await underLimits(deps, 'login', kind, null, async () => {
    const result = await codeLogin(deps, kind, code);
    return 'refused' in result ? { ok: false, refused: result.refused } : { ok: true, sessionHash: secretHash(result.token), value: result.token };
  });
  if (!signed.ok) return { ok: false, refused: signed.refused };
  setCookie(sessionCookie(signed.value));
  return { ok: true };
}

/** The live session the cookie names (its last request moved to now), or null. */
export function signedIn(deps: PasskeyDeps, cookie: string | undefined): Promise<Session | null> {
  return findSession(deps.db, cookie ?? '', deps.now());
}
