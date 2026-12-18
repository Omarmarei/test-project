/**
 * "Your data"'s page (`/data/<token>`, legal run Task 11), drawn on the server: what our server keeps
 * about one device, by section (`dataSections`), with how to erase it and the address to write to.
 * A token that isn't signed, or has run out (10 minutes), gets "run out" with the address. It prints
 * alone, without the header and the footer (the copy's print rules, receipt.css).
 */
import type { ReactNode } from 'react';
import type { TvHeld } from '@lablo/protocol';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { PrintButton } from '../receipt/PrintButton';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import { dataSections } from './view';
import '../ui/form.css';
import '../ui/page.css';
import '../receipt/receipt.css';

export interface DataPageProps {
  readonly lang: Lang;
  readonly token: string;
  /** What is kept; null: the link isn't valid or has run out. */
  readonly held: TvHeld | null;
  readonly contact: string;
  readonly footer?: ReactNode;
  readonly notice?: NoticeShown | null;
}

/** Support's address: inline in a note, or (`own`) a link of its own under a paragraph, a whole tap high (the lost-code page's). */
function Contact({ contact, own = false }: { readonly contact: string; readonly own?: boolean }): ReactNode {
  return (
    <a className={own ? 'site-page__back site-page__mail' : undefined} href={`mailto:${contact}`} dir="ltr" translate="no" data-testid="data-contact">
      {contact}
    </a>
  );
}

export function DataPage({ lang, token, held, contact, footer, notice = null }: DataPageProps): ReactNode {
  const sections = held === null ? [] : dataSections(lang, held);
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="data" data-lang={lang}>
      <SiteHeader lang={lang} switchTestId="data-switch" switchHref={switchHref(`/data/${token}`)} notice={notice} />
      <main className="site-page__main receipt">
        <h1 className="site-page__title" data-testid="data-title">
          {t(lang, 'data.title')}
        </h1>
        {held === null ? (
          <p className="home__note home__note--warn" role="status" data-testid="data-dead">
            {t(lang, 'data.dead')} <Contact contact={contact} />
          </p>
        ) : (
          <>
            <p className="site-page__p receipt__intro">{t(lang, 'data.intro')}</p>
            {sections.length === 0 ? (
              <p className="site-page__p" data-testid="data-nothing">
                {t(lang, 'data.nothing')}
              </p>
            ) : (
              sections.map((section) => (
                <section className="receipt__column" key={section.id} data-testid={`data-${section.id}`}>
                  <h2 className="receipt__heading">{section.title}</h2>
                  <dl className="receipt__rows">
                    {section.rows.map((row) => (
                      <div className="receipt__row" key={row.id} data-testid={`data-${section.id}-${row.id}`}>
                        <dt>{row.label}</dt>
                        <dd dir={row.dir} translate={row.dir === 'ltr' ? 'no' : undefined}>
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))
            )}
            <p className="site-page__p" data-testid="data-erase">
              {t(lang, 'data.erase')}
            </p>
            <p className="site-page__p" data-testid="data-write">
              {t(lang, 'data.write')}
            </p>
            <Contact contact={contact} own />
            <PrintButton label={t(lang, 'receipt.print')} testId="data-print" />
          </>
        )}
      </main>
      {footer}
    </div>
  );
}
