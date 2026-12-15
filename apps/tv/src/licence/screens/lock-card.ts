import type { ReadonlySignal } from '@preact/signals';
import { computed } from '@preact/signals';
import type { LicenceLockReason } from '@lablo/data/client';
import type { RootBackPolicy } from '@lablo/platform-api';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';
import type { LicenceView } from '../licence-schedule';
import type { LicenceCheck, LicenceChecker } from './licence-page';

/**
 * The lock card (RELAY step 72c, decision 1), licence.js's screen right above the live list:
 * main's trigger (`createLicenceLock`) shows it whenever the licence is locked and the live list
 * or a covered screen would show. It says why (the free trial ended, and from step 90b3 when the
 * Lablo code's One covers another TV; or Lablo couldn't check for too long) and what stays open,
 * then four buttons in a row:
 *
 *   Buy                       74a3: the Buy screen (`buy`), else the Licence page;
 *   I already have a licence  73b2a: the link screen (`have`: a QR and a short code), else the Licence page;
 *   Check now                 a licence run now, the check the page shares ("Checking…", then how it went);
 *   Settings                  Settings, over the card (Back returns to it); for a kids viewer
 *                             "Who's watching?" (step 81e2, `who`: the app starts again at the picker).
 *
 * When Lablo couldn't check for too long (`unchecked`, step 96k3, T4: an offline TV, often a paying
 * one) the card is about the internet, not the licence: "Check now" first, then "Check the
 * connection" (`connection`: Settings' connection check over the card, Back returns to it), "I
 * already have a licence", Settings, and Buy last. A blocked TV has "Check now" and Settings only.
 *
 * A TV that said "Not now" to its ID at setup (`canAllow`, step 96y, S6) has "Allow this TV's ID"
 * after Buy (allow.ts), and the card says what it brings; never on a kids viewer's card.
 *
 * It opens on its first button: Buy, or "Check now" when Lablo couldn't check or the TV is blocked.
 * Back is the platform's root Back: where that is the app's exit dialog (Tizen, the browser), "Exit
 * Lablo?" over the card; where it leaves (webOS), it leaves.
 *
 * licence.js code (a lazy file).
 */

export type LockAction = 'buy' | 'allow' | 'have' | 'check' | 'connection' | 'settings';
/** The card's buttons, in order. */
export const LOCK_ACTIONS: readonly LockAction[] = ['buy', 'have', 'check', 'settings'];
/** The buttons of a TV that said "Not now" to its ID and may allow it after all (step 96y, S6). */
export const ALLOW_ACTIONS: readonly LockAction[] = ['buy', 'allow', 'have', 'check', 'settings'];
/** A blocked TV's buttons (step 94c4): nothing to buy or join, only "Check now" and Settings (or "Who's watching?"). */
export const BLOCKED_ACTIONS: readonly LockAction[] = ['check', 'settings'];
/** An offline TV's buttons (`unchecked`, step 96k3): the check and the connection first, Buy last. */
export const OFFLINE_ACTIONS: readonly LockAction[] = ['check', 'connection', 'have', 'settings', 'buy'];
/** The same without a connection check to open. */
const OFFLINE_PLAIN: readonly LockAction[] = ['check', 'have', 'settings', 'buy'];
/** "Exit Lablo?" over the card. */
export const LICENCE_EXIT_SCREEN = 'licence-exit';

/** The card's buttons for `reason`; `connection`: whether "Check the connection" can open (step 96k3); `allow`: whether "Allow this TV's ID" can (step 96y). */
export function lockActions(reason: LicenceLockReason | null, connection: boolean, allow = false): readonly LockAction[] {
  if (reason === 'blocked') return BLOCKED_ACTIONS;
  if (reason === 'unchecked') return connection ? OFFLINE_ACTIONS : OFFLINE_PLAIN;
  return allow ? ALLOW_ACTIONS : LOCK_ACTIONS;
}

const actionsZone = (actions: readonly LockAction[]): ZoneSpec => ({ kind: 'list', id: 'actions', axis: 'horizontal', count: actions.length });
const EXIT_BUTTONS: readonly ZoneSpec[] = [{ kind: 'list', id: 'buttons', axis: 'horizontal', count: 2 }];

export interface LockCardOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  /** Why the TV is locked (main's `LicenceSchedule.locked`). */
  readonly locked: ReadonlySignal<LicenceLockReason | null>;
  /** The licence's state (main's `LicenceSchedule.view`), for what the Lablo code holds (step 90b3). */
  readonly view?: ReadonlySignal<LicenceView | null>;
  /** The check the Licence page shares. */
  readonly check: LicenceChecker;
  /** The Licence page: Buy without `buy`, and "I already have a licence" without `have`. */
  readonly page: () => void;
  /** Buy (step 74a3): the Buy screen. */
  readonly buy?: () => void;
  /** "I already have a licence" (step 73b2a): the link screen. */
  readonly have?: () => void;
  /** Opens Settings over the card. */
  readonly settings: () => void;
  /** Opens Settings' "Check the connection" over the card (step 96k3): an offline card's second button. Without it, no such button. */
  readonly connection?: () => void;
  /** Opens "Allow this TV's ID" over the card (step 96y); never offered on a kids viewer's card. */
  readonly allow?: () => void;
  /** A kids viewer watches (step 81e2): the fourth button is "Who's watching?", this, in place of Settings. */
  readonly who?: () => void;
  /** The platform's root Back (`Platform.rootBackPolicy()`). */
  readonly rootBack: RootBackPolicy;
  /** Leaves the app (`Platform.exitApp()`). */
  readonly leave: () => void;
}

export interface LockCard {
  /** Why it is locked. */
  readonly reason: ReadonlySignal<LicenceLockReason | null>;
  /** The licence's state, when given: the card says when the code's Ones cover other TVs (step 90b3). */
  readonly view: ReadonlySignal<LicenceView | null> | undefined;
  readonly check: ReadonlySignal<LicenceCheck>;
  /** Whether the fourth button is "Who's watching?" (step 81e2: a kids viewer's card). */
  readonly who: boolean;
  /** Whether "Check the connection" can open (step 96k3): an offline card lists it. */
  readonly connection: boolean;
  /** Whether the card has "Allow this TV's ID" now (step 96y). */
  readonly allow: ReadonlySignal<boolean>;
  /** The card's screen once opened: its buttons draw from it under "Exit Lablo?" too. */
  readonly screen: Screen | null;
  /** Pushes the card on the navigator. */
  open(): void;
}

export function createLockCard(options: LockCardOptions): LockCard {
  const { nav, check } = options;
  const connection = options.connection !== undefined;
  const allow = computed(() => {
    if (options.allow === undefined || options.who !== undefined || options.view === undefined) return false;
    // Before a start's first answer, the reason the last start kept is enough: no button comes a moment later.
    const view = options.view.value;
    return view === null ? options.locked.value === 'no-trial' : view.canAllow === true;
  });
  /** The buttons as drawn (`lockActions` gives the same list for the same buttons). */
  const shown = computed(() => lockActions(options.locked.value, connection, allow.value));

  const exitDialog = (): void => {
    nav.push({
      id: LICENCE_EXIT_SCREEN,
      zones: EXIT_BUTTONS,
      onSelect: (focus) => {
        if (focus.index === 1) options.leave();
        // The browser can't close its tab, so the dialog closes either way.
        nav.pop();
      },
    });
  };

  let card: Screen | null = null;
  let watching: (() => void) | null = null;
  return {
    reason: options.locked,
    view: options.view,
    check: check.check,
    who: options.who !== undefined,
    connection,
    allow,
    get screen() {
      return card;
    },
    open() {
      check.opened();
      if (watching !== null) watching();
      // It opens on its first button (the navigator's start): Buy, or "Check now" (offline, blocked).
      const screen = nav.push({
        id: LICENCE_LOCK_SCREEN,
        zones: [actionsZone(shown.peek())],
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          if (options.rootBack === 'platform-back') options.leave();
          else exitDialog();
          return true;
        },
        onSelect: (focus) => {
          // The buttons as drawn now: a check that answers `blocked` while the card is open drops Buy and "I already have a licence".
          const action = shown.peek()[focus.index];
          if (action === 'check') check.run();
          else if (action === 'connection') options.connection?.();
          else if (action === 'allow') options.allow?.();
          else if (action === 'settings') (options.who ?? options.settings)();
          else if (action === 'have' && options.have !== undefined) options.have();
          else if (action === 'buy' && options.buy !== undefined) options.buy();
          else options.page();
        },
      });
      card = screen;
      // The buttons follow the reason (steps 94c4, 96k3): when they change, the focus goes to "Check now",
      // the button that most often changed them. When only "Allow this TV's ID" comes or goes (step
      // 96y: the first answer after a start), it stays on its button; on that one, gone, it goes to Buy
      // (the navigator takes -1 as the first).
      let was = shown.peek();
      watching = shown.subscribe((now) => {
        if (!screen.open || now === was) {
          was = now;
          return;
        }
        const plain = now[0] === 'buy' && was[0] === 'buy';
        const at = plain ? now.indexOf(was[screen.position('actions').index]!) : now.indexOf('check');
        was = now;
        screen.update(actionsZone(now));
        screen.focus('actions', at);
      });
    },
  };
}
