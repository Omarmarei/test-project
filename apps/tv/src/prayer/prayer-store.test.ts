import { describe, expect, it, vi } from 'vitest';
import { prayerTimes } from '@lablo/core';
import type { LoadedProfile, ProfileEdit } from '@lablo/data';
import type { PrayerDoc } from '@lablo/data/client';
import { prayerDayTimes } from './day-times';
import { civilDay, createPrayerStore, isRamadan } from './prayer-store';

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
const docProfile = (doc: Record<string, unknown>): LoadedProfile => ({ doc: { v: 9, ...doc } }) as unknown as LoadedProfile;

describe('civilDay (RELAY step 69e1)', () => {
  it("is the TV's local date of a moment", () => {
    expect(civilDay(new Date(2026, 10, 30, 0, 0).getTime())).toEqual({ year: 2026, month: 11, day: 30 });
    expect(civilDay(new Date(2026, 10, 30, 23, 59, 59).getTime())).toEqual({ year: 2026, month: 11, day: 30 });
    expect(civilDay(new Date(2027, 0, 1, 12).getTime())).toEqual({ year: 2027, month: 1, day: 1 });
  });
});

describe('isRamadan', () => {
  it('follows the Umm al-Qura table: 1448 runs from 8 February to 8 March 2027', () => {
    expect(isRamadan({ year: 2027, month: 2, day: 7 }, 0)).toBe(false);
    expect(isRamadan({ year: 2027, month: 2, day: 8 }, 0)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 8 }, 0)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 9 }, 0)).toBe(false);
    expect(isRamadan({ year: 2026, month: 11, day: 30 }, 0)).toBe(false);
  });

  it('is never Ramadan outside the table', () => {
    expect(isRamadan({ year: 2100, month: 1, day: 1 }, 0)).toBe(false);
  });

  it("follows the viewer's adjust (step 69f2): a day later with -1, a day earlier with +1", () => {
    expect(isRamadan({ year: 2027, month: 2, day: 8 }, -1)).toBe(false);
    expect(isRamadan({ year: 2027, month: 2, day: 9 }, -1)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 9 }, -1)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 10 }, -1)).toBe(false);
    expect(isRamadan({ year: 2027, month: 2, day: 6 }, 1)).toBe(false);
    expect(isRamadan({ year: 2027, month: 2, day: 7 }, 1)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 7 }, 1)).toBe(true);
    expect(isRamadan({ year: 2027, month: 3, day: 8 }, 1)).toBe(false);
  });
});

describe('prayerDayTimes', () => {
  const day = { year: 2026, month: 11, day: 30 };

  it("gives core's times for the city with the settings' method, standard Asr and the middle of the night by default", () => {
    expect(prayerDayTimes(MAKKAH, day, 0)).toEqual(prayerTimes(day, { latitude: 21.43, longitude: 39.83 }, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false }));
    expect(prayerDayTimes(OSLO, day, 0)).toEqual(prayerTimes(day, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'shafii', highLatitude: 'middle', ramadan: false }));
  });

  it('passes Hanafi, the far-north rule and the minutes on', () => {
    const summer = { year: 2027, month: 6, day: 21 };
    const doc: PrayerDoc = { ...OSLO, asr: 'hanafi', highLatitude: 'seventh', adjust: { fajr: 3, isha: -2 } };
    expect(prayerDayTimes(doc, summer, 0)).toEqual(prayerTimes(summer, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'hanafi', highLatitude: 'seventh', adjust: { fajr: 3, isha: -2 }, ramadan: false }));
    expect(prayerDayTimes({ ...OSLO, highLatitude: 'angle' }, summer, 0)).toEqual(prayerTimes(summer, { latitude: 59.91, longitude: 10.75 }, { method: 'mwl', asr: 'shafii', highLatitude: 'angle', ramadan: false }));
    // Hanafi's Asr is later.
    expect(prayerDayTimes(doc, summer, 0)!.asr).toBeGreaterThan(prayerDayTimes(OSLO, summer, 0)!.asr);
  });

  it("leaves the minutes out when asked: the computed time (a prayer's page shows both)", () => {
    const moved: PrayerDoc = { ...MAKKAH, adjust: { dhuhr: 5 } };
    expect(prayerDayTimes(moved, day, 0)!.dhuhr - prayerDayTimes(moved, day, 0, false)!.dhuhr).toBe(5 * MIN);
    expect(prayerDayTimes(moved, day, 0, false)).toEqual(prayerDayTimes(MAKKAH, day, 0));
  });

  it("gives Umm al-Qura's Isha 120 minutes after Maghrib in Ramadan, 90 outside it", () => {
    const ramadan = prayerDayTimes(MAKKAH, { year: 2027, month: 2, day: 20 }, 0)!;
    expect(ramadan.isha - ramadan.maghrib).toBe(120 * MIN);
    const before = prayerDayTimes(MAKKAH, { year: 2027, month: 2, day: 7 }, 0)!;
    expect(before.isha - before.maghrib).toBe(90 * MIN);
    // Other methods don't change in Ramadan.
    const mwl = { ...MAKKAH, method: 'mwl' as const };
    expect(prayerDayTimes(mwl, { year: 2027, month: 2, day: 20 }, 0)).toEqual(prayerTimes({ year: 2027, month: 2, day: 20 }, MAKKAH.city, { method: 'mwl', asr: 'shafii', highLatitude: 'middle', ramadan: true }));
  });

  it("moves Isha's 120 minutes with the viewer's adjust (step 69f2)", () => {
    const gap = (day: { year: number; month: number; day: number }, adjust: -1 | 0 | 1): number => {
      const times = prayerDayTimes(MAKKAH, day, adjust)!;
      return (times.isha - times.maghrib) / MIN;
    };
    const first = { year: 2027, month: 2, day: 8 };
    const eve = { year: 2027, month: 2, day: 7 };
    const eid = { year: 2027, month: 3, day: 9 };
    expect([gap(eve, 0), gap(first, 0), gap(eid, 0)]).toEqual([90, 120, 90]);
    expect([gap(eve, -1), gap(first, -1), gap(eid, -1)]).toEqual([90, 90, 120]);
    expect([gap(eve, 1), gap(first, 1), gap(eid, 1)]).toEqual([120, 120, 90]);
    // The minutes still apply on top.
    expect(prayerDayTimes({ ...MAKKAH, adjust: { isha: 4 } }, first, -1)!.isha).toBe(prayerDayTimes(MAKKAH, first, -1)!.isha + 4 * MIN);
    expect(prayerDayTimes({ ...MAKKAH, adjust: { isha: 4 } }, first, -1, false)).toEqual(prayerDayTimes(MAKKAH, first, -1));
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
    readDoc: (n: number, doc: Record<string, unknown>) => reads[n]!(docProfile(doc)),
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

describe("createPrayerStore: the Hijri date's settings (RELAY step 69f2)", () => {
  it("reads the start's settings, checked; the defaults without a profile", () => {
    const s = store();
    expect(s.made.hijri.value).toEqual({});
    expect(s.made.adjust.value).toBe(0);
    s.made.load(docProfile({ hijri: { show: true, adjust: 2 } }));
    expect(s.made.hijri.value).toEqual({ show: true });
    expect(s.made.adjust.value).toBe(0);
    s.made.load(docProfile({ hijri: { adjust: -1 }, prayer: MAKKAH }));
    expect(s.made.hijri.value).toEqual({ adjust: -1 });
    expect(s.made.adjust.value).toBe(-1);
    expect(s.made.settings.value).toEqual(MAKKAH);
    s.made.load(null);
    expect(s.made.hijri.value).toEqual({});
    expect(s.made.adjust.value).toBe(0);
  });

  it('shows new settings at once, checked, then writes them whole; the ones shown write nothing', () => {
    const s = store();
    s.made.setHijri({ show: true, adjust: 1 });
    expect(s.made.hijri.value).toEqual({ show: true, adjust: 1 });
    expect(s.made.adjust.value).toBe(1);
    expect(s.edits).toEqual([{ kind: 'hijri', hijri: { show: true, adjust: 1 } }]);
    s.made.setHijri({ show: true, adjust: 1 });
    s.made.setHijri({ show: true, adjust: 1, extra: 1 } as unknown as { show: true; adjust: 1 });
    expect(s.edits.length).toBe(1);
    // A value the app doesn't know reads as its default.
    s.made.setHijri({ show: true, adjust: 2 as unknown as 1 });
    expect(s.made.hijri.value).toEqual({ show: true });
    expect(s.edits[1]).toEqual({ kind: 'hijri', hijri: { show: true } });
    s.made.setHijri({});
    expect(s.made.hijri.value).toEqual({});
    expect(s.made.adjust.value).toBe(0);
    expect(s.edits[2]).toEqual({ kind: 'hijri', hijri: {} });
    expect(s.edits.length).toBe(3);
  });

  it("reads them again after the last Hijri write, apart from the prayer settings' writes", async () => {
    const s = store();
    s.made.setHijri({ show: true });
    s.made.set(MAKKAH);
    // The Hijri write's answer: a prayer write went out after it, but it counts its own.
    s.answers[0]!(true);
    await flush();
    expect(s.reads.length).toBe(1);
    // The profile has no Hijri settings (the write failed in the worker): the store shows the defaults, and keeps the city.
    s.readDoc(0, { prayer: MAKKAH });
    await flush();
    expect(s.made.hijri.value).toEqual({});
    expect(s.made.settings.value).toEqual(MAKKAH);
    // A newer Hijri write before its read lands: the read is dropped.
    s.made.setHijri({ adjust: -1 });
    s.answers[2]!(true);
    await flush();
    expect(s.reads.length).toBe(2);
    s.made.setHijri({ adjust: 1 });
    s.readDoc(1, { hijri: { adjust: -1 } });
    await flush();
    expect(s.made.hijri.value).toEqual({ adjust: 1 });
  });

  it('keeps the shown settings when the read finds the same ones (their readers are not woken)', async () => {
    const s = store();
    s.made.setHijri({ show: true });
    const shown = s.made.hijri.value;
    let woken = 0;
    const stop = s.made.hijri.subscribe(() => (woken += 1));
    s.answers[0]!(true);
    await flush();
    s.readDoc(0, { hijri: { show: true } });
    await flush();
    expect(s.made.hijri.value).toBe(shown);
    expect(woken).toBe(1);
    stop();
  });

  it('reads them again after a write that failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = store();
    s.made.setHijri({ show: true });
    s.answers[0]!(new Error('quota'));
    await flush();
    expect(s.reads.length).toBe(1);
    expect(warn).toHaveBeenCalled();
    s.readDoc(0, {});
    await flush();
    expect(s.made.hijri.value).toEqual({});
    warn.mockRestore();
  });
});

describe("createPrayerStore: the prayer feature's switch (RELAY step 69h)", () => {
  it("reads the start's switch: on by default and without a profile, off only with the field true", () => {
    const s = store();
    expect(s.made.enabled.value).toBe(true);
    s.made.load(docProfile({ prayerOff: true, prayer: MAKKAH, hijri: { show: true } }));
    expect(s.made.enabled.value).toBe(false);
    // Off keeps the settings: the page still reads them.
    expect(s.made.settings.value).toEqual(MAKKAH);
    expect(s.made.hijri.value).toEqual({ show: true });
    s.made.load(docProfile({ prayerOff: 'yes', prayer: MAKKAH }));
    expect(s.made.enabled.value).toBe(true);
    s.made.load(docProfile({ prayerOff: true }));
    s.made.load(null);
    expect(s.made.enabled.value).toBe(true);
  });

  it("gives main's readers nothing while off: no settings, the Hijri date's defaults; the stored ones while on", () => {
    const s = store();
    s.made.load(docProfile({ prayer: MAKKAH, hijri: { show: true, adjust: -1 } }));
    expect(s.made.active.value).toEqual(MAKKAH);
    expect(s.made.shownHijri.value).toEqual({ show: true, adjust: -1 });
    s.made.setEnabled(false);
    expect(s.made.active.value).toBeNull();
    expect(s.made.shownHijri.value).toEqual({});
    expect(s.made.settings.value).toEqual(MAKKAH);
    expect(s.made.hijri.value).toEqual({ show: true, adjust: -1 });
    // A change while off is kept, and shows once on again.
    s.made.set(OSLO);
    expect(s.made.active.value).toBeNull();
    s.made.setEnabled(true);
    expect(s.made.active.value).toEqual(OSLO);
    expect(s.made.shownHijri.value).toEqual({ show: true, adjust: -1 });
  });

  it('shows the switch at once, then writes it; the state shown again writes nothing', () => {
    const s = store();
    s.made.setEnabled(true);
    expect(s.edits).toEqual([]);
    s.made.setEnabled(false);
    expect(s.made.enabled.value).toBe(false);
    expect(s.edits).toEqual([{ kind: 'prayerOff', off: true }]);
    s.made.setEnabled(false);
    expect(s.edits.length).toBe(1);
    s.made.setEnabled(true);
    expect(s.made.enabled.value).toBe(true);
    expect(s.edits[1]).toEqual({ kind: 'prayerOff', off: false });
    expect(s.edits.length).toBe(2);
  });

  it("reads the switch again after its last write, apart from the other settings' writes", async () => {
    const s = store();
    s.made.setEnabled(false);
    s.made.set(MAKKAH);
    s.answers[0]!(true);
    await flush();
    expect(s.reads.length).toBe(1);
    // The profile has no switch (the write failed in the worker): the store shows it on, and keeps the city.
    s.readDoc(0, { prayer: MAKKAH });
    await flush();
    expect(s.made.enabled.value).toBe(true);
    expect(s.made.settings.value).toEqual(MAKKAH);
    // A newer switch write before its read lands: the read is dropped.
    s.made.setEnabled(false);
    s.answers[2]!(true);
    await flush();
    expect(s.reads.length).toBe(2);
    s.made.setEnabled(true);
    s.readDoc(1, { prayerOff: true });
    await flush();
    expect(s.made.enabled.value).toBe(true);
  });

  it('reads the switch again after a write that failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = store();
    s.made.setEnabled(false);
    s.answers[0]!(new Error('quota'));
    await flush();
    expect(s.reads.length).toBe(1);
    expect(warn).toHaveBeenCalled();
    s.readDoc(0, {});
    await flush();
    expect(s.made.enabled.value).toBe(true);
    warn.mockRestore();
  });

  it("keeps the shown switch when the read finds the same state (its readers are not woken)", async () => {
    const s = store();
    s.made.setEnabled(false);
    let woken = 0;
    const stop = s.made.enabled.subscribe(() => (woken += 1));
    s.answers[0]!(true);
    await flush();
    s.readDoc(0, { prayerOff: true });
    await flush();
    expect(s.made.enabled.value).toBe(false);
    expect(woken).toBe(1);
    stop();
  });
});
