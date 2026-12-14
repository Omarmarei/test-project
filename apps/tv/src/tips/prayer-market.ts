import type { AlertedPrayer, PrayerAlert, PrayerDoc } from '@lablo/data/client';
import { ALERTED_PRAYERS } from '@lablo/data/client';
import type { CityChoice } from '../cities/city-picker';

/**
 * Who is offered prayer times (RELAY step 96j2, docs/design/ux-pass.md L5), in main and pure: no
 * file loads to decide, so a TV that gets no offer loads nothing. Also read by the welcome tour
 * (U1, step 96j5: its second card) and Home's shelf (L6).
 */

/** The Gulf countries (ISO 3166 codes): their TVs are offered prayer times whatever the language. */
export const GULF = ['SA', 'AE', 'KW', 'QA', 'BH', 'OM'] as const;

export type GulfCountry = (typeof GULF)[number];

/** The TV's country as a Gulf country, or null (another, or a TV that can't say). */
export function gulfCountry(country: string | null): GulfCountry | null {
  if (country === null) return null;
  const code = country.toUpperCase();
  for (const gulf of GULF) if (gulf === code) return gulf;
  return null;
}

/** Whether prayer times are offered: the app in Arabic, or a Gulf TV. */
export function prayerMarket(language: string, country: string | null): boolean {
  return language === 'ar' || gulfCountry(country) !== null;
}

export interface PrayerOfferFacts {
  /** The app's language now (`en`, `ar`, …). */
  readonly language: string;
  /** The TV's country (`platform.info().country`), or null. */
  readonly country: string | null;
  /** The profile has a prayer city (`prayer`): the feature is set up. */
  readonly city: boolean;
  /** The viewer switched the feature off (`prayerOff`). */
  readonly off: boolean;
  /** A kids viewer watches. */
  readonly kids: boolean;
  /** A channel was played before this start (the profile's last channels): never the setup's start. */
  readonly played: boolean;
  /** Today is in Ramadan (`isRamadan`). */
  readonly ramadan: boolean;
}

/** The tips' ids of the two offers (in the profile's `tipsShown` once shown, and in the usage report's `TIP_IDS`). */
export type PrayerOfferId = 'prayer-offer' | 'prayer-ramadan';

/**
 * The offer this start may make, or null: the Ramadan card in Ramadan, else the plain offer. Only
 * for a prayer market (`prayerMarket`), with no city and the feature not switched off, for an adult
 * viewer, and once a channel has played (never during setup). The start's tip budget still decides
 * (one tip a start; never an id shown already).
 */
export function prayerOfferFor(facts: PrayerOfferFacts): PrayerOfferId | null {
  if (!prayerMarket(facts.language, facts.country) || facts.city || facts.off || facts.kids || !facts.played) return null;
  return facts.ramadan ? 'prayer-ramadan' : 'prayer-offer';
}

/**
 * The prayer settings an offer stores for the city picked (step 96j3): the method its country
 * starts with, and a notice at each of the five prayers. Never a pause or a mute: an offer the
 * viewer answered with one press doesn't stop their picture.
 */
export function offeredPrayer(choice: CityChoice): PrayerDoc {
  const alerts: Partial<Record<AlertedPrayer, PrayerAlert>> = {};
  for (const prayer of ALERTED_PRAYERS) alerts[prayer] = { kind: 'notice' };
  return { city: choice.city, method: choice.method, alerts };
}
