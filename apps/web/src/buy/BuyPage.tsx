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
 * order, and "It's a gift" (no reminders). With an address the code is mailed once paid, so the
 * paid view shows where and has no "Email this code to myself"; "Lost your code?" links to
 * `/buy/lost`. With the box empty, nothing about the buyer is asked or kept, as before. Where the
 * server can't mail (on Vercel until step 34), the page is as it was.
 *
 * Opened from a TV's QR (`/buy?h=<household>`, step 78w4a): the same offers "for your TV", the
 * payment for that household (no code, nothing kept, no poll), and back at `?paid=1` a line that
 * the TV unlocks by itself. A malformed `h`, or one the server doesn't know, says the link doesn't
 * work and offers the code's sale instead. A TV's QR with the household's mail link (`&m=`, step
 * 87f2) also has a box of its own before the offers: an address for that household's reminders,
 * sent by itself (`RemindForm`, `/v1/buyer/remind`) before Buy leaves the page; the order's body
 * stays as it was.
 */
import type { LicenceProduct } from '@lablo/protocol';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuyApi, RemindApi } from '../phone/api';
import { createBuyApi } from '../phone/api';
import type { MessageKey, Params } from '../phone/catalog';
import { t as translate } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { LangLinks } from '../phone/LangSwitch';
import { RemindForm } from '../remind/RemindForm';
import { EMAIL_MAX, normalEmail } from '../subscribe/email';
import type { BuyView } from './flow';
import { firstView, pollOrder, startOrder, startTvOrder, viewAfterPoll } from './flow';
import { codeMailHref, groupVoucher, priceText } from './format';
import type { KeptOrder, StorageOf } from './keep';
import { forgetOrder, keepOrder, keptOrder, purgeKept } from './keep';
import type { BuyOffer } from './order';
import { isHouseholdId, isOrderId } from './order';
import '../home/home.css';
import './buy.css';

export interface BuyPageProps {
  readonly lang: Lang;
  /** The server's model: the offers for the buyer's country, or "unavailable" while the prices are refused. */
  readonly model: { readonly kind: 'unavailable' } | { readonly kind: 'open'; readonly offers: readonly BuyOffer[] };
  /** `?order=` as given (Paymentwall's success URL), or null. */
  readonly order: string | null;
  /** `?h=` as given (a TV's QR, step 78w4a: its household), or null. */
  readonly household?: string | null;
  /** `?paid=1` (Paymentwall's success URL for a TV's QR). */
  readonly paid?: boolean;
  /** Whether the server can mail (step 87b2, `mailOffered`): the address box and "Lost your code?" show only then. */
  readonly mail?: boolean;
  /**
   * A TV's QR with `&m=` (step 87f1): the household's mail link, already checked by the server for
   * that household (`householdMailLink`), else null. Step 87f2's address box for the reminders
   * shows with it.
   */
  readonly mailLink?: string | null;
  /** Support's address, for a lost code. */
  readonly contact: string;
  /** The legal pages' titles in `lang`, or in `legalLang` where the text isn't in `lang` (French and Spanish until step 84e3; none since). */
  readonly terms: string;
  readonly privacy: string;
  readonly legalLang?: string;
  /** Tests may pass their own API; the page's own calls its origin. */
  readonly api?: BuyApi;
  /** The reminders box's API, for tests likewise. */
  readonly remindApi?: RemindApi;
}

const NAME: Readonly<Record<LicenceProduct, MessageKey>> = { pass: 'buy.pass', lifetime: 'buy.lifetime' };
const LINE: Readonly<Record<LicenceProduct, MessageKey>> = { pass: 'buy.passLine', lifetime: 'buy.lifetimeLine' };

const localStore: StorageOf = () => window.localStorage;
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function BuyPage({ lang, model, order: givenOrder, household = null, paid = false, mail = false, mailLink = null, contact, terms, privacy, legalLang, api: givenApi, remindApi }: BuyPageProps): ReactNode {
  const api = useMemo(() => givenApi ?? createBuyApi(), [givenApi]);
  // A TV's QR (step 78w4a) wins over an order: no code, no poll.
  const tv = household !== null && isHouseholdId(household) ? household : null;
  const order = household === null ? givenOrder : null;
  const [view, setView] = useState<BuyView>(() => firstView(order, household, paid));
  const [canCopy, setCanCopy] = useState(false);
  const [copied, setCopied] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  // The address box (step 87b2): for an order of a code, where the server can mail.
  const box = mail && household === null;
  // A TV's QR with its mail link (step 87f2; the server passes one only where it can mail): the household's reminders box.
  const remindLink = tv !== null ? mailLink : null;
  const [email, setEmail] = useState('');
  const [gift, setGift] = useState(false);
  const [emailBad, setEmailBad] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  // The address as the order will keep it, shown back as it's typed; null while it isn't one.
  const address = box ? normalEmail(email) : null;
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
    const started = tv === null ? await startOrder(api, localStore, product, lang, Date.now(), choice) : await startTvOrder(api, product, lang, tv);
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

  const keptQuery = tv !== null ? `&h=${tv}${paid ? '&paid=1' : ''}${remindLink === null ? '' : `&m=${encodeURIComponent(remindLink)}`}` : order !== null && isOrderId(order) ? `&order=${order}` : '';

  const heading = (key: MessageKey) => (
    <h1 className="buy__title" ref={title} tabIndex={-1} data-testid="buy-title">
      {t(key)}
    </h1>
  );
  const again = (label: MessageKey, onClick: () => void, testId: string) => (
    <button type="button" className="buy__button" onClick={onClick} data-testid={testId}>
      {t(label)}
    </button>
  );
  const status = (key: MessageKey) => (
    <p className="buy__status" role="status" data-testid="buy-status">
      {t(key)}
    </p>
  );
  // A lost code: where the server can mail, "Lost your code?" (step 87b2: `/buy/lost`, a new code for an address given at the order), then support.
  const support = (
    <p className="buy__p" data-testid="buy-support">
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
      <a href={`mailto:${contact}`} dir="ltr" className="buy__mail">
        {contact}
      </a>
    </p>
  );

  function emailBox(busy: boolean): ReactNode {
    return (
      <div className="buy__email" data-testid="buy-email-box">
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
        <p className="buy__p buy__muted" id="buy-email-line">
          {t('buy.emailLine')}
        </p>
        {emailBad ? (
          <p className="buy__p buy__warn" id="buy-email-bad" role="alert" data-testid="buy-email-bad">
            {t('buy.emailBad')}
          </p>
        ) : null}
        {address === null ? null : (
          <p className="buy__p" data-testid="buy-email-to">
            {t('buy.emailTo')}
            <span className="buy__address">
              <bdi dir="ltr" data-testid="buy-email-shown">
                {address}
              </bdi>
            </span>
          </p>
        )}
        <label className="buy__tick">
          <input type="checkbox" className="buy__check" checked={gift} disabled={busy} onChange={(event) => setGift(event.target.checked)} data-testid="buy-gift" />
          <span>{t('buy.gift')}</span>
        </label>
      </div>
    );
  }

  // The household's reminders (step 87f2): a request of its own, so it's sent before Buy leaves the page.
  const remindBox = (link: string) => (
    <section className="buy__remind" aria-labelledby="buy-remind-title" data-testid="buy-remind">
      <h2 className="buy__subtitle" id="buy-remind-title">
        {t('buy.remindTitle')}
      </h2>
      <p className="buy__p buy__muted" data-testid="buy-remind-line">
        {t('buy.remindLine')}
      </p>
      <RemindForm lang={lang} link={link} prefix="buy-remind" api={remindApi} />
    </section>
  );

  function offers(): ReactNode {
    if (model.kind === 'unavailable') {
      return (
        <>
          {heading('buy.title')}
          <p className="buy__p" data-testid="buy-unavailable">
            {t('buy.unavailable')}
          </p>
        </>
      );
    }
    const busy = view.kind === 'ordering';
    // A TV's QR (step 78w4a): the licence goes to the TV's code, so a pass counts from the payment and there's no code to type.
    const line = (product: LicenceProduct): MessageKey => (tv !== null && product === 'pass' ? 'buy.tvPassLine' : LINE[product]);
    return (
      <>
        {heading(tv === null ? 'buy.title' : 'buy.tvTitle')}
        {model.offers.length === 0 ? (
          <p className="buy__p" data-testid="buy-none">
            {t('buy.none')}
          </p>
        ) : (
          <>
            {tv === null ? null : (
              <p className="buy__p buy__strong" data-testid="buy-tv">
                {t('buy.tvBody')}
              </p>
            )}
            <p className="buy__p">{t('buy.body')}</p>
            {box ? emailBox(busy) : null}
            {remindLink === null ? null : remindBox(remindLink)}
            <ul className="buy__offers">
              {model.offers.map((offer) => (
                <li key={offer.product} className="buy__offer" data-testid={`buy-offer-${offer.product}`}>
                  <h2 className="buy__name">{t(NAME[offer.product])}</h2>
                  <p className="buy__p buy__muted">{t(line(offer.product))}</p>
                  <button type="button" className="buy__button" disabled={busy} onClick={() => void buy(offer.product)} data-testid={`buy-${offer.product}`}>
                    {t('buy.buy', { price: priceText(lang, offer.amount, offer.currency) })}
                  </button>
                </li>
              ))}
            </ul>
            {busy ? status('buy.ordering') : null}
            <p className="buy__p buy__muted">{t('buy.refund')}</p>
            {tv === null ? (
              <>
                <h2 className="buy__subtitle">{t('buy.howTitle')}</h2>
                <ol className="buy__steps">
                  <li>{t('buy.how1')}</li>
                  <li>{t('buy.how2')}</li>
                  <li>{t('buy.how3')}</li>
                </ol>
              </>
            ) : null}
          </>
        )}
        <p className="buy__p buy__muted" data-testid="buy-privacy">
          {t((box || remindLink !== null) && model.offers.length > 0 ? 'buy.privacy' : 'buy.privacyNoEmail')}
        </p>
      </>
    );
  }

  function body(): ReactNode {
    switch (view.kind) {
      case 'offers':
      case 'ordering':
        return offers();
      case 'leaving':
        return (
          <>
            {heading('buy.title')}
            {status('buy.leaving')}
          </>
        );
      case 'storage':
        return (
          <>
            {heading('buy.storageTitle')}
            <p className="buy__p">{t('buy.storage')}</p>
            {again('buy.tryAgain', () => setView({ kind: 'offers' }), 'buy-retry')}
          </>
        );
      case 'limited':
      case 'failed':
        return (
          <>
            {heading('buy.title')}
            <p className="buy__p" role="alert">
              {t(view.kind === 'limited' ? 'buy.limited' : 'buy.failed')}
            </p>
            {again('buy.tryAgain', () => setView({ kind: 'offers' }), 'buy-retry')}
          </>
        );
      case 'confirming':
        return (
          <>
            {heading('buy.title')}
            {status('buy.confirming')}
          </>
        );
      case 'late':
        return (
          <>
            {heading('buy.title')}
            <p className="buy__p" data-testid="buy-late">
              {t('buy.late')}
            </p>
            {again('buy.checkAgain', checkAgain, 'buy-check')}
          </>
        );
      case 'paid':
        return (
          <>
            {heading('buy.paidTitle')}
            <p className="buy__p buy__muted" data-testid="buy-product">
              {t(NAME[view.kept.product])}
            </p>
            <div className="buy__code-box">
              <p className="buy__label" id="buy-code-label">
                {t('buy.codeLabel')}
              </p>
              <p className="buy__code" dir="ltr" aria-labelledby="buy-code-label" data-testid="buy-code">
                {groupVoucher(view.kept.code)}
              </p>
              {canCopy ? (
                <button type="button" className="buy__button buy__button--quiet" onClick={() => void copy(view.kept.code)} data-testid="buy-copy">
                  {t(copied ? 'buy.copied' : 'buy.copy')}
                </button>
              ) : null}
              {/* Mailed by us (step 87b2), or the buyer's own mail app's "Email this code to myself". */}
              {view.kept.email === undefined ? (
                <a className="buy__button buy__button--quiet" href={codeMailHref(lang, view.kept.code, view.kept.product)} data-testid="buy-mail">
                  {t('buy.mail')}
                </a>
              ) : null}
            </div>
            {view.kept.email === undefined ? null : (
              <p className="buy__p" data-testid="buy-mailed">
                {t('buy.mailedTo')}
                <span className="buy__address">
                  <bdi dir="ltr" data-testid="buy-mailed-to">
                    {view.kept.email}
                  </bdi>
                </span>
              </p>
            )}
            <p className="buy__p buy__strong" data-testid="buy-keep">
              {t(view.kept.email === undefined ? 'buy.keep' : 'buy.keepMailed')}
            </p>
            <button type="button" className="buy__button buy__button--spaced" onClick={() => saved(view.kept)} data-testid="buy-saved">
              {t('buy.saved')}
            </button>
            <p className="buy__p">{t('buy.use')}</p>
            <p className="buy__p">{t('buy.useLocked')}</p>
            {view.kept.product === 'pass' ? <p className="buy__p">{t('buy.passStarts')}</p> : null}
          </>
        );
      case 'saved':
        return (
          <>
            {heading('buy.savedTitle')}
            <p className="buy__p">{t('buy.savedBody')}</p>
            <p className="buy__p">{t('buy.use')}</p>
            <button type="button" className="buy__button buy__button--quiet buy__button--spaced" onClick={() => showAgain(view.kept)} data-testid="buy-show">
              {t('buy.showAgain')}
            </button>
            {support}
          </>
        );
      case 'lost':
        return (
          <>
            {heading('buy.lostTitle')}
            <p className="buy__p">{t('buy.lost')}</p>
            {support}
          </>
        );
      case 'refunded':
        return (
          <>
            {heading('buy.refundedTitle')}
            <p className="buy__p">{t('buy.refunded')}</p>
          </>
        );
      case 'unknown':
        return (
          <>
            {heading('buy.unknownTitle')}
            <p className="buy__p">{t('buy.unknown')}</p>
            <a className="buy__button buy__button--link" href={`/buy?lang=${lang}`} data-testid="buy-again">
              {t('buy.again')}
            </a>
          </>
        );
      case 'tvPaid':
        return (
          <>
            {heading('buy.tvPaidTitle')}
            <p className="buy__p buy__strong" data-testid="buy-tv-paid">
              {t('buy.tvPaid')}
            </p>
            <p className="buy__p">{t('buy.tvPaidLate')}</p>
            <p className="buy__p" data-testid="buy-support">
              {t('buy.tvHelp')}{' '}
              <a href={`mailto:${contact}`} dir="ltr" className="buy__mail">
                {contact}
              </a>
            </p>
          </>
        );
      case 'tvLink':
        return (
          <>
            {heading('buy.tvLinkTitle')}
            <p className="buy__p">{t('buy.tvLink')}</p>
            <a className="buy__button buy__button--link" href={`/buy?lang=${lang}`} data-testid="buy-again">
              {t('buy.tvCode')}
            </a>
          </>
        );
    }
  }

  return (
    <main className="buy" lang={lang} dir={dirOf(lang)} data-testid="buy" data-view={view.kind} data-lang={lang}>
      <div className="buy__column">
        <div className="buy__top">
          <span className="buy__brand">{t('app.name')}</span>
          <LangLinks lang={lang} label={t('lang.switch')} className="buy__langs" itemClassName="buy__switch" testId="buy-switch" href={(other) => `/buy?lang=${other}${keptQuery}`} />
        </div>
        {body()}
        <ul className="buy__footer">
          <li lang={legalLang === lang ? undefined : legalLang}>
            <a href={`/terms?lang=${lang}`} data-testid="buy-terms">
              {terms}
            </a>
          </li>
          <li lang={legalLang === lang ? undefined : legalLang}>
            <a href={`/privacy?lang=${lang}`} data-testid="buy-privacy-link">
              {privacy}
            </a>
          </li>
        </ul>
      </div>
    </main>
  );
}
