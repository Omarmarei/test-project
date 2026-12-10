/**
 * The site's header in the new look (RELAY step 89a, docs/design/site-redesign.md "Shared
 * pieces"): the mark and the name as a link home (not the page's `<h1>`), then whatever the page
 * adds (the home page's section links and its button, 89d), then the other three languages as
 * pills: the same links as each page's switch today, each in its own name with its `lang`, `dir`
 * and `hreflang`, and no script. They wrap on a narrow phone. A page keeps its switch's test id
 * and its addresses (`switchTestId`, `switchHref`).
 */
import type { ReactNode } from 'react';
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
  readonly children?: ReactNode;
}

export function SiteHeader({ lang, switchTestId, switchHref, children }: SiteHeaderProps): ReactNode {
  return (
    <header className="site-header" data-testid="site-header">
      <a className="site-header__home" href={`/?lang=${lang}`} data-testid="site-home">
        <Mark />
        <span translate="no">{t(lang, 'app.name')}</span>
      </a>
      {children}
      <LangLinks lang={lang} label={t(lang, 'lang.switch')} className="site-header__langs" itemClassName="site-lang" testId={switchTestId} href={switchHref} />
    </header>
  );
}
