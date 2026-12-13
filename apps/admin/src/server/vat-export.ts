/**
 * The VAT export as a CSV download (RELAY step 94f5; `vatFacts` in `@lablo/web/admin`): a month or a
 * quarter, one line per country, channel, product and currency. It holds no personal data, but it
 * is the accounts' source, so it is a `write`-policy route (a fresh step-up) and each download runs
 * inside `audited`: the `start` row first, then one row naming the period with how many lines it
 * gave and how many of its days had no totals.
 */
import type { MainDb, VatFacts } from '@lablo/web/admin';
import { vatFacts, vatPeriodOf } from '@lablo/web/admin';
import { audited } from './audit';
import { csvCell } from './batch-export';
import type { WriteDeps } from './desk-writes';

/** The audit's action. */
export const VAT_ACTION = 'vat.csv';

/** The CSV's columns. */
export const VAT_COLUMNS = ['period', 'country', 'channel', 'product', 'currency', 'sales', 'gross', 'refunds', 'refunded', 'net', 'usd_gross', 'usd_refunded', 'usd_net'] as const;

/** A number we formatted (a count, or money with two decimals, maybe negative): left as it is, so a spreadsheet reads a negative net as a number. */
const number = (value: string | number | null): string => (value === null ? '' : String(value));

/**
 * The export as CSV (RFC 4180, CRLF lines): an `(all)` line leaves the currency's columns empty, a
 * line in a country, channel and product sold in more than one currency the dollars'. The key's
 * text goes through `csvCell`'s formula guard; the numbers don't need it.
 */
export function vatCsv(facts: Pick<VatFacts, 'period' | 'lines'>): string {
  const rows = facts.lines.map((line) =>
    [
      ...[facts.period.label, line.country, line.channel, line.product, line.currency].map(csvCell),
      ...[line.sales, line.gross, line.refunds, line.refunded, line.net, line.usdGross, line.usdRefunded, line.usdNet].map(number),
    ].join(','),
  );
  return [VAT_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

/** The route's answer: the period the address asks for (`?period=quarter&month=2033-02`), as an attachment, never cached. */
export async function vatResponse(deps: WriteDeps, session: { readonly tokenHash: string }, request: Request, db: MainDb): Promise<Response> {
  const params: Record<string, string> = {};
  for (const [name, value] of new URL(request.url).searchParams) params[name] = value;
  const now = deps.now();
  const period = vatPeriodOf(params, now);
  const csv = await audited<string>(deps.db, { action: VAT_ACTION, target: `vat ${period.label}`, sessionHash: session.tokenHash }, deps.now, async () => {
    const facts = await vatFacts(db, period, now);
    return { outcome: 'ok', after: { lines: facts.lines.length, days: facts.days.stored, missing: facts.days.missing.length }, value: vatCsv(facts) };
  });
  return new Response(csv, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="lablo-vat-${period.label}.csv"`, 'Cache-Control': 'no-store' },
  });
}
