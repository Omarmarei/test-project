import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { HelperListItem } from '@lablo/data/client';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import { GROUPS_VISIBLE } from './groups-state';

/**
 * Settings › "Trusted phones" (RELAY step 79a2, ADR-017 "The family helper"): the phones this TV
 * keeps as helpers (step 79a1's record, which a relay worker of its own reads for each call),
 * pushed on the live navigator from the settings screen.
 *
 *   rows    (a phone each: its name, then the day it was added, after "Connected now" while it is
 *           (step 79b3b); the newest first; OK opens the dialog)
 *   remove  (`HELPER_REMOVE`: "Remove ‹name›?", "Remove", focused, and "Cancel")
 *
 * - **The rows** are read at each opening (`helpers()`); a read that fails says so. With none, the
 *   line under the header says how a phone asks.
 * - **Remove** forgets the phone (`forgetHelper(id)`; one already gone is no failure), then the
 *   rows are read again and the focus stays where it was, clamped. One that fails keeps the rows
 *   and says so under the header until the next removal or opening. The dialog closes at once;
 *   Back or "Cancel" removes nothing.
 * - **No PIN:** a removal only takes a helper's reach away.
 * - `pending` counts the calls in flight: 0 means the page is settled (e2e).
 */

export const HELPERS_SCREEN = 'helpers';
/** OK's dialog over the page. */
export const HELPER_REMOVE = 'helper-remove';
/** The screens the page puts on the live navigator. */
export const HELPER_SCREENS: readonly string[] = [HELPERS_SCREEN, HELPER_REMOVE];
/** The dialog's buttons. */
export const HELPER_REMOVE_BUTTON = 0;
export const HELPER_CANCEL_BUTTON = 1;

export type HelpersStatus = 'loading' | 'ready' | 'failed';

/** What the page needs from main: the data engine's calls (tests pass a fake), and the helper link's connected phones. */
export interface HelpersEngine {
  helpers(): Promise<HelperListItem[]>;
  forgetHelper(id: string): Promise<boolean>;
  /** The ids of the phones connected now (step 79b3b): their rows say "Connected now". */
  readonly connected: ReadonlySignal<readonly string[]>;
}

export interface HelpersPage {
  /** The page while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<HelpersStatus>;
  readonly rows: ReadonlySignal<readonly HelperListItem[]>;
  /** The phone OK's dialog is about (`null`: no dialog). */
  readonly menu: ReadonlySignal<HelperListItem | null>;
  /** The last removal failed. */
  readonly removeFailed: ReadonlySignal<boolean>;
  /** The ids of the phones connected now (the engine's). */
  readonly connected: ReadonlySignal<readonly string[]>;
  /** Calls in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  /** Opens the page and reads the phones. */
  open(): void;
  dispose(): void;
}

export function createHelpersPage(nav: Navigator, engine: HelpersEngine): HelpersPage {
  const screen = signal<Screen | null>(null);
  const status = signal<HelpersStatus>('loading');
  const rows = signal<readonly HelperListItem[]>([]);
  const menu = signal<HelperListItem | null>(null);
  const removeFailed = signal(false);
  const pending = signal(0);
  let disposed = false;
  /** Bumps at each opening, closing and disposal: a call for an earlier opening is dropped. */
  let opening = 0;

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: GROUPS_VISIBLE });

  const settle = (): void => {
    pending.value -= 1;
  };

  /** Reads the phones for opening `mine`; the zone follows. */
  const read = (mine: number): void => {
    pending.value += 1;
    engine.helpers().then(
      (list) => {
        settle();
        if (mine !== opening) return;
        rows.value = list;
        status.value = 'ready';
        screen.peek()?.update(zone(list.length));
      },
      (error: unknown) => {
        settle();
        if (mine !== opening) return;
        console.warn('The trusted phones could not be read', error);
        status.value = 'failed';
      },
    );
  };

  /** Forgets `row`'s phone, then reads the rows again. */
  const remove = (row: HelperListItem): void => {
    const mine = opening;
    removeFailed.value = false;
    pending.value += 1;
    engine.forgetHelper(row.id).then(
      () => {
        settle();
        if (mine === opening) read(mine);
      },
      (error: unknown) => {
        settle();
        if (mine !== opening) return;
        console.warn('A trusted phone could not be removed', error);
        removeFailed.value = true;
      },
    );
  };

  const close = (): void => {
    // (A call still out is dropped.)
    opening += 1;
    screen.value = null;
    nav.pop();
  };

  const closeMenu = (): void => {
    menu.value = null;
    nav.pop();
  };

  /** OK on row `index`: the dialog over the page. */
  const openMenu = (index: number): void => {
    // (The navigator selects only inside the zone, whose count is the rows'.)
    const row = rows.peek()[index]!;
    menu.value = row;
    nav.push({
      id: HELPER_REMOVE,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onSelect: (focus) => {
        closeMenu();
        if (focus.index === HELPER_REMOVE_BUTTON) remove(row);
      },
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        closeMenu();
        return true;
      },
    });
  };

  return {
    screen,
    status,
    rows,
    menu,
    removeFailed,
    connected: engine.connected,
    pending,
    open(): void {
      if (disposed) return;
      opening += 1;
      rows.value = [];
      status.value = 'loading';
      removeFailed.value = false;
      screen.value = nav.push({
        id: HELPERS_SCREEN,
        zones: [zone(0)],
        onSelect: (focus) => openMenu(focus.index),
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          close();
          return true;
        },
      });
      read(opening);
    },
    dispose(): void {
      disposed = true;
      opening += 1;
    },
  };
}
