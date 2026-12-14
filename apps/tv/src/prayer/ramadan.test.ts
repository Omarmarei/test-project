import { describe, expect, it } from 'vitest';
import type { CivilDay } from '@lablo/core';
import type { PrayerDoc } from '@lablo/data/client';
import { appI18n } from '../i18n';
import { prayerDayTimes } from './day-times';
import { civilDay } from './prayer-store';
import type { RamadanCountdown } from './ramadan';
import { ramadanCountdown } from './ramadan';
import { countdownText } from './ramadan-text';

/**
 * The Iftar and Suhoor countdowns (RELAY step 69f1): on Ramadan's fast days and the nights before
 * them, with a city chosen. Ramadan 1448 (Umm al-Qura's table): 8 February to 8 March 2027.
 * Moments are built from the day's own times, so the TV's zone only has to keep Makkah's day
 * on its date (UTC and Cairo do; each test checks it).
 */

const MIN = 60_000;
const HOUR = 60 * MIN;

const MAKKAH: PrayerDoc = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};

const MID_RAMADAN: CivilDay = { year: 2027, month: 2, day: 22 };
const NEXT_DAY: CivilDay = { year: 2027, month: 2, day: 23 };
const SHABAN_30: CivilDay = { year: 2027, month: 2, day: 7 };
const RAMADAN_1: CivilDay = { year: 2027, month: 2, day: 8 };
const LAST_FAST: CivilDay = { year: 2027, month: 3, day: 8 };
const EID: CivilDay = { year: 2027, month: 3, day: 9 };

/** A time as the rows and the alerts show it: rounded to the minute. */
const minute = (ms: number): number => Math.round(ms / MIN) * MIN;

/** `doc`'s Fajr and Maghrib on `day`, rounded, checked to fall on that date in the TV's zone. */
function fast(doc: PrayerDoc, day: CivilDay): { fajr: number; maghrib: number } {
  const times = prayerDayTimes(doc, day, 0);
  expect(times).not.toBeNull();
  const fajr = minute(times!.fajr);
  const maghrib = minute(times!.maghrib);
  expect(civilDay(fajr - 1)).toEqual(day);
  expect(civilDay(maghrib)).toEqual(day);
  return { fajr, maghrib };
}

/** The TV's local midnight starting `day`, and its last millisecond. */
const startOf = (day: CivilDay): number => new Date(day.year, day.month - 1, day.day).getTime();
const endOf = (day: CivilDay): number => new Date(day.year, day.month - 1, day.day + 1).getTime() - 1;

const iftar = (due: number): RamadanCountdown => ({ kind: 'iftar', due });
const suhoor = (due: number): RamadanCountdown => ({ kind: 'suhoor', due });

describe('ramadanCountdown (RELAY step 69f1)', () => {
  it('needs a city: no settings, no countdown', () => {
    const { fajr } = fast(MAKKAH, MID_RAMADAN);
    expect(ramadanCountdown(null, fajr + HOUR, 0)).toBeNull();
  });

  it('shows nothing with the countdown switched off (step 69h), on a day it would show', () => {
    const { fajr, maghrib } = fast(MAKKAH, MID_RAMADAN);
    expect(ramadanCountdown(MAKKAH, fajr + HOUR, 0)).not.toBeNull();
    expect(ramadanCountdown(MAKKAH, maghrib + HOUR, 0)).not.toBeNull();
    const off: PrayerDoc = { ...MAKKAH, countdown: false };
    for (const now of [fajr - HOUR, fajr + HOUR, maghrib + HOUR]) expect(ramadanCountdown(off, now, 0)).toBeNull();
  });

  it('shows nothing outside Ramadan, at any hour', () => {
    const day = { year: 2026, month: 11, day: 30 };
    const { fajr, maghrib } = fast(MAKKAH, day);
    for (const now of [startOf(day), fajr - 1, fajr, fajr + HOUR, maghrib - 1, maghrib, maghrib + HOUR, endOf(day)]) expect(ramadanCountdown(MAKKAH, now, 0)).toBeNull();
  });

  it("on a fast day: Suhoor ends at the day's Fajr, then Iftar at its Maghrib, then Suhoor at the next day's Fajr", () => {
    const today = fast(MAKKAH, MID_RAMADAN);
    const tomorrow = fast(MAKKAH, NEXT_DAY);
    expect(ramadanCountdown(MAKKAH, startOf(MID_RAMADAN), 0)).toEqual(suhoor(today.fajr));
    expect(ramadanCountdown(MAKKAH, today.fajr - 1, 0)).toEqual(suhoor(today.fajr));
    expect(ramadanCountdown(MAKKAH, today.fajr, 0)).toEqual(iftar(today.maghrib));
    expect(ramadanCountdown(MAKKAH, today.fajr + 6 * HOUR, 0)).toEqual(iftar(today.maghrib));
    expect(ramadanCountdown(MAKKAH, today.maghrib - 1, 0)).toEqual(iftar(today.maghrib));
    expect(ramadanCountdown(MAKKAH, today.maghrib, 0)).toEqual(suhoor(tomorrow.fajr));
    expect(ramadanCountdown(MAKKAH, endOf(MID_RAMADAN), 0)).toEqual(suhoor(tomorrow.fajr));
  });

  it("the night's Suhoor crosses a month's end (28 February to 1 March)", () => {
    const today = fast(MAKKAH, { year: 2027, month: 2, day: 28 });
    const tomorrow = fast(MAKKAH, { year: 2027, month: 3, day: 1 });
    expect(ramadanCountdown(MAKKAH, today.maghrib + MIN, 0)).toEqual(suhoor(tomorrow.fajr));
  });

  it("the eve of 1 Ramadan: nothing until Maghrib, then the first Suhoor's end", () => {
    const eve = fast(MAKKAH, SHABAN_30);
    const first = fast(MAKKAH, RAMADAN_1);
    expect(ramadanCountdown(MAKKAH, startOf(SHABAN_30), 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.fajr - 1, 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.fajr + HOUR, 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.maghrib - 1, 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.maghrib, 0)).toEqual(suhoor(first.fajr));
    expect(ramadanCountdown(MAKKAH, startOf(RAMADAN_1), 0)).toEqual(suhoor(first.fajr));
    expect(ramadanCountdown(MAKKAH, first.fajr, 0)).toEqual(iftar(first.maghrib));
  });

  it("the last fast: Iftar, then nothing on Eid's eve and Eid", () => {
    const last = fast(MAKKAH, LAST_FAST);
    const eid = fast(MAKKAH, EID);
    expect(ramadanCountdown(MAKKAH, last.fajr - 1, 0)).toEqual(suhoor(last.fajr));
    expect(ramadanCountdown(MAKKAH, last.maghrib - 1, 0)).toEqual(iftar(last.maghrib));
    expect(ramadanCountdown(MAKKAH, last.maghrib, 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, endOf(LAST_FAST), 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eid.fajr - 1, 0)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eid.fajr + HOUR, 0)).toBeNull();
  });

  it("follows the viewer's minutes on Fajr and Maghrib (the prayer page's)", () => {
    const moved: PrayerDoc = { ...MAKKAH, adjust: { fajr: -5, maghrib: 3 } };
    const plain = fast(MAKKAH, MID_RAMADAN);
    const today = fast(moved, MID_RAMADAN);
    expect(today.fajr).toBe(plain.fajr - 5 * MIN);
    expect(today.maghrib).toBe(plain.maghrib + 3 * MIN);
    expect(ramadanCountdown(moved, today.fajr - 1, 0)).toEqual(suhoor(today.fajr));
    expect(ramadanCountdown(moved, plain.maghrib + MIN, 0)).toEqual(iftar(today.maghrib));
    expect(ramadanCountdown(moved, today.maghrib, 0)).toEqual(suhoor(fast(moved, NEXT_DAY).fajr));
  });

  it('counts to the minute the rows show: a time rounded up still counts until its minute', () => {
    const seconds = (ms: number): number => (ms % MIN) / 1000;
    /** Makkah moved east until `name`'s time is past the half minute (it rounds up). */
    const roundsUp = (name: 'fajr' | 'maghrib'): PrayerDoc => {
      for (let i = 0; i < 400; i += 1) {
        const doc: PrayerDoc = { ...MAKKAH, city: { ...MAKKAH.city, longitude: 39.8 + i * 0.001 } };
        const at = seconds(prayerDayTimes(doc, MID_RAMADAN, 0)![name]);
        if (at > 35 && at < 55) return doc;
      }
      throw new Error(`no longitude rounds ${name} up`);
    };
    const early = roundsUp('fajr');
    const raw = prayerDayTimes(early, MID_RAMADAN, 0)!;
    const { fajr } = fast(early, MID_RAMADAN);
    expect(fajr).toBeGreaterThan(raw.fajr);
    expect(fajr % MIN).toBe(0);
    expect(ramadanCountdown(early, raw.fajr + 1000, 0)).toEqual(suhoor(fajr));
    const late = roundsUp('maghrib');
    const rawLate = prayerDayTimes(late, MID_RAMADAN, 0)!;
    const { maghrib } = fast(late, MID_RAMADAN);
    expect(maghrib).toBeGreaterThan(rawLate.maghrib);
    expect(maghrib % MIN).toBe(0);
    expect(ramadanCountdown(late, rawLate.maghrib + 1000, 0)).toEqual(iftar(maghrib));
  });

  it("shows nothing where the maths can't give the day's times (polar night)", () => {
    const pole: PrayerDoc = { ...MAKKAH, city: { ...MAKKAH.city, latitude: 89.5, longitude: 0 }, method: 'mwl' };
    expect(prayerDayTimes(pole, MID_RAMADAN, 0)).toBeNull();
    expect(prayerDayTimes(pole, NEXT_DAY, 0)).toBeNull();
    for (const hour of [1, 12, 23]) expect(ramadanCountdown(pole, new Date(2027, 1, 22, hour).getTime(), 0)).toBeNull();
  });

  it("shows nothing on the eve of 1 Ramadan when that day's Maghrib can't be given", () => {
    const pole: PrayerDoc = { ...MAKKAH, city: { ...MAKKAH.city, latitude: 89.5, longitude: 0 }, method: 'mwl' };
    expect(prayerDayTimes(pole, SHABAN_30, 0)).toBeNull();
    expect(ramadanCountdown(pole, new Date(2027, 1, 7, 23).getTime(), 0)).toBeNull();
  });

  it("shows nothing after Maghrib when the next day has no times (polar night begins: 12 December 2032, Ramadan 1454, at 66.45° N)", () => {
    const far: PrayerDoc = { ...MAKKAH, city: { ...MAKKAH.city, latitude: 66.45, longitude: 18 }, method: 'mwl' };
    const day = { year: 2032, month: 12, day: 11 };
    const times = prayerDayTimes(far, day, 0);
    expect(times).not.toBeNull();
    expect(prayerDayTimes(far, { year: 2032, month: 12, day: 12 }, 0)).toBeNull();
    expect(ramadanCountdown(far, minute(times!.maghrib) - MIN, 0)).toEqual(iftar(minute(times!.maghrib)));
    expect(ramadanCountdown(far, new Date(2032, 11, 11, 23).getTime(), 0)).toBeNull();
  });
});

describe("ramadanCountdown: the viewer's Hijri adjust (RELAY step 69f2)", () => {
  it('with -1 the month starts and ends a day later: 8 February is the eve, 9 March the last fast', () => {
    const eve = fast(MAKKAH, RAMADAN_1);
    const first = fast(MAKKAH, { year: 2027, month: 2, day: 9 });
    expect(ramadanCountdown(MAKKAH, fast(MAKKAH, SHABAN_30).maghrib, -1)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.fajr - 1, -1)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.fajr + HOUR, -1)).toBeNull();
    expect(ramadanCountdown(MAKKAH, eve.maghrib, -1)).toEqual(suhoor(first.fajr));
    const last = fast(MAKKAH, LAST_FAST);
    const late = fast(MAKKAH, EID);
    expect(ramadanCountdown(MAKKAH, last.maghrib, -1)).toEqual(suhoor(late.fajr));
    expect(ramadanCountdown(MAKKAH, late.fajr + HOUR, -1)).toEqual(iftar(late.maghrib));
    expect(ramadanCountdown(MAKKAH, late.maghrib, -1)).toBeNull();
  });

  it('with +1 a day earlier: 7 February is the first fast, 7 March the last', () => {
    const before = fast(MAKKAH, { year: 2027, month: 2, day: 6 });
    const first = fast(MAKKAH, SHABAN_30);
    expect(ramadanCountdown(MAKKAH, before.maghrib - 1, 1)).toBeNull();
    expect(ramadanCountdown(MAKKAH, before.maghrib, 1)).toEqual(suhoor(first.fajr));
    expect(ramadanCountdown(MAKKAH, first.fajr + HOUR, 1)).toEqual(iftar(first.maghrib));
    const last = fast(MAKKAH, { year: 2027, month: 3, day: 7 });
    expect(ramadanCountdown(MAKKAH, last.fajr + HOUR, 1)).toEqual(iftar(last.maghrib));
    expect(ramadanCountdown(MAKKAH, last.maghrib, 1)).toBeNull();
    expect(ramadanCountdown(MAKKAH, fast(MAKKAH, LAST_FAST).fajr + HOUR, 1)).toBeNull();
  });
});

describe('countdownText (RELAY step 69f1)', () => {
  const en = appI18n('en-US', { isolate: false });
  const ar = appI18n('ar-SA', { isolate: false });
  const at = Date.UTC(2027, 1, 22, 15, 20);

  it('says the hours and minutes left, in each language', () => {
    expect(countdownText(en, iftar(at), at - (2 * HOUR + 14 * MIN))).toBe('Iftar in 2 h 14 min');
    expect(countdownText(en, suhoor(at), at - (10 * HOUR + 5 * MIN))).toBe('Suhoor ends in 10 h 5 min');
    expect(countdownText(ar, iftar(at), at - (2 * HOUR + 14 * MIN))).toBe('الإفطار بعد 2 س 14 د');
    expect(countdownText(ar, suhoor(at), at - (10 * HOUR + 5 * MIN))).toBe('الإمساك بعد 10 س 5 د');
  });

  it('says minutes alone under an hour', () => {
    expect(countdownText(en, iftar(at), at - 45 * MIN)).toBe('Iftar in 45 min');
    expect(countdownText(en, suhoor(at), at - 59 * MIN)).toBe('Suhoor ends in 59 min');
    expect(countdownText(ar, suhoor(at), at - 45 * MIN)).toBe('الإمساك بعد 45 د');
  });

  it('rounds the minutes left up: the clock shows the minute begun, so it never says 0', () => {
    expect(countdownText(en, iftar(at), at - 1)).toBe('Iftar in 1 min');
    expect(countdownText(en, iftar(at), at - (44 * MIN + 1))).toBe('Iftar in 45 min');
    expect(countdownText(en, iftar(at), at - (59 * MIN + 1))).toBe('Iftar in 1 h 0 min');
    expect(countdownText(en, iftar(at), at - 60 * MIN)).toBe('Iftar in 1 h 0 min');
    expect(countdownText(en, iftar(at), at - (60 * MIN + 1))).toBe('Iftar in 1 h 1 min');
  });
});
