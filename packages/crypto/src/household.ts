/**
 * The Lablo code's keys (ADR-016 §B, RELAY step 70c): "these TVs are mine", with no email.
 *
 *   code         26 Crockford characters, 128 random bits (the backup code's format)
 *   key          = scrypt(code, "lablo.household.v1", N=2^15, r=8, p=1, 32)
 *   householdId  = b64url(HMAC-SHA256(key, "household"))
 *   auth         = b64url(HMAC-SHA256(key, "auth")); the server keeps tokenHash(auth)
 *   labelKey     = HKDF-SHA256(key, info "label"): a seat's label is secretbox(label, nonce, labelKey)
 *
 * One salt for every platform and app id: a household spans a Samsung and an LG. The server
 * sees `householdId`, `auth` and sealed labels, never the code or the key.
 *
 * **Joining by a TV already in** (pairing purpose `link`, step 73b): the TV that holds the code
 * boxes the code's text to the new TV's pairing key, as a pairing payload. The code, not the key,
 * so the new TV can show it in Settings like the first one.
 */
import nacl from 'tweetnacl';
import { backupCodeText, BACKUP_CODE_BYTES, readBackupCode } from './backup-code';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import type { ScryptParams } from './hash';
import { hkdfSha256, hmacSha256, scrypt } from './hash';
import type { BoxKeyPair, SealedPayload } from './pairing';
import { newBoxKeyPair, openPairPayload, sealPairPayload } from './pairing';
import { randomBytes } from './random';

export const HOUSEHOLD_SALT = 'lablo.household.v1';
export const HOUSEHOLD_SCRYPT: ScryptParams = { N: 32768, r: 8, p: 1, dkLen: 32 };

const KEY_BYTES = 32;
const NONCE_BYTES = 24;
const TAG_BYTES = 16;

/** True when `code` is a Lablo code exactly as a TV makes it (upper case, no separators). */
function isCode(code: string): boolean {
  return typeof code === 'string' && readBackupCode(code) === code;
}

function checkCode(code: string): void {
  if (!isCode(code)) throw new RangeError('not a Lablo code (readBackupCode reads a typed one)');
}

/** A new Lablo code: 16 random bytes in the backup code's text. */
export function newHouseholdCode(): string {
  return backupCodeText(randomBytes(BACKUP_CODE_BYTES));
}

/** The household key of a code (seconds on a TV: in a worker, with progress). */
export function deriveHouseholdKey(code: string, onProgress?: (fraction: number) => void): Promise<Uint8Array> {
  try {
    checkCode(code);
  } catch (error) {
    return Promise.reject(error);
  }
  return scrypt(utf8(code), utf8(HOUSEHOLD_SALT), HOUSEHOLD_SCRYPT, onProgress);
}

export interface HouseholdKeys {
  /** Which household, to the server: 32 bytes, base64url. */
  readonly householdId: string;
  /** What proves the caller holds the key: 32 bytes, base64url. The server keeps its tokenHash. */
  readonly auth: string;
  /** Seals each seat's label. Never leaves the TV. */
  readonly labelKey: Uint8Array;
}

export function householdKeys(key: Uint8Array): HouseholdKeys {
  if (key.length !== KEY_BYTES) throw new RangeError('the household key is 32 bytes');
  return {
    householdId: toBase64Url(hmacSha256(key, utf8('household'))),
    auth: toBase64Url(hmacSha256(key, utf8('auth'))),
    labelKey: hkdfSha256(key, utf8('label')),
  };
}

/** A seat's label as the server keeps it: a 24-byte nonce and the secretbox, base64url. */
export interface SealedSeatLabel {
  readonly nonce: string;
  readonly ct: string;
}

function checkLabelKey(labelKey: Uint8Array): void {
  if (labelKey.length !== KEY_BYTES) throw new RangeError('a label key is 32 bytes');
}

/** Seals a label with a fresh random nonce. `nonce` is for test vectors only: never reuse one. */
export function sealSeatLabel(label: string, labelKey: Uint8Array, nonce: Uint8Array = randomBytes(NONCE_BYTES)): SealedSeatLabel {
  checkLabelKey(labelKey);
  if (nonce.length !== NONCE_BYTES) throw new RangeError('a secretbox nonce is 24 bytes');
  return { nonce: toBase64Url(nonce), ct: toBase64Url(nacl.secretbox(utf8(label), nonce, labelKey)) };
}

/** UTF-8 text, or null when the bytes aren't UTF-8. */
function textOf(bytes: Uint8Array): string | null {
  try {
    // `ignoreBOM: false` is the default; the relay's Workers types (step 77a) require it named.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/** The label, or null when it doesn't open with `labelKey` or isn't UTF-8 text. */
export function openSeatLabel(sealed: SealedSeatLabel, labelKey: Uint8Array): string | null {
  checkLabelKey(labelKey);
  const nonce = fromBase64Url(sealed.nonce);
  const ct = fromBase64Url(sealed.ct);
  if (nonce === null || nonce.length !== NONCE_BYTES || ct === null || ct.length < TAG_BYTES) return null;
  const plain = nacl.secretbox.open(ct, nonce, labelKey);
  return plain === null ? null : textOf(plain);
}

/**
 * The code boxed to the new TV's pairing key (its `tvPk`). `sender` and `nonce` are for test
 * vectors only: by default each link gets a fresh key pair and nonce.
 */
export function sealHouseholdLink(code: string, tvPk: Uint8Array, sender: BoxKeyPair = newBoxKeyPair(), nonce: Uint8Array = randomBytes(NONCE_BYTES)): SealedPayload {
  checkCode(code);
  return sealPairPayload(utf8(code), tvPk, sender, nonce);
}

/** The code, or null when the payload doesn't open with the TV's pairing key or isn't a code. */
export function openHouseholdLink(sealed: SealedPayload, tvSecretKey: Uint8Array): string | null {
  const plain = openPairPayload(sealed, tvSecretKey);
  if (plain === null) return null;
  const code = textOf(plain);
  return code !== null && isCode(code) ? code : null;
}
