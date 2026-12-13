/**
 * The admin panel's VAT export (RELAY step 94f5; docs/design/admin-panel.md "Reports"), read as
 * `lablo_admin` from the daily totals only (`DailyStat`: no personal data, and it outlives an erase):
 * a month or a quarter of Cairo days, one line per country, channel, product and currency, with the
 * sales and their gross, the refunds (on their own days) and what they gave back, the net, and the
 * same in US dollars.
 *
 * Only days the daily job finished (`day.done`) count: today and a day it missed are left out, and
 * the page says which. The dollars are stored by country, channel and product, not by currency
 * (`sales.usd`, `refunds.usd`): they go on the line when those three sold in one currency in the
 * period; when they sold in more, one more line with the currency `(all)` carries only the dollars.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { addDays, cairoDay } from '../src/server/cairo-day';
import { daysOf } from './sales';

export const VAT_PERIODS = ['month', 'quarter'] as const;
export type VatPeriodKind = (typeof VAT_PERIODS)[number];
/** The currency of the line that carries the dollars of a country, channel and product sold in more than one currency. */
export const VAT_ALL = '(all)';

export interface VatPeriod {
  readonly kind: VatPeriodKind;
  /** `2033-03` or `2033-Q1`: the CSV's first column, its file name and the audit's target. */
  readonly label: string;
  /** The first and last Cairo day, both counted. */
  readonly from: string;
  readonly to: string;
}

const MONTH_TEXT = /^([0-9]{4})-(0[1-9]|1[0-2])$/;
type Params = Readonly<Record<string, string | readonly string[] | undefined>>;
const param = (params: Params, name: string): string => {
  const value = params[name];
  return typeof value === 'string' ? value.trim() : '';
};

/** The last day of the month that `first` begins. */
const monthEnd = (first: string): string => addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);

/**
 * The period a page's address asks for at `now`: `period` (month or quarter) and `month` (`YYYY-MM`,
 * a quarter being the one that holds it). With none or a wrong one, the last whole month.
 */
export function vatPeriodOf(params: Params, now: number): VatPeriod {
  const kind = VAT_PERIODS.find((period) => period === param(params, 'period')) ?? 'month';
  const asked = MONTH_TEXT.exec(param(params, 'month'));
  const month = asked === null ? addDays(`${cairoDay(now).slice(0, 7)}-01`, -1).slice(0, 7) : `${asked[1]}-${asked[2]}`;
  if (kind === 'month') return { kind, label: month, from: `${month}-01`, to: monthEnd(`${month}-01`) };
  const year = month.slice(0, 4);
  const quarter = Math.floor((Number(month.slice(5, 7)) - 1) / 3);
  const first = `${year}-${String(quarter * 3 + 1).padStart(2, '0')}-01`;
  const last = `${year}-${String(quarter * 3 + 3).padStart(2, '0')}-01`;
  return { kind, label: `${year}-Q${quarter + 1}`, from: first, to: monthEnd(last) };
}

/** One line of the export. Money is text with two decimals. */
export interface VatLine {
  readonly country: string;
  readonly channel: string;
  readonly product: string;
  readonly currency: string;
  /** Null on an `(all)` line, which carries only the dollars. */
  readonly sales: number | null;
  readonly gross: string | null;
  readonly refunds: number | null;
  readonly refunded: string | null;
  readonly net: string | null;
  /** Null when the country, channel and product sold in more than one currency: their `(all)` line has them. */
  readonly usdGross: string | null;
  readonly usdRefunded: string | null;
  readonly usdNet: string | null;
}

/** A summed `DailyStat` row: the sum is Postgres's numeric as text. */
export interface VatRow {
  readonly metric: string;
  readonly key: string;
  readonly count: number;
  readonly sum: string | null;
}

/** Cents, so sums of money stay exact (`DailyStat.sum` holds two decimals). */
const cents = (sum: string | null): number => (sum === null ? 0 : Math.round(Number(sum) * 100));
const money = (value: number): string => (value / 100).toFixed(2);

interface Amounts {
  sales: number;
  gross: number;
  refunds: number;
  refunded: number;
}

const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The export's lines from the period's summed rows (pure), by country, channel, product, then currency (`(all)` last). */
export function vatFromRows(rows: readonly VatRow[]): VatLine[] {
  const amounts = new Map<string, Amounts>();
  const dollars = new Map<string, { gross: number; refunded: number }>();
  const currencies = new Map<string, Set<string>>();
  for (const row of rows) {
    const [channel = '-', product = '-', country = '-', currency = '-'] = row.key.split('|');
    const triple = `${channel}|${product}|${country}`;
    if (row.metric === 'sales' || row.metric === 'refunds') {
      const key = `${triple}|${currency}`;
      const line = amounts.get(key) ?? { sales: 0, gross: 0, refunds: 0, refunded: 0 };
      if (row.metric === 'sales') {
        line.sales += row.count;
        line.gross += cents(row.sum);
      } else {
        line.refunds += row.count;
        line.refunded += cents(row.sum);
      }
      amounts.set(key, line);
      currencies.set(triple, (currencies.get(triple) ?? new Set<string>()).add(currency));
    }
    if (row.metric === 'sales.usd' || row.metric === 'refunds.usd') {
      const usd = dollars.get(triple) ?? { gross: 0, refunded: 0 };
      if (row.metric === 'sales.usd') usd.gross += cents(row.sum);
      else usd.refunded += cents(row.sum);
      dollars.set(triple, usd);
    }
  }
  const lines: VatLine[] = [];
  const usdOf = (triple: string) => {
    const usd = dollars.get(triple) ?? { gross: 0, refunded: 0 };
    return { usdGross: money(usd.gross), usdRefunded: money(usd.refunded), usdNet: money(usd.gross - usd.refunded) };
  };
  for (const [key, line] of amounts) {
    const [channel = '-', product = '-', country = '-', currency = '-'] = key.split('|');
    const triple = `${channel}|${product}|${country}`;
    const one = currencies.get(triple)?.size === 1;
    lines.push({
      country,
      channel,
      product,
      currency,
      sales: line.sales,
      gross: money(line.gross),
      refunds: line.refunds,
      refunded: money(line.refunded),
      net: money(line.gross - line.refunded),
      ...(one ? usdOf(triple) : { usdGross: null, usdRefunded: null, usdNet: null }),
    });
  }
  for (const triple of dollars.keys()) {
    if (currencies.get(triple)?.size === 1) continue;
    const [channel = '-', product = '-', country = '-'] = triple.split('|');
    lines.push({ country, channel, product, currency: VAT_ALL, sales: null, gross: null, refunds: null, refunded: null, net: null, ...usdOf(triple) });
  }
  return lines.sort(
    (a, b) =>
      order(a.country, b.country) ||
      order(a.channel, b.channel) ||
      order(a.product, b.product) ||
      Number(a.currency === VAT_ALL) - Number(b.currency === VAT_ALL) ||
      order(a.currency, b.currency),
  );
}

export interface VatFacts {
  readonly period: VatPeriod;
  readonly today: string;
  /** The period's days with totals, those before today with none (a run missed them), and today and the days after it. */
  readonly days: { readonly stored: number; readonly missing: readonly string[]; readonly toCome: number };
  readonly lines: readonly VatLine[];
}

/** The money metrics the export sums. */
const VAT_METRICS = ['sales', 'refunds', 'sales.usd', 'refunds.usd'] as const;

/** The VAT export of `period` at `now`, from the days the daily job finished. */
export async function vatFacts(client: PrismaClient, period: VatPeriod, now: number): Promise<VatFacts> {
  const today = cairoDay(now);
  const days = daysOf(period.from, period.to);
  const done = (
    await client.$queryRaw<{ day: string }[]>`
      SELECT to_char("day", 'YYYY-MM-DD') AS day FROM "DailyStat" WHERE "metric" = 'day.done' AND "day" >= ${period.from}::date AND "day" <= ${period.to}::date AND "day" < ${today}::date ORDER BY 1`
  ).map((row) => row.day);
  const doneSet = new Set(done);
  const rows =
    done.length === 0
      ? []
      : await client.$queryRaw<VatRow[]>`
          SELECT "metric", "key", sum("count")::int AS count, sum("sum")::text AS sum FROM "DailyStat"
          WHERE "day" IN (${Prisma.join(done.map((day) => Prisma.sql`${day}::date`))}) AND "metric" IN (${Prisma.join([...VAT_METRICS])}) GROUP BY 1, 2`;
  return {
    period,
    today,
    days: { stored: done.length, missing: days.filter((day) => day < today && !doneSet.has(day)), toCome: days.filter((day) => day >= today).length },
    lines: vatFromRows(rows),
  };
}
