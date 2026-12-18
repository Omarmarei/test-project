/**
 * The admin CLI's database work (RELAY step 71d, docs/runbooks/licence.md; ADR-016 §B, §F, §G).
 * `licence-cli.ts` decides what to run and prints it; these functions read and write the licence
 * tables through the Prisma client, by hashes and ids only: a voucher by its code's hash, a
 * licence by its store and its reference's hash, a household by its id. They never see a source a
 * hash came from that the caller didn't hand them, and they write no log.
 */
import { toBase64Url } from '@lablo/crypto';
import { voucherCode } from '@lablo/protocol';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { panelSeal } from '../src/server/admin-seal';
import type { VoucherKind } from '../src/server/licence';
import { voucherHash } from '../src/server/licence';
import type { LicenceRow, WebOrderFound } from '../src/server/reissue';
import { LICENCE_FIELDS, webOrderWhere } from '../src/server/reissue';
import { storeRefHash } from '../src/server/stores/products';

// A website order's reissue moved to the site in step 87e1 (the buyer's "Lost your code?" runs it
// too); the CLI keeps importing it from here.
export type { LicenceRow, ReissueOutcome, WebOrderFound } from '../src/server/reissue';
export { findWebOrderById, reissueOrderCode, reissueRefusal } from '../src/server/reissue';

/** A voucher code's hash, as `Voucher.codeHash` keeps it (the panel's audit names a voucher by it, step 94b2). */
export { voucherHash };

/** A voucher code as typed: spaces and dashes dropped, lower case read as upper, I and L as 1, O as 0. */
export function readVoucherCode(typed: string): string | null {
  let code = '';
  for (const char of typed) {
    if (char === ' ' || char === '-' || char === '\t' || char === '\n') continue;
    const upper = char.toUpperCase();
    code += upper === 'I' || upper === 'L' ? '1' : upper === 'O' ? '0' : upper;
  }
  return voucherCode.safeParse(code).success ? code : null;
}

/** The stores a refund or a lookup names a licence by (a voucher's licences go by the voucher). */
export const RECEIPT_STORES = ['samsung', 'paymentwall', 'fake'] as const;
export type ReceiptStore = (typeof RECEIPT_STORES)[number];

/** A licence by its store's reference (hashed as the purchase kept it), or by its number. */
export type LicenceRef = { readonly by: 'receipt'; readonly store: ReceiptStore; readonly ref: string } | { readonly by: 'licence'; readonly id: bigint };

/** A voucher batch's id: 16 random bytes, base64url (a text id: `lablo_admin` needs no sequence's USAGE). */
export function newBatchId(random: (n: number) => Uint8Array): string {
  return toBase64Url(random(16));
}

/** The name a batch the CLI makes gets (the panel's batches are named by Omar). */
export const CLI_BATCH_NAME = 'Made with the CLI';

/** A batch's row as `makeVouchers` writes it (the CLI's: its name `CLI_BATCH_NAME`, no purpose, notes or date). */
export interface BatchRow {
  readonly id: string;
  readonly kind: VoucherKind;
  readonly maxUses: number;
  readonly name: string;
  readonly purpose?: string | null;
  readonly notes?: string | null;
  readonly redeemBy?: Date | null;
}

/**
 * Writes the vouchers as one batch (step 94d1: a CLI batch is a batch), in one transaction: the
 * batch's row, then each code's hash, its number in the batch from 1, the batch's redeem-by date
 * and its seal for the admin panel (`admin-seal.ts`; none while production lists no seal key).
 * Never a code itself. The seals are made before the transaction starts (step 94d2, review 10).
 */
export async function makeVouchers(client: PrismaClient, codes: readonly string[], batch: BatchRow, now: number): Promise<void> {
  const at = new Date(now);
  const { id: batchId, kind, maxUses } = batch;
  const redeemBy = batch.redeemBy ?? null;
  const rows = codes.map((code, i) => ({ codeHash: voucherHash(code), kind, maxUses, uses: 0, createdAt: at, batchId, index: i + 1, ...(redeemBy === null ? {} : { redeemBy }), ...panelSeal(code) }));
  await client.$transaction([
    client.voucherBatch.create({ data: { id: batchId, kind, count: codes.length, maxUses, name: batch.name, purpose: batch.purpose ?? null, notes: batch.notes ?? null, redeemBy, createdAt: at } }),
    client.voucher.createMany({ data: rows }),
  ]);
}

export interface VoucherFound {
  readonly kind: string;
  readonly uses: number;
  readonly maxUses: number;
  readonly createdAt: Date;
  /** The licences it gave, oldest first. */
  readonly licences: LicenceRow[];
}

/** The voucher a code names, with its licences; null when no row has its hash. */
export async function findVoucher(client: PrismaClient, code: string): Promise<VoucherFound | null> {
  const codeHash = voucherHash(code);
  const row = await client.voucher.findUnique({ where: { codeHash }, select: { kind: true, uses: true, maxUses: true, createdAt: true } });
  if (row === null) return null;
  const licences = await client.licence.findMany({ where: { voucherHash: codeHash }, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
  return { ...row, licences };
}

/** The website order Paymentwall's `ref` paid or refunded (hashed as the pingback kept it); null when none. */
export function findWebOrder(client: PrismaClient, ref: string): Promise<WebOrderFound | null> {
  return webOrderWhere(client, { refHash: storeRefHash(ref) });
}

/** The licence a store's reference or a number names (none or one). */
export function findLicences(client: PrismaClient, ref: LicenceRef): Promise<LicenceRow[]> {
  const where = ref.by === 'receipt' ? { store: ref.store, receiptHash: storeRefHash(ref.ref) } : { id: ref.id };
  return client.licence.findMany({ where, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
}

/**
 * The upgrades that count for nothing once the licences `ids` are refunded (decision 20: an upgrade
 * counts only beside a One of the same owner, `holdingOf`): for each owner of those licences (a
 * household, or a TV's own), its upgrades not refunded and not among `ids`, when none of its Ones is
 * left outside `ids` and not refunded. Oldest first. Run before a refund, it says what the refund
 * would leave; after it, what it left.
 */
export async function upgradesLeftAlone(client: PrismaClient, ids: readonly bigint[]): Promise<LicenceRow[]> {
  const taken = await client.licence.findMany({ where: { id: { in: [...ids] } }, select: { householdId: true, tvIdHash: true } });
  const households = [...new Set(taken.flatMap((row) => (row.householdId === null ? [] : [row.householdId])))];
  const tvs = [...new Set(taken.flatMap((row) => (row.householdId === null && row.tvIdHash !== null ? [row.tvIdHash] : [])))];
  if (households.length === 0 && tvs.length === 0) return [];
  const left = await client.licence.findMany({
    where: { id: { notIn: [...ids] }, refundedAt: null, kind: { in: ['one', 'upgrade'] }, OR: [{ householdId: { in: households } }, { householdId: null, tvIdHash: { in: tvs } }] },
    orderBy: { id: 'asc' },
    select: LICENCE_FIELDS,
  });
  const ownerOf = (row: LicenceRow): string => (row.householdId === null ? `tv ${row.tvIdHash ?? ''}` : `household ${row.householdId}`);
  const withOne = new Set(left.filter((row) => row.kind === 'one').map(ownerOf));
  return left.filter((row) => row.kind === 'upgrade' && !withOne.has(ownerOf(row)));
}

/**
 * The upgrades among `rows` that count for nothing now (step 90c1): not refunded, and no One of
 * their owner (a household, or a TV's own) is left unrefunded, read from the database rather than
 * from `rows` alone (a receipt's lookup shows one row). For a lookup's lines.
 */
export async function upgradesAlone(client: PrismaClient, rows: readonly LicenceRow[]): Promise<ReadonlySet<bigint>> {
  const upgrades = rows.filter((row) => row.kind === 'upgrade' && row.refundedAt === null);
  if (upgrades.length === 0) return new Set();
  const households = [...new Set(upgrades.flatMap((row) => (row.householdId === null ? [] : [row.householdId])))];
  const tvs = [...new Set(upgrades.flatMap((row) => (row.householdId === null && row.tvIdHash !== null ? [row.tvIdHash] : [])))];
  const ones = await client.licence.findMany({
    where: { refundedAt: null, kind: 'one', OR: [{ householdId: { in: households } }, { householdId: null, tvIdHash: { in: tvs } }] },
    select: { householdId: true, tvIdHash: true },
  });
  const ownerOf = (row: { readonly householdId: string | null; readonly tvIdHash: string | null }): string => (row.householdId === null ? `tv ${row.tvIdHash ?? ''}` : `household ${row.householdId}`);
  const withOne = new Set(ones.map(ownerOf));
  return new Set(upgrades.filter((row) => !withOne.has(ownerOf(row))).map((row) => row.id));
}

/** A transaction on the main database: each write below runs in its caller's (the CLI's or the panel's, step 94b2). */
export type MainTx = Prisma.TransactionClient;

/**
 * Thrown inside a write's transaction when what it changed differs from what its preview counted
 * (the panel's preview-and-do, step 94b2), so the transaction rolls back with nothing written.
 */
export class CountChanged extends Error {
  constructor(
    readonly what: string,
    readonly expected: number,
    readonly found: number,
  ) {
    super(`${what}: the preview counted ${expected}, the write found ${found}`);
    this.name = 'CountChanged';
  }
}

/** `found`, unless the preview's count (`expected`; null for the CLI, which writes what it finds) differs. */
function counted(what: string, expected: number | null | undefined, found: number): number {
  if (expected !== null && expected !== undefined && expected !== found) throw new CountChanged(what, expected, found);
  return found;
}

/** What a refund changes: licences refunded, and buyer rows of the website orders whose codes gave them. */
// Type aliases, not interfaces: the panel keeps them as a `Record<string, number>` (step 94b2).
export type RefundCounts = {
  readonly licences: number;
  readonly buyerRows: number;
};

/** What a refund of `ids` would change now (the panel's preview): the same rows `refundLicencesIn` writes. */
export async function refundScope(client: PrismaClient, ids: readonly bigint[]): Promise<RefundCounts> {
  const licences = await client.licence.count({ where: { id: { in: [...ids] }, refundedAt: null } });
  const given = await client.licence.findMany({ where: { id: { in: [...ids] }, voucherHash: { not: null } }, select: { voucherHash: true } });
  const codeHashes = given.map((row) => row.voucherHash!);
  const buyerRows = codeHashes.length === 0 ? 0 : await client.buyerMail.count({ where: { order: { is: { codeHash: { in: codeHashes } } } } });
  return { licences, buyerRows };
}

/**
 * Refunds these licences at `now` in the caller's transaction; one refunded already keeps its date.
 * A website order whose code gave one of them loses its buyer's row (step 87b1: the address and
 * any sealed code). Throws `CountChanged` when a count differs from `expected`'s.
 */
export async function refundLicencesIn(tx: MainTx, ids: readonly bigint[], now: number, expected: RefundCounts | null): Promise<RefundCounts> {
  const done = await tx.licence.updateMany({ where: { id: { in: [...ids] }, refundedAt: null }, data: { refundedAt: new Date(now) } });
  const licences = counted('licences', expected?.licences, done.count);
  const given = await tx.licence.findMany({ where: { id: { in: [...ids] }, voucherHash: { not: null } }, select: { voucherHash: true } });
  const codeHashes = given.map((row) => row.voucherHash!);
  const gone = codeHashes.length === 0 ? 0 : (await tx.buyerMail.deleteMany({ where: { order: { is: { codeHash: { in: codeHashes } } } } })).count;
  return { licences, buyerRows: counted('buyerRows', expected?.buyerRows, gone) };
}

/** The CLI's refund: `refundLicencesIn` in a transaction of its own. Answers how many licences changed. */
export async function refundLicences(client: PrismaClient, ids: readonly bigint[], now: number): Promise<number> {
  return (await client.$transaction((tx) => refundLicencesIn(tx, ids, now, null))).licences;
}

/** What taking a voucher back changes: the voucher row closed, its licences refunded, its order's buyer rows. */
export type VoucherCounts = {
  readonly vouchers: number;
  readonly licences: number;
  readonly buyerRows: number;
};

/** What taking back the voucher whose code hashes to `codeHash` would change now (the panel's preview). */
export async function voucherScope(client: PrismaClient, codeHash: string): Promise<VoucherCounts> {
  const vouchers = await client.voucher.count({ where: { codeHash } });
  const licences = await client.licence.count({ where: { voucherHash: codeHash, refundedAt: null } });
  const buyerRows = await client.buyerMail.count({ where: { order: { is: { codeHash } } } });
  return { vouchers, licences, buyerRows };
}

/**
 * Takes a voucher back by its code's hash, in the caller's transaction: it is closed first
 * (`uses = maxUses`, so a redeem waiting on its row finds it used up; `closedAt` tells it from a
 * code used up, step 94d2, and a code closed before keeps its date), then every licence it gave
 * is refunded at `now` (one refunded already keeps its date), then a website order's buyer row for
 * this code is deleted (step 87b1). Throws `CountChanged` when a count differs from `expected`'s.
 */
export async function revokeVoucherIn(tx: MainTx, codeHash: string, now: number, expected: VoucherCounts | null): Promise<VoucherCounts> {
  const vouchers = counted('vouchers', expected?.vouchers, await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses", "closedAt" = COALESCE("closedAt", ${new Date(now)}) WHERE "codeHash" = ${codeHash}`);
  const refunded = await tx.licence.updateMany({ where: { voucherHash: codeHash, refundedAt: null }, data: { refundedAt: new Date(now) } });
  const licences = counted('licences', expected?.licences, refunded.count);
  const gone = await tx.buyerMail.deleteMany({ where: { order: { is: { codeHash } } } });
  return { vouchers, licences, buyerRows: counted('buyerRows', expected?.buyerRows, gone.count) };
}

/** What stopping a voucher changes (terms 9.3): the code closed, and the licences it gave marked stopped. */
export type VoucherStopCounts = {
  readonly vouchers: number;
  readonly licences: number;
};

/** What stopping the voucher whose code hashes to `codeHash` would change now (the panel's preview). */
export async function voucherStopScope(client: PrismaClient, codeHash: string): Promise<VoucherStopCounts> {
  const vouchers = await client.voucher.count({ where: { codeHash } });
  const licences = await client.licence.count({ where: { voucherHash: codeHash, refundedAt: null, stoppedAt: null } });
  return { vouchers, licences };
}

/**
 * Stops a seller's code (terms 9.2 and 9.3, legal Task 13), in the caller's transaction: it is
 * closed as `revokeVoucherIn` closes one (a redeem answers `stopped`), and each licence it gave that
 * isn't refunded or stopped already is marked `stoppedAt` = `now`. Nothing is refunded: each such
 * licence goes on until 30 days after a check tells its TV (`stoppingOf`, the site's check). Throws
 * `CountChanged` when a count differs from `expected`'s.
 */
export async function stopVoucherIn(tx: MainTx, codeHash: string, now: number, expected: VoucherStopCounts | null): Promise<VoucherStopCounts> {
  const vouchers = counted('vouchers', expected?.vouchers, await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses", "closedAt" = COALESCE("closedAt", ${new Date(now)}) WHERE "codeHash" = ${codeHash}`);
  const stopped = await tx.licence.updateMany({ where: { voucherHash: codeHash, refundedAt: null, stoppedAt: null }, data: { stoppedAt: new Date(now) } });
  return { vouchers, licences: counted('licences', expected?.licences, stopped.count) };
}

/** The CLI's voucher refund: `revokeVoucherIn` for the code, in a transaction of its own. Answers how many licences changed. */
export async function revokeVoucher(client: PrismaClient, code: string, now: number): Promise<number> {
  const codeHash = voucherHash(code);
  return (await client.$transaction((tx) => revokeVoucherIn(tx, codeHash, now, null))).licences;
}

/** A seat as the server keeps it: its label sealed under a key from the household key. */
export interface SeatRow {
  readonly id: string;
  /** The seated TV, as a licence names it (`tvIdHash`, `coveredTvIdHash`). */
  readonly tvIdHash: string;
  readonly labelNonce: string;
  readonly labelCt: string;
  readonly addedAt: Date;
  readonly seenAt: Date;
}

export interface HouseholdFound {
  readonly id: string;
  readonly createdAt: Date;
  /** In the order they came, then by id byte by byte (as the seat list). */
  readonly seats: SeatRow[];
  /** Its TVs' removal times as kept (step 78x4): `seatRemovalsAt` says which still count. */
  readonly seatRemovals: Date[];
}

/** The household and its seats; null when no row has the id. */
export async function findHousehold(client: PrismaClient, householdId: string): Promise<HouseholdFound | null> {
  const row = await client.household.findUnique({ where: { id: householdId }, select: { createdAt: true, seatRemovals: true } });
  if (row === null) return null;
  const seats = await client.$queryRaw<SeatRow[]>`
    SELECT "id", "tvIdHash", "labelNonce", "labelCt", "addedAt", "seenAt" FROM "Seat"
    WHERE "householdId" = ${householdId}
    ORDER BY "addedAt", "id" COLLATE "C"`;
  return { id: householdId, createdAt: row.createdAt, seats, seatRemovals: row.seatRemovals };
}

/**
 * Forgets the household's removals (step 78x4), so its TVs may remove `SEAT_REMOVALS.limit` TVs
 * again, in the caller's transaction: the row's lock first (as the route's removal takes it), then
 * its kept removals counted against `expected`'s (all of them, not only those that count now,
 * which change with the clock), then emptied. Answers how many were kept. A missing household
 * throws `CountChanged` ("households", 1, 0).
 */
export async function resetSeatRemovalsIn(tx: MainTx, householdId: string, expected: number | null): Promise<number> {
  const rows = await tx.$queryRaw<{ n: number }[]>`SELECT cardinality("seatRemovals")::int AS n FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  const kept = rows[0]?.n;
  if (kept === undefined) throw new CountChanged('households', 1, 0);
  counted('removals', expected, kept);
  await tx.household.update({ where: { id: householdId }, data: { seatRemovals: { set: [] } } });
  return kept;
}

/** The CLI's reset: `resetSeatRemovalsIn` in a transaction of its own. */
export async function resetSeatRemovals(client: PrismaClient, householdId: string): Promise<void> {
  await client.$transaction((tx) => resetSeatRemovalsIn(tx, householdId, null));
}

/** The household's licences, oldest first. */
export function householdLicences(client: PrismaClient, householdId: string): Promise<LicenceRow[]> {
  return client.licence.findMany({ where: { householdId }, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
}

/** How many TVs sit in the household. */
export function seatCount(client: PrismaClient, householdId: string): Promise<number> {
  return client.seat.count({ where: { householdId } });
}

/**
 * Removes one seat of the household, or every seat for null, in the caller's transaction under the
 * household row's lock (as the route's removal). The TVs keep their trials, the household its
 * licences. Answers how many went; throws `CountChanged` when that differs from `expected`.
 */
export async function removeSeatsIn(tx: MainTx, householdId: string, seat: string | null, expected: number | null): Promise<number> {
  await tx.$queryRaw`SELECT "id" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  const gone = await tx.seat.deleteMany({ where: seat === null ? { householdId } : { id: seat, householdId } });
  return counted('seats', expected, gone.count);
}

/** The CLI's removal: `removeSeatsIn` in a transaction of its own. */
export function removeSeats(client: PrismaClient, householdId: string, seat: string | null): Promise<number> {
  return client.$transaction((tx) => removeSeatsIn(tx, householdId, seat, null));
}
