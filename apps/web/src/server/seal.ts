/**
 * A buyer's code, kept until its mail goes (decision 16, RELAY step 87a1): `BuyerMail.sealedCode`.
 *
 * AES-256-GCM under a key drawn from the mail secret by HKDF-SHA256 with a label of its own, so
 * the key opens nothing else and the secret signs nothing this key could be mistaken for. The
 * row's id is the additional data: a sealed code copied onto another row doesn't open there. A
 * sealed code is base64url of the 12-byte nonce, the ciphertext and the 16-byte tag.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** HKDF's `info`: names what the key is for. Changing it makes every sealed code unreadable. */
export const SEAL_LABEL = 'lablo buyer code seal v1';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** The 32-byte AES key for `secret`. */
export function sealKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), Buffer.from(SEAL_LABEL, 'utf8'), 32));
}

/** `code` sealed for the row `rowId`. A fresh random nonce each time, unless a test passes one. */
export function sealCode(code: string, rowId: string, secret: string, nonce: Uint8Array = randomBytes(NONCE_BYTES)): string {
  if (nonce.length !== NONCE_BYTES) throw new RangeError('a seal takes a 12-byte nonce');
  const cipher = createCipheriv('aes-256-gcm', sealKey(secret), nonce);
  cipher.setAAD(Buffer.from(rowId, 'utf8'));
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url');
}

/** The code a seal holds, or null when it isn't one for this row and secret (changed, moved, cut short). */
export function openCode(sealed: string, rowId: string, secret: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(sealed)) return null;
  const bytes = Buffer.from(sealed, 'base64url');
  if (bytes.length <= NONCE_BYTES + TAG_BYTES) return null;
  const decipher = createDecipheriv('aes-256-gcm', sealKey(secret), bytes.subarray(0, NONCE_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(rowId, 'utf8'));
  decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(bytes.subarray(NONCE_BYTES, bytes.length - TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
