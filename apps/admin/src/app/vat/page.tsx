import type { VatLine } from '@lablo/web/admin';
import { VAT_PERIODS, vatFacts, vatPeriodOf } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { DeskTable } from '../../ui/DeskParts';
import { WORDS } from '../../ui/words';

const words = WORDS.vat;

const text = (value: string | number | null): string => (value === null ? '' : String(value));
const lineRow = (line: VatLine): string[] =>
  [line.country, line.channel, line.product, line.currency, line.sales, line.gross, line.refunds, line.refunded, line.net, line.usdGross, line.usdRefunded, line.usdNet].map(text);

/**
 * The VAT export (RELAY step 94f5; docs/design/admin-panel.md "Reports"): a month or a quarter of
 * Cairo days picked with a plain form (the address carries it), its lines previewed, and a plain
 * link to the CSV (`/vat/csv`, a `write` route: a step-up, and the download is audited). The page
 * only reads, from the daily totals.
 */
export default async function VatPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageSession();
  const now = Date.now();
  const period = vatPeriodOf(await searchParams, now);
  const facts = await vatFacts(panelMainDb(), period, now);
  const month = period.from.slice(0, 7);
  const firstMissing = facts.days.missing[0];
  const lastMissing = facts.days.missing.at(-1);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <form method="get" action="/vat" className="admin-filters" data-testid="vat-form">
        <label>
          {words.period}{' '}
          <select name="period" defaultValue={period.kind} data-testid="vat-period">
            {VAT_PERIODS.map((kind) => (
              <option key={kind} value={kind}>
                {words.periods[kind]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {words.month} <input type="month" name="month" defaultValue={month} data-testid="vat-month" />
        </label>
        <button type="submit" data-testid="vat-show">
          {words.show}
        </button>
      </form>
      <p data-testid="vat-shown">{words.shown(period.label, period.from, period.to)}</p>
      <p data-testid="vat-days">{words.days(facts.days.stored)}</p>
      {firstMissing === undefined || lastMissing === undefined ? null : <p data-testid="vat-missing">{words.missing(facts.days.missing.length, firstMissing, lastMissing)}</p>}
      {facts.days.toCome === 0 ? null : <p data-testid="vat-to-come">{words.toCome(facts.days.toCome)}</p>}
      {facts.lines.length === 0 ? <p data-testid="vat-none">{words.none}</p> : <DeskTable testId="vat-lines" columns={words.columns} rows={facts.lines.map(lineRow)} />}
      <p>
        <a href={`/vat/csv?period=${period.kind}&month=${month}`} download data-testid="vat-csv">
          {words.csv}
        </a>
      </p>
    </main>
  );
}
