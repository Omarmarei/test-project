/**
 * The search screen's English words that only search.js reads (RELAY step 102c, for room in
 * main.js: the screen went to search.js in step 96r0, its words stayed). search.js carries them
 * and adds them to the app's English when it opens (`addEnglish` in ./loaded.ts), as remote.js
 * adds its own (./en-remote.ts), so they cost main.js nothing. The header's button (`search.open`)
 * and the screen's title (`search.title`, which Settings › "Help" reads too) stay in ./en.ts.
 * ./en-licence.test.ts checks by the sources which file reads each key. Arabic keeps every key in
 * ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_SEARCH = {
  // The search screen (RELAY step 28a): the channels, movies and series whose names hold every word typed.
  'search.field': 'Channels, movies and series',
  'search.hint': 'Part of a name, in any language',
  'search.none': 'Nothing has these words.',
  'search.recent': 'Recent searches',
  'search.recentClear': 'Clear recent searches',
  'search.failed': "Couldn't search your sources.",
  'search.count': '{n, plural, one {# result} other {# results}}',
  // More matched than are listed: the best {n} are listed, of {total} that matched.
  'search.more': 'The best {n} of {total}',
  // The filter buttons at the field's end (step 92d): every kind, or one.
  'search.filterAll': 'All',
  'search.filterLive': 'Channels',
  'search.filterMovies': 'Movies',
  'search.filterSeries': 'Series',
  // With "All", a row of results per kind, each titled.
  'search.rowLive': 'Channels',
  'search.rowMovies': 'Movies',
  'search.rowSeries': 'Series',
  // Opened from a screen showing a category (step 92e): the line naming it, and its one button.
  'search.inCategory': 'In {name}',
  'search.everything': 'Search everything',
} as const;

/** The keys of search.js's words: part of the app's `MessageKey` (./en.ts). */
export type SearchKey = keyof typeof EN_SEARCH;
