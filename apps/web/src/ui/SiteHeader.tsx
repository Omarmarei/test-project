/**
 * The site's header in the new look (RELAY step 89a, docs/design/site-redesign.md "Shared
 * pieces"): the mark and the name as a link home (not the page's `<h1>`), then whatever the page
 * adds (the home page's section links and its button, 89d), then the other three languages as
 * pills: the same links as each page's switch today, each in its own name with its `lang`, `dir`
 * and `hreflang`, and no script. They wrap on a narrow phone. A page keeps its switch's test id
 * and its addresses (`switchTestId`, `switchHref`).
 */
import type { ReactNode } from 'react';
import type { NoticeShown } from '../server/site-notice';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { LangLinks } from '../phone/LangSwitch';
import { Mark } from './Mark';
import './site.css';

export interface SiteHeaderProps {
  readonly lang: Lang;
  /** The language switch's test id (each choice's is `<id>-<lang>`): the page's own, as today. */
  readonly switchTestId: string;
  /** The page's address in another language. */
  readonly switchHref: (other: Lang) => string;
  /**
   * The id of the page's `<main>`, for a skip link before everything else (step 89d): only on a page
   * whose header carries section links, so a keyboard needn't pass them on every visit. It stays out
   * of sight until it has the focus.
   */
  readonly skipTo?: string;
  /**
   * The website's notice (step 94h3, `siteNotice`): a line above the header, in its own language
   * and direction (the English on a page whose language the notice lacks). None while unset.
   */
  readonly notice?: NoticeShown | null;
  readonly children?: ReactNode;
}

export function SiteHeader({ lang, switchTestId, switchHref, skipTo, notice, children }: SiteHeaderProps): ReactNode {
  return (
    <>
      {notice === undefined || notice === null ? null : (
        <p className="site-notice" role="note" lang={notice.lang} dir={notice.dir} data-testid="site-notice">
          {notice.text}
        </p>
      )}
      <header className="site-header" data-testid="site-header">
        {skipTo === undefined ? null : (
          <a className="site-skip" href={`#${skipTo}`} data-testid="site-skip">
            {t(lang, 'site.skip')}
          </a>
        )}
        <a className="site-header__home" href={`/?lang=${lang}`} data-testid="site-home">
          <Mark />
          <span translate="no">{t(lang, 'app.name')}</span>
        </a>
        {children}
        <LangLinks lang={lang} label={t(lang, 'lang.switch')} className="site-header__langs" itemClassName="site-lang" testId={switchTestId} href={switchHref} />
      </header>
    </>
  );
}
