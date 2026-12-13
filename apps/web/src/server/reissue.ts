/**
 * A website order's lost code replaced (step 78w3b; decision 16, RELAY step 87e1). Support's
 * `pnpm licence reissue --order` and the buyer's own "Lost your code?" link (`lost-code.ts`) run
 * the same transaction. These lived in `admin/licence-admin.ts` until step 87e1 brought the
 * second caller into the site; the CLI's module re-exports them.
 *
 * - **The order's row is locked first,** so a refund's pingback waiting on it closes the new code,
 *   and a refund that holds it first is seen.
 * - **The code is replaced only while no TV used it:** its voucher is closed by a conditional
 *   UPDATE, so a redeem holding the row commits first and the close then finds it used.
 * - **A "Lost your code?" link is spent inside the same transaction** (`reissueLostCode`), by a
 *   conditional UPDATE on its hash and its 60 minutes, so a double press makes one code and a
 *   link can't outlive the code it was mailed for.
 */
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { panelSeal } from './admin-seal';
import { voucherHash } from './licence';

/** A licence as the CLI shows it. */
export interface LicenceRow {
  readonly id: bigint;
  /** Its owner: a household, or (null) the TV `tvIdHash` names. */
  readonly householdId: string | null;
  readonly tvIdHash: string | null;
  readonly kind: string;
  readonly until: Date | null;
  /** The TV a One covers first while that TV is on its code (decision 20, Q1), when the server knows it. */
  readonly coveredTvIdHash: string | null;
  readonly store: string;
  readonly refundedAt: Date | null;
  readonly createdAt: Date;
}

export const LICENCE_FIELDS = { id: true, householdId: true, tvIdHash: true, kind: true, until: true, coveredTvIdHash: true, store: true, refundedAt: true, createdAt: true } as const;

/** A website order as the CLI shows it (step 78w2): never its code, only its voucher's uses and the licences it gave. */
export interface WebOrderFound {
  readonly id: string;
  readonly kind: string;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly refundedAt: Date | null;
  /** The only country whose TVs may redeem its code (step 90e); null: any. A reissued code keeps it. */
  readonly lockedTo: string | null;
  /**
   * Its code's voucher, written by the payment (`createdAt` then is `paidAt`; later after a
   * reissue, step 78w3b); null when no payment came (a refund came first).
   */
  readonly voucher: { readonly uses: number; readonly maxUses: number; readonly createdAt: Date } | null;
  /** The licences its code gave, oldest first. */
  readonly licences: LicenceRow[];
}

/** The website order with this id or this `ref` hash, with its voucher and licences; null when none. */
export async function webOrderWhere(client: PrismaClient, where: { readonly id: string } | { readonly refHash: string }): Promise<WebOrderFound | null> {
  const row = await client.webOrder.findUnique({ where, select: { id: true, kind: true, codeHash: true, createdAt: true, paidAt: true, refundedAt: true, lockedTo: true } });
  if (row === null) return null;
  const { codeHash, ...order } = row;
  const voucher = await client.voucher.findUnique({ where: { codeHash }, select: { uses: true, maxUses: true, createdAt: true } });
  const licences = await client.licence.findMany({ where: { voucherHash: codeHash }, orderBy: { id: 'asc' }, select: LICENCE_FIELDS });
  return { ...order, voucher, licences };
}

/** The website order with this id (`o` and 32 hex: the buy page's `?order=`); null when none. */
export function findWebOrderById(client: PrismaClient, id: string): Promise<WebOrderFound | null> {
  return webOrderWhere(client, { id });
}

/**
 * What a reissue did: `reissued`, or why it didn't (no such order; not paid; refunded; its code
 * used or closed, or the "Lost your code?" link spent or past its 60 minutes).
 */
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

/** A "Lost your code?" link to spend: its token's hash, live while it was mailed after `since`. */
export interface LostLink {
  readonly tokenHash: string;
  readonly since: Date;
}

/** What a reissue's transaction did: its outcome, and how many buyer rows lost their sealed code and link (0 or 1). */
export interface Reissued {
  readonly outcome: ReissueOutcome;
  readonly buyerRows: number;
}

async function replaceCodeIn(tx: Prisma.TransactionClient, orderId: string, code: string, now: number, link: LostLink | null): Promise<Reissued> {
  const codeHash = voucherHash(code);
  const [order] = await tx.$queryRaw<{ kind: string; codeHash: string; paidAt: Date | null; refundedAt: Date | null }[]>`
    SELECT "kind", "codeHash", "paidAt", "refundedAt" FROM "WebOrder" WHERE "id" = ${orderId} FOR UPDATE`;
  if (order === undefined) return { outcome: 'none', buyerRows: 0 };
  if (order.refundedAt !== null) return { outcome: 'refunded', buyerRows: 0 };
  if (order.paidAt === null) return { outcome: 'unpaid', buyerRows: 0 };
  if (link !== null) {
    // The adapter sends a date as UTC text with no zone, so `::timestamp(3)` is that UTC time.
    const spent = await tx.$executeRaw`
      UPDATE "BuyerMail" SET "lostTokenHash" = NULL, "lostLinkAt" = NULL
      WHERE "orderId" = ${orderId} AND "lostTokenHash" = ${link.tokenHash} AND "lostLinkAt" > ${link.since}::timestamp(3)`;
    if (spent === 0) return { outcome: 'used', buyerRows: 0 };
  }
  const closed = await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = ${order.codeHash} AND "uses" = 0`;
  if (closed === 0) return { outcome: 'used', buyerRows: 0 };
  // Step 94d1: the new code sealed for the admin panel, on both rows (none: both hash-only).
  const seal = panelSeal(code);
  await tx.voucher.create({ data: { codeHash, kind: order.kind, maxUses: 1, uses: 0, createdAt: new Date(now), ...seal } });
  await tx.webOrder.update({ where: { id: orderId }, data: { codeHash, adminSealedCode: seal.sealedCode, adminSealKeyId: seal.sealKeyId } });
  const buyers = await tx.buyerMail.updateMany({ where: { orderId }, data: { sealedCode: null, lostTokenHash: null, lostLinkAt: null } });
  return { outcome: 'reissued', buyerRows: buyers.count };
}

/**
 * `reissueOrderCode` in the caller's transaction (the admin panel's, RELAY step 94b3, which
 * compares the buyer rows it cleared with its preview's count, and rolls back on a difference).
 */
export function reissueOrderCodeIn(tx: Prisma.TransactionClient, orderId: string, code: string, now: number): Promise<Reissued> {
  return replaceCodeIn(tx, orderId, code, now, null);
}

async function replaceCode(client: PrismaClient, orderId: string, code: string, now: number, link: LostLink | null): Promise<ReissueOutcome> {
  return (await client.$transaction((tx) => replaceCodeIn(tx, orderId, code, now, link))).outcome;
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
  return replaceCode(client, orderId, code, now, null);
}

/**
 * The buyer's own reissue (step 87e1): `reissueOrderCode` that first spends the link, under the
 * order's lock. A link already spent (the other press of a double press) or older than `since`
 * answers `used` and writes nothing; a code a TV used answers `used` too, with the link spent.
 */
export function reissueLostCode(client: PrismaClient, orderId: string, code: string, now: number, link: LostLink): Promise<ReissueOutcome> {
  return replaceCode(client, orderId, code, now, link);
}
