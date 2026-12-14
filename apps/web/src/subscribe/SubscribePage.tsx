'use client';

/**
 * The two pages the email updates' mail links to (RELAY step 83c2): `/subscribe/confirm` and
 * `/subscribe/stop`, each `?t=<token>&lang=en|ar|fr|es`. Mail scanners open links, so the page never acts
 * on its own: one button POSTs `/v1/subscribe/<action>?t=` with the same token, then the page says
 * what happened (done, the link isn't valid any more, or try later, with the button again). A
 * token of the wrong shape gets "isn't valid" at once, with no request. The token is in the
 * page's address, so the page sends no referrer and loads nothing from another host (next.config's
 * `pageHeaders`; `noindex` in its metadata).
 */
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubscribeApi } from '../phone/api';
import { createSubscribeApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { PressView, SubscribeAction } from './flow';
import { firstPressView, pressShown } from './flow';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import { switchHref } from '../ui/switch-href';
import '../ui/form.css';
import '../ui/page.css';

interface ActionWords {
  readonly title: MessageKey;
  readonly line: MessageKey;
  readonly button: MessageKey;
  readonly done: MessageKey;
  readonly dead: MessageKey;
}

export const ACTION_WORDS: Readonly<Record<SubscribeAction, ActionWords>> = {
  confirm: { title: 'sub.confirm.title', line: 'sub.confirm.line', button: 'sub.confirm.button', done: 'sub.confirm.done', dead: 'sub.confirm.dead' },
  stop: { title: 'sub.stop.title', line: 'sub.stop.line', button: 'sub.stop.button', done: 'sub.stop.done', dead: 'sub.stop.dead' },
};

/** The words under the button for each view after the press (none before it). */
function resultKey(action: SubscribeAction, view: PressView): MessageKey | null {
  switch (view) {
    case 'ready':
      return null;
    case 'pressing':
      return 'sub.pressing';
    case 'done':
      return ACTION_WORDS[action].done;
    case 'dead':
      return ACTION_WORDS[action].dead;
    case 'limited':
      return 'sub.pressLimited';
    case 'unavailable':
      return 'sub.pressUnavailable';
  }
}

export interface SubscribePageProps {
  readonly lang: Lang;
  readonly action: SubscribeAction;
  /** `?t=` as given, or null. */
  readonly token: string | null;
  /** How long a confirmation link works (legal.ts's `EMAIL_CONFIRM_HOURS`, from the server). */
  readonly hours: number;
  /** Support's address, for a stop link that isn't valid. */
  readonly contact: string;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: SubscribeApi;
  /** The site's footer, drawn by the server (step 89e): its legal titles stay out of the page's script. */
  readonly footer?: ReactNode;
  /** The website's notice (step 94h3, `siteNotice`), drawn above the header. */
  readonly notice?: NoticeShown | null;
}

export function SubscribePage({ lang, action, token, hours, contact, api: givenApi, footer, notice = null }: SubscribePageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createSubscribeApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<PressView>(() => firstPressView(action, token));
  const result = useRef<HTMLParagraphElement>(null);
  const words = ACTION_WORDS[action];

  useEffect(() => setReady(true), []);

  async function press(): Promise<void> {
    if (token === null || view === 'pressing') return;
    setView('pressing');
    const answer = await api.press(action, token);
    setView(answer);
    result.current?.focus();
  }

  const key = resultKey(action, view);
  const warn = view === 'dead' || view === 'limited' || view === 'unavailable';
  return (
    <div className="site site-page" lang={lang} dir={dirOf(lang)} data-testid="subscribe" data-action={action} data-lang={lang} data-view={view}>
      <SiteHeader lang={lang} switchTestId="subscribe-switch" switchHref={switchHref(`/subscribe/${action}`, { t: token })} notice={notice} />
      <main className="site-page__main">
        <h1 className="site-page__title" data-testid="subscribe-title">
          {t(lang, words.title)}
        </h1>
        {pressShown(view) ? (
          <>
            <p className="site-page__p" data-testid="subscribe-line">
              {t(lang, words.line)}
            </p>
            <button className="site-page__button" type="button" disabled={!ready || view === 'pressing'} onClick={() => void press()} data-testid="subscribe-press">
              {t(lang, words.button)}
            </button>
          </>
        ) : null}
        <p ref={result} tabIndex={-1} className={`home__note${warn ? ' home__note--warn' : ''}`} role="status" data-testid="subscribe-result">
          {key === null ? '' : t(lang, key, { hours })}
          {view === 'dead' && action === 'stop' ? (
            <>
              {' '}
              <a href={`mailto:${contact}`} dir="ltr" translate="no" data-testid="subscribe-contact">
                {contact}
              </a>
            </>
          ) : null}
        </p>
        <a className="site-page__back" href={`/?lang=${lang}`} data-testid="subscribe-home">
          {t(lang, 'sub.home')}
        </a>
      </main>
      {footer}
    </div>
  );
}
