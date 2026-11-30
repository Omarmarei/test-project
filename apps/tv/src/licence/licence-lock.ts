import type { ReadonlySignal } from '@preact/signals';
import type { LicenceLockReason } from '@lablo/data/client';
import type { Navigator, Screen } from '@lablo/ui';

/**
 * The lock's trigger in main.js (RELAY step 72c, decision 1): the lock card is licence.js's
 * screen on the live navigator, right above the live list (the root). Settings opens over it on
 * the same navigator, so Settings, Check the connection, Send a report, Help, Backup, About and
 * Licence stay open, and Back from Settings returns to the card.
 *
 * - **Turning locked** stops what plays (`stop`: the player, the live list's preview). On the live
 *   list or a covered screen (`covers`: the guide, movies, series, search, Home, the player and
 *   their menus), the screens close down to the live list and the card shows (`show`: licence.js,
 *   behind its loading screen the first time). In Settings nothing closes.
 * - **Each navigation** is looked at, one change later (`defer`, a microtask: the navigator tells
 *   its listeners inside its batch): the live list or a covered screen on top while locked closes
 *   down to the card again. So Back out of Settings, "Watch" from Settings › My teams and Back on
 *   licence.js's loading screen all meet the card.
 * - **Unlocked** (a check answers trial, licensed or exempt): the card closes when it is on top,
 *   or when Back reaches it, and `lifted` lets the preview come back.
 *
 * Main-bundle code.
 */

/** The lock card's screen id (licence.js pushes it; main looks for it). */
export const LICENCE_LOCK_SCREEN = 'licence-lock';

export interface LicenceLockOptions {
  readonly nav: Navigator;
  /** The live list: the navigator's root. */
  readonly home: Screen;
  /** Why the TV is locked (`LicenceSchedule.locked`; `null`: it isn't). */
  readonly locked: ReadonlySignal<LicenceLockReason | null>;
  /** Whether a screen, by its id, is one the lock covers (the live list always is). */
  readonly covers: (id: string) => boolean;
  /** Stops what plays: the player and the live list's preview. */
  readonly stop: () => void;
  /** Shows the card above the live list. */
  readonly show: () => void;
  /** The lock lifted: the live list's preview may come back. */
  readonly lifted?: () => void;
  /** Runs `run` after the navigator's change (default: a microtask). */
  readonly defer?: (run: () => void) => void;
}

export interface LicenceLock {
  /** The lock holds: nothing may play. */
  holds(): boolean;
  /** While locked, the screens close down to the live list and the card shows ("Watch" from Settings). */
  cover(): void;
  /** Follows the lock and the navigator from now (locked already: the card at once). */
  start(): void;
  dispose(): void;
}

const microtask = (run: () => void): void => {
  void Promise.resolve().then(run);
};

export function createLicenceLock(options: LicenceLockOptions): LicenceLock {
  const { nav, home, locked } = options;
  const defer = options.defer ?? microtask;
  let wasLocked = false;
  let pending = false;
  const unsubscribers: (() => void)[] = [];

  /** The live list, or a screen the lock covers, is on top. */
  const exposed = (): boolean => nav.top === home || options.covers(nav.top.id);

  const cover = (): void => {
    options.stop();
    while (nav.pop()) {
      // Down to the live list.
    }
    options.show();
  };

  /** What the top asks for now: the card over it, or the card gone. */
  const look = (): void => {
    if (locked.peek() !== null) {
      if (exposed()) cover();
    } else if (nav.top.id === LICENCE_LOCK_SCREEN) nav.pop();
  };

  return {
    holds: () => locked.peek() !== null,
    cover() {
      if (locked.peek() !== null) cover();
    },
    start() {
      if (unsubscribers.length > 0) return;
      unsubscribers.push(
        locked.subscribe((reason) => {
          if (reason !== null) {
            const first = !wasLocked;
            wasLocked = true;
            if (exposed()) cover();
            // In Settings: what plays stops all the same (a reason that changes while locked stops nothing more).
            else if (first) options.stop();
            return;
          }
          if (!wasLocked) return;
          wasLocked = false;
          if (nav.top.id === LICENCE_LOCK_SCREEN) nav.pop();
          options.lifted?.();
        }),
      );
      unsubscribers.push(
        nav.subscribe(() => {
          if (pending) return;
          const reason = locked.peek();
          if (reason !== null ? !exposed() : nav.top.id !== LICENCE_LOCK_SCREEN) return;
          pending = true;
          defer(() => {
            pending = false;
            look();
          });
        }),
      );
    },
    dispose() {
      for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
    },
  };
}
