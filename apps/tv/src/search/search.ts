import { EN_SEARCH } from '../i18n/en-search';
import { addEnglish } from '../i18n/loaded';
import type { Search, SearchOptions } from './search-state';
import { SEARCH_SCREEN, createSearch } from './search-state';
import { SearchScreen } from './SearchScreen';

/**
 * search.js (RELAY step 96r0): the search screen, a lazy file the build writes from this module.
 * main.js loads it the first time Search opens (apps/tv/src/lazy/search-file.ts), so nothing main.js
 * holds may import the state or the view statically (tools/build/src/lazy-files.ts). The header
 * button's icon (icon.tsx) stays in main.js: the live screen and the movies draw it.
 */
export interface SearchFile {
  readonly search: Search;
  /** The screens on the live navigator `Screen` paints, instead of the live screen. */
  readonly screens: readonly string[];
  readonly Screen: typeof SearchScreen;
}

export function openSearch(options: SearchOptions): SearchFile {
  // search.js's English words (step 102c), in before its screen paints: main paints it only once this answers.
  addEnglish(EN_SEARCH);
  return { search: createSearch(options), screens: [SEARCH_SCREEN], Screen: SearchScreen };
}
