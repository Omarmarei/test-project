/**
 * The admin panel's sales and trials page (RELAY step 94f4; docs/design/admin-panel.md "### 7. Sales
 * and trials"), read as `lablo_admin`, over a period of Cairo days (a day, a Sunday week, a month, or
 * from one day to another):
 *
 * - **Sales** by channel, product and country: the count, the US dollars, and each currency's amount;
 *   the refunds the same, on their own days; the refund rate (refunds over sales in the period, red
 *   above `REFUND_RED_RATE`). Chargebacks aren't apart: no pingback stores a refund's reason, so one
 *   rate covers both.
 * - **Trials:** the TVs first seen (review line 4: with no lock rule, every TV is exempt, so a trial
 *   is a new TV), and **trial to purchase**: of the TVs first seen in the period, those that hold a
 *   paid licence now (review line 5: Samsung, Paymentwall, or a voucher whose code a paid website
 *   order made; batch codes never).
 * - **Orders and gifts:** the website orders paid, and how many were gifts.
 * - **TVs per code:** how many codes holding a paid licence have 1, 2, ... TVs now.
 *
 * Past days come from the daily totals (`DailyStat`); today, and a day of the last `STATS_BACK_DAYS`
 * the job hasn't written yet (yesterday before its morning run), are read live with the same SQL
 * (`liveRows`). An older day with no totals is counted as missing. Trial to purchase and TVs per code
 * are read live: they are about now.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { addDays, cairoDay, cairoDayStart, weekOf } from '../src/server/cairo-day';
import type { StatRow } from '../src/server/daily-stats';
import { LIVE_METRICS, liveRows, STATS_BACK_DAYS } from '../src/server/daily-stats';

/** The refund rate is red above this (spec §7: 6%). */
export const REFUND_RED_RATE = 0.06;
/** The longest from-to period, in days. */
export const SALES_RANGE_MAX_DAYS = 366;
export const SALES_PERIODS = ['day', 'week', 'month', 'range'] as const;
export type SalesPeriodKind = (typeof SALES_PERIODS)[number];

export interface SalesPeriod {
  readonly kind: SalesPeriodKind;
  /** The first and last Cairo day, both counted. */
  readonly from: string;
  readonly to: string;
}

const DAY_TEXT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
type Params = Readonly<Record<string, string | readonly string[] | undefined>>;
const param = (params: Params, name: string): string => {
  const value = params[name];
  return typeof value === 'string' ? value.trim() : '';
};

/** `text` if it is a real day, else null. */
function dayOf(text: string): string | null {
  if (!DAY_TEXT.test(text)) return null;
  try {
    addDays(text, 0);
    return text;
  } catch {
    return null;
  }
}

/** The days from `from` to `to`, both counted. */
export function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * The period a page's address asks for at `now`; this week when it asks for none or a wrong one.
 * A week starts on `weekStart` (0 Sunday … 6 Saturday; the panel's settings, step 94h5b). The days
 * stay Cairo days: the daily totals are stored by Cairo day.
 */
export function salesPeriodOf(params: Params, now: number, weekStart = 0): SalesPeriod {
  const today = cairoDay(now);
  const kind = SALES_PERIODS.find((period) => period === param(params, 'period')) ?? 'week';
  const day = dayOf(param(params, 'day')) ?? today;
  if (kind === 'day') return { kind, from: day, to: day };
  if (kind === 'month') {
    const first = `${day.slice(0, 7)}-01`;
    return { kind, from: first, to: addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1) };
  }
  if (kind === 'range') {
    const from = dayOf(param(params, 'from'));
    const to = dayOf(param(params, 'to'));
    if (from !== null && to !== null && from <= to && to <= addDays(from, SALES_RANGE_MAX_DAYS - 1)) return { kind, from, to };
  }
  const first = weekOf(kind === 'week' ? day : today, weekStart);
  return { kind: 'week', from: first, to: addDays(first, 6) };
}

/** One line of sales: a channel, a product, a country or the whole. */
export interface SalesLine {
  readonly key: string;
  readonly sales: number;
  readonly refunds: number;
  /** US dollars, as text with two decimals. */
  readonly usd: string;
  readonly refundsUsd: string;
}

export interface CurrencyLine {
  readonly currency: string;
  readonly sales: number;
  readonly amount: string;
  readonly refunds: number;
  readonly refunded: string;
}

export interface SalesFacts {
  readonly period: SalesPeriod;
  readonly today: string;
  /** The period's days from the totals, read live, and with no totals (before the totals began, or a run missed them). */
  readonly days: { readonly stored: number; readonly live: readonly string[]; readonly missing: readonly string[] };
  readonly total: SalesLine & { readonly rate: number | null; readonly red: boolean };
  readonly byChannel: readonly SalesLine[];
  readonly byProduct: readonly SalesLine[];
  readonly byCountry: readonly SalesLine[];
  readonly currencies: readonly CurrencyLine[];
  readonly trials: number;
  readonly trialToPurchase: { readonly started: number; readonly paid: number };
  readonly orders: { readonly orders: number; readonly gifts: number };
  /** Codes holding a paid licence, by their TVs now. */
  readonly tvsPerCode: readonly { readonly tvs: number; readonly codes: number }[];
}

/** ISO 4217's currencies with three decimals (KWD, BHD and OMR sell in the GCC); every other one prints two. */
const THREE_DECIMALS: ReadonlySet<string> = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

/** Thousandths, so sums of money stay exact (`DailyStat.sum` holds three decimals, step 94f6). */
export const mills = (sum: string | null): number => (sum === null ? 0 : Math.round(Number(sum) * 1000));

/** A sum in thousandths as text in its currency's decimals: three for KWD, BHD, OMR…, else two (US dollars too). */
export function moneyIn(currency: string, value: number): string {
  const places = THREE_DECIMALS.has(currency) ? 3 : 2;
  const units = Math.round(Math.abs(value) / (places === 3 ? 1 : 10));
  const whole = 10 ** places;
  return `${value < 0 && units > 0 ? '-' : ''}${Math.floor(units / whole)}.${String(units % whole).padStart(places, '0')}`;
}

const dollars = (value: number): string => moneyIn('USD', value);

type Tally = { sales: number; refunds: number; usd: number; refundsUsd: number };
const tallyLine = (key: string, tally: Tally): SalesLine => ({ key, sales: tally.sales, refunds: tally.refunds, usd: dollars(tally.usd), refundsUsd: dollars(tally.refundsUsd) });

/** The facts from the period's rows (pure): the stored and the live ones together. */
export function salesFromRows(rows: readonly StatRow[]): Pick<SalesFacts, 'total' | 'byChannel' | 'byProduct' | 'byCountry' | 'currencies' | 'trials' | 'orders'> {
  const tallies = { channel: new Map<string, Tally>(), product: new Map<string, Tally>(), country: new Map<string, Tally>() };
  const total: Tally = { sales: 0, refunds: 0, usd: 0, refundsUsd: 0 };
  const currencies = new Map<string, { sales: number; amount: number; refunds: number; refunded: number }>();
  let trials = 0;
  let orders = 0;
  let gifts = 0;
  for (const row of rows) {
    if (row.metric === 'trials') trials += row.count;
    if (row.metric === 'orders') {
      orders += row.count;
      if (row.key === 'gift') gifts += row.count;
    }
    const parts = row.key.split('|');
    if (row.metric === 'sales.usd' || row.metric === 'refunds.usd') {
      const refund = row.metric === 'refunds.usd';
      const add = (tally: Tally): void => {
        if (refund) {
          tally.refunds += row.count;
          tally.refundsUsd += mills(row.sum);
        } else {
          tally.sales += row.count;
          tally.usd += mills(row.sum);
        }
      };
      add(total);
      const [channel = '-', product = '-', country = '-'] = parts;
      for (const [map, key] of [
        [tallies.channel, channel],
        [tallies.product, product],
        [tallies.country, country],
      ] as const) {
        const tally = map.get(key) ?? { sales: 0, refunds: 0, usd: 0, refundsUsd: 0 };
        add(tally);
        map.set(key, tally);
      }
    }
    if (row.metric === 'sales' || row.metric === 'refunds') {
      const currency = parts[3] ?? '-';
      const line = currencies.get(currency) ?? { sales: 0, amount: 0, refunds: 0, refunded: 0 };
      if (row.metric === 'sales') {
        line.sales += row.count;
        line.amount += mills(row.sum);
      } else {
        line.refunds += row.count;
        line.refunded += mills(row.sum);
      }
      currencies.set(currency, line);
    }
  }
  const lines = (map: Map<string, Tally>): SalesLine[] =>
    [...map]
      .sort(([a, x], [b, y]) => y.sales - x.sales || (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, tally]) => tallyLine(key, tally));
  const rate = total.sales === 0 ? null : total.refunds / total.sales;
  return {
    total: { ...tallyLine('', total), rate, red: rate !== null && rate > REFUND_RED_RATE },
    byChannel: lines(tallies.channel),
    byProduct: lines(tallies.product),
    byCountry: lines(tallies.country),
    currencies: [...currencies]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([currency, line]) => ({ currency, sales: line.sales, amount: moneyIn(currency, line.amount), refunds: line.refunds, refunded: moneyIn(currency, line.refunded) })),
    trials,
    orders: { orders, gifts },
  };
}

/** A licence that counts as paid (review line 5) for the owner `owner` matches, not refunded and counting at `at`. */
function paidLicence(owner: Prisma.Sql, at: Date): Prisma.Sql {
  return Prisma.sql`EXISTS (SELECT 1 FROM "Licence" AS l WHERE ${owner} AND l."refundedAt" IS NULL AND (l."until" IS NULL OR l."until" > ${at}::timestamp(3))
    AND (l."store" IN ('samsung', 'paymentwall') OR (l."store" = 'voucher' AND EXISTS (SELECT 1 FROM "WebOrder" AS o WHERE o."codeHash" = l."voucherHash" AND o."paidAt" IS NOT NULL))))`;
}

/** The sales facts of `period` at `now`. */
export async function salesFacts(client: PrismaClient, period: SalesPeriod, now: number): Promise<SalesFacts> {
  const today = cairoDay(now);
  const days = daysOf(period.from, period.to < today ? period.to : today);
  const done = new Set(
    (
      await client.$queryRaw<{ day: string }[]>`
        SELECT to_char("day", 'YYYY-MM-DD') AS day FROM "DailyStat" WHERE "metric" = 'day.done' AND "day" >= ${period.from}::date AND "day" <= ${period.to}::date AND "day" < ${today}::date`
    ).map((row) => row.day),
  );
  const recent = addDays(today, -STATS_BACK_DAYS);
  const live = days.filter((day) => day === today || (!done.has(day) && day >= recent));
  const missing = days.filter((day) => day !== today && !done.has(day) && day < recent);
  const rows: StatRow[] = [];
  if (done.size > 0) {
    const stored = await client.$queryRaw<StatRow[]>`
      SELECT "metric", "key", "count", "sum"::text AS sum FROM "DailyStat"
      WHERE "day" IN (${Prisma.join([...done].map((day) => Prisma.sql`${day}::date`))}) AND "metric" IN (${Prisma.join([...LIVE_METRICS])})`;
    rows.push(...stored);
  }
  for (const day of live) rows.push(...(await liveRows(client, new Date(cairoDayStart(day)), new Date(cairoDayStart(addDays(day, 1))))));

  const from = new Date(cairoDayStart(period.from));
  const to = new Date(cairoDayStart(addDays(period.to, 1)));
  const at = new Date(now);
  const [converted] = await client.$queryRaw<{ started: number; paid: number }[]>`
    SELECT count(*)::int AS started, (count(*) FILTER (WHERE ${paidLicence(Prisma.sql`(l."tvIdHash" = t."tvIdHash" OR l."householdId" = (SELECT s."householdId" FROM "Seat" AS s WHERE s."tvIdHash" = t."tvIdHash"))`, at)}))::int AS paid
    FROM "Trial" AS t WHERE t."firstSeen" >= ${from}::timestamp(3) AND t."firstSeen" < ${to}::timestamp(3)`;
  const tvsPerCode = await client.$queryRaw<{ tvs: number; codes: number }[]>`
    SELECT q.tvs, count(*)::int AS codes FROM (
      SELECT (SELECT count(*) FROM "Seat" AS s WHERE s."householdId" = h."id")::int AS tvs FROM "Household" AS h WHERE ${paidLicence(Prisma.sql`l."householdId" = h."id"`, at)}
    ) AS q GROUP BY q.tvs ORDER BY q.tvs`;
  return {
    period,
    today,
    days: { stored: done.size, live, missing },
    ...salesFromRows(rows),
    trialToPurchase: { started: converted?.started ?? 0, paid: converted?.paid ?? 0 },
    tvsPerCode,
  };
}
