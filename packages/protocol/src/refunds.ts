/**
 * What a buyer who changes their mind is paid back, by the country of the purchase: one table behind
 * the TV's Buy screen, the website's buy page, the code mail and the terms. A country that is not in
 * it has no refund for a change of mind; a fault is another matter, and the line says so.
 *
 * Plain data: this module imports nothing (the TV's licence.js, the website and ./legal-common.ts
 * read it).
 */

export interface RefundRule {
  /** Days from the purchase in which the buyer may ask. */
  readonly days: number;
  /** True when a licence already used on a TV is paid back too. */
  readonly used: boolean;
  /** Days in which the money goes back; null: no number is promised. */
  readonly moneyDays: number | null;
  /** The first day it holds (ISO date, in that country); null: already. */
  readonly from: string | null;
}

export const REFUND_RULES = {
  EG: { days: 14, used: true, moneyDays: 7, from: null },
  QA: { days: 3, used: false, moneyDays: null, from: null },
  SA: { days: 7, used: true, moneyDays: 14, from: '2027-05-26' },
} as const satisfies Readonly<Record<string, RefundRule>>;

/** A rule's first day starts at midnight in Riyadh (UTC+3, no summer time): the one rule with a date is Saudi Arabia's. */
const DAY_STARTS = 'T00:00:00+03:00';

/** The rule a purchase made in `country` at `at` goes by: null where there is none, `'unknown'` without a country. */
export function refundRule(country: string | null, at: number): RefundRule | null | 'unknown' {
  if (country === null) return 'unknown';
  const rules: Readonly<Record<string, RefundRule>> = REFUND_RULES;
  const rule = Object.prototype.hasOwnProperty.call(rules, country) ? rules[country]! : null;
  return rule === null || (rule.from !== null && at < Date.parse(rule.from + DAY_STARTS)) ? null : rule;
}

/**
 * The line a buyer reads: their country's own, `none` (no refund for a change of mind), or `unknown`
 * (the country isn't known, so it points to the terms). Each line is a whole sentence in the TV's
 * and the website's catalogs, with the table's numbers in it (test/buy-words.test.ts reads them).
 */
export type RefundLine = keyof typeof REFUND_RULES | 'none' | 'unknown';

export function refundLine(country: string | null, at: number): RefundLine {
  const rule = refundRule(country, at);
  return rule === 'unknown' ? 'unknown' : rule === null ? 'none' : (country as keyof typeof REFUND_RULES);
}

/**
 * Where the law gives the buyer a warranty they are told of before paying (the terms' Saudi Arabia
 * 7: at least a year), from that day (ISO, at midnight in that country, as a rule's `from`). The
 * TV's box and the website's box say it in a line of their own, with the number in it.
 */
export const WARRANTY_FROM = { SA: '2027-05-26' } as const;

export type WarrantyLine = keyof typeof WARRANTY_FROM;

/** The warranty line for a purchase made in `country` at `at`; null: none (no such law there, not yet, or no country). */
export function warrantyLine(country: string | null, at: number): WarrantyLine | null {
  if (country === null || !Object.prototype.hasOwnProperty.call(WARRANTY_FROM, country)) return null;
  const line = country as WarrantyLine;
  return at < Date.parse(WARRANTY_FROM[line] + DAY_STARTS) ? null : line;
}
