/**
 * The licence's master as `kv` keeps it (RELAY step 72a, ADR-016 §E): the 32 bytes the TV's
 * licence keys come from (`licenceKeys`), and whether it has a free trial (step 78x1a). The
 * licence worker writes it (licence-service.ts); the sync worker reads it for the seat's proof
 * (step 80e1b). A module of its own, so the sync worker doesn't load the licence's schemas.
 *
 * TV code (worker bundles): no `split`, array destructuring or object spread.
 */
import { fromBase64Url } from '@lablo/crypto';

/** `kv`'s key for the licence's master (`LicenceMasterRecord`), chosen once per install; "Allow this TV's ID" may replace a seed with no trial (step 96y). */
export const LICENCE_MASTER_KEY = 'licence.master';

/** Where the licence's master came from: the device ID's backup master, or a seed of the TV's own. */
export type LicenceSource = 'device' | 'seed';

export interface LicenceMasterRecord {
  source: LicenceSource;
  /** 32 bytes, base64url. */
  master: string;
  /**
   * `false`: no free trial (step 78x1a): the seed of a TV that said "Not now" to its ID. Every
   * request then says `"trial":false`, and the server makes its row with no trial. Absent: a trial.
   */
  trial?: boolean;
}

/** The kept master record's source, its bytes and whether the TV has a trial (step 78x1a), or `null` when it isn't one. */
export function readKeptMaster(record: unknown): { source: LicenceSource; master: Uint8Array; trial: boolean } | null {
  if (typeof record !== 'object' || record === null) return null;
  const { source, master, trial } = record as Partial<LicenceMasterRecord>;
  if ((source !== 'device' && source !== 'seed') || typeof master !== 'string') return null;
  if (trial !== undefined && typeof trial !== 'boolean') return null;
  const bytes = fromBase64Url(master);
  return bytes !== null && bytes.length === 32 ? { source, master: bytes, trial: trial !== false } : null;
}
