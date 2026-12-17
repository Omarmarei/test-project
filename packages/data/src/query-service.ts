/**
 * The query worker's service (architecture.md §1.2, §1.4 step 11): it stays running, keeps the
 * active generations' search segments in memory, and answers the UI's catalog reads over RPC.
 *
 * - `search` ranks over every loaded segment (core `searchSegments`), with the profile's
 *   favourites boosted (step 35a: read at each reload, and taken from each `favourite` edit's
 *   write). Hits name their generation and chunk; `items` resolves them.
 * - `categories`, `chunk` and `items` read the active generation from IndexedDB, with a small
 *   chunk cache (the visible pages of a list touch the same few chunks).
 * - `reload` re-reads `sources_meta` and the segments, after an ingest swapped a generation, and
 *   the guides' match tables, after an EPG refresh swapped one. It runs lazily before the first
 *   read too.
 * - `nowNext` gives the programme on air and the next one for live channels (step 9b): the
 *   guides' match tables are combined in priority order (core `combineEpgMatches`), and each
 *   channel's buckets of the days around now are read from IndexedDB, with its tvg-shift applied.
 *   Every read of a guide's programmes adds the user's time offset for that guide (step 24b) to
 *   the tvg-shift: the offsets are read from the profile at each reload, and an `editProfile`
 *   that changes them applies them at once (no reload; an older read answering later is dropped).
 * - `guide` gives the grid guide its rows (step 23a): each live channel's programmes over a time
 *   range, from the same guide channel as its now/next, as plain arrays.
 * - `programme` gives the programme details one programme (step 24a): its description, episode
 *   and the rest, from the one bucket that holds its start.
 * - `epgStatus` lists the guides and how many live channels have one, and the key of the profile's
 *   manual mappings (step 24d): a guide matched with others is due for a refresh.
 * - `guideChannels` searches the XMLTV channels the guides declare (step 24d: the manual mapping's
 *   picker), by their names normalized as the matcher does, paged. Each guide's list is read once
 *   after a reload, when it is first asked for.
 * - `unmatched` pages through the live channels that no guide matches once the guides are
 *   combined (step 24c), in the order "All channels" lists them. Each source's list is walked
 *   once after a reload, when it is first asked for, and kept as chunk addresses; a page reads
 *   the few chunks its rows are in.
 * - `shortEpg` is the fallback for a focused live channel no guide matches (step 9c): its Xtream
 *   panel's `get_short_epg`, kept 30 min per channel (`short-epg.ts`). The app asks only after
 *   600 ms of focus. A matched channel gets its guide's now/next, with no request; a channel the
 *   user mapped to no guide (step 24d) gets none, with no request either.
 * - `account` re-checks a source's Xtream account for the player's error card (step 20a,
 *   `account-check.ts`).
 * - `vodInfo` gives a movie's details from its Xtream panel's `get_vod_info` when they open (step
 *   26c), kept 24 h per movie (`vod-info.ts`); `null` for a movie with no panel.
 * - `seriesInfo` gives a show's seasons and episodes from its Xtream panel's `get_series_info`
 *   when its details open (step 27b), kept 24 h per show (`series-info.ts`); `null` for a show
 *   with no panel.
 * - `recent` gives the newest movies across the sources asked ("Recently added", step 26e; series
 *   too since step 27a): each active generation's list kept at ingest (`recent.ts`), merged; no
 *   chunk is read.
 * - `itemsByKey` gives the catalog items of ContentKeys ("Continue watching", step 27d): each key
 *   is found in its source's loaded segment (the key map's hashes), and only the chunks of the
 *   items found are read. `located` gives one live channel's place and item the same way (step
 *   68b1: a reminder's Watch plays it from its group).
 * - `programmeMatches` puts the guide scan's matches (step 68c: the extras worker's, per guide
 *   channel, in guide time) on the live channels each guide channel feeds now, in their own time
 *   (`programmeMatches` below).
 * - `blocked` tells, for each URL, whether its host or a parent is on the signed config's blocklist
 *   (step 30b2, `blocklist.ts`): the list comes from the config worker's cached copy, read when
 *   first asked and again at `reloadConfig` (the app calls it after a config refresh).
 * - `profile` and `editProfile` read and change the profile document for the app (step 13b):
 *   onboarding's answers and the sources the user added. An edit is a read-modify-write in one
 *   transaction, like the ingest worker's favourites update, so neither can lose the other's.
 * - The changed channels (step 36a2, `channel-view.ts`): read from the profile at each reload and
 *   taken from each `channel` or `cleanNames` edit's write, as the favourites' boost is. `chunk`
 *   serves live chunks without the hidden channels, `categories` gives each live category their
 *   places (`hidden`), and every live item read shows the user's name and number (or its clean
 *   name). Search finds a renamed channel by both names; `numbered` finds the channel the user
 *   numbered `n`. Addresses and counts stay the provider's everywhere else.
 * - Parental control (step 38, `lock-view.ts`): every `categories` marks the adult and the locked
 *   categories (`adult`, `locked`), their places kept. While the session is locked (a new worker
 *   starts locked), nothing of a locked category or channel is served: `chunk` gives none of its
 *   items, `items` gives `null` for them (and so `numbered` and `located` none), and `itemsByKey`, `search`,
 *   `recent` and `unmatched` leave them out. `unlock` checks the PIN (five wrong in a row: a
 *   minute's wait), `checkPin` the same without unlocking (step 38c), `relock` locks again,
 *   `lockState` says how things stand, `setPin` keeps a new PIN's salt and hash (and ends a
 *   wait). The locks are read from the profile at each reload and taken from each
 *   `parental` or `channel` edit's write.
 *
 * A segment that fails to load (other layout version, inconsistent data) is skipped and listed
 * in `status().stale`, so the ingest can rebuild it.
 */

import type { CatalogItem, ContentKey, ContentKind, EpgBucket, EpgMatchMethod, EpgOverride, EpgProgramme, EpgSchedule, FavouriteMarks, SearchAliases, SearchCategory, SearchResult, XtreamSeriesInfo, XtreamVodInfo } from '@lablo/core';
import { CONTENT_KINDS, SearchSegment, combineEpgMatches, epgDay, epgNowNext, epgProgrammeAt, epgSchedule, favouriteMarks, keySource, normalizeName, searchSegments } from '@lablo/core';
import type { CategoryInfo } from './chunker';
import type { ChunkKey, SourceMeta } from './catalog-store';
import { getSources, readCategories, readChunks, readIndexes, readRecent, scanChunks } from './catalog-store';
import type { EpgBucketKey, EpgDeclaredChannels, EpgMeta, StoredEpgMatch } from './epg-store';
import { epgDeclared, getEpgMetas, readEpgBuckets, readEpgChannels, readEpgDeclared } from './epg-store';
import { epgMappingKey, epgOverridesOf } from './epg-overrides';
import type { RpcContext } from './rpc';
import type { GuideScanFound } from './extras-service';
import type { ByteTransport } from './bytes';
import type { Blocklist } from './blocklist';
import { cachedBlocklist } from './blocklist';
import { CONFIG_KEY } from './config-constants';
import { getValue, transact } from './idb';
import { STORE } from './schema';
import { TV_ANSWERS_KEY } from './tv-answers';
import type { LoadedProfile, ProfileDoc, ProfileEdit } from './profile';
import {
  applyProfileEdit,
  favouriteKeysOf,
  loadProfile,
  readChannelChanges,
  readEpgOffsets,
  readEpgOverrides,
  readFavouriteKeys,
  readParental,
  storedProfileDoc,
  updateProfile,
  viewerCaps,
} from './profile';
import { MAIN_VIEWER, VIEWER_KEY, allowNewLists, applyViewerChange, asViewer, asksAtStart, fromViewer, isViewerId, kidsAllowOf, viewersOf } from './viewers';
import type { ParentalState } from './parental';
import { isPin, parentalOf } from './parental';
import { createPinTries } from './pin-tries';
import type { KidsLocks, LoadedCategories } from './lock-view';
import { LockView, kidsLocksOf } from './lock-view';
import { pinHash, toBase64Url } from '@lablo/crypto';
import type { ChannelEdit } from './channel-edits';
import { channelEditsOf, cleanNamesOn } from './channel-edits';
import { ChannelView } from './channel-view';
import { epgOffsetsOf } from './epg-sources';
import type { ShortEpgRequest } from './short-epg';
import { ShortEpgCache, shortEpgNowNext, shortEpgTarget, textTransport } from './short-epg';
import type { AccountCheck } from './account-check';
import { checkAccount, sourceAccount } from './account-check';
import type { StoredSource } from './profile';
import { fileHolds } from './file-proof';
import type { VodInfoRequest } from './vod-info';
import { VodInfoCache, vodInfoTarget } from './vod-info';
import type { SeriesInfoRequest } from './series-info';
import { SeriesInfoCache, seriesInfoTarget } from './series-info';
import type { RecentItem } from './recent';
import { RECENT_MAX, mergeRecent } from './recent';

/** Where a search hit (or any item) is stored. */
export interface ItemRef {
  src: string;
  kind: ContentKind;
  gen: number;
  catIdx: number;
  chunk: number;
  slot: number;
}

export interface SearchRequest {
  query: string;
  kinds?: ContentKind[];
  /** Source order to rank by (and filter to); default: every source, by id. */
  sources?: string[];
  limit?: number;
  /** Only these categories (step 92e: Search opened on a screen's category); default: all. */
  categories?: SearchCategory[];
}

export interface SegmentStatus {
  src: string;
  kind: ContentKind;
  gen: number;
  count: number;
}

export interface QueryStatus {
  sources: SourceMeta[];
  segments: SegmentStatus[];
  /** Segments that exist in `sources_meta` but couldn't be loaded (need a rebuild). */
  stale: { src: string; kind: ContentKind; gen: number; reason: string }[];
}

/** A live channel's programme now and next. */
export interface EpgNowNext {
  key: ContentKey;
  /** The guide and its XMLTV channel (`null`: no guide matches this channel). */
  epgSrc: string | null;
  channel: string | null;
  method: EpgMatchMethod | null;
  now: EpgProgramme | null;
  next: EpgProgramme | null;
}

/** A focused channel's now/next, and where it came from. */
export interface ShortEpgNowNext extends EpgNowNext {
  /**
   * `guide`: a stored guide matches the channel (no request). `panel`: its panel's short EPG.
   * `none`: no guide, and its source is no Xtream panel (or the worker has no transport).
   */
  from: 'guide' | 'panel' | 'none';
  /** The panel's answer came from the 30-minute cache: no request was made. */
  cached: boolean;
}

/** The grid guide's ask: these live channels over `[from, to)`. */
export interface GuideRequest {
  keys: ContentKey[];
  /** UTC epoch minutes: the programmes that end after `from` and start before `to`. */
  from: number;
  to: number;
}

/** One live channel's row of the grid guide. */
export interface GuideRow extends EpgSchedule {
  key: ContentKey;
  /** The guide its programmes come from (`null`: no guide matches it, so the row is empty). */
  epgSrc: string | null;
}

/** The programme details' ask (step 24a): a live channel's programme that starts at `start`. */
export interface ProgrammeRequest {
  key: ContentKey;
  /** UTC epoch minutes, after the channel's tvg-shift and its guide's offset (as `guide` gives it). */
  start: number;
}

/**
 * Most channel-day buckets one `guide` call reads: a screen's rows and a page either side over
 * two or three days is a few hundred. A larger ask is refused, not cut, so the caller can't take
 * a partial answer for the whole one.
 */
export const GUIDE_MAX_READS = 2_000;

/** The "Channels without a guide" list's ask (step 24c): rows `[offset, offset + limit)`. */
export interface UnmatchedRequest {
  /**
   * The sources in the order "All channels" lists them (the profile's); the list goes source by
   * source in this order. A source with no catalog stored adds nothing.
   */
  sources: string[];
  offset: number;
  /** 0 asks for the count alone (no chunk is read). */
  limit: number;
}

/** A live channel that no guide matches, once the guides are combined. */
export interface UnmatchedChannel {
  key: ContentKey;
  name: string;
  src: string;
  /** Its category's name as the provider wrote it (`''`: none). */
  category: string;
}

export interface UnmatchedPage {
  /**
   * Bumps at each reload (a catalog or a guide swapped) and each change of the locks (step 38): a
   * list read at another version may hold other rows now, so the caller drops its pages and asks
   * again.
   */
  version: number;
  /** The live channels without a guide over the sources asked. */
  count: number;
  offset: number;
  /** Rows `offset` to `offset + limit` (fewer at the end, or where a chunk is gone). */
  rows: UnmatchedChannel[];
}

/** Most rows one `unmatched` call gives (a larger ask is refused, not cut, as `guide`'s). */
export const UNMATCHED_MAX_ROWS = 500;

/** One source's live channels without a guide, in "All channels" order. */
interface UnmatchedIndex {
  gen: number;
  /** Each one's category, chunk and slot, flat (three numbers per channel). */
  refs: number[];
}

export interface EpgStatus {
  /** Every stored guide, in priority order. */
  guides: EpgMeta[];
  /** Live channels that have a guide channel, over every guide. */
  matched: number;
  /** The catalog sources (their `epgUrls` and Xtream `server` decide the guides). */
  sources: SourceMeta[];
  /**
   * The key of the profile's manual mappings now (`epgMappingKey`, step 24d): a guide matched
   * with another (`EpgMeta.mapping`) is due (`epgRefreshDue`).
   */
  mapping: string;
}

/** The manual mapping picker's search (step 24d): the guides' declared channels, rows `[offset, offset + limit)`. */
export interface GuideChannelsRequest {
  /** One guide's channels; default: every active guide's, in priority order. */
  epgSrc?: string;
  /**
   * Words to look for, normalized as the matcher normalizes names: a channel is listed when each
   * word is in one of its display names or its id. Empty: every channel.
   */
  query: string;
  offset: number;
  /** 0 asks for the count alone. */
  limit: number;
}

/** An XMLTV channel a guide declares. */
export interface GuideChannel {
  epgSrc: string;
  /** Its id, as the guide declares it (what a mapping keeps). */
  id: string;
  /** The display name for the UI languages (the id when it has none). */
  name: string;
}

export interface GuideChannelsPage {
  /** Bumps at each reload (`UnmatchedPage.version`): the caller drops its pages and asks again. */
  version: number;
  /** The channels found, over the guides asked. */
  count: number;
  offset: number;
  /** Rows `offset` to `offset + limit`, guide by guide in priority order, each in the order it declares them. */
  rows: GuideChannel[];
}

/** Most rows one `guideChannels` call gives (a larger ask is refused, not cut). */
export const GUIDE_CHANNELS_MAX_ROWS = 500;

/** "Recently added"'s ask (step 26e): the newest items of one kind across `sources`. */
export interface RecentRequest {
  /**
   * The sources in the order the app lists them (on an equal date the one listed first comes
   * first). A source with no catalog stored, or one an older ingest version built, adds nothing.
   */
  sources: string[];
  kind: ContentKind;
  /** At most `RECENT_MAX` (the default); a larger ask is refused, not cut. */
  limit?: number;
}

/** The most items one `itemsByKey` gives. */
export const KEY_ITEMS_MAX = 100;

/** "Continue watching"'s ask (step 27d): the catalog items of some ContentKeys, of one kind. */
export interface KeyItemsRequest {
  /** The keys in the order the items are wanted (a key asked twice counts once). */
  keys: ContentKey[];
  /** Only items of this kind (a key of another kind finds nothing). */
  kind: ContentKind;
  /** The sources the app lists: a key of any other source (a removed one) finds nothing. */
  sources: string[];
  /** The first this many items found (at most `KEY_ITEMS_MAX`; a larger ask is refused, not cut). */
  limit: number;
}

/** The words of a normalized name (single spaces between them, none at either end). */
function wordsOf(normalized: string): string[] {
  const out: string[] = [];
  let from = 0;
  while (from < normalized.length) {
    const space = normalized.indexOf(' ', from);
    const to = space === -1 ? normalized.length : space;
    out.push(normalized.slice(from, to));
    from = to + 1;
  }
  return out;
}

/** Number entry's ask (step 36a2): the channel the user numbered `number`. */
export interface NumberRequest {
  number: number;
  /** The sources the app lists: a channel of any other source (a removed one) finds nothing. */
  sources: string[];
}

/** The channel the user numbered: where it is stored (the provider's address), as shown, and whether the user hid it. */
export interface NumberedChannel extends ItemRef {
  item: CatalogItem;
  hidden: boolean;
}

/**
 * A reminder's Watch (step 68b1): the live channel `key`'s place. No source list: a removed
 * source's catalog is gone (and its reminders with it), and main would need core's `keySource`
 * (search.ts brings typed-array polyfills into main.js).
 */
export interface LocateRequest {
  key: ContentKey;
}

/** A live channel as `located` finds it: where it is stored now, and the item as shown. */
export interface LocatedChannel extends ItemRef {
  item: CatalogItem;
}

/** Matches `programmeMatches` gives per scan at most: the soonest. */
export const PROGRAMME_MATCHES_MAX = 500;

/** The guide scan's answers (step 68c), one per text: what each guide's generation gave. */
export interface ProgrammeMatchesRequest {
  scans: readonly { readonly guides: readonly GuideScanFound[] }[];
  /** Epoch ms (default: now). */
  at?: number;
}

/**
 * A programme the guide scan found, on a live channel, in that channel's time (UTC epoch minutes
 * after its tvg-shift and its guide's offset, as the grid shows it). A `Reminder`'s shape.
 */
export interface ProgrammeMatch {
  key: ContentKey;
  start: number;
  end: number;
  title: string;
}

export interface ProgrammeMatches {
  /** By start, then key; at most `PROGRAMME_MATCHES_MAX`. */
  matches: ProgrammeMatch[];
  /** More matched: a guide's scan was capped, or this list was cut. */
  capped: boolean;
}

/** `unlock`'s answer (step 38). */
export interface UnlockAnswer {
  /** `ok`: the session is unlocked; `wrong`: not the PIN; `wait`: too many wrong ones, for `waitMs` more; `no-pin`: none is set. */
  result: 'ok' | 'wrong' | 'wait' | 'no-pin';
  waitMs: number;
}

/**
 * `setViewer`'s answer (step 81b2): `ok`, switched; `no-viewer`, the id is no viewer of the
 * profile. An adult while a PIN is set, from a kids viewer or at a start (step 96u, `asksAtStart`):
 * `pin`, none was given (no try counted); `wrong` or `wait`, as `checkPin`'s.
 */
export interface ViewerAnswer {
  result: 'ok' | 'no-viewer' | 'pin' | 'wrong' | 'wait';
  waitMs: number;
}

/**
 * How parental control stands (step 38): a PIN set, this session unlocked, and the kinds with
 * something locked; and whether a kids viewer is watching (step 81e1: the TV then shows no Settings).
 */
export interface LockState {
  pin: boolean;
  unlocked: boolean;
  kinds: ContentKind[];
  /** The worker always says; absent (a test's fake) reads as an adult. */
  kids?: boolean;
}

/**
 * The edits a kids viewer may make (step 81e1): its own favourites and lists, where it stopped,
 * what it watched (step 92c), its player's choices, reminders, teams and notices. Every other one
 * (Settings, the locks, the channels and groups, the viewers) is an adult's, and answers `false`;
 * so is a recent search (step 96p3: a kids viewer keeps none).
 */
const KIDS_EDITS: readonly ProfileEdit['kind'][] = ['favourite', 'progress', 'episode', 'watched', 'player', 'reminder', 'follow', 'notice'];

/** Wrong PINs in a row before `unlock` waits (step 38). */
export const UNLOCK_TRIES = 5;
/** How long `unlock` waits after `UNLOCK_TRIES` wrong PINs. */
export const UNLOCK_WAIT_MS = 60_000;

/** `length` random bytes (a PIN's salt). */
function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** Where a live channel's programmes are stored. */
interface EpgLink {
  epgSrc: string;
  gen: number;
  channel: string;
  method: EpgMatchMethod;
  /** The live channel's tvg-shift, in hours. */
  shift: number;
}

export interface QueryServiceOptions {
  /** Opens (and migrates) the database; called once, on first use. */
  openDb: () => Promise<IDBDatabase>;
  /** Chunks kept in memory (default 16, about 8,000 items). */
  chunkCache?: number;
  /** The clock now/next is read at when the caller gives no time (and short EPG ages by). */
  now?: () => number;
  /** The network, for the short-EPG fallback, the account re-check and the movies' details (none: no panel is asked). */
  transport?: ByteTransport;
  /** Random bytes, for a PIN's salt (default: `crypto.getRandomValues`). */
  random?: (length: number) => Uint8Array;
}

const chunkId = (k: ChunkKey): string => `${k.src}|${k.gen}|${k.kind}|${k.catIdx}|${k.chunk}`;

export class QueryService {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private loading: Promise<void> | null = null;
  private loaded = false;
  private sources: SourceMeta[] = [];
  private segments: SearchSegment[] = [];
  private stale: QueryStatus['stale'] = [];
  private favourites: ContentKey[] = [];
  private marks: FavouriteMarks | null = null;
  private readonly cache = new Map<string, CatalogItem[]>();
  private readonly cacheSize: number;
  private epgLinks = new Map<ContentKey, EpgLink>();
  /** The user's time offset per guide, in minutes (step 24b). */
  private epgOffsets: Record<string, number> = {};
  /** The live channels the user mapped to no guide (step 24d): no panel's short EPG either. */
  private noGuide = new Set<ContentKey>();
  /**
   * Bumps when an edit's write starts. A read takes the number as it is: it sees that edit's
   * write (IndexedDB runs them in the order they start) and none after, so an answer with a
   * lower number than the offsets (and mappings) held is older than them.
   */
  private offsetSeq = 0;
  private offsetsFrom = 0;
  /** The edit number (`offsetSeq`) the boosted favourites were read at (step 35a), as `offsetsFrom`. */
  private favouritesFrom = 0;
  /** The changed channels and "Clean channel names" (step 36a2), and the edit number they were read at. */
  private channelEdits: ChannelEdit[] = [];
  private cleanNames = false;
  private channelsFrom = 0;
  /** What the loaded segments make of them: built when first needed, dropped when either changes. */
  private view: ChannelView | null = null;
  /** Bumps at each reload and each change of the locks (`UnmatchedPage.version`). */
  private version = 0;
  /** Each source's list of channels without a guide, built when first asked after a reload. */
  private unmatchedIndexes = new Map<string, Promise<UnmatchedIndex>>();
  /** The active guides in priority order, as loaded. */
  private epgActive: { epgSrc: string; gen: number }[] = [];
  /** Each guide's declared channels, read when first asked after a reload. */
  private declaredLists = new Map<string, Promise<EpgDeclaredChannels>>();
  private readonly panelEpg: ShortEpgCache | null;
  private readonly vodInfos: VodInfoCache | null;
  private readonly seriesInfos: SeriesInfoCache | null;
  /** The cached config's blocklist (step 30b2): read when first asked, again after `reloadConfig`. */
  private blocklist: Promise<Blocklist> | null = null;
  /** Parental control (step 38): the profile's part, and the edit number it was read at. */
  private parental: ParentalState = { pin: null, adult: true, adults: true, groups: [] };
  private parentalFrom = 0;
  /** Whether this session is unlocked (a new worker starts locked). */
  private unlocked = false;
  /** Wrong PINs in a row, and the wait after too many (kept across a start, step 98f2). */
  private readonly tries = createPinTries(() => this.db(), UNLOCK_TRIES, UNLOCK_WAIT_MS);
  /** The loaded catalogs' categories, read at each load, for the locks. */
  private loadedCategories: LoadedCategories[] = [];
  /** What the locks make of them: built when first needed, dropped when the categories, the parental part, the changed channels or the session change. */
  private lockView: LockView | null = null;
  /** Who's watching (step 81b1): the `kv` record (`VIEWER_KEY`) read when first needed, then kept by `setViewer`. */
  private viewerRead: Promise<string> | null = null;
  /** The watching viewer's allow-list when it is a kids viewer (step 81b2), and the edit number it was read at. */
  private kids: KidsLocks | null = null;
  private kidsFrom = 0;

  constructor(private readonly options: QueryServiceOptions) {
    this.cacheSize = Math.max(1, options.chunkCache ?? 16);
    this.panelEpg = options.transport ? new ShortEpgCache(options.transport, () => this.clock()) : null;
    this.vodInfos = options.transport ? new VodInfoCache(textTransport(options.transport), () => this.clock()) : null;
    this.seriesInfos = options.transport ? new SeriesInfoCache(textTransport(options.transport), () => this.clock()) : null;
  }

  private clock(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  /** The RPC handlers (serve them with `serveRpc`). */
  handlers() {
    return {
      status: (): Promise<QueryStatus> => this.status(),
      reload: (): Promise<QueryStatus> => this.reload(),
      search: (req: SearchRequest, ctx: RpcContext): Promise<SearchResult> => this.search(req, ctx),
      categories: (arg: { src: string; kind: ContentKind }): Promise<CategoryInfo[]> => this.categories(arg.src, arg.kind),
      chunk: (arg: { src: string; kind: ContentKind; catIdx: number; chunk: number }): Promise<CatalogItem[]> => this.chunk(arg),
      items: (arg: { refs: ItemRef[] }): Promise<(CatalogItem | null)[]> => this.items(arg.refs),
      nowNext: (arg: { keys: ContentKey[]; at?: number }): Promise<EpgNowNext[]> => this.nowNext(arg.keys, arg.at),
      guide: (req: GuideRequest): Promise<GuideRow[]> => this.guide(req),
      programme: (req: ProgrammeRequest): Promise<EpgProgramme | null> => this.programme(req),
      epgStatus: (): Promise<EpgStatus> => this.epgStatus(),
      guideChannels: (req: GuideChannelsRequest): Promise<GuideChannelsPage> => this.guideChannels(req),
      unmatched: (req: UnmatchedRequest): Promise<UnmatchedPage> => this.unmatched(req),
      shortEpg: (req: ShortEpgRequest): Promise<ShortEpgNowNext> => this.shortEpg(req),
      account: (arg: { src: string }): Promise<AccountCheck | null> => this.account(arg.src),
      vodInfo: (req: VodInfoRequest): Promise<XtreamVodInfo | null> => this.vodInfo(req),
      seriesInfo: (req: SeriesInfoRequest): Promise<XtreamSeriesInfo | null> => this.seriesInfo(req),
      recent: (req: RecentRequest): Promise<RecentItem[]> => this.recent(req),
      itemsByKey: (req: KeyItemsRequest): Promise<CatalogItem[]> => this.itemsByKey(req),
      numbered: (req: NumberRequest): Promise<NumberedChannel | null> => this.numbered(req),
      located: (req: LocateRequest): Promise<LocatedChannel | null> => this.located(req),
      programmeMatches: (req: ProgrammeMatchesRequest): Promise<ProgrammeMatches[]> => this.programmeMatches(req),
      profile: (): Promise<LoadedProfile | null> => this.profile(),
      editProfile: (edit: ProfileEdit): Promise<boolean> => this.editProfile(edit),
      viewer: (): Promise<string> => this.viewer(),
      setViewer: (arg: { id: string; pin?: string; chosen?: boolean }): Promise<ViewerAnswer> => this.setViewer(arg.id, arg.pin, arg.chosen),
      addViewer: (arg: { id: string; name: string | null; colour: number; pin?: string }): Promise<ViewerAnswer> => this.addViewer(arg.id, arg.name, arg.colour, arg.pin),
      blocked: (arg: { urls: string[] }): Promise<boolean[]> => this.blocked(arg.urls),
      reloadConfig: (): Promise<number> => this.reloadConfig(),
      unlock: (arg: { pin: string }): Promise<UnlockAnswer> => this.unlock(arg.pin),
      checkPin: (arg: { pin: string }): Promise<UnlockAnswer> => this.checkPin(arg.pin),
      relock: (): Promise<void> => this.relock(),
      lockState: (): Promise<LockState> => this.lockState(),
      setPin: (arg: { pin: string; proven?: boolean }): Promise<boolean> => this.setPin(arg.pin, arg.proven),
      fileMatches: (arg: { urls: string[] }): Promise<boolean> => this.fileMatches(arg.urls),
    };
  }

  /**
   * The PIN's file proof (RELAY step 96e, file-proof.ts): whether one of the TV's file sources
   * holds every address of the phone's sample (`fileHolds`: and the sample is big enough to tell).
   * Each file source's active generation is read once, every kind; the addresses are never logged.
   */
  async fileMatches(urls: readonly string[]): Promise<boolean> {
    await this.ensureLoaded();
    const db = await this.db();
    const doc = (await storedProfileDoc(db)) as { sources?: unknown } | undefined;
    const sources = doc !== undefined && Array.isArray(doc.sources) ? (doc.sources as unknown[]) : [];
    for (const source of sources) {
      const { type, id } = source as { type?: unknown; id?: unknown };
      if (type !== 'm3u-file' || typeof id !== 'string') continue;
      const gen = this.activeGen(id);
      if (gen === 0) continue;
      const held = new Set<string>();
      for (const kind of CONTENT_KINDS) {
        await scanChunks(db, id, gen, kind, (_catIdx, _chunk, items) => {
          for (const item of items) held.add(item.url);
        });
      }
      if (fileHolds(urls, held)) return true;
    }
    return false;
  }

  /**
   * For each URL, whether its host or one of the host's parents is on the cached config's blocklist.
   * One that is no text is not: it can't keep the others from being checked (step 98f2).
   */
  async blocked(urls: readonly string[]): Promise<boolean[]> {
    const list = await this.readBlocklist();
    return urls.map((url) => typeof url === 'string' && list.blocksUrl(url));
  }

  /** Reads the blocklist again (the config worker kept a new copy); answers how many hashes it has. */
  async reloadConfig(): Promise<number> {
    this.blocklist = null;
    return (await this.readBlocklist()).size;
  }

  private readBlocklist(): Promise<Blocklist> {
    if (this.blocklist === null) {
      const read = this.db()
        .then((db) => getValue<unknown>(db, STORE.kv, CONFIG_KEY))
        .then(cachedBlocklist);
      this.blocklist = read;
      // A failed read is tried again on the next call.
      read.catch(() => {
        if (this.blocklist === read) this.blocklist = null;
      });
    }
    return this.blocklist;
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = this.options.openDb();
      // A failed open is retried on the next call.
      this.dbPromise.catch(() => {
        this.dbPromise = null;
      });
    }
    return this.dbPromise;
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) await this.reload();
  }

  async status(): Promise<QueryStatus> {
    await this.ensureLoaded();
    return {
      sources: this.sources.map((s) => ({ ...s, counts: { ...s.counts } })),
      segments: this.segments.map((s) => ({ src: s.src, kind: s.kind, gen: s.gen, count: s.count })),
      stale: this.stale.slice(),
    };
  }

  /** Re-reads sources and search segments. Concurrent calls share one load. */
  async reload(): Promise<QueryStatus> {
    if (!this.loading) {
      this.loading = this.load().then(
        () => {
          this.loading = null;
        },
        (error: unknown) => {
          this.loading = null;
          throw error;
        },
      );
    }
    await this.loading;
    return this.status();
  }

  private async load(): Promise<void> {
    const db = await this.db();
    // First, so that an edit of the offsets or mappings made while this load runs is ordered after it.
    const offsetSeq = this.offsetSeq;
    const offsets = readEpgOffsets(db);
    const overrides = readEpgOverrides(db);
    const favourites = this.storedViewer().then((viewer) => readFavouriteKeys(db, viewer));
    const changes = readChannelChanges(db);
    const parental = readParental(db);
    const kids = this.storedViewer().then((viewer) => (viewer === MAIN_VIEWER ? null : storedProfileDoc(db).then((doc) => kidsLocksOf(doc, viewer))));
    const sources = (await getSources(db)).sort((a, b) => (a.src < b.src ? -1 : a.src > b.src ? 1 : 0));
    const keys: { src: string; gen: number; kind: ContentKind }[] = [];
    for (const s of sources) if (s.gen > 0) for (const kind of CONTENT_KINDS) if ((s.counts[kind] ?? 0) > 0) keys.push({ src: s.src, gen: s.gen, kind });
    const data = await readIndexes(db, keys);
    const cats = await Promise.all(keys.map((k) => readCategories(db, k.src, k.gen, k.kind)));
    const segments: SearchSegment[] = [];
    const stale: QueryStatus['stale'] = [];
    keys.forEach((k, i) => {
      const d = data[i];
      if (!d) {
        stale.push({ ...k, reason: 'missing' });
        return;
      }
      try {
        segments.push(new SearchSegment(d));
      } catch (error) {
        stale.push({ ...k, reason: error instanceof Error ? error.message : String(error) });
      }
    });
    const epg = await this.loadEpg(db);
    this.setOffsets(await offsets, await overrides, offsetSeq);
    this.setFavouriteKeys(await favourites, offsetSeq);
    this.setChannelChanges(await changes, offsetSeq);
    this.setParental(await parental, offsetSeq);
    this.setKids(await kids, offsetSeq);
    this.loadedCategories = keys.map((k, i) => ({ src: k.src, kind: k.kind, infos: cats[i] ?? [] }));
    this.lockView = null;
    this.sources = sources;
    this.segments = segments;
    this.stale = stale;
    this.marks = null;
    this.view = null;
    this.epgLinks = epg.links;
    // (A guide never read has generation 0, which holds nothing.)
    this.epgActive = epg.metas.map((m) => ({ epgSrc: m.epgSrc, gen: m.gen }));
    this.version += 1;
    this.unmatchedIndexes = new Map();
    this.declaredLists = new Map();
    this.loaded = true;
    // Chunks of replaced generations are never asked for again; drop them.
    const live = new Set(sources.map((s) => `${s.src}|${s.gen}|`));
    for (const id of [...this.cache.keys()]) if (!live.has(id.slice(0, id.indexOf('|', id.indexOf('|') + 1) + 1))) this.cache.delete(id);
  }

  /** The active guides in priority order, and which guide channel each live channel takes. */
  private async loadEpg(db: IDBDatabase): Promise<{ metas: EpgMeta[]; links: Map<ContentKey, EpgLink> }> {
    const metas = (await getEpgMetas(db)).sort((a, b) => a.rank - b.rank || (a.epgSrc < b.epgSrc ? -1 : a.epgSrc > b.epgSrc ? 1 : 0));
    const active = metas.filter((m) => m.gen > 0);
    const tables = await readEpgChannels(
      db,
      active.map((m) => ({ epgSrc: m.epgSrc, gen: m.gen })),
    );
    const guides: { epgSrc: string; matches: StoredEpgMatch[] }[] = [];
    const shifts = new Map<string, number>();
    active.forEach((m, i) => {
      const table = tables[i];
      if (!table) return;
      for (const x of table.matches) shifts.set(`${m.epgSrc}|${x.key}`, x.shift);
      guides.push({ epgSrc: m.epgSrc, matches: table.matches });
    });
    const gens = new Map<string, number>();
    for (const m of active) gens.set(m.epgSrc, m.gen);
    const links = new Map<ContentKey, EpgLink>();
    combineEpgMatches(guides).forEach((m, key) => {
      links.set(key, { epgSrc: m.epgSrc, gen: gens.get(m.epgSrc) ?? 0, channel: m.channel, method: m.method, shift: shifts.get(`${m.epgSrc}|${key}`) ?? 0 });
    });
    return { metas, links };
  }

  /** Takes the offsets and mappings read or written at `seq`, unless ones from a later edit are held already. */
  /** The favourites search boosts, read at edit number `seq` (an older read than the held one is dropped). */
  private setFavouriteKeys(keys: ContentKey[], seq: number): void {
    if (seq < this.favouritesFrom) return;
    this.favouritesFrom = seq;
    this.favourites = keys;
    this.marks = null;
  }

  /** The changed channels and the switch, read or written at edit number `seq` (an older read than the held one is dropped). */
  private setChannelChanges(changes: { edits: ChannelEdit[]; clean: boolean }, seq: number): void {
    if (seq < this.channelsFrom) return;
    this.channelsFrom = seq;
    this.channelEdits = changes.edits;
    this.cleanNames = changes.clean;
    this.dropLocks();
  }

  /** The parental part read or written at edit number `seq` (an older read than the held one is dropped). */
  private setParental(state: ParentalState, seq: number): void {
    if (seq < this.parentalFrom) return;
    this.parentalFrom = seq;
    this.parental = state;
    this.dropLocks();
  }

  /** The watching viewer's allow-list (step 81b2; `null`: an adult), read or written at edit number `seq` (an older read than the held one is dropped). */
  private setKids(kids: KidsLocks | null, seq: number): void {
    if (seq < this.kidsFrom) return;
    this.kidsFrom = seq;
    this.kids = kids;
    this.dropLocks();
  }

  /**
   * The changed channels, the locks or the session changed: the views built from them go, and the
   * lists of channels without a guide (outside a load, the caller bumps `version`: their rows may differ).
   */
  private dropLocks(): void {
    this.view = null;
    this.lockView = null;
    this.unmatchedIndexes = new Map();
  }

  /** The view of the changed channels over the loaded segments (the locked channels hidden while the session is locked, and from a kids viewer always). */
  private channelView(): ChannelView {
    if (this.view === null) this.view = new ChannelView(this.segments, this.channelEdits, this.cleanNames, !this.unlocked || this.kids !== null);
    return this.view;
  }

  /** The locks over the loaded catalogs, a kids viewer's its allow-list. */
  private locks(): LockView {
    if (this.lockView === null) this.lockView = new LockView(this.loadedCategories, this.parental, this.channelEdits, this.kids);
    return this.lockView;
  }

  /** The locks while the session is locked, or a kids viewer watches (step 81b2: the PIN opens nothing of its); `null` otherwise (nothing is kept back). */
  private gate(): LockView | null {
    return this.unlocked && this.kids === null ? null : this.locks();
  }

  private setUnlocked(on: boolean): void {
    if (this.unlocked === on) return;
    this.unlocked = on;
    this.dropLocks();
    this.version += 1;
  }

  /** Unlocks the session with `pin` (step 38) when `checkPin` says it is the PIN. */
  async unlock(pin: string): Promise<UnlockAnswer> {
    const answer = await this.checkPin(pin);
    if (answer.result === 'ok') this.setUnlocked(true);
    return answer;
  }

  /**
   * Whether `pin` is the PIN (step 38c: Settings' "Parental control", "Unlock channel"), checked
   * against the profile's PIN as stored now, the session left as it is. After `UNLOCK_TRIES`
   * wrong ones in a row (here and in `unlock` alike) it answers `wait` for `UNLOCK_WAIT_MS`
   * without checking. With no PIN set, `no-pin`. The count and the wait go on after a new start
   * (step 98f2): a wrong one is written before it is answered.
   */
  async checkPin(pin: string): Promise<UnlockAnswer> {
    await this.ensureLoaded();
    const { tries } = this;
    await tries.load();
    const held = (await readParental(await this.db())).pin;
    // (From here to the count nothing waits: PINs given together are checked one after the other.)
    const now = this.clock();
    const waitMs = tries.left(now);
    if (waitMs > 0) return { result: 'wait', waitMs };
    if (held === null) return { result: 'no-pin', waitMs: 0 };
    // (Anything but the PIN hashes to another value: no check of its form first.)
    if (pinHash(held.salt, pin) !== held.hash) return (await tries.wrong(now)) ? { result: 'wait', waitMs: UNLOCK_WAIT_MS } : { result: 'wrong', waitMs: 0 };
    await tries.clear();
    return { result: 'ok', waitMs: 0 };
  }

  /** Locks the session again (step 38: the app hidden, or "Lock again"). */
  relock(): Promise<void> {
    this.setUnlocked(false);
    return Promise.resolve();
  }

  /** Whether the profile has a PIN now, whether this session is unlocked, and the kinds with something locked (step 38). */
  async lockState(): Promise<LockState> {
    await this.ensureLoaded();
    const pin = (await readParental(await this.db())).pin !== null;
    return { pin, unlocked: this.unlocked, kinds: this.locks().kinds.slice(), kids: this.kids !== null };
  }

  /**
   * Keeps `pin` as the PIN (step 38): a new salt and its hash in the profile; a wait after wrong
   * PINs ends with it (step 38c: the old PIN or a login was just given). Resolves `false` for one
   * that isn't four digits, or when the profile can't be written (from a newer app version).
   *
   * From a kids viewer's session it is refused, as every edit of Settings is, unless `proven`: the
   * start's "Forgot your PIN?" (step 96u3), where the stored viewer may be a kids one and the login
   * check has just proved an adult. Only that check's match may say so.
   */
  async setPin(pin: string, proven?: boolean): Promise<boolean> {
    if (!isPin(pin)) return false;
    const salt = toBase64Url((this.options.random ?? randomBytes)(16));
    const ok = await this.editProfile({ kind: 'parental', change: { op: 'pin', salt, hash: pinHash(salt, pin) } }, proven);
    if (ok) {
      await this.tries.load();
      await this.tries.clear();
    }
    return ok;
  }

  private setOffsets(offsets: Record<string, number>, overrides: readonly EpgOverride[], seq: number): void {
    if (seq < this.offsetsFrom) return;
    this.offsetsFrom = seq;
    this.epgOffsets = offsets;
    const none = new Set<ContentKey>();
    for (const o of overrides) if (o.channel === null) none.add(o.key);
    this.noGuide = none;
  }

  /** A link's whole shift in minutes: its channel's tvg-shift and its guide's time offset. */
  private shiftOf(link: EpgLink): number {
    // (Guide ids hold `:` or `~`: never a name an object inherits.)
    return Math.round(link.shift * 60) + (this.epgOffsets[link.epgSrc] ?? 0);
  }

  /**
   * The guides and sources as stored now (read fresh: a catalog refresh that found nothing new
   * may still have updated a source's `epgUrls` without a reload), and how many live channels
   * the loaded match tables give a guide.
   */
  async epgStatus(): Promise<EpgStatus> {
    await this.ensureLoaded();
    const db = await this.db();
    const sources = (await getSources(db)).sort((a, b) => (a.src < b.src ? -1 : a.src > b.src ? 1 : 0));
    const guides = (await getEpgMetas(db)).sort((a, b) => a.rank - b.rank || (a.epgSrc < b.epgSrc ? -1 : a.epgSrc > b.epgSrc ? 1 : 0));
    return { guides, matched: this.epgLinks.size, sources, mapping: epgMappingKey(await readEpgOverrides(db)) };
  }

  /**
   * The manual mapping picker's search (step 24d): the XMLTV channels the active guides declare
   * (or `req.epgSrc`'s alone) whose display names or id hold each word of `req.query`, normalized
   * as the matcher normalizes names, guide by guide in priority order. Rejects an `offset` that
   * isn't a whole number from 0, or a `limit` above `GUIDE_CHANNELS_MAX_ROWS`.
   */
  async guideChannels(req: GuideChannelsRequest): Promise<GuideChannelsPage> {
    const { offset, limit } = req;
    if (!(offset >= 0 && Math.floor(offset) === offset && limit >= 0 && limit <= GUIDE_CHANNELS_MAX_ROWS)) {
      throw new RangeError(`A page of a guide's channels is up to ${GUIDE_CHANNELS_MAX_ROWS} rows from a whole row number`);
    }
    await this.ensureLoaded();
    const version = this.version;
    const guides = this.epgActive.filter((g) => req.epgSrc === undefined || g.epgSrc === req.epgSrc);
    const lists = await Promise.all(guides.map((g) => this.declaredOf(g.epgSrc, g.gen)));
    const words = wordsOf(normalizeName(req.query));
    const rows: GuideChannel[] = [];
    let count = 0;
    lists.forEach((list, i) => {
      const epgSrc = guides[i]!.epgSrc;
      for (let c = 0; c < list.ids.length; c += 1) {
        const search = list.search[c]!;
        let found = true;
        for (let w = 0; w < words.length && found; w += 1) found = search.indexOf(words[w]!) !== -1;
        if (!found) continue;
        if (count >= offset && count < offset + limit) rows.push({ epgSrc, id: list.ids[c]!, name: list.names[c]! });
        count += 1;
      }
    });
    return { version, count, offset, rows };
  }

  /** Guide `epgSrc`'s declared channels in generation `gen`, read once per reload. */
  private declaredOf(epgSrc: string, gen: number): Promise<EpgDeclaredChannels> {
    const lists = this.declaredLists;
    const known = lists.get(epgSrc);
    if (known !== undefined) return known;
    const read = this.readDeclared(epgSrc, gen);
    lists.set(epgSrc, read);
    // A read that failed is tried again at the next ask.
    read.catch(() => lists.delete(epgSrc));
    return read;
  }

  /**
   * A generation's declared channels; for one read before step 24d, which has none stored, the
   * channels in use from its match table (the guide is read again with the next refresh).
   */
  private async readDeclared(epgSrc: string, gen: number): Promise<EpgDeclaredChannels> {
    const db = await this.db();
    const declared = await readEpgDeclared(db, epgSrc, gen);
    if (declared !== null) return declared;
    const [table] = await readEpgChannels(db, [{ epgSrc, gen }]);
    return epgDeclared(table ? table.channels.map((c) => ({ id: c.id, name: c.name, names: [c.name] })) : []);
  }

  /**
   * The live channels without a guide (step 24c): those of `req.sources`' active catalogs that
   * the combined match tables don't have, source by source in that order and, in each, category
   * by category as "All channels" lists them. Rejects an `offset` that isn't a whole number from
   * 0, or a `limit` above `UNMATCHED_MAX_ROWS`.
   */
  async unmatched(req: UnmatchedRequest): Promise<UnmatchedPage> {
    const { offset, limit } = req;
    if (!(offset >= 0 && Math.floor(offset) === offset && limit >= 0 && limit <= UNMATCHED_MAX_ROWS)) {
      throw new RangeError(`A page of channels without a guide is up to ${UNMATCHED_MAX_ROWS} rows from a whole row number`);
    }
    await this.ensureLoaded();
    const version = this.version;
    const lists = await Promise.all(req.sources.map((src) => this.unmatchedOf(src)));
    const keys: ChunkKey[] = [];
    const slots: number[] = [];
    // The list's first row of each source as it goes, and the whole count at the end.
    let count = 0;
    lists.forEach((list, i) => {
      const src = req.sources[i]!;
      const size = list.refs.length / 3;
      for (let row = Math.max(offset, count); row < Math.min(offset + limit, count + size); row += 1) {
        const at = (row - count) * 3;
        keys.push({ src, gen: list.gen, kind: 'live', catIdx: list.refs[at]!, chunk: list.refs[at + 1]! });
        slots.push(list.refs[at + 2]!);
      }
      count += size;
    });
    const view = this.channelView();
    const chunks = await this.readCached(keys);
    const rows: UnmatchedChannel[] = [];
    slots.forEach((slot, i) => {
      const item = chunks[i]?.[slot];
      // (An item's group is its category's name: the ingest files it under it. A hidden channel
      // stays, as in search; its name is the one shown.)
      if (item !== undefined) rows.push({ key: item.key, name: view.show(item).name, src: item.src, category: item.group });
    });
    return { version, count, offset, rows };
  }

  /** Source `src`'s live channels without a guide, walked once per reload (none with no catalog stored: generation 0 has no chunks). */
  private unmatchedOf(src: string): Promise<UnmatchedIndex> {
    const indexes = this.unmatchedIndexes;
    const known = indexes.get(src);
    if (known !== undefined) return known;
    const built = this.buildUnmatched(src, this.activeGen(src), this.epgLinks, this.gate());
    indexes.set(src, built);
    // A walk that failed is tried again at the next ask (until it settles, every ask shares it).
    built.catch(() => indexes.delete(src));
    return built;
  }

  /**
   * Walks generation `gen` of `src`'s live chunks for the channels `links` lacks. The chunks'
   * key order (category, then chunk) is the order "All channels" lists them: categories are
   * numbered as they first appear, and the live screen lists them by that number.
   */
  private async buildUnmatched(src: string, gen: number, links: ReadonlyMap<ContentKey, EpgLink>, gate: LockView | null): Promise<UnmatchedIndex> {
    const db = await this.db();
    const refs: number[] = [];
    await scanChunks(db, src, gen, 'live', (catIdx, chunk, items) => {
      items.forEach((item, slot) => {
        // (A locked channel, or one of a locked group, while the session is locked: left out, step 38.)
        if (!links.has(item.key) && (gate === null || !gate.itemLocked(item))) refs.push(catIdx, chunk, slot);
      });
    });
    return { gen, refs };
  }

  /**
   * Now and next for each live channel at `at` (default: now). Reads days `d - 1` to `d + 1` of
   * its guide channel, `d` being the UTC day at `at` minus its shift (the tvg-shift and the
   * guide's offset): a programme from the evening before can still be on air, and the next one
   * can start tomorrow.
   */
  async nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]> {
    await this.ensureLoaded();
    const nowMs = at ?? this.clock();
    const reads: EpgBucketKey[] = [];
    const plan = keys.map((key) => {
      const link = this.epgLinks.get(key);
      if (link === undefined || link.gen === 0) return null;
      const shift = this.shiftOf(link);
      const day = epgDay(Math.floor(nowMs / 60_000) - shift);
      const from = reads.length;
      for (let d = day - 1; d <= day + 1; d++) reads.push({ epgSrc: link.epgSrc, gen: link.gen, channel: link.channel, day: d });
      return { link, shift, from };
    });
    const buckets = reads.length === 0 ? [] : await readEpgBuckets(await this.db(), reads);
    return keys.map((key, i) => {
      const p = plan[i];
      if (p === null || p === undefined) return { key, epgSrc: null, channel: null, method: null, now: null, next: null };
      const found: EpgBucket[] = [];
      for (let j = p.from; j < p.from + 3; j++) {
        const b = buckets[j];
        if (b) found.push(b);
      }
      // Core takes hours: minutes / 60 * 60 rounds back to the same whole minutes.
      const nn = epgNowNext(found, nowMs, p.shift / 60);
      return { key, epgSrc: p.link.epgSrc, channel: p.link.channel, method: p.link.method, now: nn.now, next: nn.next };
    });
  }

  /**
   * The grid guide's rows: for each live channel, its programmes that overlap `[from, to)`, read
   * from the guide channel now/next uses (the stronger match, then the guide listed first) and
   * shifted by its tvg-shift and its guide's offset. Its buckets of the days the range covers in guide time are read,
   * and the day before: a programme from the evening before can still be on at `from`. Rejects
   * an ask of more than `GUIDE_MAX_READS` buckets.
   */
  async guide(req: GuideRequest): Promise<GuideRow[]> {
    await this.ensureLoaded();
    const reads: EpgBucketKey[] = [];
    const plan = req.keys.map((key) => {
      const link = this.epgLinks.get(key);
      if (link === undefined) return null;
      const shift = this.shiftOf(link);
      const first = epgDay(req.from - shift) - 1;
      const last = epgDay(req.to - 1 - shift);
      if (reads.length + (last - first + 1) > GUIDE_MAX_READS) throw new RangeError(`The guide was asked for more than ${GUIDE_MAX_READS} channel-days`);
      const at = reads.length;
      for (let d = first; d <= last; d++) reads.push({ epgSrc: link.epgSrc, gen: link.gen, channel: link.channel, day: d });
      return { link, shift, at, count: reads.length - at };
    });
    const buckets = await readEpgBuckets(await this.db(), reads);
    return req.keys.map((key, i) => {
      const p = plan[i];
      if (!p) return { key, epgSrc: null, start: [], end: [], title: [] };
      const found: EpgBucket[] = [];
      for (let j = p.at; j < p.at + p.count; j++) {
        const b = buckets[j];
        if (b) found.push(b);
      }
      return { key, epgSrc: p.link.epgSrc, ...epgSchedule(found, req.from, req.to, p.shift / 60) };
    });
  }

  /**
   * The programme details (step 24a): the whole programme of a live channel's guide channel (the
   * one its now/next and grid row come from) that starts at `start`, shifted by its tvg-shift and
   * its guide's offset, or
   * `null` (no guide matches the channel, or no programme starts then). One bucket is read: the
   * one of the start's day in guide time. Its end is the stored one (the grid cuts a programme
   * that runs into the next day's first one; the screen shows the grid's times).
   */
  async programme(req: ProgrammeRequest): Promise<EpgProgramme | null> {
    await this.ensureLoaded();
    const link = this.epgLinks.get(req.key);
    if (link === undefined) return null;
    const shift = this.shiftOf(link);
    const day = epgDay(req.start - shift);
    const [bucket] = await readEpgBuckets(await this.db(), [{ epgSrc: link.epgSrc, gen: link.gen, channel: link.channel, day }]);
    return bucket ? epgProgrammeAt(bucket, req.start, shift / 60) : null;
  }

  /**
   * Now/next for a focused live channel: its guide's when one matches it, otherwise its Xtream
   * panel's short EPG (cached 30 min). Rejects with the panel's error (`XtreamError`,
   * `NetworkError`), which isn't cached.
   */
  async shortEpg(req: ShortEpgRequest): Promise<ShortEpgNowNext> {
    const [stored] = await this.nowNext([req.key], req.at);
    const base = stored ?? { key: req.key, epgSrc: null, channel: null, method: null, now: null, next: null };
    if (base.epgSrc !== null) return { ...base, from: 'guide', cached: false };
    // Mapped to no guide by the user: the panel's guide isn't asked either.
    const target = this.panelEpg === null || this.noGuide.has(req.key) ? null : shortEpgTarget(req.url, req.source);
    if (target === null || this.panelEpg === null) return { ...base, from: 'none', cached: false };
    const answer = await this.panelEpg.programmes(req.key, target);
    const nn = shortEpgNowNext(answer.programmes, req.at ?? this.clock());
    return { ...base, now: nn.now, next: nn.next, from: 'panel', cached: answer.cached };
  }

  /**
   * How the account behind source `src` stands, for the player's error card (step 20a): its Xtream
   * panel's answer (`auth: false` when the panel refuses the login), or `null` when the source
   * isn't stored, has no panel (a plain playlist), or the worker has no network. Rejects with the
   * panel's other errors (`XtreamError`, `NetworkError`), which never hold the URL.
   */
  async account(src: string): Promise<AccountCheck | null> {
    const transport = this.options.transport;
    if (transport === undefined) return null;
    const record = await this.sourceRecord(src);
    const account = record === null ? null : sourceAccount(record);
    return account === null ? null : checkAccount(account, textTransport(transport));
  }

  /**
   * A movie's details (step 26c): its Xtream panel's `get_vod_info`, kept 24 h per movie; `null`
   * when its source isn't stored or has no panel (a plain playlist), its URL is no Xtream movie
   * URL, the panel doesn't know it, or the worker has no network. Rejects with the panel's other
   * errors (`XtreamError`, `NetworkError`), which never hold the URL and aren't kept.
   */
  async vodInfo(req: VodInfoRequest): Promise<XtreamVodInfo | null> {
    if (this.vodInfos === null) return null;
    const record = await this.sourceRecord(req.src);
    const target = record === null ? null : vodInfoTarget(req.url, sourceAccount(record));
    return target === null ? null : this.vodInfos.info(req.key, target);
  }

  /**
   * A show's seasons and episodes (step 27b): its Xtream panel's `get_series_info`, kept 24 h per
   * show; `null` when its source isn't stored or has no panel, its key is no Xtream show's of
   * that source, the panel doesn't know it, or the worker has no network. Rejects with the
   * panel's other errors (`XtreamError`, `NetworkError`), which never hold the URL and aren't kept.
   */
  async seriesInfo(req: SeriesInfoRequest): Promise<XtreamSeriesInfo | null> {
    if (this.seriesInfos === null) return null;
    const record = await this.sourceRecord(req.src);
    const target = record === null ? null : seriesInfoTarget(req.src, req.key, sourceAccount(record));
    return target === null ? null : this.seriesInfos.info(req.src, req.key, target);
  }

  /**
   * The newest items of `req.kind` across `req.sources` ("Recently added", step 26e), newest first:
   * the lists each active generation keeps from its ingest, merged. A source named twice counts
   * once. Rejects a `limit` that isn't a whole number from 0 to `RECENT_MAX`.
   */
  async recent(req: RecentRequest): Promise<RecentItem[]> {
    const limit = req.limit ?? RECENT_MAX;
    if (!(limit >= 0 && limit <= RECENT_MAX && Math.floor(limit) === limit)) {
      throw new RangeError(`"Recently added" gives up to ${RECENT_MAX} items`);
    }
    await this.ensureLoaded();
    const keys: { src: string; gen: number; kind: ContentKind }[] = [];
    const asked: string[] = [];
    for (const src of req.sources) {
      if (asked.indexOf(src) !== -1) continue;
      asked.push(src);
      // (A source with no catalog has generation 0, which holds nothing.)
      keys.push({ src, gen: this.activeGen(src), kind: req.kind });
    }
    const lists = await readRecent(await this.db(), keys);
    const gate = this.gate();
    return mergeRecent(gate === null ? lists : lists.map((list) => (list === null ? null : list.filter((r) => !gate.itemLocked(r.item)))), limit);
  }

  /**
   * The catalog items of `req.keys` ("Continue watching", step 27d), in the order asked: the
   * first `limit` found among `req.sources`' active generations, of `req.kind`. A key is found in
   * its source's loaded segment (the key map compares hashes), then its chunk is read (one
   * transaction for the chunks not cached) and the item's own key checked, so a hash that only
   * collides gives nothing. A key of a source not asked (a removed one), of another kind, of an
   * item the catalog no longer holds, or a show's episode (no catalog item) finds nothing. Rejects
   * a `limit` that isn't a whole number from 0 to `KEY_ITEMS_MAX`.
   */
  async itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    const limit = req.limit;
    if (!(limit >= 0 && limit <= KEY_ITEMS_MAX && Math.floor(limit) === limit)) {
      throw new RangeError(`A key lookup gives up to ${KEY_ITEMS_MAX} items`);
    }
    await this.ensureLoaded();
    const gate = this.gate();
    const refs: ItemRef[] = [];
    const found: ContentKey[] = [];
    for (const key of req.keys) {
      if (found.length === limit) break;
      if (req.sources.indexOf(keySource(key)) === -1 || found.indexOf(key) !== -1) continue;
      const ref = this.refOfKey(key, req.kind);
      // (A locked one takes no place among the first `limit`: `items` would give it as `null`.)
      if (ref === null || (gate !== null && gate.keyLocked(ref.src, ref.kind, ref.catIdx, key))) continue;
      refs.push(ref);
      found.push(key);
    }
    const items = await this.items(refs);
    const out: CatalogItem[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item !== null && item !== undefined && item.key === found[i]) out.push(item);
    }
    return out;
  }

  /** Where `key` is stored: found in its source's loaded segment of `kind` by its hash (`null`: not there). */
  private refOfKey(key: ContentKey, kind: ContentKind): ItemRef | null {
    const src = keySource(key);
    const segment = this.segments.find((s) => s.src === src && s.kind === kind);
    const at = segment === undefined ? -1 : segment.indexOfKey(key);
    if (at === -1) return null;
    const stored = segment!.chunkOf(at);
    return { src, kind, gen: segment!.gen, catIdx: stored.catIdx, chunk: stored.chunk, slot: stored.slot };
  }

  /**
   * The channel the user numbered `req.number` (step 36a2: number entry's lookup), in one of
   * `req.sources`, as `itemsByKey` finds it: `null` when none has that number, or its channel is
   * gone from the catalog.
   */
  async numbered(req: NumberRequest): Promise<NumberedChannel | null> {
    await this.ensureLoaded();
    const edit = this.channelView().numbered(req.number);
    if (edit === undefined || req.sources.indexOf(edit.src) === -1) return null;
    const ref = this.refOfKey(edit.key, 'live');
    if (ref === null) return null;
    const item = (await this.items([ref]))[0];
    // (Gone with an old generation; or a key's hash that only collides finds another channel.)
    return !item || item.key !== edit.key ? null : { ...ref, item, hidden: edit.hidden === true };
  }

  /**
   * Where live channel `req.key` is stored now, and its item (step 68b1: a reminder's Watch plays
   * it from its group, as a search hit): `null` when no catalog holds it (its source removed, or
   * the channel gone), or it is locked now (`items` gives `null` for a locked one).
   */
  async located(req: LocateRequest): Promise<LocatedChannel | null> {
    await this.ensureLoaded();
    const ref = this.refOfKey(req.key, 'live');
    if (ref === null) return null;
    const item = (await this.items([ref]))[0];
    // (Gone with an old generation; or a key's hash that only collides finds another channel.)
    return !item || item.key !== req.key ? null : { ...ref, item };
  }

  /**
   * The guide scan's matches on live channels (step 68c). Each guide channel's matches go to the
   * live channels it feeds now (the links: one guide per channel, as the grid and now/next take
   * it), only when the link's generation is the one scanned (a refresh between the two workers
   * leaves that guide out until both have it), moved by the channel's tvg-shift and its guide's
   * offset. Left out: a programme ended by `at`, a channel gone from the catalog, and a locked one
   * (as `itemsByKey` leaves them out). Per scan, by start then key, the `PROGRAMME_MATCHES_MAX`
   * soonest. One pass over the links per call, and none when nothing matched.
   */
  async programmeMatches(req: ProgrammeMatchesRequest): Promise<ProgrammeMatches[]> {
    await this.ensureLoaded();
    const at = Math.floor((req.at ?? this.clock()) / 60_000);
    // Per guide channel found, the live ones it feeds now (a guide scanned in another generation is
    // left out below, when the answers are made).
    const fed = new Map<string, Map<string, { key: ContentKey; shift: number }[]>>();
    const loaded = (g: GuideScanFound): boolean => this.epgActive.some((a) => a.epgSrc === g.epgSrc && a.gen === g.gen);
    for (const scan of req.scans) {
      for (const g of scan.guides) {
        const channels = fed.get(g.epgSrc) ?? new Map<string, { key: ContentKey; shift: number }[]>();
        fed.set(g.epgSrc, channels);
        for (const m of g.matches) if (!channels.has(m.channel)) channels.set(m.channel, []);
      }
    }
    const gate = this.gate();
    // (A link's generation is its guide's loaded one.)
    this.epgLinks.forEach((link, key) => {
      const feeds = fed.get(link.epgSrc)?.get(link.channel);
      if (feeds === undefined) return;
      const ref = this.refOfKey(key, 'live');
      if (ref === null || (gate !== null && gate.keyLocked(ref.src, ref.kind, ref.catIdx, key))) return;
      feeds.push({ key, shift: this.shiftOf(link) });
    });
    return req.scans.map((scan) => {
      const matches: ProgrammeMatch[] = [];
      let capped = false;
      for (const g of scan.guides) {
        if (!loaded(g)) continue;
        if (g.capped) capped = true;
        const channels = fed.get(g.epgSrc)!;
        for (const m of g.matches) {
          for (const live of channels.get(m.channel)!) {
            const end = m.end + live.shift;
            if (end > at) matches.push({ key: live.key, start: m.start + live.shift, end, title: m.title });
          }
        }
      }
      // (A channel has one programme per start: a total order, which Chromium 68's unstable sort keeps.)
      matches.sort((a, b) => a.start - b.start || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      if (matches.length > PROGRAMME_MATCHES_MAX) {
        matches.length = PROGRAMME_MATCHES_MAX;
        capped = true;
      }
      return { matches, capped };
    });
  }

  /** The profile's record of source `src` (`null`: no profile, or no such source). */
  private async sourceRecord(src: string): Promise<StoredSource | null> {
    const profile = await this.profile();
    const sources = profile === null ? null : (profile.doc as { sources?: unknown }).sources;
    const records: StoredSource[] = Array.isArray(sources) ? (sources as StoredSource[]) : [];
    for (const record of records) if (record.id === src) return record;
    return null;
  }

  /**
   * The profile as the viewer watching sees it (step 81b1, `asViewer`: that viewer's favourites,
   * lists, places, shows and channels as the profile's own), upgraded in place first if an older
   * app version wrote it; `null` when there is none yet (a fresh install, or a webOS wipe). A
   * document from a newer app version comes back as it is, with `newer` set. A kids viewer gets
   * only the lists its allow-list names (step 81e1: its rail's chips and the star's panel); its
   * edits go by list id to its view as stored, so the others stay. Its view says `kids` (step
   * 81e2: main hides Settings' doors with no wait for the catalogs, as `lockState` would make it).
   * Beside it, this TV's own answers as stored (`tv`, tv-answers.ts).
   */
  async profile(): Promise<LoadedProfile | null> {
    const db = await this.db();
    const loaded = await loadProfile(db, { now: this.clock() });
    if (loaded === null) return loaded;
    const tv = (loaded.tv = await getValue<unknown>(db, STORE.kv, TV_ANSWERS_KEY));
    if (loaded.newer) return loaded;
    const viewer = await this.storedViewer();
    const view = asViewer(loaded.doc as ProfileDoc, viewer);
    if (view === null || view === loaded.doc) return loaded;
    const allow = kidsAllowOf(loaded.doc, viewer);
    const lists = view.favouriteLists;
    if (allow === null) return { doc: view, newer: false, migratedFrom: loaded.migratedFrom, tv };
    if (lists !== undefined) view.favouriteLists = lists.filter((list) => allow.lists.indexOf(list.id) !== -1);
    return { doc: view, newer: false, migratedFrom: loaded.migratedFrom, kids: true, tv };
  }

  /** The `kv` record of who's watching, read once (no record, or not a viewer's id: the main viewer). */
  private storedViewer(): Promise<string> {
    if (this.viewerRead === null) {
      const read = this.db()
        .then((db) => getValue<unknown>(db, STORE.kv, VIEWER_KEY))
        .then((id) => (isViewerId(id) ? id : MAIN_VIEWER));
      this.viewerRead = read;
      // A failed read is tried again on the next call.
      read.catch(() => {
        if (this.viewerRead === read) this.viewerRead = null;
      });
    }
    return this.viewerRead;
  }

  /** Who's watching (step 81b1): the viewer chosen on this TV, or the main viewer when that one is gone (removed by sync, or a restore). */
  async viewer(): Promise<string> {
    const id = await this.storedViewer();
    if (id === MAIN_VIEWER) return id;
    const doc = await storedProfileDoc(await this.db());
    return viewersOf(doc).some((v) => v.id === id) ? id : MAIN_VIEWER;
  }

  /**
   * Makes viewer `id` the one watching on this TV (step 81b1; 81c's picker): kept in `kv`, so
   * `profile()` and every edit after it are that viewer's, and so are the favourites search boosts
   * and, for a kids viewer, the locks (step 81b2: its allow-list; a switch to one locks the session
   * again). Leaving a kids viewer for an adult needs `pin` while a PIN is set (`checkPin`'s check,
   * its wrong tries and wait shared); a kids viewer is free.
   *
   * Each call is a start's (the picker), so with a kids viewer in the household every adult needs
   * the PIN, the one already watching too (step 96u, `asksAtStart`); not when `chosen` says an
   * adult's session has just started the app again by itself, nor while nothing on the TV can play
   * (step 96u3, `playable`: the app installed again and its sources back without their logins),
   * so a parent who forgot the PIN can give a login, then a new PIN. The viewer already watching is kept
   * without a write: a TV with no storage left still starts.
   */
  async setViewer(id: string, pin?: string, chosen?: boolean): Promise<ViewerAnswer> {
    if (!isViewerId(id)) return { result: 'no-viewer', waitMs: 0 };
    const db = await this.db();
    const doc = await storedProfileDoc(db);
    const viewers = viewersOf(doc);
    const to = viewers.find((v) => v.id === id);
    if (to === undefined) return { result: 'no-viewer', waitMs: 0 };
    const current = await this.storedViewer();
    const from = viewers.find((v) => v.id === current);
    if (to.kind !== 'kids' && ((from !== undefined && from.kind === 'kids' && parentalOf(doc).pin !== null) || (chosen !== true && asksAtStart(doc) && (await this.playable(db, doc))))) {
      const held = await this.held(pin);
      if (held !== null) return held;
    }
    if (id === current) return { result: 'ok', waitMs: 0 };
    // (The number and the viewer change together: an edit that started earlier, for the viewer
    // before, has a lower number, so its favourites never replace this viewer's.)
    const seq = ++this.offsetSeq;
    this.viewerRead = Promise.resolve(id);
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(id, VIEWER_KEY);
      });
    } catch (error) {
      this.viewerRead = null;
      throw error;
    }
    this.setFavouriteKeys(favouriteKeysOf((doc === null ? null : asViewer(doc as ProfileDoc, id)) ?? doc), seq);
    const kids = kidsLocksOf(doc, id);
    if (kids !== null) this.setUnlocked(false);
    this.setKids(kids, seq);
    this.version += 1;
    return { result: 'ok', waitMs: 0 };
  }

  /**
   * A new adult viewer from the start's picker (RELAY step 96v, "+ Add"), where the stored viewer
   * may be a kids one: with a PIN and a kids viewer in the household it needs `pin` (`checkPin`'s
   * check, its wrong tries and wait shared), so a child can't make itself an adult. `no-viewer`:
   * refused, as Settings' own add is (a TV with every viewer it keeps), or not written.
   */
  async addViewer(id: string, name: string | null, colour: number, pin?: string): Promise<ViewerAnswer> {
    const doc = await storedProfileDoc(await this.db());
    if (parentalOf(doc).pin !== null && viewersOf(doc).some((v) => v.kind === 'kids')) {
      const held = await this.held(pin);
      if (held !== null) return held;
    }
    return { result: (await this.editProfile({ kind: 'viewer', change: { op: 'add', id, name, colour } }, true)) ? 'ok' : 'no-viewer', waitMs: 0 };
  }

  /** What `pin` leaves of an act that needs it: `pin` while there is none, `checkPin`'s `wrong` or `wait`, or `null`: go on. */
  private async held(pin: string | undefined): Promise<ViewerAnswer | null> {
    if (pin === undefined) return { result: 'pin', waitMs: 0 };
    const answer = await this.checkPin(pin);
    // (`no-pin`: the PIN went since the read, so nothing holds it.)
    return answer.result === 'wrong' || answer.result === 'wait' ? { result: answer.result, waitMs: answer.waitMs } : null;
  }

  /** Whether a source of `doc` could play (step 96u3): it has its login or its link (a phone's file has neither), or a catalog is stored. */
  private async playable(db: IDBDatabase, doc: unknown): Promise<boolean> {
    const { sources } = doc as { sources?: unknown };
    if (Array.isArray(sources) && (sources as { account?: unknown; url?: unknown }[]).some((s) => (s.account ?? s.url ?? null) !== null)) return true;
    return (await getSources(db)).some((meta) => meta.gen > 0);
  }

  /**
   * Applies `edit` to the profile in one read-modify-write transaction, creating the profile when
   * there is none (onboarding's first answer does). Resolves `false` when nothing changed, or when
   * the stored profile is from a newer app version (never written over). The guides' time offsets
   * the written document holds are applied at once (step 24b): the next read has them; so is a
   * mapping to no guide (step 24d) in the short EPG. Other mappings need the guides read again.
   *
   * The edit is the viewer watching's (step 81b1): applied to its view (`asViewer`), within its
   * caps (`viewerCaps`: viewers 2 to 5 keep less), and put back (`fromViewer`). A viewer gone since
   * it was chosen edits the main viewer's. A `viewer` edit (step 81d1: the viewers themselves)
   * applies to the document as stored (`applyViewerChange`, with the viewer watching). `proven`:
   * `setPin`'s and `addViewer`'s, never an RPC caller's own.
   */
  async editProfile(edit: ProfileEdit, proven?: boolean): Promise<boolean> {
    const db = await this.db();
    const viewer = await this.storedViewer();
    /** The view as written: the viewer's own fields its, the rest shared. */
    let written: ProfileDoc | null = null;
    /** The viewer it was, and the document as stored. */
    let writer = MAIN_VIEWER;
    let saved: ProfileDoc | null = null;
    const seq = ++this.offsetSeq;
    const wrote = await updateProfile(
      db,
      (doc) => {
        // A kids viewer edits only what is its own (step 81e1): Settings, the locks and the viewers are an adult's.
        const allow = kidsAllowOf(doc, viewer);
        if (allow !== null && proven !== true && KIDS_EDITS.indexOf(edit.kind) === -1) return null;
        // A change to the viewers themselves (step 81d1) is the stored document's, never a view's.
        if (edit.kind === 'viewer') {
          const viewers = applyViewerChange(doc, edit.change, viewer);
          saved = viewers === null ? null : { ...doc, viewers };
          written = saved;
          return saved;
        }
        const view = asViewer(doc, viewer);
        const id = view === null ? MAIN_VIEWER : viewer;
        written = applyProfileEdit(view ?? doc, edit, viewerCaps(id));
        writer = id;
        // (Nothing changed: nothing is written. `fromViewer` always makes a new document.)
        saved = written === null ? null : fromViewer(written, id);
        // A list a kids viewer makes joins its allow-list (step 81e1).
        if (saved !== null && allow !== null && view !== null) {
          const viewers = allowNewLists(saved, id, view.favouriteLists ?? [], (written as ProfileDoc).favouriteLists ?? []);
          if (viewers !== null) saved = { ...saved, viewers };
        }
        return saved;
      },
      { create: true, now: this.clock() },
    );
    if (wrote) {
      if (edit.kind === 'parental') this.setParental(parentalOf(written), seq);
      this.setOffsets(epgOffsetsOf(written), epgOverridesOf(written), seq);
      // The search boost follows the favourites at once (step 35a), the view the changed channels (step 36a2).
      if (edit.kind === 'favourite') this.setFavouriteKeys(favouriteKeysOf(written), seq);
      if (edit.kind === 'channel' || edit.kind === 'cleanNames') this.setChannelChanges({ edits: channelEditsOf(written), clean: cleanNamesOn(written) }, seq);
      // (A channel locked or a group's lock changed: the channels without a guide may differ, step 38.)
      if (edit.kind === 'channel' || edit.kind === 'parental') this.version += 1;
      // A kids viewer sees its lists' items (step 81b2): its own favourites edit changes what.
      const kids = edit.kind === 'favourite' && writer !== MAIN_VIEWER ? kidsLocksOf(saved, writer) : null;
      if (kids !== null) {
        this.setKids(kids, seq);
        this.version += 1;
      }
    }
    return wrote;
  }

  private favouriteMarks(): FavouriteMarks {
    if (!this.marks) this.marks = favouriteMarks(this.segments, this.favourites);
    return this.marks;
  }

  async search(req: SearchRequest, ctx?: RpcContext): Promise<SearchResult> {
    await this.ensureLoaded();
    ctx?.token.throwIfCancelled();
    let segments = this.segments;
    let marks = this.favouriteMarks();
    let aliases: readonly (SearchAliases | null)[] = this.channelView().aliases;
    const gate = this.gate();
    let hide = gate === null ? undefined : segments.map((s) => gate.searchHide(s));
    if (req.sources) {
      const order = req.sources;
      const picked = segments.map((s, i) => ({ s, i, rank: order.indexOf(s.src) })).filter((x) => x.rank !== -1);
      picked.sort((a, b) => a.rank - b.rank || a.i - b.i);
      segments = picked.map((x) => x.s);
      marks = picked.map((x) => marks[x.i] ?? null);
      aliases = picked.map((x) => aliases[x.i] ?? null);
      const all = hide;
      if (all !== undefined) hide = picked.map((x) => all[x.i] ?? null);
    }
    return searchSegments(segments, req.query, { kinds: req.kinds, limit: req.limit, favourites: marks, aliases, hide, categories: req.categories });
  }

  private activeGen(src: string): number {
    const meta = this.sources.find((s) => s.src === src);
    return meta ? meta.gen : 0;
  }

  /** The categories of the active generation, the adult and locked ones marked (step 38); a live one with hidden channels has their places (`hidden`). */
  async categories(src: string, kind: ContentKind): Promise<CategoryInfo[]> {
    await this.ensureLoaded();
    const gen = this.activeGen(src);
    if (gen === 0) return [];
    // (The views of the same load as the generation read.)
    const view = kind === 'live' ? this.channelView() : null;
    const locks = this.locks();
    const infos = (await readCategories(await this.db(), src, gen, kind)) ?? [];
    return locks.mark(src, kind, view === null ? infos : view.categories(src, infos));
  }

  /**
   * One chunk of the active generation (`[]` if it doesn't exist, or its category is locked while
   * the session is: step 38); a live one without its hidden channels, the others shown.
   */
  async chunk(arg: { src: string; kind: ContentKind; catIdx: number; chunk: number }): Promise<CatalogItem[]> {
    await this.ensureLoaded();
    const gen = this.activeGen(arg.src);
    const gate = this.gate();
    if (gen === 0 || (gate !== null && gate.categoryLocked(arg.src, arg.kind, arg.catIdx))) return [];
    const view = arg.kind === 'live' ? this.channelView() : null;
    const [items] = await this.readCached([{ src: arg.src, gen, kind: arg.kind, catIdx: arg.catIdx, chunk: arg.chunk }]);
    if (!items) return [];
    return view === null ? items : view.chunk(arg.src, arg.catIdx, arg.chunk, items);
  }

  /**
   * The items at `refs` (`null` where the chunk or slot is gone, e.g. an old generation, or the item
   * is locked while the session is: step 38), live ones shown (hidden ones too).
   */
  async items(refs: ItemRef[]): Promise<(CatalogItem | null)[]> {
    await this.ensureLoaded();
    const view = this.channelView();
    const gate = this.gate();
    const chunks = await this.readCached(refs);
    return refs.map((r, i) => {
      const item = chunks[i]?.[r.slot];
      return item === undefined || (gate !== null && gate.itemLocked(item)) ? null : view.show(item);
    });
  }

  private async readCached(keys: readonly ChunkKey[]): Promise<(CatalogItem[] | null)[]> {
    const ids = keys.map(chunkId);
    // Everything this call answers with, so cache evictions during the call can't lose a chunk.
    const found = new Map<string, CatalogItem[] | null>();
    const missing: ChunkKey[] = [];
    const missingIds: string[] = [];
    ids.forEach((id, i) => {
      if (found.has(id)) return;
      const hit = this.cache.get(id);
      if (hit) {
        // Refresh its place in the LRU order.
        this.cache.delete(id);
        this.cache.set(id, hit);
        found.set(id, hit);
      } else {
        found.set(id, null);
        missing.push(keys[i]!);
        missingIds.push(id);
      }
    });
    if (missing.length > 0) {
      const read = await readChunks(await this.db(), missing);
      missingIds.forEach((id, i) => {
        const items = read[i] ?? null;
        found.set(id, items);
        if (items) this.remember(id, items);
      });
    }
    return ids.map((id) => found.get(id) ?? null);
  }

  private remember(id: string, items: CatalogItem[]): void {
    this.cache.set(id, items);
    while (this.cache.size > this.cacheSize) {
      const oldest = this.cache.keys().next().value as string;
      this.cache.delete(oldest);
    }
  }
}
