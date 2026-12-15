import type { ReadonlySignal } from '@preact/signals';
import type { CatalogItem, SearchHit } from '@lablo/core';
import { SEARCH_LIMIT } from '@lablo/core';
import type { LocateRequest, LocatedChannel } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import { isEditable } from '@lablo/ui';
import type { AlertHost } from '../alerts/alert-host';
import type { SchedulerTimers } from '../data/refresh-scheduler';
import type { FoundChannel } from '../live/live-state';
import { storedSources } from '../onboarding/engine-loader';
import { foundOf } from '../reminders/reminder-watch';
import type { SearchEngine } from '../search/search-state';
import type { PhoneLineupEngine } from '../remote/phone-lineup';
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

/** What main has for a phone's keys (step 78b1, remote.js's `phone-keys.ts`). */
export interface RemoteKeySources {
  /** The gate's view (`null`: the app runs). */
  readonly gate: ReadonlySignal<unknown>;
  readonly alerts: Pick<AlertHost, 'shown' | 'binding'>;
  /** The TV's own keyboard (ui's shared one): a phone's text closes it (step 78c). */
  readonly keyboard: () => { readonly isOpen: boolean; dismiss(): void };
  /** The element with the DOM focus (`document.activeElement`). */
  readonly focused: () => EventTarget | null;
  /** What a remote key tells the live screen and the player. */
  readonly activity: () => void;
  readonly lifecycle: (listener: (event: LifecycleEvent) => void) => () => void;
}

/**
 * remote.js's view of main for a phone's keys: the gate on show, the alert host's navigator while an
 * alert shows, the TV's keyboard open or a text field focused, the remote's activity, the lifecycle.
 */
export function remoteKeys(sources: RemoteKeySources): RemoteFileOptions['keys'] {
  return {
    gated: () => sources.gate.peek() !== null,
    alert: () => (sources.alerts.shown.peek() === null ? null : sources.alerts.binding.nav),
    typing: () => sources.keyboard().isOpen || isEditable(sources.focused()),
    keyboard: () => sources.keyboard(),
    activity: () => sources.activity(),
    lifecycle: (listener) => sources.lifecycle(listener),
  };
}

/** What main has for a phone's search (step 78d, remote.js's `phone-search.ts`). */
export interface RemoteSearchSources {
  /** The data engine, as the TV's search uses it (no programmes on now: a phone lists names). */
  readonly engine: Pick<SearchEngine, 'profile' | 'find' | 'items'>;
  /** The licence's lock holds (step 72c). */
  readonly locked: () => boolean;
  /** OK on a hit of the TV's search (its `select`): a channel plays from its group, a movie's or a series' details open. */
  readonly open: (item: CatalogItem, hit: SearchHit) => void;
}

/**
 * remote.js's view of main for a phone's search: the TV's search over the profile's sources in its
 * order, at most `SEARCH_LIMIT` hits (as the search screen asks), the hits' items, the licence's
 * lock and what OK on a hit opens.
 */
export function remoteSearch(sources: RemoteSearchSources): RemoteFileOptions['search'] {
  const { engine } = sources;
  return {
    find: (query, kinds) =>
      engine.profile().then((profile) => {
        const order = storedSources(profile).map((s) => s.id);
        return engine.find(kinds === undefined ? { query, sources: order, limit: SEARCH_LIMIT } : { query, kinds: kinds.slice(), sources: order, limit: SEARCH_LIMIT });
      }),
    items: (refs) => engine.items(refs),
    locked: () => sources.locked(),
    open: (item, hit) => sources.open(item, hit),
  };
}

/** What main has for a phone's lineup (step 78e1, remote.js's `phone-lineup.ts`). */
export interface RemoteLineupSources {
  /** The data engine, as the TV's screens read the lineup, and a channel's place by its key. */
  readonly engine: PhoneLineupEngine & { located(req: LocateRequest): Promise<LocatedChannel | null> };
  /** The licence's lock holds (step 72c). */
  readonly locked: () => boolean;
  /** Plays a channel from its group, over any screen and over the player (main's `playPicked`: the player closes first). */
  readonly playFound: (found: FoundChannel) => void;
}

/**
 * remote.js's view of main for a phone's lineup: the data engine, the licence's lock, and a
 * channel's tap played as a reminder's Watch (`located`, then `playFound` from its group).
 */
export function remoteLineup(sources: RemoteLineupSources): RemoteFileOptions['lineup'] {
  const { engine } = sources;
  return {
    engine,
    locked: () => sources.locked(),
    locate: (key) => engine.located({ key }),
    open: (channel) => sources.playFound(foundOf(channel)),
  };
}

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
  /** The TV keyboard's "Phone" key (step 96x): the companion's `type`, behind the same loading screen. */
  type(): void;
}

/** The app's remote.js (the build names a lazy file after its module). */
const loadRemote = (options: RemoteFileOptions): Promise<RemoteFile> => import('../remote/remote').then((file) => file.openRemote(options));

export function createRemoteFileHost(options: RemoteFileHostOptions): RemoteFileHost {
  const { nav, session, relay, api, lang, keys, sound, search, lineup, edits, alerts, pin, tv, trusted, connected, settings } = options;
  const load = options.load ?? loadRemote;
  const file = createLazyFile<RemoteFile>({ nav, id: REMOTE_LOADING, timers: options.timers, load: () => load({ nav, session, relay, api, lang, keys, sound, search, lineup, edits, alerts, pin, tv, trusted, connected, settings }) });
  return {
    file,
    open: () => file.use((opened) => opened.companion.open()),
    type: () => file.use((opened) => opened.companion.type()),
  };
}
