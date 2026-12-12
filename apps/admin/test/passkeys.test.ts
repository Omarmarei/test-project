import { describe, expect, it } from 'vitest';
import { authenticationOptions, challengeOf, PASSKEY_ALGORITHMS, registrationOptions, verifyAuthentication, verifyRegistration } from '../src/server/passkeys';

const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };

/**
 * The passkey settings (RELAY step 94a3). A real registration and sign-in run in 94a5's e2e, with
 * Playwright's CDP virtual authenticator; here, the options the browser gets and the refusals.
 */
describe('passkeys (RELAY step 94a3)', () => {
  it('asks to make a passkey for the panel’s RP ID, with user verification, ES256 or RS256, and no attestation', async () => {
    const options = await registrationOptions(SITE, [{ id: 'b2xk', transports: ['usb'] }], 'omar@lablo.example');
    expect(options.rp).toStrictEqual({ name: 'Lablo admin', id: 'joudy.lablo.example' });
    expect(options.user.name).toBe('omar@lablo.example');
    expect(options.authenticatorSelection?.userVerification).toBe('required');
    expect(options.attestation).toBe('none');
    expect(options.pubKeyCredParams.map((param) => param.alg)).toStrictEqual([...PASSKEY_ALGORITHMS]);
    expect(options.excludeCredentials).toStrictEqual([{ id: 'b2xk', type: 'public-key', transports: ['usb'] }]);
    expect(Buffer.from(options.challenge, 'base64url').length).toBeGreaterThanOrEqual(32);
  });

  it('asks to sign in with any enrolled passkey, with user verification, and a new challenge each time', async () => {
    const one = await authenticationOptions(SITE, [{ id: 'b2xk', transports: ['internal'] }]);
    expect(one.rpId).toBe('joudy.lablo.example');
    expect(one.userVerification).toBe('required');
    expect(one.allowCredentials).toStrictEqual([{ id: 'b2xk', type: 'public-key', transports: ['internal'] }]);
    expect((await authenticationOptions(SITE, [])).challenge).not.toBe(one.challenge);
  });

  it('reads the challenge a browser’s answer signed, and nothing from a broken one', () => {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'abc', origin: SITE.origin })).toString('base64url');
    expect(challengeOf({ response: { clientDataJSON } })).toBe('abc');
    expect(challengeOf({ response: { clientDataJSON: 'not json' } })).toBeNull();
    expect(challengeOf({ response: { clientDataJSON: Buffer.from('{"challenge":""}').toString('base64url') } })).toBeNull();
    expect(challengeOf({ response: {} })).toBeNull();
    expect(challengeOf(null)).toBeNull();
  });

  it('refuses a made-up answer, and an answer for another passkey, without throwing', async () => {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: 'abc', origin: SITE.origin })).toString('base64url');
    const registration = { id: 'b2xk', rawId: 'b2xk', type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON, attestationObject: 'AAAA' } } as const;
    expect(await verifyRegistration(SITE, registration, 'abc')).toBeNull();
    const passkey = { id: 'b2xk', publicKey: Uint8Array.from([1, 2, 3]), counter: 0n, transports: [] };
    const answer = { id: 'b2xk', rawId: 'b2xk', type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON, authenticatorData: 'AAAA', signature: 'AAAA' } } as const;
    expect(await verifyAuthentication(SITE, answer, 'abc', passkey)).toBeNull();
    expect(await verifyAuthentication(SITE, { ...answer, id: 'other' }, 'abc', passkey)).toBeNull();
  });
});
