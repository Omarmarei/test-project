'use client';

/**
 * A buyer's stop page (decision 16, RELAY step 87a2): `/remind/stop?t=<token>&lang=en|ar|fr|es`, the
 * link in every mail about a purchase. Mail scanners open links, so the page never acts on its
 * own: one button POSTs `/v1/buyer/stop?t=` with the same token, then the page says what happened
 * (done, the link isn't valid any more, or try later, with the button again). Before the press it
 * warns that "Lost your code?" ends for the address too. A token of the wrong shape gets "isn't
 * valid" at once, with no request. The token is in the page's address, so the page sends no
 * referrer and loads nothing from another host (next.config's `pageHeaders`; `noindex` in its
 * metadata). The mail's one-click `List-Unsubscribe-Post` goes straight to the route instead.
 */
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuyerMailApi } from '../phone/api';
import { createBuyerMailApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { PressView } from '../subscribe/flow';
import { pressShown } from '../subscribe/flow';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import { firstStopView } from './flow';
import '../ui/form.css';
import '../ui/page.css';

/** The words under the button for each view after the press (none before it). */
function resultKey(view: PressView): MessageKey | null {
  switch (view) {
    case 'ready':
      return null;
    case 'pressing':
      return 'sub.pressing';
    case 'done':
      return 'remind.stop.done';
    case 'dead':
      return 'remind.stop.dead';
    case 'limited':
      return 'sub.pressLimited';
    case 'unavailable':
      return 'sub.pressUnavailable';
  }
}

export interface StopPageProps {
  readonly lang: Lang;
  /** `?t=` as given, or null. */
  readonly token: string | null;
  /** Support's address, for a link that isn't valid. */
  readonly contact: string;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: BuyerMailApi;
  /** The site's footer, drawn by the server (step 89e): its legal titles stay out of the page's script. */
  readonly footer?: ReactNode;
  /** The website's notice (step 94h3, `siteNotice`), drawn above the header. */
  readonly notice?: NoticeShown | null;
}

export function StopPage({ lang, token, contact, api: givenApi, footer, notice = null }: StopPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createBuyerMailApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<PressView>(() => firstStopView(token));
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => setReady(true), []);

  async function press(): Promise<void> {
    if (token === null || view === 'pressing') return;
    setView('pressing');
    setView(await api.stop(token));
    result.current?.focus();
  }

  const key = resultKey(view);
  const warn = view === 'dead' || view === 'limited' || view === 'unavailable';
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="remind-stop" data-lang={lang} data-view={view}>
      <SiteHeader lang={lang} switchTestId="remind-stop-switch" switchHref={switchHref('/remind/stop', { t: token })} notice={notice} />
      <main className="site-page__main">
        <h1 className="site-page__title" data-testid="remind-stop-title">
          {t(lang, 'remind.stop.title')}
        </h1>
        {pressShown(view) ? (
          <>
            <p className="site-page__p" data-testid="remind-stop-line">
              {t(lang, 'remind.stop.line')}
            </p>
            <p className="home__note home__note--warn" data-testid="remind-stop-lost">
              {t(lang, 'remind.stop.lost')}
            </p>
            <button className="site-page__button" type="button" disabled={!ready || view === 'pressing'} onClick={() => void press()} data-testid="remind-stop-press">
              {t(lang, 'remind.stop.button')}
            </button>
          </>
        ) : null}
        <p ref={result} tabIndex={-1} className={`home__note${warn ? ' home__note--warn' : ''}`} role="status" data-testid="remind-stop-result">
          {key === null ? '' : t(lang, key)}
          {view === 'dead' ? (
            <>
              {' '}
              <a href={`mailto:${contact}`} dir="ltr" translate="no" data-testid="remind-stop-contact">
                {contact}
              </a>
            </>
          ) : null}
        </p>
        <a className="site-page__back" href={`/?lang=${lang}`} data-testid="remind-stop-home">
          {t(lang, 'sub.home')}
        </a>
      </main>
      {footer}
    </div>
  );
}
