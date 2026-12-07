import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalChrome, LegalDocId, LegalFacts, LegalLang, LegalTexts } from './legal';
import { EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DOCS, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_LANGS, LEGAL_UPDATED, RETENTION_DAYS, legalDoc } from './legal';
import { arabicLegal } from './legal-ar';
import { englishLegal } from './legal-en';
import { spanishLegal } from './legal-es';
import { frenchLegal } from './legal-fr';

/**
 * The terms and the privacy policy (RELAY step 40d): every language says the same things (English,
 * Arabic, and French and Spanish since step 84e3), in sections that fit a TV page, and the privacy
 * text quotes the retention the servers keep.
 */

const LANGS: readonly LegalLang[] = ['en', 'ar', 'fr', 'es'];
const DOCS: readonly LegalDocId[] = ['terms', 'privacy'];
const WRITERS: readonly (readonly [LegalLang, LegalTexts])[] = [
  ['en', englishLegal],
  ['ar', arabicLegal],
  ['fr', frenchLegal],
  ['es', spanishLegal],
];
const NB = String.fromCharCode(0xa0);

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

/** Every string of a language's text: both documents and the words around them. */
function everything(lang: LegalLang): string[] {
  const chrome: LegalChrome = LEGAL_CHROME[lang];
  const docs = DOCS.map((id) => allText(lang, id));
  return docs.concat([chrome.about, chrome.aboutLine, chrome.version, chrome.terms, chrome.termsHint, chrome.privacy, chrome.privacyHint, chrome.previous, chrome.next, chrome.close, chrome.pageOf(2, 6), chrome.updated, chrome.contact], chrome.disclaimer, chrome.credits);
}

describe('the legal text (RELAY step 40d)', () => {
  it("is a draft for counsel until counsel's text sets LEGAL_DRAFT to false, with a mark in each language", () => {
    expect(LEGAL_DRAFT).toBe(true);
    expect(LEGAL_LANGS).toEqual(LANGS);
    expect(Object.keys(LEGAL_DRAFT_MARK)).toEqual(LANGS);
    expect(LEGAL_DRAFT_MARK.en).toBe('Draft for counsel');
    expect(hasArabic(LEGAL_DRAFT_MARK.ar)).toBe(true);
    // Step 84e3: each draft says it in its own language.
    expect(LEGAL_DRAFT_MARK.fr).toBe('Ébauche pour révision juridique');
    expect(LEGAL_DRAFT_MARK.es).toBe('Borrador para revisión legal');
    expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LEGAL_CONTACT).toBe('lablo.iptv@gmail.com');
  });

  it('has the same sections in every language, each with a heading and one to three paragraphs that fit a page', () => {
    expect(Object.keys(LEGAL_DOCS)).toEqual(LANGS);
    for (const id of DOCS) {
      for (const lang of LANGS) {
        expect(LEGAL_DOCS[lang][id].sections.length, `${lang} ${id}`).toBe(LEGAL_DOCS.en[id].sections.length);
        for (const section of legalDoc(lang, id).sections) {
          expect(section.heading.length).toBeGreaterThan(2);
          expect(section.paragraphs.length).toBeGreaterThanOrEqual(1);
          expect(section.paragraphs.length).toBeLessThanOrEqual(3);
          // A TV page holds about eight lines: the longest section stays under this many characters.
          expect(section.paragraphs.join('').length, `${lang} ${id} ${section.heading}`).toBeLessThan(620);
          for (const paragraph of section.paragraphs) expect(paragraph.length).toBeGreaterThan(20);
        }
        // Each paragraph count matches English's, section by section (the same things said).
        expect(LEGAL_DOCS[lang][id].sections.map((s) => s.paragraphs.length), `${lang} ${id}`).toEqual(LEGAL_DOCS.en[id].sections.map((s) => s.paragraphs.length));
      }
    }
    expect(LEGAL_DOCS.en.terms.sections.length).toBe(6);
    // 8 since step 83c's "Email updates".
    expect(LEGAL_DOCS.en.privacy.sections.length).toBe(8);
  });

  it('credits GeoNames in About and in the terms, in every language, as CC BY 4.0 asks (step 69c2)', () => {
    for (const lang of LANGS) {
      const credits = LEGAL_CHROME[lang].credits.join(' ');
      const terms = legalDoc(lang, 'terms');
      const last = terms.sections[terms.sections.length - 1]!.paragraphs.join(' ');
      for (const text of [credits, last]) {
        expect(text, lang).toContain('GeoNames');
        expect(text, lang).toContain('geonames.org');
        expect(text, lang).toContain('CC BY 4.0');
        expect(text, lang).toContain('creativecommons.org/licenses/by/4.0');
      }
      expect(last, lang).toContain(credits);
    }
    expect(LEGAL_CHROME.en.credits).toEqual(['City names and coordinates: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtered and changed by Lablo; provided as is.']);
    expect(LEGAL_CHROME.en.credits[0]).toContain('changed');
    expect(LEGAL_CHROME.en.credits[0]).toContain('as is');
    expect(LEGAL_CHROME.fr.credits[0]).toContain('modifiés');
    expect(LEGAL_CHROME.fr.credits[0]).toContain('tels quels');
    expect(LEGAL_CHROME.es.credits[0]).toContain('modificados');
    expect(LEGAL_CHROME.es.credits[0]).toContain('tal como están');
    expect(hasArabic(LEGAL_CHROME.ar.credits.join(''))).toBe(true);
    expect(hasArabic(LEGAL_CHROME.en.credits.join(''))).toBe(false);
  });

  it('writes the Arabic in Arabic and the others without it', () => {
    for (const id of DOCS) {
      for (const lang of LANGS) expect(hasArabic(allText(lang, id)), `${lang} ${id}`).toBe(lang === 'ar');
      expect(hasArabic(legalDoc('ar', id).title)).toBe(true);
    }
    for (const lang of LANGS) {
      const chrome = LEGAL_CHROME[lang];
      expect(hasArabic(chrome.about + chrome.next + chrome.disclaimer.join('')), lang).toBe(lang === 'ar');
    }
  });

  it('writes each language in its own words: no heading, paragraph or button shared with another (step 84e3)', () => {
    const credits = new Set(LANGS.map((lang) => LEGAL_CHROME[lang].credits[0]!));
    for (const lang of LANGS) {
      const mine = new Set(everything(lang).join('\n').split('\n'));
      for (const other of LANGS) {
        if (other === lang) continue;
        // (GeoNames' credit aside, which each language words its own way but compares as one, and
        // the words English and French spell alike, "Version" and "Contact".)
        const shared = everything(other)
          .join('\n')
          .split('\n')
          .filter((line) => mine.has(line) && !credits.has(line) && line !== 'Version' && line !== 'Contact');
        expect(shared, `${lang} and ${other}`).toEqual([]);
      }
    }
  });

  it("titles each document with its row's name in About, in every language", () => {
    for (const lang of LANGS) {
      expect(legalDoc(lang, 'terms').title, lang).toBe(LEGAL_CHROME[lang].terms);
      expect(legalDoc(lang, 'privacy').title, lang).toBe(LEGAL_CHROME[lang].privacy);
    }
    expect(LEGAL_CHROME.fr.terms).toBe('Conditions d’utilisation');
    expect(LEGAL_CHROME.fr.privacy).toBe('Politique de confidentialité');
    expect(LEGAL_CHROME.es.terms).toBe('Términos de uso');
    expect(LEGAL_CHROME.es.privacy).toBe('Política de privacidad');
  });

  it('gives the contact address in both documents of every language, and leaves no placeholder', () => {
    for (const lang of LANGS) {
      for (const id of DOCS) {
        const text = allText(lang, id);
        expect(text, `${lang} ${id}`).toContain(LEGAL_CONTACT);
        expect(text).not.toMatch(/TODO|TBD|XXX|undefined|\[object|\{n\}|\{total\}/);
      }
    }
  });

  it('says in the privacy policy how long the servers keep each thing, the numbers the servers use', () => {
    expect(RETENTION_DAYS).toEqual({ backup: 180, telemetry: 90, report: 30 });
    for (const lang of LANGS) {
      const text = allText(lang, 'privacy');
      expect(text, lang).toContain('180');
      expect(text, lang).toContain('90');
      expect(text, lang).toContain('30');
    }
  });

  it('says what the email updates keep: the address alone, gone 48 hours unconfirmed, deleted by the link in every mail (step 83c)', () => {
    expect(EMAIL_CONFIRM_HOURS).toBe(48);
    for (const lang of LANGS) expect(allText(lang, 'privacy'), lang).toContain(`${EMAIL_CONFIRM_HOURS}`);
    const en = allText('en', 'privacy');
    expect(en).toContain('we keep the email address you give and nothing else about you');
    expect(en).toContain('not linked to any TV, backup, pairing or purchase');
    expect(en).toContain('Nothing is sent until you confirm it');
    expect(en).toContain('Every mail has a link to stop. Using it deletes your address at once.');
    expect(allText('ar', 'privacy')).toContain('في كل رسالة رابط للإيقاف');
    expect(allText('fr', 'privacy')).toContain('rien d’autre à votre sujet');
    expect(allText('fr', 'privacy')).toContain('L’utiliser supprime aussitôt votre adresse.');
    expect(allText('es', 'privacy')).toContain('y nada más sobre usted');
    expect(allText('es', 'privacy')).toContain('Usarlo elimina su dirección de inmediato.');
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
    // Step 84e3: the same claims in French and Spanish.
    const fr = allText('fr', 'privacy');
    for (const phrase of ['restent sur votre télé', 'chiffrée', 'anonymes', 'ne voient jamais vos flux', `Trois éléments facultatifs quittent votre télé${NB}:`, 'n’est pas enregistrée', 'aucune publicité et aucun suivi']) expect(fr).toContain(phrase);
    expect(allText('fr', 'terms')).toContain('Il ne fournit aucune chaîne');
    expect(allText('fr', 'terms')).toContain('ordonnance d’un tribunal');
    const es = allText('es', 'privacy');
    for (const phrase of ['se quedan en su televisor', 'cifrada', 'anónimos', 'nunca ven sus transmisiones', 'Tres cosas opcionales salen de su televisor:', 'no se guarda', 'ni publicidad, ni seguimiento']) expect(es).toContain(phrase);
    expect(allText('es', 'terms')).toContain('No ofrece canales');
    expect(allText('es', 'terms')).toContain('orden judicial');
  });

  it('has the page counter in every language', () => {
    expect(LEGAL_CHROME.en.pageOf(2, 6)).toBe('Page 2 of 6');
    expect(LEGAL_CHROME.ar.pageOf(2, 6)).toContain('2');
    expect(hasArabic(LEGAL_CHROME.ar.pageOf(2, 6))).toBe(true);
    expect(LEGAL_CHROME.fr.pageOf(2, 6)).toBe('Page 2 de 6');
    expect(LEGAL_CHROME.es.pageOf(2, 6)).toBe('Página 2 de 6');
  });

  it("puts a label's colon each language's way: French's after a no-break space (step 84e3)", () => {
    expect(LEGAL_CHROME.en.colon).toBe(':');
    expect(LEGAL_CHROME.ar.colon).toBe(':');
    expect(LEGAL_CHROME.fr.colon).toBe(`${NB}:`);
    expect(LEGAL_CHROME.es.colon).toBe(':');
  });

  it('writes French the OQLF way: « » with no-break spaces inside, a no-break space before a colon, none before ; ! ?, the typographic apostrophe (step 84e3)', () => {
    const text = everything('fr').join('\n');
    expect(text).toContain(`«${NB}Envoyer un rapport au soutien${NB}»`);
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!;
      const around = text.slice(Math.max(0, i - 20), i + 20);
      if (c === '«') expect(text[i + 1], around).toBe(NB);
      if (c === '»') expect(text[i - 1], around).toBe(NB);
      if (c === ':') expect(text[i - 1], around).toBe(NB);
      if (c === ';' || c === '!' || c === '?') expect(text[i - 1] === ' ' || text[i - 1] === NB, around).toBe(false);
    }
    expect(text).not.toContain("'");
    expect(text).not.toContain('"');
    // A number and its unit stay together.
    expect(text).not.toMatch(/\d (jours|heures)/);
    expect(text).toMatch(new RegExp(`180${NB}jours`));
  });

  it('writes Spanish with “ ” quotes and no straight ones (step 84e3)', () => {
    const text = everything('es').join('\n');
    expect(text).toContain('“Enviar un informe a soporte”');
    expect(text.split('“').length).toBe(text.split('”').length);
    expect(text).not.toContain('"');
    expect(text).not.toContain('«');
    // An opening ¿ or ¡ for every closing ? or !.
    expect(text.split('¿').length).toBe(text.split('?').length);
    expect(text.split('¡').length).toBe(text.split('!').length);
  });

  it('imports nothing but its own parts: legal-common.ts nothing, each language only its types (step 84e1: the TV takes each with its language file; zod stays out)', () => {
    const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
    const imports = (source: string): string[] => source.split('\n').filter((line) => /^\s*(import|export)\s.*\sfrom\s/.test(line) || /require\(/.test(line));
    expect(imports(read('./legal-common.ts'))).toEqual([]);
    for (const lang of LANGS) expect(imports(read(`./legal-${lang}.ts`)), lang).toEqual(["import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';"]);
    for (const line of imports(read('./legal.ts'))) expect(line).toMatch(/ from '\.\/legal-(common|en|ar|fr|es)';$/);
  });

  it("writes each language's text from the facts it is given, and names its language (step 84e1)", () => {
    const facts: LegalFacts = { contact: 'legal@example.com', retention: { backup: 11, telemetry: 12, report: 13 }, confirmHours: 14 };
    expect(WRITERS.map(([lang]) => lang)).toEqual(LANGS);
    for (const [lang, write] of WRITERS) {
      const text = write(facts);
      expect(text.lang).toBe(lang);
      const privacy = text.docs.privacy.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      const terms = text.docs.terms.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      for (const n of ['11', '12', '13', '14']) expect(privacy, `${lang} ${n}`).toContain(n);
      for (const n of [String(RETENTION_DAYS.backup), String(RETENTION_DAYS.telemetry), String(RETENTION_DAYS.report), String(EMAIL_CONFIRM_HOURS)]) {
        expect(privacy, `${lang} ${n}`).not.toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
      }
      expect(terms, lang).toContain('legal@example.com');
      expect(privacy, lang).toContain('legal@example.com');
      expect(terms + privacy).not.toContain(LEGAL_CONTACT);
      expect(text.chrome).toBe(LEGAL_CHROME[lang]);
      // legal.ts's are written from LEGAL_FACTS.
      expect(write(LEGAL_FACTS).docs).toEqual(LEGAL_DOCS[lang]);
    }
    expect(LEGAL_FACTS).toEqual({ contact: LEGAL_CONTACT, retention: RETENTION_DAYS, confirmHours: EMAIL_CONFIRM_HOURS });
  });
});
