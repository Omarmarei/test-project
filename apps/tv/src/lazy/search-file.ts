import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { SearchFile } from '../search/search';
import type { SearchFrom, SearchOptions } from '../search/search-state';
import type { LazyFile } from './lazy-file';
import { createLazyFile } from './lazy-file';

/**
 * Main's host of search.js (RELAY step 96r0): the search screen, a lazy file the build writes from
 * apps/tv/src/search/search.ts. Its `import()` lives here, in main, because a lazy file may depend
 * only on main (tools/build/src/amd-loader.ts). The headers' "Search", the blue key and Home ask
 * this host: the first opening loads the file behind its own loading screen (`createLazyFile`:
 * quiet, then a spinner, then "Try again") and makes the search once; each one after that opens at once.
 */

/** The loading screen's id while search.js loads (remote.js's is `remote-loading`). */
export const SEARCH_LOADING = 'search-loading';

export interface SearchHostOptions extends SearchOptions {
  /** Default: the app's search.js. */
  readonly load?: (options: SearchOptions) => Promise<SearchFile>;
  /** The loading screen's timers (the search's own are `timers`). */
  readonly loadTimers?: SchedulerTimers;
}

export interface SearchHost {
  /** The loading screen's phase and the file once loaded: the live screen paints both. */
  readonly file: LazyFile<SearchFile>;
  /** Opens Search (`from`: the screen's kind and the category on show there). Back on the loading screen opens nothing. */
  open(from?: SearchFrom): void;
  /** A catalog swapped in: an open search runs again. Before the file is in there is none, and none is loaded for it. */
  catalogChanged(): void;
}

/** The app's search.js (the build names a lazy file after its module). */
const loadSearch = (options: SearchOptions): Promise<SearchFile> => import('../search/search').then((file) => file.openSearch(options));

export function createSearchHost(options: SearchHostOptions): SearchHost {
  const { load = loadSearch, loadTimers, ...given } = options;
  const file = createLazyFile<SearchFile>({ nav: options.nav, id: SEARCH_LOADING, timers: loadTimers, load: () => load(given) });
  return {
    file,
    open: (from) => file.use((opened) => opened.search.open(from)),
    catalogChanged: () => file.loaded.peek()?.search.catalogChanged(),
  };
}
