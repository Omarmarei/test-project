import type { ReadonlySignal } from '@preact/signals';
import { isTipId } from '@lablo/data/client';

/**
 * The start's one tip (RELAY step 96i1, docs/design/ux-pass.md L2): main's budget for the one-time
 * hints. Every card that teaches or tells (the trial's warning, "What's new", the prayer offer, the
 * welcome tour, a feature's tip) goes through it, so a start shows one of them at most.
 *
 * - **`offer(id)`** asks for the start's tip: true spends it, and the caller then shows its card.
 *   It refuses while the profile's list is unread, for a kids viewer, once the start's tip is
 *   spent, for an id shown already (the profile's `tipsShown`, packages/data/src/tips.ts) or not
 *   an id, and by the player: a tip shows only with the player closed; a player tip (`player`)
 *   only over the player's info bar.
 * - **`claim(id)`** takes the start's tip whatever (the trial's warning, T2: it wins the start). It
 *   never refuses, and marks nothing (T2 keeps its own mark, `trialWarned`).
 * - **`painted(id)`** says the tip's card painted: its id is written (the profile's `tip` edit) and
 *   never offered again. Any answer counts, Back and "Not now" included.
 * - **`release(id)`** gives the start back when the tip holding it never painted (tips.js failed to
 *   load, the card was closed before it showed).
 *
 * A start is the app's start (`showLive` makes one budget): the app shown again opens no new one.
 * Pure: signals, the profile's read and its write come in.
 */
export interface TipBudgetOptions {
  /** The tips shown on this TV (the profile's `tipsShown`), read once; until it answers, and after a failed read, no tip. */
  readonly shown: () => Promise<readonly string[]>;
  /** A kids viewer watches: no tip, and no read. */
  readonly kids: boolean;
  /** The player is open. */
  readonly playerOpen: ReadonlySignal<boolean>;
  /** The player's info bar is up. */
  readonly infoBar: ReadonlySignal<boolean>;
  /** Writes a painted tip's id into the profile. */
  readonly mark: (id: string) => void;
}

export interface TipBudget {
  /** Whether tip `id` shows now (see the module's comment); true spends the start's tip. */
  offer(id: string, player?: boolean): boolean;
  /** Takes the start's tip for `id`, whatever (see the module's comment). */
  claim(id: string): void;
  /** Tip `id`'s card painted: written, and never offered again. */
  painted(id: string): void;
  /** Gives the start's tip back when `id` holds it and never painted. */
  release(id: string): void;
  /**
   * Writes mark `id` (step 96i3: `remote-used`, the first phone taken), a record with no card: it
   * takes no start, and a kids viewer writes none. Written once: an id the read list holds is not.
   */
  note(id: string): void;
}

export function createTipBudget(options: TipBudgetOptions): TipBudget {
  const { kids, playerOpen, infoBar } = options;
  /** The ids shown (`null` until the profile's list is read). */
  let shown: string[] | null = null;
  /** The id holding the start's tip (`null`: none yet). */
  let holder: string | null = null;
  /** Whether the holder painted (it then keeps the start). */
  let holderPainted = false;
  /** The marks written in this start (`note`), the list read or not. */
  const noted: string[] = [];

  if (!kids)
    options.shown().then(
      (list) => {
        shown = list.slice();
      },
      () => undefined,
    );

  return {
    offer(id, player = false) {
      // (A kids viewer's list is never read: `shown` stays null.)
      if (shown === null || holder !== null || !isTipId(id) || shown.indexOf(id) !== -1) return false;
      if (player ? !(playerOpen.peek() && infoBar.peek()) : playerOpen.peek()) return false;
      holder = id;
      holderPainted = false;
      return true;
    },
    claim(id) {
      if (holder !== null) return;
      holder = id;
      holderPainted = false;
    },
    painted(id) {
      if (holder === id) holderPainted = true;
      if (shown !== null && shown.indexOf(id) !== -1) return;
      shown?.push(id);
      options.mark(id);
    },
    release(id) {
      if (holder === id && !holderPainted) holder = null;
    },
    note(id) {
      if (kids || !isTipId(id) || noted.indexOf(id) !== -1 || (shown !== null && shown.indexOf(id) !== -1)) return;
      noted.push(id);
      shown?.push(id);
      options.mark(id);
    },
  };
}
