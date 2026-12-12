import type { ReadonlySignal } from '@preact/signals';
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
 * It opens on Buy, or on "Check now" when Lablo couldn't check. Back is the platform's root Back:
 * where that is the app's exit dialog (Tizen, the browser), "Exit Lablo?" over the card; where it
 * leaves (webOS), it leaves.
 *
 * licence.js code (a lazy file).
 */

/** The card's buttons, in order. */
export const LOCK_ACTIONS = ['buy', 'have', 'check', 'settings'] as const;
export type LockAction = (typeof LOCK_ACTIONS)[number];
/** A blocked TV's buttons (step 94c4): nothing to buy or join, only "Check now" and Settings (or "Who's watching?"). */
export const BLOCKED_ACTIONS: readonly LockAction[] = ['check', 'settings'];
/** "Exit Lablo?" over the card. */
export const LICENCE_EXIT_SCREEN = 'licence-exit';

/** The card's buttons for `reason`. */
export function lockActions(reason: LicenceLockReason | null): readonly LockAction[] {
  return reason === 'blocked' ? BLOCKED_ACTIONS : LOCK_ACTIONS;
}

const actionsZone = (reason: LicenceLockReason | null): ZoneSpec => ({ kind: 'list', id: 'actions', axis: 'horizontal', count: lockActions(reason).length });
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
  /** The card's screen once opened: its buttons draw from it under "Exit Lablo?" too. */
  readonly screen: Screen | null;
  /** Pushes the card on the navigator. */
  open(): void;
}

export function createLockCard(options: LockCardOptions): LockCard {
  const { nav, check } = options;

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
    get screen() {
      return card;
    },
    open() {
      check.opened();
      if (watching !== null) watching();
      const screen = nav.push({
        id: LICENCE_LOCK_SCREEN,
        zones: [actionsZone(options.locked.peek())],
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          if (options.rootBack === 'platform-back') options.leave();
          else exitDialog();
          return true;
        },
        onSelect: (focus) => {
          // The buttons as drawn now: a check that answers `blocked` while the card is open drops Buy and "I already have a licence".
          const action = lockActions(options.locked.peek())[focus.index];
          if (action === 'check') check.run();
          else if (action === 'settings') (options.who ?? options.settings)();
          else if (action === 'have' && options.have !== undefined) options.have();
          else if (action === 'buy' && options.buy !== undefined) options.buy();
          else options.page();
        },
      });
      card = screen;
      const reason = options.locked.peek();
      if (reason === 'unchecked' || reason === 'blocked') screen.focus('actions', lockActions(reason).indexOf('check'));
      // The zone's count follows the reason (step 94c4): `screen.update` keeps the focus in range.
      let was = reason;
      watching = options.locked.subscribe((now) => {
        if (!screen.open || (now === 'blocked') === (was === 'blocked')) {
          was = now;
          return;
        }
        was = now;
        screen.update(actionsZone(now));
        screen.focus('actions', lockActions(now).indexOf('check'));
      });
    },
  };
}
