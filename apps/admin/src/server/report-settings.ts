/**
 * The reports' time zone and week start (RELAY step 94h5b; docs/design/admin-panel.md: "Reports use
 * Cairo time, with the week starting Sunday; both can be changed in the panel's settings"), pure so
 * the settings form can import it without the server's database modules: the defaults, the weekdays
 * and the check of what the form sends. The database's CHECKs (`AdminSetting_*`) hold the shape.
 *
 * What follows the setting: the home's today and yesterday (read live, so any zone works) and where
 * the sales and app health weeks start. What doesn't: the daily totals (`DailyStat`) are written by
 * the website's daily job by Cairo day, so every report built from them counts Cairo days.
 */

/** The weekdays, as `Date.getUTCDay` numbers them: a week may start on any of them. */
export const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

/** The setting's one row id (CHECK `AdminSetting_id`). */
export const REPORT_SETTING_ID = 'reports';

export interface ReportSettings {
  /** An IANA zone, as Intl names it. */
  readonly zone: string;
  /** 0 Sunday … 6 Saturday. */
  readonly weekStart: number;
}

/** No row: Cairo time, the week from Sunday (the business week's calendar). */
export const REPORT_DEFAULTS: ReportSettings = { zone: 'Africa/Cairo', weekStart: 0 };

/** A zone's shape (CHECK `AdminSetting_zone`): letters first, at most 64 characters. */
const ZONE_SHAPE = /^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/;

/** `text` as Intl's own name for that zone ("asia/dubai" → "Asia/Dubai"), or null when Intl doesn't know it. */
export function zoneOf(text: string): string | null {
  const zone = text.trim();
  if (!ZONE_SHAPE.test(zone)) return null;
  try {
    const named = new Intl.DateTimeFormat('en-GB', { timeZone: zone }).resolvedOptions().timeZone;
    return ZONE_SHAPE.test(named) ? named : null;
  } catch {
    return null;
  }
}

export type ReportSettingsAnswer = { readonly ok: true } | { readonly ok: false; readonly reason: 'bad-input'; readonly field: 'zone' | 'weekStart' };

/** `{ zone, weekStart }` as the form sends them (`weekStart` a weekday's name), or the first field that is wrong. */
export function reportSettingsInput(input: unknown): ReportSettings | { readonly field: 'zone' | 'weekStart' } {
  if (typeof input !== 'object' || input === null) return { field: 'zone' };
  const values = input as Readonly<Record<string, unknown>>;
  const zone = typeof values.zone === 'string' ? zoneOf(values.zone) : null;
  if (zone === null) return { field: 'zone' };
  const weekStart = WEEK_DAYS.findIndex((day) => day === values.weekStart);
  if (weekStart < 0) return { field: 'weekStart' };
  return { zone, weekStart };
}

/** A stored row as the settings, or the defaults when there is none or it no longer reads (a zone Intl dropped). */
export function reportSettingsOf(row: { readonly zone: string; readonly weekStart: number } | null): ReportSettings {
  if (row === null) return REPORT_DEFAULTS;
  const zone = zoneOf(row.zone);
  const weekStart = Number.isInteger(row.weekStart) && row.weekStart >= 0 && row.weekStart < WEEK_DAYS.length ? row.weekStart : null;
  return zone === null || weekStart === null ? REPORT_DEFAULTS : { zone, weekStart };
}
