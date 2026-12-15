import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { HelperListItem } from '@lablo/data/client';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import { GROUPS_VISIBLE } from './groups-state';

/**
 * Settings › "Family helpers" (RELAY step 79a2, ADR-017 "The family helper"; "Trusted phones" until step 96s): the phones this TV
 * keeps as helpers (step 79a1's record, which a relay worker of its own reads for each call),
 * pushed on the live navigator from the settings screen.
 *
 *   rows    (a phone each: its name, then the day it was added, after "Connected now" while it is
 *           (step 79b3b); the newest first; OK opens the dialog)
 *   remove  (`HELPER_REMOVE`: "Remove ‹name›?", "Remove", focused, and "Cancel")
 *
 * - **The rows** are read at each opening (`helpers()`); a read that fails says so.
 * - **With none** (step 96s, ux-pass G4) the page says how a phone asks, over a button of its own
 *   zone (`actions`, focused) that opens "Phone remote" over the page. Back from any screen over
 *   it, the rows are read again: the phone may have been kept there.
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
/** The empty page's button's zone (step 96s). */
export const HELPERS_LEAD = 'actions';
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
  /** The empty page's button shows: "Open Phone remote" (step 96s). */
  readonly lead: ReadonlySignal<boolean>;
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

/** `remote`: opens "Phone remote" (main's); without it the empty page has no button. */
export function createHelpersPage(nav: Navigator, engine: HelpersEngine, remote?: { open(): void }): HelpersPage {
  const screen = signal<Screen | null>(null);
  const status = signal<HelpersStatus>('loading');
  const rows = signal<readonly HelperListItem[]>([]);
  const menu = signal<HelperListItem | null>(null);
  const lead = signal(false);
  const removeFailed = signal(false);
  const pending = signal(0);
  let disposed = false;
  /** Bumps at each opening, closing and disposal: a call for an earlier opening is dropped. */
  let opening = 0;

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: GROUPS_VISIBLE });

  const leadZone = (shown: boolean): ZoneSpec => ({ kind: 'list', id: HELPERS_LEAD, axis: 'horizontal', count: shown ? 1 : 0 });

  const settle = (): void => {
    pending.value -= 1;
  };

  /** The phones read: the zones follow, and the focus when the empty page's button comes or goes. */
  const show = (list: readonly HelperListItem[]): void => {
    rows.value = list;
    status.value = 'ready';
    // (A read for a closed page never gets here.)
    const shown = screen.peek()!;
    const leads = list.length === 0 && remote !== undefined;
    shown.update(zone(list.length));
    shown.update(leadZone(leads));
    if (leads === lead.peek()) return;
    lead.value = leads;
    shown.focus(leads ? HELPERS_LEAD : 'rows', 0);
  };

  /** Reads the phones for opening `mine`. */
  const read = (mine: number): void => {
    pending.value += 1;
    engine.helpers().then(
      (list) => {
        settle();
        if (mine === opening) show(list);
      },
      (error: unknown) => {
        settle();
        if (mine !== opening) return;
        console.warn('The trusted phones could not be read', error);
        status.value = 'failed';
        // What an earlier read showed is off the screen now: no row or button left to press.
        const shown = screen.peek()!;
        rows.value = [];
        lead.value = false;
        shown.update(zone(0));
        shown.update(leadZone(false));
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

  /** A screen of another's went over the page ("Phone remote", step 96s). */
  let left = false;
  const stopFollowing = nav.subscribe((focus) => {
    if (screen.peek() === null) return;
    if (HELPER_SCREENS.indexOf(focus.screen) === -1) left = true;
    else if (left) {
      left = false;
      read(opening);
    }
  });

  return {
    screen,
    status,
    rows,
    menu,
    lead,
    removeFailed,
    connected: engine.connected,
    pending,
    open(): void {
      if (disposed) return;
      opening += 1;
      rows.value = [];
      status.value = 'loading';
      lead.value = false;
      left = false;
      removeFailed.value = false;
      screen.value = nav.push({
        id: HELPERS_SCREEN,
        zones: [zone(0), leadZone(false)],
        onSelect: (focus) => (focus.zone === HELPERS_LEAD ? remote?.open() : openMenu(focus.index)),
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
      stopFollowing();
      opening += 1;
    },
  };
}
