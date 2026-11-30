import { describe, expect, it } from 'vitest';
import { PRAYER_METHODS, PRAYERS } from '@lablo/core';
import type { PrayerDoc } from './prayer';
import { PRAYER_ADJUST_MAX, PRAYER_LABEL_MAX, PRAYER_METHOD_NAMES, applyPrayer, prayerOf, samePrayer } from './prayer';

/** Makkah as the picker gives it (step 69e1). */
const MAKKAH: PrayerDoc = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
};

/** `MAKKAH` with `part` replacing its city's fields. */
const cityWith = (part: Record<string, unknown>): unknown => ({ ...MAKKAH, city: { ...MAKKAH.city, ...part } });

describe('prayerOf (RELAY step 69e1)', () => {
  it('reads none from a document without the field, or with no object in it', () => {
    expect(prayerOf({ v: 9 })).toBeNull();
    expect(prayerOf(null)).toBeNull();
    expect(prayerOf('x')).toBeNull();
    expect(prayerOf({ prayer: null })).toBeNull();
    expect(prayerOf({ prayer: 'Makkah' })).toBeNull();
  });

  it('reads the city and the method as stored, a copy with the defaults left out', () => {
    const read = prayerOf({ prayer: MAKKAH })!;
    expect(read).toEqual(MAKKAH);
    expect(read).not.toBe(MAKKAH);
    expect(read.city).not.toBe(MAKKAH.city);
    expect(read.city.label).not.toBe(MAKKAH.city.label);
    expect(Object.keys(read)).toEqual(['city', 'method']);
    expect(Object.keys(read.city)).toEqual(['id', 'label', 'country', 'latitude', 'longitude']);
  });

  it('keeps Hanafi, the far-north rule and the minutes, and only those', () => {
    const full = { ...MAKKAH, asr: 'hanafi', highLatitude: 'seventh', adjust: { fajr: 2, isha: -30, dhuhr: 30 } };
    expect(prayerOf({ prayer: full })).toEqual(full);
    expect(prayerOf({ prayer: { ...MAKKAH, highLatitude: 'angle' } })!.highLatitude).toBe('angle');
    // The defaults, or values the app doesn't know, read as the default: no field.
    for (const asr of ['shafii', 'maliki', 1, null]) expect('asr' in prayerOf({ prayer: { ...MAKKAH, asr } })!).toBe(false);
    for (const rule of ['middle', 'none', 7, null]) expect('highLatitude' in prayerOf({ prayer: { ...MAKKAH, highLatitude: rule } })!).toBe(false);
  });

  it('keeps each prayer’s whole minutes from -30 to +30, and leaves out a zero, a fraction, one past the ends or an unknown name', () => {
    const adjust = { fajr: 0, sunrise: -31, dhuhr: 31, asr: 1.5, maghrib: '2', isha: -1, jumuah: 5, toString: 3 };
    expect(prayerOf({ prayer: { ...MAKKAH, adjust } })!.adjust).toEqual({ isha: -1 });
    expect(prayerOf({ prayer: { ...MAKKAH, adjust: { fajr: PRAYER_ADJUST_MAX, sunrise: -PRAYER_ADJUST_MAX } } })!.adjust).toEqual({ fajr: 30, sunrise: -30 });
    // Nothing left: no field.
    expect('adjust' in prayerOf({ prayer: { ...MAKKAH, adjust: { fajr: 0 } } })!).toBe(false);
    expect('adjust' in prayerOf({ prayer: { ...MAKKAH, adjust: 'fajr' } })!).toBe(false);
    expect('adjust' in prayerOf({ prayer: { ...MAKKAH, adjust: null } })!).toBe(false);
    // Only its own fields: none inherited.
    expect('adjust' in prayerOf({ prayer: { ...MAKKAH, adjust: Object.create({ fajr: 5 }) as object } })!).toBe(false);
    // In the prayers' order, whatever the stored order.
    expect(Object.keys(prayerOf({ prayer: { ...MAKKAH, adjust: { isha: 1, fajr: 1 } } })!.adjust!)).toEqual(['fajr', 'isha']);
  });

  it('reads none for an unknown method', () => {
    for (const method of ['gulf', 'ISNA', '', 3, undefined]) expect(prayerOf({ prayer: { ...MAKKAH, method } })).toBeNull();
    for (const method of PRAYER_METHOD_NAMES) expect(prayerOf({ prayer: { ...MAKKAH, method } })!.method).toBe(method);
  });

  it('reads none for a city missing a part, or with a part out of range', () => {
    expect(prayerOf({ prayer: { method: 'mwl' } })).toBeNull();
    expect(prayerOf({ prayer: { ...MAKKAH, city: null } })).toBeNull();
    for (const id of [0, -5, 1.5, '104515', Number.MAX_SAFE_INTEGER + 2]) expect(prayerOf({ prayer: cityWith({ id }) })).toBeNull();
    for (const country of ['sa', 'SAU', 'S', '', 7]) expect(prayerOf({ prayer: cityWith({ country }) })).toBeNull();
    for (const latitude of [90.01, -90.01, Number.NaN, Infinity, '21.43']) expect(prayerOf({ prayer: cityWith({ latitude }) })).toBeNull();
    for (const longitude of [180.01, -180.01, Number.NaN, -Infinity, null]) expect(prayerOf({ prayer: cityWith({ longitude }) })).toBeNull();
    // The ends themselves are places.
    expect(prayerOf({ prayer: cityWith({ latitude: 90, longitude: -180 }) })).not.toBeNull();
    expect(prayerOf({ prayer: cityWith({ latitude: -90, longitude: 180 }) })).not.toBeNull();
  });

  it('reads none for a label missing a language, empty or too long', () => {
    const en = MAKKAH.city.label.en;
    const ar = MAKKAH.city.label.ar;
    for (const label of [null, 'Makkah', { en }, { ar }, { en: '', ar }, { en, ar: '' }, { en: 5, ar }, { en, ar: 'x'.repeat(PRAYER_LABEL_MAX + 1) }]) {
      expect(prayerOf({ prayer: cityWith({ label }) })).toBeNull();
    }
    expect(prayerOf({ prayer: cityWith({ label: { en: 'x'.repeat(PRAYER_LABEL_MAX), ar } }) })).not.toBeNull();
  });

  it('names the same methods as core, and every prayer of core', () => {
    expect(PRAYER_METHOD_NAMES.slice().sort()).toEqual(Object.keys(PRAYER_METHODS).sort());
    expect(Object.keys(prayerOf({ prayer: { ...MAKKAH, adjust: { fajr: 1, sunrise: 1, dhuhr: 1, asr: 1, maghrib: 1, isha: 1 } } })!.adjust!)).toEqual(PRAYERS);
  });
});

describe('samePrayer', () => {
  it('compares every part', () => {
    expect(samePrayer(null, null)).toBe(true);
    expect(samePrayer(MAKKAH, null)).toBe(false);
    expect(samePrayer(null, MAKKAH)).toBe(false);
    expect(samePrayer(MAKKAH, prayerOf({ prayer: MAKKAH }))).toBe(true);
    const other = (part: Partial<PrayerDoc>): PrayerDoc => ({ ...MAKKAH, ...part });
    const city = (part: Partial<PrayerDoc['city']>): PrayerDoc => ({ ...MAKKAH, city: { ...MAKKAH.city, ...part } });
    for (const changed of [
      other({ method: 'mwl' }),
      other({ asr: 'hanafi' }),
      other({ highLatitude: 'angle' }),
      other({ adjust: { fajr: 1 } }),
      city({ id: 1 }),
      city({ country: 'AE' }),
      city({ latitude: 21.44 }),
      city({ longitude: 39.84 }),
      city({ label: { en: 'Mecca, Saudi Arabia', ar: MAKKAH.city.label.ar } }),
      city({ label: { en: MAKKAH.city.label.en, ar: 'مكة المكرمة، السعودية' } }),
    ]) {
      expect(samePrayer(MAKKAH, changed)).toBe(false);
      expect(samePrayer(changed, MAKKAH)).toBe(false);
    }
    expect(samePrayer(other({ adjust: { fajr: 1 } }), other({ adjust: { fajr: 2 } }))).toBe(false);
    expect(samePrayer(other({ adjust: { fajr: 1 } }), other({ adjust: { isha: 1 } }))).toBe(false);
    expect(samePrayer(other({ adjust: { fajr: 1, isha: 2 } }), other({ adjust: { isha: 2, fajr: 1 } }))).toBe(true);
  });
});

describe('applyPrayer', () => {
  it('stores new settings as read back, and nothing when they are the stored ones', () => {
    expect(applyPrayer({}, MAKKAH)).toEqual(MAKKAH);
    expect(applyPrayer({ prayer: MAKKAH }, { ...MAKKAH })).toBeUndefined();
    const hanafi = applyPrayer({ prayer: MAKKAH }, { ...MAKKAH, asr: 'hanafi', adjust: { fajr: 0, isha: 3 } });
    expect(hanafi).toEqual({ ...MAKKAH, asr: 'hanafi', adjust: { isha: 3 } });
  });

  it('takes the field out with null, and writes nothing when there was none', () => {
    expect(applyPrayer({ prayer: MAKKAH }, null)).toBeNull();
    expect(applyPrayer({}, null)).toBeUndefined();
    // A stored field that reads as none is taken out too.
    expect(applyPrayer({ prayer: { method: 'gulf' } }, null)).toBeNull();
  });

  it('writes nothing for settings that read as none', () => {
    expect(applyPrayer({}, { ...MAKKAH, method: 'gulf' } as unknown as PrayerDoc)).toBeUndefined();
    expect(applyPrayer({ prayer: MAKKAH }, cityWith({ latitude: 95 }) as PrayerDoc)).toBeUndefined();
  });
});
