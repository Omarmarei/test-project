import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { legalDoc, LICENCE_TERMS } from '@lablo/protocol/legal';
import { HOME_FACTS, HOME_HERO, HOME_LICENCE, HOME_NAV, HOME_PARAMS, HOME_QUESTIONS, HOME_TILES, HOME_TILES_LARGE, homeItems } from '../src/home/home-words';
import type { MessageKey } from '../src/phone/catalog';
import { CATALOGS, EN, t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';

/**
 * The new home page's words (RELAY step 89b, docs/design/site-redesign.md "The home page, top to
 * bottom"). Each sentence of a home key is the store listing's (`docs/store/listing-<lang>.md`, its
 * store copy only), the legal text's or `home.meta.*`'s own, in the same language, so the page
 * makes no claim the listings and counsel's text don't. A fact or a tile's title taken from inside a
 * sentence counts, its first letter's case aside. Labels and questions claim nothing and are listed
 * here; step 83a's keys stay as they were. Numbers are placeholders filled from `HOME_PARAMS`
 * (`LICENCE_TERMS`, the site's languages), never typed.
 */

const ROOT = path.join(import.meta.dirname, '..', '..', '..');

/** Labels: words for a link, a button or a heading, which state no fact of their own. */
const LABELS: readonly MessageKey[] = [
  'home.nav.label',
  'home.nav.features',
  'home.nav.licence',
  'home.store.tizen',
  'home.store.webos',
  'home.does.title',
  'home.licence.buy',
  'home.faq.title',
  // The hero picture's `alt` (step 89d): it names what the capture shows.
  'home.hero.alt',
  // A count, whose number is `HOME_PARAMS.langs`; the languages' names are `home.fact.langsLine`, checked.
  'home.fact.langs',
  // The questions: each answer is checked.
  ...HOME_QUESTIONS.map((item) => item.title),
];

/** The landing page's keys from step 83a, before the listings rule: the spec keeps them as they are, and `home.meta.*` is a source. */
const STEP_83A: readonly MessageKey[] = [
  'home.meta.title',
  'home.meta.description',
  'home.tagline',
  'home.howTitle',
  'home.step1',
  'home.step2',
  'home.step3',
  'home.storesTitle',
  'home.storeSoon',
  'home.privacyTitle',
  'home.privacyMore',
];

const HOME_KEYS = (Object.keys(EN) as MessageKey[]).filter((key) => key.startsWith('home.'));
const NEW_KEYS = HOME_KEYS.filter((key) => !STEP_83A.includes(key));
const CHECKED = NEW_KEYS.filter((key) => !LABELS.includes(key));

/** Every key the page draws through home-words.ts. */
const DRAWN: readonly MessageKey[] = [
  ...Object.values(HOME_HERO),
  ...[HOME_FACTS, HOME_TILES_LARGE, HOME_TILES, HOME_QUESTIONS].flatMap((items) => items.flatMap((item) => [item.title, item.text])),
  HOME_LICENCE.title,
  ...HOME_LICENCE.lines,
  HOME_LICENCE.buy,
  ...HOME_NAV.map((link) => link.label),
  'home.nav.label',
  'home.store.tizen',
  'home.store.webos',
  'home.does.title',
];

/** Each listing's two headings, as test/store-listings.test.ts reads them. */
const HEADINGS: Record<Lang, { readonly short: string; readonly long: string; readonly tagline: string }> = {
  en: { short: '## Short description', long: '## Long description', tagline: '## Tagline' },
  ar: { short: '## وصف قصير', long: '## الوصف الكامل', tagline: '## شعار' },
  fr: { short: '## Short description', long: '## Long description', tagline: '## Tagline' },
  es: { short: '## Short description', long: '## Long description', tagline: '## Tagline' },
};

const listing = (lang: Lang): string => readFileSync(path.join(ROOT, 'docs', 'store', `listing-${lang}.md`), 'utf8');

/** A listing's store copy: its short description through its long one (the "Important" note included), and every quoted line. Not the notes for us around them. */
function listingCopy(lang: Lang): string {
  const text = listing(lang);
  const { short, long } = HEADINGS[lang];
  const start = text.indexOf(`${short}`);
  const longAt = text.indexOf(`${long}\n`);
  expect(start, short).toBeGreaterThan(-1);
  expect(longAt, long).toBeGreaterThan(start);
  const end = text.indexOf('\n## ', longAt + long.length);
  const quoted = text.split('\n').filter((line) => line.startsWith('> '));
  return [text.slice(start, end === -1 ? undefined : end), ...quoted].join('\n').replaceAll('**', '');
}

/** The listing's tagline, its quoted line. */
function listingTagline(lang: Lang): string {
  const text = listing(lang);
  const at = text.indexOf(`${HEADINGS[lang].tagline}`);
  expect(at, HEADINGS[lang].tagline).toBeGreaterThan(-1);
  return text.slice(at).split('\n').find((line) => line.startsWith('> '))!.slice(2);
}

/** The terms and the privacy policy in a language: every heading and paragraph. */
function legalText(lang: Lang): string {
  return (['terms', 'privacy'] as const).flatMap((id) => legalDoc(lang, id).sections.flatMap((section) => [section.heading, ...section.paragraphs])).join('\n');
}

const NO_BREAK = new RegExp(`[${String.fromCharCode(0xa0, 0x202f)}]`, 'g');

/** One form for apostrophes, quotes and no-break spaces: the catalogs type ’ “ ” (step 84e2), the listings mostly ' and ". */
const plain = (text: string): string => text.replace(/[’']/g, "'").replace(/[“”"]/g, '"').replace(NO_BREAK, ' ');

/** A message with its placeholders filled from `HOME_PARAMS`, each of which must have a value there. */
function filled(key: MessageKey, lang: Lang): string {
  const message = CATALOGS[lang][key];
  expect(typeof message, `${key} (${lang}) is a plain string`).toBe('string');
  return (message as string).replace(/\{(\w+)\}/g, (whole, name: string) => {
    expect(Object.keys(HOME_PARAMS), `${key} (${lang}): ${whole} has no value in HOME_PARAMS`).toContain(name);
    return String(HOME_PARAMS[name as keyof typeof HOME_PARAMS]);
  });
}

/** A text's sentences, each without its closing full stop. */
const pieces = (text: string): string[] =>
  text
    .split(/(?<=[.!?؟])\s+/)
    .map((piece) => piece.replace(/\.$/, ''))
    .filter((piece) => piece !== '');

/** Whether `piece` is in `source`, its first letter's case aside (a fact taken from inside a sentence starts with a capital). */
function within(piece: string, source: string): boolean {
  const rest = piece.slice(1);
  return source.includes(piece.charAt(0).toLowerCase() + rest) || source.includes(piece.charAt(0).toUpperCase() + rest);
}

describe('the home page’s keys (step 89b)', () => {
  it('are each checked, a listed label, or step 83a’s, and each has its place in home-words.ts', () => {
    for (const key of [...LABELS, ...STEP_83A]) expect(HOME_KEYS, key).toContain(key);
    expect(CHECKED.length).toBeGreaterThan(30);
    for (const key of NEW_KEYS) expect(DRAWN, `${key} is drawn nowhere`).toContain(key);
  });

  it('fill their numbers from LICENCE_TERMS and the site’s languages', () => {
    expect(HOME_PARAMS).toEqual({ weeks: LICENCE_TERMS.trialDays / 7, tvs: LICENCE_TERMS.tvs, days: LICENCE_TERMS.refundDays, langs: LANGS.length });
    expect(Number.isInteger(HOME_PARAMS.weeks), 'the trial is no longer whole weeks: reword the trial’s keys').toBe(true);
  });

  it('type no number but the playlist format’s and the pass’s name, and never say “free”', () => {
    const digits = new RegExp(`[0-9${String.fromCharCode(0x660)}-${String.fromCharCode(0x669)}${String.fromCharCode(0x6f0)}-${String.fromCharCode(0x6f9)}]`);
    for (const lang of LANGS) {
      for (const key of NEW_KEYS) {
        const message = CATALOGS[lang][key] as string;
        expect(message.replace(/M3U|1-year|de 1 año/g, ''), `${key} (${lang})`).not.toMatch(digits);
        expect(message, `${key} (${lang})`).not.toMatch(/\bfree\b|\bgratuit|\bgratis\b|مجان/i);
      }
    }
  });

  it.each(LANGS)('in %s, word each number as its count needs', (lang) => {
    // The counts the keys were written for (Arabic: 4 and 6 take "few", 14 "many"). Another count may need other words.
    const forms = { langs: { ar: 'few' }, weeks: { ar: 'few' }, days: { ar: 'many' }, tvs: { ar: 'few' } } as const;
    for (const [name, form] of Object.entries(forms)) {
      const expected = lang === 'ar' ? form.ar : 'other';
      expect(new Intl.PluralRules(lang).select(HOME_PARAMS[name as keyof typeof forms]), `${name} = ${HOME_PARAMS[name as keyof typeof forms]}: reword the keys that count it`).toBe(expected);
    }
  });

  it.each(LANGS)('in %s, take every sentence from the listing, the legal text or home.meta', (lang) => {
    const source = plain([listingCopy(lang), legalText(lang), t(lang, 'home.meta.title'), t(lang, 'home.meta.description')].join('\n'));
    for (const key of CHECKED) {
      for (const piece of pieces(plain(filled(key, lang)))) expect(within(piece, source), `${key} (${lang}): “${piece}”`).toBe(true);
    }
  });

  it.each(LANGS)('in %s, put the listing’s tagline in the <h1> and home.meta.title’s words in the chip', (lang) => {
    expect(plain(t(lang, 'home.hero.title'))).toBe(plain(listingTagline(lang)));
    expect(within(t(lang, 'home.hero.chip'), t(lang, 'home.meta.title'))).toBe(true);
  });

  it.each(LANGS)('in %s, name the trial’s weeks in the licence’s heading as LICENCE_TERMS counts them', (lang) => {
    // The listings' paid paragraph's title spells the number out: a change to trialDays fails here until it's reworded.
    const words: Readonly<Record<number, Record<Lang, string>>> = { 6: { en: 'Six', ar: 'ستة', fr: 'Six', es: 'Seis' } };
    const word = words[HOME_PARAMS.weeks]?.[lang];
    expect(word, `no word for ${HOME_PARAMS.weeks} weeks: reword home.licence.title and the listings`).toBeDefined();
    expect(t(lang, 'home.licence.title').startsWith(word!)).toBe(true);
  });
});

describe('the home page’s two states', () => {
  it('keep six small tiles and six questions with prices and without, and the TVs’ fact only with prices', () => {
    for (const prices of [true, false]) {
      expect(homeItems(HOME_TILES, prices), `tiles, prices ${prices}`).toHaveLength(6);
      expect(homeItems(HOME_QUESTIONS, prices), `questions, prices ${prices}`).toHaveLength(6);
    }
    expect(homeItems(HOME_FACTS, true).map((item) => item.title)).toEqual(['home.fact.ads', 'home.fact.signup', 'home.fact.langs', 'home.fact.tvs']);
    expect(homeItems(HOME_FACTS, false).map((item) => item.title)).toEqual(['home.fact.ads', 'home.fact.signup', 'home.fact.langs']);
  });

  it('show what speaks of the trial, the licence or sync only with prices', () => {
    const withPrices = [HOME_FACTS, HOME_TILES, HOME_QUESTIONS].flatMap((items) => items.filter((item) => item.withPrices === true).map((item) => item.title));
    expect(withPrices).toEqual(['home.fact.tvs', 'home.tile.sync', 'home.faq.after', 'home.faq.more']);
    expect(HOME_NAV.filter((link) => link.withPrices === true).map((link) => link.section)).toEqual(['licence']);
  });
});
