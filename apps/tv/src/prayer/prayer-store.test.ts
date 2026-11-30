import { describe, expect, it, vi } from 'vitest';
import { prayerTimes } from '@lablo/core';
import type { LoadedProfile, ProfileEdit } from '@lablo/data';
import type { PrayerDoc } from '@lablo/data/client';
import { civilDay, createPrayerStore, isRamadan, prayerDayTimes } from './prayer-store';

const MIN = 60_000;

const MAKKAH: PrayerDoc = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};
const OSLO: PrayerDoc = {
  city: { id: 3143244, label: { en: 'Oslo, Norway', ar: 'أوسلو، النرويج' }, country: 'NO', latitude: 59.91, longitude: 10.75 },
  method: 'mwl',
};

const profileWith = (prayer: unknown): LoadedProfile => ({ doc: { v: 9, prayer } }) as unknown as LoadedProfile;

describe('civilDay (RELAY step 69e1)', () => {
  it("is the TV's local date of a moment", () => {
    expect(civilDay(new Date(2026, 10, 30, 0, 0).getTime())).toEqual({ year: 2026, month: 11, day: 30 });
    expect(civilDay(new Date(2026, 10, 30, 23, 59, 59).getTime())).toEqual({ year: 2026, month: 11, day: 30 });
    expect(civilDay(new Date(2027, 0, 1, 12).getTime())).toEqual({ year: 2027, month: 1, day: 1 });
  });
});

describe('isRamadan', () => {
  it('follows the Umm al-Qura table: 1448 runs from 8 February to 8 March 2027', () => {
    expect(isRamadan({ year: 2027, month: 2, day: 7 })).toBe(false);
    expect(isRamadan({ year: 2027, month: 2, day: 8 })).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 8 })).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 9 })).toBe(false);
    expect(isRamadan({ year: 2026, month: 11, day: 30 })).toBe(false);
  });

  it('is never Ramadan outside the table', () => {
    expect(isRamadan({ year: 2100, month: 1, day: 1 })).toBe(false);
  });
});

describe('prayerDayTimes', () => {
  const day = { year: 2026, month: 11, day: 30 };

  it("gives core's times for the city with the settings' method, standard Asr and the middle of the night by default", () => {
    expect(prayerDayTimes(MAKKAH, day)).toEqual(prayerTimes(day, { latitude: 21.43, longitude: 39.83 }, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false }));
    expect(prayerDayTimes(OSLO, day)).toEqual(prayerTimes(day, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'shafii', highLatitude: 'middle', ramadan: false }));
  });

  it('passes Hanafi, the far-north rule and the minutes on', () => {
    const summer = { year: 2027, month: 6, day: 21 };
    const doc: PrayerDoc = { ...OSLO, asr: 'hanafi', highLatitude: 'seventh', adjust: { fajr: 3, isha: -2 } };
    expect(prayerDayTimes(doc, summer)).toEqual(prayerTimes(summer, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'hanafi', highLatitude: 'seventh', adjust: { fajr: 3, isha: -2 }, ramadan: false }));
    expect(prayerDayTimes({ ...OSLO, highLatitude: 'angle' }, summer)).toEqual(prayerTimes(summer, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'shafii', highLatitude: 'angle', ramadan: false }));
    // Hanafi's Asr is later.
    expect(prayerDayTimes(doc, summer)!.asr).toBeGreaterThan(prayerDayTimes(OSLO, summer)!.asr);
  });

  it("leaves the minutes out when asked: the computed time (a prayer's page shows both)", () => {
    const moved: PrayerDoc = { ...MAKKAH, adjust: { dhuhr: 5 } };
    expect(prayerDayTimes(moved, day)!.dhuhr - prayerDayTimes(moved, day, false)!.dhuhr).toBe(5 * MIN);
    expect(prayerDayTimes(moved, day, false)).toEqual(prayerDayTimes(MAKKAH, day));
  });

  it("gives Umm al-Qura's Isha 120 minutes after Maghrib in Ramadan, 90 outside it", () => {
    const ramadan = prayerDayTimes(MAKKAH, { year: 2027, month: 2, day: 20 })!;
    expect(ramadan.isha - ramadan.maghrib).toBe(120 * MIN);
    const before = prayerDayTimes(MAKKAH, { year: 2027, month: 2, day: 7 })!;
    expect(before.isha - before.maghrib).toBe(90 * MIN);
    // Other methods don't change in Ramadan.
    const mwl = { ...MAKKAH, method: 'mwl' as const };
    expect(prayerDayTimes(mwl, { year: 2027, month: 2, day: 20 })).toEqual(prayerTimes({ year: 2027, month: 2, day: 20 }, MAKKAH.city, { method: 'mwl', asr: 'shafii', highLatitude: 'middle', ramadan: true }));
  });
});

/** A store over a fake profile: each edit answers when `answer` says, then the read gives `stored`. */
function store(start: unknown = undefined) {
  const edits: ProfileEdit[] = [];
  let stored: unknown = start;
  const answers: Array<(wrote: boolean | Error) => void> = [];
  const reads: Array<(profile: LoadedProfile | null) => void> = [];
  const made = createPrayerStore({
    edit: (edit) => {
      edits.push(edit);
      return new Promise<boolean>((resolve, reject) => answers.push((wrote) => (wrote instanceof Error ? reject(wrote) : resolve(wrote))));
    },
    read: () => new Promise<LoadedProfile | null>((resolve) => reads.push(resolve)),
  });
  return {
    made,
    edits,
    answers,
    reads,
    setStored: (value: unknown) => {
      stored = value;
    },
    readNow: (n: number) => reads[n]!(stored === undefined ? ({ doc: { v: 9 } } as unknown as LoadedProfile) : profileWith(stored)),
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('createPrayerStore', () => {
  it("reads the start's profile, checked", () => {
    const s = store();
    expect(s.made.settings.value).toBeNull();
    s.made.load(profileWith(MAKKAH));
    expect(s.made.settings.value).toEqual(MAKKAH);
    s.made.load(profileWith({ ...MAKKAH, method: 'gulf' }));
    expect(s.made.settings.value).toBeNull();
    s.made.load(profileWith(MAKKAH));
    s.made.load(null);
    expect(s.made.settings.value).toBeNull();
  });

  it('shows new settings at once, checked, then writes them whole', async () => {
    const s = store();
    s.made.set({ ...MAKKAH, adjust: { fajr: 0, isha: 2 } });
    expect(s.made.settings.value).toEqual({ ...MAKKAH, adjust: { isha: 2 } });
    expect(s.edits).toEqual([{ kind: 'prayer', prayer: { ...MAKKAH, adjust: { isha: 2 } } }]);
  });

  it('writes nothing for the settings shown, or for settings that read as none', () => {
    const s = store();
    s.made.load(profileWith(MAKKAH));
    s.made.set({ ...MAKKAH });
    s.made.set({ ...MAKKAH, method: 'gulf' } as unknown as PrayerDoc);
    expect(s.edits).toEqual([]);
    expect(s.made.settings.value).toEqual(MAKKAH);
  });

  it('takes them out with null', () => {
    const s = store();
    s.made.load(profileWith(MAKKAH));
    s.made.set(null);
    expect(s.made.settings.value).toBeNull();
    expect(s.edits).toEqual([{ kind: 'prayer', prayer: null }]);
    s.made.set(null);
    expect(s.edits.length).toBe(1);
  });

  it("reads the profile again after the last write's answer, and shows what it holds", async () => {
    const s = store();
    s.made.set(MAKKAH);
    s.made.set(OSLO);
    expect(s.made.settings.value).toEqual(OSLO);
    // The first answer: a newer write went out, so no read.
    s.answers[0]!(true);
    await flush();
    expect(s.reads.length).toBe(0);
    s.answers[1]!(true);
    await flush();
    expect(s.reads.length).toBe(1);
    // The profile says Makkah (a write that failed in the worker): the store shows it.
    s.setStored(MAKKAH);
    s.readNow(0);
    await flush();
    expect(s.made.settings.value).toEqual(MAKKAH);
  });

  it('reads again after a write that failed, and drops a read a newer write went out after', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = store();
    s.made.set(MAKKAH);
    s.answers[0]!(new Error('quota'));
    await flush();
    expect(s.reads.length).toBe(1);
    expect(warn).toHaveBeenCalled();
    // A newer write before the read lands: the read is dropped.
    s.made.set(OSLO);
    s.setStored(undefined);
    s.readNow(0);
    await flush();
    expect(s.made.settings.value).toEqual(OSLO);
    warn.mockRestore();
  });

  it('keeps the shown settings when the read finds the same ones (their readers are not woken)', async () => {
    const s = store();
    s.made.set(MAKKAH);
    const shown = s.made.settings.value;
    let woken = 0;
    const stop = s.made.settings.subscribe(() => (woken += 1));
    s.answers[0]!(true);
    await flush();
    s.setStored(MAKKAH);
    s.readNow(0);
    await flush();
    expect(s.made.settings.value).toBe(shown);
    expect(woken).toBe(1);
    stop();
  });
});
