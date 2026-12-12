/**
 * Cloudflare Access's application token (RELAY step 94a1; docs/design/admin-panel.md "Login
 * layers", layer 1). Access sits in front of joudy.lablo.net and sends every request it lets
 * through with a signed JWT in the `Cf-Access-Jwt-Assertion` header. The panel checks it on every
 * request (`src/proxy.ts`), so the bare `*.vercel.app` address, which Access doesn't cover, answers
 * 403 to everyone.
 *
 * What Cloudflare's docs ask the origin to check ("Validate JWTs", read 2026-12-11): an RS256
 * signature by one of the team's keys (by `kid`), `iss` = the team's origin, `aud` holding the
 * application's AUD tag, `exp` in the future and `nbf` past. "A valid signature alone does not
 * establish that the token is valid for your application." On top of that the panel wants its one
 * user: `email` must be Omar's (a service token carries no email, so it never passes).
 */

/** Where the token arrives. The `CF_Authorization` cookie is not guaranteed, so only the header counts. */
export const ACCESS_HEADER = 'cf-access-jwt-assertion';

/** Clock skew allowed on `exp` and `nbf`, in seconds. */
export const ACCESS_SKEW_S = 60;

/** A token longer than this is refused unread (Access's are about 1 KB; `custom` is trimmed past 1 KB). */
export const ACCESS_MAX_LENGTH = 8192;

/** What the token must say, from the panel's env. */
export interface AccessExpect {
  /** The team's origin, `https://<team>.cloudflareaccess.com`: the token's `iss`. */
  readonly issuer: string;
  /** The Access application's AUD tag. */
  readonly aud: string;
  /** Omar's address, compared without case. */
  readonly email: string;
}

/** The team's public key for a `kid`, or null when the team has none by that id. */
export type AccessKeyFor = (kid: string) => Promise<CryptoKey | null>;

export type AccessRefusal = 'missing' | 'malformed' | 'alg' | 'kid' | 'signature' | 'iss' | 'aud' | 'expired' | 'early' | 'email';

export type AccessVerdict = { readonly ok: true; readonly email: string } | { readonly ok: false; readonly refusal: AccessRefusal };

const PART = /^[A-Za-z0-9_-]+$/;

const refuse = (refusal: AccessRefusal): AccessVerdict => ({ ok: false, refusal });

function jsonPart(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * Checks one token against the team's keys and the panel's env, at `nowMs`. The checks run in
 * order and the first that fails names the refusal (for the tests and the logs, never shown to
 * the visitor). The signature is checked before any claim is trusted.
 */
export async function verifyAccessToken(token: string | null, keyFor: AccessKeyFor, expect: AccessExpect, nowMs: number): Promise<AccessVerdict> {
  if (token === null || token === '') return refuse('missing');
  if (token.length > ACCESS_MAX_LENGTH) return refuse('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) return refuse('malformed');
  const [head, body, signature] = parts as [string, string, string];
  if (!PART.test(head) || !PART.test(body) || !PART.test(signature)) return refuse('malformed');
  const header = jsonPart(head);
  const claims = jsonPart(body);
  if (header === null || claims === null) return refuse('malformed');
  // Only RS256: never `none`, never an HMAC that a public key could be fed to as a secret.
  if (header.alg !== 'RS256') return refuse('alg');
  if (typeof header.kid !== 'string' || header.kid === '') return refuse('kid');
  const key = await keyFor(header.kid);
  if (key === null) return refuse('kid');
  const signed = new TextEncoder().encode(`${head}.${body}`);
  const valid = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, Buffer.from(signature, 'base64url'), signed);
  if (!valid) return refuse('signature');
  if (claims.iss !== expect.issuer) return refuse('iss');
  const aud = claims.aud;
  const audiences = typeof aud === 'string' ? [aud] : Array.isArray(aud) ? aud : [];
  if (!audiences.includes(expect.aud)) return refuse('aud');
  const now = nowMs / 1000;
  if (!isTime(claims.exp) || now >= claims.exp + ACCESS_SKEW_S) return refuse('expired');
  if (claims.nbf !== undefined && (!isTime(claims.nbf) || now < claims.nbf - ACCESS_SKEW_S)) return refuse('early');
  if (typeof claims.email !== 'string' || claims.email.trim().toLowerCase() !== expect.email.trim().toLowerCase()) return refuse('email');
  return { ok: true, email: claims.email };
}
