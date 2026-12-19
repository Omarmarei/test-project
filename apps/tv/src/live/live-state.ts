import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { CatalogItem, ContentKey, ContentKind, DeviceTier } from '@lablo/core';
import type { CategoryInfo, EpgNowNext, LastChannel, LoadedProfile, ShortEpgNowNext, ShortEpgSource, StoredSource } from '@lablo/data';
import type { FavouriteList, GroupRef, KeyItemsRequest, LockState, NumberRequest, NumberedChannel } from '@lablo/data/client';
import { channelEditsOf, favouriteListsOf, groupId, groupOrderOf, hiddenGroupsOf } from '@lablo/data/client';
import type { Platform } from '@lablo/platform-api';
import type { Rect } from '@lablo/player';
import type { Focus, FocusBinding, Navigator, Screen, ScreenSpec, Viewport, ZoneSpec } from '@lablo/ui';
import { LAYOUT, SCREEN, bindFocus, createNavigator, fits } from '@lablo/ui';
import type { FocusedChannel } from '../data/engine';
import { mark } from '../marks';
import { POSTER_TIERS, PosterLoader } from '../movies/posters';
import type { ChannelView, Density, Logos } from '../player/appearance';
import { asLogos, asView } from '../player/appearance';
import type { ArchiveProgramme } from '../player/catchup';
import type { ZapList } from '../player/player-state';
import type { SearchFrom } from '../search/search-state';
import { storedSources } from '../onboarding/engine-loader';
import type { ChunkRef, ItemAddress, ListPart } from './channel-index';
import { ChannelIndex, chunkId, storedOffset } from './channel-index';
import type { ViewerBadge } from './viewer-badge';

/**
 * The live browse screen (RELAY step 14a, PLAN 4.5): a category rail at the inline start and a
 * virtual channel list, on the shared data engine.
 *
 *   rail      ("All channels", then each source's live categories; OK shows one)
 *   channels  (the category's channels: a virtual list; OK opens the player, step 20a)
 *   retry     (one button, only when the categories couldn't be read)
 *   header    ("Guide", "Movies", "Series", "Home", then the icons "Search" and "Settings" at
 *              the header's end, steps 23c, 26a, 27a, 28b1, 28a and 22b2: UP from the first row
 *              of the rail, the list or "Try again"; DOWN or Back goes back where it came from)
 *
 * - **Data:** the profile gives the sources, the query worker each source's live categories. The
 *   list reads only the chunks the rows around the window need (`CHUNK_CACHE` kept), now/next for
 *   the rows on show (`GUIDE_DELAY_MS` after the window stops, and again each minute), and the
 *   focused channel's short EPG (`focusChannel`: asked after 600 ms of focus). Answers for a
 *   window, a category or a screen that moved on are dropped.
 * - **Keys:** LEFT/RIGHT between the rail and the list (mirrored in Arabic), CH+/CH− page the
 *   list, Back in the list goes to the rail, and Back on the rail follows the platform (an exit
 *   dialog on Tizen and in the browser, the launcher on webOS).
 * - `pending` counts the data requests in flight, the 600 ms focus wait included: 0 means the
 *   screen's workers are done with the database (the old-engine walk waits for it).
 * - **The player** (step 20a) zaps through the category on show: `list` reads its rows (whole
 *   chunks), finds a channel by number and asks now/next for channels the list never showed.
 * - **The start on the last channel** (step 20c1): the first load shows the category the last
 *   channel played from (`startCategory`), and `list.locate` finds the channel's row once the list
 *   is in, for the player that is already playing it.
 * - **A channel the search found** (step 28a, `playFound`): the list shows its category, on its
 *   row, and the player opens it, so CH+/CH− zap through its group. **A channel played last**
 *   (step 28b2, `playKept`, Home's "Recent channels"): the same, from the category it played from
 *   by name ("All channels" when that is gone), its row then first.
 * - **Refreshes while it shows** (step 22a): after a guide swapped in (`guidesChanged`), now/next
 *   is asked again for the rows on show and the player's channels; each row keeps its answer
 *   until the new one comes. After a catalog swapped in (`catalogChanged`), the sources and
 *   categories are read again without the loading screen, on the same rail entry, and the focus
 *   finds its channel in the new list. `listChanging` tells the player first, while the old
 *   list can still be read.
 * - **Favourites lists and groups** (step 35c): the rail is "All channels", the profile's lists,
 *   then the groups (the user's order first, then the provider's), hidden ones left out of the
 *   rail and of "All channels". A list's rows are its items read by key (`itemsByKey`), each
 *   numbered by its place in the list; a group's channel keeps the number of the provider's whole
 *   list (`ListPart.first`). After a list edit, `listsChanged` reads the profile again.
 * - **A channel of a hidden group** (step 35d): a search hit or a recent channel there plays over
 *   the list on show (`playOver`: the player pins it at the list's focused row), numbered by its
 *   `chno`, else its place in the provider's whole list (a search hit) or the kept number.
 * - **Channels the user changed** (step 36b; the query worker serves them changed, step 36a2): a
 *   hidden channel is no row of "All channels" or its group (a group with every channel hidden
 *   isn't in the rail), but keeps its place, so no other channel's number moves (`ListPart.hidden`).
 *   Number entry asks the worker for the channel the user numbered first (`numbered`), then looks
 *   for the provider's number as before. A hidden channel from the search, Home or number entry
 *   plays over the list, as a hidden group's does. After an edit, `channelsChanged` reads
 *   everything again, as a catalog swap does.
 */

/** Sizes, all layout constants (no DOM measuring). live.css uses the same numbers. */
export const LIVE = {
  /** The content box inside the title-safe margins. */
  width: SCREEN.width - 2 * SCREEN.safeX,
  headerHeight: 56,
  headerGap: 24,
  railWidth: 440,
  railGap: 8,
  columnGap: 32,
  rowGap: 8,
  /** The storage line under the header (step 39s1): 32 px and a 4 px gap, taken from the body's spare room. */
  storageLine: 36,
  /** The preview's box (step 67b): 16:9 at the body's inline end, `columnGap` from the list. */
  previewWidth: 640,
  previewHeight: 360,
} as const;

/** How long the list's focus rests on a channel before it plays in the box (step 67b: the short EPG's wait). */
export const PREVIEW_DELAY_MS = 600;

/**
 * Why a preview ended by itself (step 67d2): no key for "Still watching?"'s hours, or the sleep
 * timer ended. The box says so until a key.
 */
export type PreviewRest = 'idle' | 'sleep';

/**
 * The preview's picture on the 1920x1080 screen (step 67b): at the body's inline end, its top on
 * the list's, so 36 px lower under the storage line. Mirrored here for Arabic: postcss-rtlcss
 * mirrors the CSS, not the rect the controller gets.
 */
export function previewBox(rtl: boolean, storageLine: boolean): Rect {
  return {
    x: rtl ? SCREEN.safeX : SCREEN.width - SCREEN.safeX - LIVE.previewWidth,
    y: SCREEN.safeY + LIVE.headerHeight + LIVE.headerGap + (storageLine ? LIVE.storageLine : 0),
    width: LIVE.previewWidth,
    height: LIVE.previewHeight,
  };
}

/**
 * The live screen's rail, list and grid in view on `screen` (RELAY step 102d3): the body is the
 * safe area less the header; the list's rows at both densities, the grid's columns (fewer beside
 * the preview's column) and rows. A touch screen gives its own screen, and a new one when it turns
 * (`LiveOptions.screen`); the TV's are the constants below.
 */
export function liveSizes(screen: Viewport) {
  const body = screen.height - 2 * screen.safeY - LIVE.headerHeight - LIVE.headerGap;
  const list = screen.width - 2 * screen.safeX - LIVE.railWidth - LIVE.columnGap;
  return {
    body,
    rail: fits(body, LAYOUT.railHeight, LIVE.railGap),
    channels: fits(body, LAYOUT.rowHeight, LIVE.rowGap),
    compact: fits(body - LIVE.storageLine, COMPACT_ROW, COMPACT_GAP),
    // (A grid keeps one column where none fits: a narrow screen beside the preview.)
    gridColumns: Math.max(1, fits(list, LAYOUT.tileWidth, GRID_GAP)),
    gridNarrowColumns: Math.max(1, fits(list - LIVE.columnGap - LIVE.previewWidth, LAYOUT.tileWidth, GRID_GAP)),
    gridRows: fits(body - LIVE.storageLine, LAYOUT.tileHeight, GRID_GAP),
  };
}

export type LiveSizes = ReturnType<typeof liveSizes>;

/**
 * "List density: Compact" (step 82c2): one line per channel, 52 px rows (the number's 44 px line
 * inside the focus ring) 4 px apart, so 15 in view; Larger text makes them 12 taller ones
 * (`shownRows`). They fit under the storage line too (step 39s1), as the normal rows do.
 */
export const COMPACT_ROW = 52;
export const COMPACT_GAP = 4;
/**
 * "Channel view: Grid" (step 82d): `LAYOUT.tileWidth` x `tileHeight` tiles, `GRID_GAP` apart both
 * ways, in the list's area (the body less the rail): 4 columns, 2 beside the preview's column
 * (step 67b), and 5 rows under the storage line (step 39s1). The tile has no Larger-text size.
 */
export const GRID_GAP = 24;

/** The TV's sizes (1920x1080): the rail's and the list's height, and the rows and columns in view. */
export const TV_LIVE = liveSizes(SCREEN);
export const LIVE_BODY = TV_LIVE.body;
export const RAIL_VISIBLE = TV_LIVE.rail;
export const CHANNELS_VISIBLE = TV_LIVE.channels;
export const COMPACT_VISIBLE = TV_LIVE.compact;
export const GRID_COLUMNS = TV_LIVE.gridColumns;
export const GRID_NARROW_COLUMNS = TV_LIVE.gridNarrowColumns;
export const GRID_ROWS = TV_LIVE.gridRows;

/** The list's rows in view, their size and the gap between them at `density`, on the screen `sizes` are for. */
export function channelRows(density: Density, sizes: LiveSizes = TV_LIVE): { readonly visible: number; readonly size: number; readonly gap: number } {
  return density === 'compact' ? { visible: sizes.compact, size: COMPACT_ROW, gap: COMPACT_GAP } : { visible: sizes.channels, size: LAYOUT.rowHeight, gap: LIVE.rowGap };
}

/** The channels' zone's shape: a grid of `columns` (step 82d) or the list, and its rows in view. */
export interface ChannelShape {
  readonly grid: boolean;
  readonly columns: number;
  readonly rows: number;
}

/** The shape at `view` and `density`, `narrow` beside the preview's column, on the screen `sizes` are for. */
export function channelShape(view: ChannelView, density: Density, narrow: boolean, sizes: LiveSizes = TV_LIVE): ChannelShape {
  return view === 'grid' ? { grid: true, columns: narrow ? sizes.gridNarrowColumns : sizes.gridColumns, rows: sizes.gridRows } : { grid: false, columns: 1, rows: channelRows(density, sizes).visible };
}

/** Chunks (of up to 500 channels) the screen keeps; the query worker keeps its own 16. */
export const CHUNK_CACHE = 8;
/** How long the window must rest before now/next is asked for its rows (scrolling asks nothing). */
export const GUIDE_DELAY_MS = 200;
/** A row's now/next is asked again after this long, or once its programme has ended. */
export const GUIDE_TTL_MS = 5 * 60_000;
const MINUTE_MS = 60_000;
const LIVE_KIND: ContentKind = 'live';

/** One entry of the rail. */
export interface RailEntry {
  /**
   * `all`: every category of every source the rail shows, in its order; `list`: a favourites list
   * (step 35c); `locked`: the last entry while something is locked (step 38b: "Locked groups", or
   * "Lock again" once unlocked); `recent`: "Recently watched", the first entry while the channels
   * played last hold one the catalog still gives (step 92b).
   */
  readonly kind: 'all' | 'category' | 'list' | 'locked' | 'recent';
  /** The provider's category name (`''`: the playlist gave none); a list's name (`''`: "Favourites"). Unused for `all` and `recent`. */
  readonly name: string;
  /** Its channels; a list's size (its keys, found or not); "Recently watched"'s channels found. */
  readonly count: number;
  /** The categories the entry lists (none for a list). */
  readonly parts: readonly ListPart[];
  /** Where a category's channels start in the provider's whole list: a channel without a number is numbered by it. */
  readonly allStart: number;
  /** The favourites list (`list` entries only). */
  readonly list?: FavouriteList;
  /** Its source's name, when another source has a group of the same name on the rail (step 36d; `category` entries only). */
  readonly source?: string;
  /** A locked group shown in an unlocked session (step 38b; `category` entries only): its chip has an open lock. */
  readonly opened?: true;
  /** The `locked` entry: the session is unlocked ("Lock again"). */
  readonly unlocked?: boolean;
}

/** Parental control as a rail reads it (step 38b): the session unlocked, and whether the screen's kind has anything locked. */
export interface RailLocks {
  readonly unlocked: boolean;
  /** The rail ends with the `locked` entry. */
  readonly entry: boolean;
}

/** The session as `lockState` says when it can't be read: locked, with no entry. */
export const NO_LOCKS: RailLocks = { unlocked: false, entry: false };

/** A source as the rail reads it: its id, its name (step 36d: the tag on a same-named group; none: no tag) and its categories. */
export interface RailSource {
  readonly src: string;
  readonly name?: string;
  readonly categories: readonly CategoryInfo[];
}

/** The user's lists and groups the rail follows (step 35c; the movies screen has none). */
export interface RailShape {
  readonly lists: readonly FavouriteList[];
  readonly hidden: readonly GroupRef[];
  readonly order: readonly GroupRef[];
}

export type LiveStatus = 'loading' | 'ready' | 'empty' | 'failed';

/** A row of the list on show. */
export interface LiveRow {
  readonly item: CatalogItem;
  /**
   * The provider's number (`tvg-chno`, Xtream `num`), else the channel's place in the provider's
   * whole list; in a favourites list, its place in the list (step 35c).
   */
  readonly number: number;
}

/** What the live screen needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface LiveEngine {
  profile(): Promise<LoadedProfile | null>;
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]>;
  chunk(src: string, kind: ContentKind, catIdx: number, chunk: number): Promise<CatalogItem[]>;
  /** A favourites list's items (step 35c). */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
  /** The channel the user numbered `req.number` (step 36b; `null`: none). */
  numbered(req: NumberRequest): Promise<NumberedChannel | null>;
  nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]>;
  focusChannel(channel: FocusedChannel | null): Promise<ShortEpgNowNext | null>;
  noteActivity(): void;
  /** Parental control as it stands (step 38b; absent: a locked session with nothing to unlock). */
  lockState?(): Promise<LockState>;
}

export interface Timers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface LiveOptions {
  readonly platform: Pick<Platform, 'rootBackPolicy' | 'exitApp'>;
  readonly engine: LiveEngine;
  /** The wall clock in ms (now/next, the minute tick). */
  readonly now?: () => number;
  readonly timers?: Timers;
  /** The navigator's clock (the click pairing). */
  readonly navNow?: () => number;
  /**
   * OK on row `index` of the list on show: the player opens it (step 20a). `programme` (step 68d2,
   * a match's "Start over"): it plays that programme from the channel's archive instead.
   */
  readonly play?: (index: number, programme?: ArchiveProgramme) => void;
  /**
   * A channel of a hidden group (step 35d), from the search or Home: the player plays `row` over
   * the list on show, pinned at its row `guess` (the list's focused row).
   */
  readonly playOver?: (row: LiveRow, guess: number) => void;
  /**
   * The category the first load shows: a source's by its name (the last channel's, step 20c1);
   * `null`, absent or gone: "All channels".
   */
  readonly startCategory?: RailRef;
  /**
   * A catalog swap is about to replace the list (step 22a): the player reads its rows from the
   * old list now, then finds them with `list.locate` (which waits for the new list).
   */
  readonly listChanging?: () => void;
  /** OK on the header's "Settings" button (step 22b2): the settings screen opens. */
  readonly openSettings?: () => void;
  /**
   * OK on the header's "Guide" button (step 23c), or the Guide key anywhere on the screen (step
   * 39a), while the list has channels: the guide opens on the category on show, on `row`, the
   * list's focused row.
   */
  readonly openGuide?: (row: number) => void;
  /** OK on the header's "Movies" button (step 26a): the movies screen opens. */
  readonly openMovies?: () => void;
  /** OK on the header's "Series" button (step 27a): the series screen opens. */
  readonly openSeries?: () => void;
  /**
   * OK on the header's "Search" button (step 28a), or the blue key anywhere on the screen (step
   * 39b): the search screen opens, on the live channels and the category on show (step 92e).
   */
  readonly openSearch?: (from: SearchFrom) => void;
  /** The yellow key anywhere on the screen (step 78a1): the phone remote's screen opens. */
  readonly openRemote?: () => void;
  /** OK on the header's "Home" button (step 28b1): Home opens. */
  readonly openHome?: () => void;
  /** OK on the header's "Who's watching?" (step 81c3): main starts the app again, and the start asks. Without it the header has no such button. */
  readonly switchViewer?: () => void;
  /** The viewer watching (step 96u2), drawn on that button. */
  readonly viewer?: ReadonlySignal<ViewerBadge | null>;
  /** A kids viewer watches (step 81e2): the header has no "Settings". */
  readonly kids?: boolean;
  /** OK on the rail's last entry (step 38b): "Locked groups" or "Lock again". */
  readonly lockEntry?: () => void;
  /** The red key on a channel of the list (step 39b): the favourites panel for `item`. */
  readonly favourite?: (item: CatalogItem) => void;
  /**
   * The list's focus rested on row `index` for `PREVIEW_DELAY_MS` (step 67b): its channel plays in
   * the box. `null`: it ends (the focus left the channel, the list or the screen).
   */
  readonly preview?: (index: number | null) => void;
  /** "Preview while browsing" at the start (step 67c2; absent: on). */
  readonly previews?: boolean;
  /** The list's density at the start (step 82c2; absent: normal). */
  readonly density?: Density;
  /** The screen drawn on at the start (step 102d3; absent: the TV's `SCREEN`): the rail's, list's and grid's sizes in view. */
  readonly screen?: Viewport;
  /** Channel logos in the rows at the start (step 82c3; absent: off). */
  readonly logos?: Logos;
  /** The channel view at the start (step 82d; absent: the list). */
  readonly view?: ChannelView;
  /** The device's tier (default: full): how the logos load (`POSTER_TIERS`). */
  readonly tier?: () => DeviceTier;
  /**
   * The channels played last, newest first (the player memory, step 92b): "Recently watched".
   * Without it the rail has no such entry.
   */
  readonly channels?: { recent(): readonly LastChannel[] };
}

/** Where the search found a channel (step 28a: a `SearchHit`'s place, and the item's key). */
export interface FoundChannel {
  readonly key: ContentKey;
  readonly src: string;
  readonly catIdx: number;
  readonly chunk: number;
  readonly slot: number;
  /** The item the search found: a channel of a hidden group plays over the list (step 35d). */
  readonly item?: CatalogItem;
}

/** The list on show as the player (`ZapList`) and the guide (step 23c) read it. */
export interface LiveList extends ZapList {
  /** Settles once the newest load (the first, or a catalog swap's) has its categories, or failed. */
  ready(): Promise<void>;
}

/**
 * A rail entry as the profile keeps it: a source's category by its name, a favourites list by its
 * id (step 35c); `null` is "All channels".
 */
export type RailRef = { readonly src: string; readonly name: string } | { readonly list: string } | null;

export interface Live {
  readonly nav: Navigator;
  readonly binding: FocusBinding;
  readonly home: Screen;
  readonly status: ReadonlySignal<LiveStatus>;
  readonly rail: ReadonlySignal<readonly RailEntry[]>;
  /** The profile's favourites lists as last read (step 35c: the player's star and its panel). */
  readonly lists: ReadonlySignal<readonly FavouriteList[]>;
  /** The rail entry on show. */
  readonly category: ReadonlySignal<number>;
  /** Bumps when chunks or now/next arrive: rows are read again through `row` and `guide`. */
  readonly version: ReadonlySignal<number>;
  /** The clock at the last minute tick (programme bars, the header's time). */
  readonly clock: ReadonlySignal<number>;
  /** Data requests in flight (the focus wait included). */
  readonly pending: ReadonlySignal<number>;
  /** The channel OK last picked (the player opens it). */
  readonly selected: ReadonlySignal<ContentKey | null>;
  /** The list on show, for the player's zapping and number entry, and the guide's rows. */
  readonly list: LiveList;
  readonly exitRequested: ReadonlySignal<boolean>;
  /** Whether the header has its "Who's watching?" button (step 81c3: `switchViewer` given). */
  readonly viewerSwitch: boolean;
  /** The viewer watching, drawn on it (step 96u2). */
  readonly viewer: ReadonlySignal<ViewerBadge | null> | undefined;
  /** Whether a kids viewer watches (step 81e2): the header has no "Settings". */
  readonly kids: boolean;
  /** Row `index` of the list on show, or `null` while its chunk loads. */
  row(index: number): LiveRow | null;
  /** A channel's now/next (`undefined`: not asked yet). */
  guide(key: ContentKey): EpgNowNext | undefined;
  /**
   * The place in the provider's whole list of the channel stored at `at` (a search hit's: its
   * number when the provider gives none, step 96p2), as the list counts it, or -1 (no list loaded,
   * or no category of it holds channels).
   */
  placeOf(at: ItemAddress): number;
  /** Focuses row `index` of the list (the channel the player played last). */
  /**
   * Focuses row `index` (Back from the player: the channel it played last). `kept` (step 67c):
   * the player kept that channel's stream on in the box, so its preview is on with no wait; it
   * ends at once when the focus can't be on that row or the channel may not preview.
   */
  focusRow(index: number, kept?: boolean): void;
  /**
   * The guide on the list's focused row, as the header's "Guide" opens it (Home's "Guide", step
   * 96p1): none while the list loads, failed or is empty.
   */
  openGuide(): void;
  /**
   * "Preview while browsing" (step 67c2): on, the box's column beside the list; off, the list at
   * its full width and nothing previews.
   */
  readonly previews: ReadonlySignal<boolean>;
  /** Settings › "Player" changed it: at once (a preview on ends; on again, the focused channel waits again). */
  setPreviews(on: boolean): void;
  /** The list's density (step 82c2): Compact's one-line rows, more of them in view (`channelRows`). */
  readonly density: ReadonlySignal<Density>;
  /** Settings › "Appearance" changed it: the list's window is made again around the focused row. */
  setDensity(value: Density): void;
  /** The rail's, list's and grid's sizes in view on the screen drawn on (step 102d3, `liveSizes`). */
  readonly sizes: ReadonlySignal<LiveSizes>;
  /** The screen changed (a touch screen turned, step 102d3): the rail and the channels' zone made again with its sizes, the new window read. */
  setScreen(screen: Viewport): void;
  /** Channel logos in the rows (step 82c3): off, or a box of either size at each row's start. */
  readonly logos: ReadonlySignal<Logos>;
  /** Settings › "Appearance" changed it: the rows draw their boxes, and the logos are asked once the window rests. */
  setLogos(value: Logos): void;
  /**
   * The channel view (step 82d): the list, or a grid of tiles (`channelShape`), each the channel's
   * logo above its name. The grid's logos are asked whatever `logos` says (the list's).
   */
  readonly view: ReadonlySignal<ChannelView>;
  /** Settings › "Appearance" changed it: the zone is made again around the focused channel. */
  setView(value: ChannelView): void;
  /**
   * The picture a row whose channel has logo `url` draws (`undefined`: its box stays an empty
   * plate: the logos are off, the window hasn't rested on it yet, or it failed).
   */
  logo(url: string | null): string | undefined;
  /** Logo `url`'s picture arrived (the row's image event). */
  logoLoaded(url: string): void;
  /** Logo `url`'s picture failed: its box stays empty until it is forgotten (`POSTER_MEMORY`). */
  logoFailed(url: string): void;
  /**
   * Whether `row`'s channel may preview (step 67c): not radio, not in a group served adult or
   * locked (an unlocked session's), not one the user locked; and none while "Preview while
   * browsing" is off (step 67c2).
   */
  mayPreview(row: LiveRow): boolean;
  /**
   * What may preview changed (step 67c: the gate or the config's refusal lifted, the setting):
   * a preview on ends, and the focused channel's wait starts again.
   */
  previewChanged(): void;
  /** Why the last preview ended by itself (step 67d2), until a key; `null`: it didn't. */
  readonly previewRest: ReadonlySignal<PreviewRest | null>;
  /**
   * The player ended the preview by itself (step 67d2): the box says why, and no channel waits or
   * previews again until a key (`activity`), whatever data or refresh comes meanwhile.
   */
  restPreview(reason: PreviewRest): void;
  /**
   * Plays a channel the search found (step 28a): the list shows its category, focused on it, and
   * the player opens it. `false` (nothing played) when the list isn't ready, the category is gone,
   * or the channel isn't in it any more. `programme` (step 68d2, "Start over" over "My teams"):
   * that programme from the channel's archive; a channel played over the list plays live.
   */
  playFound(found: FoundChannel, programme?: ArchiveProgramme): Promise<boolean>;
  /**
   * Plays a channel played before (step 28b2: Home's "Recent channels"), as `playFound` does: the
   * list shows rail entry `ref` (by name; "All channels" when it is gone), focused on channel
   * `key`, found from row `guess` (its row then), and the player opens it. `false` (nothing played)
   * when the list isn't ready or the channel isn't in that entry any more. `kept` (the channel as
   * kept): when its group is hidden, it plays over the list instead (step 35d).
   */
  playKept(ref: RailRef, key: ContentKey, guess: number, kept?: LiveRow): Promise<boolean>;
  /**
   * The rail entry on show as the profile keeps it (`null`: "All channels", or nothing yet). From
   * "Recently watched" (step 92b), which the profile doesn't name, channel `item`'s own group
   * (`null` without it).
   */
  shownCategory(item?: CatalogItem): RailRef;
  /** A remote key was pressed (a running refresh pauses; after a preview's rest the focused channel waits again, step 67d2). */
  activity(): void;
  /** Reads the sources and categories again (the failure screen's "Try again"). */
  reload(): void;
  /** A guide swapped in (step 22a): now/next is asked again. */
  guidesChanged(): void;
  /** A catalog swapped in (step 22a): the list is read again where it stands. */
  catalogChanged(): void;
  /**
   * A favourites list changed (step 35c): the profile is read again, as for a catalog swap but
   * with the chunks kept. Settles once the new rail is in.
   */
  listsChanged(): Promise<void>;
  /**
   * A channel was changed (hidden, renamed or renumbered), or "Clean channel names" switched
   * (step 36b): everything is read again, as for a catalog swap. Settles once the new rail is in.
   */
  channelsChanged(): Promise<void>;
  /**
   * The session unlocked or locked again (step 38b): everything is read again, as for a catalog
   * swap; a focus on the rail moves to the first group that came back, or to "Locked groups".
   */
  lockChanged(unlocked: boolean): Promise<void>;
  dispose(): void;
}

/** What `readSources` reads. */
interface SourcesRead {
  readonly records: StoredSource[];
  /** Each source's live categories. */
  readonly lists: CategoryInfo[][];
  /** The profile's document (`null`: none). */
  readonly doc: unknown;
  /** Parental control as the rail reads it (step 38b). */
  readonly locks: RailLocks;
  /** "Recently watched"'s rows (step 92b). */
  readonly recent: RecentRows;
}

/** "Recently watched"'s rows (step 92b): the channels played last that the query worker gives, newest first, each with the number its row shows. */
interface RecentRows {
  readonly items: CatalogItem[];
  readonly numbers: number[];
}

const NO_RECENT: RecentRows = { items: [], numbers: [] };

interface GuideEntry {
  readonly value: EpgNowNext;
  /** When it was asked (a field named `at` would pull core-js's Array/String `at` into main). */
  readonly asked: number;
  /** The guides' epoch it was asked in: an older one is asked again (step 22a). */
  readonly epoch: number;
}

/** The player's channels kept fresh beside the rows on show (the info bar's, the previous one…). */
const EXTRA_GUIDES = 4;

/** The most keys one `itemsByKey` takes (the query worker's `KEY_ITEMS_MAX`, not imported: its module isn't main's). */
export const KEY_BATCH = 100;

/**
 * A favourites list on show (step 35c): its items the catalog has, in the list's order, each with
 * the number its row shows (its place in the list). "Recently watched" too (step 92b).
 */
interface KeyedRows {
  readonly items: CatalogItem[];
  readonly numbers: number[];
  /** Settles once its items are in (or couldn't be read: none). */
  done: Promise<void>;
}

const BUTTONS: ScreenSpec['zones'] = [{ kind: 'list', id: 'buttons', axis: 'horizontal', count: 2 }];

function railZone(count: number, visible: number): ZoneSpec {
  return { kind: 'list', id: 'rail', axis: 'vertical', count, visible, neighbours: { end: 'channels', up: 'header' } };
}

/** The list's zone: its rows in view, by the density (step 82c2); or the grid's (step 82d). */
function channelsZone(count: number, shape: ChannelShape): ZoneSpec {
  return shape.grid
    ? { kind: 'grid', id: 'channels', columns: shape.columns, count, visibleRows: shape.rows, neighbours: { start: 'rail', up: 'header' } }
    : { kind: 'list', id: 'channels', axis: 'vertical', count, visible: shape.rows, neighbours: { start: 'rail', up: 'header' } };
}

function retryZone(count: number): ZoneSpec {
  return { kind: 'list', id: 'retry', axis: 'horizontal', count, neighbours: { up: 'header' } };
}

/**
 * The header's buttons: "Guide" (step 23c), "Movies" (step 26a), "Series" (step 27a), "Home"
 * (step 28b1), then two icons: "Search" (step 28a) and "Settings" (step 22b2), and a third,
 * "Who's watching?" (step 81c3), only with `switchViewer`. A kids viewer's header has no
 * "Settings" (step 81e2, `kids`): "Who's watching?" takes its place (`whoAt`). DOWN is the
 * screen's (back where it came from).
 */
const headerZone = (count: number): ZoneSpec => ({ kind: 'list', id: 'header', axis: 'horizontal', count });
/** The header's "Guide" button. */
export const HEADER_GUIDE = 0;
/** The header's "Movies" button. */
export const HEADER_MOVIES = 1;
/** The header's "Series" button. */
export const HEADER_SERIES = 2;
/** The header's "Home" button (step 28b1). */
export const HEADER_HOME = 3;
/** The header's "Search" button (an icon since step 28b1). */
export const HEADER_SEARCH = 4;
/** The header's "Settings" button (an icon since step 28b1). */
export const HEADER_SETTINGS = 5;
/** The header's "Who's watching?" button (step 81c3, an icon), last, while the TV has more than one viewer. */
export const HEADER_WHO = 6;
/** Where "Who's watching?" is: a kids viewer's header has no "Settings" (step 81e2). */
export const whoAt = (kids: boolean): number => (kids ? HEADER_SETTINGS : HEADER_WHO);

/** `groups` by their `groupId`, each with its place in `groups`. */
function placesOf(groups: readonly GroupRef[]): Record<string, number> {
  const out: Record<string, number> = {};
  // (An id starts with its source's, never empty: no name an object inherits. A repeat keeps its first place.)
  for (let i = groups.length - 1; i >= 0; i -= 1) out[groupId(groups[i]!)] = i;
  return out;
}

/**
 * The rail: "All channels", the favourites lists (step 35c), then every category with channels:
 * the user's ordered groups first, in that order, then the others source by source in the
 * provider's order. Hidden groups are left out, of "All channels" too, which lists the groups in
 * the rail's order. Each part's `first` counts every category, hidden ones too, in the provider's
 * order. No channels at all: no rail (whatever the lists hold).
 *
 * Channels the user hid (step 36b, `CategoryInfo.hidden`) count in the places but not in an
 * entry's `count`; a group with every channel hidden is left out, as an empty one is.
 *
 * A group whose name another source's group on the rail has too (`groupNameKey`) carries its
 * source's name (step 36d, `source`).
 *
 * Parental control (step 38b, `locks`; absent: a locked session with no entry): while the session
 * is locked, a category the query worker marks `locked` is left out as a hidden group is (places
 * kept). Unlocked, it is in its place, `opened`. The rail ends with the `locked` entry when
 * `locks.entry` says the kind has something locked.
 *
 * "Recently watched" (step 92b) comes first, before "All channels", when `recent` (its channels
 * the query worker still gives) isn't 0.
 */
export function railEntries(sources: readonly RailSource[], shape?: RailShape, locks: RailLocks = NO_LOCKS, recent = 0): RailEntry[] {
  const hidden = placesOf(shape === undefined ? [] : shape.hidden);
  const order = placesOf(shape === undefined ? [] : shape.order);
  /** The shown groups in the provider's order, and those the user ordered, by their place in `order`. */
  const rest: RailEntry[] = [];
  const ordered: RailEntry[] = [];
  const names = Object.create(null) as Record<string, string>;
  let at = 0;
  for (const source of sources) {
    if (source.name !== undefined) names[source.src] = source.name;
    for (const info of source.categories) {
      if (info.count <= 0) continue;
      const part = partOf(source.src, info, at);
      at += info.count;
      const count = info.count - (part.hidden === undefined ? 0 : part.hidden.length);
      const id = groupId({ src: source.src, name: info.name });
      const locked = info.locked === true;
      if (hidden[id] !== undefined || count <= 0 || (locked && !locks.unlocked)) continue;
      const entry: RailEntry = locked
        ? { kind: 'category', name: info.name, count, parts: [part], allStart: part.first, opened: true }
        : { kind: 'category', name: info.name, count, parts: [part], allStart: part.first };
      const place = order[id];
      // (A second category of a source with the same name, as an Xtream panel may have, keeps the provider's order.)
      if (place === undefined || ordered[place] !== undefined) rest.push(entry);
      else ordered[place] = entry;
    }
  }
  if (at === 0) return [];
  const groups: RailEntry[] = [];
  // (`ordered` has holes where an ordered group is gone or hidden.)
  for (let i = 0; i < ordered.length; i += 1) if (ordered[i] !== undefined) groups.push(ordered[i]!);
  for (let i = 0; i < rest.length; i += 1) groups.push(rest[i]!);
  tagSources(groups, names);
  const all: ListPart[] = [];
  let count = 0;
  for (let i = 0; i < groups.length; i += 1) {
    all.push(groups[i]!.parts[0]!);
    count += groups[i]!.count;
  }
  const out: RailEntry[] = recent > 0 ? [recentEntry(recent)] : [];
  out.push({ kind: 'all', name: '', count, parts: all, allStart: 0 });
  const lists = shape === undefined ? [] : shape.lists;
  for (let i = 0; i < lists.length; i += 1) {
    const list = lists[i]!;
    out.push({ kind: 'list', name: list.name === null ? '' : list.name, count: list.keys.length, parts: [], allStart: 0, list });
  }
  const rail = out.concat(groups);
  if (locks.entry) rail.push({ kind: 'locked', name: '', count: 0, parts: [], allStart: 0, unlocked: locks.unlocked });
  return rail;
}

/** "Recently watched" (step 92b) with `count` channels. */
function recentEntry(count: number): RailEntry {
  return { kind: 'recent', name: '', count, parts: [], allStart: 0 };
}

/** Where "All channels" is on rail `entries`: after "Recently watched" when it is there (step 92b). */
export function allEntry(entries: readonly RailEntry[]): number {
  return entries.length > 0 && entries[0]!.kind === 'recent' ? 1 : 0;
}

/**
 * The entry of `entries` that `ref` names (`findEntry`), "All channels" when `ref` is `null` or
 * names none.
 */
export function entryOrAll(entries: readonly RailEntry[], ref: RailRef): number {
  const at = ref === null ? -1 : findEntry(entries, ref);
  return at !== -1 ? at : allEntry(entries);
}

/**
 * What Search opens on from a screen of kind `kind` showing rail entry `entry` (step 92e): a
 * provider's category narrows it to that category's parts; anything else ("All channels", a
 * favourites list, "Recently watched", Movies' "Continue watching", "Watched" or "Recently added",
 * the locked entry, or none yet) to the kind alone.
 */
export function searchFrom(kind: ContentKind, entry: { readonly kind: string; readonly name: string; readonly parts: readonly ListPart[] } | undefined): SearchFrom {
  if (entry === undefined || entry.kind !== 'category' || entry.parts.length === 0) return { kind };
  return { kind, category: { name: entry.name, parts: entry.parts.map((part) => ({ src: part.src, catIdx: part.catIdx })) } };
}

/**
 * Where a rail's focus goes after the session unlocked or locked (step 38b): unlocked, the first
 * group that came back (`opened`); locked, the `locked` entry. `-1`: neither is on the rail.
 */
export function lockFocus(entries: readonly { readonly kind: string; readonly opened?: true }[], unlocked: boolean): number {
  for (let i = 0; i < entries.length; i += 1) if (unlocked ? entries[i]!.opened === true : entries[i]!.kind === 'locked') return i;
  return unlocked ? lockFocus(entries, false) : -1;
}

/**
 * A group's name as the rail compares two (step 36d): in lower case, each run of blanks one space,
 * none at the ends ("SPORTS " is "Sports"). Blanks by char code: `trim` pulls a polyfill into main.
 */
export function groupNameKey(name: string): string {
  let out = '';
  let gap = false;
  for (let i = 0; i < name.length; i += 1) {
    const c = name.charCodeAt(i);
    if (c <= 32 || c === 160 || c === 0x3000) gap = true;
    else {
      if (gap && out !== '') out += ' ';
      gap = false;
      out += name.charAt(i);
    }
  }
  return out.toLowerCase();
}

/**
 * Tags each of `groups` whose name another source's group in `groups` has too with its source's
 * name from `names` (step 36d): the entry is replaced by a copy with `source`. A source's own two
 * groups of one name get no tag (it would be the same on both), nor does a source without a name.
 */
function tagSources(groups: RailEntry[], names: Record<string, string>): void {
  // Each name's first source, or '' once another source has it too (a source's id is never empty).
  const firstSrc = Object.create(null) as Record<string, string>;
  const keys: string[] = [];
  for (let i = 0; i < groups.length; i += 1) {
    const key = groupNameKey(groups[i]!.name);
    const src = groups[i]!.parts[0]!.src;
    const seen = firstSrc[key];
    if (seen === undefined) firstSrc[key] = src;
    else if (seen !== src) firstSrc[key] = '';
    keys.push(key);
  }
  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i]!;
    const source = names[g.parts[0]!.src];
    if (firstSrc[keys[i]!] !== '' || source === undefined || source === '') continue;
    groups[i] = g.opened === true ? { kind: g.kind, name: g.name, count: g.count, parts: g.parts, allStart: g.allStart, source, opened: true } : { kind: g.kind, name: g.name, count: g.count, parts: g.parts, allStart: g.allStart, source };
  }
}

/** Category `info` of source `src` as a list reads it, its first channel at place `first`; its hidden places only when it has some. */
function partOf(src: string, info: CategoryInfo, first: number): ListPart {
  const part: { src: string; catIdx: number; chunks: number[]; first: number; hidden?: number[] } = { src, catIdx: info.catIdx, chunks: info.chunks.slice(), first };
  if (info.hidden !== undefined && info.hidden.length > 0) part.hidden = info.hidden.slice();
  return part;
}

/** The map key of category `catIdx` of source `src` (`categoryParts`). */
export function categoryKey(src: string, catIdx: number): string {
  return `${src}|${catIdx}`;
}

/**
 * Every category with channels by `categoryKey`, each with its `first` as `railEntries` counts it
 * and its hidden places (steps 35d and 36b: a channel of a group out of the rail, or one the user
 * hid, plays over the list with its number).
 */
export function categoryParts(sources: readonly RailSource[]): Map<string, ListPart> {
  const out = new Map<string, ListPart>();
  let at = 0;
  for (let s = 0; s < sources.length; s += 1) {
    const source = sources[s]!;
    for (let c = 0; c < source.categories.length; c += 1) {
      const info = source.categories[c]!;
      if (info.count <= 0) continue;
      out.set(categoryKey(source.src, info.catIdx), partOf(source.src, info, at));
      at += info.count;
    }
  }
  return out;
}

/**
 * Parental control as a rail of `kind` reads it (step 38b): the session, and whether `kind` has
 * anything locked. An engine without `lockState`, or a read that failed: a locked session with no
 * entry (locked groups stay out of sight).
 */
export function readLocks(engine: { lockState?(): Promise<LockState> }, kind: ContentKind): Promise<RailLocks> {
  if (engine.lockState === undefined) return Promise.resolve(NO_LOCKS);
  return engine.lockState().then(
    (state) => ({ unlocked: state.unlocked, entry: state.kinds.indexOf(kind) !== -1 }),
    (error: unknown) => {
      console.warn('The locks could not be read', error);
      return NO_LOCKS;
    },
  );
}

/** The entry of `entries` that `ref` names: a category of that source with that name, or a list by its id (`-1`: none). */
export function findEntry(entries: readonly RailEntry[], ref: NonNullable<RailRef>): number {
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i]!;
    if ('list' in ref) {
      if (e.list !== undefined && e.list.id === ref.list) return i;
    } else if (e.kind === 'category' && e.name === ref.name && e.parts[0]!.src === ref.src) return i;
  }
  return -1;
}

/**
 * The source a focused channel's short EPG is asked through (its panel's login, or its link);
 * `null` for a file from the phone, which has neither, and for a source without its login (step
 * 32d4a).
 */
function epgSourceOf(record: StoredSource): ShortEpgSource | null {
  if (record.type === 'm3u-file') return null;
  if (record.type === 'xtream') return record.account === null ? null : { type: 'xtream', account: record.account };
  return record.url === null ? null : { type: 'm3u', url: record.url };
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createLive(options: LiveOptions): Live {
  const { platform, engine } = options;
  const clockNow = options.now ?? (() => Date.now());
  const timers = options.timers ?? defaultTimers;

  const status = signal<LiveStatus>('loading');
  const rail = signal<readonly RailEntry[]>([]);
  const lists = signal<readonly FavouriteList[]>([]);
  const category = signal(0);
  const version = signal(0);
  const clock = signal(clockNow());
  const pending = signal(0);
  const selected = signal<ContentKey | null>(null);
  const exitRequested = signal(false);

  let disposed = false;
  /** Bumps on each (re)load: answers of an older load are dropped. */
  let loadSeq = 0;
  /** Settles when the newest load has its categories, or failed. */
  let loaded: Promise<void> = Promise.resolve();
  /** The category the first load that succeeds shows. */
  let wantCategory: RailRef = options.startCategory ?? null;
  /** No load has succeeded yet. */
  let first = true;
  let sources = new Map<string, ShortEpgSource>();
  /** The stored sources' ids (a list's items are looked up in them). */
  let srcIds: string[] = [];
  let index = new ChannelIndex([]);
  /** Every category with channels (steps 35d and 36b), by `categoryKey`. */
  let parts = new Map<string, ListPart>();
  /** The hidden groups (step 35d), by `groupId`. */
  let hiddenGroups: Record<string, number> = {};
  /** The channels the user hid (step 36b), by key. */
  let hiddenKeys: Record<string, true> = {};
  /** What never previews (step 67c): the channels the user locked, by key; the groups served adult or locked, by `groupId`. */
  let lockedKeys: Record<string, true> = {};
  let guardedGroups: Record<string, true> = {};
  /** The favourites list on show, or "Recently watched" (`null`: a category or "All channels", read by chunk through `index`). */
  let keyed: KeyedRows | null = null;
  /** "Recently watched"'s rows as last read (step 92b). */
  let recentRows: RecentRows = NO_RECENT;
  /** The memory's channels as "Recently watched" last read them (`null`: never): read again only once they changed. */
  let recentRead: readonly LastChannel[] | null = null;
  /** Bumps on each read of "Recently watched" alone: an older answer is dropped. */
  let recentSeq = 0;
  /** Loaded chunks, oldest use first (a Map keeps insertion order). */
  const chunks = new Map<string, CatalogItem[]>();
  /** Chunk reads running, with the load they belong to. */
  const loadingChunks = new Map<string, { readonly seq: number; readonly done: Promise<void> }>();
  const guides = new Map<ContentKey, GuideEntry>();
  const askingGuides = new Map<ContentKey, number>();
  /** Bumps when a guide swaps in: every answer from before is stale. */
  let guideEpoch = 0;
  /** Channels the player asked for (`askGuide`), newest last: kept fresh with the rows on show. */
  const extraGuides: ContentKey[] = [];
  let guideTimer: unknown = null;
  let minuteTimer: unknown = null;
  /** The channel the short EPG was last asked for (`null`: none). */
  let focusedKey: ContentKey | null = null;
  /** The preview (step 67b): the list's row the focus rests on, its channel (`null`: none, or not read yet), the wait, and whether it plays. */
  let previewAt = -1;
  let previewKey: ContentKey | null = null;
  let previewTimer: unknown = null;
  let previewOn = false;
  /** "Preview while browsing" (step 67c2). */
  const previews = signal(options.previews !== false);
  /** The list's density (step 82c2): the rows in view follow it. */
  const density = signal<Density>(options.density === 'compact' ? 'compact' : 'normal');
  /** The channel view (step 82d): the zone's shape follows it, the density and the preview's column. */
  const view = signal<ChannelView>(asView(options.view));
  /** The sizes in view on the screen drawn on (step 102d3). */
  const sizes = signal(liveSizes(options.screen ?? SCREEN));
  const shape = (): ChannelShape => channelShape(view.peek(), density.peek(), previews.peek(), sizes.peek());
  /** The zone made again with its shape now, around the focused channel; the new window read. */
  const reshape = (): void => {
    home.update(channelsZone((home.zone('channels') as { count: number }).count, shape()));
    // (No focus moved: no subscriber ran.)
    afterChange();
  };
  /**
   * Channel logos (step 82c3), loaded as home's posters are (`posters.ts`): the rows on show are asked
   * once the window has rested, the focused row's first, a few at a time by the tier; a key holds the
   * ones still waiting; a failed one stays an empty plate. Not counted in `pending` (pictures, not data).
   */
  const logos = signal<Logos>(asLogos(options.logos));
  const tier = (): DeviceTier => options.tier?.() ?? 'full';
  const logoLoader = new PosterLoader(POSTER_TIERS[tier()].parallel);
  let logoTimer: unknown = null;
  /** Why the last preview ended by itself (step 67d2; `null` once a key came). */
  const previewRest = signal<PreviewRest | null>(null);
  /** The row a refresh looks for the focused channel from (`-1`: none): the preview holds there meanwhile. */
  let relocating = -1;
  /** The zone under the header the focus was in last: DOWN from the header goes back to it. */
  let lastBody = 'channels';

  const bump = (): void => {
    version.value += 1;
  };

  /** Runs `request`, counting it in `pending` until it settles either way. */
  function track<T>(request: () => Promise<T>): Promise<T> {
    pending.value += 1;
    let running: Promise<T>;
    try {
      running = request();
    } catch (error) {
      running = Promise.reject(error);
    }
    const done = (): void => {
      pending.value -= 1;
    };
    running.then(done, done);
    return running;
  }

  const entry = (): RailEntry | undefined => rail.value[category.value];

  const rowAt = (i: number): LiveRow | null => {
    if (keyed !== null) {
      const item = keyed.items[i];
      return item === undefined ? null : { item, number: keyed.numbers[i]! };
    }
    const at = index.locate(i);
    if (at === null) return null;
    const item = chunks.get(chunkId(at))?.[at.slot];
    if (item === undefined) return null;
    return { item, number: item.chno !== null ? item.chno : index.place(i) + 1 };
  };

  /** Rows in the list on show (a list's: its items found so far). */
  const rowCount = (): number => (keyed !== null ? keyed.items.length : index.count);

  /** Reads the items of a favourites list's `keys` for load `seq`, `KEY_BATCH` keys a call; the list's zone follows once they are in. */
  const readKeys = (keys: readonly ContentKey[], seq: number): KeyedRows => {
    const rows: KeyedRows = { items: [], numbers: [], done: Promise.resolve() };
    const asks: Promise<CatalogItem[]>[] = [];
    for (let i = 0; i < keys.length; i += KEY_BATCH) {
      const req: KeyItemsRequest = { keys: keys.slice(i, i + KEY_BATCH), kind: LIVE_KIND, sources: srcIds, limit: Math.min(KEY_BATCH, keys.length - i) };
      asks.push(track(() => engine.itemsByKey(req)));
    }
    rows.done = Promise.all(asks).then(
      (found) => {
        if (disposed || seq !== loadSeq || keyed !== rows) return;
        for (let b = 0; b < found.length; b += 1) {
          for (let i = 0; i < found[b]!.length; i += 1) {
            rows.items.push(found[b]![i]!);
            rows.numbers.push(keys.indexOf(found[b]![i]!.key) + 1);
          }
        }
        home.update(channelsZone(rows.items.length, shape()));
        bump();
        afterChange();
      },
      (error: unknown) => {
        // The next load reads it again.
        if (!disposed) console.warn("A favourites list's channels could not be read", error);
      },
    );
    return rows;
  };

  /**
   * The list rail entry `picked` lists, from its first row: its chunks' index, its items read by
   * key, or "Recently watched"'s rows as read (step 92b).
   */
  const setList = (picked: RailEntry): void => {
    index = new ChannelIndex(picked.parts);
    keyed =
      picked.kind === 'recent'
        ? { items: recentRows.items, numbers: recentRows.numbers, done: Promise.resolve() }
        : picked.list === undefined
          ? null
          : readKeys(picked.list.keys, loadSeq);
  };

  /**
   * "Recently watched"'s rows (step 92b): the memory's channels `kept` from sources `ids` (a
   * removed source's are left out), each one the query worker still gives (a locked one while
   * the session is locked, every one a kids viewer may not open, one gone from its catalog: left
   * out), newest first. Each row shows the provider's number, else the number it played with.
   */
  const readRecent = (ids: readonly string[], kept: readonly LastChannel[]): Promise<RecentRows> => {
    const mine: LastChannel[] = [];
    const keys: ContentKey[] = [];
    for (let i = 0; i < kept.length && keys.length < KEY_BATCH; i += 1) {
      if (ids.indexOf(kept[i]!.item.src) === -1) continue;
      mine.push(kept[i]!);
      keys.push(kept[i]!.item.key);
    }
    if (keys.length === 0) return Promise.resolve(NO_RECENT);
    return engine.itemsByKey({ keys, kind: LIVE_KIND, sources: ids.slice(), limit: keys.length }).then((found) => {
      const given = Object.create(null) as Record<string, CatalogItem>;
      for (let i = 0; i < found.length; i += 1) given[found[i]!.key] = found[i]!;
      const rows: RecentRows = { items: [], numbers: [] };
      for (let i = 0; i < mine.length; i += 1) {
        // (The worker's item: a renamed channel shows its new name.)
        const item = given[mine[i]!.item.key];
        if (item === undefined) continue;
        rows.items.push(item);
        rows.numbers.push(item.chno !== null ? item.chno : mine[i]!.number);
      }
      return rows;
    });
  };

  /** The rows the window shows, and one window either side of it (read ahead); a grid's rows of tiles count each tile (step 82d). */
  const wanted = (): { from: number; to: number; showFrom: number; showTo: number } => {
    const now = shape();
    const top = Math.max(0, home.position('channels').top) * now.columns;
    const visible = now.rows * now.columns;
    return { from: top - visible, to: top + 2 * visible, showFrom: top, showTo: top + visible };
  };

  /** Reads chunk `ref` for load `seq`, or joins its read already running; settles once it is in. */
  const loadChunk = (ref: ChunkRef, seq: number): Promise<void> => {
    const id = chunkId(ref);
    const running = loadingChunks.get(id);
    if (running !== undefined && running.seq === seq) return running.done;
    let done: Promise<void> | null = null;
    const mine = (): boolean => loadingChunks.get(id)?.done === done;
    done = track(() => engine.chunk(ref.src, LIVE_KIND, ref.catIdx, ref.chunk)).then(
      (items) => {
        if (!mine()) return;
        loadingChunks.delete(id);
        if (disposed || seq !== loadSeq) return;
        chunks.set(id, items);
        bump();
        afterChange();
      },
      (error: unknown) => {
        if (mine()) loadingChunks.delete(id);
        // The next move of the window asks again.
        if (!disposed) console.warn('A channel chunk could not be read', error);
      },
    );
    loadingChunks.set(id, { seq, done });
    return done;
  };

  /** Keeps the chunks the window needs and drops the least recently used beyond `CHUNK_CACHE`. */
  const keepChunks = (needed: readonly ChunkRef[]): void => {
    const keep = needed.map(chunkId);
    for (const id of keep) {
      const items = chunks.get(id);
      if (items !== undefined) {
        // Refresh its place in the use order.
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

  const guideStale = (key: ContentKey, now: number): boolean => {
    const known = guides.get(key);
    if (known === undefined || known.epoch !== guideEpoch) return true;
    if (now - known.asked >= GUIDE_TTL_MS) return true;
    const on = known.value.now;
    return on !== null && on.end * MINUTE_MS <= now;
  };

  /** Asks now/next for the rows on show whose answer is missing or old. */
  const askGuides = (): void => {
    guideTimer = null;
    if (disposed || status.value !== 'ready') return;
    const now = clockNow();
    const { showFrom, showTo } = wanted();
    const keys: ContentKey[] = [];
    for (let i = showFrom; i < showTo; i += 1) {
      const row = rowAt(i);
      if (row === null || row.item.kind !== LIVE_KIND) continue;
      const key = row.item.key;
      if (askingGuides.has(key) || keys.indexOf(key) !== -1 || !guideStale(key, now)) continue;
      keys.push(key);
    }
    for (const key of extraGuides) if (!askingGuides.has(key) && keys.indexOf(key) === -1 && guideStale(key, now)) keys.push(key);
    requestGuides(keys, now);
  };

  /** Asks now/next for `keys` (none of them asked already). */
  const requestGuides = (keys: ContentKey[], now: number): void => {
    if (keys.length === 0) return;
    const seq = loadSeq;
    const epoch = guideEpoch;
    for (const key of keys) askingGuides.set(key, seq);
    track(() => engine.nowNext(keys, now)).then(
      (answers) => {
        for (const key of keys) if (askingGuides.get(key) === seq) askingGuides.delete(key);
        if (disposed || seq !== loadSeq) return;
        for (const answer of answers) guides.set(answer.key, { value: answer, asked: now, epoch });
        bump();
        // Asked before a guide swapped in: shown until the newer answer comes.
        if (epoch !== guideEpoch) scheduleGuides();
      },
      (error: unknown) => {
        for (const key of keys) if (askingGuides.get(key) === seq) askingGuides.delete(key);
        if (!disposed) console.warn('Now and next could not be read', error);
      },
    );
  };

  const scheduleGuides = (): void => {
    if (guideTimer !== null) timers.clear(guideTimer);
    guideTimer = timers.set(askGuides, GUIDE_DELAY_MS);
  };

  /** The window rested: the logos of the rows on show, the focused row's first. */
  const restLogos = (): void => {
    logoTimer = null;
    // (No rest is waited for while the list's logos are off: `scheduleLogos`.)
    if (disposed || status.value !== 'ready') return;
    const { showFrom, showTo } = wanted();
    const focus = nav.snapshot();
    const focused = focus.screen === 'live' && focus.zone === 'channels' ? rowAt(focus.index) : null;
    // (The focused row comes again among the others: the loader asks a logo once.)
    const urls: (string | null)[] = focused === null ? [] : [focused.item.logo];
    for (let i = showFrom; i < showTo; i += 1) urls.push(rowAt(i)?.item.logo ?? null);
    logoLoader.rest(urls);
    bump();
  };

  const scheduleLogos = (): void => {
    if (logoTimer !== null) timers.clear(logoTimer);
    // The grid's tiles show logos whatever the list's setting says (step 82d).
    logoTimer = logos.peek() === 'off' && view.peek() === 'list' ? null : timers.set(restLogos, POSTER_TIERS[tier()].restMs);
  };

  /** The focused channel's short EPG (the data engine waits 600 ms and drops what moved on). */
  const followFocus = (focus: Focus): void => {
    const row = focus.screen === 'live' && focus.zone === 'channels' && status.value === 'ready' ? rowAt(focus.index) : null;
    const item = row !== null && row.item.kind === LIVE_KIND ? row.item : null;
    const source = item === null ? undefined : sources.get(item.src);
    const key = item !== null && source !== undefined ? item.key : null;
    if (key === focusedKey) return;
    focusedKey = key;
    if (item === null || source === undefined) {
      void engine.focusChannel(null);
      return;
    }
    const seq = loadSeq;
    const epoch = guideEpoch;
    track(() => engine.focusChannel({ key: item.key, url: item.url, source })).then(
      (answer) => {
        // A panel's answer for a channel no guide matches: the row shows it.
        if (answer === null || disposed || seq !== loadSeq || answer.from !== 'panel') return;
        guides.set(answer.key, { value: answer, asked: clockNow(), epoch });
        bump();
      },
      (error: unknown) => {
        if (!disposed) console.warn("The channel's short guide could not be read", error);
      },
    );
  };

  /**
   * Radio, adult and locked channels never preview (step 67c). While the session is locked, locked
   * groups and channels aren't in the list at all; an unlocked session's are: a channel of a group
   * served adult or locked (by its `group`, as the query worker matches it), or one the user locked.
   */
  const mayPreview = (row: LiveRow): boolean => {
    const item = row.item;
    return previews.peek() && !item.radio && lockedKeys[item.key] !== true && guardedGroups[groupId({ src: item.src, name: item.group })] !== true;
  };

  /**
   * Back from the player kept row `i`'s stream on in the box (step 67c): its preview is on with no
   * wait while the focus is on that row of the list and the channel may preview; else it ends.
   */
  const keepPreview = (i: number): void => {
    const focus = nav.snapshot();
    const row = focus.screen === 'live' && focus.zone === 'channels' && focus.index === i && status.value === 'ready' ? rowAt(i) : null;
    if (row === null || !mayPreview(row)) {
      options.preview!(null);
      return;
    }
    if (previewTimer !== null) timers.clear(previewTimer);
    previewTimer = null;
    previewAt = i;
    previewKey = row.item.key;
    previewOn = true;
  };

  /** Ends the preview's wait, and the preview when it plays. */
  const endPreview = (): void => {
    if (previewTimer !== null) timers.clear(previewTimer);
    previewTimer = null;
    if (!previewOn) return;
    previewOn = false;
    options.preview!(null);
  };

  /**
   * The preview (step 67b): once the focus rests on a channel of the list for `PREVIEW_DELAY_MS`,
   * on the live screen's own screen while the list is in, the channel plays in the box. Any other
   * channel, zone or screen ends it at once (a move inside the wait opens nothing). The same
   * channel goes on through new data and a refresh that moved its row, and holds while a refresh
   * looks for its row.
   */
  const followPreview = (focus: Focus): void => {
    // After a rest (step 67d2) nothing waits until a key.
    if (options.preview === undefined || previewRest.peek() !== null) return;
    const onList = focus.screen === 'live' && focus.zone === 'channels' && status.value === 'ready';
    if (onList && focus.index === relocating) return;
    const row = onList ? rowAt(focus.index) : null;
    // A channel that may not preview (step 67c) is as no channel: no wait, and a preview ends on it.
    const key = row === null || !mayPreview(row) ? null : row.item.key;
    if (key !== null && key === previewKey) {
      previewAt = focus.index;
      return;
    }
    endPreview();
    previewAt = focus.index;
    previewKey = key;
    if (key === null) return;
    previewTimer = timers.set(() => {
      previewTimer = null;
      previewOn = true;
      options.preview!(previewAt);
    }, PREVIEW_DELAY_MS);
  };

  /** What may preview changed (step 67c; the setting, step 67c2): a preview on ends, and the focused channel waits again. */
  const previewChanged = (): void => {
    // (`followPreview` ends one on: the key it compares with is gone.)
    previewKey = null;
    followPreview(nav.snapshot());
  };

  /**
   * Leaves the header for the zone it came from, on its item (the pointer may have taken the
   * focus there from any row); `false` while that zone is empty (the screen is loading: a load
   * that ends puts the focus on the list or on "Try again" by itself).
   */
  const leaveHeader = (): boolean => {
    if ((home.zone(lastBody) as { count: number }).count === 0) return false;
    home.focus(lastBody, home.position(lastBody).index);
    return true;
  };

  /** After a key, a click or new data: read what the window needs, follow the focus. */
  function afterChange(): void {
    if (disposed) return;
    if (status.value === 'ready') {
      const { from, to } = wanted();
      const needed = index.chunksFor(from, to);
      // A touch list scrolls its view away from the focus (step 102d): the focused row's chunk
      // stays, so its preview and its details go on while the list scrolls.
      const focused = home.position('channels').index;
      if (focused >= 0 && (focused < from || focused >= to)) needed.push(...index.chunksFor(focused, focused + 1));
      keepChunks(needed);
      const seq = loadSeq;
      for (const ref of needed) {
        const id = chunkId(ref);
        if (!chunks.has(id) && loadingChunks.get(id)?.seq !== seq) void loadChunk(ref, seq);
      }
      scheduleGuides();
      scheduleLogos();
    }
    const focus = nav.snapshot();
    followFocus(focus);
    followPreview(focus);
  }

  /** Row `i` of the list on show, reading its chunk when needed (the player's zapping). */
  const loadRow = (i: number): Promise<LiveRow | null> => {
    const known = rowAt(i);
    if (known !== null) return Promise.resolve(known);
    if (keyed !== null) return keyed.done.then(() => rowAt(i));
    const at = index.locate(i);
    if (at === null || disposed || status.value !== 'ready') return Promise.resolve(null);
    return loadChunk(at, loadSeq).then(() => rowAt(i));
  };

  /**
   * The first row of the list on show that `test` takes (`-1`: none), with the row's number,
   * reading the chunk of row `from` first, then every chunk from that one outwards: a cached chunk
   * costs nothing, any other one read. A favourites list's rows once its items are in. `-1` too
   * when the list changed meanwhile.
   */
  const findRow = async (from: number, test: (item: CatalogItem, number: number) => boolean): Promise<number> => {
    const shown = entry();
    if (shown === undefined || status.value !== 'ready') return -1;
    const seq = loadSeq;
    const mine = keyed;
    if (mine !== null) {
      await mine.done;
      if (disposed || seq !== loadSeq || mine !== keyed) return -1;
      for (let i = 0; i < mine.items.length; i += 1) if (test(mine.items[i]!, mine.numbers[i]!)) return i;
      return -1;
    }
    if (index.count === 0) return -1;
    const list = index;
    // A row before the first has no chunk: the search then starts at the first.
    const guess = Math.min(from, list.count - 1);
    const refs = list.chunksFor(0, list.count);
    const home = list.locate(guess);
    let first = 0;
    for (let i = 0; i < refs.length; i += 1) if (home !== null && chunkId(refs[i]!) === chunkId(home)) first = i;
    const order: ChunkRef[] = [];
    for (let d = 0; d < refs.length; d += 1) {
      if (first + d < refs.length) order.push(refs[first + d]!);
      if (d > 0 && first - d >= 0) order.push(refs[first - d]!);
    }
    for (const ref of order) {
      const items = chunks.get(chunkId(ref)) ?? (await track(() => engine.chunk(ref.src, LIVE_KIND, ref.catIdx, ref.chunk)));
      if (disposed || seq !== loadSeq || list !== index) return -1;
      const start = list.firstRow(ref);
      for (let slot = 0; slot < items.length; slot += 1) {
        const item = items[slot]!;
        if (test(item, item.chno !== null ? item.chno : list.place(start + slot) + 1)) return start + slot;
      }
    }
    return -1;
  };

  /**
   * The row of the channel numbered `n` in the list on show (`-1`: none), for the player's number
   * entry. A favourites list's rows are numbered by their places (all in already). Elsewhere the
   * channel the user numbered `n` comes first (step 36b: the query worker knows it): its row, or,
   * hidden, the channel itself (it plays over the list). Then a row's number is its provider's
   * (`chno`), else its place in the provider's whole list, so the search starts at the row that
   * place gives.
   */
  const findNumber = async (n: number): Promise<number | LiveRow> => {
    if (!(n > 0)) return -1;
    if (keyed !== null) return findRow(0, (_item, number) => number === n);
    if (status.value !== 'ready') return -1;
    const list = index;
    const seq = loadSeq;
    const mine = await track(() => engine.numbered({ number: n, sources: srcIds })).catch((error: unknown) => {
      // The provider's numbers still find their channels.
      console.warn('A channel number could not be looked up', error);
      return null;
    });
    if (disposed || seq !== loadSeq || list !== index) return -1;
    if (mine !== null) {
      if (mine.hidden) return { item: mine.item, number: n };
      const row = list.rowOfStored(mine);
      // (Found by its key from there: the address may be an older catalog's.)
      const found = row === -1 ? -1 : await findRow(row, (item) => item.key === mine.item.key);
      if (found !== -1) return found;
    }
    return findRow(list.rowOfPlace(n - 1), (_item, number) => number === n);
  };

  /**
   * The row of the channel `key` in the list on show (`-1`: not in it), once the load running now
   * is done: the start's player is already playing it (step 20c1). The search starts at `guess`,
   * its row when it last played.
   */
  const locate = async (key: ContentKey, guess: number): Promise<number> => {
    await loaded;
    return findRow(guess, (item) => item.key === key);
  };

  /**
   * Under another screen (the search, step 28a), the live screen keeps the zone it had, `zone` on
   * `place`, when the list's focus moved: Back from the search lands on the header's "Search".
   */
  const keepZone = (zone: string, place: number): void => {
    if (nav.top !== home && zone !== 'channels') home.focus(zone, place);
  };

  /** Focuses row `i` of the list (the channel the player played last; under the search, the live screen's zone stays). */
  const focusRow = (i: number, kept = false): void => {
    const zone = home.active;
    const place = home.position(zone).index;
    home.focus('channels', i);
    keepZone(zone, place);
    if (kept && options.preview !== undefined) keepPreview(i);
  };

  /**
   * Plays a channel the search found (step 28a), once the load running now is done: the rail entry
   * of its source's category is shown, its row found from where the hit
   * says (the search reads on through the category for a hit of an older generation), focused,
   * and played. Under the search, the screen's active zone stays (`keepZone`).
   */
  const playFound = async (found: FoundChannel, programme?: ArchiveProgramme): Promise<boolean> => {
    await loaded;
    // (A list that failed or is empty has no rail; `findRow` reads nothing then, nor once disposed.)
    const entries = rail.value;
    let at = -1;
    // Each category alone (a hidden one isn't in the rail: its channel plays over the list, step 35d).
    for (let i = 1; i < entries.length && at === -1; i += 1) {
      const part = entries[i]!.kind === 'category' ? entries[i]!.parts[0]! : null;
      if (part !== null && part.src === found.src && part.catIdx === found.catIdx) at = i;
    }
    // A channel the user hid (step 36b), or one of a group out of the rail (hidden, step 35d, or with
    // every channel hidden): it plays over the list, numbered by its place in the provider's whole list.
    if (at === -1 || hiddenKeys[found.key] === true) {
      const part = parts.get(categoryKey(found.src, found.catIdx));
      return part !== undefined && playOver(found.item, () => part.first + storedOffset(part, found.chunk, found.slot) + 1);
    }
    // (-1, an address of an older catalog: the search then starts at the top.)
    return playIn(at, found.key, () => index.rowOfStored(found), programme);
  };

  /**
   * Shows rail entry `at`, then finds channel `key` from row `guess()` (read once the entry is on
   * show), focuses it and plays it (`programme`: that one from its archive). Under another screen,
   * the live screen's zone stays.
   */
  const playIn = async (at: number, key: ContentKey, guess: () => number, programme?: ArchiveProgramme): Promise<boolean> => {
    const zone = home.active;
    const place = home.position(zone).index;
    showCategory(at);
    const row = await findRow(guess(), (item) => item.key === key);
    // (-1, the channel gone: the list's top, where the category opened.)
    home.focus('channels', row);
    keepZone(zone, place);
    if (row === -1) return false;
    selected.value = key;
    if (programme === undefined) options.play?.(row);
    else options.play?.(row, programme);
    return true;
  };

  /**
   * Plays a channel played before (step 28b2), once the load running now is done: its rail entry
   * by name, "All channels" when it is gone (or `ref` is `null`), then as `playFound`.
   */
  const playKept = async (ref: RailRef, key: ContentKey, guess: number, kept?: LiveRow): Promise<boolean> => {
    await loaded;
    // (A list that failed or is empty has no rail.)
    if (rail.value.length === 0) return false;
    // A channel kept from a group the user hid since, or one the user hid (step 36b), unless the list
    // it was kept with holds it (it plays there). One played over a list keeps that list, which doesn't hold it.
    if (kept !== undefined && !listHolds(ref, key) && (hiddenGroups[groupId({ src: kept.item.src, name: kept.item.group })] !== undefined || hiddenKeys[key] === true)) {
      return playOver(kept.item, () => kept.number);
    }
    return playIn(entryOrAll(rail.value, ref), key, () => guess);
  };

  /** Whether `ref` names a list that holds `key` (as last read). */
  const listHolds = (ref: RailRef, key: ContentKey): boolean => {
    if (ref === null || !('list' in ref)) return false;
    const all = lists.value;
    for (let i = 0; i < all.length; i += 1) if (all[i]!.id === ref.list) return all[i]!.keys.indexOf(key) !== -1;
    return false;
  };

  /**
   * Plays `item` over the list on show (a channel no row holds: its group is hidden, step 35d, or
   * the user hid it, step 36b): the player pins it at the list's focused row. Its number is its
   * `chno`, else `number()`. `false` (nothing played) without the item or the app's `playOver`.
   */
  const playOver = (item: CatalogItem | undefined, number: () => number): boolean => {
    if (item === undefined || options.playOver === undefined) return false;
    options.playOver({ item, number: item.chno !== null ? item.chno : number() }, Math.max(0, home.position('channels').index));
    return true;
  };

  /** Now/next for one channel the list didn't ask (the player's info bar); kept fresh from then on. */
  const askGuide = (key: ContentKey): void => {
    const known = extraGuides.indexOf(key);
    if (known !== -1) extraGuides.splice(known, 1);
    extraGuides.push(key);
    if (extraGuides.length > EXTRA_GUIDES) extraGuides.shift();
    if (disposed || askingGuides.has(key) || !guideStale(key, clockNow())) return;
    requestGuides([key], clockNow());
  };

  const list: LiveList = {
    ready: () => loaded,
    count: () => (status.value === 'ready' ? rowCount() : 0),
    row: rowAt,
    load: loadRow,
    find: findNumber,
    locate,
    guide: (key) => guides.get(key)?.value,
    askGuide,
  };

  const showCategory = (i: number): void => {
    // ("Locked groups" lists nothing: "All channels" instead.)
    const at = rail.value[i] !== undefined && rail.value[i]!.kind === 'locked' ? allEntry(rail.value) : i;
    const picked = rail.value[at];
    if (picked === undefined) return;
    category.value = at;
    setList(picked);
    // Back to the top first, so no step reads chunks for the old window in the new list.
    home.reset('channels');
    home.update(channelsZone(rowCount(), shape()));
    home.focus('channels', 0);
  };

  const tick = (): void => {
    const now = clockNow();
    clock.value = now;
    minuteTimer = timers.set(tick, MINUTE_MS - (now % MINUTE_MS));
    if (status.value === 'ready') askGuides();
  };

  /** A new load starts: `loaded` waits for it; call the result once its categories are in (or failed). */
  const nextLoad = (): (() => void) => {
    loadSeq += 1;
    let settle: () => void = () => undefined;
    loaded = new Promise<void>((resolve) => {
      settle = resolve;
    });
    return settle;
  };

  /**
   * The stored sources, each one's live categories, the profile's document (its lists and groups,
   * step 35c), the locks (step 38b) and "Recently watched" (step 92b; `fresh`: see `recentOf`).
   */
  const readSources = async (fresh = true): Promise<SourcesRead> => {
    const profile = await engine.profile();
    const records = storedSources(profile);
    const read = await Promise.all([
      Promise.all(records.map((r) => engine.categories(r.id, LIVE_KIND))),
      readLocks(engine, LIVE_KIND),
      recentOf(records.map((r) => r.id), fresh),
    ] as const);
    return { records, lists: read[0], doc: profile === null ? null : profile.doc, locks: read[1], recent: read[2] };
  };

  /**
   * "Recently watched"'s rows from sources `ids` (step 92b): the memory's channels now when
   * `fresh` (a load) or never read; else (a refresh while the player may play from the list) the
   * channels as last read, so the list doesn't move under it. One that can't be read: none, read
   * again at the next return to the screen.
   */
  const recentOf = (ids: readonly string[], fresh: boolean): Promise<RecentRows> => {
    const memory = options.channels;
    if (memory === undefined) return Promise.resolve(NO_RECENT);
    const kept = fresh || recentRead === null ? memory.recent() : recentRead;
    recentRead = kept;
    return readRecent(ids, kept).catch((error: unknown) => {
      if (recentRead === kept) recentRead = null;
      console.warn('"Recently watched" could not be read', error);
      return NO_RECENT;
    });
  };

  /** Takes the sources read: their short-EPG logins, the favourites lists and the rail (the list isn't touched). */
  const takeSources = (read: SourcesRead): RailEntry[] => {
    sources = new Map<string, ShortEpgSource>();
    srcIds = [];
    for (const record of read.records) {
      srcIds.push(record.id);
      const source = epgSourceOf(record);
      if (source !== null) sources.set(record.id, source);
    }
    const doc = read.doc;
    lists.value = favouriteListsOf(doc);
    const shape: RailShape = { lists: lists.value, hidden: hiddenGroupsOf(doc), order: groupOrderOf(doc) };
    const all: RailSource[] = read.records.map((r, i) => ({ src: r.id, name: r.name, categories: read.lists[i] ?? [] }));
    recentRows = read.recent;
    const entries = railEntries(all, shape, read.locks, recentRows.items.length);
    parts = categoryParts(all);
    hiddenGroups = placesOf(shape.hidden);
    hiddenKeys = Object.create(null) as Record<string, true>;
    const edits = channelEditsOf(doc);
    for (let i = 0; i < edits.length; i += 1) if (edits[i]!.hidden === true) hiddenKeys[edits[i]!.key] = true;
    // What never previews (step 67c).
    lockedKeys = Object.create(null) as Record<string, true>;
    for (let i = 0; i < edits.length; i += 1) if (edits[i]!.locked === true) lockedKeys[edits[i]!.key] = true;
    guardedGroups = Object.create(null) as Record<string, true>;
    for (const source of all) for (const cat of source.categories) if (cat.adult === true || cat.locked === true) guardedGroups[groupId({ src: source.src, name: cat.name })] = true;
    rail.value = entries;
    home.update(railZone(entries.length, sizes.peek().rail));
    return entries;
  };

  const loadFailed = (error: unknown): void => {
    console.warn('The live categories could not be read', error);
    status.value = 'failed';
    home.update(retryZone(1));
    home.focus('retry', 0);
  };

  const load = (): void => {
    const settle = nextLoad();
    const seq = loadSeq;
    status.value = 'loading';
    chunks.clear();
    guides.clear();
    home.update(retryZone(0));
    // The preview ends with the list (step 67b).
    relocating = -1;
    followPreview(nav.snapshot());
    track(readSources).then(
      (read) => {
        if (disposed || seq !== loadSeq) {
          settle();
          return;
        }
        const entries = takeSources(read);
        status.value = entries.length > 0 ? 'ready' : 'empty';
        // (The first load without one: "All channels", after "Recently watched" when it is there.)
        if (wantCategory !== null || first) category.value = entryOrAll(entries, wantCategory);
        wantCategory = null;
        first = false;
        if (entries.length > 0) showCategory(Math.min(category.value, entries.length - 1));
        else home.update(channelsZone(0, shape()));
        mark('lablo:live-ready');
        settle();
        afterChange();
      },
      (error: unknown) => {
        settle();
        if (disposed || seq !== loadSeq) return;
        loadFailed(error);
      },
    );
  };

  /**
   * The rail entry on show as the profile keeps it (`null`: "All channels", or nothing yet). From
   * "Recently watched" (step 92b): channel `item`'s own group, so the next start shows it there.
   */
  const shownCategory = (item?: CatalogItem): RailRef => {
    const shown = entry();
    if (shown === undefined || shown.kind === 'all') return null;
    if (shown.kind === 'recent') return item === undefined ? null : { src: item.src, name: item.group };
    return shown.list !== undefined ? { list: shown.list.id } : { src: shown.parts[0]!.src, name: shown.name };
  };

  /**
   * A catalog swapped in (step 22a): the sources and categories are read again without the
   * loading screen. The rail entry on show stays (by name; "All channels" when it is gone), and
   * the focused channel's row is found in the new list, unless the focus moved meanwhile. A
   * screen still loading, or failed, loads again. `catalog` false (a list changed, step 35c): the
   * chunks read stay. Settles once the new rail is in.
   */
  const reread = (catalog: boolean): Promise<void> => {
    if (disposed) return loaded;
    if (status.value === 'loading' || status.value === 'failed') {
      load();
      return loaded;
    }
    const settle = nextLoad();
    const seq = loadSeq;
    const keep = shownCategory();
    // "Recently watched" on show (step 92b) stays on show while it holds a channel.
    const keepRecent = entry()?.kind === 'recent';
    track(() => readSources(false)).then(
      (read) => {
        // (dispose bumps `loadSeq` too.)
        if (seq !== loadSeq) {
          settle();
          return;
        }
        // Where the focus stands, read from the old list before it goes.
        const place = home.position('channels').index;
        const key = rowAt(place)?.item.key ?? null;
        options.listChanging?.();
        const entries = takeSources(read);
        if (catalog) chunks.clear();
        if (entries.length === 0) {
          // The old index stays, unread: nothing reads an index while the screen is empty.
          status.value = 'empty';
          home.update(channelsZone(0, shape()));
        } else {
          status.value = 'ready';
          const pick = keepRecent && entries[0]!.kind === 'recent' ? 0 : entryOrAll(entries, keep);
          category.value = pick;
          setList(entries[pick]!);
          home.update(channelsZone(rowCount(), shape()));
        }
        // (No bump: the new rail redraws the screen, and each chunk read bumps.)
        settle();
        // The preview holds on the focused row until its channel is found (step 67b).
        relocating = key === null || entries.length === 0 ? -1 : place;
        afterChange();
        // No channel there (a list that was empty): nothing to look for in every chunk.
        if (key === null) return;
        /** The search is over: the preview follows the focus again, wherever it is. */
        const found = (): void => {
          if (seq !== loadSeq) return;
          relocating = -1;
          followPreview(nav.snapshot());
          // Still on (step 67c): asked again at its row, so the player opens it again if the row's request changed.
          if (previewOn) options.preview!(previewAt);
        };
        findRow(place, (item) => item.key === key).then(
          (at) => {
            // Gone from the list (or a newer load came), or the focus is elsewhere now: it stays.
            if (at !== -1 && home.active === 'channels' && home.position('channels').index === place) {
              relocating = -1;
              home.focus('channels', at);
            }
            found();
          },
          found,
        );
      },
      (error: unknown) => {
        settle();
        if (seq !== loadSeq) return;
        loadFailed(error);
      },
    );
    return loaded;
  };

  /**
   * "Recently watched" read again (step 92b): the screen is on top again after the channels played
   * last changed (only the player plays one, so never while the list is browsed). The entry comes,
   * goes or takes the new rows; the entry on show stays on show, and the category on show and the
   * rail's focus follow the entries as they move. On "Recently watched" the list's focus follows
   * its channel (a channel gone keeps its row, the list clamps it); the entry gone, "All channels"
   * from its first row. As Movies' "Continue watching" (`applyContinued`).
   */
  const applyRecent = (rows: RecentRows): void => {
    const before = rail.value;
    const had = before.length > 0 && before[0]!.kind === 'recent';
    const entries: RailEntry[] = rows.items.length > 0 ? [recentEntry(rows.items.length)] : [];
    for (let i = had ? 1 : 0; i < before.length; i += 1) entries.push(before[i]!);
    const shift = entries.length - before.length;
    const active = home.active;
    const railAt = home.position('rail').index;
    const place = home.position('channels').index;
    const onRecent = had && category.value === 0;
    const followed = onRecent ? rowAt(place) : null;
    recentRows = rows;
    rail.value = entries;
    home.update(railZone(entries.length, sizes.peek().rail));
    if (onRecent && rows.items.length === 0) {
      // Gone from under the focus: "All channels", now first, from its first row.
      showCategory(0);
      if (active !== 'channels') home.focus(active, active === 'rail' ? 0 : home.position(active).index);
    } else if (onRecent) {
      let at = place;
      if (followed !== null) for (let i = 0; i < rows.items.length; i += 1) if (rows.items[i]!.key === followed.item.key) at = i;
      setList(entries[0]!);
      home.update(channelsZone(rowCount(), shape()));
      // (The rail keeps its place: the entry stays first. Elsewhere the list's row waits for the focus.)
      if (active === 'channels') home.focus('channels', at);
    } else {
      category.value += shift;
      // The rail's focus moves with its entry; elsewhere the focus stays, and the rail's remembered
      // place moves with its entry, so LEFT from the list and DOWN from the header find it again.
      if (shift !== 0 && active === 'rail') home.focus('rail', Math.max(0, railAt + shift));
      else if (shift !== 0) home.remember('rail', Math.max(0, railAt + shift));
    }
    bump();
    afterChange();
  };

  /** Reads "Recently watched" again when the channels played last changed since its last read (step 92b). */
  const refreshRecent = (): void => {
    const memory = options.channels;
    if (memory === undefined || status.value !== 'ready' || memory.recent() === recentRead) return;
    const kept = memory.recent();
    recentRead = kept;
    recentSeq += 1;
    const mine = recentSeq;
    const seq = loadSeq;
    track(() => readRecent(srcIds, kept)).then(
      (rows) => {
        // (A load since reads it too.)
        if (disposed || mine !== recentSeq || seq !== loadSeq || status.value !== 'ready') return;
        applyRecent(rows);
      },
      (error: unknown) => {
        // The next return to the screen asks again.
        if (recentRead === kept) recentRead = null;
        if (!disposed) console.warn('"Recently watched" could not be read', error);
      },
    );
  };

  /**
   * A guide swapped in (step 22a): every answer is stale; the rows on show keep theirs until
   * asked again (`askGuides` asks nothing while the screen isn't ready, or once disposed).
   */
  const guidesChanged = (): void => {
    guideEpoch += 1;
    scheduleGuides();
  };

  /** The guide on the list's focused row (step 23c; the header's "Guide", and the Guide key: step 39a): none while the list loads, failed or is empty. */
  const toGuide = (): void => {
    if (status.value === 'ready') options.openGuide?.(home.position('channels').index);
  };

  /** The red key (step 39b): the favourites panel for the channel focused in the list; nothing in the rail or the header. */
  const favouriteAt = (focus: Focus): void => {
    const row = focus.zone === 'channels' ? rowAt(focus.index) : null;
    if (row !== null) options.favourite?.(row.item);
  };

  const viewerSwitch = options.switchViewer !== undefined;
  const kids = options.kids === true;
  const nav = createNavigator({
    root: {
      id: 'live',
      zones: [railZone(0, sizes.peek().rail), channelsZone(0, shape()), retryZone(0), headerZone((viewerSwitch ? 7 : 6) - (kids ? 1 : 0))],
      initial: 'channels',
      onIntent: (intent, focus) => {
        // Back in the list goes to the rail, on the category on show.
        if (intent === 'BACK' && focus.zone === 'channels' && rail.value.length > 0) {
          home.focus('rail', category.value);
          return true;
        }
        // DOWN or Back in the header: back to the zone the focus came from.
        if ((intent === 'DOWN' || intent === 'BACK') && focus.zone === 'header') return leaveHeader();
        // The colour keys (step 39b): green is the Guide key, blue the header's "Search", red the
        // favourites of the channel focused in the list; yellow the phone remote (step 78a1).
        if (intent === 'GUIDE' || intent === 'GREEN') toGuide();
        else if (intent === 'BLUE') options.openSearch?.(searchFrom('live', entry()));
        else if (intent === 'RED') favouriteAt(focus);
        else if (intent === 'YELLOW') options.openRemote?.();
        else return false;
        return true;
      },
      onSelect: (focus) => {
        if (focus.zone === 'header') {
          if (focus.index === whoAt(kids)) options.switchViewer?.();
          else if (focus.index === HEADER_SETTINGS) options.openSettings?.();
          // The search reads its own data, as the movies screen does; Home too.
          else if (focus.index === HEADER_SEARCH) options.openSearch?.(searchFrom('live', entry()));
          else if (focus.index === HEADER_HOME) options.openHome?.();
          // The movies and series screens read their own data: they open in every state of the list.
          else if (focus.index === HEADER_MOVIES) options.openMovies?.();
          else if (focus.index === HEADER_SERIES) options.openSeries?.();
          else toGuide();
        } else if (focus.zone === 'rail') {
          const at = rail.value[focus.index];
          if (at !== undefined && at.kind === 'locked') options.lockEntry?.();
          else showCategory(focus.index);
        }
        else if (focus.zone === 'retry') load();
        else if (focus.zone === 'channels') {
          const row = rowAt(focus.index);
          if (row !== null) selected.value = row.item.key;
          if (options.play !== undefined && focus.index >= 0 && focus.index < rowCount()) options.play(focus.index);
        }
      },
    },
    rootBack: platform.rootBackPolicy(),
    now: options.navNow,
    exit: () => {
      exitRequested.value = true;
      platform.exitApp();
    },
    exitDialog: () => {
      nav.push({
        id: 'exit',
        zones: BUTTONS,
        onSelect: (focus) => {
          // The browser can't close its tab, so the dialog closes either way.
          if (focus.index === 1) {
            exitRequested.value = true;
            platform.exitApp();
          }
          nav.pop();
        },
      });
    },
  });
  const home = nav.top;
  const stopFollowing = nav.subscribe((focus) => {
    if (focus.screen === 'live' && focus.zone !== 'header') lastBody = focus.zone;
    // No logo starts while the keys go down: the ones still waiting wait for the next rest.
    logoLoader.hold();
    afterChange();
    // On top again after a play (step 92b): "Recently watched" again.
    if (focus.screen === 'live') refreshRecent();
  });
  const binding = bindFocus(nav);

  load();
  minuteTimer = timers.set(tick, MINUTE_MS - (clockNow() % MINUTE_MS));

  return {
    nav,
    binding,
    home,
    status,
    rail,
    lists,
    category,
    version,
    clock,
    pending,
    selected,
    exitRequested,
    viewerSwitch,
    viewer: options.viewer,
    kids,
    list,
    row: rowAt,
    guide: (key) => guides.get(key)?.value,
    placeOf(at: ItemAddress): number {
      const part = parts.get(categoryKey(at.src, at.catIdx));
      return part === undefined ? -1 : part.first + storedOffset(part, at.chunk, at.slot);
    },
    focusRow,
    mayPreview,
    previews,
    setPreviews(on: boolean): void {
      if (on === previews.peek()) return;
      previews.value = on;
      // The grid's columns follow the preview's column (step 82d).
      if (view.peek() === 'grid') reshape();
      previewChanged();
    },
    density,
    setDensity(value: Density): void {
      if (value === density.peek()) return;
      density.value = value;
      // The zone with the new rows in view: its window moves only as far as the focused row needs;
      // a window of more rows reads their chunks and asks their now/next.
      reshape();
    },
    sizes,
    setScreen(screen: Viewport): void {
      sizes.value = liveSizes(screen);
      home.update(railZone((home.zone('rail') as { count: number }).count, sizes.peek().rail));
      reshape();
    },
    logos,
    setLogos(value: Logos): void {
      if (value === logos.peek()) return;
      logos.value = value;
      // Off forgets them (and stops a rest's wait), but not the grid's (step 82d); on asks the rows on show once the window rests.
      if (value === 'off' && view.peek() === 'list') logoLoader.clear();
      scheduleLogos();
      bump();
    },
    view,
    setView(value: ChannelView): void {
      if (value === view.peek()) return;
      view.value = value;
      // The list with its logos off forgets the grid's.
      if (value === 'list' && logos.peek() === 'off') logoLoader.clear();
      // (`afterChange` asks the new window's logos once it rests.)
      reshape();
      bump();
    },
    logo(url: string | null): string | undefined {
      // (Off, the loader holds nothing: `setLogos` cleared it, and no rest asks.)
      return logoLoader.src(url);
    },
    logoLoaded(url: string): void {
      logoLoader.loaded(url);
      bump();
    },
    logoFailed(url: string): void {
      logoLoader.failed(url);
      bump();
    },
    previewChanged,
    previewRest,
    restPreview(reason: PreviewRest): void {
      endPreview();
      previewRest.value = reason;
    },
    playFound,
    playKept,
    shownCategory,
    openGuide: toGuide,
    activity(): void {
      engine.noteActivity();
      if (previewRest.peek() === null) return;
      // A key after a preview's rest (step 67d2): the focused channel waits again.
      previewRest.value = null;
      previewChanged();
    },
    reload: load,
    guidesChanged,
    catalogChanged: () => void reread(true),
    listsChanged: () => reread(false),
    channelsChanged: () => reread(true),
    lockChanged: (unlocked) =>
      reread(true).then(() => {
        if (disposed || nav.top !== home || home.active !== 'rail') return;
        const at = lockFocus(rail.value, unlocked);
        if (at !== -1) home.focus('rail', at);
      }),
    dispose(): void {
      if (disposed) return;
      disposed = true;
      loadSeq += 1;
      if (guideTimer !== null) timers.clear(guideTimer);
      if (minuteTimer !== null) timers.clear(minuteTimer);
      if (logoTimer !== null) timers.clear(logoTimer);
      guideTimer = null;
      minuteTimer = null;
      logoTimer = null;
      logoLoader.clear();
      stopFollowing();
      binding.dispose();
      if (focusedKey !== null) void engine.focusChannel(null);
      focusedKey = null;
      endPreview();
    },
  };
}
