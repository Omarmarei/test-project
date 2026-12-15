import type { LoadedProfile } from '@lablo/data';
import type { ViewerAnswer } from '@lablo/data/client';
import { parentalOf } from '@lablo/data/client';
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

/** What a start without the picker needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface UnaskedEngine {
  setViewer(id: string): Promise<ViewerAnswer>;
  profile(): Promise<LoadedProfile | null>;
}

/**
 * The profile a start goes on with when startup.js didn't load, so "Who's watching?" can't ask:
 * `profile`, the stored viewer's view; where an adult's start needs the PIN (RELAY step 96u:
 * a PIN, its switch on, a kids viewer), the first kids viewer's instead, never an adult's. Main
 * reads the viewers raw: the worker's `no-viewer` says one isn't a viewer. Rejects when the
 * worker fails there; with nothing to guard it is asked nothing.
 */
export function startUnasked(engine: UnaskedEngine, profile: LoadedProfile): Promise<LoadedProfile> {
  const { pin, adults } = parentalOf(profile.doc);
  const viewers = (profile.doc as { viewers?: unknown }).viewers;
  if (profile.kids === true || pin === null || !adults || !Array.isArray(viewers)) return Promise.resolve(profile);
  const from = (at: number): Promise<LoadedProfile> => {
    for (let i = at; i < viewers.length; i += 1) {
      const viewer = viewers[i] as { id?: unknown; kind?: unknown } | null;
      if (typeof viewer !== 'object' || viewer === null || viewer.kind !== 'kids') continue;
      return engine.setViewer(viewer.id as string).then((answer) => {
        if (answer.result !== 'ok') return from(i + 1);
        return engine.profile().then((read) => {
          if (read === null || read.kids !== true) throw new Error("The kids profile's view could not be read");
          return read;
        });
      });
    }
    return Promise.resolve(profile);
  };
  return from(0);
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
  /** Opens Settings › "Viewers" (step 81d1), after startup.js's loading screen the first time. Back on the loading screen opens nothing. `kids`: as `ViewersPage.open`'s (step 96v). */
  open(kids?: { closed(): void }): void;
}

const loadViewers = (options: ViewersOptions): Promise<ViewersFile> => import('../startup/startup').then((file) => file.openViewers(options));

/** Settings › "Viewers" (step 81d1): startup.js behind its own loading screen (`createLazyFile`), the page made once. */
export function createViewersHost(options: ViewersHostOptions): ViewersHost {
  const load = options.load ?? loadViewers;
  const file = createLazyFile<ViewersFile>({ nav: options.nav, id: VIEWERS_LOADING, timers: options.timers, load: () => load(options) });
  return { file, open: (kids) => file.use((opened) => opened.page.open(kids)) };
}
