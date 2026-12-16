/**
 * The daily job's re-read of Samsung's invoices (RELAY step 94f6c; admin review line 14, leg 530).
 * Samsung tells nobody when it cancels (refunds) a sale, so each run reads again, through
 * `SamsungCheckout`, the household lists that hold the Samsung licences bought in the last
 * `SAMSUNG_RECHECK_MS`, and keeps each cancelled one as a `PaymentIssue` of kind
 * `samsung_cancelled`: the admin panel's home lists it to refund (step 94f3). Nothing else
 * changes: the licence stays until the panel refunds it.
 *
 * - **What it reads:** at most `max` licences a run, still unrefunded, with no issue kept for their
 *   payment yet (one issue a payment: `PaymentIssue`'s unique key), in an order that changes each
 *   Cairo day, so that past `max` licences every one is still read on some days. Their household's
 *   list is read once for all of them (`allInvoices`, every page), in the store country they were
 *   bought in (`Licence.country`, Samsung's since step 98c2; an older row without one takes the
 *   country its TV last said, `Trial.storeCountry`). The licence keeps the invoice id's hash only,
 *   matched against each invoice's.
 * - **What it doesn't:** a licence with no such country, or whose invoice its list doesn't hold, is
 *   counted as missing. No list is read after `stop()` says the run is out of time
 *   (counted as left), and with no licence to read Samsung isn't asked at all, not even for its
 *   setup.
 * - **A failure** (Samsung's, or its setup's) ends the re-read: the issues already kept stay, and
 *   the next run reads the rest.
 */
import type { PrismaClient } from '../generated/prisma/client';
import { cairoDay } from './cairo-day';
import type { SamsungCheckout } from './stores/samsung-dpi';
import { storeRefHash } from './stores/products';

/** How far back the licences are read again: 120 days, as long as a card payment can be disputed (step 98c2). */
export const SAMSUNG_RECHECK_MS = 120 * 86_400_000;

/** The issue's kind (the panel's `red-samsung-cancelled`). */
export const SAMSUNG_CANCELLED = 'samsung_cancelled';

/** What a run's re-read did (a type, not an interface: `JobRun.counts` takes it as JSON). */
export type SamsungRecheck = {
  /** Licences whose invoice was read in their household's list. */
  readonly read: number;
  /** Of those, the cancelled ones newly kept as issues. */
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
}

interface Bought {
  readonly householdId: string;
  readonly receiptHash: string;
  readonly tvIdHash: string | null;
  readonly country: string | null;
}

/** The push when a run keeps new cancellations: kinds and counts only. */
export function cancelledText(count: number): string {
  return `Lablo payment issue: ${count} Samsung ${count === 1 ? 'sale' : 'sales'} cancelled at Samsung. Refund ${count === 1 ? 'it' : 'them'} from the panel's home.`;
}

/** Reads the licences' invoices again and keeps the cancelled ones (see above). */
export async function recheckSamsung(deps: SamsungRecheckDeps): Promise<SamsungRecheck> {
  const { db: client, now } = deps;
  const since = new Date(now - SAMSUNG_RECHECK_MS);
  const rows = await client.$queryRaw<Bought[]>`
    SELECT l."householdId" AS "householdId", l."receiptHash" AS "receiptHash", l."coveredTvIdHash" AS "tvIdHash", COALESCE(l."country", t."storeCountry") AS "country"
    FROM "Licence" AS l
    LEFT JOIN "Trial" AS t ON t."tvIdHash" = l."coveredTvIdHash"
    WHERE l."store" = 'samsung' AND l."refundedAt" IS NULL AND l."householdId" IS NOT NULL
      AND l."createdAt" >= ${since}::timestamp(3)
      AND NOT EXISTS (SELECT 1 FROM "PaymentIssue" AS i WHERE i."store" = 'samsung' AND i."refHash" = l."receiptHash")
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
  for (const list of lists.values()) {
    if (deps.stop()) {
      left += list.rows.length;
      continue;
    }
    const invoices = await samsung.allInvoices(list.householdId, list.country);
    const byHash = new Map(invoices.map((invoice) => [storeRefHash(invoice.invoiceId), invoice]));
    for (const row of list.rows) {
      const invoice = byHash.get(row.receiptHash);
      if (invoice === undefined) {
        missing += 1;
        continue;
      }
      read += 1;
      if (!invoice.cancelled) continue;
      const made = await client.paymentIssue.createMany({
        data: [{ kind: SAMSUNG_CANCELLED, store: 'samsung', refHash: row.receiptHash, householdId: row.householdId, tvIdHash: row.tvIdHash, at: new Date(now) }],
        skipDuplicates: true,
      });
      cancelled += made.count;
    }
  }
  return { read, cancelled, missing, left };
}
