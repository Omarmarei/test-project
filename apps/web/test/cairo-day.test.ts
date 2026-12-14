import { afterAll, describe, expect, it } from 'vitest';
import { addDays, CAIRO_ZONE, cairoDay, cairoDayStart, dayIn, dayStartIn, weekOf } from '../src/server/cairo-day';

/**
 * Cairo days and Sunday weeks (RELAY step 94f, "Rules for every part"), at both of 2026's clock
 * changes, under the process zones Africa/Cairo and UTC: the answers never move with `TZ`.
 * Egypt's summer time ran from the last Friday of April (24 April 2026, from 00:00 straight to
 * 01:00) to the end of the last Thursday of October (29 October 2026, 24:00 back to 23:00).
 */

const H = 3_600_000;
const zoneBefore = process.env.TZ;

afterAll(() => {
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe.each(['Africa/Cairo', 'UTC'])('under TZ=%s', (zone) => {
  it('runs in that zone (the check that the zone took)', () => {
    process.env.TZ = zone;
    expect(new Date(Date.UTC(2026, 0, 15, 12)).getTimezoneOffset()).toBe(zone === 'UTC' ? 0 : -120);
  });

  it('puts winter instants in Cairo’s day at UTC+2: 21:59 UTC is still that day, 22:00 the next', () => {
    process.env.TZ = zone;
    expect(cairoDay(Date.UTC(2026, 0, 14, 21, 59, 59, 999))).toBe('2026-01-14');
    expect(cairoDay(Date.UTC(2026, 0, 14, 22, 0))).toBe('2026-01-15');
    expect(cairoDayStart('2026-01-15')).toBe(Date.UTC(2026, 0, 14, 22));
  });

  it('puts summer instants in Cairo’s day at UTC+3: 20:59 UTC is still that day, 21:00 the next', () => {
    process.env.TZ = zone;
    expect(cairoDay(Date.UTC(2026, 6, 14, 20, 59, 59, 999))).toBe('2026-07-14');
    expect(cairoDay(Date.UTC(2026, 6, 14, 21, 0))).toBe('2026-07-15');
    expect(cairoDayStart('2026-07-15')).toBe(Date.UTC(2026, 6, 14, 21));
  });

  it('starts the spring change’s day at 01:00 (midnight is skipped): a day of 23 hours', () => {
    process.env.TZ = zone;
    const start = cairoDayStart('2026-04-24');
    expect(start).toBe(Date.UTC(2026, 3, 23, 22));
    expect(cairoDay(start)).toBe('2026-04-24');
    expect(cairoDay(start - 1)).toBe('2026-04-23');
    expect(cairoDayStart('2026-04-25') - start).toBe(23 * H);
  });

  it('gives the autumn change’s day 25 hours, and the next day starts at its own midnight', () => {
    process.env.TZ = zone;
    const start = cairoDayStart('2026-10-29');
    expect(start).toBe(Date.UTC(2026, 9, 28, 21));
    const next = cairoDayStart('2026-10-30');
    expect(next).toBe(Date.UTC(2026, 9, 29, 22));
    expect(next - start).toBe(25 * H);
    expect(cairoDay(next - 1)).toBe('2026-10-29');
    expect(cairoDay(next)).toBe('2026-10-30');
  });

  it('gives every day of 2026 a start that is in it, one millisecond before being the day before', () => {
    process.env.TZ = zone;
    for (let day = '2026-01-01'; day < '2027-01-01'; day = addDays(day, 1)) {
      const start = cairoDayStart(day);
      expect(cairoDay(start), day).toBe(day);
      expect(cairoDay(start - 1), day).toBe(addDays(day, -1));
    }
  });

  it('counts weeks from Sunday to Saturday', () => {
    process.env.TZ = zone;
    // 13 December 2026 is a Sunday.
    expect(weekOf('2026-12-13')).toBe('2026-12-13');
    expect(weekOf('2026-12-19')).toBe('2026-12-13');
    expect(weekOf('2026-12-20')).toBe('2026-12-20');
    expect(weekOf('2027-01-01')).toBe('2026-12-27');
  });

  it('starts a week on the weekday the panel picks (step 94h5b)', () => {
    process.env.TZ = zone;
    // Monday weeks: 14 December 2026 is a Monday.
    expect(weekOf('2026-12-13', 1)).toBe('2026-12-07');
    expect(weekOf('2026-12-14', 1)).toBe('2026-12-14');
    expect(weekOf('2026-12-20', 1)).toBe('2026-12-14');
    // Saturday weeks, across a year's end.
    expect(weekOf('2026-12-18', 6)).toBe('2026-12-12');
    expect(weekOf('2026-12-19', 6)).toBe('2026-12-19');
    expect(weekOf('2027-01-01', 6)).toBe('2026-12-26');
    expect(weekOf('2026-12-19', 0)).toBe(weekOf('2026-12-19'));
  });

  it('reads the day of any zone the panel picks (step 94h5b)', () => {
    process.env.TZ = zone;
    // Dubai: UTC+4 all year.
    expect(dayStartIn('2026-12-13', 'Asia/Dubai')).toBe(Date.UTC(2026, 11, 12, 20));
    expect(dayIn(Date.UTC(2026, 11, 12, 20), 'Asia/Dubai')).toBe('2026-12-13');
    expect(dayIn(Date.UTC(2026, 11, 12, 20) - 1, 'Asia/Dubai')).toBe('2026-12-12');
    // New York: the clocks go forward at 02:00 on 8 March 2026, so that day has 23 hours.
    expect(dayStartIn('2026-03-08', 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 5));
    expect(dayStartIn('2026-03-09', 'America/New_York')).toBe(Date.UTC(2026, 2, 9, 4));
    expect(dayIn(Date.UTC(2026, 11, 13, 3), 'America/New_York')).toBe('2026-12-12');
    // Cairo's own functions are the zone's, and another zone's formatter never answers for Cairo:
    // 23:00 in Cairo on the 12th is already the 13th in Dubai.
    expect(dayStartIn('2026-04-24', CAIRO_ZONE)).toBe(cairoDayStart('2026-04-24'));
    expect(cairoDay(Date.UTC(2026, 11, 12, 21))).toBe('2026-12-12');
    expect(dayIn(Date.UTC(2026, 11, 12, 21), 'Asia/Dubai')).toBe('2026-12-13');
    expect(() => dayIn(0, 'Not/AZone')).toThrow(RangeError);
  });
});

describe('days as text', () => {
  it('adds days across months and years, both ways', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-12-13', -7)).toBe('2026-12-06');
  });

  it('refuses text that is not a real day', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-01', '20261201', '', '2026-12-01T00:00']) {
      expect(() => cairoDayStart(bad), bad).toThrow(RangeError);
      expect(() => weekOf(bad), bad).toThrow(RangeError);
    }
  });
});
