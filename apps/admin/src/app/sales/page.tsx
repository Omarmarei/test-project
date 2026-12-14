import type { SalesLine } from '@lablo/web/admin';
import { SALES_PERIODS, salesFacts, salesPeriodOf } from '@lablo/web/admin';
import { panelMainDb } from '../../server/desk';
import { requirePageSession } from '../../server/guarded';
import { panelDeps } from '../../server/live';
import { reportSettings } from '../../server/settings';
import { DeskTable } from '../../ui/DeskParts';
import { WORDS } from '../../ui/words';

const words = WORDS.sales;

const lineRow = (label: string, line: SalesLine): string[] => [label, String(line.sales), line.usd, String(line.refunds), line.refundsUsd];

/**
 * Sales and trials (RELAY step 94f4; docs/design/admin-panel.md "### 7. Sales and trials"): a period
 * of Cairo days picked with a plain form (the address carries it), the sales by channel, product and
 * country, each currency's amounts, the refund rate (red above 6%), trials and trial to purchase,
 * orders and gifts, and TVs per code. A page only reads.
 */
export default async function SalesPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageSession();
  const now = Date.now();
  const { weekStart } = await reportSettings(panelDeps().db);
  const period = salesPeriodOf(await searchParams, now, weekStart);
  const facts = await salesFacts(panelMainDb(), period, now);
  const { total } = facts;
  const firstMissing = facts.days.missing[0];
  const lastMissing = facts.days.missing.at(-1);
  return (
    <main className="admin-main">
      <h1>{words.heading}</h1>
      <p>
        <a href="/">{WORDS.desk.back}</a>
      </p>
      <p>{words.help}</p>
      <form method="get" action="/sales" className="admin-filters" data-testid="sales-form">
        <label>
          {words.period}{' '}
          <select name="period" defaultValue={period.kind} data-testid="sales-period">
            {SALES_PERIODS.map((kind) => (
              <option key={kind} value={kind}>
                {WORDS.sales.periodLabel(kind, weekStart)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {words.day} <input type="date" name="day" defaultValue={period.kind === 'range' ? '' : period.from} data-testid="sales-day" />
        </label>
        <label>
          {words.from} <input type="date" name="from" defaultValue={period.from} data-testid="sales-from" />
        </label>
        <label>
          {words.to} <input type="date" name="to" defaultValue={period.to} data-testid="sales-to" />
        </label>
        <button type="submit" data-testid="sales-show">
          {words.show}
        </button>
      </form>
      <p data-testid="sales-shown">{words.shown(period.from, period.to)}</p>
      <p data-testid="sales-days">{words.days(facts.days.stored, facts.days.live.length)}</p>
      {firstMissing === undefined || lastMissing === undefined ? null : <p data-testid="sales-missing">{words.missing(facts.days.missing.length, firstMissing, lastMissing)}</p>}
      <h2>{words.totalHeading}</h2>
      <DeskTable testId="sales-total" columns={words.columns} rows={[lineRow(words.total, total)]} />
      <p className={total.red ? 'admin-warning' : undefined} data-testid="sales-rate" data-red={total.red ? 'yes' : 'no'}>
        {words.rate(total.rate)}
      </p>
      <h2>{words.byChannel}</h2>
      {facts.byChannel.length === 0 ? <p>{words.none}</p> : <DeskTable testId="sales-channels" columns={words.columns} rows={facts.byChannel.map((line) => lineRow(words.channels[line.key] ?? line.key, line))} />}
      <h2>{words.byProduct}</h2>
      {facts.byProduct.length === 0 ? <p>{words.none}</p> : <DeskTable testId="sales-products" columns={words.columns} rows={facts.byProduct.map((line) => lineRow(line.key, line))} />}
      <h2>{words.byCountry}</h2>
      {facts.byCountry.length === 0 ? <p>{words.none}</p> : <DeskTable testId="sales-countries" columns={words.columns} rows={facts.byCountry.map((line) => lineRow(line.key, line))} />}
      <h2>{words.currencyHeading}</h2>
      {facts.currencies.length === 0 ? (
        <p>{words.none}</p>
      ) : (
        <DeskTable testId="sales-currencies" columns={words.currencyColumns} rows={facts.currencies.map((line) => [line.currency, String(line.sales), line.amount, String(line.refunds), line.refunded])} />
      )}
      <h2>{words.trialsHeading}</h2>
      <p data-testid="sales-trials">{words.trials(facts.trials)}</p>
      <p data-testid="sales-converted">{words.converted(facts.trialToPurchase.paid, facts.trialToPurchase.started)}</p>
      <h2>{words.ordersHeading}</h2>
      <p data-testid="sales-orders">{words.orders(facts.orders.orders, facts.orders.gifts)}</p>
      <h2>{words.perCodeHeading}</h2>
      {facts.tvsPerCode.length === 0 ? <p>{words.none}</p> : <DeskTable testId="sales-per-code" columns={words.perCodeColumns} rows={facts.tvsPerCode.map((row) => [String(row.tvs), String(row.codes)])} />}
    </main>
  );
}
