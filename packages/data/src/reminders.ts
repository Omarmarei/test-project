/**
 * Reminders (RELAY step 68a, PLAN-2 §6.7): the programmes the user asked Lablo to remind them
 * of, in the profile's optional field `reminders` (no field when there are none, so no version
 * bump). The alert one minute before is 68b1's; the Reminders page 68b2's; 68e adds them for the
 * followed texts' matches.
 *
 * - **A reminder** names one programme: the live channel's ContentKey (never its number: keys
 *   survive a refresh, ADR-009), the programme's start and end in UTC epoch minutes (as the
 *   guide's buckets keep them, `EpgProgramme`), and its title (trimmed, at most
 *   `REMINDER_TITLE_MAX` code units; empty when the guide gave none). `key` and `start` name it:
 *   one reminder per programme.
 * - **Past ones go:** a reminder is past once its programme has ended (`end` at or before now). A
 *   read never gives one, and every edit that changes something drops them in the same write.
 * - **The cap refuses:** at `MAX_REMINDERS` not past, an add writes nothing (dropping the oldest
 *   would drop the soonest, the one most likely wanted).
 * - **The order:** by start, then key.
 * - **The backup** sends the document whole; a reminder holds no login, so a backup without logins
 *   keeps it too.
 *
 * Main reads them through `@lablo/data/client`, so this module imports nothing at run time.
 */

import type { ContentKey } from '@lablo/core';

/** One programme to be reminded of. */
export interface Reminder {
  /** The live channel's key. */
  key: ContentKey;
  /** The programme's start, in UTC epoch minutes. */
  start: number;
  /** The programme's end, in UTC epoch minutes: after `start`. */
  end: number;
  /** The programme's title: trimmed, at most `REMINDER_TITLE_MAX` code units, maybe empty. */
  title: string;
}

/** A change to the reminders; `now` (epoch ms) says which have ended. */
export type ReminderChange =
  /** Adds the programme's reminder; the same programme with a new end or title replaces it in its place. */
  | { op: 'add'; reminder: Reminder; now: number }
  /** Takes the programme's reminder out. */
  | { op: 'remove'; key: ContentKey; start: number; now: number };

/** The most reminders a profile keeps that haven't ended. */
export const MAX_REMINDERS = 100;
/** A reminder's title: at most this many UTF-16 code units. */
export const REMINDER_TITLE_MAX = 200;

const MINUTE = 60_000;

/** `value` when it is a whole minute (an integer a number holds exactly). */
function isMinute(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Whether `value` is a stored reminder (any time: past or not). */
function isReminder(value: unknown): value is Reminder {
  if (typeof value !== 'object' || value === null) return false;
  const { key, start, end, title } = value as Record<string, unknown>;
  return typeof key === 'string' && key !== '' && isMinute(start) && isMinute(end) && end > start && typeof title === 'string' && title.length <= REMINDER_TITLE_MAX;
}

/** Whether `reminder`'s programme has ended at `now` (epoch ms). */
function past(reminder: Reminder, now: number): boolean {
  return reminder.end * MINUTE <= now;
}

/** Whether `a` goes before `b`: the earlier start, then the lower key. */
function before(a: Reminder, b: Reminder): boolean {
  return a.start < b.start || (a.start === b.start && a.key < b.key);
}

/** Whether `a` and `b` name the same programme. */
function same(a: Reminder, b: { key: string; start: number }): boolean {
  return a.key === b.key && a.start === b.start;
}

/** `title` trimmed, cut to `REMINDER_TITLE_MAX` without leaving half of a surrogate pair. */
function clipTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= REMINDER_TITLE_MAX) return trimmed;
  const cut = trimmed.slice(0, REMINDER_TITLE_MAX);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** `list` with `reminder` in its place by start, then key (in place). */
function insert(list: Reminder[], reminder: Reminder): void {
  let at = list.length;
  while (at > 0 && before(reminder, list[at - 1]!)) at -= 1;
  list.splice(at, 0, reminder);
}

/**
 * The reminders of a profile document of any version that haven't ended at `now` (epoch ms), by
 * start, then key: entries that aren't reminders left out, and a programme's later repeats; the
 * soonest `MAX_REMINDERS`. A document without them (written before step 68a) has none. Each one
 * is a copy, field by field.
 */
export function remindersOf(doc: unknown, now: number): Reminder[] {
  const stored = typeof doc === 'object' && doc !== null ? (doc as { reminders?: unknown }).reminders : undefined;
  const out: Reminder[] = [];
  if (!Array.isArray(stored)) return out;
  for (let i = 0; i < stored.length; i += 1) {
    const entry = stored[i] as unknown;
    if (!isReminder(entry) || past(entry, now)) continue;
    let repeat = false;
    for (let k = 0; k < out.length && !repeat; k += 1) repeat = same(out[k]!, entry);
    if (repeat) continue;
    insert(out, { key: entry.key, start: entry.start, end: entry.end, title: entry.title });
  }
  return out.length > MAX_REMINDERS ? out.slice(0, MAX_REMINDERS) : out;
}

/**
 * The reminders after `change` (a new list: `remindersOf` at its `now`, with the change), or
 * `null` when it changes nothing: a reminder that isn't one or has ended, one there already with
 * the same end and title, an add past the cap, a remove of one not there, or no `now`. The past
 * ones go only with a change, so an edit that changes nothing writes nothing.
 */
export function applyReminderChange(doc: unknown, change: ReminderChange): Reminder[] | null {
  const now = change.now;
  if (typeof now !== 'number' || !isFinite(now)) return null;
  const list = remindersOf(doc, now);
  if (change.op === 'remove') {
    for (let i = 0; i < list.length; i += 1) {
      if (!same(list[i]!, change)) continue;
      list.splice(i, 1);
      return list;
    }
    return null;
  }
  const given = change.reminder as unknown;
  if (typeof given !== 'object' || given === null) return null;
  const { key, start, end, title } = given as Record<string, unknown>;
  if (typeof title !== 'string') return null;
  const reminder = { key, start, end, title: clipTitle(title) };
  if (!isReminder(reminder) || past(reminder, now)) return null;
  for (let i = 0; i < list.length; i += 1) {
    const old = list[i]!;
    if (!same(old, reminder)) continue;
    if (old.end === reminder.end && old.title === reminder.title) return null;
    list[i] = reminder;
    return list;
  }
  if (list.length >= MAX_REMINDERS) return null;
  insert(list, reminder);
  return list;
}
