import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKind, DeviceTier } from '@lablo/core';
import type { CategoryInfo, KeyItemsRequest, LoadedProfile, RecentItem, RecentRequest, StoredSource } from '@lablo/data';
import type { GroupRef, LockState } from '@lablo/data/client';
import type { Focus, Navigator, Screen, Viewport, ZoneSpec } from '@lablo/ui';
import { LAYOUT, SCREEN, fits } from '@lablo/ui';
import type { ChunkRef, ListPart } from '../live/channel-index';
import { ChannelIndex, chunkId } from '../live/channel-index';
import type { RailEntry, RailLocks, Timers } from '../live/live-state';
import { CHUNK_CACHE, LIVE, LIVE_BODY, liveSizes, lockFocus, railEntries, readLocks, searchFrom } from '../live/live-state';
import { storedSources } from '../onboarding/engine-loader';
import type { SearchFrom } from '../search/search-state';
import type { MovieShares } from './movie-progress';
import { POSTER_TIERS, PosterLoader } from './posters';

/**
 * The movies screen (RELAY step 26a, PLAN 7.1): the stored sources' movies, pushed on the live
 * navigator by the header's "Movies" button, as the guide is. The series screen (step 27a) is the
 * same screen for kind `series` (`kind`): the header's "Series" opens it on the shows' covers,
 * with its own screen id (`SERIES_SCREEN`) and "Recently updated" for "Recently added".
 *
 *   rail   ("Continue watching", "Recently added", "All movies", then each source's VOD
 *          categories; OK shows one, its grid focused)
 *   grid   (the category's movies as poster tiles, `MOVIES.columns` a row filled from the inline
 *          start; only the rows in view are drawn)
 *   retry  ("Try again" after a failed read)
 *   header ("Search", step 92e: UP from the top of the rail, the grid or "Try again")
 *
 * - **The first focus** is on the grid's first movie of the rail's first entry: "Continue
 *   watching" when something was left part way, else "Recently added" when the sources have dated
 *   movies, else "All movies".
 * - **"Continue watching"** (step 27d): what was left part way, newest first, at most
 *   `CONTINUE_MAX`: the keys `progress.unfinished` gives, as the catalog items the query worker
 *   finds for them (`itemsByKey`: of this screen's kind, from the stored sources; a removed
 *   source's, or an item its catalog no longer lists, drops out). Read with the categories, and
 *   again when the screen is back on top after a save (the details and the player close onto it):
 *   the entry comes, goes or changes in place, the entry on show stays, and in "Continue watching"
 *   the focus follows its item to its new place (or keeps its index once it is gone).
 * - **"Watched"** (step 92c): every movie (or show) that started playing, finished or not, newest
 *   first, at most `WATCHED_MAX`: `progress.watched`'s keys of this screen's kind, read as
 *   "Continue watching" is, and right after it. Never where the screen starts: the first focus,
 *   and the place the focus goes when "Continue watching" goes from under it, pass it by.
 * - **"Recently added"** (step 26e): the newest movies across the sources, newest first, at most
 *   `RECENT_MAX` (the query worker's `recent`, from the lists the ingest keeps). Its movies are read
 *   with the categories and held while the screen is open: it has no chunks. A playlist's movies
 *   have no date, so a screen of playlists alone has no such entry.
 * - **Keys:** LEFT from the grid's first column goes to the rail (RIGHT from the rail back),
 *   mirrored in Arabic; CH± page the grid; Back in the grid goes to the rail on the category on
 *   show, and Back on the rail (or on an empty or failed screen) closes it: the live screen's
 *   header keeps the focus on "Movies". DOWN or Back in the header goes back where the focus was.
 * - **Search** (step 92e): OK on the header's "Search", or the blue key anywhere on the screen,
 *   opens the search screen on this kind and the category on show (`searchFrom`: a provider's
 *   category narrows it; "Continue watching", "Watched", "Recently added", "All movies" or a list don't).
 * - **The data:** the sources, their movie categories and the newest movies are read on each
 *   open; a category's
 *   chunks are read for the rows in view and one row either side (`ChannelIndex`, kind `movie`),
 *   `CHUNK_CACHE` of them kept. Everything goes when the screen closes.
 * - **The posters** (`posters.ts`): asked once the view has rested, a few at a time, by tier.
 * - **A catalog swap** while it is open (`catalogChanged`): the sources are read again, the
 *   entry on show kept ("Recently added", "All movies", or a category by its name; the first entry
 *   when it is gone), the focus on the same place when the new grid has it.
 * - `pending` counts the reads in flight, a rest not over yet and the posters downloading: 0
 *   means the screen is settled (e2e).
 */

export const MOVIES_SCREEN = 'movies';
/** The series screen's id (step 27a): the movies screen for kind `series`. */
export const SERIES_SCREEN = 'series';
export const MOVIES_RAIL = 'rail';
export const MOVIES_GRID = 'grid';
export const MOVIES_RETRY = 'retry';
/** The header's buttons (step 92e): "Search" alone. */
export const MOVIES_HEADER = 'header';
export const MOVIES_HEADER_SEARCH = 0;

/** The kinds a poster screen shows (step 27a): movies, or series (an Xtream show, or a playlist's episode). */
export type PosterKind = Extract<ContentKind, 'movie' | 'series'>;

/** The screen id of each kind's poster screen. */
export const POSTER_SCREENS: Readonly<Record<PosterKind, string>> = { movie: MOVIES_SCREEN, series: SERIES_SCREEN };

/** The screen's layout: the live screen's header and rail, then the grid. */
export const MOVIES = {
  columns: 6,
  /** Between the tiles of a row, and between rows. */
  tileGap: 24,
  rowGap: 24,
} as const;

/**
 * The rail's rows, and the grid's columns and rows, in view on `screen` (RELAY step 102d3): the
 * live screen's rail, the posters across the width beside it and down its body (at least one of
 * each). The TV's are `MOVIES.columns` and `MOVIES_ROWS`.
 */
export function moviesSizes(screen: Viewport) {
  const live = liveSizes(screen);
  return {
    rail: live.rail,
    columns: Math.max(1, fits(screen.width - 2 * screen.safeX - LIVE.railWidth - LIVE.columnGap, LAYOUT.posterWidth, MOVIES.tileGap)),
    rows: Math.max(1, fits(live.body, LAYOUT.posterHeight, MOVIES.rowGap)),
  };
}

export type MoviesSizes = ReturnType<typeof moviesSizes>;

/** The grid's rows in view on the TV: the live screen's body over the poster rows. */
export const MOVIES_ROWS = fits(LIVE_BODY, LAYOUT.posterHeight, MOVIES.rowGap);
/** The grid's width on the TV, beside the rail. */
export const MOVIES_GRID_WIDTH = MOVIES.columns * LAYOUT.posterWidth + (MOVIES.columns - 1) * MOVIES.tileGap;

export type MoviesStatus = 'loading' | 'ready' | 'empty' | 'failed';

/** "Continue watching" lists this many at most (step 27d). */
export const CONTINUE_MAX = 20;
/**
 * "Watched" lists this many at most (step 92c): the most one `itemsByKey` gives (`KEY_ITEMS_MAX`,
 * pinned by a test), which bounds the chunks one read takes on an old TV. The profile keeps more
 * (`MAX_WATCHED`), so one gone from the catalog leaves room for an older one.
 */
export const WATCHED_MAX = 100;

/**
 * The rail's "Recently added" (step 26e): the newest movies, "Continue watching" (step 27d): what
 * was left part way, and "Watched" (step 92c): what started playing; each held by the screen (no parts).
 */
export interface RecentEntry {
  readonly kind: 'recent' | 'continue' | 'watched';
  readonly name: '';
  readonly count: number;
  readonly parts: readonly ListPart[];
  readonly allStart: number;
  /** Never a source's tag (step 36d: a group's only). */
  readonly source?: undefined;
  /** Never a lock (step 38b: a group's and the last entry's only). */
  readonly opened?: undefined;
  readonly unlocked?: undefined;
}

/** An entry of the movies rail: "Continue watching", "Watched", "Recently added", or one of the live rail's kinds. */
export type MovieEntry = RecentEntry | RailEntry;

/** A rail entry as a catalog swap finds it again (`null`: none shown yet). */
type MovieRef = 'continue' | 'watched' | 'recent' | 'all' | GroupRef | null;

/** The entries the profile's lists fill, first on the rail in this order (steps 27d, 92c). */
type PersonalKind = 'continue' | 'watched';

/** Whether rail entry `entry` is one the profile's lists fill ("Continue watching", "Watched"). */
function isPersonal(entry: MovieEntry | undefined): entry is RecentEntry & { readonly kind: PersonalKind } {
  return entry !== undefined && (entry.kind === 'continue' || entry.kind === 'watched');
}

/** Where the screen starts (step 92c): the first entry but "Watched" (0 when there is none). */
function startEntry(entries: readonly MovieEntry[]): number {
  for (let i = 0; i < entries.length; i += 1) if (entries[i]!.kind !== 'watched') return i;
  return 0;
}

/** The entry of `entries` that `ref` names (`-1`: none). */
function findMovieEntry(entries: readonly MovieEntry[], ref: NonNullable<MovieRef>): number {
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i]!;
    if (typeof ref === 'string' ? e.kind === ref : e.kind === 'category' && e.name === ref.name && e.parts[0]?.src === ref.src) return i;
  }
  return -1;
}

/** A held entry of `count` items: "Continue watching", "Watched" or "Recently added". */
function heldEntry(kind: RecentEntry['kind'], count: number): RecentEntry {
  return { kind, name: '', count, parts: [], allStart: 0 };
}

/** What the movies screen needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface MoviesEngine {
  profile(): Promise<LoadedProfile | null>;
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]>;
  chunk(src: string, kind: ContentKind, catIdx: number, chunk: number): Promise<CatalogItem[]>;
  /** The newest movies across the sources, newest first (step 26e). */
  recent(req: RecentRequest): Promise<RecentItem[]>;
  /** The catalog items of some keys, in the order asked ("Continue watching", step 27d). */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
  /** Parental control as it stands (step 38b; absent: a locked session with nothing to unlock). */
  lockState?(): Promise<LockState>;
}

export interface MoviesOptions {
  /** The live screen's navigator: the movies screen is a screen on it. */
  readonly nav: Navigator;
  readonly engine: MoviesEngine;
  /** What it shows (default `movie`; `series`: the series screen, step 27a). */
  readonly kind?: PosterKind;
  /** The device's tier (default: full): how the posters load (`POSTER_TIERS`). */
  readonly tier?: () => DeviceTier;
  readonly timers?: Timers;
  /** OK on a movie (its details, step 26c), or on a show or an episode (step 27a). */
  readonly select?: (item: CatalogItem) => void;
  /**
   * Where each movie was left (step 26d): a tile's bar (default: none); what was left part way,
   * "Continue watching" (step 27d); what started playing, "Watched" (step 92c).
   */
  readonly progress?: Pick<MovieShares, 'share' | 'version' | 'unfinished' | 'watched'>;
  /** OK on the rail's last entry (step 38b): "Locked groups" or "Lock again". */
  readonly lockEntry?: () => void;
  /** OK on the header's "Search", or the blue key (step 92e): the search screen opens on `from`. */
  readonly openSearch?: (from: SearchFrom) => void;
  /** The screen drawn on at the start (step 102d3; absent: the TV's `SCREEN`): the rail's and grid's sizes in view. */
  readonly screen?: Viewport;
}

export interface Movies {
  /** What it shows: movies, or series (step 27a). */
  readonly kind: PosterKind;
  /** Its screen's id on the navigator (`POSTER_SCREENS`). */
  readonly id: string;
  /** The screen while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<MoviesStatus>;
  readonly rail: ReadonlySignal<readonly MovieEntry[]>;
  /** The rail entry on show. */
  readonly category: ReadonlySignal<number>;
  /** Bumps when chunks or posters arrive: tiles are read again through `movie` and `poster`. */
  readonly version: ReadonlySignal<number>;
  /** Reads in flight, a rest not over yet, and posters downloading. */
  readonly pending: ReadonlySignal<number>;
  /** Tile `index` of the grid on show, or `null` while its chunk loads. */
  movie(index: number): CatalogItem | null;
  /**
   * Rail entry `i` lists a playlist's episodes alone (step 27a): a series screen's entry whose
   * every part is an M3U source's, so its count is of episodes, not of shows.
   */
  episodes(i: number): boolean;
  /** The poster tile `index` draws (`undefined`: none, its title on the tile's background). */
  poster(index: number): string | undefined;
  /**
   * The share of tile `index`'s movie watched, 0–1, for its bar (step 26d; `undefined`: none). It
   * reads the positions' version, so a screen that draws it draws again when one changes.
   */
  progress(index: number): number | undefined;
  /** Poster `url`'s image arrived. */
  posterLoaded(url: string): void;
  /** Poster `url`'s image failed: its tiles show their titles. */
  posterFailed(url: string): void;
  /** Opens the screen on "All movies" (nothing when it is open). */
  open(): void;
  /** A catalog swapped in: an open screen reads its sources again. */
  catalogChanged(): void;
  /**
   * The session unlocked or locked again (step 38b): an open screen reads its sources again, as for
   * a catalog swap; a focus on its rail moves to the first group that came back, or to "Locked groups".
   */
  lockChanged(unlocked: boolean): void;
  /** The screen changed (a touch screen turned, step 102d3): an open screen's rail and grid made again with its sizes, around the focus. */
  setScreen(screen: Viewport): void;
  dispose(): void;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

function railZone(count: number, sizes: MoviesSizes): ZoneSpec {
  return { kind: 'list', id: MOVIES_RAIL, axis: 'vertical', count, visible: sizes.rail, neighbours: { end: MOVIES_GRID, up: MOVIES_HEADER } };
}

function gridZone(count: number, sizes: MoviesSizes): ZoneSpec {
  return { kind: 'grid', id: MOVIES_GRID, columns: sizes.columns, count, visibleRows: sizes.rows, neighbours: { start: MOVIES_RAIL, up: MOVIES_HEADER } };
}

function retryZone(count: number): ZoneSpec {
  return { kind: 'list', id: MOVIES_RETRY, axis: 'horizontal', count, neighbours: { up: MOVIES_HEADER } };
}

const HEADER_ZONE: ZoneSpec = { kind: 'list', id: MOVIES_HEADER, axis: 'horizontal', count: 1 };

export function createMovies(options: MoviesOptions): Movies {
  const { nav, engine } = options;
  const kind: PosterKind = options.kind ?? 'movie';
  const id = POSTER_SCREENS[kind];
  const timers = options.timers ?? defaultTimers;
  const tier = (): DeviceTier => options.tier?.() ?? 'full';

  const screen = signal<Screen | null>(null);
  const status = signal<MoviesStatus>('loading');
  const rail = signal<readonly MovieEntry[]>([]);
  const category = signal(0);
  const version = signal(0);
  const pending = signal(0);

  /** The rail's and grid's sizes in view on the screen drawn on (step 102d3). */
  let sizes = moviesSizes(options.screen ?? SCREEN);
  let disposed = false;
  /** Bumps on each (re)load: answers from before are dropped. */
  let seq = 0;
  let index = new ChannelIndex([]);
  /** "Recently added"'s movies, newest first, as the last load read them. */
  let recent: CatalogItem[] = [];
  /** "Continue watching"'s items, newest first, as the last read found them (step 27d). */
  let continued: CatalogItem[] = [];
  /** "Watched"'s items, newest first, as the last read found them (step 92c). */
  let seen: CatalogItem[] = [];
  /** The stored sources' ids as the last load read them: "Continue watching" and "Watched" read them again. */
  let sourceIds: string[] = [];
  /** The places' version "Continue watching" and "Watched" were last read at (-1: never): a newer one reads them again. */
  let readAt = -1;
  /** Bumps on each read of "Continue watching" and "Watched" alone: answers from before are dropped. */
  let continueSeq = 0;
  /** The playlist sources (M3U) as the last load read them: their series are episodes. */
  let playlists: string[] = [];
  /** The zone the focus was in before the header (step 92e): DOWN and Back there go back to it. */
  let lastBody: string = MOVIES_GRID;
  /** The movies of the entry on show when it has no chunks ("Continue watching", "Watched", "Recently added"), else `null`. */
  let held: CatalogItem[] | null = null;
  /** Loaded chunks, oldest use first (a Map keeps insertion order). */
  const chunks = new Map<string, CatalogItem[]>();
  const loadingChunks = new Map<string, number>();
  let requests = 0;
  let restTimer: unknown = null;
  let posters = new PosterLoader(POSTER_TIERS[tier()].parallel);

  const syncPending = (): void => {
    pending.value = requests + (restTimer === null ? 0 : 1) + posters.inFlight();
  };

  const bump = (): void => {
    version.value += 1;
  };

  /** Runs `request`, counting it in `pending` until it settles either way. */
  function track<T>(request: () => Promise<T>): Promise<T> {
    requests += 1;
    syncPending();
    let running: Promise<T>;
    try {
      running = request();
    } catch (error) {
      running = Promise.reject(error);
    }
    const done = (): void => {
      requests -= 1;
      syncPending();
    };
    running.then(done, done);
    return running;
  }

  const movieAt = (i: number): CatalogItem | null => {
    if (held !== null) return held[i] ?? null;
    const at = index.locate(i);
    if (at === null) return null;
    return chunks.get(chunkId(at))?.[at.slot] ?? null;
  };

  /** The grid's first row in view. */
  const topRow = (): number => {
    const shown = screen.value;
    return shown === null ? 0 : Math.max(0, shown.position(MOVIES_GRID).top);
  };

  /** Keeps the chunks `needed` and drops the least recently used beyond `CHUNK_CACHE`. */
  const keepChunks = (needed: readonly ChunkRef[]): void => {
    const keep = needed.map(chunkId);
    for (const id of keep) {
      const items = chunks.get(id);
      if (items !== undefined) {
        chunks.delete(id);
        chunks.set(id, items);
      }
    }
    const ids: string[] = [];
    chunks.forEach((_items, id) => ids.push(id));
    let excess = ids.length - CHUNK_CACHE;
    for (const id of ids) {
      if (excess <= 0) break;
      if (keep.indexOf(id) !== -1) continue;
      chunks.delete(id);
      excess -= 1;
    }
  };

  const loadChunk = (ref: ChunkRef): void => {
    const id = chunkId(ref);
    const mine = seq;
    loadingChunks.set(id, mine);
    track(() => engine.chunk(ref.src, kind, ref.catIdx, ref.chunk)).then(
      (items) => {
        if (loadingChunks.get(id) === mine) loadingChunks.delete(id);
        if (disposed || mine !== seq) return;
        chunks.set(id, items);
        bump();
        // The rows' posters can be asked now: the view has rested meanwhile, or rests soon.
        scheduleRest();
      },
      (error: unknown) => {
        if (loadingChunks.get(id) === mine) loadingChunks.delete(id);
        // The next move of the view asks again.
        if (!disposed) console.warn('A movie chunk could not be read', error);
      },
    );
  };

  /** Reads the chunks of the rows in view and one row either side. */
  const readView = (): void => {
    if (status.value !== 'ready' || screen.value === null) return;
    const top = topRow();
    const { columns, rows } = sizes;
    const needed = index.chunksFor((top - 1) * columns, (top + rows + 1) * columns);
    keepChunks(needed);
    for (const ref of needed) {
      const id = chunkId(ref);
      if (!chunks.has(id) && loadingChunks.get(id) !== seq) loadChunk(ref);
    }
  };

  /** The view rested: its posters, the focused tile's row first, then the rows from the top. */
  const rest = (): void => {
    restTimer = null;
    if (disposed || screen.value === null || status.value !== 'ready') {
      syncPending();
      return;
    }
    const top = topRow();
    const focused = screen.value.position(MOVIES_GRID).index;
    const { columns } = sizes;
    const focusRow = focused < 0 ? top : Math.floor(focused / columns);
    // (The focused row comes again among the others: the loader asks a poster once.)
    const rows = [focusRow];
    for (let r = top; r < top + sizes.rows; r += 1) rows.push(r);
    const urls: (string | null)[] = [];
    for (const r of rows) for (let i = r * columns; i < (r + 1) * columns; i += 1) urls.push(movieAt(i)?.logo ?? null);
    posters.rest(urls);
    syncPending();
    bump();
  };

  const scheduleRest = (): void => {
    if (screen.value === null) return;
    if (restTimer !== null) timers.clear(restTimer);
    restTimer = timers.set(rest, POSTER_TIERS[tier()].restMs);
    syncPending();
  };

  const stopRest = (): void => {
    if (restTimer !== null) timers.clear(restTimer);
    restTimer = null;
  };

  /**
   * Shows rail entry `i` with movie `place` focused (the focus engine clamps it to the new grid and
   * scrolls the view as little as it can: to the top for the first movie, and where it was for a
   * swap's kept place, so no step reads the top's chunks).
   */
  const showCategory = (i: number, place = 0): void => {
    const shown = screen.value;
    // (Never "Locked groups": a load picks an entry by its ref, and OK on it asks the app.)
    const picked = rail.value[i];
    if (shown === null || picked === undefined) return;
    category.value = i;
    held = picked.kind === 'recent' ? recent : picked.kind === 'continue' ? continued : picked.kind === 'watched' ? seen : null;
    index = new ChannelIndex(picked.parts);
    shown.update(gridZone(held === null ? index.count : held.length, sizes));
    shown.focus(MOVIES_GRID, place);
  };

  /**
   * "Continue watching"'s and "Watched"'s items from sources `ids` (none without the places), the
   * places' version first taken.
   */
  const readPersonal = (ids: string[]): Promise<readonly [CatalogItem[], CatalogItem[]]> => {
    const kept = options.progress;
    if (kept === undefined) return Promise.resolve([[], []] as const);
    readAt = kept.version.peek();
    const left = kept.unfinished();
    const watched = kept.watched(kind);
    // (Nothing kept: nothing to ask.)
    return Promise.all([
      left.length === 0 ? Promise.resolve([]) : engine.itemsByKey({ keys: left, kind, sources: ids, limit: CONTINUE_MAX }),
      watched.length === 0 ? Promise.resolve([]) : engine.itemsByKey({ keys: watched, kind, sources: ids, limit: WATCHED_MAX }),
    ] as const);
  };

  /**
   * The stored sources, each one's movie categories, the newest movies across them, what was left
   * part way and what was watched, and the locks (step 38b).
   */
  const readSources = async (): Promise<{ records: StoredSource[]; ids: string[]; lists: CategoryInfo[][]; newest: RecentItem[]; left: CatalogItem[]; watched: CatalogItem[]; locks: RailLocks }> => {
    const records = storedSources(await engine.profile());
    const ids: string[] = [];
    for (const r of records) ids.push(r.id);
    const read = await Promise.all([Promise.all(records.map((r) => engine.categories(r.id, kind))), engine.recent({ sources: ids, kind }), readPersonal(ids), readLocks(engine, kind)] as const);
    return { records, ids, lists: read[0], newest: read[1], left: read[2][0], watched: read[2][1], locks: read[3] };
  };

  /** The rail entry on show, as a catalog swap finds it again (`null`: nothing yet). */
  const shownRef = (): MovieRef => {
    const shown = rail.value[category.value];
    if (shown === undefined) return null;
    // (The movies' rail has no favourites list.)
    if (shown.kind !== 'category') return shown.kind as 'continue' | 'watched' | 'recent' | 'all';
    const part = shown.parts[0];
    return part === undefined ? null : { src: part.src, name: shown.name };
  };

  /**
   * Reads the sources and their categories. `keep`: the category to show again (a catalog swap),
   * and the grid's place to focus there; without it, the loading screen first.
   */
  const load = (keep?: { readonly ref: MovieRef; readonly place: number }, unlocked?: boolean): void => {
    seq += 1;
    // (A read of "Continue watching" alone still out is dropped: this load reads it too.)
    continueSeq += 1;
    const mine = seq;
    loadingChunks.clear();
    if (keep === undefined) {
      status.value = 'loading';
      screen.value?.update(retryZone(0));
    }
    track(readSources).then(
      ({ records, ids, lists, newest, left, watched, locks }) => {
        const shown = screen.value;
        if (disposed || mine !== seq || shown === null) return;
        const entries: MovieEntry[] = [];
        if (left.length > 0) entries.push(heldEntry('continue', left.length));
        if (watched.length > 0) entries.push(heldEntry('watched', watched.length));
        if (newest.length > 0) entries.push(heldEntry('recent', newest.length));
        for (const entry of railEntries(
          records.map((r, i) => ({ src: r.id, name: r.name, categories: lists[i] ?? [] })),
          undefined,
          locks,
        ))
          entries.push(entry);
        // (A swap's old tiles show until here.)
        chunks.clear();
        recent = [];
        for (const r of newest) recent.push(r.item);
        continued = left;
        seen = watched;
        sourceIds = ids;
        playlists = [];
        // Playlists: links and files from the phone (step 31d2b1).
        for (const r of records) if (r.type !== 'xtream') playlists.push(r.id);
        held = null;
        rail.value = entries;
        shown.update(railZone(entries.length, sizes));
        if (entries.length === 0) {
          status.value = 'empty';
          shown.update(gridZone(0, sizes));
          bump();
          return;
        }
        status.value = 'ready';
        const ref = keep === undefined ? null : keep.ref;
        const found = ref === null ? -1 : findMovieEntry(entries, ref);
        // (The start, or an entry gone: never "Watched", step 92c.)
        const pick = found === -1 ? startEntry(entries) : found;
        // The same category: the same place in it (the grid clamps it); another one: its first movie.
        const place = keep !== undefined && found !== -1 ? keep.place : 0;
        // A swap keeps the focus where it was: on the rail it stays there.
        const onRail = keep !== undefined && shown.active === MOVIES_RAIL;
        // On the header's "Search" (step 92e: UP while it loaded, or a swap meanwhile), it stays there.
        const onHeader = shown.active === MOVIES_HEADER;
        showCategory(pick, place);
        // After an unlock or a relock (step 38b): the first group that came back, or "Locked groups".
        const moved = onRail && unlocked !== undefined ? lockFocus(entries, unlocked) : -1;
        if (onRail) shown.focus(MOVIES_RAIL, moved !== -1 ? moved : pick);
        // From the grid, LEFT and Back go to the entry on show (step 92c: the start may be past "Watched").
        else shown.remember(MOVIES_RAIL, pick);
        if (onHeader) shown.focus(MOVIES_HEADER, MOVIES_HEADER_SEARCH);
        bump();
        // (Its chunks' arrival asks the posters: the load cleared them all. "Continue watching" and
        // "Recently added" have none to wait for: their posters come at the rest.)
        readView();
        if (held !== null) scheduleRest();
      },
      (error: unknown) => {
        const shown = screen.value;
        if (disposed || mine !== seq || shown === null) return;
        console.warn('The movie categories could not be read', error);
        status.value = 'failed';
        shown.update(retryZone(1));
        shown.focus(MOVIES_RETRY, 0);
        bump();
      },
    );
  };

  /**
   * "Continue watching" and "Watched" read again (steps 27d, 92c): the screen is back on top after
   * the places changed. Each entry comes, goes or takes its new list; the entry on show stays on
   * show, and the rail's place follows the entries as they move. In either one the grid's focus
   * follows its item; one gone keeps its index (the grid clamps it); the entry gone, the screen's
   * start (`startEntry`) from its first item.
   */
  const applyPersonal = (left: CatalogItem[], watched: CatalogItem[]): void => {
    const shown = screen.value!;
    const before = rail.value;
    let lead = 0;
    while (isPersonal(before[lead])) lead += 1;
    const entries: MovieEntry[] = [];
    if (left.length > 0) entries.push(heldEntry('continue', left.length));
    if (watched.length > 0) entries.push(heldEntry('watched', watched.length));
    for (let i = lead; i < before.length; i += 1) entries.push(before[i]!);
    const shift = entries.length - before.length;
    /** Where entry `i` of the rail before is now (one gone: where it was, the navigator clamps it). */
    const moved = (i: number): number => {
      if (i >= lead) return i + shift;
      const at = findMovieEntry(entries, (before[i] as RecentEntry).kind);
      return at === -1 ? i : at;
    };
    const active = shown.active;
    const railAt = shown.position(MOVIES_RAIL).index;
    const gridAt = shown.position(MOVIES_GRID).index;
    const onShow = before[category.value];
    const personal = isPersonal(onShow) ? onShow.kind : null;
    const followed = personal === 'continue' ? continued[gridAt] : personal === 'watched' ? seen[gridAt] : undefined;
    continued = left;
    seen = watched;
    rail.value = entries;
    shown.update(railZone(entries.length, sizes));
    if (entries.length === 0) {
      status.value = 'empty';
      held = null;
      shown.update(gridZone(0, sizes));
      bump();
      return;
    }
    const now = personal === null ? -1 : findMovieEntry(entries, personal);
    /** The rail's place: `index` with the focus on the rail, else remembered (the navigator clamps it); the focus stays in its zone. */
    const placeRail = (index: number): void => {
      if (active === MOVIES_RAIL) shown.focus(MOVIES_RAIL, index);
      else shown.remember(MOVIES_RAIL, index);
    };
    if (personal !== null && now === -1) {
      // Gone from under the focus: the screen's start, from its first item.
      const start = startEntry(entries);
      showCategory(start);
      placeRail(start);
    } else if (personal !== null) {
      const items = personal === 'continue' ? left : watched;
      let place = gridAt;
      if (followed !== undefined) for (let i = 0; i < items.length; i += 1) if (items[i]!.key === followed.key) place = i;
      // The grid takes the new list; the rail's place moves with its entries.
      showCategory(now, place);
      placeRail(moved(railAt));
    } else {
      category.value += shift;
      placeRail(moved(railAt));
    }
    bump();
    // A new list's posters come at the rest: a focus that kept its place told nobody.
    if (held !== null) scheduleRest();
  };

  /** Reads "Continue watching" and "Watched" again when the places changed since their last read (steps 27d, 92c). */
  const refreshPersonal = (): void => {
    const kept = options.progress;
    if (kept === undefined || status.value !== 'ready' || kept.version.peek() === readAt) return;
    continueSeq += 1;
    const mine = continueSeq;
    track(() => readPersonal(sourceIds)).then(
      ([left, watched]) => {
        // (A load since, which a new status always comes with, bumped the number.)
        if (disposed || mine !== continueSeq || screen.value === null) return;
        applyPersonal(left, watched);
      },
      // (The next open reads them again.)
      (error: unknown) => console.warn('"Continue watching" and "Watched" could not be read', error),
    );
  };

  const close = (): void => {
    const shown = screen.value;
    if (shown === null) return;
    stopRest();
    screen.value = null;
    chunks.clear();
    recent = [];
    held = null;
    loadingChunks.clear();
    posters.clear();
    syncPending();
    // Only Back closes it: it is on top.
    nav.pop();
  };

  /** The search on this kind and the category on show (step 92e). */
  const openSearch = (): void => options.openSearch?.(searchFrom(kind, rail.value[category.value]));

  const onIntent = (intent: string, focus: Focus): boolean => {
    // The blue key anywhere on the screen (step 92e), as on the live screen: the search.
    if (intent === 'BLUE') {
      openSearch();
      return true;
    }
    // DOWN or Back in the header: back to the zone the focus came from (Back closes an empty screen).
    if ((intent === 'DOWN' || intent === 'BACK') && focus.zone === MOVIES_HEADER) {
      const shown = screen.value!;
      if ((shown.zone(lastBody) as { count: number }).count > 0) {
        shown.focus(lastBody, shown.position(lastBody).index);
        return true;
      }
      if (intent === 'DOWN') return false;
    }
    if (intent !== 'BACK') return false;
    // Back in the grid goes to the rail, on the category on show.
    if (focus.zone === MOVIES_GRID && rail.value.length > 0) {
      screen.value?.focus(MOVIES_RAIL, category.value);
      return true;
    }
    close();
    return true;
  };

  const onSelect = (focus: Focus): void => {
    if (focus.zone === MOVIES_RAIL && rail.value[focus.index]?.kind === 'locked') options.lockEntry?.();
    else if (focus.zone === MOVIES_RAIL) showCategory(focus.index);
    else if (focus.zone === MOVIES_RETRY) load();
    else if (focus.zone === MOVIES_HEADER) openSearch();
    else if (focus.zone === MOVIES_GRID) {
      const item = movieAt(focus.index);
      if (item !== null) options.select?.(item);
    }
  };

  const stopFollowing = nav.subscribe((focus) => {
    if (focus.screen !== id || screen.value === null) return;
    if (focus.zone !== MOVIES_HEADER) lastBody = focus.zone;
    // No poster starts while the keys go down: the ones still waiting wait for the next rest.
    posters.hold();
    readView();
    scheduleRest();
    // Back on top after a play (steps 27d, 92c): "Continue watching" and "Watched" again.
    refreshPersonal();
  });

  return {
    kind,
    id,
    screen,
    status,
    rail,
    category,
    version,
    pending,
    movie: movieAt,
    episodes(i: number): boolean {
      const entry = rail.value[i];
      if (kind !== 'series' || entry === undefined || entry.parts.length === 0) return false;
      for (const part of entry.parts) if (playlists.indexOf(part.src) === -1) return false;
      return true;
    },
    poster(i: number): string | undefined {
      const item = movieAt(i);
      return item === null ? undefined : posters.src(item.logo);
    },
    progress(i: number): number | undefined {
      const kept = options.progress;
      if (kept === undefined) return undefined;
      // Read for the screen: a position saved since draws the tiles again.
      void kept.version.value;
      const item = movieAt(i);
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
    open(): void {
      if (disposed || screen.value !== null) return;
      posters = new PosterLoader(POSTER_TIERS[tier()].parallel);
      // Back while it loads closes it (an old rail would send the focus there).
      rail.value = [];
      lastBody = MOVIES_GRID;
      const shown = nav.push({
        id,
        zones: [HEADER_ZONE, railZone(0, sizes), gridZone(0, sizes), retryZone(0)],
        initial: MOVIES_GRID,
        onIntent,
        onSelect,
      });
      screen.value = shown;
      load();
    },
    catalogChanged(): void {
      const shown = screen.value;
      if (disposed || shown === null) return;
      if (status.value !== 'ready') {
        load();
        return;
      }
      load({ ref: shownRef(), place: shown.position(MOVIES_GRID).index });
    },
    lockChanged(unlocked: boolean): void {
      const shown = screen.value;
      if (disposed || shown === null) return;
      if (status.value !== 'ready') {
        load();
        return;
      }
      load({ ref: shownRef(), place: shown.position(MOVIES_GRID).index }, unlocked);
    },
    setScreen(drawnOn: Viewport): void {
      sizes = moviesSizes(drawnOn);
      const shown = screen.value;
      if (shown === null) return;
      // (`update` keeps each zone's count and its focus: the new window is read, and its posters asked once it rests.)
      shown.update(railZone((shown.zone(MOVIES_RAIL) as { count: number }).count, sizes));
      shown.update(gridZone((shown.zone(MOVIES_GRID) as { count: number }).count, sizes));
      bump();
      readView();
      scheduleRest();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      seq += 1;
      stopRest();
      stopFollowing();
      chunks.clear();
      recent = [];
      held = null;
      posters.clear();
      syncPending();
    },
  };
}

/**
 * OK on a tile of the series screen (step 27a). A playlist's episode has its own URL: it opens as
 * a movie does (`episode`: the movie details, play, resume by its key). An Xtream show has none
 * (its episodes come from `get_series_info`): it opens its own details (`show`, step 27b).
 */
export function selectSeries(item: CatalogItem, open: { readonly episode: (item: CatalogItem) => void; readonly show: (item: CatalogItem) => void }): void {
  if (item.url !== '') open.episode(item);
  else open.show(item);
}

/** A trailing season and episode mark: "S01 E01", "S1E2", "s01.e01", after a space or a separator. */
const EPISODE_MARK = /^(.*?)[\s\-_.:|]*\b(S\d{1,3})[\s._-]?(E\d{1,4})\s*$/i;

/**
 * A tile's text (step 27a): its name without a trailing season and episode mark ("Show S01 E01"
 * gives "Show" over "S01 E01"), so the poster tile's two lines never cut the one part that tells a
 * playlist's episodes apart (a panel's VOD lists sometimes hold episodes too). A name with no such
 * mark, or nothing before it, stays whole. Display only: nothing groups the episodes into shows.
 */
export function episodeLabel(name: string): { readonly title: string; readonly mark: string | null } {
  const found = EPISODE_MARK.exec(name);
  if (found === null || found[1] === '') return { title: name, mark: null };
  return { title: found[1]!, mark: `${found[2]!.toUpperCase()} ${found[3]!.toUpperCase()}` };
}
