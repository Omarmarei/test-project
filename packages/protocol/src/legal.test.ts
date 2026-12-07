import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalDocId, LegalFacts, LegalLang } from './legal';
import { EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DOCS, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_UPDATED, RETENTION_DAYS, legalDoc } from './legal';
import { arabicLegal } from './legal-ar';
import { englishLegal } from './legal-en';

/**
 * The terms and the privacy policy (RELAY step 40d): both languages say the same things, in
 * sections that fit a TV page, and the privacy text quotes the retention the servers keep.
 */

const LANGS: readonly LegalLang[] = ['en', 'ar'];
const DOCS: readonly LegalDocId[] = ['terms', 'privacy'];

/** Whether the text holds a letter of the Arabic block (U+0600 to U+06FF). */
function hasArabic(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x600 && c <= 0x6ff) return true;
  }
  return false;
}

function allText(lang: LegalLang, id: LegalDocId): string {
  const doc = legalDoc(lang, id);
  return [doc.title].concat(...doc.sections.map((s) => [s.heading].concat(s.paragraphs))).join('\n');
}

describe('the legal text (RELAY step 40d)', () => {
  it('is a draft for counsel until counsel\'s text sets LEGAL_DRAFT to false, with a mark in each language', () => {
    expect(LEGAL_DRAFT).toBe(true);
    expect(LEGAL_DRAFT_MARK.en).toBe('Draft for counsel');
    expect(hasArabic(LEGAL_DRAFT_MARK.ar)).toBe(true);
    expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LEGAL_CONTACT).toBe('lablo.iptv@gmail.com');
  });

  it('has the same sections in both languages, each with a heading and one to three paragraphs that fit a page', () => {
    for (const id of DOCS) {
      expect(LEGAL_DOCS.ar[id].sections.length).toBe(LEGAL_DOCS.en[id].sections.length);
      for (const lang of LANGS) {
        for (const section of legalDoc(lang, id).sections) {
          expect(section.heading.length).toBeGreaterThan(2);
          expect(section.paragraphs.length).toBeGreaterThanOrEqual(1);
          expect(section.paragraphs.length).toBeLessThanOrEqual(3);
          // A TV page holds about eight lines: the longest section stays under this many characters.
          expect(section.paragraphs.join('').length).toBeLessThan(620);
          for (const paragraph of section.paragraphs) expect(paragraph.length).toBeGreaterThan(20);
        }
      }
    }
    expect(LEGAL_DOCS.en.terms.sections.length).toBe(6);
    // 8 since step 83c's "Email updates".
    expect(LEGAL_DOCS.en.privacy.sections.length).toBe(8);
  });

  it('credits GeoNames in About and in the terms, in both languages, as CC BY 4.0 asks (step 69c2)', () => {
    for (const lang of LANGS) {
      const credits = LEGAL_CHROME[lang].credits.join(' ');
      const terms = legalDoc(lang, 'terms');
      const last = terms.sections[terms.sections.length - 1]!.paragraphs.join(' ');
      for (const text of [credits, last]) {
        expect(text).toContain('GeoNames');
        expect(text).toContain('geonames.org');
        expect(text).toContain('CC BY 4.0');
        expect(text).toContain('creativecommons.org/licenses/by/4.0');
      }
    }
    expect(LEGAL_CHROME.en.credits).toEqual(['City names and coordinates: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtered and changed by Lablo; provided as is.']);
    expect(LEGAL_CHROME.en.credits[0]).toContain('changed');
    expect(LEGAL_CHROME.en.credits[0]).toContain('as is');
    expect(hasArabic(LEGAL_CHROME.ar.credits.join(''))).toBe(true);
    expect(hasArabic(LEGAL_CHROME.en.credits.join(''))).toBe(false);
  });

  it('writes the Arabic in Arabic and the English without it', () => {
    for (const id of DOCS) {
      expect(hasArabic(allText('en', id))).toBe(false);
      expect(hasArabic(allText('ar', id))).toBe(true);
      expect(hasArabic(legalDoc('ar', id).title)).toBe(true);
    }
    expect(hasArabic(LEGAL_CHROME.en.about + LEGAL_CHROME.en.next + LEGAL_CHROME.en.disclaimer.join(''))).toBe(false);
    expect(hasArabic(LEGAL_CHROME.ar.about + LEGAL_CHROME.ar.next + LEGAL_CHROME.ar.disclaimer.join(''))).toBe(true);
  });

  it('gives the contact address in both documents of both languages, and leaves no placeholder', () => {
    for (const lang of LANGS) {
      for (const id of DOCS) {
        const text = allText(lang, id);
        expect(text).toContain(LEGAL_CONTACT);
        expect(text).not.toMatch(/TODO|TBD|XXX|undefined|\[object|\{n\}|\{total\}/);
      }
    }
  });

  it('says in the privacy policy how long the servers keep each thing, the numbers the servers use', () => {
    expect(RETENTION_DAYS).toEqual({ backup: 180, telemetry: 90, report: 30 });
    for (const lang of LANGS) {
      const text = allText(lang, 'privacy');
      expect(text).toContain('180');
      expect(text).toContain('90');
      expect(text).toContain('30');
    }
  });

  it('says what the email updates keep: the address alone, gone 48 hours unconfirmed, deleted by the link in every mail (step 83c)', () => {
    expect(EMAIL_CONFIRM_HOURS).toBe(48);
    for (const lang of LANGS) expect(allText(lang, 'privacy')).toContain(`${EMAIL_CONFIRM_HOURS}`);
    const en = allText('en', 'privacy');
    expect(en).toContain('we keep the email address you give and nothing else about you');
    expect(en).toContain('not linked to any TV, backup, pairing or purchase');
    expect(en).toContain('Nothing is sent until you confirm it');
    expect(en).toContain('Every mail has a link to stop. Using it deletes your address at once.');
    expect(allText('ar', 'privacy')).toContain('في كل رسالة رابط للإيقاف');
  });

  it('says what the privacy policy must: the sources stay on the TV, the backup is encrypted, the reports are anonymous', () => {
    const en = allText('en', 'privacy');
    expect(en).toContain('stay on your TV');
    expect(en).toContain('encrypted');
    expect(en).toContain('anonymous');
    expect(en).toContain('never see your streams');
    expect(en).toContain('Three optional things leave your TV');
    expect(en).toContain('is used to limit abuse and is not stored');
    expect(en).toContain('We have no account for you, no advertising and no tracking');
    const terms = allText('en', 'terms');
    expect(terms).toContain('provides no channels');
    expect(terms).toContain('Do not use Lablo to watch, copy or share content you have no right to use');
    expect(terms).toContain('court order');
  });

  it('has the page counter in both languages', () => {
    expect(LEGAL_CHROME.en.pageOf(2, 6)).toBe('Page 2 of 6');
    expect(LEGAL_CHROME.ar.pageOf(2, 6)).toContain('2');
    expect(hasArabic(LEGAL_CHROME.ar.pageOf(2, 6))).toBe(true);
  });

  it('imports nothing but its own parts: legal-common.ts nothing, each language only its types (step 84e1: the TV takes each with its language file; zod stays out)', () => {
    const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
    const imports = (source: string): string[] => source.split('\n').filter((line) => /^\s*(import|export)\s.*\sfrom\s/.test(line) || /require\(/.test(line));
    expect(imports(read('./legal-common.ts'))).toEqual([]);
    expect(imports(read('./legal-en.ts'))).toEqual(["import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';"]);
    expect(imports(read('./legal-ar.ts'))).toEqual(["import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';"]);
    for (const line of imports(read('./legal.ts'))) expect(line).toMatch(/ from '\.\/legal-(common|en|ar)';$/);
  });

  it("writes each language's text from the facts it is given, and names its language (step 84e1)", () => {
    const facts: LegalFacts = { contact: 'legal@example.com', retention: { backup: 11, telemetry: 12, report: 13 }, confirmHours: 14 };
    for (const [lang, write] of [['en', englishLegal], ['ar', arabicLegal]] as const) {
      const text = write(facts);
      expect(text.lang).toBe(lang);
      const privacy = text.docs.privacy.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      const terms = text.docs.terms.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      for (const n of ['11', '12', '13', '14']) expect(privacy).toContain(n);
      for (const n of [String(RETENTION_DAYS.backup), String(RETENTION_DAYS.telemetry), String(RETENTION_DAYS.report)]) expect(privacy).not.toContain(` ${n} `);
      expect(terms).toContain('legal@example.com');
      expect(privacy).toContain('legal@example.com');
      expect(terms + privacy).not.toContain(LEGAL_CONTACT);
      expect(text.chrome).toBe(LEGAL_CHROME[lang]);
      // legal.ts's are written from LEGAL_FACTS.
      expect(write(LEGAL_FACTS).docs).toEqual(LEGAL_DOCS[lang]);
    }
    expect(LEGAL_FACTS).toEqual({ contact: LEGAL_CONTACT, retention: RETENTION_DAYS, confirmHours: EMAIL_CONFIRM_HOURS });
  });
});
