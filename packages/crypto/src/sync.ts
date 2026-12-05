/**
 * Sync across TVs: the keys, the household ids and the envelope (ADR-018 §B, RELAY step 80b1).
 *
 *   hk          the household key (ADR-016 §B; `kv` keeps it, sync never derives it)
 *   slot(s)     = b64url(HMAC-SHA256(hk, "sync.slot." + s))        where section s lives on the server
 *   key(s)      = HKDF-SHA256(hk, info "sync." + s)                seals section s
 *   idKey       = HKDF-SHA256(hk, info "sync.id")
 *   sid(source) = b64url(HMAC-SHA256(idKey, "source\n" + identity)) cut to 22 characters
 *   sid(guide)  = b64url(HMAC-SHA256(idKey, "guide\n" + link)) cut to 22 characters
 *   lid(list)   = 16 random bytes, base64url (22 characters)
 *   envelope    = {v: 1, nonce, ct: secretbox(plain, nonce, key(s))}
 *
 * A key per section, so a section's ciphertext put in another section's slot doesn't open; the
 * slots are opaque, so the server can't tell which section is which. The section names are the
 * caller's (`@lablo/protocol/sync-limits`' `SYNC_SECTIONS`): this package imports nothing internal.
 *
 * **A source's identity** (the caller builds it, step 80d): an Xtream source's server (its `base`,
 * scheme and host lower-cased, port and path as given), a newline and its user name; an M3U
 * link's whole link; a file sent from the phone, `file`, a newline and its name. Two TVs that add
 * the same account or link get the same `sid`, and 22 characters are a valid source id
 * (`x:<sid>:live:1` still parses).
 *
 * The plaintext is the gzipped document; the gzip is the caller's, as the backup's.
 */
import nacl from 'tweetnacl';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { hkdfSha256, hmacSha256 } from './hash';
import { randomBytes } from './random';

const KEY_BYTES = 32;
const NONCE_BYTES = 24;
const TAG_BYTES = 16;

/** The characters of a household id: a source's or a guide's `sid`, a list's `lid`. */
export const SYNC_ID_CHARS = 22;
/** A list's `lid`: 16 random bytes, 22 characters. */
export const SYNC_LIST_ID_BYTES = 16;

/**
 * A section's name: a lower-case letter, then up to 15 lower-case letters or digits. Never `id`,
 * whose key would be `idKey`.
 */
const SECTION = /^[a-z][a-z0-9]{0,15}$/;

function checkSection(section: string): void {
  if (typeof section !== 'string' || !SECTION.test(section) || section === 'id') throw new RangeError(`not a sync section name: ${section}`);
}

function checkKey(key: Uint8Array, what: string): void {
  if (key.length !== KEY_BYTES) throw new RangeError(`${what} is 32 bytes`);
}

export interface SyncKeys {
  /** Each section's slot on the server (32 bytes, base64url), by section name. */
  readonly slots: Readonly<Record<string, string>>;
  /** Each section's secretbox key, by section name. Never leaves the TV. */
  readonly keys: Readonly<Record<string, Uint8Array>>;
  /** Makes the household ids of sources and guides. Never leaves the TV. */
  readonly idKey: Uint8Array;
}

/** The slots and keys of `sections` under the household key `hk`. */
export function syncKeys(hk: Uint8Array, sections: readonly string[]): SyncKeys {
  checkKey(hk, 'the household key');
  const slots: Record<string, string> = {};
  const keys: Record<string, Uint8Array> = {};
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i]!;
    checkSection(section);
    slots[section] = toBase64Url(hmacSha256(hk, utf8('sync.slot.' + section)));
    keys[section] = hkdfSha256(hk, utf8('sync.' + section));
  }
  return { slots, keys, idKey: hkdfSha256(hk, utf8('sync.id')) };
}

function householdId(idKey: Uint8Array, kind: string, value: string): string {
  checkKey(idKey, 'the id key');
  if (typeof value !== 'string' || value === '') throw new RangeError(`a ${kind}'s identity is never empty`);
  return toBase64Url(hmacSha256(idKey, utf8(kind + '\n' + value))).slice(0, SYNC_ID_CHARS);
}

/** A source's household id from its identity (see the header for the identity's text). */
export function sourceSid(idKey: Uint8Array, identity: string): string {
  return householdId(idKey, 'source', identity);
}

/** A guide's household id from its link. */
export function guideSid(idKey: Uint8Array, link: string): string {
  return householdId(idKey, 'guide', link);
}

/** A new list's household id: 16 random bytes. */
export function newListId(): string {
  return toBase64Url(randomBytes(SYNC_LIST_ID_BYTES));
}

/** A section as the server keeps it: the envelope's format, a 24-byte nonce and the secretbox, base64url. */
export interface SyncEnvelope {
  readonly v: 1;
  readonly nonce: string;
  readonly ct: string;
}

/** Seals `plain` under a section's key with a fresh random nonce. `nonce` is for test vectors only: never reuse one. */
export function sealSection(plain: Uint8Array, key: Uint8Array, nonce: Uint8Array = randomBytes(NONCE_BYTES)): SyncEnvelope {
  checkKey(key, 'a section key');
  if (nonce.length !== NONCE_BYTES) throw new RangeError('a secretbox nonce is 24 bytes');
  return { v: 1, nonce: toBase64Url(nonce), ct: toBase64Url(nacl.secretbox(plain, nonce, key)) };
}

/** The plaintext, or null when the envelope isn't one of ours or doesn't open with this section's key. */
export function openSection(envelope: SyncEnvelope, key: Uint8Array): Uint8Array | null {
  checkKey(key, 'a section key');
  if (envelope.v !== 1) return null;
  const nonce = fromBase64Url(envelope.nonce);
  const ct = fromBase64Url(envelope.ct);
  if (nonce === null || nonce.length !== NONCE_BYTES || ct === null || ct.length < TAG_BYTES) return null;
  return nacl.secretbox.open(ct, nonce, key);
}
