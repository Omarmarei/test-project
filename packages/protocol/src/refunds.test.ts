import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REFUND_RULES, WARRANTY_FROM, refundLine, refundRule, warrantyLine } from './refunds';

const NOW = Date.UTC(2026, 11, 17);
/** Midnight in Riyadh on 26 May 2027. */
const SAUDI_START = Date.UTC(2027, 4, 25, 21);

describe('the refund by country', () => {
  it('gives Egypt 14 days, used or not, the money in 7', () => {
    expect(refundRule('EG', NOW)).toEqual({ days: 14, used: true, moneyDays: 7, from: null });
    expect(refundLine('EG', NOW)).toBe('EG');
  });

  it('gives Qatar 3 days, for a licence not used', () => {
    expect(refundRule('QA', NOW)).toEqual({ days: 3, used: false, moneyDays: null, from: null });
    expect(refundLine('QA', NOW)).toBe('QA');
  });

  it("gives Saudi Arabia 7 days from 26 May 2027, by Riyadh's day", () => {
    expect(refundRule('SA', SAUDI_START - 1)).toBeNull();
    expect(refundRule('SA', SAUDI_START)).toEqual({ days: 7, used: true, moneyDays: 14, from: '2027-05-26' });
    expect(refundLine('SA', SAUDI_START - 1)).toBe('none');
    expect(refundLine('SA', SAUDI_START)).toBe('SA');
  });

  it('gives no rule elsewhere, and says when the country is not known', () => {
    for (const country of ['US', 'AE', 'ZZ', 'constructor']) expect(refundRule(country, NOW), country).toBeNull();
    expect(refundLine('US', NOW)).toBe('none');
    expect(refundRule(null, NOW)).toBe('unknown');
    expect(refundLine(null, NOW)).toBe('unknown');
  });

  it('promises a number of days for the money wherever a used licence is paid back', () => {
    for (const [country, rule] of Object.entries(REFUND_RULES)) if (rule.used) expect(rule.moneyDays, country).toBeGreaterThan(0);
  });

  it("tells of Saudi Arabia's warranty from the day its 7 days start, by Riyadh's day; nowhere else, and not without a country", () => {
    expect(WARRANTY_FROM).toEqual({ SA: REFUND_RULES.SA.from });
    expect(warrantyLine('SA', SAUDI_START - 1)).toBeNull();
    expect(warrantyLine('SA', SAUDI_START)).toBe('SA');
    expect(warrantyLine('SA', SAUDI_START + 400 * 86_400_000)).toBe('SA');
    for (const country of ['EG', 'QA', 'AE', 'US', 'constructor', 'toString', null]) expect(warrantyLine(country, SAUDI_START), String(country)).toBeNull();
  });

  it('imports nothing', () => {
    expect(readFileSync(new URL('./refunds.ts', import.meta.url), 'utf8')).not.toMatch(/^import /m);
  });
});
