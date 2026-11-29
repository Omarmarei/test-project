import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { ContentKey } from '@lablo/core';
import type { GuideChannel, Navigator } from '@lablo/ui';

/**
 * The guide's cell on air (RELAY step 66c): OK on the programme on air of a channel whose archive
 * holds it opens this small menu over the guide, instead of playing the channel at once.
 *
 *   actions  (a row: "Watch live", focused first, then "Start over")
 *
 * - **Watch live** closes the menu and hands the programme to `live` (the guide plays the channel,
 *   as OK on the cell did before).
 * - **Start over** closes it and hands the programme to `startOver` (the guide plays it from the
 *   channel's archive, from its start: the player over the guide, as the details' "Watch from the
 *   start" does).
 * - Back closes it, the guide's focus where it was. Only the menu's own keys close it: it is on
 *   top then.
 */

/** The menu's id on the navigator, and its one zone's. */
export const NOW_SCREEN = 'guide-now';
export const NOW_ZONE = 'actions';

/** The menu's buttons, in order. */
export type NowAction = 'live' | 'startOver';
export const NOW_ACTIONS: readonly NowAction[] = ['live', 'startOver'];

/** The programme on air the menu opens on. */
export interface NowTarget {
  readonly key: ContentKey;
  readonly channel: GuideChannel;
  /** The programme's own times in the grid (UTC minutes) and its title. */
  readonly start: number;
  readonly end: number;
  readonly title: string;
}

export interface NowMenuOptions {
  /** The live screen's navigator: the menu is a screen on it, over the guide. */
  readonly nav: Navigator;
  /** "Watch live": the menu has closed. */
  readonly live: (target: NowTarget) => void;
  /** "Start over": the menu has closed. */
  readonly startOver: (target: NowTarget) => void;
}

export interface NowMenu {
  /** The menu's programme while it shows. */
  readonly shown: ReadonlySignal<NowTarget | null>;
  /** Opens the menu on `target`. */
  open(target: NowTarget): void;
}

export function createNowMenu(options: NowMenuOptions): NowMenu {
  const { nav } = options;
  const shown = signal<NowTarget | null>(null);

  const close = (): void => {
    shown.value = null;
    nav.pop();
  };

  return {
    shown,
    open(target: NowTarget): void {
      // (Only the guide's OK opens it, and the menu is on top while it shows.)
      shown.value = target;
      nav.push({
        id: NOW_SCREEN,
        zones: [{ kind: 'list', id: NOW_ZONE, axis: 'horizontal', count: NOW_ACTIONS.length }],
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          close();
          return true;
        },
        onSelect: (focus) => {
          close();
          if (NOW_ACTIONS[focus.index] === 'startOver') options.startOver(target);
          else options.live(target);
        },
      });
    },
  };
}
