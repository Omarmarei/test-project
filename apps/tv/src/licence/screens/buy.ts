import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import { qrFits } from '@lablo/core/qr';
import type { LicenceMailLinkResult, LicencePaymentStartResult, LicencePurchase, LicenceResult } from '@lablo/data/client';
import type { DeviceInfo, Store, StoreOffer, StoreProduct, StoreReceipt, StoreShelf } from '@lablo/platform-api';
import { PAYMENTWALL_STORE } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { LicenceView } from '../licence-schedule';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';
import type { PhoneScreen } from './phone';
import { createPhone, pageLang, phoneAddress, phoneLink } from './phone';
import type { VoucherScreen } from './voucher';
import { createVoucher } from './voucher';

/**
 * The Buy screen (RELAY step 74a3, decisions 2 and 3), licence.js's screen over the Licence page
 * ("Buy a licence") or the lock card (Buy): the promise (paid once, moves to the next TV, a refund
 * within 14 days), the store's offers (a Home and a One, each at the store's own price text), then
 * "I have a voucher" (voucher.ts) and "Close".
 * - **The offers (decision 20, RELAY step 90b3, Q4):** Home first whatever the store's order
 *   (`homeFirst`); the focus starts on Home when the Lablo code holds 2 or more TVs, else on One
 *   (`focusedOffer`). A TV in its trial or locked on a code whose One covers another TV reads so
 *   above the promise. A store account holding a One for the household already (`restore`'s
 *   `owned`, step 90b3b: Samsung sells a Non-consumable once per account) leaves One off the shelf,
 *   and a line under that one says so.
 *
 * - **The shelf:** read from the platform's store at each opening (loading first). No store (Tizen
 *   and webOS until steps 76a and 75a), or one that can't sell here or doesn't answer: no offers, a
 *   line that says so, and the voucher still works.
 * - **The store's purchases the server may not have** (step 76a2: Samsung's unapplied invoices, a
 *   purchase whose post never came): at an opening with a receipt store, a shelf (it names the
 *   country) and a Lablo code kept, the household's id and `restore(id)` before the offers; each
 *   posted as a purchase run (`buying`). One the server doesn't take is `unconfirmed` ("Try again";
 *   the rest wait for the next opening); all taken: `done` and the thanks.
 * - **OK on an offer**, in this order (Samsung's purchase takes the household's id before there is
 *   a receipt, RELAY 74a2): a create run (`checkNow({label})`, "Make a Lablo code"'s: harmless when
 *   this TV is on its code already), the household's id, the store's purchase with it, then a
 *   purchase run (`checkNow({purchase})`) posting the receipt. While it runs: a line and "Close"
 *   only (Close leaves; the purchase goes on).
 * - **What can go wrong:** a create refused (`conflict`: the code is full, or this TV is on another
 *   one) or failing, or no id: nothing is bought. The viewer cancelling in the store: quietly back
 *   on the offer. The store failing: a line. A receipt the server didn't take (any failure, or no
 *   answer) stays here (`unconfirmed`): "Try again" posts the same receipt (the server takes a
 *   receipt once), and the screen opens so until it is taken.
 * - **It works:** `done` with whether the purchase made the code (none was kept before): the page
 *   shows it in this screen's place, or closes this screen, and thanks.
 * - **A store that tells the server itself** (step 75a2: LG's Paymentwall, whose pingback brings the
 *   purchase): `paying` while its own screens are open (no buttons; every key is the store's, so
 *   the screen takes each one from the navigator), then `confirming` (a check at once and every
 *   `CONFIRM_EVERY_MS`, `CONFIRM_CHECKS` in all) until the licence the purchase gives shows
 *   (`paidArrived`), from these checks or any other; then `done` as above. After the checks, `late`:
 *   "Check again" runs one more. Close leaves; the wait goes on, and the screen opens on it.
 * - **"Buy on your phone"** (step 78w4b2a, where the config's `licence.web` holds at the opening and
 *   the host has the API's base): the create run as an offer's, the household's id and its mail
 *   link (step 87g1: none on any failure), then the QR screen (phone.ts) over this one, which waits
 *   for the licence a payment on the website gives; its arrival is `done` as a purchase's. The
 *   create refused or failing, or no id: a line here.
 *
 * One ask at a time: nothing more is sent while a purchase runs. licence.js code (a lazy file).
 */

export const LICENCE_BUY_SCREEN = 'licence-buy';

/**
 * The screen's state: the shelf loading, the offers (or none), a purchase running, or a receipt not
 * confirmed yet; for a store that tells the server itself (step 75a2), its screens open, the
 * licence awaited, or not come after the checks.
 */
export type BuyPhase = 'loading' | 'ready' | 'buying' | 'paying' | 'confirming' | 'late' | 'unconfirmed';
/** Why a purchase didn't happen: it failed, or the create was refused. */
export type BuyNotice = 'failed' | 'conflict';
/** The screen's buttons. */
export type BuyAction = 'phone' | 'voucher' | 'retry' | 'again' | 'close';

/** The checks after a purchase the store tells the server itself (step 75a2): at once, then every `CONFIRM_EVERY_MS`. */
export const CONFIRM_CHECKS = 12;
export const CONFIRM_EVERY_MS = 5_000;

/**
 * The buttons for `phase` (none while the store's own screens are open); with the offers,
 * "Buy on your phone" first where `phone` holds (step 78w4b2a: the config's `licence.web`).
 */
export function buyActions(phase: BuyPhase, phone = false): BuyAction[] {
  if (phase === 'paying') return [];
  if (phase === 'buying' || phase === 'confirming') return ['close'];
  if (phase === 'unconfirmed') return ['retry', 'close'];
  if (phase === 'late') return ['again', 'close'];
  return phone && phase === 'ready' ? ['phone', 'voucher', 'close'] : ['voucher', 'close'];
}

/**
 * Whether `view` shows the licence a purchase gives (step 75a2): licensed with no end, as a One
 * and a Home are (decision 20: neither ends, and a One covers the TV that paid).
 */
export function paidArrived(view: LicenceView | null): boolean {
  return view !== null && view.state === 'licensed' && view.ends === null;
}

/** The offers' order (decision 20, RELAY step 90b3, Q4): Home first, then One. */
export const OFFER_ORDER: readonly StoreProduct[] = ['home', 'one'];

/** `found` with its offers in `OFFER_ORDER`, whatever the store's order (one it doesn't name: after them, as listed). */
export function homeFirst(found: StoreShelf): StoreShelf {
  const offers: StoreOffer[] = [];
  for (const product of OFFER_ORDER) for (const offer of found.offers) if (offer.product === product) offers.push(offer);
  for (const offer of found.offers) if (OFFER_ORDER.indexOf(offer.product) < 0) offers.push(offer);
  return { country: found.country, offers };
}

/**
 * `found` as the screen shows it: Home first (`homeFirst`), without a One that the store account
 * holds for the household already (`owned`, step 90b3b: Samsung sells a Non-consumable once per
 * account, decision 20's Q5). Home stays; the upgrade is step 90c2's.
 */
export function shelfFor(found: StoreShelf, owned: readonly StoreProduct[]): StoreShelf {
  const shown = homeFirst(found);
  if (owned.indexOf('one') < 0) return shown;
  return { country: shown.country, offers: shown.offers.filter((offer) => offer.product !== 'one') };
}

/** A Lablo code with this many TVs or more starts the focus on Home (Q4). */
export const HOME_FOCUS_TVS = 2;

/**
 * The offer the focus starts on (Q4): Home when the Lablo code holds `HOME_FOCUS_TVS` TVs or more
 * (`view.seats`), otherwise One; the first offer when that one isn't on the shelf.
 */
export function focusedOffer(offers: readonly StoreOffer[], view: LicenceView | null): number {
  const product: StoreProduct = view !== null && view.seats >= HOME_FOCUS_TVS ? 'home' : 'one';
  for (let i = 0; i < offers.length; i++) if (offers[i]!.product === product) return i;
  return 0;
}

/** Whether a licence can be bought for `view`: a trial, a lock, or a pass (a licence with no end has nothing to add). */
export function buyable(view: LicenceView | null): boolean {
  if (view === null) return false;
  if (view.state === 'trial' || view.state === 'locked') return true;
  return view.state === 'licensed' && view.ends !== null;
}

/** What the Buy screen needs from main. */
export interface BuyHost {
  /** The TV, for its label. */
  info(): Promise<Pick<DeviceInfo, 'platform' | 'model'>>;
  /** The kept household's id (`null`: none): the store's `customId`. */
  id(): Promise<string | null>;
  /** The API's base, which the website's page is on (step 78w4b2a; none: no "Buy on your phone"). */
  readonly base?: string;
  /** The app's language tag, for the website's page (default English). */
  lang?(): string;
  /**
   * The kept household's mail link (decision 16, step 87g1: the licence worker's `mailLink`), which
   * the website's page needs for its reminders box. None: the QR goes without one.
   */
  mailLink?(): Promise<LicenceMailLinkResult>;
  /**
   * Tells the server this TV is about to pay at Paymentwall (decision 20, step 90b1: the licence
   * worker's `paymentStart`), before its form opens or "Buy on your phone"'s QR shows, so the One
   * paid covers this TV. None, or a failure: the purchase goes on all the same.
   */
  paymentStart?(): Promise<LicencePaymentStartResult>;
}

export interface BuyOptions {
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  readonly host: BuyHost;
  /** The platform's store (none: nothing to buy here). */
  readonly store?: Store;
  /** The voucher's field. */
  readonly editor: Pick<TextEditor, 'open'>;
  /**
   * A purchase or a voucher worked. `made`: the purchase made the Lablo code; `over`: this screen,
   * which the page replaces with the code screen or closes when it is still on top; `thanks`: a
   * licence came (a purchase always; a voucher unless it was a reviewer's `lock` code, step 74b).
   */
  readonly done: (made: boolean, over: Screen | null, thanks: boolean) => void;
}

export interface BuyScreen {
  readonly phase: ReadonlySignal<BuyPhase>;
  /** The store's shelf (`null`: nothing for sale here, or still loading). */
  readonly shelf: ReadonlySignal<StoreShelf | null>;
  readonly notice: ReadonlySignal<BuyNotice | null>;
  /** The store's own screens are in English only (Paymentwall's, step 75a2). */
  readonly english: boolean;
  /** "Buy on your phone" is offered at this opening (step 78w4b2a). */
  readonly web: ReadonlySignal<boolean>;
  /** The licence's state (the page's): the screen says when the Lablo code's Ones cover other TVs (step 90b3). */
  readonly view: ReadonlySignal<LicenceView | null>;
  /** The store account holds a One for the household already, so the shelf has none (step 90b3b): a line says so. */
  readonly oneOwned: ReadonlySignal<boolean>;
  readonly voucher: VoucherScreen;
  /** "Buy on your phone"'s QR screen. */
  readonly phone: PhoneScreen;
  /** The screen once opened. */
  readonly screen: Screen | null;
  /** Pushes the screen. */
  open(): void;
}

export function createBuy(options: BuyOptions): BuyScreen {
  const { nav, licence, host, store } = options;
  const phase = signal<BuyPhase>('loading');
  const shelf = signal<StoreShelf | null>(null);
  const notice = signal<BuyNotice | null>(null);
  const web = signal(false);
  const oneOwned = signal(false);
  let screen: Screen | null = null;
  /** Bumps with each opening: an earlier opening's shelf is dropped. */
  let loads = 0;
  /** The receipt the server hasn't taken yet, and whether its purchase made the code. */
  let pending: LicencePurchase | null = null;
  let made = false;
  /** A paid purchase whose licence the screen awaits (step 75a2). */
  let awaited: true | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unwatch: (() => void) | null = null;

  const offers = (): readonly StoreOffer[] => (phase.peek() === 'ready' ? (shelf.peek()?.offers ?? []) : []);
  const zones = (): ZoneSpec[] => [
    { kind: 'list', id: 'offers', axis: 'vertical', count: offers().length, neighbours: { down: 'actions' } },
    { kind: 'list', id: 'actions', axis: 'horizontal', count: buyActions(phase.peek(), web.peek()).length, neighbours: { up: 'offers' } },
  ];
  const onTop = (): boolean => screen !== null && nav.top === screen;
  /** The zones follow the phase; the focus goes to `zone` (on top only). */
  const show = (zone: 'offers' | 'actions', index: number): void => {
    if (screen === null || !screen.open) return;
    for (const one of zones()) screen.update(one);
    if (onTop()) screen.focus(zone, index);
  };

  /** The shelf as shown, and its line, for what the store account holds already (step 90b3b). */
  const stock = (found: StoreShelf, owned: readonly StoreProduct[]): void => {
    batch(() => {
      shelf.value = shelfFor(found, owned);
      oneOwned.value = owned.indexOf('one') >= 0;
    });
  };

  const shelved = (mine: number, found: StoreShelf | null, owned: readonly StoreProduct[] = []): void => {
    if (mine !== loads) return;
    batch(() => {
      // A receipt's purchase names the country: a receipt store's shelf without one is none.
      if (found === null || (found.country === null && store?.id !== PAYMENTWALL_STORE)) shelf.value = null;
      else stock(found, owned);
      phase.value = 'ready';
    });
    if (offers().length > 0) show('offers', focusedOffer(offers(), licence.view.peek()));
    else show('actions', 0);
  };

  const load = (): void => {
    const mine = ++loads;
    batch(() => {
      phase.value = 'loading';
      shelf.value = null;
      oneOwned.value = false;
    });
    if (store === undefined) {
      shelved(mine, null);
      return;
    }
    store.products().then(
      (found) => void restored(mine, found),
      (error: unknown) => {
        console.warn('The store could not be read', error);
        shelved(mine, null);
      },
    );
  };

  /**
   * The receipt store's purchases the server may not have (step 76a2), each posted before the
   * offers show, and what its account holds for the household already (step 90b3b).
   */
  const restored = async (mine: number, found: StoreShelf | null): Promise<void> => {
    const country = found === null ? null : found.country;
    const held = licence.view.peek();
    if (store === undefined || store.id === PAYMENTWALL_STORE || country === null || held === null || !held.household) {
      shelved(mine, found);
      return;
    }
    let receipts: readonly StoreReceipt[] = [];
    let owned: readonly StoreProduct[] = [];
    try {
      const id = await host.id();
      if (id !== null) {
        const kept = await store.restore(id);
        receipts = kept.receipts;
        owned = kept.owned;
      }
    } catch (error) {
      console.warn('The store’s purchases could not be read', error);
    }
    if (mine !== loads) return;
    if (receipts.length === 0) {
      shelved(mine, found, owned);
      return;
    }
    // The offers once they are posted (the household was there: no code is made).
    stock(found!, owned);
    made = false;
    for (const one of receipts) {
      pending = { country, store: store.id, product: one.product, receipt: one.receipt };
      if (!(await send())) return;
    }
    finish();
  };

  /** Back on the offers with `found`'s line (`null`: quietly, a cancel). */
  const back = (found: BuyNotice | null, index: number): void => {
    batch(() => {
      notice.value = found;
      phase.value = 'ready';
    });
    show('offers', index);
  };

  /** Posts the receipt kept: taken (`true`), or not confirmed yet ("Try again"). */
  const send = async (): Promise<boolean> => {
    const purchase = pending!;
    phase.value = 'buying';
    show('actions', 0);
    let result: LicenceResult | null = null;
    try {
      result = await licence.checkNow({ purchase });
    } catch (error) {
      console.warn('The purchase run failed', error);
    }
    if (result === null || result.failure !== null) {
      phase.value = 'unconfirmed';
      show('actions', 0);
      return false;
    }
    pending = null;
    return true;
  };

  /** A purchase taken: done, and the thanks. */
  const finish = (): void => {
    phase.value = 'ready';
    show('actions', 0);
    options.done(made, screen, true);
  };

  /** Posts the receipt kept: done, or not confirmed yet ("Try again"). */
  const post = async (): Promise<void> => {
    if (await send()) finish();
  };

  /** The awaited licence came: the wait ends as a receipt's purchase does. */
  const arrived = (): void => {
    if (awaited === null) return;
    awaited = null;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    unwatch!();
    unwatch = null;
    phase.value = 'ready';
    show('actions', 0);
    options.done(made, screen, true);
  };

  /** A check, and `left - 1` more every `CONFIRM_EVERY_MS` while the licence hasn't come; then `late`. */
  const confirm = (left: number): void => {
    timer = null;
    phase.value = 'confirming';
    show('actions', 0);
    licence
      .checkNow()
      .catch((error: unknown) => console.warn('The check after a payment failed', error))
      .then(() => {
        if (awaited === null) return;
        if (left > 1) timer = setTimeout(() => confirm(left - 1), CONFIRM_EVERY_MS);
        else {
          phase.value = 'late';
          show('actions', 0);
        }
      });
  };

  /** Paid at a store that tells the server itself: the licence awaited, from these checks or any other. */
  const awaitLicence = (): void => {
    awaited = true;
    unwatch = licence.view.subscribe((shown) => {
      // (A microtask later: the subscribe's first call comes before `unwatch` is set.)
      if (awaited !== null && paidArrived(shown)) void Promise.resolve().then(arrived);
    });
    confirm(CONFIRM_CHECKS);
  };

  /**
   * This TV as the household's payment start (step 90b1), awaited before Paymentwall's form opens
   * or the QR shows, so the server has it before any payment. A failure, a throw or no host member
   * changes nothing: the purchase goes on.
   */
  const startPayment = (): Promise<void> =>
    host.paymentStart === undefined
      ? Promise.resolve()
      : host.paymentStart().then(
          (got) => {
            if (!got.ok) console.warn('The payment start failed', got.failure);
          },
          (error: unknown) => console.warn('The payment start failed', error),
        );

  const buy = async (offer: StoreOffer, index: number): Promise<void> => {
    const sold = shelf.peek();
    if (store === undefined || sold === null || phase.peek() !== 'ready') return;
    batch(() => {
      phase.value = 'buying';
      notice.value = null;
    });
    show('actions', 0);
    // A code new to this TV is shown once it is paid for (73a's code screen).
    const held = licence.view.peek();
    const making = !(held?.household ?? false);
    try {
      const info = await host.info();
      const created = await licence.checkNow({ label: seatLabel(info) });
      if (created === null || created.failure !== null) {
        back(created !== null && created.failure === 'conflict' ? 'conflict' : 'failed', index);
        return;
      }
      const id = await host.id();
      if (id === null) {
        back('failed', index);
        return;
      }
      if (store.id === PAYMENTWALL_STORE) {
        await startPayment();
        // Its own screens take the keys until they close.
        phase.value = 'paying';
        show('actions', 0);
        const paid = await store.buy(offer.product, id);
        if (!paid.ok) {
          back(paid.failure === 'cancelled' ? null : 'failed', index);
          return;
        }
        made = making;
        awaitLicence();
        return;
      }
      const bought = await store.buy(offer.product, id);
      if (!bought.ok) {
        back(bought.failure === 'cancelled' ? null : 'failed', index);
        return;
      }
      // (A receipt store's shelf names its country: `shelved`.)
      pending = { country: sold.country!, store: store.id, product: offer.product, receipt: bought.receipt };
      made = making;
    } catch (error) {
      console.warn('The purchase failed', error);
      back('failed', index);
      return;
    }
    await post();
  };

  const voucher = createVoucher({
    nav,
    licence,
    editor: options.editor,
    redeemed: (licensed) => options.done(false, screen, licensed),
  });

  /** A showing of "Buy on your phone" made the Lablo code (none was kept before): shown once the licence comes. */
  let phoneMade = false;
  const phone = createPhone({
    nav,
    licence,
    arrived: () => {
      const shown = phoneMade;
      phoneMade = false;
      options.done(shown, screen, true);
    },
  });

  /** Back on the buttons, "Buy on your phone" focused, with `found`'s line. */
  const phoneBack = (found: BuyNotice, index: number): void => {
    batch(() => {
      notice.value = found;
      phase.value = 'ready';
    });
    show('actions', index);
  };

  /**
   * The household's mail link for the website's page (decision 16, step 87g1), or `null` (no host
   * member, a server that can't mail, a failure): the page then has no reminders box, and the
   * purchase goes on all the same.
   */
  const mailLink = (): Promise<string | null> =>
    host.mailLink === undefined
      ? Promise.resolve(null)
      : host.mailLink().then(
          (got) => (got.ok ? got.token : null),
          () => null,
        );

  /**
   * "Buy on your phone" (step 78w4b2a): the create run, as an offer's, then the household's id, this
   * TV as its payment start (step 90b1) and its mail link (step 87g1), then the QR screen with the website's page for it, awaiting the
   * licence a payment there gives (`paidArrived`).
   */
  const buyOnPhone = async (index: number): Promise<void> => {
    const base = host.base;
    if (base === undefined || phase.peek() !== 'ready') return;
    batch(() => {
      phase.value = 'buying';
      notice.value = null;
    });
    show('actions', 0);
    const held = licence.view.peek();
    const making = !(held?.household ?? false);
    try {
      const info = await host.info();
      const created = await licence.checkNow({ label: seatLabel(info) });
      if (created === null || created.failure !== null) {
        phoneBack(created !== null && created.failure === 'conflict' ? 'conflict' : 'failed', index);
        return;
      }
      const id = await host.id();
      if (id === null) {
        phoneBack('failed', index);
        return;
      }
      const lang = pageLang(host.lang === undefined ? 'en' : host.lang());
      await startPayment();
      const mail = await mailLink();
      phase.value = 'ready';
      show('actions', index);
      const mailed = phoneLink(base, id, lang, mail);
      // (A base too long for the QR to hold the mail link too: the page without its box.)
      const link = qrFits(mailed) ? mailed : phoneLink(base, id, lang);
      if (!phone.open(link, phoneAddress(base), paidArrived)) {
        phoneBack('failed', index);
        return;
      }
      phoneMade = phoneMade || making;
    } catch (error) {
      console.warn('Buy on your phone failed', error);
      phoneBack('failed', index);
    }
  };

  return {
    phase,
    shelf,
    notice,
    english: store?.id === PAYMENTWALL_STORE,
    web,
    view: licence.view,
    oneOwned,
    voucher,
    phone,
    get screen() {
      return screen;
    },
    open() {
      notice.value = null;
      // A purchase running, a receipt not taken yet, or a licence awaited, shows as such; otherwise the shelf afresh.
      const busy = phase.peek() === 'buying' || pending !== null || awaited !== null;
      // "Buy on your phone" where the config's `licence.web` holds now (step 78w4b2a), on a host with the API's base.
      web.value = licence.web?.peek() === true && host.base !== undefined;
      // (Before the push: a platform with no store has its answer at once, and the zones follow it.)
      if (!busy) load();
      screen = nav.push({
        id: LICENCE_BUY_SCREEN,
        zones: zones(),
        initial: 'actions',
        // The store's own screens are open: every key is theirs.
        onIntent: () => phase.peek() === 'paying',
        onSelect: (focus) => {
          if (focus.zone === 'offers') {
            const offer = offers()[focus.index];
            if (offer !== undefined) void buy(offer, focus.index);
            return;
          }
          const action = buyActions(phase.peek(), web.peek())[focus.index];
          if (action === 'phone') void buyOnPhone(focus.index);
          else if (action === 'voucher') voucher.open();
          else if (action === 'retry') void post();
          else if (action === 'again') confirm(1);
          else nav.pop();
        },
      });
    },
  };
}
