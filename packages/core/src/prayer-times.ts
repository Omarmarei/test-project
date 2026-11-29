/**
 * Prayer times from a place's coordinates (RELAY step 69a; PLAN-2 §6.8).
 *
 * Pure maths (ES2019, `Math` only), so it runs in main or in the extras worker. Every time is
 * worked out in UTC and answered as epoch milliseconds, never rounded: the screens round to the
 * minute and show it in the TV's zone (`formatTime`, ADR-011).
 *
 * **The sun** (praytimes.org, "Calculation"; the US Naval Observatory's approximation, about one
 * arcminute within two centuries of 2000): declination and equation of time from the Julian day.
 * Each time is solved twice: from a first guess, then again at the answer.
 * - Dhuhr: the sun's transit.
 * - Sunrise and sunset: the sun's centre 0.833° below the horizon (refraction and the sun's
 *   radius). Elevation is ignored.
 * - Fajr and Isha: the method's angle below the horizon, or Isha a fixed time after sunset.
 * - Asr: an object's shadow equals its noon shadow plus once its height (the Shafi'i, Maliki and
 *   Hanbali schools) or twice (Hanafi); the noon shadow from the sun's declination at Dhuhr.
 * - Maghrib: sunset.
 *
 * **Methods** (`PRAYER_METHODS`): the angles praytimes.org and adhan-js (MIT, © 2016 Batoul Apps)
 * publish, with adhan-js's per-method minutes. "Gulf" has no published definition, so Kuwait and
 * Qatar, which both sources define, stand in its place (RELAY step 69a, leg 203).
 *
 * **High latitudes:** where the sun never sinks to the twilight angle, or Fajr or Isha would lie
 * further from sunrise or sunset than a portion of the night, the portion decides (the night runs
 * from sunset to the next day's sunrise): half of it (`middle`), a seventh (`seventh`) or the
 * angle's sixtieth part (`angle`). Isha counted in minutes after sunset is never moved.
 *
 * **The day** is the place's own solar day: Dhuhr falls on the given date at the place's local
 * noon, and the other times around it. That is the civil date wherever the clock's zone lies within
 * a few hours of the longitude, as in every country the app's cities cover.
 */

export type Prayer = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

/** The six times in the day's order. */
export const PRAYERS: readonly Prayer[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export type PrayerMethod = 'ummAlQura' | 'mwl' | 'isna' | 'egypt' | 'karachi' | 'dubai' | 'kuwait' | 'qatar';

/** Isha by the sun's angle below the horizon, or by minutes after sunset. */
export type IshaRule = { readonly angle: number } | { readonly minutes: number; readonly ramadanMinutes?: number };

export interface PrayerMethodRule {
  /** Fajr: the sun this many degrees below the horizon. */
  readonly fajrAngle: number;
  readonly isha: IshaRule;
  /** The method's own minutes on each time (adhan-js's method adjustments). */
  readonly adjust: Readonly<Partial<Record<Prayer, number>>>;
}

export const PRAYER_METHODS: Readonly<Record<PrayerMethod, PrayerMethodRule>> = {
  /** Umm al-Qura University, Makkah. Isha 120 minutes after sunset in Ramadan (praytimes.org). */
  ummAlQura: { fajrAngle: 18.5, isha: { minutes: 90, ramadanMinutes: 120 }, adjust: {} },
  /** Muslim World League. */
  mwl: { fajrAngle: 18, isha: { angle: 17 }, adjust: { dhuhr: 1 } },
  /** Islamic Society of North America. */
  isna: { fajrAngle: 15, isha: { angle: 15 }, adjust: { dhuhr: 1 } },
  /** Egyptian General Authority of Survey. */
  egypt: { fajrAngle: 19.5, isha: { angle: 17.5 }, adjust: { dhuhr: 1 } },
  /** University of Islamic Sciences, Karachi. */
  karachi: { fajrAngle: 18, isha: { angle: 18 }, adjust: { dhuhr: 1 } },
  /** Dubai (the UAE's awqaf). */
  dubai: { fajrAngle: 18.2, isha: { angle: 18.2 }, adjust: { sunrise: -3, dhuhr: 3, asr: 3, maghrib: 3 } },
  /** Kuwait. */
  kuwait: { fajrAngle: 18, isha: { angle: 17.5 }, adjust: {} },
  /** Qatar. */
  qatar: { fajrAngle: 18, isha: { minutes: 90 }, adjust: {} },
};

/** Shafi'i also stands for the Maliki and Hanbali schools: one shadow length. */
export type AsrSchool = 'shafii' | 'hanafi';

export type HighLatitudeRule = 'middle' | 'seventh' | 'angle';

/** A civil date: `month` 1–12. A day past the month's end rolls over, as in `Date.UTC`. */
export interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Degrees: north and east positive. */
export interface PrayerPlace {
  readonly latitude: number;
  readonly longitude: number;
}

export interface PrayerOptions {
  readonly method: PrayerMethod;
  /** Default `shafii`. */
  readonly asr?: AsrSchool;
  /** Default `middle`. */
  readonly highLatitude?: HighLatitudeRule;
  /** Minutes on top of the method's own, per time ("follow your local mosque"). */
  readonly adjust?: Readonly<Partial<Record<Prayer, number>>>;
  /** The Hijri month is Ramadan: Umm al-Qura's Isha moves to 120 minutes. */
  readonly ramadan?: boolean;
}

/** UTC epoch milliseconds. */
export type PrayerTimes = Readonly<Record<Prayer, number>>;

const DEG = Math.PI / 180;
const HOUR = 3_600_000;
const MINUTE = 60_000;
/** The sun's centre at sunrise and sunset, degrees below the horizon. */
export const SUNRISE_ANGLE = 0.833;

function sin(degrees: number): number {
  return Math.sin(degrees * DEG);
}

function cos(degrees: number): number {
  return Math.cos(degrees * DEG);
}

/** The Julian day at 0h UT of a Gregorian date (Meeus, "Astronomical Algorithms", ch. 7). */
export function julianDay(year: number, month: number, day: number): number {
  const y = month > 2 ? year : year - 1;
  const m = month > 2 ? month : month + 12;
  const century = Math.floor(y / 100);
  const gregorian = 2 - century + Math.floor(century / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + gregorian - 1524.5;
}

export interface SunPosition {
  /** Degrees. */
  readonly declination: number;
  /** Apparent minus mean solar time, in hours (within ±12). */
  readonly equation: number;
}

/** The sun at a Julian day (praytimes.org's approximation). */
export function sunPosition(jd: number): SunPosition {
  const d = jd - 2451545;
  const g = 357.529 + 0.98560028 * d;
  const q = 280.459 + 0.98564736 * d;
  const l = q + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const e = 23.439 - 0.00000036 * d;
  const ra = Math.atan2(cos(e) * sin(l), cos(l)) / DEG / 15;
  const equation = q / 15 - ra;
  return {
    declination: Math.asin(sin(e) * sin(l)) / DEG,
    equation: equation - 24 * Math.round(equation / 24),
  };
}

/**
 * The sun's altitude at Asr: an object's shadow is its noon shadow plus `factor` times its height.
 * `declination` is the sun's at noon (adhan-js takes the day's 0h UT one, which moves its Asr by
 * up to two minutes at 60° N).
 */
function asrAltitude(factor: number, latitude: number, declination: number): number {
  return Math.atan(1 / (factor + Math.tan(Math.abs(latitude - declination) * DEG))) / DEG;
}

/**
 * Hours after the day's 0h UT when the sun is at `altitude` degrees (negative: below the horizon),
 * before the transit or `after` it; the transit itself for `null`. `NaN` when the sun never
 * reaches the altitude that day.
 */
function sunTime(jd0: number, place: PrayerPlace, altitude: number | null, guess: number, after: boolean): number {
  const lat = place.latitude;
  let t = guess;
  for (let pass = 0; pass < 2; pass++) {
    const sun = sunPosition(jd0 + t / 24);
    const noon = 12 - place.longitude / 15 - sun.equation;
    let span = 0;
    if (altitude !== null) {
      const c = (sin(altitude) - sin(lat) * sin(sun.declination)) / (cos(lat) * cos(sun.declination));
      span = Math.acos(c) / DEG / 15;
    }
    t = after ? noon + span : noon - span;
  }
  return t;
}

/**
 * The six times for a day at a place, as UTC epoch milliseconds; `null` when the place is off the
 * globe, or the day has no sunrise or sunset there (or a time can't be had by the rule).
 */
export function prayerTimes(day: CivilDay, place: PrayerPlace, options: PrayerOptions): PrayerTimes | null {
  if (!(Math.abs(place.latitude) < 90 && Math.abs(place.longitude) <= 180)) return null;
  const rule = PRAYER_METHODS[options.method];
  const jd0 = julianDay(day.year, day.month, day.day);
  // First guesses: the hours of local mean time praytimes.org starts from.
  const local = -place.longitude / 15;
  const sunrise = sunTime(jd0, place, -SUNRISE_ANGLE, local + 6, false);
  const sunset = sunTime(jd0, place, -SUNRISE_ANGLE, local + 18, true);
  const dhuhr = sunTime(jd0, place, null, local + 12, true);
  const factor = options.asr === 'hanafi' ? 2 : 1;
  const asr = sunTime(jd0, place, asrAltitude(factor, place.latitude, sunPosition(jd0 + dhuhr / 24).declination), local + 13, true);
  const night = sunTime(jd0 + 1, place, -SUNRISE_ANGLE, local + 6, false) + 24 - sunset;
  const highLatitude = options.highLatitude ?? 'middle';
  const portion = (angle: number): number => (highLatitude === 'middle' ? 1 / 2 : highLatitude === 'seventh' ? 1 / 7 : angle / 60) * night;

  let fajr = sunTime(jd0, place, -rule.fajrAngle, local + 5, false);
  const earliest = sunrise - portion(rule.fajrAngle);
  if (isNaN(fajr) || fajr < earliest) fajr = earliest;

  let isha: number;
  if ('angle' in rule.isha) {
    isha = sunTime(jd0, place, -rule.isha.angle, local + 18, true);
    const latest = sunset + portion(rule.isha.angle);
    if (isNaN(isha) || isha > latest) isha = latest;
  } else {
    const minutes = options.ramadan === true ? (rule.isha.ramadanMinutes ?? rule.isha.minutes) : rule.isha.minutes;
    isha = sunset + minutes / 60;
  }

  const hours: Record<Prayer, number> = { fajr, sunrise, dhuhr, asr, maghrib: sunset, isha };
  const base = Date.UTC(day.year, day.month - 1, day.day);
  const times = {} as Record<Prayer, number>;
  for (const prayer of PRAYERS) {
    const minutes = (rule.adjust[prayer] ?? 0) + (options.adjust?.[prayer] ?? 0);
    const at = base + hours[prayer] * HOUR + minutes * MINUTE;
    if (isNaN(at)) return null;
    times[prayer] = at;
  }
  return times;
}
