/**
 * The TV's licence keys and the licence token's signature (ADR-016 §A and §D, RELAY step 70b):
 *
 *   licenceKey = HMAC-SHA256(master, "licence")        master: the backup's (ADR-006)
 *   tvId       = b64url(HMAC-SHA256(licenceKey, "id"))
 *   secret     = b64url(HMAC-SHA256(licenceKey, "secret"))
 *   tvIdHash   = b64url(SHA-256(tvId's 32 bytes))       = tokenHash(tvId)
 *
 * Every licence request carries `tvId` and `secret`; the server keeps only `tokenHash` of each,
 * and the first TV to send a `tvId` claims it. `licence` is a label of its own beside the
 * backup's (`lookup`, `write`, `enc`, `local`), so the server can't link a licence to a backup.
 *
 * The token is `{doc, sig}`: the doc's exact text and its Ed25519 signature by the server's
 * online key, which the config's `licence.tokenKeys` lists (base64url, as on the wire). The TV
 * checks the signature before it parses the text (`licenceTokenDocSchema`, in the worker: this
 * package imports no schema). Plain loops: it runs on Chromium 68 and in a worker.
 */
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { hmacSha256, sha256 } from './hash';
import { signDetached, verifySignature } from './sign';

const KEY_BYTES = 32;

export interface LicenceKeys {
  /** Who the TV is, to the licence server: 32 bytes, base64url. */
  readonly tvId: string;
  /** What proves the TV owns `tvId`: 32 bytes, base64url. Never logged or sent anywhere else. */
  readonly secret: string;
  /** What the server keeps of `tvId`, and the token's `tvIdHash`: the TV checks a token is its own. */
  readonly tvIdHash: string;
}

/** The TV's licence values from the backup's 32-byte master. */
export function licenceKeys(master: Uint8Array): LicenceKeys {
  if (master.length !== KEY_BYTES) throw new RangeError('the licence master is 32 bytes');
  const licenceKey = hmacSha256(master, utf8('licence'));
  const tvId = hmacSha256(licenceKey, utf8('id'));
  return {
    tvId: toBase64Url(tvId),
    secret: toBase64Url(hmacSha256(licenceKey, utf8('secret'))),
    tvIdHash: toBase64Url(sha256(tvId)),
  };
}

/** A signed text as it crosses the wire: the exact text and its signature, base64url. */
export interface SignedToken {
  readonly doc: string;
  readonly sig: string;
}

/**
 * Signs a token's text (the server, step 71b, and the tests). `secretKey` is tweetnacl's 64-byte
 * form (`signKeyPairFromSeed(seed).secretKey`), so a server derives its key pair once.
 */
export function signLicenceToken(doc: string, secretKey: Uint8Array): SignedToken {
  return { doc, sig: toBase64Url(signDetached(utf8(doc), secretKey)) };
}

/**
 * True when `token.sig` is a good signature of `token.doc`'s UTF-8 bytes by one of `tokenKeys`
 * (base64url public keys). A key that isn't 32 bytes of base64url is skipped; a signature that
 * isn't 64 bytes of base64url, or a doc that isn't text, answers false. Never throws.
 */
export function verifyLicenceToken(token: SignedToken, tokenKeys: readonly string[]): boolean {
  if (typeof token.doc !== 'string') return false;
  // fromBase64Url answers null for anything that isn't a string; verifySignature skips a key that isn't 32 bytes.
  const signature = fromBase64Url(token.sig);
  if (signature === null) return false;
  const keys: Uint8Array[] = [];
  for (let i = 0; i < tokenKeys.length; i++) {
    const key = fromBase64Url(tokenKeys[i]!);
    if (key !== null) keys.push(key);
  }
  return verifySignature(utf8(token.doc), signature, keys);
}
