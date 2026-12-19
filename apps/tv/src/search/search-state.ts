import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey, ContentKind, DeviceTier, SearchHit, SearchResult } from '@lablo/core';
import type { CancelToken, EpgNowNext, ItemRef, LoadedProfile, ProfileEdit, SearchRequest } from '@lablo/data';
import { CancelSource, searchesOf, withSearch } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';
import type { EditorBinding, Focus, Navigator, Screen, TextEditorOptions, Viewport, ZoneSpec } from '@lablo/ui';
import { LAYOUT, SCREEN, bindEditor, createTextEditor, fits } from '@lablo/ui';
import type { Timers } from '../live/live-state';
import { POSTER_TIERS, PosterLoader } from '../movies/posters';
import { storedSources } from '../onboarding/engine-loader';
import { SEARCH_SCREEN } from './search-id';

/**
 * The search screen (RELAY step 28a, architecture.md §1.2 "Built in step 28a"; tiles and the
 * kind filter, step 92d): the live channels, movies and series whose names hold every word
 * typed, across the sources. Pushed on the live navigator by the header's "Search".
 *
 *   field    (the search field: OK opens the TV's keyboard; each change searches again)
 *   recent   (step 96p3: the recent searches, a row each, then "Clear recent searches"; only while nothing is typed)
 *   filters  (All, Live, Movies, Series: at the field's end; OK searches the text again in that kind)
 *   live, movie, series  ("All": a row of tiles per kind, each sideways, its own best first)
 *   results  (one kind: its tiles in a grid)
 *
 * - **A search per change of the text or the filter** (`find`, the query worker's `search` over
 *   the sources the profile holds, in its order): "All" asks once per kind, so each row has its
 *   own best `SEARCH.limit` and its own count; a kind asks for that kind alone (a playlist's
 *   episodes are series). The search before is cancelled, and an answer for older text, an older
 *   filter, an older opening or a closed screen is dropped. Until the new answer comes, the tiles
 *   of the last one stay, as they were laid out (`layout`). Nothing typed searches nothing.
 * - **The tiles' items** are read a page at a time (`SEARCH.page` hits, through `items`), only
 *   the pages around each row's window; every page of the answer on show is kept.
 * - **The images** (channel logos, posters: `posters.ts`) are asked once the view has rested.
 * - **A channel's tile** (step 96p2, ux-pass W7) has its number, as the live list's: the
 *   provider's or the user's (the item's `chno`), else its place in the provider's whole list
 *   (`place`). Its programme on now comes from one `nowNext` call for the channels in view once
 *   the view has rested; each is asked again when its programme has ended.
 * - **OK on a tile** whose item is read calls `select` with the item and its hit; the screen stays
 *   under what opens (the player, the details), and Back there returns to the same tile.
 * - **Recent searches** (step 96p3, ux-pass W8): the viewer's (the profile's `searches`, read at
 *   each opening), a row each under the field while nothing is typed; OK on one types it and
 *   searches it, OK on the last row clears them. A text is kept when a tile found for it is opened
 *   (`editProfile` `search`), not as it is typed; a kids viewer's edit is refused, so it keeps none.
 * - **Back** in the filters or the results goes to the field; on the field it closes the screen.
 * - **A catalog swap** (`catalogChanged`) searches the text again; the focus keeps its tile.
 * - **Opened from a screen** (step 92e: `open(from)`): its kind is the filter chosen, and the
 *   category on show there narrows the search (`scope`); a line under the field names it, with one
 *   button, "Search everything" (`widen`: "All", no category). Another filter drops it too.
 *   scope    (that button: between the field and the results, only while there is a category)
 */

export { SEARCH_SCREEN };

/** The zones' ids on the screen (`SEARCH_SCREEN`). */
export const SEARCH_FIELD = 'field';
export const SEARCH_FILTERS = 'filters';
/** One kind's grid (a filter other than "All"). "All"'s rows are zones named by their kinds. */
export const SEARCH_RESULTS = 'results';
/** The category's line: its "Search everything" button (step 92e). */
export const SEARCH_SCOPE = 'scope';
/** The recent searches' rows, then "Clear recent searches" (step 96p3). */
export const SEARCH_RECENT = 'recent';
/** The DOM id of the search field's input (the text editor finds it by this). */
export const SEARCH_FIELD_ID = 'search-field';

/** "All"'s rows, in this order. */
export const SEARCH_KINDS: readonly ContentKind[] = ['live', 'movie', 'series'];
export type SearchFilter = 'all' | ContentKind;
/** The filter buttons, in this order. */
export const SEARCH_FILTER_ORDER: readonly SearchFilter[] = ['all', 'live', 'movie', 'series'];

/** Sizes, all layout constants (no DOM measuring). search.css uses the same numbers. */
export const SEARCH = {
  /** The header (as the settings screens'): 56 px and a 24 px gap. */
  headerHeight: 56,
  headerGap: 24,
  /**
   * The search field: its 32 px label and 8 px gap, its 72 px box, an 8 px gap and its 30 px note
   * (TextField.css). The filter buttons sit at its end, level with its box.
   */
  fieldHeight: 150,
  fieldGap: 16,
  /** A row's title (a heading line) and its gap to the tiles (as Home's shelves). */
  titleHeight: 44,
  titleGap: 12,
  /** Between two tiles, sideways and down. */
  tileGap: 24,
  /** Between two rows of "All". */
  rowGap: 32,
  /** Hits per read of their items. */
  page: 20,
  /** The most hits a search lists, per kind (core's `SEARCH_LIMIT`). */
  limit: 200,
  /** The category's line (a button's height, as the rail's rows) and its gap to the results. */
  scopeHeight: LAYOUT.railHeight,
  scopeGap: 16,
} as const;

/** A category on show where Search was opened: its name and its parts (a source's categories by number). */
export interface SearchCategoryOnShow {
  readonly name: string;
  readonly parts: readonly { readonly src: string; readonly catIdx: number }[];
}

/**
 * Where Search was opened (step 92e): the screen's kind, and the category on show there (absent:
 * a list such as the favourites, "Recently watched" or "Watched", or everything, narrows by kind).
 */
export interface SearchFrom {
  readonly kind: ContentKind;
  readonly category?: SearchCategoryOnShow;
}

/** Under the header and the field on `screen`, the results. */
export function searchBody(screen: Viewport): number {
  return screen.height - 2 * screen.safeY - SEARCH.headerHeight - SEARCH.headerGap - SEARCH.fieldHeight - SEARCH.fieldGap;
}
/** The results' height on the TV. */
export const SEARCH_BODY = searchBody(SCREEN);
/** A row of "All": its title over a line of tiles (a poster's, the tallest). */
export const SEARCH_ROW_HEIGHT = SEARCH.titleHeight + SEARCH.titleGap + LAYOUT.posterHeight;

/**
 * "All"'s rows in view at once on `screen` (step 102d3; the sizes below too: at least one of
 * each, a small screen scrolls them).
 */
export function rowsShown(screen: Viewport = SCREEN): number {
  return Math.max(1, fits(searchBody(screen), SEARCH_ROW_HEIGHT, SEARCH.rowGap));
}
/** "All"'s rows in view at once on the TV. */
export const SEARCH_ROWS_SHOWN = rowsShown();

/** A kind's tile: landscape for a channel (its logo), a poster for a movie or a show. */
export function tileSize(kind: ContentKind): { readonly width: number; readonly height: number } {
  return kind === 'live' ? { width: LAYOUT.tileWidth, height: LAYOUT.tileHeight } : { width: LAYOUT.posterWidth, height: LAYOUT.posterHeight };
}

/** A kind's tiles across the safe width of `screen`: in view on a row of "All", and a row of its grid. */
export function tilesAcross(kind: ContentKind, screen: Viewport = SCREEN): number {
  return Math.max(1, fits(screen.width - 2 * screen.safeX, tileSize(kind).width, SEARCH.tileGap));
}

/** A kind's grid rows in view on `screen` (`scoped`: under the category's line). */
export function gridRowsShown(kind: ContentKind, scoped = false, screen: Viewport = SCREEN): number {
  const body = searchBody(screen);
  return Math.max(1, fits(scoped ? body - SEARCH.scopeHeight - SEARCH.scopeGap : body, tileSize(kind).height, SEARCH.tileGap));
}

/**
 * `idle`: nothing typed; `searching`: the first answer for the text and the filter isn't in (the
 * last tiles stay); `ready`: the tiles are theirs; `failed`: their search failed.
 */
export type SearchStatus = 'idle' | 'searching' | 'ready' | 'failed';

/** What the screen needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface SearchEngine {
  profile(): Promise<LoadedProfile | null>;
  find(req: SearchRequest, cancel?: CancelToken): Promise<SearchResult>;
  items(refs: ItemRef[]): Promise<(CatalogItem | null)[]>;
  nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]>;
  /** A recent search kept or cleared (step 96p3): `true` when written. */
  editProfile(edit: ProfileEdit): Promise<boolean>;
}

export interface SearchOptions {
  /** The live screen's navigator: the search is a screen on it. */
  readonly nav: Navigator;
  readonly engine: SearchEngine;
  /** OK on a tile: a channel plays, a movie's or a show's details open. */
  readonly select: (item: CatalogItem, hit: SearchHit) => void;
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** The device tier (the images' pace), read at each opening. Default `full`. */
  readonly tier?: () => DeviceTier;
  /** The images' rest timer (tests); default `setTimeout`. */
  readonly timers?: Timers;
  /** Finds the search field's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The clock (the click pairing in the editor; the programmes on now). Default `Date.now`. */
  readonly now?: () => number;
  /**
   * A channel hit's place in the provider's whole list, as the live list counts it (main: the live
   * screen's `placeOf`; -1: unknown, no number shown). Default: unknown.
   */
  readonly place?: (hit: SearchHit) => number;
  /**
   * The screen drawn on (step 102d3; createApp's `shape.screen`; absent: the TV's `SCREEN`): the
   * rows, tiles and grid rows in view. A new one lays an open search out again around the focus.
   */
  readonly screen?: ReadonlySignal<Viewport>;
}

export interface Search {
  /** The screen while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly editor: EditorBinding;
  readonly status: ReadonlySignal<SearchStatus>;
  /** What is typed in the field. */
  readonly query: ReadonlySignal<string>;
  /** The filter button chosen. */
  readonly filter: ReadonlySignal<SearchFilter>;
  /** The text the tiles on show were found for (`''`: none). */
  readonly answered: ReadonlySignal<string>;
  /** The filter the tiles on show were found with: "All" lays them out in rows, a kind in a grid. */
  readonly layout: ReadonlySignal<SearchFilter>;
  /** The kinds with tiles on show, in `SEARCH_KINDS` order. */
  readonly rows: ReadonlySignal<readonly ContentKind[]>;
  /** "All": the first of `rows` in view. */
  readonly top: ReadonlySignal<number>;
  /** The screen drawn on (step 102d3): "All"'s rows in view are `rowsShown(drawnOn)`. */
  readonly drawnOn: ReadonlySignal<Viewport>;
  /** The tiles on show, every kind's (at most `SEARCH.limit` each). */
  readonly count: ReadonlySignal<number>;
  /** How many items matched in all (more than `count` when a kind's list is cut). */
  readonly total: ReadonlySignal<number>;
  /** Bumps when tiles or their images come in or go: the screen draws again. */
  readonly drawn: ReadonlySignal<number>;
  /** Requests, a rest and images in flight: 0 means the screen is settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  /** The category searched in (step 92e; `null`: none). */
  readonly scope: ReadonlySignal<SearchCategoryOnShow | null>;
  /** The recent searches on show, newest first (step 96p3): none while something is typed. */
  readonly recent: ReadonlySignal<readonly string[]>;
  /** Kind `kind`'s tiles on show. */
  listed(kind: ContentKind): number;
  /** How many items of kind `kind` matched (more than `listed` when its list is cut). */
  matched(kind: ContentKind): number;
  /** The zone kind `kind`'s tiles are in: its row with "All", else the grid. */
  zoneOf(kind: ContentKind): string;
  /** Tile `index`'s item, or `null` while its page isn't read (or the item is gone). */
  item(kind: ContentKind, index: number): CatalogItem | null;
  /** Tile `index`'s hit (`null`: no such tile). */
  hit(kind: ContentKind, index: number): SearchHit | null;
  /** Tile `index`'s image to draw (`undefined`: none yet, its name on the tile's background). */
  image(kind: ContentKind, index: number): string | undefined;
  /** Channel tile `index`'s number (`null`: its item isn't read, or its place is unknown). */
  number(index: number): number | null;
  /** Channel tile `index`'s programme on now (`undefined`: not asked yet, none, or no guide). */
  onNow(index: number): string | undefined;
  imageLoaded(url: string): void;
  imageFailed(url: string): void;
  /**
   * Opens the screen on the field with nothing typed: "All" chosen, or `from`'s kind and the
   * category on show there (step 92e).
   */
  open(from?: SearchFrom): void;
  /**
   * A touch list's own scroll (step 102d2): "All"'s rows in view start at row `first` (kept
   * within them), a kind's grid at its row `first`; the focus stays where it is, and the images
   * in view come once it rests. New tiles keep that view until the focus moves or another
   * answer comes. The TVs never call it.
   */
  scrollTo(first: number): void;
  setQuery(value: string): void;
  /** Chooses a filter: the text typed is searched again in it (another filter drops the category). */
  setFilter(filter: SearchFilter): void;
  /** "Search everything" (step 92e): "All", no category; the text is searched again. */
  widen(): void;
  /** A catalog swapped in: the text is searched again. */
  catalogChanged(): void;
  dispose(): void;
}

/** One kind's answer on show. */
interface Found {
  readonly hits: SearchHit[];
  readonly total: number;
  /** Its pages read, by page number. */
  readonly pages: Map<number, (CatalogItem | null)[]>;
  /** Its pages asked for (a page read stays asked for). */
  readonly asking: Set<number>;
}

const nothing = (hits: SearchHit[] = [], total = 0): Found => ({ hits, total, pages: new Map(), asking: new Set() });

const noAnswer = (): Record<ContentKind, Found> => ({ live: nothing(), movie: nothing(), series: nothing() });

/** No recent searches (one list, so a change is a new one). */
const NO_SEARCHES: readonly string[] = [];

// (DOWN and UP pass the category's line when it is empty: the navigator skips an empty zone.)
const FIELD_ZONE: ZoneSpec = { kind: 'list', id: SEARCH_FIELD, axis: 'vertical', count: 1, neighbours: { end: SEARCH_FILTERS, down: SEARCH_SCOPE } };
const FILTERS_ZONE: ZoneSpec = { kind: 'list', id: SEARCH_FILTERS, axis: 'horizontal', count: SEARCH_FILTER_ORDER.length, neighbours: { start: SEARCH_FIELD, down: SEARCH_SCOPE } };

/** The category's line: one button while there is a category. */
function scopeZone(shown: boolean): ZoneSpec {
  return { kind: 'list', id: SEARCH_SCOPE, axis: 'horizontal', count: shown ? 1 : 0, neighbours: { up: SEARCH_FIELD, down: SEARCH_RECENT } };
}

/** The recent searches (step 96p3): `count` rows, the last "Clear recent searches" (0: none on show). Never beside the results. */
function recentZone(count: number): ZoneSpec {
  return { kind: 'list', id: SEARCH_RECENT, axis: 'vertical', count, neighbours: { up: SEARCH_SCOPE, down: 'live' } };
}

/** "All"'s row of `kind`: UP to the row above (the field from the first), DOWN to the next (the grid after the last: empty then). */
function rowZone(kind: ContentKind, count: number, screen: Viewport): ZoneSpec {
  const at = SEARCH_KINDS.indexOf(kind);
  return {
    kind: 'list',
    id: kind,
    axis: 'horizontal',
    count,
    visible: tilesAcross(kind, screen),
    neighbours: { up: SEARCH_KINDS[at - 1] ?? SEARCH_RECENT, down: SEARCH_KINDS[at + 1] ?? SEARCH_RESULTS },
  };
}

function gridZone(kind: ContentKind, count: number, scoped: boolean, screen: Viewport): ZoneSpec {
  return { kind: 'grid', id: SEARCH_RESULTS, columns: tilesAcross(kind, screen), count, visibleRows: gridRowsShown(kind, scoped, screen), neighbours: { up: SEARCH_RECENT } };
}

/** Where a hit's item is stored. */
function refOf(hit: SearchHit): ItemRef {
  return { src: hit.src, kind: hit.kind, gen: hit.gen, catIdx: hit.catIdx, chunk: hit.chunk, slot: hit.slot };
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createSearch(options: SearchOptions): Search {
  const { nav, engine } = options;
  const tier = options.tier ?? ((): DeviceTier => 'full');
  const timers = options.timers ?? defaultTimers;
  const screen = signal<Screen | null>(null);
  /** The screen drawn on (step 102d3): `options.screen`'s, which its subscription below sets at once. */
  const drawnOn = signal<Viewport>(SCREEN);
  const status = signal<SearchStatus>('idle');
  const query = signal('');
  const filter = signal<SearchFilter>('all');
  const answered = signal('');
  const layout = signal<SearchFilter>('all');
  const rows = signal<readonly ContentKind[]>([]);
  const top = signal(0);
  const count = signal(0);
  const total = signal(0);
  const drawn = signal(0);
  const pending = signal(0);
  const scope = signal<SearchCategoryOnShow | null>(null);
  const recent = signal<readonly string[]>(NO_SEARCHES);
  /** The viewer's recent searches, read at the opening (step 96p3). */
  let searches: readonly string[] = NO_SEARCHES;
  let disposed = false;
  /** Bumps at each search, and when the screen closes or is disposed: answers for an older one are dropped. */
  let searchSeq = 0;
  /** The search running now (cancelled by the next). */
  let running: CancelSource | null = null;
  /** The profile's sources, in its order, read at each opening. */
  let sources: Promise<string[]> = Promise.resolve([]);
  /** The answer on show, by kind (each a new object at each answer: older pages are dropped). */
  let found = noAnswer();
  let requests = 0;
  let restTimer: unknown = null;
  let placing = false;
  /** The focus (`focusAt`) when a touch list last scrolled "All"'s rows (`null`: the focus moved, or another answer came, since). */
  let scrolledAt: string | null = null;
  const focusAt = (shown: Screen): string => shown.active + ' ' + shown.position(shown.active).index;
  let posters = new PosterLoader(POSTER_TIERS[tier()].parallel);
  const clock = options.now ?? ((): number => Date.now());
  const placeOf = options.place ?? ((): number => -1);
  /** The channels' now/next by key, and the keys asked (step 96p2), since the opening. */
  let guides = new Map<ContentKey, EpgNowNext>();
  let askingGuides = new Set<ContentKey>();
  /** Bumps when `guides` starts again (an opening, a close, the dispose): older answers are dropped. */
  let guideSeq = 0;

  const syncPending = (): void => {
    pending.value = requests + (restTimer === null ? 0 : 1) + posters.inFlight();
  };

  const bump = (): void => {
    drawn.value += 1;
  };

  function track<T>(started: Promise<T>): Promise<T> {
    requests += 1;
    syncPending();
    const done = (): void => {
      requests -= 1;
      syncPending();
    };
    started.then(done, done);
    return started;
  }

  const zoneOf = (kind: ContentKind): string => (layout.value === 'all' ? kind : SEARCH_RESULTS);

  /** The kind of a results zone's tiles (`null`: the field or the filters). */
  const kindIn = (zone: string): ContentKind | null => {
    if (zone === SEARCH_RESULTS) return layout.value === 'all' ? null : layout.value;
    return SEARCH_KINDS.indexOf(zone as ContentKind) === -1 ? null : (zone as ContentKind);
  };

  /** Kind `kind`'s tiles in view: the first and how many. */
  const inView = (shown: Screen, kind: ContentKind): { readonly first: number; readonly size: number } => {
    const at = shown.position(zoneOf(kind)).top;
    const across = tilesAcross(kind, drawnOn.peek());
    return layout.value === 'all' ? { first: at, size: across } : { first: at * across, size: gridRowsShown(kind, scope.value !== null, drawnOn.peek()) * across };
  };

  /** The kinds whose tiles are in view: "All"'s rows from `top`, or the grid's kind. */
  const kindsInView = (): readonly ContentKind[] => (layout.value === 'all' ? rows.value.slice(top.value, top.value + rowsShown(drawnOn.peek())) : rows.value);

  /** Asks the pages each kind's window needs (it and one window either side) that aren't asked for. */
  const fill = (): void => {
    const shown = screen.value;
    if (shown === null) return;
    for (const kind of rows.value) {
      const { hits, asking } = found[kind];
      const { first, size } = inView(shown, kind);
      const last = Math.min(hits.length, first + 2 * size) - 1;
      for (let p = Math.floor(Math.max(0, first - size) / SEARCH.page); p * SEARCH.page <= last; p += 1) if (!asking.has(p)) ask(kind, p);
    }
  };

  function ask(kind: ContentKind, page: number): void {
    const from = found[kind];
    from.asking.add(page);
    track(engine.items(from.hits.slice(page * SEARCH.page, (page + 1) * SEARCH.page).map(refOf))).then(
      (items) => {
        if (from !== found[kind]) return;
        from.pages.set(page, items);
        bump();
        // Its images, once the view rests.
        if (screen.value !== null) scheduleRest();
      },
      (error: unknown) => {
        if (from !== found[kind]) return;
        from.asking.delete(page);
        console.warn('The items found could not be read', error);
      },
    );
  }

  const item = (kind: ContentKind, index: number): CatalogItem | null => found[kind].pages.get(Math.floor(index / SEARCH.page))?.[index % SEARCH.page] ?? null;

  /** The view rested: the images of the tiles in view, the focused row's first. (A close and a dispose stop the wait.) */
  const rest = (): void => {
    restTimer = null;
    const shown = screen.value!;
    const kinds = kindsInView();
    const active = kindIn(shown.active);
    const urls: (string | null)[] = [];
    // (The focused row comes again among the others: the loader asks an image once.)
    for (const kind of (active !== null && kinds.indexOf(active) !== -1 ? [active] : []).concat(kinds)) {
      const { first, size } = inView(shown, kind);
      for (let i = first; i < first + size; i += 1) urls.push(item(kind, i)?.logo ?? null);
    }
    posters.rest(urls);
    if (kinds.indexOf('live') !== -1) {
      const { first, size } = inView(shown, 'live');
      askGuides(first, first + size);
    }
    syncPending();
    bump();
  };

  /** Whether a now/next is out of date at `t`: its programme on now ended, or the next one began. */
  const ended = (guide: EpgNowNext, t: number): boolean => (guide.now !== null ? guide.now.end <= t : guide.next !== null && guide.next.start <= t);

  /** Asks now/next, in one call, for the channel tiles `from` to `to - 1` read whose answer is missing or out of date. */
  function askGuides(from: number, to: number): void {
    const t = clock();
    const keys: ContentKey[] = [];
    for (let i = from; i < to; i += 1) {
      const key = item('live', i)?.key;
      if (key === undefined || askingGuides.has(key) || keys.indexOf(key) !== -1) continue;
      const known = guides.get(key);
      if (known === undefined || ended(known, t)) keys.push(key);
    }
    if (keys.length === 0) return;
    const seq = guideSeq;
    for (const key of keys) askingGuides.add(key);
    track(engine.nowNext(keys, t)).then(
      (answers) => {
        if (seq !== guideSeq) return;
        for (const key of keys) askingGuides.delete(key);
        for (const answer of answers) guides.set(answer.key, answer);
        bump();
      },
      (error: unknown) => {
        if (seq !== guideSeq) return;
        for (const key of keys) askingGuides.delete(key);
        console.warn('Now and next could not be read', error);
      },
    );
  }

  const forgetGuides = (): void => {
    guideSeq += 1;
    guides = new Map();
    askingGuides = new Set();
  };

  function scheduleRest(): void {
    timers.clear(restTimer);
    restTimer = timers.set(rest, POSTER_TIERS[tier()].restMs);
    syncPending();
  }

  const stopRest = (): void => {
    timers.clear(restTimer);
    restTimer = null;
    syncPending();
  };

  /** Moves `top` as little as it can to show the focused row of "All". */
  const syncTop = (shown: Screen): void => {
    const order = rows.value;
    let first = top.value;
    const shownRows = rowsShown(drawnOn.peek());
    // (A touch list's scroll holds until the focus moves: step 102d2.)
    if (scrolledAt !== focusAt(shown)) {
      scrolledAt = null;
      const at = layout.value === 'all' ? order.indexOf(shown.active as ContentKind) : -1;
      if (at !== -1 && at < first) first = at;
      else if (at >= first + shownRows) first = at - shownRows + 1;
    }
    top.value = Math.max(0, Math.min(first, order.length - shownRows));
  };

  /**
   * Lays the results zones out for the answer on show (`keep`: each keeps its place). The focus on
   * a results zone left empty goes to the field.
   */
  const place = (shown: Screen, keep: boolean): void => {
    // (Each change notifies the navigator's listeners: the zones half laid out ask no page.)
    placing = true;
    const all = layout.value === 'all';
    for (const kind of SEARCH_KINDS) {
      shown.update(rowZone(kind, all ? found[kind].hits.length : 0, drawnOn.peek()));
      if (!keep) shown.reset(kind);
    }
    shown.update(scopeZone(scope.value !== null));
    const kind = all ? 'live' : (layout.value as ContentKind);
    shown.update(gridZone(kind, all ? 0 : found[kind].hits.length, scope.value !== null, drawnOn.peek()));
    if (!keep) shown.reset(SEARCH_RESULTS);
    if (!keep) {
      top.value = 0;
      scrolledAt = null;
    }
    syncTop(shown);
    // (Only the results zones can be empty.)
    const active = shown.zone(shown.active);
    if ((active.kind === 'list' || active.kind === 'grid') && active.count === 0) shown.focus(SEARCH_FIELD, 0);
    placing = false;
  };

  /** No tiles: nothing typed (`idle`), or the search failed. */
  const clear = (shown: Screen, next: SearchStatus): void => {
    found = noAnswer();
    answered.value = '';
    layout.value = filter.value;
    rows.value = [];
    count.value = 0;
    total.value = 0;
    status.value = next;
    place(shown, false);
  };

  /** The recent searches on show: the viewer's while nothing is typed (step 96p3). A focus on them left with none goes to the field. */
  const showRecent = (shown: Screen): void => {
    const next = query.value === '' ? searches : NO_SEARCHES;
    if (next === recent.value) return;
    recent.value = next;
    placing = true;
    shown.update(recentZone(next.length === 0 ? 0 : next.length + 1));
    if (shown.active === SEARCH_RECENT && next.length === 0) shown.focus(SEARCH_FIELD, 0);
    placing = false;
  };

  /** Keeps `text` first in the viewer's recent searches (a tile found for it opened). */
  const remember = (text: string): void => {
    const next = withSearch(searches, text);
    if (next === null) return;
    track(engine.editProfile({ kind: 'search', text })).then(
      // (A kids viewer's is refused: it keeps none.)
      (written) => {
        if (written) searches = next;
      },
      (error: unknown) => console.warn('The search was not kept', error),
    );
  };

  /** OK on a recent search: it is typed and searched; on the last row, they are cleared. */
  const pickRecent = (shown: Screen, index: number): void => {
    const text = recent.value[index];
    if (text === undefined) {
      searches = NO_SEARCHES;
      showRecent(shown);
      track(engine.editProfile({ kind: 'searchesClear' })).catch((error: unknown) => console.warn('The recent searches were not cleared', error));
      return;
    }
    query.value = text;
    showRecent(shown);
    run(text, false);
  };

  /** Takes a search's answer (one result per kind of `kinds`): it replaces the tiles on show. */
  const take = (shown: Screen, text: string, using: SearchFilter, kinds: readonly ContentKind[], results: SearchResult[], keep: boolean): void => {
    found = noAnswer();
    let listed = 0;
    let matched = 0;
    kinds.forEach((kind, i) => {
      const result = results[i]!;
      found[kind] = nothing(result.hits, result.total);
      listed += result.hits.length;
      matched += result.total;
    });
    answered.value = text;
    layout.value = using;
    rows.value = SEARCH_KINDS.filter((kind) => found[kind].hits.length > 0);
    count.value = listed;
    total.value = matched;
    status.value = 'ready';
    // New text or a new filter lists from the start; a catalog swap keeps each place.
    place(shown, keep);
    fill();
    scheduleRest();
  };

  /** Searches `text` with the filter chosen (`keep`: each zone keeps its place). */
  const run = (text: string, keep: boolean): void => {
    searchSeq += 1;
    const seq = searchSeq;
    running?.cancel();
    // (Only an open screen searches.)
    const shown = screen.value!;
    if (text.trim() === '') {
      clear(shown, 'idle');
      return;
    }
    const cancel = new CancelSource();
    running = cancel;
    const using = filter.value;
    if (status.value !== 'ready' || answered.value !== text || layout.value !== using) status.value = 'searching';
    const kinds = using === 'all' ? SEARCH_KINDS : [using];
    // (The category is its kind's: another filter dropped it.)
    const within = scope.value;
    const request = (kind: ContentKind, order: string[]): SearchRequest => {
      const req: SearchRequest = { query: text, kinds: [kind], sources: order, limit: SEARCH.limit };
      if (within !== null) req.categories = within.parts.map((part) => ({ src: part.src, kind, catIdx: part.catIdx }));
      return req;
    };
    track(sources.then((order) => Promise.all(kinds.map((kind) => engine.find(request(kind, order), cancel.token))))).then(
      (results) => {
        if (seq !== searchSeq) return;
        take(shown, text, using, kinds, results, keep);
      },
      (error: unknown) => {
        if (seq !== searchSeq) return;
        console.warn('The search failed', error);
        clear(shown, 'failed');
      },
    );
  };

  /** Back on the field (the keyboard is closed: Back while it shows closes it first). */
  const close = (): void => {
    searchSeq += 1;
    forgetGuides();
    running?.cancel();
    // (The images first: `stopRest` counts what is still in flight.)
    posters.clear();
    stopRest();
    screen.value = null;
    nav.pop();
  };

  /** Drops the category: its line empties, and the focus on it goes to the field. */
  const unscope = (shown: Screen): void => {
    scope.value = null;
    placing = true;
    shown.update(scopeZone(false));
    if (shown.active === SEARCH_SCOPE) shown.focus(SEARCH_FIELD, 0);
    placing = false;
  };

  const setFilter = (next: SearchFilter): void => {
    const shown = screen.value;
    if (disposed || shown === null || next === filter.value) return;
    if (scope.value !== null) unscope(shown);
    filter.value = next;
    run(query.value, false);
  };

  const widen = (): void => {
    const shown = screen.value;
    if (disposed || shown === null || scope.value === null) return;
    unscope(shown);
    filter.value = 'all';
    run(query.value, false);
  };

  const onSelect = (focus: Focus): void => {
    if (focus.zone === SEARCH_FIELD) {
      textEditor.open(SEARCH_FIELD_ID);
      return;
    }
    if (focus.zone === SEARCH_SCOPE) {
      widen();
      return;
    }
    if (focus.zone === SEARCH_FILTERS) {
      setFilter(SEARCH_FILTER_ORDER[focus.index]!);
      return;
    }
    if (focus.zone === SEARCH_RECENT) {
      pickRecent(screen.value!, focus.index);
      return;
    }
    const kind = kindIn(focus.zone);
    const chosen = kind === null ? null : item(kind, focus.index);
    // Its page may still be on its way (a tile read is a hit's).
    if (chosen === null) return;
    remember(answered.value);
    options.select(chosen, found[kind!].hits[focus.index]!);
  };

  const textEditor = createTextEditor({ platform: options.platform, nav, find: options.find, now: options.now });
  const editor = bindEditor(textEditor);

  // (A focus move elsewhere finds the screen closed, or another screen on top: nothing then.)
  const stopFollowing = nav.subscribe((focus) => {
    const shown = screen.value;
    if (shown === null || placing || focus.screen !== SEARCH_SCREEN) return;
    syncTop(shown);
    fill();
    // No image starts while the keys go down: the ones still waiting wait for the next rest.
    posters.hold();
    scheduleRest();
  });
  // A new screen (step 102d3): an open search laid out again with its sizes, each zone at its place, the new window read.
  const stopScreen = options.screen?.subscribe((next) => {
    if (next === drawnOn.peek()) return;
    drawnOn.value = next;
    const shown = screen.value;
    if (disposed || shown === null) return;
    place(shown, true);
    fill();
    scheduleRest();
  });

  return {
    screen,
    drawnOn,
    editor,
    status,
    query,
    filter,
    answered,
    layout,
    rows,
    top,
    count,
    total,
    drawn,
    pending,
    scope,
    recent,
    listed: (kind) => found[kind].hits.length,
    matched: (kind) => found[kind].total,
    zoneOf,
    item,
    hit: (kind, index) => found[kind].hits[index] ?? null,
    image(kind: ContentKind, index: number): string | undefined {
      const at = item(kind, index);
      return at === null ? undefined : posters.src(at.logo);
    },
    imageLoaded(url: string): void {
      posters.loaded(url);
      syncPending();
      bump();
    },
    imageFailed(url: string): void {
      posters.failed(url);
      syncPending();
      bump();
    },
    number(index: number): number | null {
      const at = item('live', index);
      if (at === null) return null;
      if (at.chno !== null) return at.chno;
      // (A tile read is a hit's.)
      const place = placeOf(found.live.hits[index]!);
      return place < 0 ? null : place + 1;
    },
    onNow(index: number): string | undefined {
      const at = item('live', index);
      const now = at === null ? undefined : guides.get(at.key)?.now;
      return now === undefined || now === null || now.title === '' ? undefined : now.title;
    },
    scrollTo(first: number): void {
      const shown = screen.value;
      if (shown === null) return;
      if (layout.value !== 'all') {
        // The grid is a zone: its view moves as any zone's does (step 102d1), and the change asks its pages.
        shown.scrollTo(SEARCH_RESULTS, first);
        return;
      }
      scrolledAt = focusAt(shown);
      top.value = first;
      syncTop(shown);
      scheduleRest();
    },
    open(from?: SearchFrom): void {
      if (disposed || screen.value !== null) return;
      scrolledAt = null;
      const chosen: SearchFilter = from === undefined ? 'all' : from.kind;
      const category = from?.category;
      query.value = '';
      filter.value = chosen;
      scope.value = category !== undefined && category.parts.length > 0 ? category : null;
      // (The programmes on now were forgotten at the close.)
      found = noAnswer();
      answered.value = '';
      layout.value = chosen;
      rows.value = [];
      top.value = 0;
      count.value = 0;
      total.value = 0;
      status.value = 'idle';
      searches = NO_SEARCHES;
      recent.value = NO_SEARCHES;
      // (The tier can change from one opening to the next.)
      posters = new PosterLoader(POSTER_TIERS[tier()].parallel);
      const read = track(engine.profile());
      sources = read.then(
        (profile) => storedSources(profile).map((s) => s.id),
        (error: unknown) => {
          console.warn('The sources could not be read', error);
          return [];
        },
      );
      const zones: ZoneSpec[] = [FIELD_ZONE, FILTERS_ZONE, scopeZone(scope.value !== null), recentZone(0)];
      for (const kind of SEARCH_KINDS) zones.push(rowZone(kind, 0, drawnOn.peek()));
      zones.push(gridZone(chosen === 'all' ? 'live' : chosen, 0, scope.value !== null, drawnOn.peek()));
      screen.value = nav.push({
        id: SEARCH_SCREEN,
        zones,
        onIntent: (intent, focus) => {
          if (intent !== 'BACK') return false;
          if (focus.zone !== SEARCH_FIELD) screen.value!.focus(SEARCH_FIELD, 0);
          else close();
          return true;
        },
        onSelect,
      });
      const opened = screen.value;
      // The viewer's recent searches (step 96p3), once this opening's profile is read (its error is the sources').
      read.then(
        (profile) => {
          if (screen.value !== opened || opened === null) return;
          const kept = searchesOf(profile === null ? undefined : profile.doc.searches);
          searches = kept.length === 0 ? NO_SEARCHES : kept;
          showRecent(opened);
        },
        () => undefined,
      );
    },
    setQuery(value: string): void {
      query.value = value;
      // (The field shows only with the screen.)
      const shown = screen.value;
      if (shown === null) return;
      showRecent(shown);
      run(value, false);
    },
    setFilter,
    widen,
    catalogChanged(): void {
      // (Nothing typed: `run` clears what is already clear.)
      if (disposed || screen.value === null) return;
      run(query.value, true);
    },
    dispose(): void {
      disposed = true;
      searchSeq += 1;
      forgetGuides();
      found = noAnswer();
      running?.cancel();
      posters.clear();
      stopRest();
      stopFollowing();
      stopScreen?.();
      editor.dispose();
      textEditor.dispose();
    },
  };
}
