import { describe, expect, it } from 'vitest';
import type { ProfileDoc } from './profile';
import { applyProfileEdit, emptyProfile } from './profile';
import type { Reminder, ReminderSkip } from './reminders';
import { MAX_REMINDERS, MAX_REMINDER_SKIPS, REMINDER_AUTO_AHEAD_MS, REMINDER_AUTO_MAX, REMINDER_TITLE_MAX, applyReminderChange, reminderSkipsAfter, reminderSkipsOf, remindersOf } from './reminders';

const MINUTE = 60_000;
/** Now: 2026-12-01 18:00 UTC, in epoch ms. */
const NOW = Date.UTC(2026, 11, 1, 18, 0);
/** `n` minutes from now, in epoch minutes. */
const at = (n: number): number => NOW / MINUTE + n;
const reminder = (n: number, key = 'x:s1:live:7', length = 30, title = `Programme ${n}`): Reminder => ({ key, start: at(n), end: at(n + length), title });
const withReminders = (reminders: unknown): ProfileDoc => ({ ...emptyProfile(), reminders } as ProfileDoc);
const add = (doc: unknown, r: Reminder, now = NOW): Reminder[] | null => applyReminderChange(doc, { op: 'add', reminder: r, now });
const remove = (doc: unknown, key: string, start: number, now = NOW): Reminder[] | null => applyReminderChange(doc, { op: 'remove', key, start, now });
/** `count` reminders an hour apart, the first `from` minutes from now. */
const many = (count: number, from = 10): Reminder[] => {
  const out: Reminder[] = [];
  for (let i = 0; i < count; i += 1) out.push(reminder(from + i * 60));
  return out;
};

describe('remindersOf (step 68a)', () => {
  it('is none for a document without them, or one that holds no list', () => {
    expect(remindersOf(emptyProfile(), NOW)).toEqual([]);
    expect(remindersOf(null, NOW)).toEqual([]);
    expect(remindersOf('x', NOW)).toEqual([]);
    expect(remindersOf(withReminders({ 0: reminder(5) }), NOW)).toEqual([]);
    expect(remindersOf(withReminders('[]'), NOW)).toEqual([]);
  });

  it('keeps a programme until it has ended: on air is kept, ended at now or before is past', () => {
    const onAir = reminder(-10, 'x:s1:live:1', 30);
    const endsNow = reminder(-30, 'x:s1:live:2', 30);
    const ended = reminder(-90, 'x:s1:live:3', 30);
    const later = reminder(60);
    expect(remindersOf(withReminders([ended, onAir, endsNow, later]), NOW)).toEqual([onAir, later]);
    // One ms before its end, it is still on.
    expect(remindersOf(withReminders([endsNow]), NOW - 1)).toEqual([endsNow]);
  });

  it('leaves out entries that are not reminders', () => {
    const good = reminder(5);
    const bad: unknown[] = [
      null,
      7,
      'x:s1:live:1',
      { ...good, key: '' },
      { ...good, key: 7 },
      { start: good.start, end: good.end, title: 'a' },
      { ...good, start: good.start + 0.5 },
      { ...good, start: String(good.start) },
      { ...good, end: good.start },
      { ...good, end: good.start - 1 },
      { ...good, end: Infinity },
      { ...good, start: NaN },
      { ...good, title: 5 },
      { ...good, title: undefined },
      { ...good, title: 'x'.repeat(REMINDER_TITLE_MAX + 1) },
    ];
    expect(remindersOf(withReminders([...bad, good]), NOW)).toEqual([good]);
  });

  it('keeps a title of exactly the longest length, and an empty one', () => {
    const long = { ...reminder(5), title: 'x'.repeat(REMINDER_TITLE_MAX) };
    const empty = { ...reminder(6, 'x:s1:live:8'), title: '' };
    expect(remindersOf(withReminders([long, empty]), NOW)).toEqual([long, empty]);
  });

  it('is one per channel and start: a repeat is left out, the first kept', () => {
    const first = reminder(20, 'x:s1:live:1', 30, 'First');
    const repeat = reminder(20, 'x:s1:live:1', 60, 'Repeat');
    const otherChannel = reminder(20, 'x:s1:live:2');
    const otherStart = reminder(21, 'x:s1:live:1');
    expect(remindersOf(withReminders([first, repeat, otherChannel, otherStart]), NOW)).toEqual([first, otherChannel, otherStart]);
  });

  it('reads them by start, then by key', () => {
    const a = reminder(90, 'x:s1:live:1');
    const b = reminder(30, 'x:s1:live:9');
    const c = reminder(30, 'm:s2:abc:0');
    const d = reminder(30, 'x:s1:live:10');
    expect(remindersOf(withReminders([a, b, c, d]), NOW)).toEqual([c, d, b, a]);
  });

  it('keeps at most MAX_REMINDERS, the soonest', () => {
    const list = many(MAX_REMINDERS + 3).reverse();
    const read = remindersOf(withReminders(list), NOW);
    expect(read).toHaveLength(MAX_REMINDERS);
    expect(read[0]).toEqual(reminder(10));
    expect(read[MAX_REMINDERS - 1]).toEqual(reminder(10 + (MAX_REMINDERS - 1) * 60));
  });

  it('copies each one field by field: nothing else rides along, and the stored one is left alone', () => {
    const stored = { ...reminder(5), extra: 'x', note: { a: 1 } };
    const read = remindersOf(withReminders([stored]), NOW);
    expect(Object.keys(read[0]!).sort()).toEqual(['end', 'key', 'start', 'title']);
    read[0]!.title = 'changed';
    expect(stored.title).toBe('Programme 5');
  });
});

describe('applyReminderChange: add (step 68a)', () => {
  it('adds the first one to a document without any', () => {
    expect(add(emptyProfile(), reminder(5))).toEqual([reminder(5)]);
  });

  it('adds in order: by start, then by key', () => {
    const doc = withReminders([reminder(10, 'x:s1:live:1'), reminder(50, 'x:s1:live:1')]);
    expect(add(doc, reminder(30, 'x:s1:live:2'))).toEqual([reminder(10, 'x:s1:live:1'), reminder(30, 'x:s1:live:2'), reminder(50, 'x:s1:live:1')]);
    expect(add(doc, reminder(10, 'x:s1:live:0'))).toEqual([reminder(10, 'x:s1:live:0'), reminder(10, 'x:s1:live:1'), reminder(50, 'x:s1:live:1')]);
    expect(add(doc, reminder(10, 'x:s1:live:2'))).toEqual([reminder(10, 'x:s1:live:1'), reminder(10, 'x:s1:live:2'), reminder(50, 'x:s1:live:1')]);
    expect(add(doc, reminder(70))).toEqual([reminder(10, 'x:s1:live:1'), reminder(50, 'x:s1:live:1'), reminder(70)]);
  });

  it('trims the title, and cuts a long one to the longest length without splitting a pair', () => {
    expect(add(emptyProfile(), { ...reminder(5), title: '  Late show \n' })).toEqual([{ ...reminder(5), title: 'Late show' }]);
    const long = 'a'.repeat(REMINDER_TITLE_MAX + 40);
    expect(add(emptyProfile(), { ...reminder(5), title: long })![0]!.title).toBe('a'.repeat(REMINDER_TITLE_MAX));
    // A surrogate pair across the cut: the cut drops its first half too.
    const pair = 'a'.repeat(REMINDER_TITLE_MAX - 1) + String.fromCharCode(0xd83d, 0xde00) + 'b';
    expect(add(emptyProfile(), { ...reminder(5), title: pair })![0]!.title).toBe('a'.repeat(REMINDER_TITLE_MAX - 1));
    const whole = 'a'.repeat(REMINDER_TITLE_MAX - 2) + String.fromCharCode(0xd83d, 0xde00) + 'b';
    expect(add(emptyProfile(), { ...reminder(5), title: whole })![0]!.title).toBe('a'.repeat(REMINDER_TITLE_MAX - 2) + String.fromCharCode(0xd83d, 0xde00));
  });

  it('keeps only the four fields of what it is given', () => {
    const given = { ...reminder(5), extra: 1 } as Reminder;
    expect(Object.keys(add(emptyProfile(), given)![0]!).sort()).toEqual(['end', 'key', 'start', 'title']);
  });

  it('refuses one that is not a reminder, has ended, or comes with no time', () => {
    const doc = withReminders([reminder(40)]);
    expect(add(doc, { ...reminder(5), key: '' })).toBeNull();
    expect(add(doc, { ...reminder(5), end: reminder(5).start })).toBeNull();
    expect(add(doc, { ...reminder(5), start: 1.5 })).toBeNull();
    expect(add(doc, { ...reminder(5), title: 3 } as unknown as Reminder)).toBeNull();
    expect(add(doc, null as unknown as Reminder)).toBeNull();
    expect(add(doc, reminder(-40, 'x:s1:live:7', 30))).toBeNull();
    expect(add(doc, reminder(-30, 'x:s1:live:7', 30))).toBeNull();
    expect(add(doc, reminder(5), NaN)).toBeNull();
    expect(add(doc, reminder(5), Infinity)).toBeNull();
    expect(add(doc, reminder(5), '1' as unknown as number)).toBeNull();
  });

  it('takes a programme on air', () => {
    expect(add(emptyProfile(), reminder(-10, 'x:s1:live:7', 30))).toEqual([reminder(-10, 'x:s1:live:7', 30)]);
  });

  it('writes nothing for the same programme again; a new end or title replaces it in its place', () => {
    const doc = withReminders([reminder(5, 'x:s1:live:1'), reminder(20, 'x:s1:live:7', 30, 'Old'), reminder(40)]);
    expect(add(doc, reminder(20, 'x:s1:live:7', 30, 'Old'))).toBeNull();
    expect(add(doc, reminder(20, 'x:s1:live:7', 30, '  Old '))).toBeNull();
    expect(add(doc, reminder(20, 'x:s1:live:7', 30, 'New'))).toEqual([reminder(5, 'x:s1:live:1'), reminder(20, 'x:s1:live:7', 30, 'New'), reminder(40)]);
    expect(add(doc, reminder(20, 'x:s1:live:7', 45, 'Old'))).toEqual([reminder(5, 'x:s1:live:1'), reminder(20, 'x:s1:live:7', 45, 'Old'), reminder(40)]);
  });

  it('drops the past ones and the broken ones in the same write', () => {
    const doc = withReminders([reminder(-120), null, reminder(10, 'x:s1:live:1'), { key: '' }]);
    expect(add(doc, reminder(30))).toEqual([reminder(10, 'x:s1:live:1'), reminder(30)]);
  });

  it('refuses one past the cap; a past one does not count', () => {
    const full = withReminders(many(MAX_REMINDERS));
    expect(add(full, reminder(5, 'x:s1:live:99'))).toBeNull();
    // The same programme again is no add: with a new title it is replaced, even at the cap.
    expect(add(full, { ...reminder(10), title: 'New' })![0]!.title).toBe('New');
    const withPast = withReminders([reminder(-120), ...many(MAX_REMINDERS - 1)]);
    const next = add(withPast, reminder(5, 'x:s1:live:99'))!;
    expect(next).toHaveLength(MAX_REMINDERS);
    expect(next[0]).toEqual(reminder(5, 'x:s1:live:99'));
    // One short of the cap: it goes in.
    expect(add(withReminders(many(MAX_REMINDERS - 1)), reminder(5, 'x:s1:live:99'))).toHaveLength(MAX_REMINDERS);
  });

  it('leaves the document it was given alone', () => {
    const doc = withReminders([reminder(-120), reminder(10)]);
    const before = JSON.stringify(doc);
    add(doc, reminder(30));
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('applyReminderChange: remove (step 68a)', () => {
  it('takes the programme out by its channel and start', () => {
    const doc = withReminders([reminder(10, 'x:s1:live:1'), reminder(10), reminder(30)]);
    expect(remove(doc, 'x:s1:live:7', at(10))).toEqual([reminder(10, 'x:s1:live:1'), reminder(30)]);
  });

  it('writes nothing when it is not there, or has ended', () => {
    const doc = withReminders([reminder(-120), reminder(10)]);
    expect(remove(doc, 'x:s1:live:8', at(10))).toBeNull();
    expect(remove(doc, 'x:s1:live:7', at(11))).toBeNull();
    expect(remove(doc, 'x:s1:live:7', at(-120))).toBeNull();
    expect(remove(emptyProfile(), 'x:s1:live:7', at(10))).toBeNull();
    expect(remove(doc, 'x:s1:live:7', at(10), NaN)).toBeNull();
  });

  it('drops the past ones in the same write, and leaves none when the last goes', () => {
    expect(remove(withReminders([reminder(-120), reminder(10), reminder(30)]), 'x:s1:live:7', at(30))).toEqual([reminder(10)]);
    expect(remove(withReminders([reminder(10)]), 'x:s1:live:7', at(10))).toEqual([]);
  });
});

describe("applyProfileEdit's reminders (step 68a)", () => {
  const edit = (doc: ProfileDoc, r: Reminder, now = NOW): ProfileDoc | null => applyProfileEdit(doc, { kind: 'reminder', change: { op: 'add', reminder: r, now } });

  it('keeps them in the optional field, and takes the field away with the last', () => {
    const one = edit(emptyProfile(), reminder(10))!;
    expect(one.reminders).toEqual([reminder(10)]);
    expect(one.v).toBe(10);
    // (Taken out ahead of its alert: its skip stays, step 68e1.)
    const none = applyProfileEdit(one, { kind: 'reminder', change: { op: 'remove', key: 'x:s1:live:7', start: at(10), now: NOW } })!;
    expect('reminders' in none).toBe(false);
    expect(none).toEqual({ ...emptyProfile(), reminderSkips: [{ key: 'x:s1:live:7', start: at(10) }] });
    const gone = applyProfileEdit(one, { kind: 'reminder', change: { op: 'remove', key: 'x:s1:live:7', start: at(10), now: NOW + 9 * MINUTE } })!;
    expect(gone).toEqual(emptyProfile());
  });

  it('writes nothing when the change changes nothing', () => {
    const one = edit(emptyProfile(), reminder(10))!;
    expect(edit(one, reminder(10))).toBeNull();
    expect(edit(emptyProfile(), reminder(-60))).toBeNull();
  });

  it('keeps the rest of the document', () => {
    const doc: ProfileDoc = { ...emptyProfile(), cleanNames: true, favourites: [{ key: 'x:s1:live:1', src: 's1', kind: 'live', normName: 'a', added: 1, missingSince: null }] };
    const next = edit(doc, reminder(10))!;
    expect(next).toEqual({ ...doc, reminders: [reminder(10)] });
  });
});

describe('applyReminderChange: auto, "Remind me of all"’s adds (step 68e1)', () => {
  const auto = (doc: unknown, reminders: unknown, now = NOW): Reminder[] | null => applyReminderChange(doc, { op: 'auto', reminders: reminders as Reminder[], now });

  it('adds every programme whose alert minute is still ahead, by start then key, in one list', () => {
    const doc = withReminders([reminder(20)]);
    expect(auto(doc, [reminder(30, 'x:s1:live:9'), reminder(10), reminder(30, 'x:s1:live:2')])).toEqual([reminder(10), reminder(20), reminder(30, 'x:s1:live:2'), reminder(30, 'x:s1:live:9')]);
  });

  it(`leaves a programme on air, or starting ${REMINDER_AUTO_AHEAD_MS / 1000} s from now or sooner: its alert would come at once`, () => {
    expect(auto(emptyProfile(), [reminder(-5), reminder(1), reminder(2)])).toEqual([reminder(2)]);
    expect(auto(emptyProfile(), [reminder(1)], NOW - 1)).toEqual([reminder(1)]);
    expect(auto(emptyProfile(), [reminder(-5), reminder(1)])).toBeNull();
  });

  it('keeps a programme reminded already as it is stored (a new title or end changes nothing)', () => {
    const doc = withReminders([reminder(10, 'x:s1:live:7', 30, 'Old')]);
    expect(auto(doc, [reminder(10, 'x:s1:live:7', 45, 'New')])).toBeNull();
    expect(auto(doc, [reminder(10, 'x:s1:live:7', 45, 'New'), reminder(20)])).toEqual([reminder(10, 'x:s1:live:7', 30, 'Old'), reminder(20)]);
  });

  it('leaves a programme whose reminder was taken out (its skip)', () => {
    const doc = { ...withReminders([]), reminderSkips: [{ key: 'x:s1:live:7', start: at(10) }] };
    expect(auto(doc, [reminder(10), reminder(20), reminder(10, 'x:s1:live:8')])).toEqual([reminder(10, 'x:s1:live:8'), reminder(20)]);
    expect(auto(doc, [reminder(10)])).toBeNull();
  });

  it(`stops at ${MAX_REMINDERS}, the soonest given first`, () => {
    const doc = withReminders(many(MAX_REMINDERS - 1));
    const next = auto(doc, [reminder(7), reminder(5), reminder(6)])!;
    expect(next).toHaveLength(MAX_REMINDERS);
    expect(next[0]).toEqual(reminder(5));
    expect(next.some((r) => r.start === at(6) || r.start === at(7))).toBe(false);
    expect(auto(withReminders(many(MAX_REMINDERS)), [reminder(5)])).toBeNull();
  });

  it('takes the valid ones of what it is given, each title clipped, and nothing from what isn’t a list', () => {
    const long = { key: 'x:s1:live:7', start: at(40), end: at(70), title: `  ${'t'.repeat(REMINDER_TITLE_MAX + 5)}  ` };
    expect(auto(emptyProfile(), [null, 'x', { key: '', start: at(10), end: at(20), title: '' }, { key: 'x:s1:live:7', start: at(10), end: at(5), title: '' }, { ...reminder(20), title: 3 }, long])).toEqual([
      { key: 'x:s1:live:7', start: at(40), end: at(70), title: 't'.repeat(REMINDER_TITLE_MAX) },
    ]);
    expect(auto(emptyProfile(), 'x')).toBeNull();
    expect(auto(emptyProfile(), null)).toBeNull();
    expect(auto(emptyProfile(), [])).toBeNull();
    expect(auto(emptyProfile(), [reminder(10)], NaN)).toBeNull();
  });

  it('drops the past ones in the same write', () => {
    expect(auto(withReminders([reminder(-120), reminder(10)]), [reminder(30)])).toEqual([reminder(10), reminder(30)]);
  });

  it(`is the alert clock's lead (REMINDER_LEAD_MS, 60 s); main sends at most MAX_REMINDERS + MAX_REMINDER_SKIPS`, () => {
    expect(REMINDER_AUTO_AHEAD_MS).toBe(60_000);
    expect(REMINDER_AUTO_MAX).toBe(MAX_REMINDERS + MAX_REMINDER_SKIPS);
  });
});

describe('the skips: a reminder taken out is not added back (step 68e1)', () => {
  const skip = (n: number, key = 'x:s1:live:7'): ReminderSkip => ({ key, start: at(n) });
  const withBoth = (reminders: unknown, reminderSkips: unknown): ProfileDoc => ({ ...emptyProfile(), reminders, reminderSkips }) as ProfileDoc;
  const editRemove = (doc: ProfileDoc, n: number, now = NOW, key = 'x:s1:live:7'): ProfileDoc | null => applyProfileEdit(doc, { kind: 'reminder', change: { op: 'remove', key, start: at(n), now } });
  const editAdd = (doc: ProfileDoc, r: Reminder, now = NOW): ProfileDoc | null => applyProfileEdit(doc, { kind: 'reminder', change: { op: 'add', reminder: r, now } });

  it('reads the valid ones whose alert minute is still ahead, a programme once, in the order taken out; the latest ones at the cap', () => {
    expect(reminderSkipsOf(emptyProfile(), NOW)).toEqual([]);
    expect(reminderSkipsOf(null, NOW)).toEqual([]);
    expect(reminderSkipsOf({ reminderSkips: 'x' }, NOW)).toEqual([]);
    const doc = { reminderSkips: [skip(30), null, { key: '', start: at(40) }, { key: 'x:s1:live:7', start: at(40) + 0.5 }, { key: 7, start: at(40) }, skip(1), skip(-10), skip(10), skip(30), { ...skip(50), extra: 1 }] };
    expect(reminderSkipsOf(doc, NOW)).toEqual([skip(30), skip(10), skip(50)]);
    expect(reminderSkipsOf({ reminderSkips: [skip(1)] }, NOW - 1)).toEqual([skip(1)]);
    const lots: ReminderSkip[] = [];
    for (let i = 0; i < MAX_REMINDER_SKIPS + 3; i += 1) lots.push(skip(10 + i));
    expect(reminderSkipsOf({ reminderSkips: lots }, NOW)).toEqual(lots.slice(3));
  });

  it('a remove of a programme whose alert minute is ahead keeps its skip, after the others', () => {
    const next = editRemove(withBoth([reminder(10), reminder(20)], [skip(30, 'x:s1:live:8')]), 20)!;
    expect(next.reminders).toEqual([reminder(10)]);
    expect(next.reminderSkips).toEqual([skip(30, 'x:s1:live:8'), skip(20)]);
  });

  it('a remove at the alert minute or later keeps none (the alert’s own)', () => {
    expect('reminderSkips' in editRemove(withReminders([reminder(1)]), 1)!).toBe(false);
    expect(editRemove(withReminders([reminder(1)]), 1, NOW - 1)!.reminderSkips).toEqual([skip(1)]);
    expect('reminderSkips' in editRemove(withReminders([reminder(-5)]), -5)!).toBe(false);
  });

  it('the user’s add takes its skip out', () => {
    const next = editAdd(withBoth([], [skip(10), skip(20)]), reminder(10))!;
    expect(next.reminders).toEqual([reminder(10)]);
    expect(next.reminderSkips).toEqual([skip(20)]);
    expect('reminderSkips' in editAdd(withBoth([], [skip(10)]), reminder(10))!).toBe(false);
  });

  it('a skip goes once its alert minute has come, with any edit that writes; one that writes nothing keeps them as stored', () => {
    const doc = withBoth([reminder(40)], [skip(1), skip(30)]);
    expect(editAdd(doc, reminder(50))!.reminderSkips).toEqual([skip(30)]);
    expect(applyProfileEdit(doc, { kind: 'reminder', change: { op: 'auto', reminders: [reminder(60)], now: NOW } })!.reminderSkips).toEqual([skip(30)]);
    expect(editAdd(doc, reminder(40))).toBeNull();
  });

  it(`keeps ${MAX_REMINDER_SKIPS}: past the cap the one taken out first goes`, () => {
    const lots: ReminderSkip[] = [];
    for (let i = 0; i < MAX_REMINDER_SKIPS; i += 1) lots.push(skip(100 + i));
    const next = editRemove(withBoth([reminder(10)], lots), 10)!;
    expect(next.reminderSkips).toHaveLength(MAX_REMINDER_SKIPS);
    expect(next.reminderSkips![0]).toEqual(skip(101));
    expect(next.reminderSkips![MAX_REMINDER_SKIPS - 1]).toEqual(skip(10));
  });

  it('a programme taken out again moves to the end, once', () => {
    const doc = withBoth([reminder(10)], [skip(10), skip(20)]);
    expect(editRemove(doc, 10)!.reminderSkips).toEqual([skip(20), skip(10)]);
  });

  it('reminderSkipsAfter gives the skips after a change, from the document as given', () => {
    const doc = withBoth([reminder(10)], [skip(20)]);
    expect(reminderSkipsAfter(doc, { op: 'remove', key: 'x:s1:live:7', start: at(10), now: NOW })).toEqual([skip(20), skip(10)]);
    expect(reminderSkipsAfter(doc, { op: 'add', reminder: reminder(20), now: NOW })).toEqual([]);
    expect(reminderSkipsAfter(doc, { op: 'auto', reminders: [reminder(20)], now: NOW })).toEqual([skip(20)]);
  });
});
