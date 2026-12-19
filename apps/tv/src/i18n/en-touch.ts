/**
 * The touch app's English words that only touch.js reads (RELAY step 103b1): a phone or tablet
 * loads touch.js, a TV never does, so they cost a TV's main.js nothing. touch.js adds them to the
 * app's English when it opens (`addEnglish` in ./loaded.ts), as search.js adds its own
 * (./en-search.ts). ./en-licence.test.ts checks by the sources that only touch.js reads them.
 * Arabic, French and Spanish keep every key in their catalogs.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_TOUCH = {
  // The tab bar's tab for movies and series (step 103b1).
  'touch.library': 'Library',
  // The tab bar's tab for search (step 103b3): its own word, since French's "Rechercher" (the TV's button) was cut in a phone's tab.
  'touch.search': 'Search',
} as const;

/** The keys of touch.js's words: part of the app's `MessageKey` (./en.ts). */
export type TouchKey = keyof typeof EN_TOUCH;
