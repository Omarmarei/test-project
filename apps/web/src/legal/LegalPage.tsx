/**
 * `/terms` and `/privacy` (RELAY step 40d): the same words as the TV's Settings › "About Lablo"
 * (`@lablo/protocol/legal`, one source), as a plain page: no script, no cookie, nothing loaded
 * from another host. The language is the page's own (`lang` and `dir` on its root, since the
 * layout follows the browser's header alone); a link switches it. While the text is a draft
 * every page carries the mark.
 */
import type { ReactNode } from 'react';
import type { LegalDocId } from '@lablo/protocol/legal';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { LangLinks } from '../phone/LangSwitch';
import { legalLangOf, legalPath } from './legal-lang';
import './legal.css';

// The path of a document lives in legal-lang.ts since step 89a (the site's footer links it without this page's styles).
export { legalPath };

/** A paragraph with the contact address as a link: the address is left to right in both languages. */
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
      <a href={`mailto:${LEGAL_CONTACT}`} dir="ltr">
        {LEGAL_CONTACT}
      </a>
      {text.slice(at + LEGAL_CONTACT.length)}
    </p>
  );
}

/**
 * A document in the page's language `lang`: its text (and so the page's own `lang` and `dir`) is
 * `legalLangOf(lang)`'s; `data-lang` keeps the language asked for, which the links carry on.
 */
export function LegalPage({ lang, id }: { readonly lang: Lang; readonly id: LegalDocId }): ReactNode {
  const text = legalLangOf(lang);
  const chrome = LEGAL_CHROME[text];
  const doc = legalDoc(text, id);
  const other: LegalDocId = id === 'terms' ? 'privacy' : 'terms';
  return (
    <main className="legal" lang={text} dir={dirOf(text)} data-testid="legal" data-doc={id} data-lang={lang} data-text-lang={text}>
      <div className="legal__column">
        {LEGAL_DRAFT ? (
          <p className="legal__draft" data-testid="legal-draft">
            {LEGAL_DRAFT_MARK[text]}
          </p>
        ) : null}
        <h1 className="legal__title" data-testid="legal-title">
          {doc.title}
        </h1>
        <p className="legal__meta">
          {chrome.updated}
          {chrome.colon} <span dir="ltr">{LEGAL_UPDATED}</span>
        </p>
        <ul className="legal__nav">
          <li>
            <a href={`${legalPath(other)}?lang=${lang}`} data-testid="legal-other">
              {legalDoc(text, other).title}
            </a>
          </li>
          <li>
            <LangLinks lang={lang} label={t(text, 'lang.switch')} className="legal__langs" testId="legal-switch" href={(to) => `${legalPath(id)}?lang=${to}`} />
          </li>
        </ul>
        {doc.sections.map((section, n) => (
          <section key={n} className="legal__section" data-testid="legal-section">
            <h2 className="legal__heading">{section.heading}</h2>
            {section.paragraphs.map(paragraph)}
          </section>
        ))}
        <p className="legal__meta">
          {chrome.contact}
          {chrome.colon}{' '}
          <a href={`mailto:${LEGAL_CONTACT}`} dir="ltr">
            {LEGAL_CONTACT}
          </a>
        </p>
      </div>
    </main>
  );
}
