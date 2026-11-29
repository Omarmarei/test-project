import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { ContentKey } from '@lablo/core';
import type { LoadedProfile, ProfileEdit } from '@lablo/data';
import type { Reminder, ReminderChange } from '@lablo/data/client';
import { MAX_REMINDERS, applyReminderChange, remindersOf } from '@lablo/data/client';

/**
 * Main's reminders (RELAY step 68b1, architecture.md "Built in step 68b1"): the profile's
 * `reminders` (step 68a) as a signal, for the guide's "Remind me" and the alert clock.
 *
 * - Read from the start's profile (`load`), the ended ones left out.
 * - **A change shows at once:** main applies it with the query worker's own `applyReminderChange`
 *   (so the dialog's label changes with no wait), then sends the edit with its `now`.
 * - **Then the profile says:** after the last edit's answer (or failure), the reminders are read
 *   again from the profile, so a source's removal (which drops its reminders in the worker) and
 *   a write that failed show here too. A read that went out before a newer edit is dropped; a
 *   read that finds the same reminders keeps the list as it is (its readers aren't woken).
 * - **Many at once** (`addAll`, step 68e1, "Remind me of all"): one `auto` edit, and nothing shown
 *   before its answer: only the worker knows which programmes the user took out (the skips). The
 *   read after it shows what it added.
 */

/** What "Remind me" did: `full` for an add refused at the cap, `unchanged` for one that changed nothing. */
export type ReminderToggle = 'added' | 'removed' | 'full' | 'unchanged';

export interface ReminderStoreOptions {
  /** The profile's edit (the query worker): `true` when it wrote. */
  readonly edit: (edit: ProfileEdit) => Promise<boolean>;
  /** The profile as stored now: the reminders are read again after the last edit. */
  readonly read: () => Promise<LoadedProfile | null>;
  /** The wall clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

export interface ReminderStore {
  /** The reminders not ended (as last read or changed), by start then key. */
  readonly list: ReadonlySignal<readonly Reminder[]>;
  /** The start's profile (`null`: none). */
  load(profile: LoadedProfile | null): void;
  /** Whether the programme of channel `key` at `start` has a reminder (reads the signal). */
  has(key: ContentKey, start: number): boolean;
  /** "Remind me" or "Reminder set": takes `reminder`'s programme out when it has one, else adds it. */
  toggle(reminder: Reminder): ReminderToggle;
  /** Takes the programme's reminder out (`false`: it had none). */
  remove(key: ContentKey, start: number): boolean;
  /** "Remind me of all"'s adds (step 68e1): one edit for them all (`false`: none given, nothing sent). */
  addAll(reminders: readonly Reminder[]): boolean;
}

/** Whether `a` and `b` hold the same reminders, in the same order. */
function sameList(a: readonly Reminder[], b: readonly Reminder[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.key !== y.key || x.start !== y.start || x.end !== y.end || x.title !== y.title) return false;
  }
  return true;
}

export function createReminderStore(options: ReminderStoreOptions): ReminderStore {
  const clock = options.clock ?? Date.now;
  const list = signal<readonly Reminder[]>([]);
  /** Bumps with each edit sent: only the last one's read is taken. */
  let edits = 0;

  const show = (next: readonly Reminder[]): void => {
    if (!sameList(list.peek(), next)) list.value = next;
  };

  /** Sends `made` to the profile, then reads the reminders again unless a newer edit went out. */
  const send = (made: ReminderChange): void => {
    edits += 1;
    const mine = edits;
    const readAgain = (): void => {
      if (mine !== edits) return;
      options.read().then(
        (profile) => {
          if (mine === edits && profile !== null) show(remindersOf(profile.doc, clock()));
        },
        (error: unknown) => console.warn('The reminders could not be read again', error),
      );
    };
    options.edit({ kind: 'reminder', change: made }).then(readAgain, (error: unknown) => {
      console.warn('A reminder was not kept', error);
      readAgain();
    });
  };

  /** Applies `change` here, then in the profile; `false` when it changes nothing. */
  const change = (made: ReminderChange): boolean => {
    const next = applyReminderChange({ reminders: list.peek() }, made);
    if (next === null) return false;
    list.value = next;
    send(made);
    return true;
  };

  const has = (key: ContentKey, start: number): boolean => {
    const all = list.value;
    for (let i = 0; i < all.length; i += 1) if (all[i]!.key === key && all[i]!.start === start) return true;
    return false;
  };

  const remove = (key: ContentKey, start: number): boolean => change({ op: 'remove', key, start, now: clock() });

  return {
    list,
    load(profile: LoadedProfile | null): void {
      list.value = profile === null ? [] : remindersOf(profile.doc, clock());
    },
    has,
    toggle(reminder: Reminder): ReminderToggle {
      if (has(reminder.key, reminder.start)) return remove(reminder.key, reminder.start) ? 'removed' : 'unchanged';
      if (change({ op: 'add', reminder, now: clock() })) return 'added';
      // (Refused: at the cap of reminders not ended, or this one has ended.)
      return remindersOf({ reminders: list.peek() }, clock()).length >= MAX_REMINDERS ? 'full' : 'unchanged';
    },
    remove,
    addAll(reminders: readonly Reminder[]): boolean {
      if (reminders.length === 0) return false;
      send({ op: 'auto', reminders: reminders.slice(), now: clock() });
      return true;
    },
  };
}
