import { describe, expect, it } from 'vitest';
import { openCities } from '../cities/cities';
import { COUNTRIES } from '../cities/countries';
import { CITY_DATA } from '../cities/cities-data';
import { createCityBook, parseCities } from '../cities/city-book';
import { appI18n } from '../i18n';
import { MAIN_CITY, mainCity } from './main-city';
import type { PrayerOfferFacts } from './prayer-market';
import { GULF, gulfCountry, offeredPrayer, prayerMarket, prayerOfferFor } from './prayer-market';
import { openTips } from './tips';

// RELAY step 96j2 (docs/design/ux-pass.md L5): who is offered prayer times, and the offer's one-press city.

/** An English TV in Saudi Arabia after its first channel: offered. */
const BASE: PrayerOfferFacts = { language: 'en', country: 'SA', city: false, off: false, kids: false, played: true, ramadan: false };
const facts = (change: Partial<PrayerOfferFacts>): PrayerOfferFacts => ({ ...BASE, ...change });

describe('prayerMarket', () => {
  it('is the app in Arabic, or a Gulf TV', () => {
    expect(prayerMarket('ar', 'US')).toBe(true);
    expect(prayerMarket('ar', null)).toBe(true);
    expect(prayerMarket('en', 'AE')).toBe(true);
    expect(prayerMarket('fr', 'om')).toBe(true);
    expect(prayerMarket('en', 'US')).toBe(false);
    expect(prayerMarket('en', 'EG')).toBe(false);
    expect(prayerMarket('es', null)).toBe(false);
  });

  it('knows the six Gulf countries, in any case, and nothing else', () => {
    expect(GULF.map((code) => gulfCountry(code.toLowerCase()))).toEqual(['SA', 'AE', 'KW', 'QA', 'BH', 'OM']);
    expect(gulfCountry('YE')).toBeNull();
    expect(gulfCountry('')).toBeNull();
    expect(gulfCountry(null)).toBeNull();
  });
});

describe('prayerOfferFor', () => {
  it('offers an Arabic TV outside the Gulf, and a Gulf TV in English', () => {
    expect(prayerOfferFor(facts({ language: 'ar', country: 'US' }))).toBe('prayer-offer');
    expect(prayerOfferFor(facts({ language: 'en', country: 'SA' }))).toBe('prayer-offer');
  });

  it('offers nothing to an English TV in the US', () => {
    expect(prayerOfferFor(facts({ language: 'en', country: 'US' }))).toBeNull();
  });

  it('offers nothing once a city is set, the feature is off, to a kids viewer, or before the first channel', () => {
    expect(prayerOfferFor(facts({ city: true }))).toBeNull();
    expect(prayerOfferFor(facts({ off: true }))).toBeNull();
    expect(prayerOfferFor(facts({ kids: true }))).toBeNull();
    expect(prayerOfferFor(facts({ played: false }))).toBeNull();
  });

  it('makes the Ramadan offer in Ramadan, under the same conditions', () => {
    expect(prayerOfferFor(facts({ ramadan: true }))).toBe('prayer-ramadan');
    expect(prayerOfferFor(facts({ ramadan: true, language: 'ar', country: null }))).toBe('prayer-ramadan');
    expect(prayerOfferFor(facts({ ramadan: true, city: true }))).toBeNull();
    expect(prayerOfferFor(facts({ ramadan: true, country: 'US' }))).toBeNull();
  });
});

describe('MAIN_CITY', () => {
  const book = createCityBook(parseCities(CITY_DATA), COUNTRIES);

  it("names each Gulf country's main city in cities.js, in that country", () => {
    const named = GULF.map((code) => {
      const city = book.byId(MAIN_CITY[code]);
      return [code, city?.en, city?.country];
    });
    expect(named).toEqual([
      ['SA', 'Riyadh', 'SA'],
      ['AE', 'Dubai', 'AE'],
      ['KW', 'Kuwait City', 'KW'],
      ['QA', 'Doha', 'QA'],
      ['BH', 'Manama', 'BH'],
      ['OM', 'Muscat', 'OM'],
    ]);
    // Each has its Arabic name (the offer's button in Arabic).
    expect(GULF.every((code) => (book.byId(MAIN_CITY[code])?.ar ?? '') !== '')).toBe(true);
  });

  it('gives the TV country’s city, and none outside the Gulf or for a TV that can’t say', () => {
    expect(mainCity(book, 'sa')?.en).toBe('Riyadh');
    expect(mainCity(book, 'QA')?.en).toBe('Doha');
    expect(mainCity(book, 'US')).toBeNull();
    expect(mainCity(book, null)).toBeNull();
  });
});

// RELAY step 96j3: the offer's cards (tips.js, on cities.js as main passes it) and what a city stores.
describe("tips.js' prayer offer", () => {
  const cities = openCities();
  const file = openTips();
  const RIYADH = 108410;

  it('on a Saudi TV: Riyadh by name in the page’s language first, then "Another city" and "Not now"; Riyadh as the picker stores it', () => {
    const offer = file.prayerOffer(cities, 'SA');
    expect(offer.card.actions).toEqual(['show', 'other', 'later']);
    expect(offer.card.target).toBeUndefined();
    expect(offer.card.text(appI18n('en-US'))).toEqual({
      title: 'Prayer times for your city',
      message: "Lablo can show the day's prayer times and a short notice at each prayer. Pick your city once.",
      labels: ['Riyadh', 'Another city', 'Not now'],
    });
    expect(offer.card.text(appI18n('ar-SA')).labels).toEqual(['الرياض', 'مدينة أخرى', 'ليس الآن']);
    // French reads the English name: cities.js has English and Arabic alone.
    expect(offer.card.text(appI18n('fr-FR')).labels[0]).toBe('Riyadh');
    expect(offer.choice).toEqual(cities.choice(cities.book.byId(RIYADH)!));
    expect(offer.choice).toMatchObject({ city: { id: RIYADH, country: 'SA', label: { en: 'Riyadh, Saudi Arabia' } }, method: 'ummAlQura' });
    expect(file.prayerOffer(cities, 'ae').choice?.city.id).toBe(MAIN_CITY.AE);
  });

  it('with no city for the country (an Arabic TV elsewhere, or one that can’t say): "Choose your city" and "Not now"', () => {
    for (const country of ['US', null]) {
      const offer = file.prayerOffer(cities, country);
      expect(offer.choice).toBeNull();
      expect(offer.card.actions).toEqual(['other', 'later']);
      expect(offer.card.text(appI18n('en-US')).labels).toEqual(['Choose your city', 'Not now']);
      expect(offer.card.text(appI18n('ar-SA')).labels).toEqual(['اختر مدينتك', 'ليس الآن']);
    }
  });

  // RELAY step 96j4: the Ramadan card.
  it('in Ramadan: Iftar and Suhoor beside the clock, "Choose your city" (the picker) and "Not now"; no city button', () => {
    const card = file.prayerRamadan();
    expect(card.actions).toEqual(['other', 'later']);
    expect(card.target).toBeUndefined();
    expect(card.text(appI18n('en-US'))).toEqual({
      title: 'Iftar and Suhoor beside the clock',
      message: 'Pick your city once, and Lablo shows the time left to Iftar and to the end of Suhoor beside the clock, with a short notice at each prayer.',
      labels: ['Choose your city', 'Not now'],
    });
    expect(card.text(appI18n('ar-SA'))).toEqual({
      title: 'موعد الإفطار والإمساك بجانب الساعة',
      message: 'اختر مدينتك مرة واحدة، فيعرض لابلو الوقت المتبقي للإفطار والإمساك بجانب الساعة، مع تنبيه قصير عند كل صلاة.',
      labels: ['اختر مدينتك', 'ليس الآن'],
    });
    // Not a card of the shared table: main asks for it by name.
    expect(file.card('prayer-ramadan')).toBeNull();
  });

  it('"Prayer times are on": the city as stored, in the page’s language; OK alone', () => {
    const choice = cities.choice(cities.book.byId(RIYADH)!);
    const done = file.prayerDone(choice);
    expect(done.actions).toEqual(['ok']);
    expect(done.target).toBeUndefined();
    expect(done.text(appI18n('en-US', { isolate: false }))).toEqual({
      title: 'Prayer times are on',
      message: "A notice shows at each prayer time in Riyadh, Saudi Arabia. The day's times are in Prayer times, in Settings.",
      labels: ['OK'],
    });
    expect(done.text(appI18n('ar-SA', { isolate: false })).message).toContain(choice.city.label.ar);
  });

  it('stores the city, its method and a notice at each of the five prayers: never a pause or a mute', () => {
    const choice = cities.choice(cities.book.byId(RIYADH)!);
    expect(offeredPrayer(choice)).toEqual({
      city: choice.city,
      method: 'ummAlQura',
      alerts: { fajr: { kind: 'notice' }, dhuhr: { kind: 'notice' }, asr: { kind: 'notice' }, maghrib: { kind: 'notice' }, isha: { kind: 'notice' } },
    });
  });
});
