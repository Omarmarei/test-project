/**
 * The backup's plaintext (architecture.md §3.3 B, RELAY step 32c1): the stored profile document's
 * JSON as UTF-8, gzipped (fflate, pure JS; `mtime` 0, so one document gives one byte string). The
 * whole document goes: the sources with their logins, the guides, the favourites, the places and
 * the settings (without the logins and links when the profile says so: logins.ts, step 32d4a). Everything else on the TV is derived from the providers and read again. A
 * phone-sent file source goes as its record is: by name, with no bytes.
 *
 * Sealing it is `@lablo/crypto`'s `sealBackup`; the backup worker (backup-service.ts) checks the
 * size before it seals.
 */
import { sha256, toBase64Url, utf8 } from '@lablo/crypto';
import { gzipSync } from 'fflate';
import { gunzipText } from './gunzip-sync';
import type { AnyProfile } from './profile';
import { emptyProfile } from './profile';

/** The most a restored plaintext may inflate to (a profile is tens of KB; the gzip's trailer is read first). */
export const BACKUP_PLAIN_MAX_BYTES = 8 * 1024 * 1024;

/** The plaintext of a profile document's JSON text. */
export function backupPlain(json: string): Uint8Array {
  return gzipSync(utf8(json), { mtime: 0 });
}

/**
 * What tells one sent document from another (`kv` `backup.sent`): b64url(SHA-256(UTF-8 of its
 * JSON)). The same document, stored and read back, gives the same text and so the same hash.
 */
export function profileHash(json: string): string {
  return toBase64Url(sha256(utf8(json)));
}

/**
 * The document in an opened plaintext, or `null` when it isn't gzip, inflates past
 * `BACKUP_PLAIN_MAX_BYTES` (its trailer says how far, read before inflating), isn't UTF-8 or
 * JSON, or isn't an object with a whole version of 1 or more.
 */
export function readBackupPlain(bytes: Uint8Array): AnyProfile | null {
  const text = gunzipText(bytes, BACKUP_PLAIN_MAX_BYTES);
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  // (A number, a string or an array has no `v` of its own.)
  const v = parsed === null ? undefined : (parsed as { v?: unknown }).v;
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 ? (parsed as AnyProfile) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether `value` has an id to be listed and removed by: text that isn't empty. */
function hasId(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && typeof value['id'] === 'string' && value['id'] !== '';
}

/** Whether a link reads: text, or left out (`null`) with the origin it kept (step 32d4a). */
function linkReads(value: Record<string, unknown>): boolean {
  return typeof value['url'] === 'string' || (value['url'] === null && typeof value['origin'] === 'string');
}

/** Whether an entry of the source list is a `StoredSource`, as far as anything reads it. */
function sourceReads(value: unknown): boolean {
  if (!hasId(value)) return false;
  if (value['type'] === 'm3u-file') return true;
  if (value['type'] === 'm3u') return linkReads(value);
  if (value['type'] !== 'xtream') return false;
  const account = value['account'];
  if (account === null) return typeof value['base'] === 'string';
  return isRecord(account) && typeof account['base'] === 'string' && typeof account['username'] === 'string' && typeof account['password'] === 'string';
}

const shapeOf = (value: unknown): string => (Array.isArray(value) ? 'list' : isRecord(value) ? 'record' : typeof value);

/**
 * A restored document of this version, ready to be the TV's profile (RELAY step 98f2): the screens
 * read the profile as this app wrote it, and a backup is whatever its key sealed. Only the sources
 * and guides that read are kept, so one broken entry can't keep the list from being shown and put
 * right; a field a new profile has, missing here or of another shape, is the new profile's, so
 * every later change finds its place. The same document when it needs none of that.
 */
export function restoredDoc(doc: AnyProfile): AnyProfile {
  const fresh = emptyProfile() as AnyProfile;
  const out: AnyProfile = { ...doc };
  let changed = false;
  const fields = Object.keys(fresh);
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i]!;
    if (shapeOf(out[field]) === shapeOf(fresh[field])) continue;
    out[field] = fresh[field];
    changed = true;
  }
  const keep = (field: string, reads: (value: unknown) => boolean): void => {
    const list = out[field] as unknown[];
    const kept = list.filter(reads);
    if (kept.length === list.length) return;
    out[field] = kept;
    changed = true;
  };
  keep('sources', sourceReads);
  keep('guides', (guide) => hasId(guide) && linkReads(guide));
  return changed ? out : doc;
}
