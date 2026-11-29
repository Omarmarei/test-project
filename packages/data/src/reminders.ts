/**
 * Reminders (RELAY step 68a, PLAN-2 §6.7): the programmes the user asked Lablo to remind them
 * of, in the profile's optional field `reminders` (no field when there are none, so no version
 * bump). The alert one minute before is 68b1's; the Reminders page 68b2's; "Remind me of all"
 * (step 68e1) adds them for the followed texts' matches.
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
 * - **Many at once** (step 68e1, `auto`): "Remind me of all"'s adds, one write for all. Each takes a
 *   programme whose alert minute is still ahead (`REMINDER_AUTO_AHEAD_MS`: an earlier one would
 *   alert at once), not reminded already (the stored one is kept as it is), not taken out before
 *   (its skip), soonest first, until the cap.
 * - **The skips** (step 68e1, the optional field `reminderSkips`): a remove of a programme whose
 *   alert minute is still ahead keeps `{ key, start }`, so `auto` never brings back what the user
 *   took out. The user's own add takes it out again. A skip goes once its alert minute has come,
 *   with any edit that writes. At most `MAX_REMINDER_SKIPS`, in the order taken out: past the cap
 *   the one taken out first goes.
 * - **The backup** sends the document whole; a reminder holds no login, so a backup without logins
 *   keeps it too, and its skips.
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

/** A programme whose reminder was taken out: "Remind me of all" doesn't add it back (step 68e1). */
export interface ReminderSkip {
  /** The live channel's key. */
  key: ContentKey;
  /** The programme's start, in UTC epoch minutes. */
  start: number;
}

/** A change to the reminders; `now` (epoch ms) says which have ended. */
export type ReminderChange =
  /** Adds the programme's reminder; the same programme with a new end or title replaces it in its place. */
  | { op: 'add'; reminder: Reminder; now: number }
  /** Takes the programme's reminder out. */
  | { op: 'remove'; key: ContentKey; start: number; now: number }
  /** "Remind me of all"'s adds (step 68e1): each programme ahead, not reminded, not skipped, soonest first, until the cap. */
  | { op: 'auto'; reminders: Reminder[]; now: number };

/** The most reminders a profile keeps that haven't ended. */
export const MAX_REMINDERS = 100;
/** The most skips a profile keeps (step 68e1). */
export const MAX_REMINDER_SKIPS = 100;
/** `auto` takes a programme only when it starts more than this after now: the alert clock's lead (68b1's `REMINDER_LEAD_MS`). */
export const REMINDER_AUTO_AHEAD_MS = 60_000;
/** The most programmes main gives one `auto`: more could never be added (the cap, and at most this many skipped). */
export const REMINDER_AUTO_MAX = MAX_REMINDERS + MAX_REMINDER_SKIPS;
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

/** Whether a programme starting at `start` (epoch minutes) still has its alert minute ahead at `now` (ms). */
function ahead(start: number, now: number): boolean {
  return start * MINUTE - REMINDER_AUTO_AHEAD_MS > now;
}

/** Whether `a` and `b` name the same programme. */
function same(a: { key: string; start: number }, b: { key: string; start: number }): boolean {
  return a.key === b.key && a.start === b.start;
}

/** Whether `list` names `programme`. */
function holds(list: readonly { key: string; start: number }[], programme: { key: string; start: number }): boolean {
  for (let i = 0; i < list.length; i += 1) if (same(list[i]!, programme)) return true;
  return false;
}

/** Whether `value` is a stored skip. */
function isSkip(value: unknown): value is ReminderSkip {
  if (typeof value !== 'object' || value === null) return false;
  const { key, start } = value as Record<string, unknown>;
  return typeof key === 'string' && key !== '' && isMinute(start);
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
 * The skips of a profile document of any version whose alert minute is still ahead at `now`
 * (epoch ms), in the order taken out: entries that aren't skips left out, and a programme's later
 * repeats; the latest `MAX_REMINDER_SKIPS`. Each one is a copy.
 */
export function reminderSkipsOf(doc: unknown, now: number): ReminderSkip[] {
  const stored = typeof doc === 'object' && doc !== null ? (doc as { reminderSkips?: unknown }).reminderSkips : undefined;
  const out: ReminderSkip[] = [];
  if (!Array.isArray(stored)) return out;
  for (let i = 0; i < stored.length; i += 1) {
    const entry = stored[i] as unknown;
    if (!isSkip(entry) || !ahead(entry.start, now) || holds(out, entry)) continue;
    out.push({ key: entry.key, start: entry.start });
  }
  return out.length > MAX_REMINDER_SKIPS ? out.slice(out.length - MAX_REMINDER_SKIPS) : out;
}

/**
 * The skips after `change` wrote (`applyReminderChange` gave a list): `reminderSkipsOf` at its
 * `now`; a remove of a programme whose alert minute is ahead keeps its skip, after the others (the
 * one taken out first goes past the cap); an add takes its programme's out; `auto` keeps them.
 */
export function reminderSkipsAfter(doc: unknown, change: ReminderChange): ReminderSkip[] {
  const list = reminderSkipsOf(doc, change.now);
  // (`auto` names no programme of its own: every skip is kept.)
  const programme = (change.op === 'add' ? change.reminder : change) as unknown as ReminderSkip;
  const kept = list.filter((s) => !same(s, programme));
  if (change.op === 'remove' && ahead(change.start, change.now)) {
    kept.push({ key: change.key, start: change.start });
    if (kept.length > MAX_REMINDER_SKIPS) kept.shift();
  }
  return kept;
}

/** `given` as a reminder not ended at `now` (its title trimmed and clipped), or `null`. */
function reminderOf(given: unknown, now: number): Reminder | null {
  if (typeof given !== 'object' || given === null) return null;
  const { key, start, end, title } = given as Record<string, unknown>;
  if (typeof title !== 'string') return null;
  const reminder = { key, start, end, title: clipTitle(title) };
  return isReminder(reminder) && !past(reminder, now) ? reminder : null;
}

/**
 * `auto` (step 68e1): `list` (the reminders not ended) with each of `given` whose alert minute is
 * ahead, not in `list` and not skipped, soonest first, until the cap; `null` when none was added.
 */
function addAll(doc: unknown, list: Reminder[], given: unknown, now: number): Reminder[] | null {
  if (!Array.isArray(given)) return null;
  const fresh: Reminder[] = [];
  for (let i = 0; i < given.length; i += 1) {
    const reminder = reminderOf(given[i], now);
    if (reminder !== null && ahead(reminder.start, now)) insert(fresh, reminder);
  }
  const skips = reminderSkipsOf(doc, now);
  let added = false;
  for (let i = 0; i < fresh.length && list.length < MAX_REMINDERS; i += 1) {
    const reminder = fresh[i]!;
    if (holds(list, reminder) || holds(skips, reminder)) continue;
    insert(list, reminder);
    added = true;
  }
  return added ? list : null;
}

/**
 * The reminders after `change` (a new list: `remindersOf` at its `now`, with the change), or
 * `null` when it changes nothing: a reminder that isn't one or has ended, one there already with
 * the same end and title, an add past the cap, a remove of one not there, an `auto` that adds
 * none, or no `now`. The past ones go only with a change, so an edit that changes nothing writes
 * nothing.
 */
export function applyReminderChange(doc: unknown, change: ReminderChange): Reminder[] | null {
  const now = change.now;
  if (typeof now !== 'number' || !isFinite(now)) return null;
  const list = remindersOf(doc, now);
  if (change.op === 'auto') return addAll(doc, list, change.reminders, now);
  if (change.op === 'remove') {
    for (let i = 0; i < list.length; i += 1) {
      if (!same(list[i]!, change)) continue;
      list.splice(i, 1);
      return list;
    }
    return null;
  }
  const reminder = reminderOf(change.reminder, now);
  if (reminder === null) return null;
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
