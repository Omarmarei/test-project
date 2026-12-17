// The ten key points a TV shows before "I agree": the same ten in four languages, each number a fact's, and what each country reads.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalFacts, LegalKeyTexts } from './legal-common';
import { LEGAL_FACTS, LIABILITY_USD, keyPoints } from './legal-common';
import { arabicKeys } from './legal-key-ar';
import { englishKeys } from './legal-key-en';
import { spanishKeys } from './legal-key-es';
import { frenchKeys } from './legal-key-fr';
import { ABROAD_COUNTRIES, ABROAD_VERSION, AGREEMENT_VERSIONS, POLICY_VERSION, TERMS_NOTICE_DAYS, TERMS_VERSION } from './legal-version';
import { REFUND_RULES } from './refunds';

const WRITERS: ReadonlyArray<readonly [string, LegalKeyTexts]> = [
  ['en', englishKeys],
  ['ar', arabicKeys],
  ['fr', frenchKeys],
  ['es', spanishKeys],
];
const ARABIC = /[\u0600-\u06ff]/;

/** Every number of a text, in the order it holds them. */
const numbers = (text: string): string[] => text.match(/\d+/g) ?? [];
const whole = (write: LegalKeyTexts, facts: LegalFacts, country: string | null): string =>
  keyPoints(write(facts), country)
    .map((point) => [point.text].concat(point.lines).join(' '))
    .join('\n');

describe('the key points', () => {
  it('are ten in every language, none empty once drawn, and Arabic is written in Arabic', () => {
    for (const [lang, write] of WRITERS) {
      const points = keyPoints(write(LEGAL_FACTS), null);
      expect(points.length, lang).toBe(10);
      points.forEach((point, n) => {
        expect(point.text.length, `${lang} ${n + 1}`).toBeGreaterThan(10);
        expect(ARABIC.test(point.text), `${lang} ${n + 1}`).toBe(lang === 'ar');
      });
    }
  });

  it("say the facts' numbers, and no number that is not one", () => {
    // Numbers that no text holds by itself.
    const facts: LegalFacts = {
      ...LEGAL_FACTS,
      licence: { ...LEGAL_FACTS.licence, oneTvs: 13, tvs: 17, trialDays: 19, offlineDays: 23 },
      refunds: { EG: { days: 29, moneyDays: 7 }, QA: { days: 31, moneyDays: null }, SA: { days: 37, moneyDays: 14 } },
      liabilityUsd: 41,
    };
    for (const [lang, write] of WRITERS) {
      const found = numbers(whole(write, facts, null)).filter((n) => n !== '7' && n !== '26' && n !== '2027');
      // (Arabic says "one Device" in words.)
      expect(found, lang).toEqual((lang === 'ar' ? [19, 17, 23, 29, 31, 37, 41] : [19, 13, 17, 23, 29, 31, 37, 41]).map(String));
    }
    expect(LEGAL_FACTS.licence.oneTvs).toBe(1);
    expect(LIABILITY_USD).toBe(50);
  });

  it("gives Saudi Arabia's first day as the refund table does", () => {
    expect(REFUND_RULES.SA.from).toBe('2027-05-26');
    const days = { en: '26 May 2027', ar: '26 مايو 2027', fr: '26\u00a0mai 2027', es: '26 de mayo de 2027' } as const;
    for (const [lang, write] of WRITERS) expect(write(LEGAL_FACTS).refunds.SA, lang).toContain(days[lang as keyof typeof days]);
  });

  it("show a country its own refund line and law, and everything where the country isn't known", () => {
    for (const [lang, write] of WRITERS) {
      const keys = write(LEGAL_FACTS);
      const { refunds, law } = keys;
      const of = (country: string | null): readonly [readonly string[], string] => {
        const points = keyPoints(keys, country);
        return [points[5]!.lines, points[8]!.text];
      };
      expect(of('EG'), lang).toEqual([[refunds.EG], law.egypt]);
      expect(of('QA'), lang).toEqual([[refunds.QA], law.egypt]);
      expect(of('SA'), lang).toEqual([[refunds.SA, refunds.none], law.saudiAlone]);
      expect(of('AE'), lang).toEqual([[refunds.none], law.egypt]);
      expect(of('US'), lang).toEqual([[refunds.none], `${law.egypt} ${law.california}`]);
      expect(of(null), lang).toEqual([[refunds.EG, refunds.QA, refunds.SA, refunds.none], `${law.egypt} ${law.saudi} ${law.california}`]);
      // Nowhere else does a point depend on the country.
      const rest = (country: string | null): string[] => keyPoints(keys, country).filter((_, n) => n !== 5 && n !== 8).map((p) => p.text + p.lines.join(''));
      expect(rest('SA')).toEqual(rest(null));
    }
  });

  it('write French with no-break spaces', () => {
    const text = whole(frenchKeys, LEGAL_FACTS, null);
    expect(text).not.toMatch(/ :/);
    expect(text).not.toMatch(/\d (jours|Appareil)/);
  });

  it('import only the types (the TV takes each with its language)', () => {
    for (const [lang] of WRITERS) {
      const lines = readFileSync(new URL(`./legal-key-${lang}.ts`, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => /^\s*(import|export)\s.*\sfrom\s/.test(line));
      expect(lines, lang).toEqual(["import type { LegalFacts, LegalKeys } from './legal-common';"]);
    }
  });
});

describe('the versions', () => {
  it('are days, and the change notice is the 30 days that the terms give', () => {
    for (const day of [TERMS_VERSION, POLICY_VERSION, ABROAD_VERSION]) {
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    }
    // The server keeps a yes to a listed version only: today's is the last of its list, each listed once.
    expect(AGREEMENT_VERSIONS.terms.at(-1)).toBe(TERMS_VERSION);
    expect(AGREEMENT_VERSIONS.abroad.at(-1)).toBe(ABROAD_VERSION);
    for (const list of Object.values(AGREEMENT_VERSIONS)) expect([...new Set(list)].sort()).toEqual(list);
    expect(AGREEMENT_VERSIONS.terms).toContain('2026-12-16');
    expect(AGREEMENT_VERSIONS.abroad).toContain('2026-12-16');
    expect(TERMS_NOTICE_DAYS).toBe(30);
    expect(ABROAD_COUNTRIES).toEqual(['EG', 'OM']);
  });
});
