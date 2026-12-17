/**
 * The daily job's re-read of Samsung's invoices (RELAY step 94f6c; admin review line 14, leg 530).
 * Samsung tells nobody when it cancels (refunds) a sale, so each run reads again, through
 * `SamsungCheckout`, the household lists that hold the Samsung licences bought in the last
 * `SAMSUNG_RECHECK_MS`, and ends each cancelled one's licence, as a refund at Paymentwall does
 * (step 98c3: Omar, 2026-12-16). In the same statement its payment is kept as a `PaymentIssue` of
 * kind `samsung_cancelled`: the household's page shows it, the panel's home doesn't ask to cancel it
 * at Samsung, and a licence given back afterwards (runbook web.md) isn't ended again.
 *
 * - **What it reads:** at most `max` licences a run, still unrefunded, not found cancelled before,
 *   in an order that changes each Cairo day, so that past `max` licences every one is still read on
 *   some days. Their household's list is read once for all of them (`allInvoices`, every page), in the store country they were
 *   bought in (`Licence.country`, Samsung's since step 98c2; an older row without one takes the
 *   country its TV last said, `Trial.storeCountry`). The licence keeps the invoice id's hash only,
 *   matched against each invoice's. Samsung lists an invoice under the household that bought it, so a
 *   licence that moved (`Household.movedTo`) and isn't in its own household's list is looked for in
 *   those of the households that moved to it.
 * - **What it doesn't:** a licence with no such country, or whose invoice its list doesn't hold, is
 *   counted as missing. No list is read after `stop()` says the run is out of time
 *   (counted as left), and with no licence to read Samsung isn't asked at all, not even for its
 *   setup.
 * - **A failure** (Samsung's, or its setup's) ends the re-read: the licences already ended stay so
 *   and are told (`ended`), and the next run reads the rest.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { cairoDay } from './cairo-day';
import type { PaymentIssueKind } from './licence';
import type { SamsungCheckout } from './stores/samsung-dpi';
import { storeRefHash } from './stores/products';

/** How far back the licences are read again: 120 days, as long as a card payment can be disputed (step 98c2). */
export const SAMSUNG_RECHECK_MS = 120 * 86_400_000;

/** The kind of the `PaymentIssue` kept for a sale Samsung cancelled. */
export const SAMSUNG_CANCELLED = 'samsung_cancelled' satisfies PaymentIssueKind;

/** The households that moved to a licence's one whose lists are read for it at most. */
export const MOVED_LISTS_MAX = 5;

/** What a run's re-read did (a type, not an interface: `JobRun.counts` takes it as JSON). */
export type SamsungRecheck = {
  /** Licences whose invoice was read in their household's list. */
  readonly read: number;
  /** Of those, the cancelled ones whose licence this run ended. */
  readonly cancelled: number;
  /** Licences not read: no store country is known, or the list doesn't hold their invoice. */
  readonly missing: number;
  /** Licences picked but not read: the run was out of time. */
  readonly left: number;
};

export interface SamsungRecheckDeps {
  readonly db: PrismaClient;
  /** Asked only when there is a licence to read. */
  readonly samsung: () => SamsungCheckout;
  readonly now: number;
  /** The licences a run reads at most. */
  readonly max: number;
  /** True once no other list may be read. */
  readonly stop: () => boolean;
  /** Told how many licences the run ended, when it ended any: also by a run a failure cuts short. */
  readonly ended: (count: number) => Promise<void>;
}

interface Bought {
  readonly householdId: string;
  readonly receiptHash: string;
  readonly country: string | null;
}

/** The push when a run ends licences: kinds and counts only. */
export function cancelledText(count: number): string {
  return count === 1 ? 'Lablo: 1 sale refunded at Samsung. Its licence has ended.' : `Lablo: ${count} sales refunded at Samsung. Their licences have ended.`;
}

/**
 * Ends the licence of a payment Samsung cancelled, and keeps the payment as `samsung_cancelled`, in
 * one statement. An issue kept for the payment before (first refused, or its money asked for) stays
 * beside it, and leaves the panel's red list. Answers how many licences it ended: 0 for one refunded or erased since it was
 * read, with nothing kept.
 */
async function endCancelled(client: PrismaClient, receiptHash: string, now: number): Promise<number> {
  const at = new Date(now);
  return client.$executeRaw`
    WITH ended AS (
      UPDATE "Licence" SET "refundedAt" = ${at}::timestamp(3)
      WHERE "store" = 'samsung' AND "receiptHash" = ${receiptHash} AND "refundedAt" IS NULL
      RETURNING "receiptHash", "householdId", "coveredTvIdHash"
    )
    INSERT INTO "PaymentIssue" ("kind", "store", "refHash", "householdId", "tvIdHash", "at")
    SELECT ${SAMSUNG_CANCELLED}, 'samsung', "receiptHash", "householdId", "coveredTvIdHash", ${at}::timestamp(3) FROM ended
    ON CONFLICT ("store", "refHash", "kind") DO UPDATE SET
      "householdId" = EXCLUDED."householdId", "tvIdHash" = EXCLUDED."tvIdHash", "at" = EXCLUDED."at"`;
}

/** Reads the licences' invoices again and ends the cancelled ones' licences (see above). */
export async function recheckSamsung(deps: SamsungRecheckDeps): Promise<SamsungRecheck> {
  const { db: client, now } = deps;
  const since = new Date(now - SAMSUNG_RECHECK_MS);
  const rows = await client.$queryRaw<Bought[]>`
    SELECT l."householdId" AS "householdId", l."receiptHash" AS "receiptHash", COALESCE(l."country", t."storeCountry") AS "country"
    FROM "Licence" AS l
    LEFT JOIN "Trial" AS t ON t."tvIdHash" = l."coveredTvIdHash"
    WHERE l."store" = 'samsung' AND l."refundedAt" IS NULL AND l."householdId" IS NOT NULL
      AND l."createdAt" >= ${since}::timestamp(3)
      AND NOT EXISTS (SELECT 1 FROM "PaymentIssue" AS i WHERE i."kind" = ${SAMSUNG_CANCELLED} AND i."store" = 'samsung' AND i."refHash" = l."receiptHash")
    ORDER BY md5(l."id"::text || ${cairoDay(now)}), l."id"
    LIMIT ${deps.max}`;
  let read = 0;
  let cancelled = 0;
  let missing = 0;
  let left = 0;
  // One list a household and country, for all its licences.
  const lists = new Map<string, { readonly householdId: string; readonly country: string; readonly rows: Bought[] }>();
  for (const row of rows) {
    if (row.country === null) {
      missing += 1;
      continue;
    }
    const key = JSON.stringify([row.householdId, row.country]);
    const list = lists.get(key);
    if (list === undefined) lists.set(key, { householdId: row.householdId, country: row.country, rows: [row] });
    else list.rows.push(row);
  }
  if (lists.size === 0) return { read, cancelled, missing, left };
  const samsung = deps.samsung();
  try {
    for (const list of lists.values()) {
      if (deps.stop()) {
        left += list.rows.length;
        continue;
      }
      const byHash = new Map((await samsung.allInvoices(list.householdId, list.country)).map((invoice) => [storeRefHash(invoice.invoiceId), invoice]));
      if (list.rows.some((row) => !byHash.has(row.receiptHash))) {
        for (const { id } of await client.household.findMany({ where: { movedTo: list.householdId }, orderBy: { id: 'asc' }, take: MOVED_LISTS_MAX, select: { id: true } })) {
          for (const invoice of await samsung.allInvoices(id, list.country)) byHash.set(storeRefHash(invoice.invoiceId), invoice);
        }
      }
      for (const row of list.rows) {
        const invoice = byHash.get(row.receiptHash);
        if (invoice === undefined) {
          missing += 1;
          continue;
        }
        read += 1;
        if (invoice.cancelled) cancelled += await endCancelled(client, row.receiptHash, now);
      }
    }
  } finally {
    if (cancelled > 0) await deps.ended(cancelled);
  }
  return { read, cancelled, missing, left };
}
