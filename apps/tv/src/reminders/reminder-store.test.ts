import type { LoadedProfile, ProfileEdit } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import { MAX_REMINDERS } from '@lablo/data/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReminderStore } from './reminder-store';

const MINUTE = 60_000;
/** Now: minute 1,000,000 (epoch minutes). */
const NOW = 1_000_000;
const at = (key: string, start: number, title = `P ${start}`): Reminder => ({ key, start, end: start + 30, title });
const profileOf = (reminders: unknown): LoadedProfile => ({ doc: { v: 9, reminders } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });

interface Held {
  readonly edit: ProfileEdit;
  resolve(wrote: boolean): void;
  reject(error: unknown): void;
}

function setup() {
  const edits: Held[] = [];
  const reads: { resolve(p: LoadedProfile | null): void; reject(e: unknown): void }[] = [];
  let now = NOW * MINUTE;
  const store = createReminderStore({
    edit: (edit) => new Promise<boolean>((resolve, reject) => edits.push({ edit, resolve, reject })),
    read: () => new Promise<LoadedProfile | null>((resolve, reject) => reads.push({ resolve, reject })),
    clock: () => now,
  });
  return {
    store,
    edits,
    reads,
    setNow: (ms: number) => {
      now = ms;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("main's reminders (RELAY step 68b1)", () => {
  it("loads the start's profile's reminders not ended, by start then key; none without a profile", () => {
    const t = setup();
    t.store.load(profileOf([at('b', NOW + 60), at('a', NOW + 60), at('c', NOW - 40), at('d', NOW - 20)]));
    expect(t.store.list.value.map((r) => `${r.key}@${r.start}`)).toEqual([`d@${NOW - 20}`, `a@${NOW + 60}`, `b@${NOW + 60}`]);
    t.store.load(null);
    expect(t.store.list.value).toEqual([]);
    t.store.load(profileOf(undefined));
    expect(t.store.list.value).toEqual([]);
  });

  it('adds and removes at once, sends each edit with its now, and says what it did', () => {
    const t = setup();
    t.store.load(profileOf([]));
    expect(t.store.has('a', NOW + 60)).toBe(false);
    expect(t.store.toggle(at('a', NOW + 60))).toBe('added');
    expect(t.store.has('a', NOW + 60)).toBe(true);
    // Another programme of the channel, and the same start on another channel, have none.
    expect(t.store.has('a', NOW + 90)).toBe(false);
    expect(t.store.has('b', NOW + 60)).toBe(false);
    expect(t.store.list.value).toEqual([at('a', NOW + 60)]);
    expect(t.edits.map((e) => e.edit)).toEqual([{ kind: 'reminder', change: { op: 'add', reminder: at('a', NOW + 60), now: NOW * MINUTE } }]);
    t.setNow(NOW * MINUTE + 5_000);
    expect(t.store.toggle(at('a', NOW + 60))).toBe('removed');
    expect(t.store.has('a', NOW + 60)).toBe(false);
    expect(t.store.list.value).toEqual([]);
    expect(t.edits[1]!.edit).toEqual({ kind: 'reminder', change: { op: 'remove', key: 'a', start: NOW + 60, now: NOW * MINUTE + 5_000 } });
    // `remove`: the same, `false` (and no edit) for one not there.
    t.store.toggle(at('b', NOW + 90));
    expect(t.store.remove('b', NOW + 90)).toBe(true);
    expect(t.store.remove('b', NOW + 90)).toBe(false);
    expect(t.edits).toHaveLength(4);
    expect(t.edits[3]!.edit).toMatchObject({ change: { op: 'remove', key: 'b', start: NOW + 90 } });
  });

  it('refuses an add at the cap, and changes nothing for one that has ended', () => {
    const t = setup();
    const full: Reminder[] = [];
    for (let i = 0; i < MAX_REMINDERS; i++) full.push(at(`k${i}`, NOW + 10 + i));
    t.store.load(profileOf(full));
    expect(t.store.list.value).toHaveLength(MAX_REMINDERS);
    expect(t.store.toggle(at('new', NOW + 500))).toBe('full');
    expect(t.store.has('new', NOW + 500)).toBe(false);
    // A removal still goes through at the cap.
    expect(t.store.toggle(at('k0', NOW + 10))).toBe('removed');
    expect(t.store.toggle(at('new', NOW + 500))).toBe('added');
    expect(t.edits.map((e) => e.edit.kind === 'reminder' && e.edit.change.op)).toEqual(['remove', 'add']);
    // One that ended (its end at now) changes nothing, and sends nothing.
    const fresh = setup();
    fresh.store.load(profileOf([]));
    expect(fresh.store.toggle({ key: 'z', start: NOW - 30, end: NOW, title: 'x' })).toBe('unchanged');
    expect(fresh.edits).toEqual([]);
  });

  it("reads them again from the profile after the last edit's answer: a source's removal drops its reminders", async () => {
    const t = setup();
    t.store.load(profileOf([at('gone', NOW + 30)]));
    t.store.toggle(at('a', NOW + 60));
    t.edits[0]!.resolve(true);
    await flush();
    expect(t.reads).toHaveLength(1);
    // The worker's profile no longer has the removed source's reminder.
    t.reads[0]!.resolve(profileOf([at('a', NOW + 60)]));
    await flush();
    expect(t.store.list.value).toEqual([at('a', NOW + 60)]);
    // A read whose reminder has another title (the guide changed it): the profile's.
    t.store.toggle(at('b', NOW + 90));
    t.edits[1]!.resolve(true);
    await flush();
    t.reads[1]!.resolve(profileOf([at('a', NOW + 60, 'New title'), at('b', NOW + 90)]));
    await flush();
    expect(t.store.list.value).toEqual([at('a', NOW + 60, 'New title'), at('b', NOW + 90)]);
  });

  it('keeps an older read from undoing a newer edit, and keeps the list when the read fails or finds no profile', async () => {
    const t = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.store.load(profileOf([]));
    t.store.toggle(at('a', NOW + 60));
    t.store.toggle(at('b', NOW + 90));
    // The first edit's answer: a newer edit went out since, so no read.
    t.edits[0]!.resolve(true);
    await flush();
    expect(t.reads).toHaveLength(0);
    t.edits[1]!.resolve(true);
    await flush();
    expect(t.reads).toHaveLength(1);
    // Another edit goes out before that read answers: the read's answer is dropped.
    t.store.toggle(at('a', NOW + 60));
    t.reads[0]!.resolve(profileOf([at('a', NOW + 60), at('b', NOW + 90)]));
    await flush();
    expect(t.store.list.value).toEqual([at('b', NOW + 90)]);
    t.edits[2]!.resolve(true);
    await flush();
    t.reads[1]!.resolve(null);
    await flush();
    expect(t.store.list.value).toEqual([at('b', NOW + 90)]);
    t.store.toggle(at('c', NOW + 120));
    t.edits[3]!.resolve(false);
    await flush();
    t.reads[2]!.reject(new Error('worker gone'));
    await flush();
    expect(t.store.list.value).toEqual([at('b', NOW + 90), at('c', NOW + 120)]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('reads again after a failed edit, so the list says what the profile holds', async () => {
    const t = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.store.load(profileOf([]));
    t.store.toggle(at('a', NOW + 60));
    t.edits[0]!.reject(new Error('quota'));
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    t.reads[0]!.resolve(profileOf([]));
    await flush();
    expect(t.store.list.value).toEqual([]);
  });

  it('keeps the same list when a read finds what it has (no new list for its readers)', async () => {
    const t = setup();
    t.store.load(profileOf([]));
    t.store.toggle(at('a', NOW + 60));
    const before = t.store.list.value;
    t.edits[0]!.resolve(true);
    await flush();
    t.reads[0]!.resolve(profileOf([at('a', NOW + 60)]));
    await flush();
    expect(t.store.list.value).toBe(before);
  });
});

describe('"Remind me of all"’s adds: addAll (RELAY step 68e1)', () => {
  it('sends one auto edit with the reminders and its now, shows nothing before the answer, then the profile’s', async () => {
    const t = setup();
    t.store.load(profileOf([at('a', NOW + 60)]));
    const before = t.store.list.value;
    const given = [at('b', NOW + 90), at('c', NOW + 120)];
    expect(t.store.addAll(given)).toBe(true);
    expect(t.edits.map((e) => e.edit)).toEqual([{ kind: 'reminder', change: { op: 'auto', reminders: given, now: NOW * MINUTE } }]);
    // (A copy: the caller's list can change after.)
    expect((t.edits[0]!.edit as { change: { reminders: Reminder[] } }).change.reminders).not.toBe(given);
    expect(t.store.list.value).toBe(before);
    t.edits[0]!.resolve(true);
    await flush();
    expect(t.reads).toHaveLength(1);
    t.reads[0]!.resolve(profileOf([at('a', NOW + 60), at('b', NOW + 90)]));
    await flush();
    expect(t.store.list.value).toEqual([at('a', NOW + 60), at('b', NOW + 90)]);
  });

  it('sends nothing for no reminders', () => {
    const t = setup();
    t.store.load(profileOf([]));
    expect(t.store.addAll([])).toBe(false);
    expect(t.edits).toHaveLength(0);
  });

  it('shares the edits’ order: a toggle after it reads last, and a failed add still reads again', async () => {
    const t = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.store.load(profileOf([]));
    t.store.addAll([at('b', NOW + 90)]);
    t.store.toggle(at('a', NOW + 60));
    t.edits[0]!.resolve(true);
    await flush();
    expect(t.reads).toHaveLength(0);
    t.edits[1]!.resolve(true);
    await flush();
    t.reads[0]!.resolve(profileOf([at('a', NOW + 60), at('b', NOW + 90)]));
    await flush();
    expect(t.store.list.value).toEqual([at('a', NOW + 60), at('b', NOW + 90)]);
    t.store.addAll([at('c', NOW + 120)]);
    t.edits[2]!.reject(new Error('quota'));
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(t.reads).toHaveLength(2);
  });
});
