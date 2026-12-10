'use client';

/**
 * A household's confirmation page (decision 16, RELAY step 87f2): `/remind/confirm?t=<token>&lang=`,
 * the link in the mail `/remind` asks for. Mail scanners open links, so the page never acts on its
 * own: one button POSTs `/v1/buyer/confirm?t=` with the same token (step 87f1), then the page says
 * what happened (the reminders start, the link isn't valid any more, or try later, with the button
 * again). A token of the wrong shape gets "isn't valid" at once, with no request. The token is in
 * the page's address, so the page sends no referrer and loads nothing from another host
 * (next.config's `pageHeaders`; `noindex` in its metadata).
 */
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RemindApi } from '../phone/api';
import { createRemindApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { PressView } from '../subscribe/flow';
import { pressShown } from '../subscribe/flow';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import { firstConfirmView } from './flow';
import '../ui/form.css';
import '../ui/page.css';

/** The words under the button for each view after the press (none before it). */
export function confirmResultKey(view: PressView): MessageKey | null {
  switch (view) {
    case 'ready':
      return null;
    case 'pressing':
      return 'sub.pressing';
    case 'done':
      return 'remind.confirm.done';
    case 'dead':
      return 'remind.confirm.dead';
    case 'limited':
      return 'sub.pressLimited';
    case 'unavailable':
      return 'sub.pressUnavailable';
  }
}

export interface ConfirmPageProps {
  readonly lang: Lang;
  /** `?t=` as given, or null. */
  readonly token: string | null;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: RemindApi;
  /** The site's footer, drawn by the server (step 89e): its legal titles stay out of the page's script. */
  readonly footer?: ReactNode;
}

export function ConfirmPage({ lang, token, api: givenApi, footer }: ConfirmPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createRemindApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<PressView>(() => firstConfirmView(token));
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => setReady(true), []);

  async function press(): Promise<void> {
    if (token === null || view === 'pressing') return;
    setView('pressing');
    setView(await api.confirm(token));
    result.current?.focus();
  }

  const key = confirmResultKey(view);
  const warn = view === 'dead' || view === 'limited' || view === 'unavailable';
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="remind-confirm" data-lang={lang} data-view={view}>
      <SiteHeader lang={lang} switchTestId="remind-confirm-switch" switchHref={switchHref('/remind/confirm', { t: token })} />
      <main className="site-page__main">
        <h1 className="site-page__title" data-testid="remind-confirm-title">
          {t(lang, 'remind.confirm.title')}
        </h1>
        {pressShown(view) ? (
          <>
            <p className="site-page__p" data-testid="remind-confirm-line">
              {t(lang, 'remind.confirm.line')}
            </p>
            <button className="site-page__button" type="button" disabled={!ready || view === 'pressing'} onClick={() => void press()} data-testid="remind-confirm-press">
              {t(lang, 'remind.confirm.button')}
            </button>
          </>
        ) : null}
        <p ref={result} tabIndex={-1} className={`home__note${warn ? ' home__note--warn' : ''}`} role="status" data-testid="remind-confirm-result">
          {key === null ? '' : t(lang, key)}
        </p>
        <a className="site-page__back" href={`/?lang=${lang}`} data-testid="remind-confirm-home">
          {t(lang, 'sub.home')}
        </a>
      </main>
      {footer}
    </div>
  );
}
