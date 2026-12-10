import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LegalDocId } from '@lablo/protocol/legal';
import { BUYER_MAIL_FACTS, EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import { LegalPage } from '../src/legal/LegalPage';
import { legalLangOf } from '../src/legal/legal-lang';
import { LANGS } from '../src/phone/lang';
import { BUYER_UNUSED_KEPT_MS, CODE_MAIL_RETRY_MS } from '../src/server/buyer-mail';
import { HOUSEHOLD_CONFIRM_MS } from '../src/server/household-mail';
import { LOST_LINK_MINUTES, LOST_LINK_MS } from '../src/server/lost-code';
import { BUYER_ENDED_KEPT_MS, REMINDER_STAGES } from '../src/server/reminders';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * `/terms` and `/privacy`'s page (RELAY steps 40d, 84e2 and 84e3): every language of the site reads
 * the legal text in its own (French and Spanish since 84e3), with no draft mark (Omar, 2026-12-10), and its labels'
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
        // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
        expect(root.textContent).not.toContain(LEGAL_DRAFT_MARK[lang]);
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

describe("the privacy text's numbers on a buyer's email (decision 16, RELAY step 87h)", () => {
  // @lablo/protocol's legal text imports nothing, so it keeps copies: they are the server's own.
  const DAY = 86_400_000;

  it("quotes the reminders' days and how long an address is kept, as the server sends and sweeps", () => {
    expect(LEGAL_FACTS.buyerMail).toBe(BUYER_MAIL_FACTS);
    expect(BUYER_MAIL_FACTS.remindDays).toEqual([...REMINDER_STAGES]);
    expect(BUYER_MAIL_FACTS.keptAfterEndDays * DAY).toBe(BUYER_ENDED_KEPT_MS);
    expect(BUYER_MAIL_FACTS.unusedKeptDays * DAY).toBe(BUYER_UNUSED_KEPT_MS);
    expect(BUYER_MAIL_FACTS.codeRetryDays * DAY).toBe(CODE_MAIL_RETRY_MS);
  });

  it("quotes the lost-code link's minutes and a TV's unconfirmed address's hours", () => {
    expect(BUYER_MAIL_FACTS.lostLinkMinutes).toBe(LOST_LINK_MINUTES);
    expect(BUYER_MAIL_FACTS.lostLinkMinutes * 60_000).toBe(LOST_LINK_MS);
    expect(EMAIL_CONFIRM_HOURS * 3_600_000).toBe(HOUSEHOLD_CONFIRM_MS);
  });
});
