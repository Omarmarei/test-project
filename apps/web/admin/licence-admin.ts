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
import { storeRefHash } from '../src/server/stores/products';

/** A licence as the CLI shows it. */
export interface LicenceRow {
  readonly id: bigint;
  readonly householdId: string | null;
  readonly kind: string;
  readonly until: Date | null;
  readonly store: string;
  readonly refundedAt: Date | null;
  readonly createdAt: Date;
}

const LICENCE_FIELDS = { id: true, householdId: true, kind: true, until: true, store: true, refundedAt: true, createdAt: true } as const;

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

/** A website order as the CLI shows it (step 78w2): never its code, only its voucher's uses and the licences it gave. */
export interface WebOrderFound {
  readonly id: string;
  readonly kind: string;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly refundedAt: Date | null;
  /**
   * Its code's voucher, written by the payment (`createdAt` then is `paidAt`; later after a
   * reissue, step 78w3b); null when no payment came (a refund came first).
   */
  readonly voucher: { readonly uses: number; readonly maxUses: number; readonly createdAt: Date } | null;
  /** The licences its code gave, oldest first. */
  readonly licences: LicenceRow[];
}

async function webOrderWhere(client: PrismaClient, where: { readonly id: string } | { readonly refHash: string }): Promise<WebOrderFound | null> {
  const row = await client.webOrder.findUnique({ where, select: { id: true, kind: true, codeHash: true, createdAt: true, paidAt: true, refundedAt: true } });
  if (row === null) return null;
  const { codeHash, ...order } = row;
  const voucher = await client.voucher.findUnique({ where: { codeHash }, select: { uses: true, maxUses: true, createdAt: true } });
  const licences = await client.licence.findMany({ where: { voucherHash: codeHash }, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
  return { ...order, voucher, licences };
}

/** The website order Paymentwall's `ref` paid or refunded (hashed as the pingback kept it); null when none. */
export function findWebOrder(client: PrismaClient, ref: string): Promise<WebOrderFound | null> {
  return webOrderWhere(client, { refHash: storeRefHash(ref) });
}

/** The website order with this id (`o` and 32 hex: the buy page's `?order=`); null when none. */
export function findWebOrderById(client: PrismaClient, id: string): Promise<WebOrderFound | null> {
  return webOrderWhere(client, { id });
}

/** What a reissue did: `reissued`, or why it didn't (no such order; not paid; refunded; its code used or closed). */
export type ReissueOutcome = 'reissued' | 'none' | 'unpaid' | 'refunded' | 'used';

/**
 * Why a website order's code can't be replaced, as `findWebOrderById` shows it; null when it can
 * (the reissue's transaction checks again under the rows' locks).
 */
export function reissueRefusal(found: WebOrderFound): Exclude<ReissueOutcome, 'reissued' | 'none'> | null {
  if (found.refundedAt !== null) return 'refunded';
  if (found.paidAt === null || found.voucher === null) return 'unpaid';
  if (found.voucher.uses > 0 || found.licences.length > 0) return 'used';
  return null;
}

/**
 * Replaces a lost website code (step 78w3b), in one transaction: the order's row is locked first
 * (a refund's pingback waiting on it then closes the new code), then it must be paid and not
 * refunded; its code's voucher is closed only while no TV has used it (a redeem holding the row
 * commits first, and the close then finds it used); then `code`'s voucher is written with the
 * order's kind and one use, and the order points at it; then the buyer's row (step 87b1) loses its
 * sealed code and its "Lost your code?" link, so the replaced code is never mailed and no second
 * reissue can follow from an old link. Anything else writes nothing.
 */
export function reissueOrderCode(client: PrismaClient, orderId: string, code: string, now: number): Promise<ReissueOutcome> {
  const codeHash = voucherHash(code);
  return client.$transaction(async (tx): Promise<ReissueOutcome> => {
    const [order] = await tx.$queryRaw<{ kind: string; codeHash: string; paidAt: Date | null; refundedAt: Date | null }[]>`
      SELECT "kind", "codeHash", "paidAt", "refundedAt" FROM "WebOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    if (order === undefined) return 'none';
    if (order.refundedAt !== null) return 'refunded';
    if (order.paidAt === null) return 'unpaid';
    const closed = await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = ${order.codeHash} AND "uses" = 0`;
    if (closed === 0) return 'used';
    await tx.voucher.create({ data: { codeHash, kind: order.kind, maxUses: 1, uses: 0, createdAt: new Date(now) } });
    await tx.webOrder.update({ where: { id: orderId }, data: { codeHash } });
    await tx.buyerMail.updateMany({ where: { orderId }, data: { sealedCode: null, lostTokenHash: null } });
    return 'reissued';
  });
}

/** The licence a store's reference or a number names (none or one). */
export function findLicences(client: PrismaClient, ref: LicenceRef): Promise<LicenceRow[]> {
  const where = ref.by === 'receipt' ? { store: ref.store, receiptHash: storeRefHash(ref.ref) } : { id: ref.id };
  return client.licence.findMany({ where, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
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
    SELECT "id", "labelNonce", "labelCt", "addedAt", "seenAt" FROM "Seat"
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
