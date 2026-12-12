/**
 * The TV ID (admin-panel spec §3, RELAY step 94b1): the short name of a TV that support, the
 * admin panel and (from step 94c) the TV's own licence and About screens all show. It is the
 * first 45 bits of the TV's `tvIdHash` (b64url(SHA-256(tvId)), the licence token's), in Crockford
 * base32, as three dashed groups of three: `7KQ-4M2-X9P`.
 *
 * **Frozen:** once a TV build shows it, people read it out to support, so `tvIdLabel`'s output
 * for a given hash never changes. `tv-id.test.ts` pins goldens.
 *
 * 45 bits can collide between TVs (about 1 in 70 at a million TVs), so a search by TV ID lists
 * every match; the full `tvIdHash` stays the key.
 */

/** Crockford's base32 alphabet: no I, L, O or U. */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A `tvIdHash`: SHA-256 in unpadded base64url, 43 characters. */
const TV_ID_HASH = /^[A-Za-z0-9_-]{43}$/;

/** The TV ID's characters, without its dashes. */
export const TV_ID_CHARS = 9;

/** The value of one base64url character, or -1. */
function b64Value(char: string): number {
  return B64URL.indexOf(char);
}

/** The TV ID of a `tvIdHash`, or null when the text isn't one. */
export function tvIdLabel(tvIdHash: string): string | null {
  if (!TV_ID_HASH.test(tvIdHash)) return null;
  // The first 8 characters hold 48 bits: exact in a double, which bitwise operators (32 bits) are not.
  let bits = 0;
  for (let i = 0; i < 8; i += 1) bits = bits * 64 + b64Value(tvIdHash.charAt(i));
  let value = Math.floor(bits / 8);
  let out = '';
  for (let i = 0; i < TV_ID_CHARS; i += 1) {
    out = CROCKFORD.charAt(value % 32) + out;
    value = Math.floor(value / 32);
  }
  return `${out.slice(0, 3)}-${out.slice(3, 6)}-${out.slice(6)}`;
}

/**
 * A TV ID as someone typed or read it out, in its canonical form (`tvIdLabel`'s), or null. Any
 * case; dashes and spaces are ignored; I and L read as 1, O as 0 (Crockford's rule).
 */
export function parseTvId(text: string): string | null {
  const plain = text.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (plain.length !== TV_ID_CHARS) return null;
  for (let i = 0; i < plain.length; i += 1) if (CROCKFORD.indexOf(plain.charAt(i)) < 0) return null;
  return `${plain.slice(0, 3)}-${plain.slice(3, 6)}-${plain.slice(6)}`;
}

/**
 * The 8-character starts a `tvIdHash` with this TV ID can have (the TV ID's 45 bits are its first 7
 * characters and the top 3 bits of the 8th, so 8 starts): a search matches `left(tvIdHash, 8)`
 * against them. Empty when `tvId` isn't a TV ID.
 */
export function tvIdHashStarts(tvId: string): string[] {
  const canonical = parseTvId(tvId);
  if (canonical === null) return [];
  let value = 0;
  for (const char of canonical.replace(/-/g, '')) value = value * 32 + CROCKFORD.indexOf(char);
  let first7 = '';
  let rest = Math.floor(value / 8);
  for (let i = 0; i < 7; i += 1) {
    first7 = B64URL.charAt(rest % 64) + first7;
    rest = Math.floor(rest / 64);
  }
  const top3 = value % 8;
  const starts: string[] = [];
  for (let low = 0; low < 8; low += 1) starts.push(first7 + B64URL.charAt(top3 * 8 + low));
  return starts;
}
