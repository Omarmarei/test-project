import { CAIRO_ZONE, salesPeriodOf } from '@lablo/web/admin';
import { describe, expect, it } from 'vitest';
import { REPORT_DEFAULTS, reportSettingsInput, reportSettingsOf, WEEK_DAYS, zoneOf } from '../src/server/report-settings';
import { WEEK_DAY_NAMES, WORDS } from '../src/ui/words';

/**
 * The reports' time zone and week start (RELAY step 94h5b), the pure parts: the form's check, a
 * stored row read back, the sales and app health weeks, and the words.
 */

describe('a zone', () => {
  it('is taken as Intl names it, whatever its case or spaces', () => {
    expect(zoneOf('Asia/Dubai')).toBe('Asia/Dubai');
    expect(zoneOf('  asia/dubai ')).toBe('Asia/Dubai');
    // Intl's own name for a zone may be an older one (ICU's canonical ids).
    expect(zoneOf('America/Argentina/Buenos_Aires')).toBe('America/Buenos_Aires');
    expect(zoneOf('Etc/UTC')).toBe('UTC');
    expect(zoneOf('UTC')).toBe('UTC');
    expect(zoneOf('Etc/GMT-4')).toBe('Etc/GMT-4');
  });

  it('is refused when Intl doesn’t know it or its shape is wrong', () => {
    for (const bad of ['', 'Not/AZone', 'Mars/Olympus', '+02:00', '../etc', 'Asia/Dubai;', `Asia/${'x'.repeat(60)}`, 'A']) expect(zoneOf(bad), bad).toBeNull();
  });
});

describe('the form’s check', () => {
  const sent = (over: Record<string, unknown> = {}) => ({ zone: 'Asia/Dubai', weekStart: 'monday', ...over });

  it('takes a zone and a weekday by name', () => {
    expect(reportSettingsInput(sent())).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 1 });
    expect(reportSettingsInput(sent({ zone: 'Africa/Cairo', weekStart: 'sunday' }))).toStrictEqual(REPORT_DEFAULTS);
    expect(reportSettingsInput(sent({ weekStart: 'saturday' }))).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 6 });
  });

  it('names the first field that is wrong', () => {
    const cases: [unknown, string][] = [
      [null, 'zone'],
      ['Asia/Dubai', 'zone'],
      [sent({ zone: 'Not/AZone' }), 'zone'],
      [sent({ zone: 5 }), 'zone'],
      [sent({ zone: undefined }), 'zone'],
      [sent({ zone: 'Not/AZone', weekStart: 'funday' }), 'zone'],
      [sent({ weekStart: 'funday' }), 'weekStart'],
      [sent({ weekStart: 1 }), 'weekStart'],
      [sent({ weekStart: 'Monday' }), 'weekStart'],
      [sent({ weekStart: undefined }), 'weekStart'],
    ];
    for (const [input, field] of cases) expect(reportSettingsInput(input), JSON.stringify(input)).toStrictEqual({ field });
  });
});

describe('a stored row', () => {
  it('reads back as it was set, and as Cairo and Sunday when there is none', () => {
    expect(REPORT_DEFAULTS).toStrictEqual({ zone: CAIRO_ZONE, weekStart: 0 });
    expect(reportSettingsOf(null)).toStrictEqual(REPORT_DEFAULTS);
    expect(reportSettingsOf({ zone: 'Asia/Dubai', weekStart: 6 })).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 6 });
  });

  it('falls back to Cairo and Sunday when it no longer reads', () => {
    for (const row of [
      { zone: 'Not/AZone', weekStart: 1 },
      { zone: 'Asia/Dubai', weekStart: 7 },
      { zone: 'Asia/Dubai', weekStart: -1 },
      { zone: 'Asia/Dubai', weekStart: 1.5 },
    ])
      expect(reportSettingsOf(row), JSON.stringify(row)).toStrictEqual(REPORT_DEFAULTS);
  });
});

describe('the sales and app health weeks', () => {
  // Wednesday 16 December 2026, noon in Cairo.
  const now = Date.UTC(2026, 11, 16, 10, 0, 0);

  it('start on the weekday set, Sunday by default', () => {
    expect(salesPeriodOf({}, now)).toStrictEqual({ kind: 'week', from: '2026-12-13', to: '2026-12-19' });
    expect(salesPeriodOf({}, now, 0)).toStrictEqual({ kind: 'week', from: '2026-12-13', to: '2026-12-19' });
    expect(salesPeriodOf({}, now, 1)).toStrictEqual({ kind: 'week', from: '2026-12-14', to: '2026-12-20' });
    expect(salesPeriodOf({ period: 'week', day: '2026-12-13' }, now, 6)).toStrictEqual({ kind: 'week', from: '2026-12-12', to: '2026-12-18' });
    // Other periods don't move.
    expect(salesPeriodOf({ period: 'month', day: '2026-12-13' }, now, 1)).toStrictEqual({ kind: 'month', from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('the words', () => {
  const words = WORDS.settings;

  it('name the zone and the week’s days', () => {
    expect(WEEK_DAY_NAMES.map((name) => name.toLowerCase())).toStrictEqual([...WEEK_DAYS]);
    expect(words.zone('Africa/Cairo', 0)).toContain('Africa/Cairo days');
    expect(words.zone('Africa/Cairo', 0)).toContain('Sunday to Saturday');
    expect(words.zone('Asia/Dubai', 1)).toContain('Monday to Sunday');
    expect(words.zone('Asia/Dubai', 6)).toContain('Saturday to Friday');
    expect(WORDS.sales.periodLabel('week', 0)).toBe('A week (Sunday to Saturday)');
    expect(WORDS.sales.periodLabel('week', 1)).toBe('A week (Monday to Sunday)');
    expect(WORDS.sales.periodLabel('month', 1)).toBe('A month');
    expect(WORDS.home.daysHeading('Asia/Dubai')).toBe('Today and yesterday (Asia/Dubai days)');
    for (const field of ['zone', 'weekStart']) expect(words.zoneFields[field], field).toBeTruthy();
  });
});
