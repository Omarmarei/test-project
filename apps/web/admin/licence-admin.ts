/**
 * The admin CLI's database work (RELAY step 71d, docs/runbooks/licence.md; ADR-016 §B, §F, §G).
 * `licence-cli.ts` decides what to run and prints it; these functions read and write the licence
 * tables through the Prisma client, by hashes and ids only: a voucher by its code's hash, a
 * licence by its store and its reference's hash, a household by its id. They never see a source a
 * hash came from that the caller didn't hand them, and they write no log.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import type { VoucherKind } from '../src/server/licence';
import { voucherHash } from '../src/server/licence';
import type { LicenceRow, WebOrderFound } from '../src/server/reissue';
import { LICENCE_FIELDS, webOrderWhere } from '../src/server/reissue';
import { storeRefHash } from '../src/server/stores/products';

// A website order's reissue moved to the site in step 87e1 (the buyer's "Lost your code?" runs it
// too); the CLI keeps importing it from here.
export type { LicenceRow, ReissueOutcome, WebOrderFound } from '../src/server/reissue';
export { findWebOrderById, reissueOrderCode, reissueRefusal } from '../src/server/reissue';

/** The stores a refund or a lookup names a licence by (a voucher's licences go by the voucher). */
export const RECEIPT_STORES = ['samsung', 'paymentwall', 'fake'] as const;
export type ReceiptStore = (typeof RECEIPT_STORES)[number];

/** A licence by its store's reference (hashed as the purchase kept it), or by its number. */
export type LicenceRef = { readonly by: 'receipt'; readonly store: ReceiptStore; readonly ref: string } | { readonly by: 'licence'; readonly id: bigint };

/** Writes the vouchers: each code's hash, none of the codes. */
export async function makeVouchers(client: PrismaClient, codes: readonly string[], kind: VoucherKind, uses: number, now: number): Promise<void> {
  await client.voucher.createMany({ data: codes.map((code) => ({ codeHash: voucherHash(code), kind, maxUses: uses, uses: 0, createdAt: new Date(now) })) });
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

/**
 * Refunds these licences at `now`; one refunded already keeps its date. In the same transaction,
 * a website order whose code gave one of them loses its buyer's row (step 87b1: the address and
 * any sealed code). Answers how many licences changed.
 */
export function refundLicences(client: PrismaClient, ids: readonly bigint[], now: number): Promise<number> {
  return client.$transaction(async (tx) => {
    const done = await tx.licence.updateMany({ where: { id: { in: [...ids] }, refundedAt: null }, data: { refundedAt: new Date(now) } });
    const given = await tx.licence.findMany({ where: { id: { in: [...ids] }, voucherHash: { not: null } }, select: { voucherHash: true } });
    const codeHashes = given.map((row) => row.voucherHash!);
    if (codeHashes.length > 0) await tx.buyerMail.deleteMany({ where: { order: { is: { codeHash: { in: codeHashes } } } } });
    return done.count;
  });
}

/**
 * Takes a voucher back, in one transaction: it is closed first (`uses = maxUses`, so a redeem
 * waiting on its row finds it used up), then every licence it gave is refunded at `now` (one
 * refunded already keeps its date), then a website order's buyer row for this code is deleted
 * (step 87b1). Answers how many licences changed.
 */
export async function revokeVoucher(client: PrismaClient, code: string, now: number): Promise<number> {
  const codeHash = voucherHash(code);
  const [, refunded] = await client.$transaction([
    client.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = ${codeHash}`,
    client.licence.updateMany({ where: { voucherHash: codeHash, refundedAt: null }, data: { refundedAt: new Date(now) } }),
    client.buyerMail.deleteMany({ where: { order: { is: { codeHash } } } }),
  ]);
  return refunded.count;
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
 * again. One UPDATE: it takes the row's lock as the route's removal does.
 */
export async function resetSeatRemovals(client: PrismaClient, householdId: string): Promise<void> {
  await client.household.update({ where: { id: householdId }, data: { seatRemovals: { set: [] } } });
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
 * Removes one seat of the household, or every seat for null, under the household row's lock (as
 * the route's removal). The TVs keep their trials, the household its licences. Answers how many went.
 */
export function removeSeats(client: PrismaClient, householdId: string, seat: string | null): Promise<number> {
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
    const gone = await tx.seat.deleteMany({ where: seat === null ? { householdId } : { id: seat, householdId } });
    return gone.count;
  });
}
