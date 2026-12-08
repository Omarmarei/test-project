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
import { RemindForm } from './RemindForm';
import '../home/home.css';

export interface RemindPageProps {
  readonly lang: Lang;
  /** `?t=` as given, or null. */
  readonly link: string | null;
  /** Whether this server can mail (`mailOffered`). */
  readonly mail: boolean;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: RemindApi;
}

export function RemindPage({ lang, link, mail, api }: RemindPageProps): ReactNode {
  return (
    <main className="home" lang={lang} dir={dirOf(lang)} data-testid="remind" data-lang={lang}>
      <div className="home__column">
        <h1 className="home__title home__title--page" data-testid="remind-title">
          {t(lang, 'remind.ask.title')}
        </h1>
        <p className="home__p" data-testid="remind-line">
          {t(lang, 'remind.ask.line')}
        </p>
        {mail ? (
          <RemindForm lang={lang} link={link} prefix="remind" api={api} />
        ) : (
          <p className="home__note home__note--warn" role="status" data-testid="remind-off">
            {t(lang, 'sub.pressUnavailable')}
          </p>
        )}
        <p className="home__p">
          <a className="home__back" href={`/?lang=${lang}`} data-testid="remind-home">
            {t(lang, 'sub.home')}
          </a>
        </p>
      </div>
    </main>
  );
}
