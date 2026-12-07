/**
 * CLDR plural rules for the languages Lablo ships (RELAY steps 12 and 84a1, PLAN 4.3).
 * `Intl.PluralRules` is missing on Chromium 53 (2018 webOS 4), so the rules are written out here,
 * and `test/i18n-cldr.test.ts` checks them against Node's full-ICU `Intl.PluralRules`.
 *
 * - English: `one` (exactly 1, no fraction) and `other`.
 * - Arabic: `zero` (0), `one` (1), `two` (2), `few` (n % 100 in 3..10), `many` (n % 100 in
 *   11..99) and `other` (100–102, 200…, and every fraction).
 * - French: `one` when the whole part is 0 or 1 (0, 1, 1.5), `many` for whole millions
 *   ("1 000 000 de chaînes") and `other`.
 * - Spanish: `one` (exactly 1), `many` for whole millions ("1.000.000 de canales") and `other`.
 *
 * Another language adds its rule to `RULES`, its categories to `PLURAL_CATEGORIES` and its code to
 * `pluralLanguage`.
 */
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

export type PluralLanguage = 'en' | 'ar' | 'fr' | 'es';

/** The categories each language uses, in CLDR order. A catalog's plural messages give each one. */
export const PLURAL_CATEGORIES: Readonly<Record<PluralLanguage, readonly PluralCategory[]>> = {
  en: ['one', 'other'],
  ar: ['zero', 'one', 'two', 'few', 'many', 'other'],
  fr: ['one', 'many', 'other'],
  es: ['one', 'many', 'other'],
};

/** Whether `n` is an integer from `from` to `to`, as CLDR's `n = from..to` reads. */
function inRange(n: number, from: number, to: number): boolean {
  return n % 1 === 0 && n >= from && n <= to;
}

/**
 * French and Spanish `many`: `e = 0 and i != 0 and i % 1000000 = 0 and v = 0`. (A fraction
 * never divides by a million, so `v = 0` needs no test; Lablo never writes a number in compact
 * form, so the `e != 0..5` half of the rule never applies.)
 */
function wholeMillions(n: number): boolean {
  return n !== 0 && n % 1000000 === 0;
}

const RULES: Readonly<Record<PluralLanguage, (n: number) => PluralCategory>> = {
  en: (n) => (n === 1 ? 'one' : 'other'),
  ar: (n) => {
    if (n === 0) return 'zero';
    if (n === 1) return 'one';
    if (n === 2) return 'two';
    const rest = n % 100;
    if (inRange(rest, 3, 10)) return 'few';
    if (inRange(rest, 11, 99)) return 'many';
    return 'other';
  },
  fr: (n) => {
    if (n < 2) return 'one';
    return wholeMillions(n) ? 'many' : 'other';
  },
  es: (n) => {
    if (n === 1) return 'one';
    return wholeMillions(n) ? 'many' : 'other';
  },
};

/**
 * The language of a BCP 47 tag among Lablo's (`ar-SA` → `ar`, `fr_CA` → `fr`), else `en` (the
 * fallback catalog): `arn` or `frr` is another language. (No regex: core's code runs in the TV.)
 */
export function pluralLanguage(locale: string): PluralLanguage {
  const next = locale.charAt(2);
  if (next !== '' && next !== '-' && next !== '_') return 'en';
  const code = locale.slice(0, 2).toLowerCase();
  return code === 'ar' || code === 'fr' || code === 'es' ? code : 'en';
}

/**
 * The plural category of `n` in `language` (a BCP 47 tag; see `pluralLanguage`). Negative
 * numbers use their absolute value, as CLDR's `n` operand does. NaN and infinities fall through
 * every rule to `other` (`Infinity % 100` is NaN).
 */
export function pluralCategory(language: string, n: number): PluralCategory {
  return RULES[pluralLanguage(language)](Math.abs(n));
}
