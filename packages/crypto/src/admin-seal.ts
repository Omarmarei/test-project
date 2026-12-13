/**
 * The admin seal (RELAY step 94d1, docs/design/admin-panel.md "### 4. Activation codes"): a code
 * kept so that only the admin panel can show it again.
 *
 * - The public site holds only public keys (`config/admin-seal.json`) and seals each code it makes
 *   with the current one: an ephemeral-sender `nacl.box`, as `sealPairPayload`.
 * - Only the panel holds the secret keys (`ADMIN_SEAL_KEYS`), so the site can seal but never open.
 * - The sealed form is one self-describing string, `s1.<keyId>.<ephemeral public key>.<nonce>.<box>`
 *   (each part base64url), so a reveal knows its key without a join. A key's id is the first
 *   8 bytes of SHA-256 over its public key, base64url (11 characters).
 *
 * Golden vectors (`admin-seal.test.ts`) pin the format: rows keep it, so it never changes.
 */
import nacl from 'tweetnacl';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { sha256 } from './hash';
import type { BoxKeyPair } from './pairing';
import { newBoxKeyPair } from './pairing';
import { randomBytes } from './random';

const KEY_BYTES = 32;
const NONCE_BYTES = 24;
const TAG_BYTES = 16;
const KEY_ID_BYTES = 8;

/** The sealed form's first part: its version. */
export const ADMIN_SEAL_VERSION = 's1';

/** A key's id: the first 8 bytes of SHA-256 over its public key, base64url. */
export function adminSealKeyId(publicKey: Uint8Array): string {
  if (publicKey.length !== KEY_BYTES) throw new RangeError('an admin seal public key is 32 bytes');
  return toBase64Url(sha256(publicKey).subarray(0, KEY_ID_BYTES));
}

/**
 * `code` sealed to `publicKey`. `sender` and `nonce` are for test vectors only: by default each
 * seal gets a fresh key pair and nonce.
 */
export function sealForAdmin(code: string, publicKey: Uint8Array, sender: BoxKeyPair = newBoxKeyPair(), nonce: Uint8Array = randomBytes(NONCE_BYTES)): string {
  if (nonce.length !== NONCE_BYTES) throw new RangeError('a box nonce is 24 bytes');
  const box = nacl.box(utf8(code), nonce, publicKey, sender.secretKey);
  return [ADMIN_SEAL_VERSION, adminSealKeyId(publicKey), toBase64Url(sender.publicKey), toBase64Url(nonce), toBase64Url(box)].join('.');
}

/** A secret key the panel holds, by its id. */
export interface AdminSealSecret {
  readonly id: string;
  readonly secretKey: Uint8Array;
}

/**
 * What opening gave: the code, or why not: `malformed` (not a sealed string), `no-key` (its key
 * isn't among those given: a rotated-out or unset key), `corrupt` (it doesn't open with its key).
 */
export type AdminSealOpened = { readonly code: string } | { readonly refused: 'malformed' | 'no-key' | 'corrupt' };

interface SealParts {
  readonly keyId: string;
  readonly senderPk: Uint8Array;
  readonly nonce: Uint8Array;
  readonly box: Uint8Array;
}

function partsOf(sealed: string): SealParts | null {
  const parts = sealed.split('.');
  if (parts.length !== 5 || parts[0] !== ADMIN_SEAL_VERSION) return null;
  const keyId = parts[1]!;
  const id = fromBase64Url(keyId);
  const senderPk = fromBase64Url(parts[2]!);
  const nonce = fromBase64Url(parts[3]!);
  const box = fromBase64Url(parts[4]!);
  if (id === null || id.length !== KEY_ID_BYTES || senderPk === null || senderPk.length !== KEY_BYTES) return null;
  if (nonce === null || nonce.length !== NONCE_BYTES || box === null || box.length < TAG_BYTES) return null;
  return { keyId, senderPk, nonce, box };
}

/** The id of the key a sealed string names, or null when it isn't one. */
export function adminSealKeyIdOf(sealed: string): string | null {
  return partsOf(sealed)?.keyId ?? null;
}

/** Bytes as ASCII text, or null when one isn't printable ASCII (a code never is). */
function asciiOf(bytes: Uint8Array): string | null {
  let text = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]!;
    if (byte < 0x21 || byte > 0x7e) return null;
    text += String.fromCharCode(byte);
  }
  return text;
}

/** Opens a sealed code with the key it names, if `keys` holds it. */
export function openAdminSeal(sealed: string, keys: readonly AdminSealSecret[]): AdminSealOpened {
  const parts = partsOf(sealed);
  if (parts === null) return { refused: 'malformed' };
  const key = keys.find((one) => one.id === parts.keyId);
  if (key === undefined) return { refused: 'no-key' };
  if (key.secretKey.length !== KEY_BYTES) throw new RangeError('an admin seal secret key is 32 bytes');
  const plain = nacl.box.open(parts.box, parts.nonce, parts.senderPk, key.secretKey);
  const code = plain === null ? null : asciiOf(plain);
  return code === null ? { refused: 'corrupt' } : { code };
}
