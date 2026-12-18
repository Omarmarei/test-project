/**
 * Erasing, shared by the TV's own erase (`tv-data.ts`, legal run Task 11) and the admin panel's
 * household erase (`admin/compliance.ts`):
 *
 * - **A TV's records** (`clearTvRecordsIn`): its countries (`TvCountry`, and the row's latest and
 *   store countries), its app version and latest check, the VPN date and the failed code tries.
 *   Its row stays with what keeps a trial from starting again: its number, platform, first check,
 *   when and where its trial began, "no trial" and a block.
 * - **A household's data** (`eraseHouseholdDataIn`): its synced copies (the stored files first,
 *   then the rows), its buyers' mail rows (its own and those of the website orders whose codes gave
 *   its licences), its reminders and its payment start. Its licences, seats and row are the
 *   caller's: the TV keeps a licence that counts; the panel deletes them.
 *
 * Both run inside the caller's transaction, which holds the household's lock. A stored file that
 * can't be deleted throws `BlobDeleteFailed` and the transaction rolls back: the files that went
 * before it stay gone, the rows stay, and pressing again finishes.
 */
import type { Prisma } from '../generated/prisma/client';
import type { BlobStore } from './blob-store';
import { syncBlobKey } from './sync';

export type EraseTx = Prisma.TransactionClient;

/** A blob deletion failed: nothing was written (the transaction rolled back), and `gone` blobs went before it. */
export class BlobDeleteFailed extends Error {
  constructor(readonly gone: number) {
    super(`a sync blob could not be deleted after ${gone}`);
    this.name = 'BlobDeleteFailed';
  }
}

/** What clearing TVs' records changed: their rows, and their countries' rows. */
export interface TvRecordCounts {
  readonly tvRecords: number;
  readonly tvCountries: number;
}

/** The `Trial` columns a TV's erase empties, with their empty values. */
export const TV_RECORD_CLEARED = {
  country: null,
  storeCountry: null,
  lastAppVersion: null,
  lastCheckAt: null,
  vpnSeenAt: null,
  failedCodes: 0,
  failedTryAt: null,
} as const satisfies Prisma.TrialUpdateManyMutationInput;

/** Clears the records of the TVs `tvIdHashes` names (see the file's comment). */
export async function clearTvRecordsIn(tx: EraseTx, tvIdHashes: readonly string[]): Promise<TvRecordCounts> {
  if (tvIdHashes.length === 0) return { tvRecords: 0, tvCountries: 0 };
  const where = { tvIdHash: { in: [...tvIdHashes] } };
  const tvCountries = (await tx.tvCountry.deleteMany({ where })).count;
  const tvRecords = (await tx.trial.updateMany({ where, data: TV_RECORD_CLEARED })).count;
  return { tvRecords, tvCountries };
}

/** What `clearTvRecordsIn` would change now. */
export async function tvRecordScope(client: Pick<EraseTx, 'trial' | 'tvCountry'>, tvIdHashes: readonly string[]): Promise<TvRecordCounts> {
  if (tvIdHashes.length === 0) return { tvRecords: 0, tvCountries: 0 };
  const where = { tvIdHash: { in: [...tvIdHashes] } };
  return { tvRecords: await client.trial.count({ where }), tvCountries: await client.tvCountry.count({ where }) };
}

/** What erasing a household's data deleted. */
export interface HouseholdDataCounts {
  readonly blobs: number;
  readonly syncSlots: number;
  readonly buyerRows: number;
  readonly reminders: number;
  readonly paymentStarts: number;
}

type Reader = Pick<EraseTx, 'licence' | 'webOrder'>;

/** The website orders whose codes gave the household's licences. */
export async function ordersOf(client: Reader, householdId: string): Promise<string[]> {
  const licences = await client.licence.findMany({ where: { householdId, voucherHash: { not: null } }, select: { voucherHash: true } });
  const codeHashes = [...new Set(licences.flatMap((row) => (row.voucherHash === null ? [] : [row.voucherHash])))];
  if (codeHashes.length === 0) return [];
  return (await client.webOrder.findMany({ where: { codeHash: { in: codeHashes } }, select: { id: true } })).map((row) => row.id);
}

/** The household's buyer rows and its orders'. */
export const buyerRowsOf = (householdId: string, orderIds: readonly string[]) => ({ OR: [{ householdId }, ...(orderIds.length === 0 ? [] : [{ orderId: { in: [...orderIds] } }])] });

/** What `eraseHouseholdDataIn` would delete now. */
export async function householdDataScope(client: Pick<EraseTx, 'licence' | 'webOrder' | 'syncSlot' | 'buyerMail' | 'buyerReminder' | 'paymentStart'>, householdId: string): Promise<HouseholdDataCounts> {
  const orderIds = await ordersOf(client, householdId);
  const syncSlots = await client.syncSlot.count({ where: { householdId } });
  return {
    blobs: syncSlots,
    syncSlots,
    buyerRows: await client.buyerMail.count({ where: buyerRowsOf(householdId, orderIds) }),
    reminders: await client.buyerReminder.count({ where: { owner: householdId } }),
    paymentStarts: await client.paymentStart.count({ where: { householdId } }),
  };
}

/** Erases the household's data (see the file's comment), its stored files first. */
export async function eraseHouseholdDataIn(tx: EraseTx, householdId: string, blobs: Pick<BlobStore, 'delete'>): Promise<HouseholdDataCounts> {
  const slots = await tx.syncSlot.findMany({ where: { householdId }, orderBy: { slot: 'asc' }, select: { slot: true, blob: true } });
  let gone = 0;
  for (const row of slots) {
    try {
      await blobs.delete(syncBlobKey(householdId, row.slot, row.blob));
    } catch {
      throw new BlobDeleteFailed(gone);
    }
    gone += 1;
  }
  const orderIds = await ordersOf(tx, householdId);
  return {
    blobs: gone,
    syncSlots: (await tx.syncSlot.deleteMany({ where: { householdId } })).count,
    buyerRows: (await tx.buyerMail.deleteMany({ where: buyerRowsOf(householdId, orderIds) })).count,
    reminders: (await tx.buyerReminder.deleteMany({ where: { owner: householdId } })).count,
    paymentStarts: (await tx.paymentStart.deleteMany({ where: { householdId } })).count,
  };
}
