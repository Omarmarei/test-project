import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LICENCE_TERMS } from '../packages/protocol/src/legal-common';

/**
 * The store listings' paid paragraph (RELAY step 85b). Lablo is a paid app (PLAN-2 §2), so no
 * listing's store copy calls it free, and each of the four holds the trial's weeks, the licence's
 * TVs and the refund's days as the terms state them: `LICENCE_TERMS`, itself pinned to the
 * committed config and to PLAN-2 in legal.test.ts. A change to the trial, the TVs or the refund
 * fails here until the listings follow. Prices never appear: each store shows its own.
 */

const root = join(import.meta.dirname, '..');
const NBSP = String.fromCharCode(0xa0);

/** Each listing's headings, its paid paragraph's bold title, and its words after the numbers. */
const LISTINGS = [
  { file: 'listing-en.md', short: '## Short description', long: '## Long description', title: '**Six weeks to try it all.**', weeks: 'weeks', tvs: 'of your TVs', days: 'days' },
  { file: 'listing-ar.md', short: '## وصف قصير', long: '## الوصف الكامل', title: '**ستة أسابيع لتجربة كل شيء.**', weeks: 'أسابيع', tvs: 'من أجهزة التلفاز', days: 'يوماً' },
  { file: 'listing-fr.md', short: '## Short description', long: '## Long description', title: '**Six semaines pour tout essayer.**', weeks: 'semaines', tvs: 'de vos télés', days: 'jours' },
  { file: 'listing-es.md', short: '## Short description', long: '## Long description', title: '**Seis semanas para probarlo todo.**', weeks: 'semanas', tvs: 'de sus televisores', days: 'días' },
] as const;

/** "Free" in the four languages (French "gratuit(e)(s)", Spanish "gratis" and "gratuito", Arabic مجاني and مجانية). */
const FREE = /\bfree\b|\bgratuit|\bgratis\b|مجان/i;

/** The text a store gets: the short description through the long one, and every quoted line (tagline, what's new). */
function storeCopy(text: string, short: string, long: string): string {
  const start = text.indexOf(short);
  const longAt = text.indexOf(long);
  expect(start, short).toBeGreaterThan(-1);
  expect(longAt, long).toBeGreaterThan(start);
  const end = text.indexOf('\n## ', longAt + long.length);
  const quoted = text.split('\n').filter((line) => line.startsWith('> '));
  return text.slice(start, end === -1 ? undefined : end) + '\n' + quoted.join('\n');
}

/** `n` then a space or a no-break space (French), then `word`. */
function numberThen(n: number, word: string): RegExp {
  return new RegExp(`(^|[^0-9])${n}[ ${NBSP}]${word}`);
}

describe('the store listings (step 85b)', () => {
  it('count the trial in whole weeks', () => {
    expect(LICENCE_TERMS.trialDays % 7, 'reword the listings: the trial is no longer whole weeks').toBe(0);
  });

  for (const listing of LISTINGS) {
    describe(listing.file, () => {
      const text = readFileSync(join(root, 'docs', 'store', listing.file), 'utf8');
      const copy = storeCopy(text, listing.short, listing.long);

      it('never calls Lablo free in its store copy', () => {
        expect(copy).not.toMatch(FREE);
      });

      it('has the paid paragraph once, in the long description, with the trial, the TVs and the refund', () => {
        const lines = copy.split('\n').filter((line) => line.startsWith(listing.title));
        expect(lines).toHaveLength(1);
        const paragraph = lines[0]!;
        expect(paragraph).toMatch(numberThen(LICENCE_TERMS.trialDays / 7, listing.weeks));
        expect(paragraph).toMatch(numberThen(LICENCE_TERMS.tvs, listing.tvs));
        expect(paragraph).toMatch(numberThen(LICENCE_TERMS.refundDays, listing.days));
      });

      it('names no price', () => {
        expect(copy).not.toMatch(/[$€£]\s?[0-9]|[0-9]\s?(USD|CAD|AED|SAR)\b/);
      });
    });
  }
});
