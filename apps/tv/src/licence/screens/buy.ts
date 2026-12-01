import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { LicencePurchase, LicenceResult } from '@lablo/data/client';
import type { DeviceInfo, Store, StoreOffer, StoreShelf } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditor, ZoneSpec } from '@lablo/ui';
import type { LicenceView } from '../licence-schedule';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';
import type { VoucherScreen } from './voucher';
import { createVoucher } from './voucher';

/**
 * The Buy screen (RELAY step 74a3, decisions 2 and 3), licence.js's screen over the Licence page
 * ("Buy a licence") or the lock card (Buy): what a licence is for (5 TVs) and the refund (14
 * days), the store's offers (the 1-year pass and lifetime, each at the store's own price text),
 * then "I have a voucher" (voucher.ts) and "Close".
 *
 * - **The shelf:** read from the platform's store at each opening (loading first). No store (Tizen
 *   and webOS until steps 76a and 75a), or one that can't sell here or doesn't answer: no offers, a
 *   line that says so, and the voucher still works.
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
 *
 * One ask at a time: nothing more is sent while a purchase runs. licence.js code (a lazy file).
 */

export const LICENCE_BUY_SCREEN = 'licence-buy';

/** The screen's state: the shelf loading, the offers (or none), a purchase running, or a receipt not confirmed yet. */
export type BuyPhase = 'loading' | 'ready' | 'buying' | 'unconfirmed';
/** Why a purchase didn't happen: it failed, or the create was refused. */
export type BuyNotice = 'failed' | 'conflict';
/** The screen's buttons. */
export type BuyAction = 'voucher' | 'retry' | 'close';

/** The buttons for `phase`. */
export function buyActions(phase: BuyPhase): BuyAction[] {
  if (phase === 'buying') return ['close'];
  if (phase === 'unconfirmed') return ['retry', 'close'];
  return ['voucher', 'close'];
}

/** Whether a licence can be bought for `view`: a trial, a lock, or a pass (lifetime has nothing to add). */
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
  readonly voucher: VoucherScreen;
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
  let screen: Screen | null = null;
  /** Bumps with each opening: an earlier opening's shelf is dropped. */
  let loads = 0;
  /** The receipt the server hasn't taken yet, and whether its purchase made the code. */
  let pending: LicencePurchase | null = null;
  let made = false;

  const offers = (): readonly StoreOffer[] => (phase.peek() === 'ready' ? (shelf.peek()?.offers ?? []) : []);
  const zones = (): ZoneSpec[] => [
    { kind: 'list', id: 'offers', axis: 'vertical', count: offers().length, neighbours: { down: 'actions' } },
    { kind: 'list', id: 'actions', axis: 'horizontal', count: buyActions(phase.peek()).length, neighbours: { up: 'offers' } },
  ];
  const onTop = (): boolean => screen !== null && nav.top === screen;
  /** The zones follow the phase; the focus goes to `zone` (on top only). */
  const show = (zone: 'offers' | 'actions', index: number): void => {
    if (screen === null || !screen.open) return;
    for (const one of zones()) screen.update(one);
    if (onTop()) screen.focus(zone, index);
  };

  const shelved = (mine: number, found: StoreShelf | null): void => {
    if (mine !== loads) return;
    batch(() => {
      shelf.value = found;
      phase.value = 'ready';
    });
    if (offers().length > 0) show('offers', 0);
    else show('actions', 0);
  };

  const load = (): void => {
    const mine = ++loads;
    batch(() => {
      phase.value = 'loading';
      shelf.value = null;
    });
    if (store === undefined) {
      shelved(mine, null);
      return;
    }
    store.products().then(
      (found) => shelved(mine, found),
      (error: unknown) => {
        console.warn('The store could not be read', error);
        shelved(mine, null);
      },
    );
  };

  /** Back on the offers with `found`'s line (`null`: quietly, a cancel). */
  const back = (found: BuyNotice | null, index: number): void => {
    batch(() => {
      notice.value = found;
      phase.value = 'ready';
    });
    show('offers', index);
  };

  /** Posts the receipt kept: done, or not confirmed yet ("Try again"). */
  const post = async (): Promise<void> => {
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
      return;
    }
    pending = null;
    phase.value = 'ready';
    show('actions', 0);
    options.done(made, screen, true);
  };

  const buy = async (offer: StoreOffer, index: number): Promise<void> => {
    const sold = shelf.peek();
    if (store === undefined || sold === null || phase.peek() !== 'ready') return;
    batch(() => {
      phase.value = 'buying';
      notice.value = null;
    });
    show('actions', 0);
    // A code new to this TV is shown once it is paid for (73a's code screen).
    const making = !(licence.view.peek()?.household ?? false);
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
      const bought = await store.buy(offer.product, id);
      if (!bought.ok) {
        back(bought.failure === 'cancelled' ? null : 'failed', index);
        return;
      }
      pending = { country: sold.country, store: store.id, product: offer.product, receipt: bought.receipt };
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

  return {
    phase,
    shelf,
    notice,
    voucher,
    get screen() {
      return screen;
    },
    open() {
      notice.value = null;
      // A purchase running, or a receipt not taken yet, shows as such; otherwise the shelf afresh.
      const busy = phase.peek() === 'buying' || pending !== null;
      // (Before the push: a platform with no store has its answer at once, and the zones follow it.)
      if (!busy) load();
      screen = nav.push({
        id: LICENCE_BUY_SCREEN,
        zones: zones(),
        initial: 'actions',
        onSelect: (focus) => {
          if (focus.zone === 'offers') {
            const offer = offers()[focus.index];
            if (offer !== undefined) void buy(offer, focus.index);
            return;
          }
          const action = buyActions(phase.peek())[focus.index];
          if (action === 'voucher') voucher.open();
          else if (action === 'retry') void post();
          else nav.pop();
        },
      });
    },
  };
}
