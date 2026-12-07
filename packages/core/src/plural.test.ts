import { describe, expect, it } from 'vitest';
import { PLURAL_CATEGORIES, pluralCategory, pluralLanguage } from './plural';

// The full sweep against ICU's own rules is in test/i18n-cldr.test.ts (Node's Intl.PluralRules
// is not in core's ES2017 lib). These pin the edges by hand.
describe('pluralCategory', () => {
  it('gives Arabic its six forms, with the edges of few and many', () => {
    const cases: Array<[number, string]> = [
      [0, 'zero'],
      [1, 'one'],
      [2, 'two'],
      [3, 'few'],
      [10, 'few'],
      [11, 'many'],
      [99, 'many'],
      [100, 'other'],
      [101, 'other'],
      [102, 'other'],
      [103, 'few'],
      [110, 'few'],
      [111, 'many'],
      [199, 'many'],
      [200, 'other'],
      [1000, 'other'],
      [1003, 'few'],
      [1011, 'many'],
    ];
    expect(cases.map(([n]) => [n, pluralCategory('ar-SA', n)])).toEqual(cases);
  });

  it('puts every Arabic fraction in other, even between 3 and 99', () => {
    expect([0.5, 1.5, 2.5, 3.5, 10.5, 11.5, 50.25].map((n) => pluralCategory('ar', n))).toEqual(Array(7).fill('other'));
  });

  it('gives English one for exactly 1 only', () => {
    expect([0, 1, 2, 1.5, 11, 21, 101].map((n) => pluralCategory('en-US', n))).toEqual(['other', 'one', 'other', 'other', 'other', 'other', 'other']);
  });

  it('gives French one for a whole part of 0 or 1, and many for whole millions', () => {
    const numbers = [0, 0.5, 1, 1.5, 1.99, 2, 11, 100, 999999, 1000000, 1000000.5, 1000001, 2000000, 3000000000];
    expect(numbers.map((n) => pluralCategory('fr-CA', n))).toEqual([
      'one',
      'one',
      'one',
      'one',
      'one',
      'other',
      'other',
      'other',
      'other',
      'many',
      'other',
      'other',
      'many',
      'many',
    ]);
  });

  it('gives Spanish one for exactly 1, and many for whole millions', () => {
    const numbers = [0, 0.5, 1, 1.5, 2, 21, 1000000, 1000000.5, 1000001, 5000000];
    expect(numbers.map((n) => pluralCategory('es-US', n))).toEqual(['other', 'other', 'one', 'other', 'other', 'other', 'many', 'other', 'other', 'many']);
  });

  it('reads negative numbers by their size, and NaN and infinities as other', () => {
    expect(pluralCategory('ar', -2)).toBe('two');
    expect(pluralCategory('ar', -11)).toBe('many');
    expect(pluralCategory('en', -1)).toBe('one');
    expect(pluralCategory('fr', -1.5)).toBe('one');
    expect(pluralCategory('es', -1000000)).toBe('many');
    for (const language of ['ar', 'fr', 'es']) {
      expect([NaN, Infinity, -Infinity].map((n) => pluralCategory(language, n))).toEqual(['other', 'other', 'other']);
    }
  });

  it('reads the language from the tag’s first subtag, and gives English for any other', () => {
    const tags = ['ar', 'ar-SA', 'AR-ae', 'ar_EG', 'fr', 'fr-CA', 'FR_fr', 'es', 'es-US', 'Es-419', 'en', 'en-XA', 'arn', 'frr', 'est', 'he-IL', 'a', ''];
    expect(tags.map(pluralLanguage)).toEqual(['ar', 'ar', 'ar', 'ar', 'fr', 'fr', 'fr', 'es', 'es', 'es', 'en', 'en', 'en', 'en', 'en', 'en', 'en', 'en']);
  });

  it('lists exactly the categories each rule can return', () => {
    for (const language of ['en', 'ar', 'fr', 'es'] as const) {
      const seen = new Set<string>();
      for (let n = 0; n <= 1000; n += 0.5) seen.add(pluralCategory(language, n));
      for (const n of [1000000, 2000000]) seen.add(pluralCategory(language, n));
      expect([...seen].sort()).toEqual([...PLURAL_CATEGORIES[language]].sort());
    }
  });
});
