/**
 * `/terms` and `/privacy` (RELAY step 40d; the new look since step 89f): the same words as the TV's
 * Settings › "About Lablo" (`@lablo/protocol/legal`, one source), as a reading page: the site's
 * header and footer, one 44rem column, a hairline between sections. No script, no cookie, nothing
 * loaded from another host. The language is the page's own (`lang` and `dir` on its root, since the
 * layout follows the browser's header alone); the header's pills switch it. No "Draft for counsel"
 * mark here (Omar, 2026-12-10): the TV's "About Lablo" keeps it while `LEGAL_DRAFT` is true.
 */
import type { ReactNode } from 'react';
import type { LegalDocId } from '@lablo/protocol/legal';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import { dirOf } from '../phone/lang';
import type { Lang } from '../phone/lang';
import { SiteFooter } from '../ui/SiteFooter';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { legalLangOf, legalPath } from './legal-lang';
import '../ui/page.css';
import './legal.css';

// The path of a document lives in legal-lang.ts since step 89a (the site's footer links it without this page's styles).
export { legalPath };

/** The contact address as a mail link: left to right in every language, and not for a translator. */
function mailLink(): ReactNode {
  return (
    <a href={`mailto:${LEGAL_CONTACT}`} dir="ltr" translate="no">
      {LEGAL_CONTACT}
    </a>
  );
}

/** A paragraph, with the contact address in it as a link. */
function paragraph(text: string, n: number): ReactNode {
  const at = text.indexOf(LEGAL_CONTACT);
  if (at < 0) {
    return (
      <p key={n} className="legal__p">
        {text}
      </p>
    );
  }
  return (
    <p key={n} className="legal__p">
      {text.slice(0, at)}
      {mailLink()}
      {text.slice(at + LEGAL_CONTACT.length)}
    </p>
  );
}

/**
 * A document in the page's language `lang`: its text (and so the page's own `lang` and `dir`) is
 * `legalLangOf(lang)`'s; `data-lang` keeps the language asked for, which the links carry on. The
 * server draws it whole (the footer holds the legal text too): no `'use client'` here.
 */
export function LegalPage({ lang, id, notice = null }: { readonly lang: Lang; readonly id: LegalDocId; readonly notice?: NoticeShown | null }): ReactNode {
  const text = legalLangOf(lang);
  const chrome = LEGAL_CHROME[text];
  const doc = legalDoc(text, id);
  const other: LegalDocId = id === 'terms' ? 'privacy' : 'terms';
  return (
    <div className="site site-page legal" lang={text} dir={dirOf(text)} data-testid="legal" data-doc={id} data-lang={lang} data-text-lang={text}>
      <SiteHeader lang={lang} switchTestId="legal-switch" switchHref={(to) => `${legalPath(id)}?lang=${to}`} notice={notice} />
      <main className="site-page__main">
        <h1 className="site-page__title legal__title" data-testid="legal-title">
          {doc.title}
        </h1>
        <p className="legal__meta">
          {chrome.updated}
          {chrome.colon} <span dir="ltr">{LEGAL_UPDATED}</span>
        </p>
        <a className="site-page__back legal__other" href={`${legalPath(other)}?lang=${lang}`} data-testid="legal-other">
          {legalDoc(text, other).title}
        </a>
        {doc.sections.map((section, n) => (
          <section key={n} className="legal__section" data-testid="legal-section">
            <h2 className="legal__heading">{section.heading}</h2>
            {section.paragraphs.map(paragraph)}
          </section>
        ))}
        <p className="legal__meta">
          {chrome.contact}
          {chrome.colon} {mailLink()}
        </p>
      </main>
      <SiteFooter lang={lang} testPrefix="legal-foot" />
    </div>
  );
}
