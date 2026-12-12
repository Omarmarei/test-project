/**
 * Passkeys (RELAY step 94a3; docs/design/admin-panel.md "Login layers"): `@simplewebauthn/server`
 * with the panel's own settings. The RP ID and origin come from `LABLO_ADMIN_ORIGIN`
 * (`readAdminEnv`'s `site`), user verification is required (a fingerprint, a face or the device's
 * PIN, never a bare tap), and only ES256 and RS256 keys are taken. No attestation is asked for:
 * which authenticator Omar uses is his business, and the Access login and the setup token already
 * say it is him.
 *
 * A challenge is kept in `AdminChallenge` until its answer comes back (`factors.ts`), so these
 * functions take the challenge the caller has just taken back, never one from the browser alone.
 */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { AdminSite } from './env';

/** COSE algorithm ids: ES256 (-7) and RS256 (-257). */
export const PASSKEY_ALGORITHMS = [-7, -257] as const;
export const PASSKEY_TIMEOUT_MS = 120_000;
const RP_NAME = 'Lablo admin';

/** A stored passkey, as `AdminPasskey` keeps it. */
export interface StoredPasskey {
  readonly id: string;
  readonly publicKey: Uint8Array;
  readonly counter: bigint;
  readonly transports: readonly string[];
}

/** A passkey just registered, to store. */
export interface NewPasskey {
  readonly id: string;
  readonly publicKey: Uint8Array;
  readonly counter: number;
  readonly transports: string[];
  readonly backedUp: boolean;
}

/** The browser's options to make a passkey; `existing` ones are excluded, so one device can't enrol twice. */
export function registrationOptions(site: AdminSite, existing: readonly Pick<StoredPasskey, 'id' | 'transports'>[], userName: string): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: site.rpID,
    userName,
    // One user, always the same handle, so a synced passkey replaces itself instead of piling up.
    userID: new TextEncoder().encode('lablo-admin'),
    timeout: PASSKEY_TIMEOUT_MS,
    attestationType: 'none',
    excludeCredentials: existing.map((key) => ({ id: key.id, transports: [...key.transports] })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    supportedAlgorithmIDs: [...PASSKEY_ALGORITHMS],
  });
}

/** The browser's options to sign in or step up with any enrolled passkey. */
export function authenticationOptions(site: AdminSite, passkeys: readonly Pick<StoredPasskey, 'id' | 'transports'>[]): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: site.rpID,
    timeout: PASSKEY_TIMEOUT_MS,
    userVerification: 'required',
    allowCredentials: passkeys.map((key) => ({ id: key.id, transports: [...key.transports] })),
  });
}

/** The challenge a browser's answer signed (its clientDataJSON's), to take back from the store; null when unreadable. */
export function challengeOf(response: { response?: { clientDataJSON?: unknown } } | null | undefined): string | null {
  const data = response?.response?.clientDataJSON;
  if (typeof data !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as { challenge?: unknown };
    return typeof parsed.challenge === 'string' && parsed.challenge !== '' ? parsed.challenge : null;
  } catch {
    return null;
  }
}

/** The new passkey a registration answer proves, or null for any failure (the reason isn't shown). */
export async function verifyRegistration(site: AdminSite, response: RegistrationResponseJSON, challenge: string): Promise<NewPasskey | null> {
  try {
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: site.origin,
      expectedRPID: site.rpID,
      requireUserVerification: true,
      supportedAlgorithmIDs: [...PASSKEY_ALGORITHMS],
    });
    if (!result.verified) return null;
    const { credential, credentialBackedUp } = result.registrationInfo;
    return { id: credential.id, publicKey: Uint8Array.from(credential.publicKey), counter: credential.counter, transports: [...(credential.transports ?? [])], backedUp: credentialBackedUp };
  } catch {
    return null;
  }
}

/** The passkey's new signature counter when the answer is its signature over `challenge`, or null. */
export async function verifyAuthentication(
  site: AdminSite,
  response: AuthenticationResponseJSON,
  challenge: string,
  passkey: StoredPasskey,
): Promise<{ counter: number; backedUp: boolean } | null> {
  if (response.id !== passkey.id) return null;
  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: site.origin,
      expectedRPID: site.rpID,
      requireUserVerification: true,
      credential: { id: passkey.id, publicKey: Uint8Array.from(passkey.publicKey), counter: Number(passkey.counter), transports: [...passkey.transports] as AuthenticatorTransport[] },
    });
    return result.verified ? { counter: result.authenticationInfo.newCounter, backedUp: result.authenticationInfo.credentialBackedUp } : null;
  } catch {
    return null;
  }
}
