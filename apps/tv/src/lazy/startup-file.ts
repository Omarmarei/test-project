import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { StartupFile, ViewersFile } from '../startup/startup';
import type { ViewersOptions } from '../startup/viewers-page';
import type { LazyFile } from './lazy-file';
import { createLazyFile } from './lazy-file';

/**
 * Main's loader of startup.js (RELAY step 81c1): the start's own screens ("Looking for your
 * backup", "Welcome back", "Who's watching?"), a lazy file the build writes from
 * apps/tv/src/startup/startup.ts. Its `import()`s live here, in main, because a lazy file may
 * depend only on main (tools/build/src/amd-loader.ts).
 *
 * At the start: no loading screen, the start's spinner stays up while it loads. A load that fails
 * rejects, and the start goes on without the file's screens (main.tsx's fallbacks).
 */
export function loadStartup(): Promise<StartupFile> {
  return import('../startup/startup').then((file) => file.openStartup());
}

/** The loading screen's id while startup.js loads for Settings › "Viewers" (licence.js's is `LICENCE_LOADING`). */
export const VIEWERS_LOADING = 'viewers-loading';

export interface ViewersHostOptions extends ViewersOptions {
  /** Default: the app's startup.js. */
  readonly load?: (options: ViewersOptions) => Promise<ViewersFile>;
  readonly timers?: SchedulerTimers;
}

export interface ViewersHost {
  /** The loading screen's phase and the file once loaded: the live screen paints both. */
  readonly file: LazyFile<ViewersFile>;
  /** Opens Settings › "Viewers" (step 81d1), after startup.js's loading screen the first time. Back on the loading screen opens nothing. */
  open(): void;
}

const loadViewers = (options: ViewersOptions): Promise<ViewersFile> => import('../startup/startup').then((file) => file.openViewers(options));

/** Settings › "Viewers" (step 81d1): startup.js behind its own loading screen (`createLazyFile`), the page made once. */
export function createViewersHost(options: ViewersHostOptions): ViewersHost {
  const load = options.load ?? loadViewers;
  const file = createLazyFile<ViewersFile>({ nav: options.nav, id: VIEWERS_LOADING, timers: options.timers, load: () => load(options) });
  return { file, open: () => file.use((opened) => opened.page.open()) };
}
