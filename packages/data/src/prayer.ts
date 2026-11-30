import type { Prayer, PrayerMethod } from '@lablo/core';

/**
 * The prayer settings (RELAY step 69e1, PLAN-2 §6.8): the city the prayer times are for and how
 * they are computed, in the profile's optional field `prayer` (no field until a city is chosen, so
 * no version bump). Settings › "Prayer times" writes them; main computes the times from them
 * (apps/tv/src/prayer/prayer-store.ts), and 69e2's alerts will read them too.
 *
 * - **The city** as the picker gave it: GeoNames' id, its row's words in each language ("Makkah,
 *   Saudi Arabia"; the state where the name repeats in its country), its country's code and its
 *   coordinates, so neither the page nor main loads cities.js for the times.
 * - **The method** (one of core's eight), Hanafi's Asr (`asr`; absent: standard), the far-north
 *   rule (`highLatitude`; absent: `middle`), and minutes per prayer (`adjust`: whole minutes from
 *   -`PRAYER_ADJUST_MAX` to +`PRAYER_ADJUST_MAX`, no zero entries), "follow your local mosque".
 * - **The alerts** (step 69e2a): per prayer but Sunrise, a notice, a pause or a mute, a pause's or
 *   a mute's length (`PRAYER_ALERT_MINUTES`; absent: `PRAYER_ALERT_DEFAULT`); absent: Off.
 * - **The Ramadan countdown's switch** (step 69h): `countdown: false` hides Iftar's and Suhoor's
 *   countdowns; absent: shown.
 * - **Read with checks** (`prayerOf`): a city missing a part or with one out of range, or a method
 *   the app doesn't know, reads as no settings; an Asr, a rule or a minute it doesn't know reads
 *   as the default. What it gives is a copy with the defaults left out.
 * - **Written whole** (`applyPrayer`): settings that read as none write nothing; the stored ones
 *   again write nothing; `null` takes the field out.
 * - **Not a source's:** a source's removal keeps them. **The backup** sends the document whole,
 *   sealed on the TV (the city is personal data: it never leaves the TV in the clear); it holds no
 *   login, so a backup without logins keeps it too.
 *
 * **The prayer feature's switch** (step 69h) is the profile's own optional field `prayerOff: true`
 * (absent: on), outside `prayer`: Off also hides the Hijri date (field `hijri`) and holds with no
 * city chosen. Off keeps every setting for when it is on again (`prayerOffOf`, `applyPrayerOff`).
 *
 * Main and settings.js read it through `@lablo/data/client`, so this module imports nothing at run
 * time (core's types only), and stays main-safe: no `JSON.stringify`.
 */

/** The city the times are for, as the picker gave it. */
export interface PrayerCity {
  /** GeoNames' id. */
  id: number;
  /** The city's row in each language, as the picker shows it. */
  label: { en: string; ar: string };
  /** ISO 3166 two-letter code (`SA`). */
  country: string;
  /** Degrees, north positive. */
  latitude: number;
  /** Degrees, east positive. */
  longitude: number;
}

/** The far-north rules other than the default (`middle`). */
export type StoredHighLatitude = 'seventh' | 'angle';

/** The prayers that can alert (RELAY step 69e2a): Sunrise is no prayer. */
export type AlertedPrayer = Exclude<Prayer, 'sunrise'>;

/** What a prayer's alert does at its time: a card (`notice`), the playback paused, or its sound off (step 69e2b). */
export type PrayerAlertKind = 'notice' | 'pause' | 'mute';

/** A prayer's alert. */
export interface PrayerAlert {
  kind: PrayerAlertKind;
  /** How long a pause or a mute lasts, one of `PRAYER_ALERT_MINUTES`; absent: `PRAYER_ALERT_DEFAULT` (a notice keeps none). */
  minutes?: number;
}

/** The stored settings. */
export interface PrayerDoc {
  city: PrayerCity;
  method: PrayerMethod;
  /** Hanafi's Asr; absent: standard (Shafi'i, Maliki, Hanbali). */
  asr?: 'hanafi';
  /** The far-north rule; absent: the middle of the night. */
  highLatitude?: StoredHighLatitude;
  /** Minutes per prayer on top of the method's, in the prayers' order; absent: none. */
  adjust?: Partial<Record<Prayer, number>>;
  /** The alerts per prayer (step 69e2a), in the prayers' order; absent: none (Off). */
  alerts?: Partial<Record<AlertedPrayer, PrayerAlert>>;
  /** The Ramadan countdowns (step 69h): `false` hides them; absent: shown. */
  countdown?: false;
}

/** The prayers that can alert, in their order. */
export const ALERTED_PRAYERS: readonly AlertedPrayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
/** The alerts, in the page's order after Off. */
export const PRAYER_ALERT_KINDS: readonly PrayerAlertKind[] = ['notice', 'pause', 'mute'];
/** The lengths a pause or a mute can have, in minutes. */
export const PRAYER_ALERT_MINUTES: readonly number[] = [5, 10, 15, 20, 30];
/** A pause's or a mute's length when none is stored, in minutes; a notice's card shows this long too. */
export const PRAYER_ALERT_DEFAULT = 10;

/** Core's eight methods (a test checks the list against `PRAYER_METHODS`). */
export const PRAYER_METHOD_NAMES: readonly PrayerMethod[] = ['ummAlQura', 'mwl', 'isna', 'egypt', 'karachi', 'dubai', 'kuwait', 'qatar'];

/** A prayer moves at most this many minutes either way. */
export const PRAYER_ADJUST_MAX = 30;

/** A city's label: at most this many UTF-16 code units in each language. */
export const PRAYER_LABEL_MAX = 160;

/** The prayers in their order (core's `PRAYERS`, repeated: this module imports nothing at run time). */
const PRAYER_NAMES: readonly Prayer[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const COUNTRY = /^[A-Z]{2}$/;

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined;
}

function isLabel(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= PRAYER_LABEL_MAX;
}

function isDegrees(value: unknown, limit: number): value is number {
  return typeof value === 'number' && value >= -limit && value <= limit;
}

/** The stored city, a copy, or null when a part is missing or out of range. */
function cityOf(value: unknown): PrayerCity | null {
  const id = field(value, 'id');
  const label = field(value, 'label');
  const en = field(label, 'en');
  const ar = field(label, 'ar');
  const country = field(value, 'country');
  const latitude = field(value, 'latitude');
  const longitude = field(value, 'longitude');
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return null;
  if (!isLabel(en) || !isLabel(ar)) return null;
  if (typeof country !== 'string' || !COUNTRY.test(country)) return null;
  if (!isDegrees(latitude, 90) || !isDegrees(longitude, 180)) return null;
  return { id, label: { en, ar }, country, latitude, longitude };
}

/** The stored minutes, in the prayers' order: each a whole number within the limit, not zero; null when none is. */
function adjustOf(value: unknown): Partial<Record<Prayer, number>> | null {
  if (typeof value !== 'object' || value === null) return null;
  const out: Partial<Record<Prayer, number>> = {};
  let any = false;
  for (let i = 0; i < PRAYER_NAMES.length; i += 1) {
    const name = PRAYER_NAMES[i]!;
    if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
    const minutes = (value as Record<string, unknown>)[name];
    if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes === 0 || minutes > PRAYER_ADJUST_MAX || minutes < -PRAYER_ADJUST_MAX) continue;
    out[name] = minutes;
    any = true;
  }
  return any ? out : null;
}

/**
 * The stored alerts, in the prayers' order (step 69e2a): a known kind at one of the five prayers; a
 * pause's or a mute's length when it is one of the lengths other than the default; null when none is.
 */
function alertsOf(value: unknown): Partial<Record<AlertedPrayer, PrayerAlert>> | null {
  if (typeof value !== 'object' || value === null) return null;
  const out: Partial<Record<AlertedPrayer, PrayerAlert>> = {};
  let any = false;
  for (let i = 0; i < ALERTED_PRAYERS.length; i += 1) {
    const name = ALERTED_PRAYERS[i]!;
    if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
    const stored = (value as Record<string, unknown>)[name];
    const kind = field(stored, 'kind') as PrayerAlertKind;
    if (PRAYER_ALERT_KINDS.indexOf(kind) === -1) continue;
    const alert: PrayerAlert = { kind };
    const minutes = field(stored, 'minutes') as number;
    if (kind !== 'notice' && minutes !== PRAYER_ALERT_DEFAULT && PRAYER_ALERT_MINUTES.indexOf(minutes) !== -1) alert.minutes = minutes;
    out[name] = alert;
    any = true;
  }
  return any ? out : null;
}

/** The prayer settings of a profile document of any version, checked (see the module's comment); null when none. */
export function prayerOf(doc: unknown): PrayerDoc | null {
  const stored = field(doc, 'prayer');
  const city = cityOf(field(stored, 'city'));
  const method = field(stored, 'method');
  if (city === null || PRAYER_METHOD_NAMES.indexOf(method as PrayerMethod) === -1) return null;
  const out: PrayerDoc = { city, method: method as PrayerMethod };
  if (field(stored, 'asr') === 'hanafi') out.asr = 'hanafi';
  const rule = field(stored, 'highLatitude');
  if (rule === 'seventh' || rule === 'angle') out.highLatitude = rule;
  const adjust = adjustOf(field(stored, 'adjust'));
  if (adjust !== null) out.adjust = adjust;
  const alerts = alertsOf(field(stored, 'alerts'));
  if (alerts !== null) out.alerts = alerts;
  if (field(stored, 'countdown') === false) out.countdown = false;
  return out;
}

/** Whether `a` and `b` hold the same settings (each as `prayerOf` gives them). */
export function samePrayer(a: PrayerDoc | null, b: PrayerDoc | null): boolean {
  if (a === null || b === null) return a === b;
  const x = a.city;
  const y = b.city;
  if (x.id !== y.id || x.country !== y.country || x.latitude !== y.latitude || x.longitude !== y.longitude || x.label.en !== y.label.en || x.label.ar !== y.label.ar) return false;
  if (a.method !== b.method || a.asr !== b.asr || a.highLatitude !== b.highLatitude || a.countdown !== b.countdown) return false;
  for (let i = 0; i < PRAYER_NAMES.length; i += 1) {
    const name = PRAYER_NAMES[i]!;
    if ((a.adjust?.[name] ?? 0) !== (b.adjust?.[name] ?? 0)) return false;
  }
  for (let i = 0; i < ALERTED_PRAYERS.length; i += 1) {
    const name = ALERTED_PRAYERS[i]!;
    const x = a.alerts?.[name];
    const y = b.alerts?.[name];
    if (x?.kind !== y?.kind || (x?.minutes ?? PRAYER_ALERT_DEFAULT) !== (y?.minutes ?? PRAYER_ALERT_DEFAULT)) return false;
  }
  return true;
}

/**
 * What the profile's edit stores for `next`: the settings as `prayerOf` reads them back, `null` to
 * take the field out, or `undefined` for no write (settings that read as none, the stored ones
 * again, or `null` with no field).
 */
export function applyPrayer(doc: unknown, next: PrayerDoc | null): PrayerDoc | null | undefined {
  if (next === null) return field(doc, 'prayer') === undefined ? undefined : null;
  const read = prayerOf({ prayer: next });
  if (read === null || samePrayer(read, prayerOf(doc))) return undefined;
  return read;
}

/** Whether a profile document of any version has the prayer feature switched off (step 69h): its own field `prayerOff` is `true`. */
export function prayerOffOf(doc: unknown): boolean {
  return typeof doc === 'object' && doc !== null && Object.prototype.hasOwnProperty.call(doc, 'prayerOff') && (doc as Record<string, unknown>)['prayerOff'] === true;
}

/**
 * What the profile's edit stores for the switch (step 69h): `true` for Off, `null` to take the field
 * out for On, or `undefined` for no write (the stored state again, or On with no field).
 */
export function applyPrayerOff(doc: unknown, off: boolean): true | null | undefined {
  if (off) return prayerOffOf(doc) ? undefined : true;
  return typeof doc === 'object' && doc !== null && Object.prototype.hasOwnProperty.call(doc, 'prayerOff') ? null : undefined;
}
