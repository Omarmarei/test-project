/**
 * The panel's one-time secrets (RELAY step 94a3): the setup token, the session cookie and the
 * recovery codes. Only their SHA-256 is ever stored. Each holds at least 80 random bits, so a fast
 * hash is enough: there is nothing to guess from it.
 */
import { createHash, randomBytes } from 'node:crypto';

/** A token: 32 random bytes, base64url (the setup token, the session cookie). */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What is stored for a token or a recovery code: its SHA-256, hex. */
export function secretHash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export const RECOVERY_CODES = 10;
/** Crockford's base32 alphabet: no I, L, O or U, so a printed code reads back without doubt. */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 16 characters of 5 bits each: 80 bits per code. */
const RECOVERY_CHARS = 16;

/** One recovery code, printed as four groups of four: `7K2M-9QXA-…`. */
function recoveryCode(): string {
  const bytes = randomBytes(10);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g)?.join('-') ?? out;
}

/** A new set of recovery codes, all different. */
export function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODES) codes.add(recoveryCode());
  return [...codes];
}

/**
 * A typed recovery code as it is hashed, or null when it can't be one: upper case, without
 * spaces or dashes, with Crockford's look-alikes read as the digits they stand for.
 */
export function normalizeRecoveryCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== RECOVERY_CHARS) return null;
  for (const char of code) if (!CROCKFORD.includes(char)) return null;
  return code;
}

/** What is stored for a recovery code (`AdminRecovery.codeHash`), or null when it can't be one. */
export function recoveryHash(typed: string): string | null {
  const code = normalizeRecoveryCode(typed);
  return code === null ? null : secretHash(`recovery:${code}`);
}
