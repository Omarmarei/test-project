/**
 * A stand-in Cloudflare Access team for the tests (RELAY step 94a1): an RS256 key pair, its JWK as
 * the certs endpoint serves it, and tokens signed with it. 94a5's e2e stand-in issuer reuses it.
 */

export const TEAM = 'https://lablo-test.cloudflareaccess.com';
export const AUD = 'a3f1c2d4e5b6a7980f1e2d3c4b5a69788796a5b4c3d2e1f0a9b8c7d6e5f4a3b2';
export const EMAIL = 'owner@lablo.test';

export interface TestTeam {
  readonly kid: string;
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
  readonly jwk: JsonWebKey & { kid: string };
}

export async function newTeam(kid = 'kid-1'): Promise<TestTeam> {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const exported = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { kid, privateKey: pair.privateKey, publicKey: pair.publicKey, jwk: { kty: 'RSA', n: exported.n, e: exported.e, alg: 'RS256', use: 'sig', kid } };
}

const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A token signed by `team` (or by `signer` instead, for a forged one). */
export async function signToken(
  team: TestTeam,
  claims: Record<string, unknown>,
  options: { readonly header?: Record<string, unknown>; readonly signer?: CryptoKey } = {},
): Promise<string> {
  const head = part(options.header ?? { alg: 'RS256', kid: team.kid, typ: 'JWT' });
  const body = part(claims);
  const signature = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, options.signer ?? team.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(signature).toString('base64url')}`;
}

/** The claims Access puts in an application token for Omar at `nowMs`, with `extra` over them. */
export function goodClaims(nowMs: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(nowMs / 1000);
  return { aud: [AUD], email: EMAIL, exp: now + 3600, iat: now, nbf: now, iss: TEAM, type: 'app', sub: 'user-1', country: 'EG', identity_nonce: 'n', ...extra };
}
