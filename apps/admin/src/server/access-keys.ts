/**
 * The Access team's public keys (RELAY step 94a1): the panel's one outbound request, allowed by
 * the admin block of eslint.config.js for this file alone and proven by
 * test/lint-admin-outbound.test.ts.
 *
 * Cloudflare's docs (read 2026-12-11): the keys are at `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`,
 * as JWKs (`kty` RSA, `alg` RS256) in `keys`; Access rotates them every 6 weeks and the previous
 * key stays valid for 7 days. Validate against that endpoint, not a key pinned in config. So the
 * keys are cached for `KEYS_FRESH_MS`, fetched again once for a `kid` the cache doesn't hold (at
 * most every `REFETCH_GAP_MS`, so forged ids can't make the panel hammer Cloudflare), and a set
 * that can't be refreshed is used for at most `KEYS_STALE_MS` after it was fetched.
 */

export const ACCESS_CERTS_PATH = '/cdn-cgi/access/certs';
export const KEYS_FRESH_MS = 10 * 60_000;
export const KEYS_STALE_MS = 60 * 60_000;
export const REFETCH_GAP_MS = 30_000;
export const KEYS_TIMEOUT_MS = 5_000;

/** A Cloudflare team's own origin. Tests and the e2e stand-in may use a loopback http origin, never on Vercel. */
const TEAM = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;
const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/;

/**
 * The team's origin from `LABLO_ACCESS_TEAM`, or null when it isn't one. Only an exact
 * `https://<team>.cloudflareaccess.com` passes on Vercel; off Vercel a loopback `http://` origin
 * passes too, for the e2e stand-in issuer. No path, no trailing slash: it is also the token's `iss`.
 */
export function accessIssuer(value: string | undefined, onVercel: boolean): string | null {
  if (value === undefined) return null;
  if (TEAM.test(value)) return value;
  return !onVercel && LOOPBACK.test(value) ? value : null;
}

type Fetch = (url: string, init: { signal: AbortSignal; redirect: 'error'; headers: Record<string, string> }) => Promise<Response>;

interface KeySet {
  readonly keys: ReadonlyMap<string, CryptoKey>;
  readonly at: number;
}

const B64URL = /^[A-Za-z0-9_-]+$/;
/** RSA moduli shorter than 2048 bits are refused (Node's importKey takes even an empty one). */
const MIN_MODULUS_BYTES = 256;

async function importKey(jwk: Record<string, unknown>): Promise<CryptoKey | null> {
  if (jwk.kty !== 'RSA' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') return null;
  if (!B64URL.test(jwk.n) || !B64URL.test(jwk.e) || Buffer.from(jwk.n, 'base64url').length < MIN_MODULUS_BYTES) return null;
  if (jwk.alg !== undefined && jwk.alg !== 'RS256') return null;
  if (jwk.use !== undefined && jwk.use !== 'sig') return null;
  try {
    return await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  } catch {
    return null;
  }
}

/** The team's keys by `kid`, cached as the header says. One instance per process. */
export class AccessKeys {
  private set: KeySet | null = null;
  private lastFetch = Number.NEGATIVE_INFINITY;
  private pending: Promise<void> | null = null;

  constructor(
    private readonly issuer: string,
    private readonly fetchFn: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** The key for `kid`, or null when the team has none by that id or its keys can't be had. */
  readonly keyFor = async (kid: string): Promise<CryptoKey | null> => {
    const fresh = this.set !== null && this.now() - this.set.at < KEYS_FRESH_MS;
    if (!fresh || !this.set?.keys.has(kid)) await this.refresh();
    const set = this.set;
    if (set === null || this.now() - set.at >= KEYS_STALE_MS) return null;
    return set.keys.get(kid) ?? null;
  };

  private refresh(): Promise<void> {
    if (this.pending !== null) return this.pending;
    if (this.now() - this.lastFetch < REFETCH_GAP_MS) return Promise.resolve();
    this.lastFetch = this.now();
    this.pending = this.load().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async load(): Promise<void> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), KEYS_TIMEOUT_MS);
    try {
      const response = await this.fetchFn(`${this.issuer}${ACCESS_CERTS_PATH}`, { signal: abort.signal, redirect: 'error', headers: { accept: 'application/json' } });
      if (!response.ok) return;
      const body: unknown = await response.json();
      const list = typeof body === 'object' && body !== null && Array.isArray((body as { keys?: unknown }).keys) ? ((body as { keys: unknown[] }).keys) : [];
      const keys = new Map<string, CryptoKey>();
      for (const jwk of list.slice(0, 16)) {
        if (typeof jwk !== 'object' || jwk === null) continue;
        const kid = (jwk as { kid?: unknown }).kid;
        if (typeof kid !== 'string' || kid === '') continue;
        const key = await importKey(jwk as Record<string, unknown>);
        if (key !== null) keys.set(kid, key);
      }
      if (keys.size > 0) this.set = { keys, at: this.now() };
    } catch {
      // A failed fetch keeps the set it has (until KEYS_STALE_MS).
    } finally {
      clearTimeout(timer);
    }
  }
}
