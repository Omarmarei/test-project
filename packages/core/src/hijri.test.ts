/**
 * The Umm al-Qura Hijri date (RELAY step 69b).
 *
 * **Where the table comes from.** `hijri.ts`'s month bits were generated once from Node 24's ICU
 * (`islamic-umalqura`), which agrees with every principal day below, by this script:
 *
 *   const DAY = 86_400_000;
 *   const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
 *   const hijri = (n) => { const p = {}; for (const x of f.formatToParts(n * DAY)) p[x.type] = Number(x.value); return p; };
 *   const lengths = new Map();
 *   let n = Date.UTC(2018, 8, 11) / DAY; // 1 Muharram 1440
 *   for (;;) { const h = hijri(n); if (h.year > 1500) break; const k = h.year * 100 + h.month; lengths.set(k, Math.max(lengths.get(k) ?? 0, h.day)); n++; }
 *   let table = '';
 *   for (let y = 1440; y <= 1500; y++) { let bits = 0; for (let m = 1; m <= 12; m++) if (lengths.get(y * 100 + m) === 30) bits |= 1 << (m - 1); table += bits.toString(16).padStart(3, '0'); }
 *
 * **Oracles.**
 * - R.H. van Gent's "The Principal Islamic Days of Observance according to the Umm al-Qura
 *   Calendar" (Utrecht University, webspace.science.uu.nl/~gent0113/islam/ummalqura_principal.htm,
 *   read 2026-11-30): 1 Ramadan, 1 Shawwal and 10 Dhu al-Hijja of 1440–1450 AH. Dates are facts,
 *   pinned below as literals; they always run.
 * - Node's ICU, every day and every month of the table, **only behind a behaviour gate** (ICU
 *   answers two pinned sentinel days as the table does): CI's Node and this PC's may carry different
 *   ICU data, and the TVs never use `Intl` for this.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CivilDay } from './prayer-times';
import type { HijriAdjust, HijriDate } from './hijri';
import { HIJRI_FIRST_YEAR, HIJRI_LAST_YEAR, civilFromHijri, hijriFromCivil, hijriMonthLength } from './hijri';

const DAY = 86_400_000;
/** 1 Muharram 1440 and 30 Dhu al-Hijja 1500 as days since 1970-01-01. */
const FIRST = 17_785;
const LAST = 39_401;
const ADJUSTS: HijriAdjust[] = [-1, 0, 1];

function civil(date: string): CivilDay {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

function dayNumber(day: CivilDay): number {
  return Date.UTC(day.year, day.month - 1, day.day) / DAY;
}

function civilOf(n: number): CivilDay {
  const date = new Date(n * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function hijri(text: string): HijriDate {
  const [year, month, day] = text.split('/').map(Number) as [number, number, number];
  return { year, month, day };
}

describe('the table', () => {
  it('runs from 1440 to 1500 AH', () => {
    expect(HIJRI_FIRST_YEAR).toBe(1440);
    expect(HIJRI_LAST_YEAR).toBe(1500);
  });

  it('starts on 1 Muharram 1440 (11 September 2018) and ends on 30 Dhu al-Hijja 1500 (16 November 2077)', () => {
    expect(hijriFromCivil(civil('2018-09-11'))).toEqual(hijri('1440/1/1'));
    expect(hijriFromCivil(civil('2077-11-16'))).toEqual(hijri('1500/12/30'));
    expect(civilFromHijri(hijri('1440/1/1'))).toEqual(civil('2018-09-11'));
    expect(civilFromHijri(hijri('1500/12/30'))).toEqual(civil('2077-11-16'));
  });

  it('answers null on either side of it', () => {
    expect(hijriFromCivil(civil('2018-09-10'))).toBeNull();
    expect(hijriFromCivil(civil('2077-11-17'))).toBeNull();
    expect(hijriFromCivil(civil('1990-01-01'))).toBeNull();
    expect(hijriFromCivil(civil('2100-01-01'))).toBeNull();
    expect(civilFromHijri(hijri('1439/12/29'))).toBeNull();
    expect(civilFromHijri(hijri('1501/1/1'))).toBeNull();
    expect(hijriMonthLength(1439, 12)).toBeNull();
    expect(hijriMonthLength(1501, 1)).toBeNull();
  });

  it("pins the month lengths of the first year, two middle years and the last (ICU's, read once)", () => {
    const year = (y: number) => Array.from({ length: 12 }, (_, i) => hijriMonthLength(y, i + 1));
    expect(year(1440)).toEqual([29, 30, 29, 30, 30, 30, 29, 30, 29, 30, 29, 29]);
    expect(year(1447)).toEqual([30, 29, 30, 30, 30, 29, 30, 29, 30, 29, 30, 29]);
    expect(year(1448)).toEqual([29, 30, 29, 30, 30, 29, 30, 30, 29, 30, 29, 30]);
    expect(year(1500)).toEqual([29, 30, 29, 30, 29, 29, 30, 29, 30, 29, 30, 30]);
  });

  it('pins the days around month and year ends', () => {
    const cases: Array<[string, string]> = [
      ['2018-10-09', '1440/1/29'],
      ['2018-10-10', '1440/2/1'],
      ['2024-07-06', '1445/12/30'],
      ['2024-07-07', '1446/1/1'],
      ['2025-06-25', '1446/12/29'],
      ['2025-06-26', '1447/1/1'],
      ['2026-02-17', '1447/8/29'],
      ['2026-03-19', '1447/9/30'],
      ['2026-06-16', '1448/1/1'],
      ['2026-11-30', '1448/6/20'],
      ['2027-06-16', '1449/1/11'],
      ['2076-11-28', '1500/1/1'],
      ['2077-10-17', '1500/11/30'],
      ['2077-10-18', '1500/12/1'],
    ];
    for (const [date, h] of cases) {
      expect(hijriFromCivil(civil(date)), date).toEqual(hijri(h));
      expect(civilFromHijri(hijri(h)), h).toEqual(civil(date));
    }
  });
});

describe("van Gent's principal days, 1440–1450 AH", () => {
  // year, 1 Ramadan, 1 Shawwal (Eid al-Fitr), 10 Dhu al-Hijja (Eid al-Adha)
  const PRINCIPAL: Array<[number, string, string, string]> = [
    [1440, '2019-05-06', '2019-06-04', '2019-08-11'],
    [1441, '2020-04-24', '2020-05-24', '2020-07-31'],
    [1442, '2021-04-13', '2021-05-13', '2021-07-20'],
    [1443, '2022-04-02', '2022-05-02', '2022-07-09'],
    [1444, '2023-03-23', '2023-04-21', '2023-06-28'],
    [1445, '2024-03-11', '2024-04-10', '2024-06-16'],
    [1446, '2025-03-01', '2025-03-30', '2025-06-06'],
    [1447, '2026-02-18', '2026-03-20', '2026-05-27'],
    [1448, '2027-02-08', '2027-03-09', '2027-05-16'],
    [1449, '2028-01-28', '2028-02-26', '2028-05-05'],
    [1450, '2029-01-16', '2029-02-14', '2029-04-24'],
  ];

  it.each(PRINCIPAL)('%i: Ramadan %s, Eid al-Fitr %s, Eid al-Adha %s', (year, ramadan, fitr, adha) => {
    expect(hijriFromCivil(civil(ramadan))).toEqual({ year, month: 9, day: 1 });
    expect(hijriFromCivil(civil(fitr))).toEqual({ year, month: 10, day: 1 });
    expect(hijriFromCivil(civil(adha))).toEqual({ year, month: 12, day: 10 });
    expect(civilFromHijri({ year, month: 9, day: 1 })).toEqual(civil(ramadan));
    expect(civilFromHijri({ year, month: 10, day: 1 })).toEqual(civil(fitr));
    expect(civilFromHijri({ year, month: 12, day: 10 })).toEqual(civil(adha));
  });
});

describe('the adjust', () => {
  it('moves the Hijri date by a day: a month started a day later (−1) or earlier (+1)', () => {
    expect(hijriFromCivil(civil('2026-02-18'), -1)).toEqual(hijri('1447/8/29'));
    expect(hijriFromCivil(civil('2026-02-19'), -1)).toEqual(hijri('1447/9/1'));
    expect(hijriFromCivil(civil('2026-02-17'), 1)).toEqual(hijri('1447/9/1'));
    expect(hijriFromCivil(civil('2026-02-18'), 1)).toEqual(hijri('1447/9/2'));
    expect(hijriFromCivil(civil('2026-02-18'), 0)).toEqual(hijri('1447/9/1'));
  });

  it('carries across a year end both ways', () => {
    expect(hijriFromCivil(civil('2026-06-16'), -1)).toEqual(hijri('1447/12/29'));
    expect(hijriFromCivil(civil('2026-06-15'), 1)).toEqual(hijri('1448/1/1'));
    expect(hijriFromCivil(civil('2024-07-07'), -1)).toEqual(hijri('1445/12/30'));
    expect(hijriFromCivil(civil('2024-07-06'), 1)).toEqual(hijri('1446/1/1'));
  });

  it('gives the civil day for a Hijri date the other way round', () => {
    expect(civilFromHijri(hijri('1447/9/1'), -1)).toEqual(civil('2026-02-19'));
    expect(civilFromHijri(hijri('1447/9/1'), 1)).toEqual(civil('2026-02-17'));
    expect(civilFromHijri(hijri('1448/1/1'), 1)).toEqual(civil('2026-06-15'));
    expect(civilFromHijri(hijri('1448/1/1'), -1)).toEqual(civil('2026-06-17'));
  });

  it('reaches a day past either end of the civil range, and no Hijri date past the table', () => {
    expect(hijriFromCivil(civil('2018-09-10'), 1)).toEqual(hijri('1440/1/1'));
    expect(hijriFromCivil(civil('2018-09-11'), -1)).toBeNull();
    expect(hijriFromCivil(civil('2077-11-17'), -1)).toEqual(hijri('1500/12/30'));
    expect(hijriFromCivil(civil('2077-11-16'), 1)).toBeNull();
    expect(civilFromHijri(hijri('1440/1/1'), 1)).toEqual(civil('2018-09-10'));
    expect(civilFromHijri(hijri('1500/12/30'), -1)).toEqual(civil('2077-11-17'));
  });

  it('answers null for an adjust other than −1, 0 or +1', () => {
    for (const adjust of [2, -2, 0.5, Number.NaN]) {
      expect(hijriFromCivil(civil('2026-02-18'), adjust as HijriAdjust), String(adjust)).toBeNull();
      expect(civilFromHijri(hijri('1447/9/1'), adjust as HijriAdjust), String(adjust)).toBeNull();
    }
  });
});

describe('inputs', () => {
  it('rolls a civil day past the month end over, as Date.UTC and prayerTimes do', () => {
    expect(hijriFromCivil({ year: 2026, month: 2, day: 31 })).toEqual(hijriFromCivil(civil('2026-03-03')));
    expect(hijriFromCivil({ year: 2026, month: 13, day: 1 })).toEqual(hijriFromCivil(civil('2027-01-01')));
  });

  it('answers null for a civil day that is not a number', () => {
    expect(hijriFromCivil({ year: Number.NaN, month: 1, day: 1 })).toBeNull();
    expect(hijriFromCivil({ year: 2026, month: 1, day: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('answers null for a Hijri date that is not in the table', () => {
    for (const h of ['1447/0/1', '1447/13/1', '1447/1/0', '1447/2/30', '1447/1/31', '1447/1/-1']) {
      expect(civilFromHijri(hijri(h)), h).toBeNull();
    }
    expect(civilFromHijri({ year: 1447.5, month: 1, day: 1 })).toBeNull();
    expect(civilFromHijri({ year: 1447, month: 1.5, day: 1 })).toBeNull();
    expect(civilFromHijri({ year: 1447, month: 1, day: 1.5 })).toBeNull();
    expect(civilFromHijri({ year: Number.NaN, month: 1, day: 1 })).toBeNull();
    // the month's last day is in the table; the 30th of a 29-day month is not
    expect(civilFromHijri(hijri('1447/1/30'))).toEqual(civil('2025-07-25'));
    expect(civilFromHijri(hijri('1447/2/29'))).toEqual(civil('2025-08-23'));
  });

  it('answers null for a month length outside the table or the year', () => {
    expect(hijriMonthLength(1447, 0)).toBeNull();
    expect(hijriMonthLength(1447, 13)).toBeNull();
    expect(hijriMonthLength(1447, 1.5)).toBeNull();
    expect(hijriMonthLength(1447.5, 1)).toBeNull();
    expect(hijriMonthLength(Number.NaN, 1)).toBeNull();
  });
});

describe('properties', () => {
  const inRange = fc.integer({ min: FIRST - 2, max: LAST + 2 });
  const adjust = fc.constantFrom<HijriAdjust>(...ADJUSTS);

  it('a civil day goes to a Hijri date and back, inside the table with any adjust', () => {
    fc.assert(
      fc.property(inRange, adjust, (n, a) => {
        const h = hijriFromCivil(civilOf(n), a);
        const inside = n + a >= FIRST && n + a <= LAST;
        expect(h !== null).toBe(inside);
        if (h !== null) expect(civilFromHijri(h, a)).toEqual(civilOf(n));
      }),
      { numRuns: 2000 },
    );
  });

  it('each next day is the next Hijri date', () => {
    fc.assert(
      fc.property(fc.integer({ min: FIRST, max: LAST - 1 }), (n) => {
        const today = hijriFromCivil(civilOf(n));
        const tomorrow = hijriFromCivil(civilOf(n + 1));
        if (today === null || tomorrow === null) throw new Error(`no date at ${n}`);
        if (tomorrow.day === 1) {
          expect(today.day).toBe(hijriMonthLength(today.year, today.month));
          expect(tomorrow.month).toBe(today.month === 12 ? 1 : today.month + 1);
          expect(tomorrow.year).toBe(today.month === 12 ? today.year + 1 : today.year);
        } else {
          expect(tomorrow).toEqual({ ...today, day: today.day + 1 });
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('every month has 29 or 30 days and every year 354 or 355, ending where the next begins', () => {
    for (let year = HIJRI_FIRST_YEAR; year <= HIJRI_LAST_YEAR; year++) {
      let days = 0;
      for (let month = 1; month <= 12; month++) {
        const length = hijriMonthLength(year, month);
        expect([29, 30], `${year}/${month}`).toContain(length);
        days += length ?? 0;
        const first = civilFromHijri({ year, month, day: 1 });
        const last = civilFromHijri({ year, month, day: length ?? 0 });
        if (first === null || last === null) throw new Error(`${year}/${month}`);
        expect(dayNumber(last) - dayNumber(first) + 1).toBe(length);
      }
      expect([354, 355], String(year)).toContain(days);
      const start = civilFromHijri({ year, month: 1, day: 1 });
      const next = year < HIJRI_LAST_YEAR ? civilFromHijri({ year: year + 1, month: 1, day: 1 }) : civilOf(LAST + 1);
      if (start === null || next === null) throw new Error(String(year));
      expect(dayNumber(next) - dayNumber(start), String(year)).toBe(days);
    }
  });
});

// ICU, only where it answers the sentinels as the table does (see the header).
const icu = ((): Intl.DateTimeFormat | null => {
  try {
    const format = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
    return format.resolvedOptions().calendar === 'islamic-umalqura' ? format : null;
  } catch {
    return null;
  }
})();

function icuHijri(n: number): HijriDate | null {
  if (icu === null) return null;
  const parts: Record<string, number> = {};
  for (const part of icu.formatToParts(n * DAY)) parts[part.type] = Number(part.value);
  return { year: parts.year ?? Number.NaN, month: parts.month ?? Number.NaN, day: parts.day ?? Number.NaN };
}

const sentinels: Array<[string, string]> = [
  ['2026-02-18', '1447/9/1'],
  ['2077-11-16', '1500/12/30'],
];
const icuAgrees = sentinels.every(([date, h]) => JSON.stringify(icuHijri(dayNumber(civil(date)))) === JSON.stringify(hijri(h)));

describe.runIf(icuAgrees)("against Node's ICU (behind the gate)", () => {
  it('every day of 1440–1500 AH', () => {
    let wrong = 0;
    for (let n = FIRST; n <= LAST; n++) {
      const expected = icuHijri(n);
      const got = hijriFromCivil(civilOf(n));
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        wrong++;
        if (wrong < 5) expect(got, JSON.stringify(civilOf(n))).toEqual(expected);
      }
    }
    expect(wrong).toBe(0);
  });

  it('ICU starts 1439 and 1501 just outside the table', () => {
    expect(icuHijri(FIRST - 1)?.year).toBe(1439);
    expect(icuHijri(LAST + 1)).toEqual(hijri('1501/1/1'));
  });
});
