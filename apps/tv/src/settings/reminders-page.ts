import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey } from '@lablo/core';
import type { LoadedProfile } from '@lablo/data';
import type { KeyItemsRequest, Reminder } from '@lablo/data/client';
import { remindersOf } from '@lablo/data/client';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import { storedSources } from '../onboarding/engine-loader';
import { GROUPS_VISIBLE } from './groups-state';

/**
 * Settings › "Reminders" (RELAY step 68b2, architecture.md "Built in step 68b2"): the reminders
 * main keeps (step 68b1's store), pushed on the live navigator from the settings screen.
 *
 *   rows  (a reminder each: its title, then its channel, day and times; OK opens the dialog)
 *
 * - **The rows are main's list:** the store's `list`, less the ones ended at now's minute, by
 *   start then key (`remindersOf`). So a removal shows at once, and so does an alert answered
 *   while the page is open (Watch, Dismiss and a timeout take one out). The zone follows the
 *   count, the focus clamped to it: on the row that takes a removed one's place.
 * - **The channels' names:** the stored sources' `itemsByKey` for the page's keys (at most
 *   `MAX_REMINDERS`, one call), read at each opening, and again for a key that comes in later.
 *   A reminder whose channel the worker doesn't give is left out: gone from the catalog, or
 *   locked now (a locked channel's programme must not show, as the alert clock's rule), and the
 *   worker can't say which. The alert clock drops it at its minute anyway.
 * - **OK on a row:** a dialog ("Remove reminder", focused, and "Cancel"). Remove goes through the
 *   store (main's list at once, then the profile), so the alert clock and the guide's details
 *   follow. A dialog whose reminder went meanwhile removes nothing more; it closes either way.
 * - **With none** (step 96s, ux-pass G4) the page leads on: a button of its own zone (`actions`,
 *   focused) opens the guide, where a reminder is set. Without `guide`, or while the guide can't
 *   open (no channel in the list), the line alone. The focus goes to the rows when one comes in.
 * - `pending` counts the reads in flight: 0 means the page is settled (e2e).
 */

export const REMINDERS_SCREEN = 'reminders';
/** OK's dialog over the page. */
export const REMINDER_MENU = 'reminder-menu';
/** The screens the page puts on the live navigator. */
export const REMINDER_SCREENS: readonly string[] = [REMINDERS_SCREEN, REMINDER_MENU];
/** The empty page's button's zone (step 96s). */
export const REMINDERS_LEAD = 'actions';
/** The dialog's buttons. */
export const REMINDER_REMOVE = 0;
export const REMINDER_CANCEL = 1;

export type RemindersStatus = 'loading' | 'ready' | 'failed';

/** What the page needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface RemindersEngine {
  profile(): Promise<LoadedProfile | null>;
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
}

/** Main's reminders (its store): the page lists them and takes them out through it. */
export interface RemindersHost {
  /** The reminders not ended, as main last read or changed them. */
  readonly list: ReadonlySignal<readonly Reminder[]>;
  /** Takes the programme's reminder out (`false`: it had none). */
  remove(key: ContentKey, start: number): boolean;
}

/** The way to the guide from the empty page (step 96s). */
export interface RemindersGuide {
  /** The guide can open: the live list is in, with a channel. */
  ready(): boolean;
  /** Closes Settings (the page has closed) and opens the guide. */
  open(): void;
}

/** A row: the reminder and its channel's name, as the worker gives it. */
export interface ReminderRow {
  readonly reminder: Reminder;
  readonly channel: string;
}

export interface RemindersPageOptions {
  readonly nav: Navigator;
  readonly engine: RemindersEngine;
  readonly reminders: RemindersHost;
  /** The empty page's way to the guide (step 96s); without it, no button. */
  readonly guide?: RemindersGuide;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface RemindersPage {
  /** The page while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<RemindersStatus>;
  readonly rows: ReadonlySignal<readonly ReminderRow[]>;
  /** The row OK's dialog is about (`null`: no dialog). */
  readonly menu: ReadonlySignal<ReminderRow | null>;
  /** The empty page's button shows: "Open the guide" (step 96s). */
  readonly lead: ReadonlySignal<boolean>;
  /** Reads in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  /** Opens the page and reads the channels' names. */
  open(): void;
  dispose(): void;
}

/** The rows: the reminders not ended at `now` (ms), by start then key, each whose channel has a name in `names`. */
export function reminderRows(list: readonly Reminder[], names: ReadonlyMap<ContentKey, string>, now: number): ReminderRow[] {
  const kept = remindersOf({ reminders: list }, now);
  const rows: ReminderRow[] = [];
  for (let i = 0; i < kept.length; i += 1) {
    const channel = names.get(kept[i]!.key);
    if (channel !== undefined) rows.push({ reminder: kept[i]!, channel });
  }
  return rows;
}

export function createRemindersPage(options: RemindersPageOptions): RemindersPage {
  const { nav, engine, reminders } = options;
  const clock = options.clock ?? Date.now;
  const screen = signal<Screen | null>(null);
  const status = signal<RemindersStatus>('loading');
  const rows = signal<readonly ReminderRow[]>([]);
  const menu = signal<ReminderRow | null>(null);
  const lead = signal(false);
  const pending = signal(0);
  let disposed = false;
  /** Bumps when the page closes or is disposed: a read for an earlier opening is dropped. */
  let opening = 0;
  /** This opening's names, by key, and the keys it asked (found or not). */
  let names = new Map<ContentKey, string>();
  let asked = new Set<ContentKey>();
  /** Stops following main's list (the page closed). */
  let unfollow: (() => void) | null = null;

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: GROUPS_VISIBLE });

  const leadZone = (shown: boolean): ZoneSpec => ({ kind: 'list', id: REMINDERS_LEAD, axis: 'horizontal', count: shown ? 1 : 0 });

  /** The rows again from main's list and the names; the zones follow, and the focus when the empty page's button comes or goes. */
  const show = (list: readonly Reminder[]): void => {
    const next = reminderRows(list, names, clock());
    rows.value = next;
    const shown = screen.peek();
    if (shown === null) return;
    const leads = next.length === 0 && status.peek() === 'ready' && options.guide !== undefined && options.guide.ready();
    shown.update(zone(next.length));
    shown.update(leadZone(leads));
    if (leads === lead.peek()) return;
    lead.value = leads;
    shown.focus(leads ? REMINDERS_LEAD : 'rows', 0);
  };

  /** Reads the names of `keys` for opening `mine`; `first`: the opening's own read, whose failure says so. */
  const read = (mine: number, keys: ContentKey[], first: boolean): void => {
    for (let i = 0; i < keys.length; i += 1) asked.add(keys[i]!);
    pending.value += 1;
    const settle = (): void => {
      pending.value -= 1;
    };
    engine
      .profile()
      .then((profile) => engine.itemsByKey({ keys, kind: 'live', sources: storedSources(profile).map((s) => s.id), limit: keys.length }))
      .then(
        (found) => {
          settle();
          if (mine !== opening) return;
          for (let i = 0; i < found.length; i += 1) names.set(found[i]!.key, found[i]!.name);
          status.value = 'ready';
          show(reminders.list.peek());
        },
        (error: unknown) => {
          settle();
          if (mine !== opening) return;
          console.warn('The reminders’ channels could not be read', error);
          if (first) status.value = 'failed';
        },
      );
  };

  /** Main's list changed (or the page opened): keys not asked yet are read, the rows follow. */
  const follow = (list: readonly Reminder[]): void => {
    const fresh: ContentKey[] = [];
    const kept = remindersOf({ reminders: list }, clock());
    for (let i = 0; i < kept.length; i += 1) {
      const key = kept[i]!.key;
      if (!asked.has(key) && fresh.indexOf(key) === -1) fresh.push(key);
    }
    const first = asked.size === 0;
    if (fresh.length > 0) read(opening, fresh, first);
    else if (first) status.value = 'ready';
    // (Before a read lands the names are empty: no rows.)
    show(list);
  };

  const close = (): void => {
    // (A read still out is dropped.)
    opening += 1;
    unfollow?.();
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
      id: REMINDER_MENU,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onSelect: (focus) => {
        if (focus.index === REMINDER_REMOVE) reminders.remove(row.reminder.key, row.reminder.start);
        closeMenu();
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
    lead,
    pending,
    open(): void {
      if (disposed) return;
      names = new Map();
      asked = new Set();
      status.value = 'loading';
      lead.value = false;
      screen.value = nav.push({
        id: REMINDERS_SCREEN,
        zones: [zone(0), leadZone(false)],
        onSelect: (focus) => {
          if (focus.zone !== REMINDERS_LEAD) {
            openMenu(focus.index);
            return;
          }
          close();
          options.guide?.open();
        },
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          close();
          return true;
        },
      });
      // (`subscribe` calls at once, untracked: the opening's read.)
      unfollow = reminders.list.subscribe(follow);
    },
    dispose(): void {
      disposed = true;
      opening += 1;
      unfollow?.();
    },
  };
}
