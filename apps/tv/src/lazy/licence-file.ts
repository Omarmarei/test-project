import type { Navigator } from '@lablo/ui';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { LicenceFile, LicenceFileOptions } from '../licence/screens/licence';
import type { LazyFile } from './lazy-file';
import { createLazyFile } from './lazy-file';

/**
 * Main's host of licence.js (RELAY step 72b): the lazy file of the licence's screens, from
 * apps/tv/src/licence/screens/licence.ts. Its `import()` lives here, in main, because a lazy file
 * may depend only on main (tools/build/src/amd-loader.ts): Settings › "Licence" (settings.js)
 * asks this host to open the page, and main's lock trigger (step 72c) to show the lock card.
 *
 * The first opening loads the file behind its own loading screen (`createLazyFile`: quiet, then a
 * spinner, then "Try again"), and makes the page and the card once on main's licence schedule;
 * each opening after that opens them at once.
 */

/** The loading screen's id while licence.js loads (settings.js's is `LOADING_SCREEN`, cities.js's `CITIES_LOADING`). */
export const LICENCE_LOADING = 'licence-loading';

export interface LicenceFileHostOptions extends LicenceFileOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  /** Default: the app's licence.js. */
  readonly load?: (options: LicenceFileOptions) => Promise<LicenceFile>;
  readonly timers?: SchedulerTimers;
}

export interface LicenceFileHost {
  /** The loading screen's phase and the file once loaded: the live screen paints both. */
  readonly file: LazyFile<LicenceFile>;
  /** Opens the Licence page (after licence.js's loading screen the first time). Back on the loading screen opens nothing. */
  open(): void;
  /** Shows the lock card (after licence.js's loading screen the first time). */
  lock(): void;
  /**
   * Opens the Buy screen (after licence.js's loading screen the first time), or the Licence page
   * where this TV has none: the trial's warning's Buy (step 96h2, licence/licence-warn.ts).
   */
  buy(): void;
}

/** The app's licence.js (the build names a lazy file after its module). */
const loadLicence = (options: LicenceFileOptions): Promise<LicenceFile> => import('../licence/screens/licence').then((file) => file.openLicence(options));

export function createLicenceFileHost(options: LicenceFileHostOptions): LicenceFileHost {
  const { nav, licence, settings, connection, who, rootBack, leave, household, platform } = options;
  const load = options.load ?? loadLicence;
  // (A kids viewer's card has "Who's watching?", step 81e2; an offline card "Check the connection", step 96k3.)
  const file = createLazyFile<LicenceFile>({
    nav,
    id: LICENCE_LOADING,
    timers: options.timers,
    load: () => load({ nav, licence, settings, ...(connection === undefined ? {} : { connection }), ...(who === undefined ? {} : { who }), rootBack, leave, household, platform }),
  });
  return {
    file,
    open: () => file.use((opened) => opened.page.open()),
    lock: () => file.use((opened) => opened.lock.open()),
    buy: () => file.use((opened) => (opened.page.buy !== null ? opened.page.buy.open() : opened.page.open())),
  };
}
