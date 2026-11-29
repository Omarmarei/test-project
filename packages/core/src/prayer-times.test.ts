import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import computed from '../test/prayer/adhan-js-computed.json';
import doha from '../test/prayer/doha-qatar.json';
import dubai from '../test/prayer/dubai-dubai.json';
import kuwait from '../test/prayer/kuwait-city-kuwait.json';
import makkah from '../test/prayer/makkah-umm-al-qura.json';
import type { CivilDay, HighLatitudeRule, Prayer, PrayerMethod, PrayerOptions, PrayerPlace, PrayerTimes } from './prayer-times';
import { PRAYERS, PRAYER_METHODS, SUNRISE_ANGLE, julianDay, prayerTimes, sunPosition } from './prayer-times';

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const DEG = Math.PI / 180;

const METHODS = Object.keys(PRAYER_METHODS) as PrayerMethod[];
const RULES: HighLatitudeRule[] = ['middle', 'seventh', 'angle'];

function times(day: CivilDay, place: PrayerPlace, options: PrayerOptions): PrayerTimes {
  const answer = prayerTimes(day, place, options);
  if (answer === null) throw new Error(`no times for ${JSON.stringify({ day, place, options })}`);
  return answer;
}

function civil(date: string): CivilDay {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

/** "5:38 AM" on a date in an IANA zone, as UTC epoch ms (Node's full ICU; tests only). */
function zonedMs(date: string, clock: string, zone: string): number {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(clock);
  if (m === null) throw new Error(`bad clock ${clock}`);
  const hour = (Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0);
  const { year, month, day } = civil(date);
  const wall = Date.UTC(year, month - 1, day, hour, Number(m[2]));
  const parts: Record<string, string> = {};
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  for (const part of format.formatToParts(wall)) parts[part.type] = part.value;
  const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute));
  // The zones here keep one offset all year (no daylight saving), so one step is exact.
  return wall - (shown - wall);
}

/** The sun's altitude in degrees at an instant, by the module's own sun (for the definitions). */
function altitudeAt(ms: number, place: PrayerPlace): number {
  const sun = sunPosition(ms / DAY + 2440587.5);
  const hours = (((ms % DAY) + DAY) % DAY) / HOUR;
  const hourAngle = 15 * (hours - 12 + place.longitude / 15 + sun.equation);
  const lat = place.latitude * DEG;
  const dec = sun.declination * DEG;
  return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hourAngle * DEG)) / DEG;
}

interface PublishedFile {
  params: { latitude: number; longitude: number; timezone: string; method: string; madhab: string };
  source: string[];
  variance?: number;
  times: Array<Record<'date' | Prayer, string>>;
}

describe('prayerTimes against published tables (adhan-js data)', () => {
  const files: Array<[string, PrayerMethod, PublishedFile]> = [
    ['Makkah, Umm al-Qura', 'ummAlQura', makkah],
    ['Dubai, Dubai', 'dubai', dubai],
    ['Kuwait City, Kuwait', 'kuwait', kuwait],
    ['Doha, Qatar', 'qatar', doha],
  ];
  for (const [name, method, file] of files) {
    it(`${name}: within the table's own tolerance plus a minute`, () => {
      expect(file.params.madhab).toBe('Shafi');
      expect(file.times.length).toBeGreaterThanOrEqual(12);
      const allowed = ((file.variance ?? 0) + 1) * MINUTE;
      const place = { latitude: file.params.latitude, longitude: file.params.longitude };
      for (const row of file.times) {
        const got = times(civil(row.date), place, { method });
        for (const prayer of PRAYERS) {
          const want = zonedMs(row.date, row[prayer], file.params.timezone);
          expect(Math.abs(got[prayer] - want), `${row.date} ${prayer}`).toBeLessThanOrEqual(allowed);
        }
      }
    });
  }

  it('reads a zone offset from the table the way the files mean it', () => {
    expect(zonedMs('2016-01-05', '5:38 AM', 'Asia/Riyadh')).toBe(Date.UTC(2016, 0, 5, 2, 38));
    expect(zonedMs('2016-01-05', '12:26 PM', 'Asia/Riyadh')).toBe(Date.UTC(2016, 0, 5, 9, 26));
    expect(zonedMs('2016-01-05', '12:05 AM', 'Asia/Dubai')).toBe(Date.UTC(2016, 0, 4, 20, 5));
  });
});

describe('prayerTimes against adhan-js 4.4.6 (another implementation)', () => {
  // adhan-js reads Asr's noon shadow from the declination at 0h UT, Lablo at Dhuhr: up to two
  // minutes apart at 60° N. The other times agree within seconds.
  const ASR_SLACK = 2.5 * MINUTE;
  const SLACK = 0.5 * MINUTE;
  // London on 15 July 2026 sits on the edge of 17° twilight: the sun reaches 17° below the
  // horizon just before midnight by Lablo's sun, never by adhan-js's (which then takes the middle
  // of the night). Checked on its own below.
  const EDGE = 'London middle 2026-07-15 isha';

  for (const c of computed.cases) {
    const label = `${c.place} ${c.method} ${c.asr} ${c.highLatitude}`;
    it(label, () => {
      for (const row of c.times) {
        const got = times(civil(row.date), c, { method: c.method as PrayerMethod, asr: c.asr as 'shafii' | 'hanafi', highLatitude: c.highLatitude as HighLatitudeRule });
        for (const prayer of PRAYERS) {
          if (`${c.place} ${c.highLatitude} ${row.date} ${prayer}` === EDGE) continue;
          const slack = prayer === 'asr' ? ASR_SLACK : SLACK;
          expect(Math.abs(got[prayer] - Date.parse(row[prayer])), `${row.date} ${prayer}`).toBeLessThanOrEqual(slack);
        }
      }
    });
  }

  it('London, 15 July 2026: Isha by the angle, just before the middle of the night', () => {
    const london = { latitude: 51.5074, longitude: -0.1278 };
    const got = times({ year: 2026, month: 7, day: 15 }, london, { method: 'mwl' });
    expect(altitudeAt(got.isha, london)).toBeCloseTo(-17, 1);
    const next = times({ year: 2026, month: 7, day: 16 }, london, { method: 'mwl' });
    const middle = got.maghrib + (next.sunrise - got.maghrib) / 2;
    expect(got.isha).toBeLessThan(middle);
    expect(middle - got.isha).toBeLessThan(20 * MINUTE);
  });

  it('covers every method without a published table, both schools and every rule', () => {
    const cases = computed.cases;
    expect(new Set(cases.map((c) => c.method))).toEqual(new Set(['mwl', 'isna', 'egypt', 'karachi']));
    expect(new Set(cases.map((c) => c.asr))).toEqual(new Set(['shafii', 'hanafi']));
    expect(new Set(cases.map((c) => c.highLatitude))).toEqual(new Set(RULES));
  });
});

describe('the sun', () => {
  it('julianDay matches known days', () => {
    expect(julianDay(2000, 1, 1)).toBe(2451544.5);
    expect(julianDay(1987, 1, 27)).toBe(2446822.5);
    expect(julianDay(1988, 6, 19)).toBe(2447331.5);
    expect(julianDay(1900, 1, 1)).toBe(2415020.5);
    expect(julianDay(2100, 3, 1)).toBe(2488128.5);
  });

  it('julianDay is the Unix day plus 2440587.5 for any Gregorian date', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1901, max: 2199 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 28 }), (year, month, day) => {
        expect(julianDay(year, month, day)).toBe(Date.UTC(year, month - 1, day) / DAY + 2440587.5);
      }),
    );
  });

  it('declination at the solstices and equinoxes', () => {
    expect(sunPosition(julianDay(2026, 6, 21) + 0.35).declination).toBeCloseTo(23.44, 1);
    expect(sunPosition(julianDay(2026, 12, 21) + 0.85).declination).toBeCloseTo(-23.44, 1);
    expect(Math.abs(sunPosition(julianDay(2026, 3, 20) + 0.6).declination)).toBeLessThan(0.05);
    expect(Math.abs(sunPosition(julianDay(2026, 9, 23) + 0.0).declination)).toBeLessThan(0.05);
  });

  it('the equation of time: about +16.4 minutes early in November, about -14.2 in February', () => {
    expect(sunPosition(julianDay(2026, 11, 3) + 0.5).equation * 60).toBeCloseTo(16.4, 0);
    expect(sunPosition(julianDay(2026, 2, 11) + 0.5).equation * 60).toBeCloseTo(-14.2, 0);
    fc.assert(
      fc.property(fc.double({ min: 2415020, max: 2488128, noNaN: true }), (jd) => {
        expect(Math.abs(sunPosition(jd).equation)).toBeLessThan(0.3);
      }),
    );
  });
});

describe('prayerTimes: the definitions', () => {
  // Kuwait's method has no minutes of its own, so its times are the bare sun times.
  const kuwaitCity = { latitude: 29.3759, longitude: 47.9774 };
  const days: CivilDay[] = [
    { year: 2026, month: 1, day: 10 },
    { year: 2026, month: 4, day: 2 },
    { year: 2026, month: 6, day: 21 },
    { year: 2026, month: 9, day: 30 },
  ];

  it('sunrise and Maghrib at the sun 0.833° down, Fajr at 18°, Isha at 17.5°', () => {
    expect(SUNRISE_ANGLE).toBe(0.833);
    for (const day of days) {
      const got = times(day, kuwaitCity, { method: 'kuwait' });
      expect(altitudeAt(got.sunrise, kuwaitCity)).toBeCloseTo(-SUNRISE_ANGLE, 2);
      expect(altitudeAt(got.maghrib, kuwaitCity)).toBeCloseTo(-SUNRISE_ANGLE, 2);
      expect(altitudeAt(got.fajr, kuwaitCity)).toBeCloseTo(-18, 2);
      expect(altitudeAt(got.isha, kuwaitCity)).toBeCloseTo(-17.5, 2);
      // The altitude falls after Maghrib and rises before sunrise.
      expect(altitudeAt(got.maghrib + MINUTE, kuwaitCity)).toBeLessThan(-SUNRISE_ANGLE);
      expect(altitudeAt(got.sunrise - MINUTE, kuwaitCity)).toBeLessThan(-SUNRISE_ANGLE);
    }
  });

  it('Dhuhr at the transit: the sun highest', () => {
    for (const day of days) {
      const got = times(day, kuwaitCity, { method: 'kuwait' });
      const top = altitudeAt(got.dhuhr, kuwaitCity);
      expect(altitudeAt(got.dhuhr - 2 * MINUTE, kuwaitCity)).toBeLessThan(top);
      expect(altitudeAt(got.dhuhr + 2 * MINUTE, kuwaitCity)).toBeLessThan(top);
    }
  });

  it("Asr: the shadow is the noon shadow plus one height (Shafi'i) or two (Hanafi)", () => {
    const cot = (degrees: number): number => 1 / Math.tan(degrees * DEG);
    for (const place of [kuwaitCity, { latitude: 51.5, longitude: -0.12 }, { latitude: -33.87, longitude: 151.21 }]) {
      for (const day of days) {
        for (const [asr, factor] of [['shafii', 1], ['hanafi', 2]] as const) {
          const got = times(day, place, { method: 'kuwait', asr });
          const noon = altitudeAt(got.dhuhr, place);
          expect(cot(altitudeAt(got.asr, place)) - cot(noon)).toBeCloseTo(factor, 2);
        }
      }
    }
  });

  it("Hanafi's Asr comes well after Shafi'i's; the default is Shafi'i", () => {
    const karachi = { latitude: 24.86, longitude: 67.0 };
    for (const day of days) {
      const shafii = times(day, karachi, { method: 'karachi', asr: 'shafii' });
      const hanafi = times(day, karachi, { method: 'karachi', asr: 'hanafi' });
      expect(hanafi.asr - shafii.asr).toBeGreaterThan(30 * MINUTE);
      expect(times(day, karachi, { method: 'karachi' })).toEqual(shafii);
      for (const prayer of PRAYERS) if (prayer !== 'asr') expect(hanafi[prayer]).toBe(shafii[prayer]);
    }
  });

  it('each method uses its own angles (pinned here, not read from the table)', () => {
    const cairo = { latitude: 30.04, longitude: 31.24 };
    const day = { year: 2026, month: 3, day: 20 };
    // Fajr's angle, and Isha's or null for minutes after sunset. No method moves Fajr or Isha.
    const angles: Record<PrayerMethod, [number, number | null]> = {
      ummAlQura: [18.5, null],
      mwl: [18, 17],
      isna: [15, 15],
      egypt: [19.5, 17.5],
      karachi: [18, 18],
      dubai: [18.2, 18.2],
      kuwait: [18, 17.5],
      qatar: [18, null],
    };
    expect(Object.keys(angles).sort()).toEqual(METHODS.slice().sort());
    for (const method of METHODS) {
      const [fajr, isha] = angles[method];
      const got = times(day, cairo, { method });
      expect(altitudeAt(got.fajr, cairo), method).toBeCloseTo(-fajr, 2);
      if (isha === null) expect(got.isha - got.maghrib, method).toBe(90 * MINUTE);
      else expect(altitudeAt(got.isha, cairo), method).toBeCloseTo(-isha, 2);
    }
  });
});

describe('prayerTimes: methods and adjusts', () => {
  const makkahPlace = { latitude: 21.4225, longitude: 39.8262 };
  const day = { year: 2027, month: 2, day: 20 };
  const bare = times(day, makkahPlace, { method: 'kuwait' });

  it("the method's own minutes: Dhuhr +1 for MWL, ISNA, Egypt and Karachi; Dubai's four", () => {
    const shift = (method: PrayerMethod, prayer: Prayer): number => (times(day, makkahPlace, { method })[prayer] - bare[prayer]) / MINUTE;
    for (const method of ['mwl', 'isna', 'egypt', 'karachi'] as const) {
      expect(shift(method, 'dhuhr'), method).toBeCloseTo(1, 6);
      for (const prayer of ['sunrise', 'asr', 'maghrib'] as const) expect(shift(method, prayer), `${method} ${prayer}`).toBeCloseTo(0, 6);
    }
    for (const method of ['ummAlQura', 'qatar', 'kuwait'] as const) {
      for (const prayer of ['sunrise', 'dhuhr', 'asr', 'maghrib'] as const) expect(shift(method, prayer), `${method} ${prayer}`).toBeCloseTo(0, 6);
    }
    expect(shift('dubai', 'sunrise')).toBeCloseTo(-3, 6);
    expect(shift('dubai', 'dhuhr')).toBeCloseTo(3, 6);
    expect(shift('dubai', 'asr')).toBeCloseTo(3, 6);
    expect(shift('dubai', 'maghrib')).toBeCloseTo(3, 6);
  });

  it('Umm al-Qura: Isha 90 minutes after sunset, 120 in Ramadan', () => {
    const plain = times(day, makkahPlace, { method: 'ummAlQura' });
    expect(plain.isha - plain.maghrib).toBe(90 * MINUTE);
    expect(times(day, makkahPlace, { method: 'ummAlQura', ramadan: false })).toEqual(plain);
    const ramadan = times(day, makkahPlace, { method: 'ummAlQura', ramadan: true });
    expect(ramadan.isha - ramadan.maghrib).toBe(120 * MINUTE);
    for (const prayer of PRAYERS) if (prayer !== 'isha') expect(ramadan[prayer]).toBe(plain[prayer]);
  });

  it("Qatar: Isha 90 minutes after sunset, Ramadan or not (no Ramadan rule of its own)", () => {
    const plain = times(day, makkahPlace, { method: 'qatar' });
    expect(plain.isha - plain.maghrib).toBe(90 * MINUTE);
    expect(times(day, makkahPlace, { method: 'qatar', ramadan: true })).toEqual(plain);
  });

  it('Ramadan changes nothing for a method that counts Isha by angle', () => {
    for (const method of ['mwl', 'dubai', 'kuwait'] as const) {
      expect(times(day, makkahPlace, { method, ramadan: true })).toEqual(times(day, makkahPlace, { method }));
    }
  });

  it("per-prayer adjusts add minutes on top of the method's own", () => {
    const dubaiPlain = times(day, makkahPlace, { method: 'dubai' });
    const adjust = { fajr: 2, sunrise: -1, dhuhr: 0.5, asr: 4, maghrib: 2, isha: -3 };
    const moved = times(day, makkahPlace, { method: 'dubai', adjust });
    for (const prayer of PRAYERS) expect((moved[prayer] - dubaiPlain[prayer]) / MINUTE, prayer).toBeCloseTo(adjust[prayer], 6);
    expect((moved.maghrib - bare.maghrib) / MINUTE).toBeCloseTo(5, 6);
    const one = times(day, makkahPlace, { method: 'dubai', adjust: { isha: 7 } });
    for (const prayer of PRAYERS) expect(one[prayer] - dubaiPlain[prayer], prayer).toBe(prayer === 'isha' ? 7 * MINUTE : 0);
  });
});

describe('prayerTimes: high latitudes', () => {
  const north60 = { latitude: 60, longitude: 10 };
  const midsummer = { year: 2026, month: 6, day: 21 };
  const nextDay = { year: 2026, month: 6, day: 22 };

  it('no 18° or 17° twilight at 60° N in June: each rule takes its portion of the night', () => {
    const night = times(nextDay, north60, { method: 'mwl' }).sunrise - times(midsummer, north60, { method: 'mwl' }).maghrib;
    const portions: Record<HighLatitudeRule, [number, number]> = { middle: [1 / 2, 1 / 2], seventh: [1 / 7, 1 / 7], angle: [18 / 60, 17 / 60] };
    for (const rule of RULES) {
      const got = times(midsummer, north60, { method: 'mwl', highLatitude: rule });
      const [fajr, isha] = portions[rule];
      expect(Math.abs(got.fajr - (got.sunrise - fajr * night)), rule).toBeLessThan(5);
      expect(Math.abs(got.isha - (got.maghrib + isha * night)), rule).toBeLessThan(5);
    }
    expect(times(midsummer, north60, { method: 'mwl' })).toEqual(times(midsummer, north60, { method: 'mwl', highLatitude: 'middle' }));
  });

  it('the rule also moves a twilight time that exists but lies further out than its portion', () => {
    const north45 = { latitude: 45, longitude: 0 };
    const angleFajr = times(midsummer, north45, { method: 'mwl', highLatitude: 'middle' });
    expect(altitudeAt(angleFajr.fajr, north45)).toBeCloseTo(-18, 2);
    expect(altitudeAt(angleFajr.isha, north45)).toBeCloseTo(-17, 2);
    const seventh = times(midsummer, north45, { method: 'mwl', highLatitude: 'seventh' });
    const night = times(nextDay, north45, { method: 'mwl' }).sunrise - seventh.maghrib;
    expect(Math.abs(seventh.fajr - (seventh.sunrise - night / 7))).toBeLessThan(5);
    expect(Math.abs(seventh.isha - (seventh.maghrib + night / 7))).toBeLessThan(5);
    expect(seventh.fajr).toBeGreaterThan(angleFajr.fajr);
    expect(seventh.isha).toBeLessThan(angleFajr.isha);
  });

  it('Isha in minutes after sunset never moves', () => {
    for (const rule of RULES) {
      const got = times(midsummer, north60, { method: 'ummAlQura', highLatitude: rule });
      expect(got.isha - got.maghrib, rule).toBe(90 * MINUTE);
    }
  });

  it('middle and angle leave a low-latitude day alone; a seventh can cap it even there', () => {
    const makkahPlace = { latitude: 21.4225, longitude: 39.8262 };
    for (const method of METHODS) {
      const base = times(midsummer, makkahPlace, { method });
      for (const rule of ['middle', 'angle'] as const) expect(times(midsummer, makkahPlace, { method, highLatitude: rule }), `${method} ${rule}`).toEqual(base);
    }
    // Egypt's 19.5° Fajr lies more than a seventh of June's night before sunrise at Makkah.
    const seventh = times(midsummer, makkahPlace, { method: 'egypt', highLatitude: 'seventh' });
    const night = times(nextDay, makkahPlace, { method: 'egypt' }).sunrise - seventh.maghrib;
    expect(Math.abs(seventh.fajr - (seventh.sunrise - night / 7))).toBeLessThan(5);
    expect(seventh.fajr).toBeGreaterThan(times(midsummer, makkahPlace, { method: 'egypt' }).fajr);
  });
});

describe('prayerTimes: days and places with no answer', () => {
  it('a polar day or night has no times', () => {
    const north70 = { latitude: 70, longitude: 20 };
    expect(prayerTimes({ year: 2026, month: 6, day: 21 }, north70, { method: 'mwl' })).toBeNull();
    expect(prayerTimes({ year: 2026, month: 12, day: 21 }, north70, { method: 'mwl' })).toBeNull();
    expect(prayerTimes({ year: 2026, month: 12, day: 21 }, { latitude: -70, longitude: 20 }, { method: 'mwl' })).toBeNull();
    // At 65° N the midwinter sun still clears the horizon at noon.
    expect(prayerTimes({ year: 2026, month: 12, day: 21 }, { latitude: 65, longitude: 20 }, { method: 'mwl' })).not.toBeNull();
  });

  it('a place off the globe has no times; the edges of longitude are on it', () => {
    const day = { year: 2026, month: 3, day: 1 };
    expect(prayerTimes(day, { latitude: 90, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: -90, longitude: 0 }, { method: 'mwl' })).toBeNull();
    // 160° mirrors 20° in the sines: without the range check it would give plausible times.
    expect(prayerTimes(day, { latitude: 160, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: -160, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 95, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 89.9, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: NaN, longitude: 0 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 0, longitude: NaN }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 0, longitude: 180.001 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 0, longitude: -180.001 }, { method: 'mwl' })).toBeNull();
    expect(prayerTimes(day, { latitude: 0, longitude: 180 }, { method: 'mwl' })).not.toBeNull();
    expect(prayerTimes(day, { latitude: 0, longitude: -180 }, { method: 'mwl' })).not.toBeNull();
  });

  it('an adjust that is not a number gives no times', () => {
    expect(prayerTimes({ year: 2026, month: 3, day: 1 }, { latitude: 21.4, longitude: 39.8 }, { method: 'mwl', adjust: { asr: NaN } })).toBeNull();
  });
});

describe('prayerTimes: the day', () => {
  it('a day past the month rolls over like Date.UTC', () => {
    const place = { latitude: 25.2, longitude: 55.3 };
    expect(times({ year: 2026, month: 2, day: 29 }, place, { method: 'dubai' })).toEqual(times({ year: 2026, month: 3, day: 1 }, place, { method: 'dubai' }));
  });

  it("Dhuhr falls on the given date at the place's noon, east and west", () => {
    for (const place of [{ latitude: -36.85, longitude: 174.76 }, { latitude: 21.3, longitude: -157.86 }, { latitude: 21.42, longitude: 39.83 }]) {
      const got = times({ year: 2026, month: 11, day: 30 }, place, { method: 'mwl' });
      const localNoon = Date.UTC(2026, 10, 30, 12) - (place.longitude / 15) * HOUR;
      expect(Math.abs(got.dhuhr - localNoon)).toBeLessThan(20 * MINUTE);
    }
  });
});

describe('prayerTimes: properties', () => {
  const place = fc.record({ latitude: fc.double({ min: -60, max: 60, noNaN: true }), longitude: fc.double({ min: -170, max: 170, noNaN: true }) });
  const day = fc.record({ year: fc.integer({ min: 2000, max: 2050 }), month: fc.integer({ min: 1, max: 12 }), day: fc.integer({ min: 1, max: 28 }) });
  const options = fc.record({
    method: fc.constantFrom(...METHODS),
    asr: fc.constantFrom('shafii' as const, 'hanafi' as const),
    highLatitude: fc.constantFrom(...RULES),
    ramadan: fc.boolean(),
  });

  it('the six times come in order', () => {
    fc.assert(
      fc.property(day, place, options, (d, p, o) => {
        const got = times(d, p, o);
        for (let i = 1; i < PRAYERS.length; i++) {
          expect(got[PRAYERS[i] as Prayer]).toBeGreaterThan(got[PRAYERS[i - 1] as Prayer]);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('Dhuhr moves 4 minutes a degree of longitude', () => {
    fc.assert(
      fc.property(day, place, fc.double({ min: -10, max: 10, noNaN: true }), (d, p, shift) => {
        const here = times(d, p, { method: 'kuwait' }).dhuhr;
        const there = times(d, { latitude: p.latitude, longitude: p.longitude + shift }, { method: 'kuwait' }).dhuhr;
        expect((there - here) / MINUTE).toBeCloseTo(-4 * shift, 1);
      }),
      { numRuns: 200 },
    );
  });
});
