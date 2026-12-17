import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LICENCE_TERMS } from '../packages/protocol/src/legal-common';
import { appI18n } from '../apps/tv/src/i18n';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN_TIPS } from '../apps/tv/src/i18n/en-tips';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { openTips } from '../apps/tv/src/tips/tips';
import type { WhatsNewEntry } from '../apps/tv/src/tips/whats-new';
import { WHATS_NEW, whatsNewEntry, whatsNewFixture } from '../apps/tv/src/tips/whats-new';

/**
 * The store listings' paid paragraph (RELAY step 85b). Lablo is a paid app (PLAN-2 §2), so no
 * listing's store copy calls it free, and each of the four holds the trial's weeks, the licence's
 * TVs and the refund's days as the terms state them: `LICENCE_TERMS`, itself pinned to the
 * committed config and to PLAN-2 in legal.test.ts. A change to the trial, the TVs or the refund
 * fails here until the listings follow. Prices never appear: each store shows its own.
 *
 * Phase 2's features (step 85d): every listing has a paragraph or a bullet for each of the English
 * one's, and the long description ends with the sync paragraph, then the paid one. Both go in only
 * where the lock is on (a Lablo code needs Settings › Licence, which the app hides where the lock is
 * off), so they sit together at the end, where a store's copy can drop them as one block. Since step
 * 96z the first paragraph's last sentence names the trial too, and leaves with them. Each long
 * description, the "###" note included, fits Samsung's description field: "up to 4000 characters"
 * per language (Seller Office's "Entering application information", read 2026-12-07).
 *
 * "What's new" (step 96i5, ux-pass L8): each listing's "What's new" quote is the app's card for the
 * version (apps/tv/src/tips/whats-new.ts) in its language, so store and TV say one thing; while the
 * app has nothing new to tell for its version, the listing says it is the first release, and its quote
 * names the phone remote, the prayer times and the kids profile (step 96z, ux-pass K2).
 *
 * The words (step 96z, ux-pass K1 and K2): the short description fits its 80 characters; no copy says
 * "adult", a name the app dropped ("viewers", "trusted phone"), or that the viewer's own subtitle
 * files load (the app reads only those the provider lists: apps/tv/src/player/subtitle-loader.ts).
 */

const root = join(import.meta.dirname, '..');
/** The TV app's version (apps/tv/package.json: both manifests and About read it). */
const VERSION = (JSON.parse(readFileSync(join(root, 'apps', 'tv', 'package.json'), 'utf8')) as { version: string }).version;
const NBSP = String.fromCharCode(0xa0);

/** Each listing's headings, its paid and sync paragraphs' bold titles, and its words after the numbers. */
const LISTINGS = [
  { file: 'listing-en.md', short: '## Short description', long: '## Long description', title: '**Six weeks to try it all.**', sync: '**Your TVs in sync.**', weeks: 'weeks', tvs: 'of your TVs', refund: 'Refunds depend on your country: see the terms.' },
  { file: 'listing-ar.md', short: '## وصف قصير', long: '## الوصف الكامل', title: '**ستة أسابيع لتجربة كل شيء.**', sync: '**أجهزتك متزامنة.**', weeks: 'أسابيع', tvs: 'من أجهزة التلفاز', refund: 'يعتمد استرداد المبلغ على بلدك: راجع الشروط.' },
  { file: 'listing-fr.md', short: '## Short description', long: '## Long description', title: '**Six semaines pour tout essayer.**', sync: '**Vos télés synchronisées.**', weeks: 'semaines', tvs: 'de vos télés', refund: 'Le remboursement dépend de votre pays : voir les conditions.' },
  { file: 'listing-es.md', short: '## Short description', long: '## Long description', title: '**Seis semanas para probarlo todo.**', sync: '**Sus televisores sincronizados.**', weeks: 'semanas', tvs: 'de sus televisores', refund: 'El reembolso depende de su país: vea los términos.' },
] as const;

/** The short description's length, as each listing's heading gives it. */
const SHORT_DESCRIPTION_MAX = 80;

/** Samsung Seller Office's description field, per language. */
const SAMSUNG_DESCRIPTION_MAX = 4000;

/** Each listing's "What's new" heading, the words that say it is the first release, and its language's catalog (step 96i5). */
const WHATS_NEW_OF: Readonly<Record<(typeof LISTINGS)[number]['file'], { heading: string; first: string; catalog: Readonly<Record<string, string>> }>> = {
  'listing-en.md': { heading: "## What's new", first: '(first release)', catalog: EN_TIPS },
  'listing-ar.md': { heading: '## الجديد', first: '(الإصدار الأول)', catalog: AR },
  'listing-fr.md': { heading: "## What's new", first: '(first release)', catalog: FR },
  'listing-es.md': { heading: "## What's new", first: '(first release)', catalog: ES },
};

/**
 * Words no listing's copy may have (step 96z), per language: "adult", the names the app dropped in
 * 96s and 96u, and the claim that the viewer's own subtitle files load. Then the app's names that
 * took their place, each in the copy, and the three features the first release's "What's new" names.
 */
const WORDS: Readonly<Record<(typeof LISTINGS)[number]['file'], { never: RegExp; names: readonly string[]; first: readonly string[] }>> = {
  'listing-en.md': {
    never: /adult|\bviewers?\b|trusted phone|your own subtitle files/i,
    names: ['a kids profile', 'a family helper', 'subtitle files from your provider'],
    first: ['your phone as a remote', 'Prayer times', 'A kids profile'],
  },
  'listing-ar.md': {
    never: /للكبار|بالغ|مشاهدون|هاتف موثوق|ملفات ترجمة خاصة بك/,
    names: ['ملف أطفال', 'مساعدي العائلة', 'ملفات الترجمة من مزوّدك'],
    first: ['هاتفك كجهاز تحكم', 'مواقيت الصلاة', 'ملف للأطفال'],
  },
  'listing-fr.md': {
    never: /adulte|spectateur|téléphone de confiance|vos propres fichiers de sous-titres/i,
    names: ['un profil Enfants', "l'aide des proches", 'fichiers de sous-titres de votre fournisseur'],
    first: ['votre téléphone comme télécommande', 'heures de prière', 'Un profil Enfants'],
  },
  'listing-es.md': {
    never: /adulto|espectador|teléfono de confianza|sus propios archivos de subtítulos/i,
    names: ['un perfil de niños', 'un ayudante de la familia', 'archivos de subtítulos de su proveedor'],
    first: ['su teléfono como control remoto', 'Horarios de oración', 'Un perfil de niños'],
  },
};

/** The short description: the quoted line under its heading. */
function shortDescription(text: string, short: string): string {
  const quote = text.slice(text.indexOf(short)).split('\n').find((line) => line.startsWith('> '));
  expect(quote, short).toBeDefined();
  return quote!.slice(2);
}

/** The long description's first paragraph, as its sentences. */
function firstParagraph(text: string, long: string): string[] {
  const paragraph = longDescription(text, long).split('\n')[0]!;
  return paragraph.split(/(?<=\.)\s+/);
}

/** A listing's "What's new": its heading line and the quoted line under it (without "> "). */
function whatsNewOf(text: string, heading: string): { heading: string; quote: string } {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => line.startsWith(heading));
  expect(at, heading).toBeGreaterThan(-1);
  const quote = lines.slice(at + 1).find((line) => line.startsWith('> ') || line.startsWith('## '));
  expect(quote?.startsWith('> '), `${heading}'s quote`).toBe(true);
  return { heading: lines[at]!, quote: quote!.slice(2) };
}

/** The app's card's lines for `entry` in a catalog, as one paragraph: what the listing quotes. */
function whatsNewText(entry: WhatsNewEntry, catalog: Readonly<Record<string, string>>): string {
  return entry.lines.map((key) => catalog[key]).join(' ');
}

/** The long description's paragraphs and bullets, up to its "###" note: each line that opens with a bold title or "- ". */
function paragraphs(text: string, long: string): string[] {
  const start = text.indexOf(long);
  const end = text.indexOf('\n### ', start);
  expect(start, long).toBeGreaterThan(-1);
  expect(end, `${long}'s ### note`).toBeGreaterThan(start);
  return text
    .slice(start, end)
    .split('\n')
    .filter((line) => /^\*\*[^*]+\*\*/.test(line) || line.startsWith('- '));
}

/** The long description as a store's form gets it: from under its heading to the next "##" one, without the bold and "###" marks. */
function longDescription(text: string, long: string): string {
  const start = text.indexOf(long) + long.length;
  const end = text.indexOf('\n## ', start);
  return text
    .slice(start, end === -1 ? undefined : end)
    .trim()
    .replaceAll('**', '')
    .replaceAll('### ', '');
}

const english = paragraphs(readFileSync(join(root, 'docs', 'store', 'listing-en.md'), 'utf8'), LISTINGS[0].long);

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
        expect(paragraph).toContain(listing.refund);
      });

      it('tells the trial up front: the first paragraph ends with its weeks, said nowhere before (step 96z, K1)', () => {
        const sentences = firstParagraph(text, listing.long);
        const weeks = numberThen(LICENCE_TERMS.trialDays / 7, listing.weeks);
        expect(sentences.at(-1)).toMatch(weeks);
        // One sentence to take out where the lock is off (listing-en.md, "The paid paragraph").
        expect(sentences.slice(0, -1).join(' ')).not.toMatch(weeks);
        expect(sentences.length).toBeGreaterThan(3);
      });

      it(`keeps its short description within ${SHORT_DESCRIPTION_MAX} characters, with the phone in it (step 96z, K1)`, () => {
        const line = shortDescription(text, listing.short);
        expect(line.length).toBeLessThanOrEqual(SHORT_DESCRIPTION_MAX);
        expect(line).toMatch(/phone|هاتفك|téléphone|teléfono/);
        expect(line).toContain('IPTV');
      });

      it("uses the app's names, and says no word it dropped (step 96z, K1 and K2)", () => {
        expect(copy.match(WORDS[listing.file].never)?.[0]).toBeUndefined();
        for (const name of WORDS[listing.file].names) expect(copy).toContain(name);
      });

      it('names no price', () => {
        expect(copy).not.toMatch(/[$€£]\s?[0-9]|[0-9]\s?(USD|CAD|AED|SAR)\b/);
      });

      it("has a paragraph or a bullet for each of the English listing's (step 85d)", () => {
        expect(paragraphs(text, listing.long)).toHaveLength(english.length);
      });

      it('ends its long description with the sync paragraph, then the paid one', () => {
        const titles = paragraphs(text, listing.long).slice(-2);
        expect(titles[0]?.startsWith(listing.sync), titles[0]).toBe(true);
        expect(titles[1]?.startsWith(listing.title), titles[1]).toBe(true);
      });

      it("fits Samsung's description field, the lock's paragraphs included", () => {
        expect(longDescription(text, listing.long).length).toBeLessThanOrEqual(SAMSUNG_DESCRIPTION_MAX);
      });

      it(`quotes the app's "What's new" for ${VERSION}, or says first release while the app tells nothing (step 96i5)`, () => {
        const { heading, quote } = whatsNewOf(text, WHATS_NEW_OF[listing.file].heading);
        const entry = whatsNewEntry(WHATS_NEW, VERSION);
        if (entry === null) {
          expect(heading).toContain(WHATS_NEW_OF[listing.file].first);
          for (const name of WORDS[listing.file].first) expect(quote).toContain(name);
        }
        else expect(quote).toBe(whatsNewText(entry, WHATS_NEW_OF[listing.file].catalog));
      });
    });
  }

  it('quotes what the TV\'s card says: its lines joined as one paragraph, in English and in Arabic (step 96i5)', () => {
    const entry = whatsNewFixture('9.9.9');
    const card = openTips().whatsNew(entry);
    expect(whatsNewText(entry, EN_TIPS)).toBe(card.text(appI18n('en-US', { isolate: false })).message);
    expect(whatsNewText(entry, AR)).toBe(card.text(appI18n('ar-SA', { isolate: false })).message);
    expect(whatsNewText(entry, EN_TIPS)).toBe(`${EN_TIPS['tips.follow.body']} ${EN_TIPS['tips.kids.body']}`);
  });
});
