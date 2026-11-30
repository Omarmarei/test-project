/**
 * The Hijri date's settings (RELAY step 69f2, PLAN-2 §6.8), in the profile's optional field `hijri`
 * (no field while both are their defaults, so no version bump). Settings › "Prayer times" writes
 * them; main shows the date beside the clock (apps/tv/src/prayer/hijri-date.ts) and passes the
 * adjust to the prayer times and the Ramadan countdowns (apps/tv/src/prayer/prayer-store.ts).
 *
 * - `show`: the date beside the clock in the live header and the info bar; absent: not shown.
 * - `adjust`: days the months start earlier (+1) or later (−1) than Umm al-Qura (core's
 *   `HijriAdjust`), for a country or a mosque a day apart; absent: 0. Isha's 120 minutes in
 *   Ramadan and the countdowns follow it.
 *
 * Its own field, not inside `prayer`: the date needs no city. **Read with checks** (`hijriOf`):
 * anything the app doesn't know reads as its default. **Written whole** (`applyHijri`): the
 * defaults take the field out; the stored settings again write nothing. Not a source's (a removal
 * keeps it); the backup sends it inside the sealed profile.
 *
 * Main and settings.js read it through `@lablo/data/client`, so this module imports nothing at run
 * time, and stays main-safe: no `JSON.stringify`.
 */

/** The stored settings: the defaults left out. */
export interface HijriDoc {
  /** The date beside the clock; absent: not shown. */
  show?: true;
  /** Days the months start earlier (+1) or later (−1) than Umm al-Qura; absent: 0. */
  adjust?: -1 | 1;
}

function own(value: object, name: string): unknown {
  return Object.prototype.hasOwnProperty.call(value, name) ? (value as Record<string, unknown>)[name] : undefined;
}

/** The Hijri settings of a profile document of any version, checked (see the module's comment): `{}` for the defaults. */
export function hijriOf(doc: unknown): HijriDoc {
  const stored = typeof doc === 'object' && doc !== null ? (doc as Record<string, unknown>)['hijri'] : undefined;
  const out: HijriDoc = {};
  if (typeof stored !== 'object' || stored === null) return out;
  if (own(stored, 'show') === true) out.show = true;
  const adjust = own(stored, 'adjust');
  if (adjust === -1 || adjust === 1) out.adjust = adjust;
  return out;
}

/** Whether `a` and `b` hold the same settings (each as `hijriOf` gives them). */
export function sameHijri(a: HijriDoc, b: HijriDoc): boolean {
  return a.show === b.show && a.adjust === b.adjust;
}

/**
 * What the profile's edit stores for `next`: the settings as `hijriOf` reads them back, `null` to
 * take the field out (the defaults), or `undefined` for no write (the stored settings again, or the
 * defaults with no field).
 */
export function applyHijri(doc: unknown, next: HijriDoc): HijriDoc | null | undefined {
  const read = hijriOf({ hijri: next });
  if (read.show === undefined && read.adjust === undefined) {
    const stored = typeof doc === 'object' && doc !== null ? (doc as Record<string, unknown>)['hijri'] : undefined;
    return stored === undefined ? undefined : null;
  }
  return sameHijri(read, hijriOf(doc)) ? undefined : read;
}
