import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LEGAL_FACTS } from '../packages/protocol/src/legal-common';

/**
 * Every number the store papers give with a unit of time or a count of TVs is one of the legal
 * facts (`LEGAL_FACTS`, which the terms and the privacy policy print), or one of the stores' own
 * rules listed below with its reason. So a fact that changes in `legal-common.ts` fails here until
 * the listings, the submission forms and the beta's papers say the same (the legal run's store step).
 */

const root = join(import.meta.dirname, '..');
const dir = join(root, 'docs/store');

type Unit = 'day' | 'week' | 'tv' | 'hour';

/** The units in the four languages of the listings and the beta's invitation. */
const UNITS: readonly (readonly [Unit, string])[] = [
  ['day', 'days?|jours?|d[ií]as?|يومًا|يوما|أيام'],
  ['week', 'weeks?|semaines?|semanas?|أسابيع'],
  ['tv', 'TVs?|télés?|televisores?|أجهزة'],
  ['hour', 'hours?|heures?|horas?|ساعة|ساعات'],
];

/** The facts as each unit can state them. */
function factValues(): Record<Unit, Set<number>> {
  const f = LEGAL_FACTS;
  const day = new Set<number>([
    ...Object.values(f.retention),
    f.reports.idDays,
    f.licence.trialDays,
    f.licence.offlineDays,
    f.licence.removalDays,
    f.buyerMail.codeRetryDays,
    f.buyerMail.unusedKeptDays,
    f.noticeDays,
  ]);
  for (const rule of Object.values(f.refunds)) {
    day.add(rule.days);
    if (rule.moneyDays !== null) day.add(rule.moneyDays);
  }
  return {
    day,
    week: new Set([f.licence.trialDays / 7]),
    tv: new Set([f.licence.oneTvs, f.licence.tvs]),
    hour: new Set([f.buyerMail.lostLinkHours, f.confirmHours, f.room.hours]),
  };
}

/** The stores' own numbers, quoted from their guides in beta.md and the forms: not ours to keep in step. */
const STORE_RULES: readonly { file: string; text: string; why: string }[] = [
  { file: 'beta.md', text: '90 days', why: "Samsung's Beta Test lasts up to 90 days" },
  { file: 'beta.md', text: '180 days', why: "Samsung's Beta Test can be extended to 180 days" },
  { file: 'beta.md', text: '100 TVs', why: "LG's Alpha Test takes up to 100 TVs" },
  { file: 'beta.md', text: '30 days', why: "LG's Alpha Test lasts up to 30 days" },
  { file: 'beta.md', text: '1,000 hours', why: "LG's Developer Mode session" },
  { file: 'beta.md', text: '41 days', why: "LG's Developer Mode session" },
  { file: 'beta.md', text: '3 weeks', why: "LG's QA takes 2 to 3 weeks on average" },
];

interface Found {
  file: string;
  line: number;
  text: string;
  unit: Unit;
  value: number;
}

function numbersIn(file: string, text: string): Found[] {
  const found: Found[] = [];
  text.split('\n').forEach((line, index) => {
    for (const [unit, words] of UNITS) {
      const pattern = new RegExp(`(?<![\\d,.])(\\d{1,3}(?:,\\d{3})*)[\\s\\u00a0]+(?:${words})(?![\\p{L}])`, 'gu');
      for (const match of line.matchAll(pattern)) {
        found.push({ file, line: index + 1, text: match[0], unit, value: Number(match[1]!.replace(/,/g, '')) });
      }
    }
  });
  return found;
}

const files = readdirSync(dir).filter((name) => name.endsWith('.md')).sort();
const all = files.flatMap((file) => numbersIn(file, readFileSync(join(dir, file), 'utf8')));

describe('the numbers in docs/store (legal run, store step)', () => {
  it('finds the facts it checks: the trial, the TVs, the refunds, the backup', () => {
    // A guard against a pattern that silently finds nothing.
    const texts = new Set(all.map((n) => `${n.unit}:${n.value}`));
    const f = LEGAL_FACTS;
    for (const want of [`week:${f.licence.trialDays / 7}`, `tv:${f.licence.tvs}`, `day:${f.refunds.EG.days}`, `day:${f.retention.backup}`]) {
      expect(texts, want).toContain(want);
    }
  });

  it('states every day, week, TV and hour as the legal facts do, or as a store rule listed here', () => {
    const facts = factValues();
    const wrong = all.filter((n) => {
      if (facts[n.unit].has(n.value)) return false;
      return !STORE_RULES.some((rule) => rule.file === n.file && rule.text === n.text);
    });
    expect(wrong.map((n) => `${n.file}:${n.line} "${n.text}"`)).toEqual([]);
  });

  it('lists only store rules that are still in their file', () => {
    for (const rule of STORE_RULES) {
      expect(all.some((n) => n.file === rule.file && n.text === rule.text), `${rule.file}: ${rule.text} (${rule.why})`).toBe(true);
    }
  });

  it('would catch a trial of another length', () => {
    const seeded = numbersIn('listing-en.md', 'Each TV can have the whole of Lablo for 7 weeks, once. A Home licence covers up to 6 TVs.');
    const facts = factValues();
    expect(seeded.filter((n) => !facts[n.unit].has(n.value)).map((n) => n.text)).toEqual(['7 weeks', '6 TVs']);
  });
});
