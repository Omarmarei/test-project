import type { City, CityBook } from '../cities/city-book';
import type { GulfCountry } from './prayer-market';
import { gulfCountry } from './prayer-market';

/**
 * The prayer offer's one-press city (RELAY step 96j2, docs/design/ux-pass.md L5), in tips.js: each
 * Gulf country's main city by its GeoNames id, a fixed table (the largest city by population can
 * be a suburb). `main-city.test.ts` pins each id to its name in cities.js.
 */
export const MAIN_CITY: Readonly<Record<GulfCountry, number>> = {
  SA: 108410, // Riyadh
  AE: 292223, // Dubai
  KW: 285787, // Kuwait City
  QA: 290030, // Doha
  BH: 290340, // Manama
  OM: 287286, // Muscat
};

/** The TV country's main city in `book` (cities.js), or null: not a Gulf country, or a TV that can't say. */
export function mainCity(book: Pick<CityBook, 'byId'>, country: string | null): City | null {
  const gulf = gulfCountry(country);
  return gulf === null ? null : book.byId(MAIN_CITY[gulf]);
}
