/**
 * The TV's household as `kv` keeps it (RELAY step 73a, ADR-016 §B): the Lablo code, and its key
 * once derived. The licence worker writes it (licence-service.ts: a create keeps it before it is
 * sent); the backup worker seals the code in the backup and keeps a restored one
 * (backup-service.ts). A module of its own, so the backup worker doesn't load the licence's.
 *
 * TV code (worker bundles): no `split`, array destructuring or object spread.
 */
import { fromBase64Url, readBackupCode } from '@lablo/crypto';

/** `kv`'s key for the household (`HouseholdRecord`). */
export const LICENCE_HOUSEHOLD_KEY = 'licence.household';

/** The backup document's field for the code (`{code}`), beside the profile's own fields. */
export const HOUSEHOLD_FIELD = 'household';

export interface HouseholdRecord {
  /** The Lablo code: 26 Crockford characters, as `newHouseholdCode` makes them. */
  code: string;
  /** The household key, 32 bytes base64url; absent when a restore brought only the code. */
  key?: string;
}

/** Whether `code` is a Lablo code exactly as a TV makes it (upper case, no separators). */
export function isHouseholdCode(code: unknown): code is string {
  return typeof code === 'string' && readBackupCode(code) === code;
}

/** The kept household's code and key (`null` when it has none), or `null` when it isn't one. */
export function readHousehold(record: unknown): { code: string; key: Uint8Array | null } | null {
  if (typeof record !== 'object' || record === null) return null;
  const { code, key } = record as Partial<HouseholdRecord>;
  if (!isHouseholdCode(code)) return null;
  if (key === undefined) return { code, key: null };
  const bytes = typeof key === 'string' ? fromBase64Url(key) : null;
  return bytes !== null && bytes.length === 32 ? { code, key: bytes } : null;
}
