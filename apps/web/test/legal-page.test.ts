import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LegalDocId } from '@lablo/protocol/legal';
import { BUYER_MAIL_FACTS, EMAIL_CONFIRM_HOURS, LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT_MARK, LEGAL_FACTS, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import { LegalPage } from '../src/legal/LegalPage';
import { legalLangOf } from '../src/legal/legal-lang';
import { LANGS, otherLangs } from '../src/phone/lang';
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

/** The root's children that are elements, by test id or tag, in order. */
function layout(root: El): string[] {
  return root.children.flatMap((child) => (typeof child === 'string' ? [] : [child.attrs['data-testid'] ?? child.tag]));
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

      it(`draws /${id}?lang=${lang} in the new look (step 89f): the site's header, one <main> with the one <h1>, the site's footer, every mail link untranslated`, () => {
        const root = draw(lang, id);
        expect(root.getAttribute('class')).toBe('site site-page legal');
        expect(layout(root)).toEqual(['site-header', 'main', 'site-footer']);
        const main = root.querySelector(tag('main'))!;
        expect(main.getAttribute('class')).toBe('site-page__main');
        expect(root.querySelectorAll(tag('h1'))).toHaveLength(1);
        expect(main.querySelector(tag('h1'))!.getAttribute('data-testid')).toBe('legal-title');
        // The header's pills: this document in each other language (the page's own switch is gone).
        expect(root.querySelectorAll(testId('legal-switch'))).toHaveLength(1);
        const links = root.querySelector(testId('site-header'))!.querySelector(testId('legal-switch'))!.querySelectorAll(tag('a'));
        expect(links.map((link) => link.getAttribute('href'))).toEqual(otherLangs(lang).map((other) => `/${id}?lang=${other}`));
        // The footer's legal links, in the page's language.
        const footer = root.querySelector(testId('site-footer'))!;
        expect(footer.querySelector(testId('legal-foot-terms'))!.getAttribute('href')).toBe(`/terms?lang=${lang}`);
        expect(footer.querySelector(testId('legal-foot-privacy-link'))!.getAttribute('href')).toBe(`/privacy?lang=${lang}`);
        // The other document: a link on a line of its own (48 px in the e2e check), in the page's language.
        const other: LegalDocId = id === 'terms' ? 'privacy' : 'terms';
        const otherLink = main.querySelector(testId('legal-other'))!;
        expect(otherLink.getAttribute('class')).toBe('site-page__back legal__other');
        expect(otherLink.getAttribute('href')).toBe(`/${other}?lang=${lang}`);
        // Every mail link reads left to right and is not for a translator: one per paragraph that names the address, the contact line, the footer's.
        const isMail = (e: El) => e.tag === 'a' && (e.getAttribute('href') ?? '').startsWith('mailto:');
        const named = legalDoc(lang, id)
          .sections.flatMap((section) => section.paragraphs)
          .filter((paragraph) => paragraph.includes(LEGAL_CONTACT)).length;
        expect(main.querySelectorAll(isMail)).toHaveLength(named + 1);
        const mails = root.querySelectorAll(isMail);
        expect(mails).toHaveLength(named + 2);
        for (const mail of mails) expect([mail.getAttribute('href'), mail.getAttribute('dir'), mail.getAttribute('translate'), mail.textContent]).toEqual([`mailto:${LEGAL_CONTACT}`, 'ltr', 'no', LEGAL_CONTACT]);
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
