'use client';

/**
 * A household's reminders page (decision 16, RELAY step 87f2): `/remind?t=<link>&lang=`, the QR a
 * TV that holds a Lablo code shows (step 87g2). The phone gives an address for the reminders 30
 * and 7 days before the household's pass ends (`RemindForm`); the mail that follows asks to
 * confirm it on `/remind/confirm`. Where this server can't mail (`mailOffered`, not on Vercel until
 * step 34) the page says so and has no form. The link is in the page's address, so the page sends
 * no referrer and loads nothing from another host (next.config's `pageHeaders`; `noindex` in its
 * metadata).
 */
import type { ReactNode } from 'react';
import type { RemindApi } from '../phone/api';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import { RemindForm } from './RemindForm';
import '../ui/page.css';

export interface RemindPageProps {
  readonly lang: Lang;
  /** `?t=` as given, or null. */
  readonly link: string | null;
  /** Whether this server can mail (`mailOffered`). */
  readonly mail: boolean;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: RemindApi;
  /** The site's footer, drawn by the server (step 89e): its legal titles stay out of the page's script. */
  readonly footer?: ReactNode;
}

export function RemindPage({ lang, link, mail, api, footer }: RemindPageProps): ReactNode {
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="remind" data-lang={lang}>
      <SiteHeader lang={lang} switchTestId="remind-switch" switchHref={switchHref('/remind', { t: link })} />
      <main className="site-page__main">
        <h1 className="site-page__title" data-testid="remind-title">
          {t(lang, 'remind.ask.title')}
        </h1>
        <p className="site-page__p" data-testid="remind-line">
          {t(lang, 'remind.ask.line')}
        </p>
        {mail ? (
          <RemindForm lang={lang} link={link} prefix="remind" api={api} />
        ) : (
          <p className="home__note home__note--warn" role="status" data-testid="remind-off">
            {t(lang, 'sub.pressUnavailable')}
          </p>
        )}
        <a className="site-page__back" href={`/?lang=${lang}`} data-testid="remind-home">
          {t(lang, 'sub.home')}
        </a>
      </main>
      {footer}
    </div>
  );
}
