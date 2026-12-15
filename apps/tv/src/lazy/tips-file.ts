import type { ReadonlySignal } from '@preact/signals';
import type { Navigator, Screen } from '@lablo/ui';
import type { AlertHandle, AlertSpec } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import type { TipBudget } from '../tips/tip-budget';
import type { TipCard, TipRow, TipTarget, TipsFile } from '../tips/tips';
import type { TipStripHost } from './tip-strip';

/**
 * Main's host of the one-time tips (RELAY step 96i2, docs/design/ux-pass.md L2). `offer(id)` asks
 * the start's budget (../tips/tip-budget.ts); a yes loads tips.js quietly (its `import()` lives
 * here, in main, as a lazy file may depend only on main) and shows the tip's card on the alert
 * host, low priority, so a reminder or a prayer alert goes first.
 *
 * - The card's first paint (the host's `shown` holds it) writes the tip (`budget.painted`): any
 *   answer then ends it for good. A card that never painted (tips.js failed to load, it had no card,
 *   the player opened while it waited) gives the start back (`budget.release`).
 * - The player opening closes the card: a tip never shows over the picture.
 * - "Show me" opens the card's Settings page (`open`).
 * - A card that painted tells its answer (`answered`, step 96i6): the usage report counts it.
 * - "What's new" (step 96i5) offers its own card (`offer`'s `card`: main keeps its entries).
 */
export interface TipOffersOptions {
  readonly budget: TipBudget;
  readonly alerts: { show(spec: AlertSpec): AlertHandle; readonly shown: ReadonlySignal<AlertSpec | null> };
  readonly playerOpen: ReadonlySignal<boolean>;
  /** The navigator whose screens `afterClose` watches. */
  readonly nav: Pick<Navigator, 'subscribe'> & { readonly top: Pick<Screen, 'id'> };
  /** "Show me": opens the target's page (on `row`, for "Player"'s). */
  readonly open: (target: TipTarget, row?: TipRow) => void;
  /** Default: the app's tips.js. */
  readonly load?: () => Promise<TipsFile>;
  /** A card that showed has its answer (step 96i6: the usage report's `tip` event): a button's id, or the host's end; a key strip's is `shown`. */
  readonly answered?: (id: string, answer: string) => void;
  /** The key strip's host (./tip-strip.tsx) and the player's info bar it sits above (step 96o2b; none: `strip` offers nothing). */
  readonly strip?: { readonly host: Pick<TipStripHost, 'show' | 'hide' | 'shown'>; readonly infoBar: ReadonlySignal<boolean> };
}

/**
 * A tip's card from tips.js (`offer`'s `card`): null for none; a promise for one that waits on
 * something else first (the prayer offer on cities.js, step 96j3): a failed wait shows no card and
 * gives the start back.
 */
export type TipCardOf = (file: TipsFile) => TipCard | null | Promise<TipCard | null>;

/** Hears the answer of a tip's card that showed, and the card answered (a chain's last: the welcome tour's, step 96j5). */
export type TipThen = (answer: string, card: TipCard) => void;

export interface TipOffers {
  /**
   * Offers tip `id` now (see the module's comment); `card` makes its card from tips.js (default the
   * file's own for `id`); `then` hears the answer of a card that showed (step 96j3: the prayer
   * offer's city), after "Show me" opened its page. A card's `next` answer shows its `next` card
   * (step 96j5, the welcome tour): the tip answers once, at the chain's end.
   */
  offer(id: string, card?: TipCardOf, then?: TipThen): void;
  /**
   * Offers tip `id` once `screen` has left the navigator (a dialog closed); a later call replaces a
   * waiting one. Back on screen `there`, the page the tip leads to, the viewer knows it: never offered (step 96s).
   */
  afterClose(screen: Pick<Screen, 'open'>, id: string, there?: string): void;
  /** Writes mark `id` among the tips shown, with no card (`remote-used`, step 96i3: Home's "More" row reads it). */
  note(id: string): void;
  /**
   * Offers tip `id`'s key strip (step 96o2b: `catchup-keys`, ux-pass W1) over the player's info bar:
   * the budget's player tip. tips.js's strip for `id` shows if the bar is still up once it loaded,
   * above the bar; showing writes the tip and tells the usage report `shown`. The bar going hides
   * it. One that never showed (no strip, the bar gone, tips.js failed) gives the start back.
   */
  strip(id: string): void;
}

/** A tip card's buttons: "Show me" is focused, BACK answers "Not now". */
export const TIP_ACTIONS: readonly string[] = ['show', 'later'];

/** tips.js, loaded quietly (no loading screen); the cards and the key strip (./tip-strip.tsx) both come from it. */
export const loadTips = (): Promise<TipsFile> => import('../tips/tips').then((file) => file.openTips());

export function createTipOffers(options: TipOffersOptions): TipOffers {
  const { budget, alerts, playerOpen } = options;
  const load = options.load ?? loadTips;
  let stopWaiting: (() => void) | null = null;

  /** Tip `id`'s answer, once: the usage report, "Show me"'s page, then the caller's `then` with the card answered. */
  const end = (id: string, card: TipCard, answer: string, then?: TipThen): void => {
    options.answered?.(id, answer);
    if (answer === 'show' && card.target !== undefined) options.open(card.target, card.row);
    then?.(answer, card);
  };

  /**
   * Shows tip `id`'s `card`. `chained`: a card the one before it led to with `next` (step 96j5): the
   * tip holds the start and painted already, so the budget is not asked again, and the chain ends
   * with the answer it has (`closed` when the player opened meanwhile).
   */
  const show = (id: string, card: TipCard | null, then?: TipThen, chained = false): void => {
    if (card === null || playerOpen.peek()) {
      if (!chained) budget.release(id);
      else if (card !== null) end(id, card, 'closed', then);
      return;
    }
    const spec: AlertSpec = { id: `tip-${id}`, priority: ALERT_PRIORITY.low, actions: card.actions ?? TIP_ACTIONS, text: card.text };
    const handle = alerts.show(spec);
    let painted = false;
    const stopShown = alerts.shown.subscribe((now) => {
      if (now !== spec || painted) return;
      painted = true;
      if (!chained) budget.painted(id);
    });
    const stopPlayer = playerOpen.subscribe((open) => {
      if (open) handle.close();
    });
    void handle.answer.then((answer) => {
      stopShown();
      stopPlayer();
      if (!painted && !chained) {
        budget.release(id);
        return;
      }
      if (answer === 'next' && card.next !== undefined) show(id, card.next, then, true);
      else end(id, card, answer, then);
    });
  };

  const offer = (id: string, cardOf?: TipCardOf, then?: TipThen): void => {
    if (!budget.offer(id)) return;
    load()
      .then((file) => (cardOf === undefined ? file.card(id) : cardOf(file)))
      .then(
        (card) => show(id, card, then),
        (error: unknown) => {
          budget.release(id);
          console.warn('A tip could not be shown', error);
        },
      );
  };

  const strip = (id: string): void => {
    const { strip: bar } = options;
    if (bar === undefined || !budget.offer(id, true)) return;
    load()
      .then((file) => {
        const spec = file.strip(id);
        if (spec === null || !playerOpen.peek() || !bar.infoBar.peek()) return false;
        return bar.host.show(spec.text, spec.above);
      })
      .then(
        (shown) => {
          if (!shown) {
            budget.release(id);
            return;
          }
          budget.painted(id);
          options.answered?.(id, 'shown');
          // The bar going takes the strip with it (a key hides it anyway: the bar's own timer is the one that needs this).
          const view = bar.host.shown.peek();
          let stopBar: (() => void) | null = null;
          const stopShown = bar.host.shown.subscribe((now) => {
            if (now === view) return;
            stopBar?.();
            stopShown();
          });
          stopBar = bar.infoBar.subscribe((up) => {
            if (!up && bar.host.shown.peek() === view) bar.host.hide();
          });
        },
        (error: unknown) => {
          budget.release(id);
          console.warn('A tip could not be shown', error);
        },
      );
  };

  return {
    offer,
    strip,
    note: (id) => budget.note(id),
    afterClose(screen, id, there) {
      stopWaiting?.();
      let done = false;
      const stop = options.nav.subscribe(() => {
        if (done || screen.open) return;
        done = true;
        // After the navigator's own change: the offer shows nothing until tips.js is in anyway.
        void Promise.resolve().then(() => {
          stop();
          if (stopWaiting === stop) stopWaiting = null;
          if (options.nav.top.id === there) budget.note(id);
          else offer(id);
        });
      });
      stopWaiting = stop;
    },
  };
}
