/**
 * The authenticator app (RELAY step 94a3; docs/design/admin-panel.md "Login layers"): our own
 * RFC 6238 TOTP, the backup to the passkeys. HMAC-SHA-1, 6 digits, 30-second steps, and one step
 * either side for a clock that drifts. The last step accepted is kept (`AdminTotp.lastStep`), so a
 * code works once.
 *
 * The secret is stored sealed with AES-256-GCM under `LABLO_ADMIN_TOTP_KEY`, bound to its row's id,
 * so a copied database alone can't make codes and a sealed secret can't be moved to another row.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const TOTP_DIGITS = 6;
export const TOTP_STEP_SECONDS = 30;
/** Steps accepted either side of now. */
export const TOTP_WINDOW = 1;
/** RFC 4226 asks for at least 128 bits; 160 is the HMAC-SHA-1 key size authenticator apps expect. */
export const TOTP_SECRET_BYTES = 20;

/** RFC 4226's HOTP: the counter's HMAC-SHA-1, dynamically truncated to `digits` digits. */
export function hotp(secret: Uint8Array, counter: number, digits: number = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(message).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** The 30-second step a moment falls in (RFC 6238's T, with T0 = 0). */
export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

const CODE = /^[0-9]{6}$/;

/**
 * The step `code` belongs to, within one step of now and after `lastStep`, or null. Spaces are
 * ignored (apps show `123 456`). A code of a step at or before `lastStep` is refused: it was used,
 * or a later one was.
 */
export function matchTotp(secret: Uint8Array, code: string, nowMs: number, lastStep: number | null): number | null {
  const typed = code.replace(/\s+/g, '');
  if (!CODE.test(typed)) return null;
  const now = totpStep(nowMs);
  let found: number | null = null;
  for (let step = now - TOTP_WINDOW; step <= now + TOTP_WINDOW; step += 1) {
    if (lastStep !== null && step <= lastStep) continue;
    // Every candidate is compared, so the time taken doesn't say which step matched.
    if (timingSafeEqual(Buffer.from(hotp(secret, step)), Buffer.from(typed)) && found === null) found = step;
  }
  return found;
}

/** A new secret for an authenticator app. */
export function newTotpSecret(): Uint8Array {
  return Uint8Array.from(randomBytes(TOTP_SECRET_BYTES));
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 without padding: how authenticator apps take a secret. */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** The `otpauth://` link an authenticator app reads (Key Uri Format), for the setup page. */
export function otpauthUri(secret: Uint8Array, account: string): string {
  const issuer = 'Lablo admin';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({ secret: base32(secret), issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/** The sealed form's first byte, so a later format can be told apart. */
const SEAL_VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** What a sealed secret is bound to: its row (`AdminTotp.id`) or the setup challenge holding it. */
const sealContext = (boundTo: string): Buffer => Buffer.from(`lablo-admin-totp:${boundTo}`, 'utf8');

/** Seals `secret` under the 32-byte `key`: version, nonce, ciphertext, tag. */
export function sealSecret(key: Uint8Array, secret: Uint8Array, boundTo: string): Uint8Array {
  if (key.length !== 32) throw new RangeError('the TOTP key must be 32 bytes');
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(sealContext(boundTo));
  const body = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Uint8Array.from(Buffer.concat([Buffer.from([SEAL_VERSION]), nonce, body, cipher.getAuthTag()]));
}

/** The secret `sealed` holds, or null when it was sealed under another key, for another row, or changed. */
export function openSecret(key: Uint8Array, sealed: Uint8Array, boundTo: string): Uint8Array | null {
  if (key.length !== 32 || sealed.length < 1 + NONCE_BYTES + TAG_BYTES + 1 || sealed[0] !== SEAL_VERSION) return null;
  const bytes = Buffer.from(sealed);
  const nonce = bytes.subarray(1, 1 + NONCE_BYTES);
  const tag = bytes.subarray(bytes.length - TAG_BYTES);
  const body = bytes.subarray(1 + NONCE_BYTES, bytes.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(sealContext(boundTo));
    decipher.setAuthTag(tag);
    return Uint8Array.from(Buffer.concat([decipher.update(body), decipher.final()]));
  } catch {
    return null;
  }
}
