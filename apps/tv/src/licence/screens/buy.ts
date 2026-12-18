import type { ReadonlySignal } from '@preact/signals';
import { batch, computed, signal } from '@preact/signals';
import type { LicenceAgreed, LicencePaymentStartResult, LicencePurchase, LicenceResult } from '@lablo/data/client';
import type { DeviceInfo, Store, StoreOffer, StoreProduct, StoreReceipt, StoreShelf } from '@lablo/platform-api';
import { PAYMENTWALL_STORE } from '@lablo/platform-api';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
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
 * - **The upgrade (decision 20, RELAY step 90c2):** every TV of a code holding a One and no Home
 *   (the token's `codeLicence`, `upgradeOffered`), covered or not, is offered it in Home's place
 *   where the store sells it: it covers the same TVs for less. A TV a One or a Home covers already
 *   sees nothing else (`shelfFor`). Paymentwall's upgrade starts with the product named: the server
 *   refuses it (`conflict`) when the code no longer may upgrade; then a line, a check, and the
 *   shelf afresh. A TV covered before it paid waits for its code's holding to grow (`paidArrived`).
 *
 * - **The shelf:** read from the platform's store at each opening (loading first). No store (Tizen
 *   and webOS until steps 76a and 75a), or one that can't sell here or doesn't answer: no offers, a
 *   line that says so, and the voucher still works.
 * - **The store's purchases the server may not have** (step 76a2: Samsung's unapplied invoices, a
 *   purchase whose post never came): at an opening with a receipt store, a shelf (it names the
 *   country) and a Lablo code kept, the household's id and `restore(id)` before the offers; each
 *   posted as a purchase run (`buying`). One the server doesn't take is `unconfirmed` ("Try again";
 *   the rest wait for the next opening); all taken: `done` and the thanks.
 * - **The box beside the pay button** (Task 10, Q3): OK on an offer, or on "Buy on your phone",
 *   opens the box (`agree`) for it: what the licence is, the 60 days, one payment, tax, the refund
 *   where the buyer is, and the way to the terms. Its button ("I agree and pay {price}") is the
 *   agreement and the payment in one press; Back returns to the offers. The agreement (the terms'
 *   version, the language read, when) goes with the payment start and the store's purchase; the
 *   server refuses a start without the terms now published (`agree`), and the box shows again.
 *   The press also keeps those terms as this TV's own (`host.agree`: `tv.answers`), which Samsung's
 *   product list carries. A TV whose kept terms are older (setup's "later", or the old terms kept)
 *   gets no Samsung shelf (`store.agreeFirst`): the box opens first, without a price (`terms`); its
 *   "I agree" keeps them and loads the shelf again. Refused again, the app's own terms are old:
 *   "update Lablo" (`agree`). Cancel there: no prices, a line says why (`terms`).
 * - **OK on the box's button**, in this order (Samsung's purchase takes the household's id before there is
 *   a receipt, RELAY 74a2): a create run (`checkNow({label})`, "Make a Lablo code"'s: harmless when
 *   this TV is on its code already), the household's id, the store's purchase with it, then a
 *   purchase run (`checkNow({purchase})`) posting the receipt. While it runs: a line and "Close"
 *   only (Close leaves; the purchase goes on).
 * - **What can go wrong:** a create refused (`conflict`, told apart by `createNotice`, step 96k1:
 *   the code is full, with "See the TVs", or this TV is on another one) or failing, or no id:
 *   nothing is bought, and the line says so first. The viewer cancelling in the store: quietly back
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
 * - **The payment start** (step 90b1), before Paymentwall's form or the QR: the server has to know
 *   this TV, and may refuse. Anything but its yes stops there, with nothing paid, and the line says
 *   why (`startNotice`): no answer, a country where Lablo isn't offered, or a failure.
 * - **"Buy on your phone"** (step 78w4b2a, where the config's `licence.web` holds at the opening and
 *   the host has the API's base): the create run as an offer's and the household's id, then the
 *   QR screen (phone.ts) over this one, which waits
 *   for the licence a payment on the website gives; its arrival is `done` as a purchase's. The
 *   create or the payment start refused or failing, or no id: a line here.
 *
 * One ask at a time: nothing more is sent while a purchase runs. licence.js code (a lazy file).
 */

export const LICENCE_BUY_SCREEN = 'licence-buy';

/**
 * The screen's state: the shelf loading, the offers (or none), a purchase running, or a receipt not
 * confirmed yet; for a store that tells the server itself (step 75a2), its screens open, the
 * licence awaited, or not come after the checks.
 */
export type BuyPhase = 'loading' | 'ready' | 'agree' | 'buying' | 'paying' | 'confirming' | 'late' | 'unconfirmed';
/**
 * Why a purchase didn't happen: it failed; the create was refused (step 96k1, T10) for a full code
 * or for this TV on another one; the code may no longer upgrade (step 90c2); our server didn't
 * answer the payment start; Lablo isn't offered in this country; or our server wants terms other
 * than those this TV showed (`agree`: newer ones, which an update of the app brings); or the
 * viewer left the box that shows Samsung's prices (`terms`).
 */
export type BuyNotice = 'failed' | 'full' | 'elsewhere' | 'replaced' | 'changed' | 'no-answer' | 'not-offered' | 'agree' | 'terms';
/** The screen's buttons; `pay` and `back` are the box's (Task 10). */
export type BuyAction = 'phone' | 'see' | 'voucher' | 'retry' | 'again' | 'close' | 'pay' | 'back';
/** What the box is for (Task 10): an offer, "Buy on your phone", or Samsung's prices (`terms`: the server wants this TV's agreement first). */
export type BuyChoice = StoreOffer | 'phone' | 'terms';
/** The store, and whether its last shelf was refused for this TV's kept terms (Samsung's: `checkoutStore`). */
export type BuyStore = Store & { readonly agreeFirst?: () => boolean };

/**
 * The line of a create run that didn't work (`result`): refused (`conflict`), which the server
 * sends for a full code and for this TV on another one alike, told apart as a join tells them
 * (`joinNotice`, ./seats.ts) by the view held at the start: a TV with a seat is on another code,
 * else its code is full; a code replaced by a new one (`replaced`); any other failure, or no
 * answer, `failed`.
 */
export function createNotice(result: LicenceResult | null, held: LicenceView | null): BuyNotice {
  if (result !== null && result.failure === 'replaced') return 'replaced';
  if (result === null || result.failure !== 'conflict') return 'failed';
  return held !== null && held.seats > 0 ? 'elsewhere' : 'full';
}

/**
 * The line of a payment start that didn't work (`null`: it did), for what is being bought: the
 * upgrade's `conflict` is the code that may no longer upgrade; no answer, or one our server gives
 * when it can't (`rate`, `status`), is worth another try; the rest `failed`.
 */
export function startNotice(result: LicencePaymentStartResult, product: StoreProduct | undefined): BuyNotice | null {
  if (result.ok) return null;
  const why = result.failure;
  if (why === 'not-offered' || why === 'replaced' || why === 'agree') return why;
  if (why === 'network' || why === 'timeout' || why === 'rate' || why === 'status') return 'no-answer';
  return why === 'conflict' && product === 'upgrade' ? 'changed' : 'failed';
}

/** The checks after a purchase the store tells the server itself (step 75a2): at once, then every `CONFIRM_EVERY_MS`. */
export const CONFIRM_CHECKS = 12;
export const CONFIRM_EVERY_MS = 5_000;

/**
 * The buttons for `phase` (none while the store's own screens are open); with the offers,
 * "Buy on your phone" first where `phone` holds (step 78w4b2a: the config's `licence.web`), then
 * "See the TVs" after a create refused for a full code (`notice`, step 96k1, T10).
 */
export function buyActions(phase: BuyPhase, phone = false, notice: BuyNotice | null = null): BuyAction[] {
  if (phase === 'paying') return [];
  if (phase === 'buying' || phase === 'confirming') return ['close'];
  if (phase === 'unconfirmed') return ['retry', 'close'];
  if (phase === 'late') return ['again', 'close'];
  if (phase === 'agree') return ['pay', 'back'];
  if (phase !== 'ready') return ['voucher', 'close'];
  const actions: BuyAction[] = phone ? ['phone'] : [];
  if (notice === 'full') actions.push('see');
  actions.push('voucher', 'close');
  return actions;
}

/** Whether a One or a Home covers `view`'s TV: licensed with no end (decision 20: neither ends). */
export function paidFor(view: LicenceView | null): boolean {
  return view !== null && view.state === 'licensed' && view.ends === null;
}

/** Whether the code's holding went from `was` to `now` by a purchase: a Home where there was none, or more Ones. */
function grew(was: LicenceView['code'], now: LicenceView['code']): boolean {
  if (now === undefined || now.kind === 'pass') return false;
  if (now.kind === 'home') return was === undefined || was.kind !== 'home';
  return was === undefined || was.kind === 'pass' || (was.kind === 'one' && now.ones > was.ones);
}

/**
 * Whether `view` shows the licence a purchase gives (step 75a2): licensed with no end, as a One
 * and a Home are (`paidFor`; a One covers the TV that paid). For a TV so covered before it paid
 * (`before`, step 90c2: the upgrade, or on its phone a One for another TV), its code's holding
 * grew: a Home, or one more One.
 */
export function paidArrived(view: LicenceView | null, before: LicenceView | null = null): boolean {
  if (!paidFor(view)) return false;
  return !paidFor(before) || grew(before!.code, view!.code);
}

/**
 * Whether `view`'s code holds a One and no Home (its token's `codeLicence`, decision 20): every TV
 * on it, covered or not, is offered the upgrade (RELAY step 90c2), as the server's `upgradable`.
 */
export function upgradeOffered(view: LicenceView | null): boolean {
  return view !== null && view.code !== undefined && view.code.kind === 'one';
}

/**
 * The offers' order (decision 20, RELAY step 90b3, Q4): the TVs' all (the upgrade, step 90c2, or
 * Home; never both: `shelfFor`) first, then One.
 */
export const OFFER_ORDER: readonly StoreProduct[] = ['upgrade', 'home', 'one'];

/** `found` with its offers in `OFFER_ORDER`, whatever the store's order (one it doesn't name: after them, as listed). */
export function homeFirst(found: StoreShelf): StoreShelf {
  const offers: StoreOffer[] = [];
  for (const product of OFFER_ORDER) for (const offer of found.offers) if (offer.product === product) offers.push(offer);
  for (const offer of found.offers) if (OFFER_ORDER.indexOf(offer.product) < 0) offers.push(offer);
  return { country: found.country, offers };
}

/**
 * `found` as the screen shows it for `view` (`homeFirst`'s order):
 * - the upgrade in Home's place on a code holding a One and no Home (`upgradeOffered`, step 90c2)
 *   when the store sells it here and the account doesn't hold it; otherwise Home, never the upgrade;
 * - One, unless the store account holds one for the household already (`owned`, step 90b3b:
 *   Samsung sells a Non-consumable once per account, decision 20's Q5) or a One or a Home covers
 *   this TV (`paidFor`: it would cover another TV, under "This TV").
 */
export function shelfFor(found: StoreShelf, owned: readonly StoreProduct[], view: LicenceView | null = null): StoreShelf {
  const shown = homeFirst(found);
  const upgrade = upgradeOffered(view) && owned.indexOf('upgrade') < 0 && shown.offers.some((offer) => offer.product === 'upgrade');
  const one = owned.indexOf('one') < 0 && !paidFor(view);
  const offers = shown.offers.filter((offer) => (offer.product === 'upgrade' ? upgrade : offer.product === 'home' ? !upgrade : offer.product !== 'one' || one));
  return { country: shown.country, offers };
}

/** A Lablo code with this many TVs or more starts the focus on Home (Q4). */
export const HOME_FOCUS_TVS = 2;

/**
 * The offer the focus starts on (Q4): Home, or the upgrade in its place (step 90c2), when the Lablo
 * code holds `HOME_FOCUS_TVS` TVs or more (`view.seats`), otherwise One; the first offer when that
 * one isn't on the shelf.
 */
export function focusedOffer(offers: readonly StoreOffer[], view: LicenceView | null): number {
  const all = view !== null && view.seats >= HOME_FOCUS_TVS;
  for (let i = 0; i < offers.length; i++) {
    const product = offers[i]!.product;
    if (all ? product === 'home' || product === 'upgrade' : product === 'one') return i;
  }
  return 0;
}

/**
 * Whether a licence can be bought for `view`: a trial, a lock, or a pass; or the upgrade, on a code
 * holding a One and no Home (step 90c2). Otherwise a licence with no end has nothing to add.
 */
export function buyable(view: LicenceView | null): boolean {
  if (view === null) return false;
  if (view.state === 'trial' || view.state === 'locked' || upgradeOffered(view)) return true;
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
   * Tells the server this TV is about to pay at Paymentwall (decision 20, step 90b1: the licence
   * worker's `paymentStart`), before its form opens or "Buy on your phone"'s QR shows, so the One
   * paid covers this TV. Anything but its yes stops the purchase (`startNotice`). `product`: the
   * upgrade, when the form sells it (step 90c2). `agreed`: the box's (Task 10). None: the purchase goes on without it.
   */
  paymentStart?(product?: StoreProduct, agreed?: LicenceAgreed): Promise<LicencePaymentStartResult>;
  /** Keeps the box's agreement as this TV's own (`tv.answers`' `agreed`, Task 10). None: Samsung's shelf waits for setup's. */
  agree?(agreed: LicenceAgreed): Promise<unknown>;
  /** The country the TV's own store is in (`null`: not known), for the refund's line where the shelf names none (LG's). */
  readonly country?: ReadonlySignal<string | null>;
}

export interface BuyOptions {
  readonly nav: Navigator;
  readonly licence: LicenceSource;
  readonly host: BuyHost;
  /** The platform's store (none: nothing to buy here). */
  readonly store?: BuyStore;
  /** The voucher's field. */
  readonly editor: Pick<TextEditor, 'open'>;
  /**
   * A purchase or a voucher worked. `made`: the purchase made the Lablo code; `over`: this screen,
   * which the page replaces with the code screen or closes when it is still on top; `thanks`: a
   * licence came (a purchase always; a voucher unless it was a reviewer's `lock` code, step 74b).
   */
  readonly done: (made: boolean, over: Screen | null, thanks: boolean) => void;
  /**
   * "See the TVs" after a create refused for a full code (step 96k1, T10): opens Your TVs over this
   * screen, after the PIN when one is set (none: no button does anything).
   */
  readonly seeTvs?: () => void;
}

export interface BuyScreen {
  readonly phase: ReadonlySignal<BuyPhase>;
  /** The store's shelf (`null`: nothing for sale here, or still loading). */
  readonly shelf: ReadonlySignal<StoreShelf | null>;
  readonly notice: ReadonlySignal<BuyNotice | null>;
  /** The country the buyer is in, as far as this TV knows: the shelf's, else the TV's store's (`null`: not known). */
  readonly country: ReadonlySignal<string | null>;
  /** The store's own screens are in English only (Paymentwall's, step 75a2). */
  readonly english: boolean;
  /** "Buy on your phone" is offered at this opening (step 78w4b2a). */
  readonly web: ReadonlySignal<boolean>;
  /** The licence's state (the page's): the screen says when the Lablo code's Ones cover other TVs (step 90b3). */
  readonly view: ReadonlySignal<LicenceView | null>;
  /** The store account holds a One for the household already, so the shelf has none (step 90b3b): a line says so. */
  readonly oneOwned: ReadonlySignal<boolean>;
  /** What the box is open for (Task 10; `null`: none chosen). */
  readonly chosen: ReadonlySignal<BuyChoice | null>;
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
  const chosen = signal<BuyChoice | null>(null);
  /** The chosen offer's row, or "Buy on your phone"'s button: where Back and a line return. */
  let chosenAt = 0;
  /** The box's "I agree" for Samsung's prices was pressed: a shelf refused again for the terms is the app's own terms being old. */
  let termsKept = false;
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
    { kind: 'list', id: 'actions', axis: 'horizontal', count: buyActions(phase.peek(), web.peek(), notice.peek()).length, neighbours: { up: 'offers' } },
  ];
  const onTop = (): boolean => screen !== null && nav.top === screen;
  /** The zones follow the phase; the focus goes to `zone` (on top only). */
  const show = (zone: 'offers' | 'actions', index: number): void => {
    if (screen === null || !screen.open) return;
    for (const one of zones()) screen.update(one);
    if (onTop()) screen.focus(zone, index);
  };

  /** The shelf as shown for the licence's state now (step 90c2), and its line, for what the store account holds already (step 90b3b). */
  const stock = (found: StoreShelf, owned: readonly StoreProduct[]): void => {
    batch(() => {
      shelf.value = shelfFor(found, owned, licence.view.peek());
      oneOwned.value = owned.indexOf('one') >= 0;
    });
  };

  const shelved = (mine: number, found: StoreShelf | null, owned: readonly StoreProduct[] = []): void => {
    if (mine !== loads) return;
    // Refused for this TV's kept terms (Task 10): the box first, once; after its "I agree", "update Lablo".
    const terms = found === null && store?.agreeFirst?.() === true;
    if (terms && !termsKept && host.agree !== undefined) {
      agreeTo('terms', 0);
      return;
    }
    batch(() => {
      // A receipt's purchase names the country: a receipt store's shelf without one is none.
      if (found === null || (found.country === null && store?.id !== PAYMENTWALL_STORE)) shelf.value = null;
      else stock(found, owned);
      if (terms) notice.value = 'agree';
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
      chosen.value = null;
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

  /**
   * Paid at a store that tells the server itself: the licence awaited, from these checks or any
   * other; past `before`, the state when the purchase began (step 90c2: a covered TV's upgrade).
   */
  const awaitLicence = (before: LicenceView | null): void => {
    awaited = true;
    unwatch = licence.view.subscribe((shown) => {
      // (A microtask later: the subscribe's first call comes before `unwatch` is set.)
      if (awaited !== null && paidArrived(shown, before)) void Promise.resolve().then(arrived);
    });
    confirm(CONFIRM_CHECKS);
  };

  /**
   * This TV as the household's payment start (step 90b1), awaited before Paymentwall's form opens
   * or the QR shows, so the server has it before any payment; with the upgrade named when that is
   * what the form sells (step 90c2). Why the purchase must stop here (`null`: it goes on); a throw
   * is its caller's.
   */
  const startPayment = (product: StoreProduct | undefined, agreed: LicenceAgreed): Promise<BuyNotice | null> =>
    host.paymentStart === undefined
      ? Promise.resolve(null)
      : host.paymentStart(product, agreed).then((got) => {
          if (!got.ok) console.warn('The payment start failed', got.failure);
          return startNotice(got, product);
        });

  /**
   * The upgrade refused at its start (step 90c2): its line, then a check, which brings the code's
   * holding now, and the shelf afresh for it. A code that holds a Home now (another TV upgraded it)
   * leaves this TV nothing to buy: the screen closes on the Licence page, which says so.
   */
  const upgradeGone = (): void => {
    notice.value = 'changed';
    licence
      .checkNow()
      .catch((error: unknown) => console.warn('The check after a refused upgrade failed', error))
      .then(() => {
        if (phase.peek() !== 'buying') return;
        if (buyable(licence.view.peek())) load();
        else options.done(false, screen, false);
      });
  };

  /** The box for `choice` (Task 10), its button focused; `found`: its line (the server wanted other terms). */
  const agreeTo = (choice: BuyChoice, index: number, found: BuyNotice | null = null): void => {
    chosenAt = index;
    batch(() => {
      chosen.value = choice;
      notice.value = found;
      phase.value = 'agree';
    });
    show('actions', 0);
  };

  /** Back from the box, on what opened it. */
  const unchoose = (): void => {
    const choice = chosen.peek();
    if (choice === 'phone') phoneBack(null, chosenAt);
    else if (choice === 'terms') phoneBack('terms', 0);
    else back(null, chosenAt);
  };

  /**
   * The box's button: what the buyer agreed to, kept as this TV's own and as the server keeps it,
   * and the payment; for Samsung's prices (`terms`), the shelf loaded again once they are kept.
   */
  const pay = (): void => {
    const choice = chosen.peek();
    if (choice === null || phase.peek() !== 'agree') return;
    const agreed: LicenceAgreed = { version: TERMS_VERSION, lang: pageLang(host.lang === undefined ? 'en' : host.lang()), at: Date.now() };
    const kept = host.agree === undefined ? Promise.resolve() : host.agree(agreed).catch((error: unknown) => console.warn('The agreement was not kept', error));
    if (choice === 'terms') {
      termsKept = true;
      batch(() => {
        chosen.value = null;
        phase.value = 'loading';
      });
      show('actions', 0);
      void kept.then(load);
    } else if (choice === 'phone') void buyOnPhone(chosenAt, agreed);
    else void buy(choice, chosenAt, agreed);
  };

  const buy = async (offer: StoreOffer, index: number, agreed: LicenceAgreed): Promise<void> => {
    const sold = shelf.peek();
    if (store === undefined || sold === null || phase.peek() !== 'agree') return;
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
        back(createNotice(created, held), index);
        return;
      }
      const id = await host.id();
      if (id === null) {
        back('failed', index);
        return;
      }
      if (store.id === PAYMENTWALL_STORE) {
        const refused = await startPayment(offer.product === 'upgrade' ? 'upgrade' : undefined, agreed);
        if (refused !== null) {
          if (refused === 'changed') upgradeGone();
          else if (refused === 'agree') agreeTo(offer, index, refused);
          else back(refused, index);
          return;
        }
        // Its own screens take the keys until they close.
        phase.value = 'paying';
        show('actions', 0);
        const paid = await store.buy(offer.product, id);
        if (!paid.ok) {
          back(paid.failure === 'cancelled' ? null : 'failed', index);
          return;
        }
        made = making;
        awaitLicence(held);
        return;
      }
      const bought = await store.buy(offer.product, id);
      if (!bought.ok) {
        back(bought.failure === 'cancelled' ? null : 'failed', index);
        return;
      }
      // (A receipt store's shelf names its country: `shelved`.)
      pending = { country: sold.country!, store: store.id, product: offer.product, receipt: bought.receipt, agreed };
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
    info: () => host.info(),
    redeemed: (licensed, made) => options.done(made, screen, licensed),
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
  const phoneBack = (found: BuyNotice | null, index: number): void => {
    batch(() => {
      notice.value = found;
      phase.value = 'ready';
      chosen.value = null;
    });
    show('actions', index);
  };

  /**
   * "Buy on your phone" (step 78w4b2a): the create run, as an offer's, then the household's id and
   * this TV as its payment start (step 90b1), then the QR screen with the website's page for it,
   * awaiting the licence a payment there gives (`paidArrived`).
   */
  const buyOnPhone = async (index: number, agreed: LicenceAgreed): Promise<void> => {
    const base = host.base;
    if (base === undefined || phase.peek() !== 'agree') return;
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
        phoneBack(createNotice(created, held), index);
        return;
      }
      const id = await host.id();
      if (id === null) {
        phoneBack('failed', index);
        return;
      }
      const lang = pageLang(host.lang === undefined ? 'en' : host.lang());
      // (The phone picks the product: none named.)
      const refused = await startPayment(undefined, agreed);
      if (refused !== null) {
        if (refused === 'agree') agreeTo('phone', index, refused);
        else phoneBack(refused, index);
        return;
      }
      batch(() => {
        phase.value = 'ready';
        chosen.value = null;
      });
      show('actions', index);
      // A covered TV (step 90c2) waits for its code's holding to grow.
      if (!phone.open(phoneLink(base, id, lang), phoneAddress(base), (shown) => paidArrived(shown, held))) {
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
    country: computed(() => shelf.value?.country ?? host.country?.value ?? null),
    english: store?.id === PAYMENTWALL_STORE,
    web,
    view: licence.view,
    oneOwned,
    chosen,
    voucher,
    phone,
    get screen() {
      return screen;
    },
    open() {
      batch(() => {
        notice.value = null;
        // A box left open by Close is closed.
        if (phase.peek() === 'agree') phase.value = 'ready';
        chosen.value = null;
      });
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
        onIntent: (intent) => {
          // Back from the box returns to the offers (Task 10).
          if (intent === 'BACK' && phase.peek() === 'agree') {
            unchoose();
            return true;
          }
          return phase.peek() === 'paying';
        },
        onSelect: (focus) => {
          if (focus.zone === 'offers') {
            const offer = offers()[focus.index];
            if (offer !== undefined) agreeTo(offer, focus.index);
            return;
          }
          const action = buyActions(phase.peek(), web.peek(), notice.peek())[focus.index];
          if (action === 'phone') agreeTo('phone', focus.index);
          else if (action === 'pay') pay();
          else if (action === 'back') unchoose();
          else if (action === 'see') options.seeTvs?.();
          else if (action === 'voucher') voucher.open();
          else if (action === 'retry') void post();
          else if (action === 'again') confirm(1);
          else nav.pop();
        },
      });
    },
  };
}
