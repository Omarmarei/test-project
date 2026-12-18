'use client';

/**
 * The buy page `/buy` (RELAY steps 78w3, 78w3c, ADR-016 §F): the offers for the buyer's country;
 * an order whose code this browser keeps (30 days at most) before the tab goes to Paymentwall's
 * widget; and, back at `/buy?order=<id>` in any tab, the bounded poll until the order is paid,
 * then the code, a mail of it to oneself, how to use it on a TV, and "I've saved it", which
 * removes it from the browser. The flow is `flow.ts`'s; the words are `phone/catalog.ts`'s `buy.*`.
 *
 * Where the server can mail (`mail`, step 87b2) an optional address box comes before the offers:
 * the address shown back as the order will keep it, an address that isn't one said before any
 * order, and "It's a gift" (the code mail opens for a gift). With an address the code is mailed once paid, so the
 * paid view shows where and has no "Email this code to myself"; "Lost your code?" links to
 * `/buy/lost`. With the box empty, nothing about the buyer is asked or kept, as before. Where the
 * server can't mail (on Vercel until step 34), the page is as it was.
 *
 * Opened from a TV's QR (`/buy?h=<household>`, step 78w4a): the same offers "for your TV", the
 * payment for that household (no code, nothing kept, no poll), and back at `?paid=1` a line that
 * the TV unlocks by itself. A malformed `h`, or one the server doesn't know, says the link doesn't
 * work and offers the code's sale instead. (Step 87f2's reminders box there, from the QR's `&m=`,
 * went with decision 20's Q6, step 90b4: an `m` left in an old QR is ignored.)
 *
 * Where the buyer's country locks its codes to it (`locked`, step 90e), a line under the promise
 * says the codes work only on TVs there, and another under "It's a gift" says so for a gift.
 */
import type { LicenceProduct } from '@lablo/protocol';
import type { RefundLine, WarrantyLine } from '@lablo/protocol/refunds';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuyApi } from '../phone/api';
import { createBuyApi } from '../phone/api';
import type { MessageKey, Params } from '../phone/catalog';
import { t as translate } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { EMAIL_MAX, normalEmail } from '../subscribe/email';
import type { NoticeShown } from '../server/site-notice';
import { SiteHeader } from '../ui/SiteHeader';
import type { BuyView } from './flow';
import { firstView, pollOrder, startOrder, startTvOrder, viewAfterPoll } from './flow';
import { codeMailHref, groupVoucher, priceText } from './format';
import type { KeptOrder, StorageOf } from './keep';
import { forgetOrder, keepOrder, keptOrder, purgeKept } from './keep';
import type { BuyOffer } from './order';
import { isHouseholdId, isOrderId } from './order';
import { REFUND_KEYS, WARRANTY_KEYS } from './refund-keys';
import '../ui/page.css';
import './buy.css';

export interface BuyPageProps {
  readonly lang: Lang;
  /** The server's model: the offers for the buyer's country, or "unavailable" while the prices are refused. */
  readonly model: { readonly kind: 'unavailable' } | { readonly kind: 'open'; readonly offers: readonly BuyOffer[] };
  /** `?order=` as given (Paymentwall's success URL), or null. */
  readonly order: string | null;
  /** `?h=` as given (a TV's QR, step 78w4a: its household), or null. */
  readonly household?: string | null;
  /** The server knows no country for that household (or no such household): no price to show, so the page asks for a new QR. */
  readonly nowhere?: boolean;
  /** `?paid=1` (Paymentwall's success URL for a TV's QR). */
  readonly paid?: boolean;
  /** Whether the server can mail (step 87b2, `mailOffered`): the address box and "Lost your code?" show only then. */
  readonly mail?: boolean;
  /** The name of the country a code bought here is locked to (step 90e), in the page's language; null or absent: none. */
  readonly locked?: string | null;
  /** The refund line of the country the prices are for; absent: the country isn't known. */
  readonly refund?: RefundLine;
  /** The warranty line of that country, when its law gives one (`warrantyLine`); absent or null: none. */
  readonly warranty?: WarrantyLine | null;
  /** Support's address, for a lost code. */
  readonly contact: string;
  /** The site's footer with the legal pages' links, drawn by the server (step 89e): the legal text stays out of the page's script. */
  readonly footer?: ReactNode;
  /** The website's notice (step 94h3, `siteNotice`), drawn above the header. */
  readonly notice?: NoticeShown | null;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: BuyApi;
}

const NAME: Readonly<Record<LicenceProduct, MessageKey>> = { one: 'buy.one', home: 'buy.home', upgrade: 'buy.upgrade' };
const LINE: Readonly<Record<LicenceProduct, MessageKey>> = { one: 'buy.oneLine', home: 'buy.homeLine', upgrade: 'buy.upgradeLine' };

const localStore: StorageOf = () => window.localStorage;
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function BuyPage({ lang, model, order: givenOrder, household = null, nowhere = false, paid = false, mail = false, locked = null, refund = 'unknown', warranty = null, contact, footer, notice = null, api: givenApi }: BuyPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createBuyApi(), [givenApi]);
  // A TV's QR (step 78w4a) wins over an order: no code, no poll.
  const tv = household !== null && isHouseholdId(household) ? household : null;
  const order = household === null ? givenOrder : null;
  const [view, setView] = useState<BuyView>(() => firstView(order, household, paid, nowhere));
  const [canCopy, setCanCopy] = useState(false);
  const [copied, setCopied] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  // The address box (step 87b2): for an order of a code, where the server can mail.
  const box = mail && household === null;
  const [email, setEmail] = useState('');
  const [gift, setGift] = useState(false);
  const [emailBad, setEmailBad] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  // The address as the order will keep it, shown back as it's typed; null while it isn't one.
  const address = box ? normalEmail(email) : null;
  // A code bought here redeems only on a TV in this country (step 90e); a TV's QR sells no code.
  const lockedTo = household === null ? locked : null;
  const t = (key: MessageKey, params?: Params) => translate(lang, key, params);
  // Each time the view turns to `confirming` (the first view, or "Check again") is one bounded poll.
  const polling = order !== null && isOrderId(order) && view.kind === 'confirming';

  useEffect(() => {
    setCanCopy(typeof navigator !== 'undefined' && navigator.clipboard !== undefined);
    // Codes past their 30 days (and anything unreadable) leave this browser on each load.
    purgeKept(localStore, Date.now());
  }, []);

  // Each new view's title takes the focus (a screen reader reads where the page went), but not on the first view.
  useEffect(() => {
    if (shown.current !== null && shown.current !== view.kind) title.current?.focus();
    shown.current = view.kind;
  }, [view.kind]);

  useEffect(() => {
    if (!polling || order === null) return;
    const stop = { stopped: false };
    void pollOrder(api, order, wait, stop).then((result) => {
      if (!stop.stopped && result !== 'stopped') setView(viewAfterPoll(result, keptOrder(localStore, order, Date.now())));
    });
    return () => {
      stop.stopped = true;
    };
  }, [api, order, polling]);

  async function buy(product: LicenceProduct): Promise<void> {
    // An address that isn't one is said here, before any order (the order's route would refuse it).
    // An email field's value never has outer spaces (HTML's value sanitization): spaces alone are ''.
    if (box && email.trim() !== '' && address === null) {
      setEmailBad(true);
      emailInput.current?.focus();
      return;
    }
    setView({ kind: 'ordering', product });
    const choice = address === null ? null : { email: address, gift };
    // Only a TV's QR offers the upgrade (step 90c1); the server refuses it as a code (400).
    const started = tv !== null ? await startTvOrder(api, product, lang, tv) : product === 'upgrade' ? ({ kind: 'failed' } as const) : await startOrder(api, localStore, product, lang, Date.now(), choice);
    if (started.kind !== 'leave') {
      setView({ kind: started.kind });
      return;
    }
    setView({ kind: 'leaving' });
    window.location.assign(started.widget);
  }

  function checkAgain(): void {
    setView({ kind: 'confirming' });
  }

  // "I've saved it": the code leaves this browser; the page keeps it in memory for "Show the code again".
  function saved(kept: KeptOrder): void {
    if (order === null) return;
    forgetOrder(localStore, order);
    setView({ kind: 'saved', kept });
  }

  // A mis-tap's undo: the same entry again, with its first expiry.
  function showAgain(kept: KeptOrder): void {
    if (order === null) return;
    keepOrder(localStore, order, kept);
    // The copy button starts again from "Copy", not from the press before "I've saved it".
    setCopied(false);
    setView({ kind: 'paid', kept });
  }

  async function copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const keptQuery = tv !== null ? `&h=${tv}${paid ? '&paid=1' : ''}` : order !== null && isOrderId(order) ? `&order=${order}` : '';

  // Each view's title: the page's one `<h1>`, the same element in every view (it takes the focus as the view changes).
  function titleKey(): MessageKey {
    switch (view.kind) {
      case 'offers':
      case 'ordering':
        return tv === null || model.kind === 'unavailable' ? 'buy.title' : 'buy.tvTitle';
      case 'leaving':
      case 'limited':
      case 'dayLimit':
      case 'failed':
      case 'agree':
      case 'confirming':
      case 'late':
        return 'buy.title';
      case 'storage':
        return 'buy.storageTitle';
      case 'paid':
        return 'buy.paidTitle';
      case 'saved':
        return 'buy.savedTitle';
      case 'lost':
        return 'buy.lostTitle';
      case 'refunded':
        return 'buy.refundedTitle';
      case 'unknown':
        return 'buy.unknownTitle';
      case 'tvPaid':
        return 'buy.tvPaidTitle';
      case 'tvLink':
        return 'buy.tvLinkTitle';
    }
  }
  // What the page is doing, in one status line that every view keeps, under the title (step 89e): a
  // live region added together with its words is read out unreliably, so only its words change.
  const statusKey: MessageKey | null = view.kind === 'ordering' ? 'buy.ordering' : view.kind === 'leaving' ? 'buy.leaving' : view.kind === 'confirming' ? 'buy.confirming' : null;
  const again = (label: MessageKey, onClick: () => void, testId: string) => (
    <button type="button" className="site-page__button" onClick={onClick} data-testid={testId}>
      {t(label)}
    </button>
  );
  // A lost code: where the server can mail, "Lost your code?" (step 87b2: `/buy/lost`, a new code for an address given at the order), then support.
  const support = (
    <p className="site-page__p" data-testid="buy-support">
      {mail ? (
        <>
          <a href={`/buy/lost?lang=${lang}`} data-testid="buy-lost-link">
            {t('lost.name')}
          </a>{' '}
          {t('buy.lostHelp')}
        </>
      ) : (
        t('buy.lostWrite')
      )}{' '}
      <a href={`mailto:${contact}`} dir="ltr" translate="no" className="site-page__mail">
        {contact}
      </a>
    </p>
  );

  function emailBox(busy: boolean): ReactNode {
    return (
      <div className="site-page__card buy__email" data-testid="buy-email-box">
        <label className="buy__field" htmlFor="buy-email">
          {t('buy.emailLabel')}
        </label>
        <input
          ref={emailInput}
          id="buy-email"
          className="buy__input"
          type="email"
          name="email"
          dir="ltr"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={EMAIL_MAX}
          value={email}
          disabled={busy}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailBad(false);
          }}
          aria-describedby={emailBad ? 'buy-email-line buy-email-bad' : 'buy-email-line'}
          aria-invalid={emailBad ? true : undefined}
          data-testid="buy-email"
        />
        <p className="site-page__p site-page__muted" id="buy-email-line">
          {t('buy.emailLine')}
        </p>
        {emailBad ? (
          <p className="site-page__p site-page__warn" id="buy-email-bad" role="alert" data-testid="buy-email-bad">
            {t('buy.emailBad')}
          </p>
        ) : null}
        {address === null ? null : (
          <p className="site-page__p" data-testid="buy-email-to">
            {t('buy.emailTo')}
            <span className="site-page__address">
              <bdi dir="ltr" translate="no" data-testid="buy-email-shown">
                {address}
              </bdi>
            </span>
          </p>
        )}
        <label className="buy__tick">
          <input type="checkbox" className="buy__check" checked={gift} disabled={busy} onChange={(event) => setGift(event.target.checked)} data-testid="buy-gift" />
          <span>{t('buy.gift')}</span>
        </label>
        {lockedTo === null ? null : (
          <p className="site-page__p site-page__muted" data-testid="buy-gift-locked">
            {t('buy.giftLocked', { country: lockedTo })}
          </p>
        )}
      </div>
    );
  }

  function offers(): ReactNode {
    if (model.kind === 'unavailable') {
      return (
        <p className="site-page__p" data-testid="buy-unavailable">
          {t('buy.unavailable')}
        </p>
      );
    }
    const busy = view.kind === 'ordering';
    // A TV's QR (step 78w4a): the licence goes to the TV's code, and a One covers the TV that showed the QR (step 90b1).
    const line = (product: LicenceProduct): MessageKey => (tv !== null && product === 'one' ? 'buy.tvOneLine' : LINE[product]);
    return (
      <>
        {model.offers.length === 0 ? (
          <p className="site-page__p" data-testid="buy-none">
            {t('buy.none')}
          </p>
        ) : (
          <>
            {tv === null ? null : (
              <p className="site-page__p site-page__strong" data-testid="buy-tv">
                {t('buy.tvBody')}
              </p>
            )}
            {/* What each button below agrees to: it stands over them, on the same screen as the prices. */}
            <section className="site-page__card buy__box" aria-labelledby="buy-box-title" data-testid="buy-box">
              <h2 className="buy__name" id="buy-box-title">
                {t('buy.boxTitle')}
              </h2>
              <ul className="buy__facts" role="list">
                <li data-testid="buy-licence">{t('buy.boxLicence')}</li>
                <li data-testid="buy-promise">{t('buy.promise')}</li>
                <li data-testid="buy-tax">{t('buy.boxTax')}</li>
                <li data-testid="buy-refund">{t(REFUND_KEYS[refund])}</li>
                {warranty === null ? null : <li data-testid="buy-warranty">{t(WARRANTY_KEYS[warranty])}</li>}
              </ul>
              <p className="site-page__p" data-testid="buy-box-terms">
                {t('buy.boxTerms')}{' '}
                <a href={`/terms?lang=${lang}`} target="_blank" rel="noreferrer" data-testid="buy-terms-link">
                  {t('buy.boxRead')}
                </a>
              </p>
            </section>
            {lockedTo === null ? null : (
              <p className="site-page__p site-page__strong" data-testid="buy-locked">
                {t('buy.locked', { country: lockedTo })}
              </p>
            )}
            {box ? emailBox(busy) : null}
            {/* `role="list"`: Safari drops the list's role along with its bullets. Each button ("Buy for …") is described by its card's name. */}
            <ul className="buy__offers" role="list">
              {model.offers.map((offer) => (
                <li key={offer.product} className={`site-page__card buy__offer${offer.product === 'one' ? '' : ' buy__offer--home'}`} data-testid={`buy-offer-${offer.product}`}>
                  <h2 className="buy__name" id={`buy-name-${offer.product}`}>
                    {t(NAME[offer.product])}
                  </h2>
                  <p className="site-page__p site-page__muted">{t(line(offer.product))}</p>
                  <button type="button" className="site-page__button buy__offer-button" disabled={busy} onClick={() => void buy(offer.product)} aria-describedby={`buy-name-${offer.product}`} data-testid={`buy-${offer.product}`}>
                    {t('buy.buy', { price: priceText(lang, offer.amount, offer.currency) })}
                  </button>
                </li>
              ))}
            </ul>
            {tv === null ? (
              <>
                <h2 className="site-page__h2">{t('buy.howTitle')}</h2>
                <ol className="buy__steps">
                  <li>{t('buy.how1')}</li>
                  <li>{t('buy.how2')}</li>
                  <li>{t('buy.how3')}</li>
                </ol>
              </>
            ) : null}
          </>
        )}
        <p className="site-page__p site-page__muted" data-testid="buy-privacy">
          {t(box && model.offers.length > 0 ? 'buy.privacy' : 'buy.privacyNoEmail')}
        </p>
      </>
    );
  }

  function body(): ReactNode {
    switch (view.kind) {
      case 'offers':
      case 'ordering':
        return offers();
      // Leaving for the payment, and waiting for it: the status line under the title says it.
      case 'leaving':
      case 'confirming':
        return null;
      case 'storage':
        return (
          <>
            <p className="site-page__p">{t('buy.storage')}</p>
            {again('buy.tryAgain', () => setView({ kind: 'offers' }), 'buy-retry')}
          </>
        );
      case 'agree':
        return (
          <>
            <p className="site-page__p" role="alert" data-testid="buy-agree">
              {t('buy.agree')}
            </p>
            {again('buy.reload', () => window.location.reload(), 'buy-reload')}
          </>
        );
      case 'limited':
      case 'dayLimit':
      case 'failed':
        return (
          <>
            <p className="site-page__p" role="alert">
              {t(view.kind === 'limited' ? 'buy.limited' : view.kind === 'dayLimit' ? 'buy.dayLimit' : 'buy.failed')}
            </p>
            {again('buy.tryAgain', () => setView({ kind: 'offers' }), 'buy-retry')}
          </>
        );
      case 'late':
        return (
          <>
            <p className="site-page__p" data-testid="buy-late">
              {t('buy.late')}
            </p>
            {again('buy.checkAgain', checkAgain, 'buy-check')}
          </>
        );
      case 'paid':
        return (
          <>
            <p className="site-page__p site-page__muted" data-testid="buy-product">
              {t(NAME[view.kept.product])}
            </p>
            {/* The box is a group named by its label ("Your code"): a paragraph can't be named. */}
            <div className="site-page__code-box" role="group" aria-labelledby="buy-code-label" data-testid="buy-code-box">
              <p className="site-page__code-label" id="buy-code-label">
                {t('buy.codeLabel')}
              </p>
              <p className="site-page__code" dir="ltr" translate="no" data-testid="buy-code">
                {groupVoucher(view.kept.code)}
              </p>
              {canCopy || view.kept.email === undefined ? (
                <div className="site-page__actions">
                  {canCopy ? (
                    <button type="button" className="site-page__button site-page__button--quiet" onClick={() => void copy(view.kept.code)} data-testid="buy-copy">
                      {t(copied ? 'buy.copied' : 'buy.copy')}
                    </button>
                  ) : null}
                  {/* Mailed by us (step 87b2), or the buyer's own mail app's "Email this code to myself". */}
                  {view.kept.email === undefined ? (
                    <a className="site-page__button site-page__button--quiet" href={codeMailHref(lang, view.kept.code, view.kept.product)} data-testid="buy-mail">
                      {t('buy.mail')}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
            {view.kept.email === undefined ? null : (
              <p className="site-page__p" data-testid="buy-mailed">
                {t('buy.mailedTo')}
                <span className="site-page__address">
                  <bdi dir="ltr" translate="no" data-testid="buy-mailed-to">
                    {view.kept.email}
                  </bdi>
                </span>
              </p>
            )}
            <p className="site-page__p site-page__strong" data-testid="buy-keep">
              {t(view.kept.email === undefined ? 'buy.keep' : 'buy.keepMailed')}
            </p>
            <button type="button" className="site-page__button" onClick={() => saved(view.kept)} data-testid="buy-saved">
              {t('buy.saved')}
            </button>
            <p className="site-page__p">{t('buy.use')}</p>
            <p className="site-page__p">{t('buy.useLocked')}</p>
          </>
        );
      case 'saved':
        return (
          <>
            <p className="site-page__p">{t('buy.savedBody')}</p>
            <p className="site-page__p">{t('buy.use')}</p>
            <button type="button" className="site-page__button site-page__button--quiet" onClick={() => showAgain(view.kept)} data-testid="buy-show">
              {t('buy.showAgain')}
            </button>
            {support}
          </>
        );
      case 'lost':
        return (
          <>
            <p className="site-page__p">{t('buy.lost')}</p>
            {support}
          </>
        );
      case 'refunded':
        return <p className="site-page__p">{t('buy.refunded')}</p>;
      case 'unknown':
        return (
          <>
            <p className="site-page__p">{t('buy.unknown')}</p>
            <a className="site-page__button" href={`/buy?lang=${lang}`} data-testid="buy-again">
              {t('buy.again')}
            </a>
          </>
        );
      case 'tvPaid':
        return (
          <>
            <p className="site-page__p site-page__strong" data-testid="buy-tv-paid">
              {t('buy.tvPaid')}
            </p>
            <p className="site-page__p">{t('buy.tvPaidLate')}</p>
            <p className="site-page__p" data-testid="buy-support">
              {t('buy.tvHelp')}{' '}
              <a href={`mailto:${contact}`} dir="ltr" translate="no" className="site-page__mail">
                {contact}
              </a>
            </p>
          </>
        );
      case 'tvLink':
        return (
          <>
            <p className="site-page__p">{t('buy.tvLink')}</p>
            <a className="site-page__button" href={`/buy?lang=${lang}`} data-testid="buy-again">
              {t('buy.tvCode')}
            </a>
          </>
        );
    }
  }

  return (
    <div className="site site-page buy" lang={lang} dir={dirOf(lang)} data-testid="buy" data-view={view.kind} data-lang={lang}>
      <SiteHeader lang={lang} switchTestId="buy-switch" switchHref={(other) => `/buy?lang=${other}${keptQuery}`} notice={notice} />
      <main className="site-page__main">
        <h1 className="site-page__title" ref={title} tabIndex={-1} data-testid="buy-title">
          {t(titleKey())}
        </h1>
        <p className="site-page__status" role="status" data-testid="buy-status">
          {statusKey === null ? null : t(statusKey)}
        </p>
        {body()}
      </main>
      {footer}
    </div>
  );
}
