/**
 * The backup's kept master key (architecture.md §3.3 B, RELAY step 32b), in a module of its own
 * (step 72a): the licence worker reads the device ID's master from it without `BackupService`,
 * whose class would bring gzip, the profile's migrations and their polyfills along.
 */
import { backupSalt, fromBase64Url, sha256, toBase64Url, utf8 } from '@lablo/crypto';

/** `kv`'s key for the cached master (`MasterRecord`). */
export const BACKUP_MASTER_KEY = 'backup.master';

/** Where the master comes from: the TV's device ID, or the backup code. */
export type BackupSource = 'device' | 'code';

/** What `kv` keeps of the master. */
export interface MasterRecord {
  source: BackupSource;
  /** `secretCheck` of the secret it came from. */
  check: string;
  /** 32 bytes, base64url. */
  master: string;
}

/**
 * Which secret a master came from: b64url(SHA-256(UTF-8(salt + "|" + secret))). It tells a kept
 * master from another secret's without scrypt; anyone who can read it can read the master too.
 */
export function secretCheck(platform: string, appId: string, secret: string): string {
  return toBase64Url(sha256(utf8(backupSalt(platform, appId) + '|' + secret)));
}

/** The kept master if `record` is one for `check`, else `null`. */
export function readMasterRecord(record: unknown, check: string): Uint8Array | null {
  if (typeof record !== 'object' || record === null) return null;
  const { source, check: kept, master } = record as Partial<MasterRecord>;
  if ((source !== 'device' && source !== 'code') || kept !== check || typeof master !== 'string') return null;
  const bytes = fromBase64Url(master);
  return bytes !== null && bytes.length === 32 ? bytes : null;
}
