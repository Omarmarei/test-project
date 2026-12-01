import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { AR } from '../i18n/ar';
import { ENGLISH } from '../i18n/english';
import { HIJRI_MONTHS, hijriText, hijriToday, shownHijri } from './hijri-date';

/**
 * The Hijri date beside the clock (RELAY step 69f2): today's Umm al-Qura date on the TV's local
 * date, with the viewer's adjust, while the option is on. Ramadan 1448: 8 February to 8 March 2027.
 */

/** Noon on a day of the TV's clock. */
const noon = (year: number, month: number, day: number): number => new Date(year, month - 1, day, 12).getTime();

describe('hijriToday and shownHijri (RELAY step 69f2)', () => {
  it("is the table's date of the TV's local date", () => {
    expect(hijriToday({}, noon(2027, 2, 22))).toEqual({ year: 1448, month: 9, day: 15 });
    expect(hijriToday({}, noon(2027, 2, 7))).toEqual({ year: 1448, month: 8, day: 30 });
    expect(hijriToday({}, noon(2026, 12, 9))).toEqual({ year: 1448, month: 6, day: 29 });
  });

  it('changes at the local midnight, not at sunset', () => {
    expect(hijriToday({}, new Date(2027, 1, 7, 23, 59, 59, 999).getTime())).toEqual({ year: 1448, month: 8, day: 30 });
    expect(hijriToday({}, new Date(2027, 1, 8, 0, 0).getTime())).toEqual({ year: 1448, month: 9, day: 1 });
  });

  it('moves by the adjust: a day back with -1, a day on with +1', () => {
    expect(hijriToday({ adjust: -1 }, noon(2027, 2, 8))).toEqual({ year: 1448, month: 8, day: 30 });
    expect(hijriToday({ adjust: 1 }, noon(2027, 2, 7))).toEqual({ year: 1448, month: 9, day: 1 });
    expect(hijriToday({ adjust: 1 }, noon(2027, 2, 22))).toEqual({ year: 1448, month: 9, day: 16 });
  });

  it('is none outside the table (a TV whose clock is not set yet)', () => {
    expect(hijriToday({}, 0)).toBeNull();
    expect(hijriToday({}, noon(2100, 1, 1))).toBeNull();
  });

  it('is shown only while the option is on', () => {
    expect(shownHijri({}, noon(2027, 2, 22))).toBeNull();
    expect(shownHijri({ adjust: 1 }, noon(2027, 2, 22))).toBeNull();
    expect(shownHijri({ show: true }, noon(2027, 2, 22))).toEqual({ year: 1448, month: 9, day: 15 });
    expect(shownHijri({ show: true, adjust: -1 }, noon(2027, 2, 22))).toEqual({ year: 1448, month: 9, day: 14 });
    expect(shownHijri({ show: true }, 0)).toBeNull();
  });
});

describe('hijriText (RELAY step 69f2)', () => {
  const en = appI18n('en-US', { isolate: false });
  const ar = appI18n('ar-SA', { isolate: false });

  it('says the day, the month and the year, the year with no thousands separator', () => {
    expect(hijriText(en, { year: 1448, month: 9, day: 14 })).toBe('14 Ramadan 1448');
    expect(hijriText(ar, { year: 1448, month: 9, day: 14 })).toBe('14 رمضان 1448');
    expect(hijriText(en, { year: 1448, month: 6, day: 29 })).toBe('29 Jumada al-Akhirah 1448');
    expect(hijriText(ar, { year: 1448, month: 6, day: 29 })).toBe('29 جمادى الآخرة 1448');
    expect(hijriText(en, { year: 1449, month: 1, day: 1 })).toBe('1 Muharram 1449');
  });

  it('names every month, Muharram first, in each language', () => {
    expect(HIJRI_MONTHS).toEqual(['hijri.m1', 'hijri.m2', 'hijri.m3', 'hijri.m4', 'hijri.m5', 'hijri.m6', 'hijri.m7', 'hijri.m8', 'hijri.m9', 'hijri.m10', 'hijri.m11', 'hijri.m12']);
    const english = ['Muharram', 'Safar', "Rabi' al-Awwal", "Rabi' al-Thani", 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah'];
    const arabic = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
    for (let month = 1; month <= 12; month += 1) {
      expect(hijriText(en, { year: 1448, month, day: 2 })).toBe(`2 ${english[month - 1]} 1448`);
      expect(hijriText(ar, { year: 1448, month, day: 2 })).toBe(`2 ${arabic[month - 1]} 1448`);
      expect(ENGLISH[HIJRI_MONTHS[month - 1]!]).toContain(english[month - 1]);
      expect(AR[HIJRI_MONTHS[month - 1]!]).toContain(arabic[month - 1]);
    }
  });

  it("writes the day and the year in the locale's digits", () => {
    const arab = appI18n({ ...ar.locale, digits: 'arab' }, { isolate: false });
    const four = String.fromCharCode(0x0664);
    const one = String.fromCharCode(0x0661);
    const eight = String.fromCharCode(0x0668);
    expect(hijriText(arab, { year: 1448, month: 9, day: 14 })).toBe(`${one}${four} رمضان ${one}${four}${four}${eight}`);
  });
});
