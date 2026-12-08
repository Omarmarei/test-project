'use client';

/**
 * The lost-code mail's link (decision 16, RELAY step 87e2): `/buy/lost/new?t=<token>&lang=`. Mail
 * scanners open links, so the page never acts on its own: one button POSTs
 * `/v1/licence/lost/new?t=` with the same token (step 87e1), which closes the old code and makes a
 * new one. The page then shows the new code once, as the buy page shows a code (three groups of
 * four, with the TV's steps), and says it was mailed too; or why there is none: a TV used the code
 * or the link was used (the server can't tell those apart), the order was refunded, or the link
 * expired, with the way back to `/buy/lost`. A token of the wrong shape gets "expired" at once,
 * with no request. The token is in the page's address, so the page sends no referrer and loads
 * nothing from another host (next.config's `pageHeaders`; `noindex` in its metadata).
 */
import type { ReactNode, Ref } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LicenceProduct } from '@lablo/protocol';
import { groupVoucher } from '../buy/format';
import type { LostApi } from '../phone/api';
import { createLostApi } from '../phone/api';
import type { MessageKey } from '../phone/catalog';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import type { LostNewView } from './flow';
import { firstLostNewView, lostPressShown } from './flow';
import '../home/home.css';

/** The words under the title for each view after the press (none before it). */
export function resultKey(view: LostNewView): MessageKey | null {
  switch (view) {
    case 'ready':
      return null;
    case 'pressing':
      return 'sub.pressing';
    case 'code':
      return 'lost.new.done';
    case 'used':
      return 'lost.new.used';
    case 'refunded':
      return 'lost.new.refunded';
    case 'dead':
      return 'lost.new.dead';
    case 'limited':
      return 'sub.pressLimited';
    case 'unavailable':
      return 'sub.pressUnavailable';
  }
}

const PRODUCT: Readonly<Record<LicenceProduct, MessageKey>> = { pass: 'buy.pass', lifetime: 'buy.lifetime' };

/** The new code and its product, once the press made them. */
export interface MadeCode {
  readonly code: string;
  readonly product: LicenceProduct;
}

export interface LostNewPageProps {
  readonly lang: Lang;
  /** `?t=` as given, or null. */
  readonly token: string | null;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: LostApi;
}

export function LostNewPage({ lang, token, api: givenApi }: LostNewPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createLostApi(), [givenApi]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<LostNewView>(() => firstLostNewView(token));
  const [made, setMade] = useState<MadeCode | null>(null);
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => setReady(true), []);

  async function press(): Promise<void> {
    if (token === null || view === 'pressing') return;
    setView('pressing');
    const answer = await api.press(token);
    if (answer.view === 'code') setMade({ code: answer.code, product: answer.product });
    setView(answer.view);
    result.current?.focus();
  }

  return <LostNewBody lang={lang} view={view} made={made} ready={ready} onPress={() => void press()} resultRef={result} />;
}

export interface LostNewBodyProps {
  readonly lang: Lang;
  readonly view: LostNewView;
  /** The new code, in the `code` view. */
  readonly made: MadeCode | null;
  /** Whether the page's script runs: the button waits for it. */
  readonly ready: boolean;
  readonly onPress: () => void;
  /** The result line, focused after the press. */
  readonly resultRef?: Ref<HTMLParagraphElement>;
}

/** What the page draws for a view: no state of its own, so tests draw each view to markup. */
export function LostNewBody({ lang, view, made, ready, onPress, resultRef }: LostNewBodyProps): ReactNode {
  const key = resultKey(view);
  const warn = view !== 'ready' && view !== 'pressing' && view !== 'code';
  return (
    <main className="home" lang={lang} dir={dirOf(lang)} data-testid="lost-new" data-lang={lang} data-view={view}>
      <div className="home__column">
        <h1 className="home__title home__title--page" data-testid="lost-new-title">
          {t(lang, view === 'code' ? 'lost.new.doneTitle' : 'lost.new.title')}
        </h1>
        {lostPressShown(view) ? (
          <>
            <p className="home__p" data-testid="lost-new-line">
              {t(lang, 'lost.new.line')}
            </p>
            <button className="home__button" type="button" disabled={!ready || view === 'pressing'} onClick={onPress} data-testid="lost-new-press">
              {t(lang, 'lost.new.button')}
            </button>
          </>
        ) : null}
        <p ref={resultRef} tabIndex={-1} className={`home__note${warn ? ' home__note--warn' : ''}`} role="status" data-testid="lost-new-result">
          {key === null ? '' : t(lang, key)}
          {view === 'dead' ? (
            <>
              {' '}
              <a href={`/buy/lost?lang=${lang}`} data-testid="lost-new-again">
                {t(lang, 'lost.name')}
              </a>
            </>
          ) : null}
        </p>
        {view === 'code' && made !== null ? (
          <>
            <p className="home__p home__muted" data-testid="lost-new-product">
              {t(lang, PRODUCT[made.product])}
            </p>
            <div className="home__code-box">
              <p className="home__code-label" id="lost-new-code-label">
                {t(lang, 'buy.codeLabel')}
              </p>
              <p className="home__code" dir="ltr" aria-labelledby="lost-new-code-label" data-testid="lost-new-code">
                {groupVoucher(made.code)}
              </p>
            </div>
            <p className="home__p" data-testid="lost-new-use">
              {t(lang, 'buy.use')}
            </p>
            <p className="home__p">{t(lang, 'buy.useLocked')}</p>
            {made.product === 'pass' ? (
              <p className="home__p" data-testid="lost-new-pass">
                {t(lang, 'buy.passStarts')}
              </p>
            ) : null}
          </>
        ) : null}
        <p className="home__p">
          <a className="home__back" href={`/?lang=${lang}`} data-testid="lost-new-home">
            {t(lang, 'sub.home')}
          </a>
        </p>
      </div>
    </main>
  );
}
