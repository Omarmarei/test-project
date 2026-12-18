/**
 * The buyer's copy of the contract (`/receipt/<token>`, legal run Task 10 step 3), drawn on the
 * server: one column per language (`receiptLangs`: Arabic first for Egypt and the Gulf, then the
 * reader's), each with the same rows. A token that isn't signed, or names no paid purchase, gets
 * "isn't valid" with support's address. The page prints alone, without the header and the footer.
 */
import type { ReactNode } from 'react';
import type { Company } from '@lablo/protocol/legal-common';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { Receipt } from '../server/receipts';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import { PrintButton } from './PrintButton';
import { receiptLangs, receiptRows } from './view';
import '../ui/form.css';
import '../ui/page.css';
import './receipt.css';

export interface ReceiptPageProps {
  readonly lang: Lang;
  readonly token: string;
  /** The purchase and its seller; null: the link isn't valid. */
  readonly copy: { readonly receipt: Receipt; readonly company: Company } | null;
  readonly contact: string;
  readonly footer?: ReactNode;
  readonly notice?: NoticeShown | null;
}

function Column({ lang, receipt, company }: { readonly lang: Lang; readonly receipt: Receipt; readonly company: Company }): ReactNode {
  return (
    <section className="receipt__column" lang={lang} dir={dirOf(lang)} data-testid={`receipt-${lang}`}>
      <h2 className="receipt__heading">{t(lang, 'receipt.title')}</h2>
      <dl className="receipt__rows">
        {receiptRows(lang, receipt, company).map((row) => (
          <div className="receipt__row" key={row.id} data-testid={`receipt-${lang}-${row.id}`}>
            <dt>{row.label}</dt>
            <dd dir={row.dir} translate={row.dir === 'ltr' ? 'no' : undefined}>
              {row.href === undefined ? row.value : <a href={row.href}>{row.value}</a>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ReceiptPage({ lang, token, copy, contact, footer, notice = null }: ReceiptPageProps): ReactNode {
  const langs = copy === null ? [lang] : receiptLangs(copy.receipt.country, lang);
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="receipt" data-lang={lang} data-langs={langs.join(' ')}>
      <SiteHeader lang={lang} switchTestId="receipt-switch" switchHref={switchHref(`/receipt/${token}`)} notice={notice} />
      <main className="site-page__main receipt">
        <h1 className="site-page__title" data-testid="receipt-title">
          {t(lang, 'receipt.title')}
        </h1>
        {copy === null ? (
          <p className="home__note home__note--warn" role="status" data-testid="receipt-dead">
            {t(lang, 'receipt.dead')}{' '}
            <a href={`mailto:${contact}`} dir="ltr" translate="no" data-testid="receipt-contact">
              {contact}
            </a>
          </p>
        ) : (
          <>
            <p className="site-page__p receipt__intro">{t(lang, 'receipt.intro')}</p>
            <div className={`receipt__columns${langs.length > 1 ? ' receipt__columns--two' : ''}`}>
              {langs.map((each) => (
                <Column key={each} lang={each} receipt={copy.receipt} company={copy.company} />
              ))}
            </div>
            <PrintButton label={t(lang, 'receipt.print')} />
          </>
        )}
      </main>
      {footer}
    </div>
  );
}
