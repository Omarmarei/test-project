import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { CivilDay, HijriAdjust } from '@lablo/core';
import { hijriFromCivil } from '@lablo/core';
import type { LoadedProfile, ProfileEdit } from '@lablo/data';
import type { HijriDoc, PrayerDoc } from '@lablo/data/client';
import { hijriOf, prayerOf, prayerOffOf, sameHijri, samePrayer } from '@lablo/data/client';

/**
 * Main's prayer settings (RELAY step 69e1, architecture.md "Built in step 69e1"): the profile's
 * `prayer` (packages/data/src/prayer.ts) as a signal, for Settings › "Prayer times" and 69e2's
 * alert clock. The day's times from core's maths are `./day-times.ts`'s, in prayer.js and
 * settings.js since step 96a.
 *
 * - Read from the start's profile (`load`), checked (`prayerOf`).
 * - **A change shows at once**, as `prayerOf` reads it back, then goes to the profile whole; the
 *   settings shown again write nothing. After the last write's answer (or failure) the profile is
 *   read again, so a write that failed shows here too; a read that went out before a newer write is
 *   dropped, and one that finds the settings shown keeps them (their readers aren't woken).
 * - **The TV's date** (`civilDay`), and whether it falls in the Hijri month of Ramadan
 *   (`isRamadan`), with the viewer's Hijri adjust (step 69f2): the day's times take both.
 * - **The Hijri date's settings** (step 69f2, the profile's `hijri`): shown beside the clock, and
 *   the adjust (`adjust`: −1, 0 or +1 days on Umm al-Qura's table) that the times, the alert
 *   clock and the Ramadan countdowns all take. Written as the prayer settings are, each field
 *   with its own writes (a read after one field's write shows only that field).
 *
 * Main-safe: settings.js imports this module free (main imports it for the store).
 */

export interface PrayerStoreOptions {
  /** The profile's edit (the query worker): `true` when it wrote. */
  readonly edit: (edit: ProfileEdit) => Promise<boolean>;
  /** The profile as stored now: the settings are read again after the last write. */
  readonly read: () => Promise<LoadedProfile | null>;
}

export interface PrayerStore {
  /** The settings as last read or changed (`null`: no city chosen). */
  readonly settings: ReadonlySignal<PrayerDoc | null>;
  /** The Hijri date's settings as last read or changed (step 69f2; `{}`: the defaults). */
  readonly hijri: ReadonlySignal<HijriDoc>;
  /** The viewer's Hijri adjust (step 69f2): the times, the alert clock and the countdowns take it. */
  readonly adjust: ReadonlySignal<HijriAdjust>;
  /** The prayer feature on (step 69h; the profile's `prayerOff` absent): Off keeps every setting. */
  readonly enabled: ReadonlySignal<boolean>;
  /** What main's readers (the alert clock, the countdowns) take: the settings while on, else `null`. */
  readonly active: ReadonlySignal<PrayerDoc | null>;
  /** What the header's and the bar's Hijri date take: the Hijri settings while on, else `{}`. */
  readonly shownHijri: ReadonlySignal<HijriDoc>;
  /** The start's profile (`null`: none). */
  load(profile: LoadedProfile | null): void;
  /** New settings, whole (`null` takes them out): shown at once, then written. */
  set(next: PrayerDoc | null): void;
  /** New Hijri settings, whole (step 69f2; `{}`: the defaults): shown at once, then written. */
  setHijri(next: HijriDoc): void;
  /** The prayer feature on or off (step 69h): shown at once, then written. */
  setEnabled(on: boolean): void;
}

/** The TV's local date of the moment `ms`. */
export function civilDay(ms: number): CivilDay {
  const d = new Date(ms);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

/**
 * Whether `day` falls in the Hijri month of Ramadan (the Umm al-Qura table, with the viewer's
 * `adjust`: step 69f2; never outside the table).
 */
export function isRamadan(day: CivilDay, adjust: HijriAdjust): boolean {
  const hijri = hijriFromCivil(day, adjust);
  return hijri !== null && hijri.month === 9;
}

/**
 * A profile field's writer: `send(value)` writes it (`edit`), then, after the last write's answer
 * (or failure), reads the profile again and `show`s the field as stored; a read that went out
 * before a newer write is dropped.
 */
function writer<T>(options: PrayerStoreOptions, name: string, edit: (value: T) => ProfileEdit, show: (doc: unknown) => void): (value: T) => void {
  /** Bumps with each write sent: only the last one's read is taken. */
  let writes = 0;
  return (value: T): void => {
    writes += 1;
    const mine = writes;
    const readAgain = (): void => {
      if (mine !== writes) return;
      options.read().then(
        (profile) => {
          if (mine === writes && profile !== null) show(profile.doc);
        },
        (error: unknown) => console.warn(`The ${name} could not be read again`, error),
      );
    };
    options.edit(edit(value)).then(readAgain, (error: unknown) => {
      console.warn(`The ${name} were not kept`, error);
      readAgain();
    });
  };
}

export function createPrayerStore(options: PrayerStoreOptions): PrayerStore {
  const settings = signal<PrayerDoc | null>(null);
  const hijri = signal<HijriDoc>({});
  const adjust = computed<HijriAdjust>(() => hijri.value.adjust ?? 0);
  const enabled = signal(true);
  const active = computed(() => (enabled.value ? settings.value : null));
  const NO_HIJRI: HijriDoc = {};
  const shownHijri = computed(() => (enabled.value ? hijri.value : NO_HIJRI));

  const show = (next: PrayerDoc | null): void => {
    if (!samePrayer(settings.peek(), next)) settings.value = next;
  };
  const showHijri = (next: HijriDoc): void => {
    if (!sameHijri(hijri.peek(), next)) hijri.value = next;
  };

  const send = writer<PrayerDoc | null>(options, 'prayer settings', (prayer) => ({ kind: 'prayer', prayer }), (doc) => show(prayerOf(doc)));
  const sendHijri = writer<HijriDoc>(options, 'Hijri date settings', (value) => ({ kind: 'hijri', hijri: value }), (doc) => showHijri(hijriOf(doc)));
  const sendEnabled = writer<boolean>(
    options,
    'prayer switch settings',
    (on) => ({ kind: 'prayerOff', off: !on }),
    (doc) => {
      enabled.value = !prayerOffOf(doc);
    },
  );

  return {
    settings,
    hijri,
    adjust,
    enabled,
    active,
    shownHijri,
    load(profile: LoadedProfile | null): void {
      settings.value = profile === null ? null : prayerOf(profile.doc);
      hijri.value = profile === null ? {} : hijriOf(profile.doc);
      enabled.value = profile === null || !prayerOffOf(profile.doc);
    },
    set(next: PrayerDoc | null): void {
      const read = next === null ? null : prayerOf({ prayer: next });
      // (Settings that read as none, or the ones shown, change nothing.)
      if ((next !== null && read === null) || samePrayer(settings.peek(), read)) return;
      settings.value = read;
      send(read);
    },
    setHijri(next: HijriDoc): void {
      const read = hijriOf({ hijri: next });
      // (The ones shown change nothing.)
      if (sameHijri(hijri.peek(), read)) return;
      hijri.value = read;
      sendHijri(read);
    },
    setEnabled(on: boolean): void {
      if (enabled.peek() === on) return;
      enabled.value = on;
      sendEnabled(on);
    },
  };
}
