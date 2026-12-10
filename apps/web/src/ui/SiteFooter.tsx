/**
 * The site's footer in the new look (RELAY step 89a, docs/design/site-redesign.md "Shared
 * pieces"): the name, the store listing's "Important" sentence, the terms and the privacy policy
 * by their own titles, the contact address, and the draft mark while the legal text is a draft. The
 * links' test ids are the page's own, as today (`<testPrefix>-terms`, `-privacy-link`, `-contact`,
 * `-draft`).
 */
import type { ReactNode } from 'react';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { legalLangOf, legalPath } from '../legal/legal-lang';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import './site.css';

export function SiteFooter({ lang, testPrefix }: { readonly lang: Lang; readonly testPrefix: string }): ReactNode {
  const legal = legalLangOf(lang);
  // The legal text's own language where it isn't the page's (none since step 84e3; kept as the home page does).
  const legalTag = legal === lang ? undefined : legal;
  const chrome = LEGAL_CHROME[legal];
  return (
    <footer className="site-footer" data-testid="site-footer">
      <div className="site-footer__about">
        <span className="site-footer__name" translate="no">
          {t(lang, 'app.name')}
        </span>
        <p className="site-footer__note" data-testid="site-important">
          {t(lang, 'site.important')}
        </p>
      </div>
      <ul className="site-footer__links">
        <li lang={legalTag}>
          <a className="site-footer__link" href={`${legalPath('terms')}?lang=${lang}`} data-testid={`${testPrefix}-terms`}>
            {legalDoc(legal, 'terms').title}
          </a>
        </li>
        <li lang={legalTag}>
          <a className="site-footer__link" href={`${legalPath('privacy')}?lang=${lang}`} data-testid={`${testPrefix}-privacy-link`}>
            {legalDoc(legal, 'privacy').title}
          </a>
        </li>
        <li className="site-footer__contact" lang={legalTag}>
          {chrome.contact}
          {chrome.colon}{' '}
          <a className="site-footer__link site-footer__mail" href={`mailto:${LEGAL_CONTACT}`} dir="ltr" translate="no" data-testid={`${testPrefix}-contact`}>
            {LEGAL_CONTACT}
          </a>
        </li>
      </ul>
      {LEGAL_DRAFT ? (
        <p className="site-footer__draft" lang={legalTag} data-testid={`${testPrefix}-draft`}>
          {LEGAL_DRAFT_MARK[legal]}
        </p>
      ) : null}
    </footer>
  );
}
