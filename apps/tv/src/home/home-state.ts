import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey, DeviceTier } from '@lablo/core';
import type { KeyItemsRequest, LastChannel, LoadedProfile, RecentItem, RecentRequest } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import type { Focus, Navigator, Screen, Viewport, ZoneSpec } from '@lablo/ui';
import { LAYOUT, SCREEN, fits } from '@lablo/ui';
import type { Details, DetailsEngine, DetailsFollow, DetailsReminders } from '../guide/programme-details';
import { createDetails } from '../guide/programme-details';
import type { Timers } from '../live/live-state';
import { HEADER_HOME, HEADER_MOVIES, HEADER_SEARCH, HEADER_SERIES, HEADER_SETTINGS, KEY_BATCH, liveSizes, whoAt } from '../live/live-state';
import type { ViewerBadge } from '../live/viewer-badge';
import type { MovieShares } from '../movies/movie-progress';
import { CONTINUE_MAX } from '../movies/movies-state';
import { POSTER_TIERS, PosterLoader } from '../movies/posters';
import { storedSources } from '../onboarding/engine-loader';
import type { ArchiveProgramme } from '../player/catchup';
import { canWatchFromStart } from '../player/catchup';
import type { HomeMore, MoreTile } from './home-more';

/**
 * Home (RELAY step 28b1, architecture.md §1.2 "Built in step 28b1"): shelves of poster tiles,
 * pushed on the live navigator by the header's "Home" and painted instead of the live screen.
 * The app still opens on the live screen.
 *
 *   coming    ("Coming up for you": the reminders not ended, soonest first; step 68e2)
 *   continue  ("Continue watching": movies and shows left part way, newest first)
 *   channels  ("Recent channels": the channels played last, newest first; step 28b2)
 *   movies    ("Recently added movies": the newest movies across the sources)
 *   series    ("Recently updated series": the shows the panels changed last)
 *   more      ("Get more from Lablo": up to three features not used yet, then "Hide this row"; step 96q1)
 *   retry     ("Try again" after a failed read)
 *
 * - **The shelves:** at most `HOME_SHELF_MAX` tiles each, read on each opening. "Continue
 *   watching" is `progress.unfinished()`'s order: one `itemsByKey` per kind (movies; shows and a
 *   playlist's episodes), merged back into that order (`mergeByKeys`). The other two are the
 *   query worker's `recent` of each kind (a playlist's items have no date: none from one). A shelf
 *   with nothing isn't shown; with nothing at all the screen says so in one line.
 * - **Recent channels** (step 28b2): the player memory's channels played last (`channels`, the
 *   profile's version 7 list, kept up to date as channels play) from the stored sources, as
 *   landscape channel tiles (the logo, else the name); those the query worker still gives (step
 *   38b: never a locked one while the session is locked). OK plays one from its group on the live
 *   list (`play`: `Live.playKept`), the player over Home; Back from it returns to Home, where
 *   the channel now leads the shelf, the focus on it.
 * - **Coming up for you** (step 68e2): main's reminders (`coming.list`) not ended at the read's
 *   minute, in their order (start, then key), each whose channel the query worker gives (one
 *   `itemsByKey` for their keys: gone or locked now, left out), as landscape channel tiles. OK opens
 *   the guide's details over Home under their own id (`HOME_DETAILS`), the buttons by the clock at
 *   OK: "Remind me" for one to come, "Watch live" and "Start over" on air, no "Guide channel";
 *   Watch and Start over go to `coming.watch` once the dialog has closed (the player over Home).
 *   Read again alone whenever main's list changes while Home shows a shelf or none (also under the
 *   dialog or the player: an alert's minute, "Reminder set", "Remind me of all"'s adds).
 * - **Get more from Lablo** (step 96q1, ux-pass L6; `home-more.ts`): main's tiles for the profile
 *   (none for a kids viewer), landscape tiles with an icon. OK opens the feature over Home; its tile
 *   goes once it is used, read again each time Home is back on top, and when `more.used` changes.
 *   "Hide this row" takes the row away for good, at once. The row gone, the focus goes to the shelf
 *   above it, at its place, else to the header. With this shelf alone the screen says the empty
 *   line above it.
 * - **Keys:** LEFT/RIGHT along a shelf (mirrored in Arabic), UP/DOWN between the shelves shown,
 *   each keeping its place. OK on a tile: `select` (a movie's details, a show's details, as on
 *   their own screens); Back from them returns to the tile. Back on Home closes it: the live
 *   screen's header keeps the focus on "Home".
 * - **The header's buttons** (step 96p1, ux-pass W6; with `header`): the live header's, in its
 *   order and at its places (`HEADER_*`, `whoAt`), with "Live TV" where "Home" sits. UP from the
 *   first shelf shown (or from "Try again") goes to them, DOWN from them to the first shelf shown;
 *   a focus there stays there through a read. "Live TV" is Back. "Guide" (and the green and Guide
 *   keys) closes Home, then the guide opens on the live list's row (the guide belongs to the
 *   list); Movies, Series, Search (and the blue key), Settings and "Who's watching?" open over
 *   Home, so Back returns to it.
 * - **The shelves in view:** `sizes`' (`homeSizes`: `HOME_SHELVES` on the TV) at a time from `top`, which moves as little as it
 *   can to keep the focused shelf in view.
 * - **Read again:** "Continue watching" alone when Home is back on top after a save changed the
 *   places (`progress.version`, as the poster screens' `refreshContinued`), "Recent channels"
 *   alone when the channels played last changed (a new list from `channels.recent()`); every shelf on a
 *   catalog swap (`catalogChanged`). Either way the focus stays on its item when its shelf still
 *   has it, else on its place (clamped); its shelf gone, on the first shelf's first tile.
 * - **The posters** (`posters.ts`): asked once the view has rested, a few at a time, by tier: the
 *   focused shelf's tiles in view first, then the other shelf's.
 * - `pending` counts the reads in flight, a rest not over yet and the posters downloading: 0
 *   means the screen is settled (e2e).
 */

export const HOME_SCREEN = 'home';
export const HOME_COMING = 'coming';
export const HOME_CONTINUE = 'continue';
export const HOME_CHANNELS = 'channels';
export const HOME_MOVIES = 'movies';
export const HOME_SERIES = 'series';
/** "Get more from Lablo" (step 96q1, home-more.ts). */
export const HOME_MORE = 'more';
export const HOME_RETRY = 'retry';
/** The header's buttons (step 96p1): the live header's indexes, "Live TV" at `HEADER_HOME`. */
export const HOME_HEADER = 'header';
/** A programme's details over Home (step 68e2): the guide's dialog under its own id (the guide paints for `programme`). */
export const HOME_DETAILS = 'home-programme';

/** A shelf: its zone's id. */
export type ShelfId = typeof HOME_COMING | typeof HOME_CONTINUE | typeof HOME_CHANNELS | typeof HOME_MOVIES | typeof HOME_SERIES | typeof HOME_MORE;

/** The shelves, top to bottom ("Coming up for you" first: it runs out of time; "Get more from Lablo" last). */
export const SHELF_ORDER: readonly ShelfId[] = [HOME_COMING, HOME_CONTINUE, HOME_CHANNELS, HOME_MOVIES, HOME_SERIES, HOME_MORE];

/** A shelf lists this many tiles at most ("Continue watching": `CONTINUE_MAX`, the same 20). */
export const HOME_SHELF_MAX = 20;

/** Sizes, all layout constants (no DOM measuring). home.css uses the same numbers. */
export const HOME = {
  /** The header (as the movies screen's): 56 px and a 24 px gap. */
  headerHeight: 56,
  headerGap: 24,
  /** A shelf's title (a heading line), and its gap to the tiles. */
  titleHeight: 44,
  titleGap: 12,
  /** Between a shelf's tiles. */
  tileGap: 24,
  /** Between two shelves. */
  shelfGap: 32,
} as const;

/** A shelf's height: its title over a row of poster tiles (the tallest shelf). */
export const SHELF_HEIGHT = HOME.titleHeight + HOME.titleGap + LAYOUT.posterHeight;
/** "Recent channels"' height (step 28b2): its title over a row of channel tiles. */
export const CHANNEL_SHELF_HEIGHT = HOME.titleHeight + HOME.titleGap + LAYOUT.tileHeight;
/** Under the header: the shelves. */
export const HOME_BODY = SCREEN.height - 2 * SCREEN.safeY - HOME.headerHeight - HOME.headerGap;

/**
 * The shelves and tiles in view on `screen` (step 102d3): `shelves` under the header (the live
 * screen's body: the same header), `tiles` (posters) and `channelTiles` (landscape tiles, step
 * 28b2) across the safe width. At least one of each: a small screen scrolls them.
 */
export function homeSizes(screen: Viewport) {
  const across = screen.width - 2 * screen.safeX;
  return {
    shelves: Math.max(1, fits(liveSizes(screen).body, SHELF_HEIGHT, HOME.shelfGap)),
    tiles: Math.max(1, fits(across, LAYOUT.posterWidth, HOME.tileGap)),
    channelTiles: Math.max(1, fits(across, LAYOUT.tileWidth, HOME.tileGap)),
  };
}

export type HomeSizes = ReturnType<typeof homeSizes>;

/** The TV's sizes (1920x1080). */
export const TV_HOME = homeSizes(SCREEN);
/** The shelves in view at once on the TV. */
export const HOME_SHELVES = TV_HOME.shelves;
/** A shelf's tiles in view at once on the TV, across the content box. */
export const HOME_TILES = TV_HOME.tiles;
/** "Recent channels"' tiles in view at once on the TV (landscape channel tiles, step 28b2). */
export const CHANNEL_TILES = TV_HOME.channelTiles;

/** Whether shelf `id` has landscape tiles: "Recent channels", "Coming up for you" and "Get more from Lablo". */
export function landscapeShelf(id: ShelfId): boolean {
  return id === HOME_CHANNELS || id === HOME_COMING || id === HOME_MORE;
}

/** Shelf `id`'s tiles in view at once, on the screen `sizes` are for. */
export function tilesInView(id: ShelfId, sizes: HomeSizes = TV_HOME): number {
  return landscapeShelf(id) ? sizes.channelTiles : sizes.tiles;
}

const MINUTE_MS = 60_000;

export type HomeStatus = 'loading' | 'ready' | 'empty' | 'failed';

/** What Home needs from the data engine (a `DataEngine` fits; tests pass a fake): a programme's details read it. */
export interface HomeEngine extends DetailsEngine {
  profile(): Promise<LoadedProfile | null>;
  /** The newest items of one kind across the sources, newest first (step 26e). */
  recent(req: RecentRequest): Promise<RecentItem[]>;
  /** The catalog items of some keys, of one kind, in the order asked (step 27d). */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
}

export interface HomeOptions {
  /** The live screen's navigator: Home is a screen on it. */
  readonly nav: Navigator;
  readonly engine: HomeEngine;
  /** The device's tier (default: full): how the posters load (`POSTER_TIERS`). */
  readonly tier?: () => DeviceTier;
  readonly timers?: Timers;
  /** OK on a tile: a movie's details, or a show's (or a playlist's episode's). */
  readonly select?: (item: CatalogItem) => void;
  /** Where each movie and show was left: "Continue watching", and the tiles' bars. */
  readonly progress?: Pick<MovieShares, 'share' | 'version' | 'unfinished'>;
  /** The channels played last, newest first (the player memory, step 28b2): "Recent channels". */
  readonly channels?: { recent(): readonly LastChannel[] };
  /** OK on a channel's tile (step 28b2): it plays from its group on the live list. */
  readonly play?: (channel: LastChannel) => void;
  /** "Coming up for you" (step 68e2): main's reminders, and what a programme's details do. Absent: no such shelf. */
  readonly coming?: HomeComing;
  /** The wall clock (ms): the reminders not ended, and the details' buttons. Default `Date.now`. */
  readonly clock?: () => number;
  /** The header's buttons (step 96p1): what each opens. Absent: none (the header has the title and the clock only). */
  readonly header?: HomeHeader;
  /** "Get more from Lablo" (step 96q1). Absent (a kids viewer): no such shelf. */
  readonly more?: HomeMore;
  /** The screen drawn on at the start (step 102d3; absent: the TV's `SCREEN`): the shelves and tiles in view. */
  readonly screen?: Viewport;
}

/** What Home's header buttons open (step 96p1), as the live header's (`LiveOptions`). */
export interface HomeHeader {
  /** "Guide", the green key and the Guide key, once Home has closed: the guide on the live list's row. */
  guide(): void;
  movies(): void;
  series(): void;
  /** "Search" and the blue key. */
  search(): void;
  settings(): void;
  /** "Who's watching?": without it the header has no such button. */
  readonly switchViewer?: () => void;
  /** The viewer watching (step 96u2), drawn on that button. */
  readonly viewer?: ReadonlySignal<ViewerBadge | null>;
  /** A kids viewer watches: no "Settings". */
  readonly kids?: boolean;
}

/** What "Coming up for you" needs from main (step 68e2). */
export interface HomeComing {
  /** Main's reminders (not ended as last read or changed), by start then key. */
  readonly list: ReadonlySignal<readonly Reminder[]>;
  /** "Remind me" and "Reminder set" in the details. */
  readonly reminders: DetailsReminders;
  /** "Follow" in the details (step 96q2): main's "My teams" (none for a kids viewer). */
  readonly follow?: DetailsFollow | undefined;
  /**
   * "Watch the channel" and "Watch live" (`programme` null), or "Start over" (that programme from
   * the channel's archive): channel `key` from its group, the player over Home. Nothing plays when
   * it is gone, or locked now.
   */
  watch(key: ContentKey, programme: ArchiveProgramme | null): void;
}

/** A tile of "Coming up for you": the reminder and its channel as the query worker gives it. */
export interface ComingProgramme {
  readonly reminder: Reminder;
  readonly channel: CatalogItem;
}

export interface Home {
  /** The screen while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<HomeStatus>;
  /** The shelves shown (each with tiles), top to bottom. */
  readonly shelves: ReadonlySignal<readonly ShelfId[]>;
  /** The first shelf in view (an index into `shelves`). */
  readonly top: ReadonlySignal<number>;
  /** Bumps when the shelves or the posters change: tiles are read again. */
  readonly version: ReadonlySignal<number>;
  /** Reads in flight, a rest not over yet, and posters downloading. */
  readonly pending: ReadonlySignal<number>;
  /** Tile `index` of `shelf` (`null`: none); on "Coming up for you", the programme's channel. */
  item(shelf: ShelfId, index: number): CatalogItem | null;
  /** The reminder of "Coming up for you"'s tile `index` (`null`: none). */
  programme(index: number): Reminder | null;
  /** Tile `index` of "Get more from Lablo" (`null`: none). */
  invite(index: number): MoreTile | null;
  /** A programme's details over Home (step 68e2; `null` without `coming`). */
  readonly details: Details | null;
  /** The header's buttons (step 96p1; `null`: none): which of them it has. */
  readonly header: { readonly kids: boolean; readonly viewerSwitch: boolean; readonly viewer: ReadonlySignal<ViewerBadge | null> | undefined } | null;
  /** The poster tile `index` of `shelf` draws (`undefined`: none, its title on the tile's background). */
  poster(shelf: ShelfId, index: number): string | undefined;
  /**
   * The share of tile `index`'s item watched, 0–1, for its bar (`undefined`: none). It reads the
   * places' version, so a screen that draws it draws again when one changes.
   */
  progress(shelf: ShelfId, index: number): number | undefined;
  /** Poster `url`'s image arrived. */
  posterLoaded(url: string): void;
  /** Poster `url`'s image failed: its tiles show their titles. */
  posterFailed(url: string): void;
  /**
   * A touch list's own scroll (step 102d2): the shelves in view start at shelf `first` (kept
   * within them), the focus stays where it is, and their posters come once the view rests. New
   * shelves keep that view until the focus moves. The TVs never call it.
   */
  scrollTo(first: number): void;
  /** The shelves and tiles in view on the screen drawn on (step 102d3, `homeSizes`). */
  readonly sizes: ReadonlySignal<HomeSizes>;
  /** The screen changed (a touch screen turned, step 102d3): an open Home's shelves made again with its sizes, around the focus. */
  setScreen(screen: Viewport): void;
  /** Opens Home (nothing when it is open). */
  open(): void;
  /** A catalog swapped in: an open Home reads its shelves again. */
  catalogChanged(): void;
  dispose(): void;
}

/**
 * `a` and `b`, each in the order of `keys` (as `itemsByKey` gives them), merged into that order:
 * at most `max` items. An item whose key isn't in `keys` is never reached.
 */
export function mergeByKeys(keys: readonly ContentKey[], a: readonly CatalogItem[], b: readonly CatalogItem[], max: number): CatalogItem[] {
  const out: CatalogItem[] = [];
  let i = 0;
  let j = 0;
  for (let k = 0; k < keys.length && out.length < max; k += 1) {
    const key = keys[k];
    if (i < a.length && a[i]!.key === key) out.push(a[i++]!);
    else if (j < b.length && b[j]!.key === key) out.push(b[j++]!);
  }
  return out;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Shelf `id`'s zone. The first shelf's UP is the header (step 96p1) and the last's DOWN "Try
 * again": the navigator skips the empty ones on the way, so UP from the first shelf shown reaches
 * the header, and DOWN from the header the first shelf shown, else "Try again".
 */
function shelfZone(id: ShelfId, count: number, sizes: HomeSizes): ZoneSpec {
  const at = SHELF_ORDER.indexOf(id);
  const up = SHELF_ORDER[at - 1] ?? HOME_HEADER;
  const down = SHELF_ORDER[at + 1] ?? HOME_RETRY;
  return { kind: 'list', id, axis: 'horizontal', count, visible: tilesInView(id, sizes), neighbours: { up, down } };
}

function retryZone(count: number): ZoneSpec {
  return { kind: 'list', id: HOME_RETRY, axis: 'horizontal', count, neighbours: { up: HOME_HEADER } };
}

/** The header's buttons (step 96p1; none without `header`): 6, 7 with "Who's watching?", one less for a kids viewer. */
function headerZone(header: HomeHeader | undefined): ZoneSpec {
  const count = header === undefined ? 0 : (header.switchViewer !== undefined ? 7 : 6) - (header.kids === true ? 1 : 0);
  return { kind: 'list', id: HOME_HEADER, axis: 'horizontal', count, neighbours: { down: SHELF_ORDER[0]! } };
}

/** Every shelf's items: what a read gives ("Recent channels": the channels as kept; "Coming up for you": the programmes). */
type Lists = Record<typeof HOME_CONTINUE | typeof HOME_MOVIES | typeof HOME_SERIES, CatalogItem[]> & { channels: LastChannel[]; coming: ComingProgramme[]; more: readonly MoreTile[] };

function noLists(): Lists {
  return { coming: [], continue: [], channels: [], movies: [], series: [], more: [] };
}

/** The focused tile before a shelf changed: its shelf, its place and what it shows (`tileId`). */
interface Kept {
  readonly zone: ShelfId;
  readonly index: number;
  readonly id: string;
}

export function createHome(options: HomeOptions): Home {
  const { nav, engine } = options;
  const timers = options.timers ?? defaultTimers;
  const tier = (): DeviceTier => options.tier?.() ?? 'full';
  const clock = options.clock ?? Date.now;

  const screen = signal<Screen | null>(null);
  /** The shelves and tiles in view on the screen drawn on (step 102d3). */
  const sizes = signal(homeSizes(options.screen ?? SCREEN));
  const status = signal<HomeStatus>('loading');
  const shelves = signal<readonly ShelfId[]>([]);
  const top = signal(0);
  const version = signal(0);
  const pending = signal(0);

  let disposed = false;
  /** Bumps on each load: answers from before are dropped. */
  let seq = 0;
  /** Bumps on each read of "Continue watching" alone (and with each load): answers from before are dropped. */
  let continueSeq = 0;
  /** The places' version "Continue watching" was last read at (-1: never). */
  let readAt = -1;
  /** The stored sources' ids as the last load read them: "Continue watching" reads them again. */
  let sourceIds: string[] = [];
  /** The channels played last as "Recent channels" was last read from them (`null`: never). */
  let channelsRead: readonly LastChannel[] | null = null;
  /** Main's reminders as "Coming up for you" was last read from them (`null`: never). */
  let comingRead: readonly Reminder[] | null = null;
  /** Bumps on each read of "Coming up for you" alone (and with each load): answers from before are dropped. */
  let comingSeq = 0;
  /** Bumps on each read of "Get more from Lablo" alone (and with each load): answers from before are dropped. */
  let moreSeq = 0;
  /** "Hide this row" was pressed: no such shelf from then on, whatever the profile's write is at. */
  let moreHidden = false;
  /** A screen has been over Home since the tiles were last read (a feature may have been used there). */
  let covered = false;
  let lists: Lists = noLists();
  let requests = 0;
  let restTimer: unknown = null;
  let posters = new PosterLoader(POSTER_TIERS[tier()].parallel);
  /** The focus (`focusAt`) when a touch list last scrolled the shelves (`null`: the focus moved since). */
  let scrolledAt: string | null = null;
  const focusAt = (shown: Screen): string => shown.active + ' ' + shown.position(shown.active).index;

  const syncPending = (): void => {
    pending.value = requests + (restTimer === null ? 0 : 1) + posters.inFlight();
  };

  const bump = (): void => {
    version.value += 1;
  };

  /** Counts `running` in `pending` until it settles either way. */
  function track<T>(running: Promise<T>): Promise<T> {
    requests += 1;
    syncPending();
    const done = (): void => {
      requests -= 1;
      syncPending();
    };
    running.then(done, done);
    return running;
  }

  const itemAt = (shelf: ShelfId, i: number): CatalogItem | null =>
    shelf === HOME_CHANNELS
      ? (lists.channels[i]?.item ?? null)
      : shelf === HOME_COMING
        ? (lists.coming[i]?.channel ?? null)
        : shelf === HOME_MORE
          ? null
          : (lists[shelf][i] ?? null);

  /** What tile `i` of `shelf` shows: its item's key; on "Coming up for you", its programme (a channel can have several); on "Get more from Lablo", its tile. */
  const tileId = (shelf: ShelfId, i: number): string => {
    if (shelf === HOME_MORE) return lists.more[i]!;
    if (shelf !== HOME_COMING) return itemAt(shelf, i)!.key;
    const { reminder } = lists.coming[i]!;
    return `${reminder.start} ${reminder.key}`;
  };

  /**
   * Moves `top` as little as it can to show the focused shelf, within the shelves shown (none
   * shown: 0). A ready Home's focus is on a shelf shown, or in the header (step 96p1), where the
   * shelves stay as they were.
   */
  const syncTop = (shown: Screen): void => {
    const order = shelves.value;
    let first = top.value;
    const shelvesShown = sizes.peek().shelves;
    // (A touch list's scroll holds until the focus moves: step 102d2.)
    if (scrolledAt !== focusAt(shown)) {
      scrolledAt = null;
      const at = order.indexOf(shown.active as ShelfId);
      if (at !== -1 && at < first) first = at;
      else if (at >= first + shelvesShown) first = at - shelvesShown + 1;
    }
    top.value = Math.max(0, Math.min(first, order.length - shelvesShown));
  };

  /**
   * The view rested: the posters of the tiles in view, the focused shelf's first. (A close and a
   * dispose stop the wait; with no shelf shown nothing is asked.)
   */
  const rest = (): void => {
    restTimer = null;
    const shown = screen.value!;
    const now = sizes.peek();
    const inView = shelves.value.slice(top.value, top.value + now.shelves);
    const active = shown.active as ShelfId;
    const first = inView.indexOf(active) !== -1 ? [active] : [];
    const urls: (string | null)[] = [];
    // (The focused shelf comes again among the others: the loader asks a poster once.)
    for (const shelf of first.concat(inView)) {
      const from = Math.max(0, shown.position(shelf).top);
      for (let i = from; i < from + tilesInView(shelf, now); i += 1) urls.push(itemAt(shelf, i)?.logo ?? null);
    }
    posters.rest(urls);
    syncPending();
    bump();
  };

  /** (Only an open Home waits for a rest.) */
  const scheduleRest = (): void => {
    timers.clear(restTimer);
    restTimer = timers.set(rest, POSTER_TIERS[tier()].restMs);
    syncPending();
  };

  const stopRest = (): void => {
    timers.clear(restTimer);
    restTimer = null;
  };

  /** The focused tile as it is now (`null`: the focus is in the header, step 96p1, and stays there). */
  const keep = (shown: Screen): Kept | null => {
    if (shown.active === HOME_HEADER) return null;
    const zone = shown.active as ShelfId;
    const index = shown.position(zone).index;
    return { zone, index, id: tileId(zone, index) };
  };

  /**
   * Shows `next` (every shelf, or the ones a refresh read again). `kept`: the focused tile to find
   * again (`null`: a first read, the first shelf's first tile). A focus in the header (step 96p1:
   * UP while it loaded, or before a refresh) stays there.
   */
  const apply = (shown: Screen, next: Lists, kept: Kept | null): void => {
    lists = next;
    const order: ShelfId[] = [];
    for (const id of SHELF_ORDER) {
      if (next[id].length > 0) order.push(id);
      shown.update(shelfZone(id, next[id].length, sizes.peek()));
    }
    // (A new list: the screen draws again.)
    shelves.value = order;
    status.value = order.length === 0 ? 'empty' : 'ready';
    if (shown.active === HOME_HEADER) {
      // (In the header: it stays.)
    } else if (kept !== null && next[kept.zone].length > 0) {
      let place = kept.index;
      for (let i = 0; i < next[kept.zone].length; i += 1) if (tileId(kept.zone, i) === kept.id) place = i;
      shown.focus(kept.zone, place);
    } else if (kept !== null && kept.zone === HOME_MORE) {
      // "Get more from Lablo" gone: the shelf above it, at its place; with none, the header's "Live TV".
      const above = order[order.length - 1];
      if (above !== undefined) shown.focus(above, shown.position(above).index);
      else if (header !== undefined) shown.focus(HOME_HEADER, HEADER_HOME);
    } else if (order.length > 0) {
      // A first read, or the focused shelf gone: the first shelf's first tile.
      shown.focus(order[0]!, 0);
    }
    syncTop(shown);
    // (Held lists: no chunks to wait for. A focus that kept its place told nobody.)
    scheduleRest();
  };

  /** "Continue watching"'s items from sources `ids` (none without the places), the places' version first taken. */
  const readContinued = (ids: string[]): Promise<CatalogItem[]> => {
    const kept = options.progress;
    if (kept === undefined) return Promise.resolve([]);
    readAt = kept.version.peek();
    const keys = kept.unfinished();
    // (Nothing left part way: nothing to ask.)
    if (keys.length === 0) return Promise.resolve([]);
    return Promise.all([
      engine.itemsByKey({ keys, kind: 'movie', sources: ids, limit: CONTINUE_MAX }),
      engine.itemsByKey({ keys, kind: 'series', sources: ids, limit: CONTINUE_MAX }),
    ] as const).then((found) => mergeByKeys(keys, found[0], found[1], CONTINUE_MAX));
  };

  const items = (found: RecentItem[]): CatalogItem[] => found.map((r) => r.item);

  /**
   * "Recent channels": the channels played last from sources `ids`, at most `HOME_SHELF_MAX` (none
   * without the memory), each one the query worker still gives (step 38b: a locked one while the
   * session is locked, or one gone from its catalog, is left out).
   */
  const readChannels = (ids: readonly string[]): Promise<LastChannel[]> => {
    const memory = options.channels;
    if (memory === undefined) return Promise.resolve([]);
    const all = memory.recent();
    channelsRead = all;
    const mine: LastChannel[] = [];
    const keys: ContentKey[] = [];
    // A removed source's channels are left out.
    for (let i = 0; i < all.length && keys.length < KEY_BATCH; i += 1) {
      if (ids.indexOf(all[i]!.item.src) === -1) continue;
      mine.push(all[i]!);
      keys.push(all[i]!.item.key);
    }
    if (keys.length === 0) return Promise.resolve([]);
    return engine.itemsByKey({ keys, kind: 'live', sources: ids.slice(), limit: keys.length }).then((found) => {
      const given = Object.create(null) as Record<string, true>;
      for (let i = 0; i < found.length; i += 1) given[found[i]!.key] = true;
      const out: LastChannel[] = [];
      for (let i = 0; i < mine.length && out.length < HOME_SHELF_MAX; i += 1) if (given[mine[i]!.item.key] === true) out.push(mine[i]!);
      return out;
    });
  };

  /**
   * "Coming up for you" (step 68e2): main's reminders not ended now, each whose channel the query
   * worker gives from sources `ids` (one call for their keys: a channel gone, or locked while the
   * session is locked, is left out), at most `HOME_SHELF_MAX` (none without `coming`).
   */
  const readComing = (ids: readonly string[]): Promise<ComingProgramme[]> => {
    const coming = options.coming;
    if (coming === undefined) return Promise.resolve([]);
    const all = coming.list.peek();
    comingRead = all;
    const now = clock();
    const ahead: Reminder[] = [];
    const keys: ContentKey[] = [];
    // (At most `MAX_REMINDERS` reminders, so their keys fit one call: `KEY_BATCH`.)
    for (let i = 0; i < all.length; i += 1) {
      const reminder = all[i]!;
      if (reminder.end * MINUTE_MS <= now) continue;
      ahead.push(reminder);
      if (keys.indexOf(reminder.key) === -1) keys.push(reminder.key);
    }
    if (keys.length === 0) return Promise.resolve([]);
    return engine.itemsByKey({ keys, kind: 'live', sources: ids.slice(), limit: keys.length }).then((found) => {
      const given = new Map<ContentKey, CatalogItem>();
      for (let i = 0; i < found.length; i += 1) given.set(found[i]!.key, found[i]!);
      const out: ComingProgramme[] = [];
      for (let i = 0; i < ahead.length && out.length < HOME_SHELF_MAX; i += 1) {
        const channel = given.get(ahead[i]!.key);
        if (channel !== undefined) out.push({ reminder: ahead[i]!, channel });
      }
      return out;
    });
  };

  /** "Get more from Lablo"'s tiles for `profile` (none without `more`, once hidden, or when main can't say). */
  const readMore = (profile: LoadedProfile | null): Promise<readonly MoreTile[]> => {
    covered = false;
    if (options.more === undefined || moreHidden) return Promise.resolve([]);
    return options.more.tiles(profile === null ? null : profile.doc).then(
      (tiles) => (moreHidden ? [] : tiles),
      (error: unknown) => {
        console.warn('"Get more from Lablo" could not be read', error);
        return [];
      },
    );
  };

  /** The stored sources, then every shelf. */
  const readShelves = async (): Promise<{ ids: string[]; lists: Lists }> => {
    const profile = await engine.profile();
    const records = storedSources(profile);
    const ids: string[] = [];
    for (const r of records) ids.push(r.id);
    const read = await Promise.all([
      readContinued(ids),
      engine.recent({ sources: ids, kind: 'movie', limit: HOME_SHELF_MAX }),
      engine.recent({ sources: ids, kind: 'series', limit: HOME_SHELF_MAX }),
      readChannels(ids),
      readComing(ids),
      readMore(profile),
    ] as const);
    return { ids, lists: { coming: read[4], continue: read[0], channels: read[3], movies: items(read[1]), series: items(read[2]), more: read[5] } };
  };

  /** Reads every shelf. `kept`: a catalog swap's focused tile (`null`: the focus in the header); without it, the loading screen first. */
  const load = (kept?: Kept | null): void => {
    seq += 1;
    // (A read of "Continue watching", "Coming up for you" or "Get more from Lablo" alone still out is dropped: this load reads them too.)
    continueSeq += 1;
    comingSeq += 1;
    moreSeq += 1;
    const mine = seq;
    if (kept === undefined) {
      status.value = 'loading';
      screen.value!.update(retryZone(0));
    }
    track(readShelves()).then(
      (read) => {
        const shown = screen.value;
        if (disposed || mine !== seq || shown === null) return;
        sourceIds = read.ids;
        apply(shown, read.lists, kept ?? null);
        // Main's reminders changed while it read: "Coming up for you" again.
        refreshComing();
      },
      (error: unknown) => {
        const shown = screen.value;
        if (disposed || mine !== seq || shown === null) return;
        console.warn("Home's shelves could not be read", error);
        status.value = 'failed';
        lists = noLists();
        shelves.value = [];
        for (const id of SHELF_ORDER) shown.update(shelfZone(id, 0, sizes.peek()));
        shown.update(retryZone(1));
        if (shown.active !== HOME_HEADER) shown.focus(HOME_RETRY, 0);
      },
    );
  };

  /** Reads "Continue watching" again when the places changed since its last read. */
  const refreshContinued = (): void => {
    const kept = options.progress;
    if (kept === undefined || status.value !== 'ready' || kept.version.peek() === readAt) return;
    continueSeq += 1;
    const mine = continueSeq;
    track(readContinued(sourceIds)).then(
      (found) => {
        // (A load since bumped the number.)
        const shown = screen.value;
        if (disposed || mine !== continueSeq || shown === null) return;
        apply(shown, { ...lists, continue: found }, keep(shown));
      },
      // (The next opening reads it again.)
      (error: unknown) => console.warn('"Continue watching" could not be read', error),
    );
  };

  /** Reads "Recent channels" again when the channels played last changed since its last read (a channel played from it). */
  const refreshChannels = (shown: Screen): void => {
    const memory = options.channels;
    if (memory === undefined || status.value !== 'ready' || memory.recent() === channelsRead) return;
    const mine = seq;
    track(readChannels(sourceIds)).then(
      (channels) => {
        // (A load since reads them too.)
        if (disposed || mine !== seq || screen.value !== shown) return;
        apply(shown, { ...lists, channels }, keep(shown));
      },
      (error: unknown) => console.warn('"Recent channels" could not be read', error),
    );
  };

  /**
   * Reads "Coming up for you" again when main's reminders changed since its last read, while Home
   * shows its shelves or none (also under the details or the player). Loading or failed: the load
   * reads them.
   */
  function refreshComing(): void {
    const coming = options.coming;
    const shown = screen.value;
    const state = status.value;
    if (coming === undefined || shown === null || (state !== 'ready' && state !== 'empty') || coming.list.peek() === comingRead) return;
    comingSeq += 1;
    const mine = comingSeq;
    track(readComing(sourceIds)).then(
      (found) => {
        // (A load or a newer read since bumped the number.)
        if (disposed || mine !== comingSeq || screen.value !== shown) return;
        apply(shown, { ...lists, coming: found }, status.value === 'ready' ? keep(shown) : null);
      },
      (error: unknown) => console.warn('"Coming up for you" could not be read', error),
    );
  }

  /**
   * Reads "Get more from Lablo" again while Home shows its shelves or none: a screen over Home has
   * closed, or a feature was used on a card. The same tiles: nothing changes.
   */
  const refreshMore = (): void => {
    const shown = screen.value;
    const state = status.value;
    if (options.more === undefined || moreHidden || shown === null || (state !== 'ready' && state !== 'empty')) return;
    moreSeq += 1;
    const mine = moreSeq;
    track(engine.profile().then(readMore)).then(
      (more) => {
        // (A load, a newer read, or "Hide this row" since bumped the number.)
        if (disposed || mine !== moreSeq || screen.value !== shown || more.join() === lists.more.join()) return;
        apply(shown, { ...lists, more }, status.value === 'ready' ? keep(shown) : null);
      },
      (error: unknown) => console.warn('"Get more from Lablo" could not be read', error),
    );
  };

  /** OK on a tile of "Get more from Lablo": its feature, or "Hide this row". */
  const selectMore = (shown: Screen, more: HomeMore, tile: MoreTile): void => {
    if (tile !== 'hide') {
      more.open(tile);
      return;
    }
    const kept = keep(shown);
    moreHidden = true;
    moreSeq += 1;
    more.hide();
    apply(shown, { ...lists, more: [] }, kept);
  };

  /** A programme's details over Home (step 68e2): the guide's dialog under its own id, with no "Guide channel". */
  const details =
    options.coming === undefined
      ? null
      : createDetails({
          nav,
          id: HOME_DETAILS,
          engine,
          track: (request) => track(request()),
          reminders: options.coming.reminders,
          follow: options.coming.follow,
          watch: (target) => options.coming!.watch(target.key, null),
          fromStart: (target) => options.coming!.watch(target.key, { start: target.start, end: target.end, title: target.title }),
        });

  /** OK on "Coming up for you"'s tile `at`: its details, the buttons by the clock now. */
  const openProgramme = (at: number): void => {
    const { reminder, channel } = lists.coming[at]!;
    const now = clock();
    const coming = reminder.start * MINUTE_MS > now;
    details!.open({
      key: reminder.key,
      channel: { name: channel.name },
      start: reminder.start,
      end: reminder.end,
      title: reminder.title,
      archive: canWatchFromStart({ item: channel }, reminder, now),
      coming,
      onAir: !coming && reminder.end * MINUTE_MS > now,
    });
  };

  const close = (): void => {
    stopRest();
    screen.value = null;
    lists = noLists();
    shelves.value = [];
    posters.clear();
    syncPending();
    // Only Back closes it: it is on top.
    nav.pop();
  };

  const header = options.header;
  /** "Guide", the green key and the Guide key (step 96p1): Home closes, then the guide opens on the live list's row. */
  const toGuide = (opens: HomeHeader): void => {
    close();
    opens.guide();
  };

  const onIntent = (intent: string): boolean => {
    if (intent === 'BACK') close();
    else if (header !== undefined && (intent === 'GUIDE' || intent === 'GREEN')) toGuide(header);
    else if (header !== undefined && intent === 'BLUE') header.search();
    else return false;
    return true;
  };

  /** OK on a header button (step 96p1): the live header's indexes, "Live TV" where "Home" sits. */
  const selectHeader = (opens: HomeHeader, index: number): void => {
    if (opens.switchViewer !== undefined && index === whoAt(opens.kids === true)) opens.switchViewer();
    else if (index === HEADER_SETTINGS) opens.settings();
    else if (index === HEADER_SEARCH) opens.search();
    else if (index === HEADER_HOME) close();
    else if (index === HEADER_MOVIES) opens.movies();
    else if (index === HEADER_SERIES) opens.series();
    else toGuide(opens);
  };

  /** OK on a tile (one is always there: the navigator selects only an item), on "Try again" or on a header button. */
  const onSelect = (focus: Focus): void => {
    if (focus.zone === HOME_HEADER) selectHeader(header!, focus.index);
    else if (focus.zone === HOME_RETRY) load();
    else if (focus.zone === HOME_COMING) openProgramme(focus.index);
    else if (focus.zone === HOME_CHANNELS) options.play?.(lists.channels[focus.index]!);
    else if (focus.zone === HOME_MORE) selectMore(screen.value!, options.more!, lists.more[focus.index]!);
    else options.select?.(itemAt(focus.zone as ShelfId, focus.index)!);
  };

  const stopFollowing = nav.subscribe((focus) => {
    const shown = screen.value;
    if (shown === null) return;
    if (focus.screen !== HOME_SCREEN) {
      covered = true;
      return;
    }
    syncTop(shown);
    // No poster starts while the keys go down: the ones still waiting wait for the next rest.
    posters.hold();
    scheduleRest();
    // Back on top after a play: "Continue watching" again, then "Recent channels" (its focus
    // moving with its channel notifies again, and finds the places already asked for).
    refreshContinued();
    refreshChannels(shown);
    if (covered) refreshMore();
  });
  // Main's reminders changed (an alert's minute, "Reminder set", "Remind me of all"): "Coming up for you" again.
  const stopComing = options.coming === undefined ? null : options.coming.list.subscribe(refreshComing);
  // A feature used on a card, with no screen over Home (the prayer offer's city): "Get more from Lablo" again.
  const stopMore = options.more === undefined ? null : options.more.used.subscribe(refreshMore);

  return {
    screen,
    status,
    shelves,
    top,
    version,
    pending,
    item: itemAt,
    programme(i: number): Reminder | null {
      return lists.coming[i]?.reminder ?? null;
    },
    invite(i: number): MoreTile | null {
      return lists.more[i] ?? null;
    },
    details,
    header: header === undefined ? null : { kids: header.kids === true, viewerSwitch: header.switchViewer !== undefined, viewer: header.viewer },
    poster(shelf: ShelfId, i: number): string | undefined {
      const item = itemAt(shelf, i);
      return item === null ? undefined : posters.src(item.logo);
    },
    progress(shelf: ShelfId, i: number): number | undefined {
      const kept = options.progress;
      if (kept === undefined) return undefined;
      // Read for the screen: a place saved since draws the tiles again.
      void kept.version.value;
      const item = itemAt(shelf, i);
      return item === null ? undefined : kept.share(item.key);
    },
    posterLoaded(url: string): void {
      posters.loaded(url);
      syncPending();
      bump();
    },
    posterFailed(url: string): void {
      posters.failed(url);
      syncPending();
      bump();
    },
    scrollTo(first: number): void {
      const shown = screen.value;
      if (shown === null) return;
      scrolledAt = focusAt(shown);
      top.value = first;
      syncTop(shown);
      scheduleRest();
    },
    sizes,
    setScreen(drawnOn: Viewport): void {
      sizes.value = homeSizes(drawnOn);
      const shown = screen.value;
      if (shown === null) return;
      // (`update` keeps each shelf's count and its focus; `top` keeps the focused shelf in view.)
      for (const id of SHELF_ORDER) shown.update(shelfZone(id, (shown.zone(id) as { count: number }).count, sizes.peek()));
      syncTop(shown);
      scheduleRest();
    },
    open(): void {
      if (disposed || screen.value !== null) return;
      scrolledAt = null;
      // (The tier can change from one opening to the next.)
      posters = new PosterLoader(POSTER_TIERS[tier()].parallel);
      const zones: ZoneSpec[] = [];
      for (const id of SHELF_ORDER) zones.push(shelfZone(id, 0, sizes.peek()));
      zones.push(retryZone(0), headerZone(header));
      screen.value = nav.push({ id: HOME_SCREEN, zones, initial: HOME_CONTINUE, onIntent, onSelect });
      load();
    },
    catalogChanged(): void {
      const shown = screen.value;
      if (disposed || shown === null) return;
      // Shelves on show: read again around the focused tile; loading, empty or failed: from the loading screen.
      if (status.value === 'ready') load(keep(shown));
      else load();
    },
    dispose(): void {
      // (A second dispose does the same again: nothing.)
      disposed = true;
      stopRest();
      stopFollowing();
      stopComing?.();
      stopMore?.();
      details?.dispose();
      lists = noLists();
      posters.clear();
      syncPending();
    },
  };
}
