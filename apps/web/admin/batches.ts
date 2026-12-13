/**
 * Voucher batches in the admin panel (RELAY step 94d2; docs/design/admin-panel.md "### 4.
 * Activation codes"): a batch made in one go, its list, its counts, each code's redeems, and the
 * batch closed. Codes are named by their hash and their number in the batch, never by the code:
 * the codes leave here only once, in `makeBatch`'s answer (the panel shows them once, as the CLI
 * prints them). Each code is sealed for the panel when it is made (`licence-admin.ts`'s
 * `makeVouchers`); only the panel opens a seal.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import type { VoucherKind } from '../src/server/licence';
import { newVoucherCode } from '../src/server/licence';
import type { MainTx } from './licence-admin';
import { CountChanged, makeVouchers, newBatchId } from './licence-admin';

// The panel's batch form checks a kind and a redeem-by day as the site does.
export type { VoucherKind } from '../src/server/licence';
export { redeemByDay, redeemByEnd, VOUCHER_KINDS } from '../src/server/licence';

/** The most codes one batch has (the CLI's `--count` too): the seals are made before the transaction, two X25519 operations each in plain JS (review 10). */
export const BATCH_MAX = 500;
/** The most uses one code allows (the CLI's `--uses` too). */
export const BATCH_USES_MAX = 1000;
/** How many batches the list shows, and how many codes the "no batch" page lists. */
export const BATCH_LIST_MAX = 200;
export const NO_BATCH_MAX = 500;

/** What a new batch is: its codes' kind, how many, the uses each allows, Omar's name, purpose and notes, and the instant its codes stop redeeming. */
export interface BatchPlan {
  readonly kind: VoucherKind;
  readonly count: number;
  readonly maxUses: number;
  readonly name: string;
  readonly purpose: string | null;
  readonly notes: string | null;
  readonly redeemBy: Date | null;
}

/** A batch made: its id and its codes in their order (the code at `codes[i]` is number `i + 1`). Shown once, never stored. */
export interface BatchMade {
  readonly batchId: string;
  readonly codes: readonly string[];
}

/**
 * Makes a batch's codes, seals them and writes them with the batch's row in one transaction. The
 * codes are told apart before the write (two equal codes would fail its primary key); `batchId` is
 * the panel's, which its audit names before the write. Throws a
 * `RangeError` for a count or uses out of range: the panel checks both before.
 */
export async function makeBatch(client: PrismaClient, plan: BatchPlan, now: number, random: (n: number) => Uint8Array, batchId: string = newBatchId(random)): Promise<BatchMade> {
  if (!Number.isInteger(plan.count) || plan.count < 1 || plan.count > BATCH_MAX) throw new RangeError(`a batch has 1 to ${BATCH_MAX} codes`);
  if (!Number.isInteger(plan.maxUses) || plan.maxUses < 1 || plan.maxUses > BATCH_USES_MAX) throw new RangeError(`a code has 1 to ${BATCH_USES_MAX} uses`);
  const codes = new Set<string>();
  while (codes.size < plan.count) codes.add(newVoucherCode(random));
  await makeVouchers(client, [...codes], { id: batchId, ...plan }, now);
  return { batchId, codes: [...codes] };
}

/** A batch in the list: its row and how many of its codes were redeemed. */
export interface BatchListed {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly count: number;
  readonly maxUses: number;
  readonly purpose: string | null;
  readonly redeemBy: Date | null;
  readonly createdAt: Date;
  readonly closedAt: Date | null;
  /** Its codes redeemed at least once. */
  readonly redeemed: number;
}

/** The batches, newest first (`BATCH_LIST_MAX` of them), and how many codes have no batch and aren't a website order's. */
export async function batchList(client: PrismaClient): Promise<{ readonly batches: readonly BatchListed[]; readonly noBatch: number }> {
  const batches = await client.$queryRaw<BatchListed[]>`
    SELECT b."id", b."name", b."kind", b."count", b."maxUses", b."purpose", b."redeemBy", b."createdAt", b."closedAt",
      COUNT(v."codeHash") FILTER (WHERE v."lastUsedAt" IS NOT NULL)::int AS "redeemed"
    FROM "VoucherBatch" AS b LEFT JOIN "Voucher" AS v ON v."batchId" = b."id"
    GROUP BY b."id"
    ORDER BY b."createdAt" DESC, b."id" COLLATE "C"
    LIMIT ${BATCH_LIST_MAX}`;
  const [none] = await client.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "Voucher" AS v
    WHERE v."batchId" IS NULL AND NOT EXISTS (SELECT 1 FROM "WebOrder" AS w WHERE w."codeHash" = v."codeHash")`;
  return { batches, noBatch: none?.n ?? 0 };
}

/** A batch's counts: codes never redeemed and open, redeemed at least once, closed, with a refunded licence, and the refused tries on all of them. */
export type BatchCounts = {
  readonly unused: number;
  readonly redeemed: number;
  readonly closed: number;
  readonly refunded: number;
  readonly failedTries: number;
};

/** A batch on its page: its row and its counts. */
export interface BatchDesk {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly count: number;
  readonly maxUses: number;
  readonly purpose: string | null;
  readonly notes: string | null;
  readonly redeemBy: Date | null;
  readonly createdAt: Date;
  readonly closedAt: Date | null;
  readonly counts: BatchCounts;
}

/** The batch `id` and its counts; null when no batch has the id. */
export async function batchDesk(client: PrismaClient, id: string): Promise<BatchDesk | null> {
  const batch = await client.voucherBatch.findUnique({ where: { id } });
  if (batch === null) return null;
  const [counts] = await client.$queryRaw<BatchCounts[]>`
    SELECT
      COUNT(*) FILTER (WHERE v."lastUsedAt" IS NULL AND v."closedAt" IS NULL)::int AS "unused",
      COUNT(*) FILTER (WHERE v."lastUsedAt" IS NOT NULL)::int AS "redeemed",
      COUNT(*) FILTER (WHERE v."closedAt" IS NOT NULL)::int AS "closed",
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Licence" AS l WHERE l."voucherHash" = v."codeHash" AND l."refundedAt" IS NOT NULL))::int AS "refunded",
      COALESCE(SUM(v."failedTries"), 0)::int AS "failedTries"
    FROM "Voucher" AS v WHERE v."batchId" = ${id}`;
  return { ...batch, counts: counts ?? { unused: 0, redeemed: 0, closed: 0, refunded: 0, failedTries: 0 } };
}

/** One redeem of a code that wrote a licence: when, for which household or TV, and whether it was refunded. */
export interface CodeRedeem {
  readonly licenceId: bigint;
  readonly at: Date;
  readonly householdId: string | null;
  readonly tvIdHash: string | null;
  readonly refundedAt: Date | null;
}

/** A code on its batch's page, by its hash and number: never the code. */
export interface BatchCode {
  readonly codeHash: string;
  /** Its number in the batch from 1; null on the "no batch" page. */
  readonly index: number | null;
  readonly kind: string;
  readonly uses: number;
  readonly maxUses: number;
  readonly failedTries: number;
  readonly createdAt: Date;
  /** Its last redeem (a `lock` code writes no licence: this and its uses are all it keeps). */
  readonly lastUsedAt: Date | null;
  readonly closedAt: Date | null;
  readonly redeemBy: Date | null;
  /** Whether the panel holds it sealed (false: made before sealing, shown by its hash only). */
  readonly sealed: boolean;
  /** The licences it gave, oldest first. */
  readonly redeems: readonly CodeRedeem[];
}

const CODE_FIELDS = { codeHash: true, index: true, kind: true, uses: true, maxUses: true, failedTries: true, createdAt: true, lastUsedAt: true, closedAt: true, redeemBy: true, sealedCode: true } as const;

/**
 * The hashes of the codes with no batch that aren't a website order's code now (the CLI's from
 * before batches, and an order's code a reissue replaced), oldest first, `NO_BATCH_MAX` of them.
 */
async function noBatchHashes(client: PrismaClient): Promise<string[]> {
  const rows = await client.$queryRaw<{ codeHash: string }[]>`
    SELECT v."codeHash" FROM "Voucher" AS v
    WHERE v."batchId" IS NULL AND NOT EXISTS (SELECT 1 FROM "WebOrder" AS w WHERE w."codeHash" = v."codeHash")
    ORDER BY v."createdAt", v."codeHash" COLLATE "C"
    LIMIT ${NO_BATCH_MAX}`;
  return rows.map((row) => row.codeHash);
}

/**
 * The codes of batch `id` by their number, or for null the codes with no batch that aren't a
 * website order's code now (the "no batch" page, oldest first, `NO_BATCH_MAX` of them).
 */
export async function batchCodes(client: PrismaClient, id: string | null): Promise<BatchCode[]> {
  let rows;
  if (id === null) {
    const hashes = await noBatchHashes(client);
    const found = await client.voucher.findMany({ where: { codeHash: { in: hashes } }, select: CODE_FIELDS });
    const at = new Map(hashes.map((hash, i) => [hash, i]));
    rows = found.sort((a, b) => at.get(a.codeHash)! - at.get(b.codeHash)!);
  } else {
    rows = await client.voucher.findMany({ where: { batchId: id }, orderBy: { index: 'asc' }, select: CODE_FIELDS });
  }
  const licences = rows.length === 0 ? [] : await client.licence.findMany({ where: { voucherHash: { in: rows.map((row) => row.codeHash) } }, orderBy: { id: 'asc' }, select: { id: true, voucherHash: true, createdAt: true, householdId: true, tvIdHash: true, refundedAt: true } });
  const byCode = new Map<string, CodeRedeem[]>();
  for (const licence of licences) {
    const list = byCode.get(licence.voucherHash!) ?? [];
    list.push({ licenceId: licence.id, at: licence.createdAt, householdId: licence.householdId, tvIdHash: licence.tvIdHash, refundedAt: licence.refundedAt });
    byCode.set(licence.voucherHash!, list);
  }
  return rows.map(({ sealedCode, ...row }) => ({ ...row, sealed: sealedCode !== null, redeems: byCode.get(row.codeHash) ?? [] }));
}

/** What closing a batch changes: the batch's row, and its codes with uses left. */
export type BatchCloseCounts = {
  readonly batches: number;
  readonly vouchers: number;
};

/** What closing batch `id` would change now (the panel's preview): the same rows `closeBatchIn` writes. */
export async function batchCloseScope(client: PrismaClient, id: string): Promise<BatchCloseCounts> {
  const batches = await client.voucherBatch.count({ where: { id, closedAt: null } });
  const [open] = await client.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Voucher" WHERE "batchId" = ${id} AND "uses" < "maxUses"`;
  return { batches, vouchers: open?.n ?? 0 };
}

/**
 * Closes batch `id` at `now` in the caller's transaction: its row's `closedAt`, then every code of
 * it with uses left closed as `revokeVoucherIn` closes one (`uses = maxUses`, so a redeem waiting on
 * its row finds it used up; a multi-use code with one use left too), with its `closedAt`. The
 * licences its codes gave stay: refund a code's on its own. Throws `CountChanged` when a count
 * differs from `expected`'s.
 */
export async function closeBatchIn(tx: MainTx, id: string, now: number, expected: BatchCloseCounts | null): Promise<BatchCloseCounts> {
  const at = new Date(now);
  const batches = await tx.$executeRaw`UPDATE "VoucherBatch" SET "closedAt" = ${at} WHERE "id" = ${id} AND "closedAt" IS NULL`;
  if (expected !== null && expected.batches !== batches) throw new CountChanged('batches', expected.batches, batches);
  const vouchers = await tx.$executeRaw`UPDATE "Voucher" SET "uses" = "maxUses", "closedAt" = ${at} WHERE "batchId" = ${id} AND "uses" < "maxUses"`;
  if (expected !== null && expected.vouchers !== vouchers) throw new CountChanged('vouchers', expected.vouchers, vouchers);
  return { batches, vouchers };
}

/** The batch and number of each code among `codeHashes` that has them (a desk page links a licence's code to its batch). */
export async function codeBatches(client: PrismaClient, codeHashes: readonly string[]): Promise<ReadonlyMap<string, { readonly batchId: string; readonly index: number }>> {
  if (codeHashes.length === 0) return new Map();
  const rows = await client.voucher.findMany({ where: { codeHash: { in: [...new Set(codeHashes)] }, batchId: { not: null } }, select: { codeHash: true, batchId: true, index: true } });
  return new Map(rows.map((row) => [row.codeHash, { batchId: row.batchId!, index: row.index! }]));
}
