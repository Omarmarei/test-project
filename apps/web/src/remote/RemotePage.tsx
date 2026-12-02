'use client';

/**
 * The remote page `/r` (RELAY step 77d2, ADR-017): the phone's end of the TV's phone remote. The TV's
 * QR opens it with the room and the TV's key in the fragment; `remote.ts` joins the room with this
 * phone's seat key for it (`seats.ts`, in `localStorage`) over the page's one socket (`socket.ts`),
 * and `state.ts` turns what the client says into the view. The remote's pad and keyboard come in
 * steps 78b and 78c. Every text comes from `catalog.ts`.
 */
import type { ReactNode, RefObject } from 'react';
import { useEffect, useReducer, useRef } from 'react';
import type { MessageKey } from '../phone/catalog';
import { t as translate } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { PhoneEndReason } from './phone-relay';
import type { Remote } from './remote';
import { startRemote } from './remote';
import type { SeatStorage } from './seats';
import { Seats } from './seats';
import { browserSocket } from './socket';
import type { RemoteLink, RemoteView } from './state';
import { END_ACTIONS, initialRemoteState, reduceRemote } from './state';
import '../phone/phone.css';

export interface RemotePageProps {
  readonly initialLang: Lang;
  /** The relay's http(s) origin: the build's `LABLO_RELAY_ORIGIN`. */
  readonly base: string;
}

const END_TEXT: Readonly<Record<PhoneEndReason, { readonly title: MessageKey; readonly body: MessageKey; readonly action?: MessageKey }>> = {
  time: { title: 'remote.timeTitle', body: 'remote.time' },
  gone: { title: 'remote.goneTitle', body: 'remote.gone' },
  taken: { title: 'remote.takenTitle', body: 'remote.taken' },
  replaced: { title: 'remote.replacedTitle', body: 'remote.replaced', action: 'remote.replacedAction' },
  refused: { title: 'remote.refusedTitle', body: 'remote.refused' },
  declined: { title: 'remote.declinedTitle', body: 'remote.declined', action: 'remote.declinedAction' },
  bye: { title: 'remote.byeTitle', body: 'remote.bye' },
  version: { title: 'remote.versionTitle', body: 'remote.version', action: 'remote.versionAction' },
};

const LINK_TEXT: Readonly<Record<RemoteLink, MessageKey>> = { up: 'remote.up', down: 'remote.down', away: 'remote.away' };

/** The page's `localStorage`, or null where the browser refuses it. */
function pageStorage(): SeatStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function RemotePage({ initialLang, base }: RemotePageProps): ReactNode {
  const [state, dispatch] = useReducer(reduceRemote, initialLang, initialRemoteState);
  const { lang, view } = state;
  const t = (key: MessageKey): string => translate(lang, key);
  const remote = useRef<Remote | null>(null);
  const langNow = useRef<Lang>(initialLang);

  // The link in the fragment, joined once; closed when the page goes, joined again when it comes back
  // from the back-forward cache. A new QR opened in this tab changes only the fragment: load it again.
  useEffect(() => {
    const started = startRemote(window.location.hash, { base, lang: () => langNow.current, seats: new Seats(pageStorage()), socket: browserSocket, dispatch });
    remote.current = started;
    const onHide = (): void => started.close();
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) started.rejoin();
    };
    const onHash = (): void => window.location.reload();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('hashchange', onHash);
      started.close();
      remote.current = null;
    };
  }, [base]);

  // The document's language follows the page's; a join after a switch speaks the new one.
  useEffect(() => {
    langNow.current = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
    document.title = translate(lang, 'remote.meta.title');
  }, [lang]);

  // A new view takes the focus to its heading (a screen reader starts there).
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(view.kind);
  useEffect(() => {
    if (shown.current === view.kind) return;
    shown.current = view.kind;
    heading.current?.focus();
  }, [view.kind]);

  // The language in the query, the fragment kept: a reload must find the room again.
  const toggleLang = (): void => {
    const next: Lang = lang === 'en' ? 'ar' : 'en';
    dispatch({ type: 'lang', lang: next });
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  };

  const act = (why: PhoneEndReason): void => {
    if (END_ACTIONS[why] === 'reload') window.location.reload();
    else remote.current?.rejoin();
  };

  return (
    <div className="phone" lang={lang} dir={dirOf(lang)} data-testid="remote" data-view={view.kind}>
      <header className="phone__header">
        <span className="phone__brand">{t('app.name')}</span>
        <button type="button" className="phone__link" lang={lang === 'en' ? 'ar' : 'en'} onClick={toggleLang} data-testid="lang">
          {t('lang.other')}
        </button>
      </header>
      <main className="phone__main">{body(view, t, heading, act)}</main>
    </div>
  );
}

type T = (key: MessageKey) => string;

function card(t: T, heading: RefObject<HTMLHeadingElement | null>, title: MessageKey, children: ReactNode): ReactNode {
  return (
    <section className="phone__card">
      <h1 ref={heading} tabIndex={-1} className="phone__title">
        {t(title)}
      </h1>
      {children}
    </section>
  );
}

/** The six digits, as the TV shows them: two groups of three, left to right in both languages. */
function Sas({ sas, t }: { readonly sas: string; readonly t: T }): ReactNode {
  return (
    <p className="phone__sas-row">
      <span className="phone__label">{t('remote.number')}</span>
      <span className="phone__sas" dir="ltr" translate="no" data-testid="sas">
        {`${sas.slice(0, 3)} ${sas.slice(3)}`}
      </span>
    </p>
  );
}

function body(view: RemoteView, t: T, heading: RefObject<HTMLHeadingElement | null>, act: (why: PhoneEndReason) => void): ReactNode {
  switch (view.kind) {
    case 'starting':
      return null;
    case 'bad':
      return card(t, heading, 'remote.badTitle', <p role="alert">{t('remote.bad')}</p>);
    case 'connecting':
      return card(
        t,
        heading,
        'remote.title',
        <p role="status" className="phone__muted" data-testid="status">
          {t('remote.connecting')}
        </p>,
      );
    case 'waiting':
      return card(
        t,
        heading,
        'remote.title',
        <>
          <p role="status" data-testid="status">
            {t('remote.waiting')}
          </p>
          <p className="phone__muted">{t('remote.waitingHint')}</p>
        </>,
      );
    case 'pairing':
      return card(
        t,
        heading,
        'remote.pairingTitle',
        <>
          <Sas sas={view.sas} t={t} />
          <p role="status" data-testid="status">
            {t('remote.pairing')}
          </p>
          <p className="phone__private">{t('remote.private')}</p>
        </>,
      );
    case 'connected':
      return card(
        t,
        heading,
        'remote.connectedTitle',
        <>
          <p role="status" aria-live="polite" className={view.link === 'up' ? 'phone__result' : 'phone__muted'} data-testid="status" data-link={view.link}>
            {t(LINK_TEXT[view.link])}
          </p>
          <p className="phone__private">{t('remote.private')}</p>
        </>,
      );
    case 'ended': {
      const text = END_TEXT[view.why];
      return card(
        t,
        heading,
        text.title,
        <>
          <p role="status" data-testid="status" data-why={view.why}>
            {t(text.body)}
          </p>
          {text.action === undefined ? null : (
            <button type="button" className="phone__button" onClick={() => act(view.why)} data-testid="action">
              {t(text.action)}
            </button>
          )}
        </>,
      );
    }
  }
}
