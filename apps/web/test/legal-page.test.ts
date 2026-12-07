import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LegalDocId } from '@lablo/protocol/legal';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import { LegalPage } from '../src/legal/LegalPage';
import { legalLangOf } from '../src/legal/legal-lang';
import { LANGS } from '../src/phone/lang';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * `/terms` and `/privacy`'s page (RELAY steps 40d, 84e2 and 84e3): every language of the site reads
 * the legal text in its own (French and Spanish since 84e3), with its own draft mark, and its labels'
 * colons its own way (French's after a no-break space).
 */

const NB = String.fromCharCode(0xa0);
const DOCS: readonly LegalDocId[] = ['terms', 'privacy'];

function draw(lang: (typeof LANGS)[number], id: LegalDocId): El {
  // (React marks the seam between two pieces of text with an empty comment, which the reader would keep as text.)
  return parse(renderToStaticMarkup(createElement(LegalPage, { lang, id })).split('<!-- -->').join('')).querySelector(testId('legal'))!;
}

describe('the legal pages in the four languages (step 84e3)', () => {
  it('reads the legal text in the page language, every one of them', () => {
    expect(LANGS).toEqual(['en', 'ar', 'fr', 'es']);
    for (const lang of LANGS) expect(legalLangOf(lang)).toBe(lang);
  });

  for (const lang of LANGS) {
    for (const id of DOCS) {
      it(`draws /${id}?lang=${lang} in ${lang}: its language and direction, title, mark, sections and labels`, () => {
        const root = draw(lang, id);
        expect(root.getAttribute('lang')).toBe(lang);
        expect(root.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
        expect(root.getAttribute('data-lang')).toBe(lang);
        expect(root.getAttribute('data-text-lang')).toBe(lang);
        const doc = legalDoc(lang, id);
        expect(root.querySelector(testId('legal-title'))!.textContent).toBe(doc.title);
        expect(root.querySelector(testId('legal-draft'))?.textContent ?? null).toBe(LEGAL_DRAFT ? LEGAL_DRAFT_MARK[lang] : null);
        const sections = root.querySelectorAll(testId('legal-section'));
        expect(sections.map((s) => s.querySelector(tag('h2'))!.textContent)).toEqual(doc.sections.map((s) => s.heading));
        // The other document's link, in the same language.
        const other: LegalDocId = id === 'terms' ? 'privacy' : 'terms';
        expect(root.querySelector(testId('legal-other'))!.textContent).toBe(legalDoc(lang, other).title);
        // "Last updated: …" and "Contact: …", each language's colon.
        const chrome = LEGAL_CHROME[lang];
        const meta = root.querySelectorAll(tag('p')).filter((p) => p.getAttribute('class') === 'legal__meta').map((p) => p.textContent);
        expect(meta).toEqual([`${chrome.updated}${chrome.colon} ${LEGAL_UPDATED}`, `${chrome.contact}${chrome.colon} ${LEGAL_CONTACT}`]);
      });
    }
  }

  it('puts the no-break space before French colons, and none elsewhere', () => {
    const meta = (lang: (typeof LANGS)[number]): string => draw(lang, 'terms').querySelectorAll(tag('p')).find((p) => p.getAttribute('class') === 'legal__meta')!.textContent;
    expect(meta('fr')).toBe(`Dernière mise à jour${NB}: ${LEGAL_UPDATED}`);
    expect(meta('es')).toBe(`Última actualización: ${LEGAL_UPDATED}`);
    expect(meta('en')).toBe(`Last updated: ${LEGAL_UPDATED}`);
  });
});
