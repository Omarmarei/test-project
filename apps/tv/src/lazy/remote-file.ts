import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { RemoteFile, RemoteFileOptions } from '../remote/remote';
import type { LazyFile } from './lazy-file';
import { createLazyFile } from './lazy-file';

/**
 * Main's host of remote.js (RELAY step 78a1): the lazy file of the phone remote's TV side, from
 * apps/tv/src/remote/remote.ts. Its `import()` lives here, in main, because a lazy file may depend
 * only on main (tools/build/src/amd-loader.ts): Settings › "Phone remote" (settings.js) and the
 * live list's yellow key ask this host to open the screen.
 *
 * The first opening loads the file behind its own loading screen (`createLazyFile`: quiet, then a
 * spinner, then "Try again") and makes the companion once; each opening after that opens its
 * screen at once.
 */

/** The loading screen's id while remote.js loads (licence.js's is `licence-loading`). */
export const REMOTE_LOADING = 'remote-loading';

export interface RemoteFileHostOptions extends RemoteFileOptions {
  /** Default: the app's remote.js. */
  readonly load?: (options: RemoteFileOptions) => Promise<RemoteFile>;
  readonly timers?: SchedulerTimers;
}

export interface RemoteFileHost {
  /** The loading screen's phase and the file once loaded: the live screen paints both. */
  readonly file: LazyFile<RemoteFile>;
  /** Opens the phone remote's screen (after remote.js's loading screen the first time). Back on the loading screen opens nothing. */
  open(): void;
}

/** The app's remote.js (the build names a lazy file after its module). */
const loadRemote = (options: RemoteFileOptions): Promise<RemoteFile> => import('../remote/remote').then((file) => file.openRemote(options));

export function createRemoteFileHost(options: RemoteFileHostOptions): RemoteFileHost {
  const { nav, session, relay, api, lang, keys } = options;
  const load = options.load ?? loadRemote;
  const file = createLazyFile<RemoteFile>({ nav, id: REMOTE_LOADING, timers: options.timers, load: () => load({ nav, session, relay, api, lang, keys }) });
  return {
    file,
    open: () => file.use((opened) => opened.companion.open()),
  };
}
