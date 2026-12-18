/**
 * The app's side of the data workers (architecture.md §1.2 and §1.4, RELAY step 8b):
 * - the **query worker** starts once and keeps running; every catalog read goes through it;
 * - an **ingest worker** starts for each refresh and is terminated when the refresh ends,
 *   which frees its whole heap. At app start a short-lived one runs `prune`, which clears what
 *   crashed or killed refreshes left behind;
 * - when a refresh swaps in a new generation (`swapped`), the query worker `reload`s;
 * - remote keys mark the UI busy: the running refresh pauses (`setBusy`) until the keys have
 *   been idle for `idleMs`;
 * - an **EPG worker** starts for each EPG refresh (step 9b). The guides come from the catalog
 *   sources (`epgGuides`), and `due` refreshes only those `epgRefreshDue` names (a guide matched
 *   with other manual mappings than the profile's is one: step 24d; the EPG worker reads the
 *   mappings from the profile itself). Catalog and EPG
 *   refreshes share one slot, so a low-tier TV never runs both at once; when a guide swaps in, the
 *   query worker reloads, and `nowNext` reads the store through it (`guide`, the grid guide's
 *   rows over a time range, too: step 23a);
 * - `focusChannel` is the short-EPG fallback (step 9c): once a live channel has kept the focus
 *   for `FOCUS_MS`, the query worker gives its now/next, from its guide or, when no guide matches
 *   it, from its Xtream panel's `get_short_epg` (kept 30 min per channel in the worker);
 * - `profile` and `editProfile` read and change the profile document through the query worker
 *   (step 13b: onboarding's answers and the sources);
 * - `categories` and `chunk` read a source's categories and one chunk of a category (step 14a:
 *   the live screen reads only the chunks of the rows around its window);
 * - `account` re-checks a source's Xtream account for the player's error card (step 20a);
 * - `vodInfo` reads a movie's details from its Xtream panel when they open (step 26c, kept 24 h in
 *   the query worker);
 * - `seriesInfo` reads a show's seasons and episodes from its Xtream panel when its details open
 *   (step 27b, kept 24 h in the query worker);
 * - `recent` gives the newest movies across the sources ("Recently added", step 26e), from the
 *   lists the ingest keeps;
 * - `itemsByKey` gives the catalog items of ContentKeys ("Continue watching", step 27d), and
 *   `located` one live channel's place and item (a reminder's Watch, step 68b1);
 * - `unlock`, `checkPin`, `relock`, `lockState` and `setPin` are parental control's (step 38): the query worker
 *   checks the PIN, keeps the session's unlock and serves nothing locked while it is locked;
 * - a **config worker** starts for each config refresh (`refreshConfig`, step 30b2): it answers
 *   the cached copy's policy first (`onCached`), then fetches `GET <api>/v1/config`, and ends.
 *   It runs beside the refresh slot (it reads and writes one small record). After each run, a
 *   running query worker reads the blocklist again (`reloadConfig`), and `blocked` asks it about
 *   URLs;
 * - a **pair worker** starts for each opening of the pairing screen (`pairing`, step 31c1) and
 *   ends when it closes: it holds the TV's secret key for the codes it shows, and opens the
 *   phone's payload. It runs beside the refresh slot (the add path's refresh takes the slot).
 *   An M3U file from the phone (step 31d2a) is fetched and opened there too: `PairSession.file`
 *   makes a `MessageChannel`, gives one port to the pair worker and the other, as a `FileFeed`,
 *   to the refresh (`RefreshOptions.file`), whose ingest worker pulls the plain frames from it.
 *   The add's load is cancelled before the pair worker ends (the pairing screen's `close`).
 * - a **backup worker** starts for each `prepareBackup` (step 32b), `uploadBackup` and
 *   `restoreBackup` (step 32c1) and ends when it answers: it keeps the backup code and the master
 *   key in IndexedDB (scrypt, seconds on a 2018 TV, runs there only when no master is kept for the
 *   secret), and sends or restores the profile through the backup API. It runs beside the refresh
 *   slot;
 * - a **telemetry worker** starts for each `sendTelemetry` (step 33b1) and ends when it answers: it
 *   keeps the install ID and the events not yet sent in `kv`, and posts them to the telemetry API.
 *   It runs beside the refresh slot.
 * - a **licence worker** starts for each licence run (`checkLicence`, step 72a) and ends when it
 *   answers: it keeps the TV's licence key, its token and its clock in `kv`, posts the check, and
 *   answers the state (the cached one first). It runs beside the refresh slot.
 * - a **companion worker** starts for each opening of the phone remote (`relay`, step 77c2a) and
 *   ends when it closes: it holds the relay's socket, the room key and the phone's session
 *   (packages/data/src/relay-service.ts), and tells the app of the link, a phone's hello, its
 *   requests and the room's end through `RelaySession.on`. Its `close` says bye to the phone and
 *   closes the socket; the worker ends `RELAY_CLOSE_GRACE_MS` later, once those have left. A
 *   worker that dies ends the session (`ended` with `failed`). It runs beside the refresh slot.
 * - the **helper listener** (step 79b3a) is another instance of the same bundle, which main starts
 *   after the start's first paint and after each "Allow" (`helperListener`, apps/tv/src/lazy/
 *   helper-link.ts): it reads the helpers record itself and ends at once on a TV with none;
 *   otherwise it sits at the TV's door on the relay and takes its helpers' sessions, until no phone
 *   is left or the door ends. Its `close` (`stopListening`) says bye to every helper; the worker
 *   ends `RELAY_CLOSE_GRACE_MS` later. It runs beside the refresh slot.
 * - the **extras worker** (step 62b) starts once and keeps running, like the query worker:
 *   `startExtras` (main.tsx calls it after the start's first paint) or the first `scanGuides`
 *   starts it. It reads the guide stores read-only (the guide scan; step 68c) beside the refresh
 *   slot, hears every busy change, and reads `epg_meta` itself at each scan, so it needs no news
 *   of a refresh. One that dies is reported and replaced by a fresh one at the next call.
 *   `guideMatches` (step 68c) chains its scan and the query worker's `programmeMatches`.
 * - **a full store** (step 39s1, storage-room.ts): a refresh makes its own room (the guides go;
 *   its ingest worker's `room` event makes the query worker reload). A profile save that fails for
 *   space deletes the guides in a short-lived ingest worker (`dropGuides`) and is tried once more.
 *   `storage` hears which writes failed for space and which went through (storage-state.ts).
 *
 * Workers come from factories, so tests serve the real services over message channels; the
 * app passes the `?worker` imports (`./workers.ts`).
 */

import type { CatalogItem, ContentKey, ContentKind, DeviceTier, EpgProgramme, SearchResult, XtreamSeriesInfo, XtreamVodInfo, ZoneOffset } from '@lablo/core';
import { panelZone } from '@lablo/core';
import type {
  AccountCheck,
  CancelToken,
  CategoryInfo,
  ConfigResult,
  ConfigRunRequest,
  DataClient,
  EpgCatalogSource,
  EpgNowNext,
  EpgProgress,
  EpgRefreshResult,
  EpgStatus,
  GuideChannelsPage,
  GuideChannelsRequest,
  GuideRequest,
  GuideRow,
  IngestClient,
  IngestJob,
  IngestProgress,
  IngestResult,
  IngestSource,
  ItemRef,
  KeyItemsRequest,
  LinkSource,
  LinkWithoutLogin,
  LoadedProfile,
  ProfileEdit,
  ProgrammeRequest,
  QueryStatus,
  RecentItem,
  RecentRequest,
  RefreshSource,
  RpcPort,
  SearchRequest,
  SeriesInfoRequest,
  ShortEpgNowNext,
  ShortEpgSource,
  SourceMeta,
  SourceProbe,
  StoredSource,
  UnmatchedPage,
  UnmatchedRequest,
  StoredGuide,
  VodInfoRequest,
} from '@lablo/data';
// The client entry only: the package index would pull every data module's polyfills into main.
import type {
  BackupCallRequest,
  BackupCodeRequest,
  BackupPrepareRequest,
  BackupPrepareResult,
  BackupRestoreResult,
  BackupStatus,
  BackupSwitchRequest,
  BackupSwitchResult,
  BackupUploadResult,
  FileFeed,
  PairFileFailure,
  PairOpenResult,
  PairPollResult,
  PairStatusResult,
  RelayAnswer,
  RelayCodeResult,
  RelayEndReason,
  RelayEvents,
  RelayField,
  RelayOpenResult,
  RelayTrustResult,
  HelperListItem,
  HelperListenResult,
  HelperListenerClient,
  HelperListenerEvents,
  RelayClient,
  DiagSendRequest,
  DiagSendResult,
  LockState,
  LocateRequest,
  LocatedChannel,
  NumberRequest,
  NumberedChannel,
  TelemetrySendRequest,
  UnlockAnswer,
  ViewerAnswer,
  TelemetrySendResult,
  TelemetryEraseResult,
  LicenceDataRequest,
  LicenceDataResult,
  LicenceEraseResult,
  ExtrasClient,
  GuideScanRequest,
  GuideScanResult,
  TvAnswerRequest,
  TvAnswers,
  LicenceLinkProgress,
  LicenceLinkRequest,
  LicenceLinkResult,
  LicencePaymentStartRequest,
  LicencePaymentStartResult,
  LicenceRemoveRequest,
  LicenceResult,
  LicenceRunRequest,
  LicenceSamsungRequest,
  LicenceSamsungResult,
  LicenceSeatsRequest,
  LicenceSeatsResult,
  ProgrammeMatch,
  SyncRunRequest,
  SyncRunResult,
} from '@lablo/data/client';
import {
  createBackupClient,
  createConfigClient,
  createDataClient,
  createEpgClient,
  createExtrasClient,
  createHelperListenerClient,
  createIngestClient,
  createLicenceClient,
  createPairClient,
  createRelayClient,
  createSyncClient,
  createTelemetryClient,
  epgGuides,
  epgRefreshDue,
  lacksLogin,
} from '@lablo/data/client';
import type { PairPurpose, PairStatus, Platform } from '@lablo/protocol';
import type { RelaySoundOp, RelayTvPlatform } from '@lablo/protocol/relay-frames';
import type { StorageItem, StorageWatch } from './storage-state';
import { isStorageError } from './storage-state';

/** What a source's stream and catch-up URLs need from its last login (`DataEngine.sourceFacts`). */
export interface SourceFacts {
  /** The account's `allowed_output_formats` (`null`: a playlist, or no login yet). */
  readonly outputFormats: readonly string[] | null;
  /** The panel's zone (`panelZone` of its `server_info`, ADR-010; UTC without one). */
  readonly zone: ZoneOffset;
}

/** The phone's file, ready to read: a feed for one refresh (`RefreshOptions.file`), or why not. */
export type PairFileFeedResult = { readonly ok: true; readonly feed: FileFeed } | { readonly ok: false; readonly failure: PairFileFailure };

/**
 * One opening of the pairing screen (step 31c1): its own pair worker, whose calls are
 * `PairService`'s (packages/data/src/pair-service.ts). `close` forgets the key and ends the
 * worker; calls after it reject.
 */
export interface PairSession {
  /** A new code; `check` for the PIN's login check (step 38c4). */
  open(base: string, purpose?: PairPurpose): Promise<PairOpenResult>;
  poll(): Promise<PairPollResult>;
  /** After `ready` with an M3U file (step 31d2a): its frames, fetched and opened in the pair worker. */
  file(): Promise<PairFileFeedResult>;
  /** The TV's category, with the platform `pairing` was given (step 83b). */
  status(status: PairStatus): Promise<PairStatusResult>;
  close(): void;
}

/** How long a closed relay session's worker lives on (step 77c2a): the bye and the socket's close leave first. */
export const RELAY_CLOSE_GRACE_MS = 1000;

/** Why a relay session ended: the room's reasons, or `failed` (its worker died). */
export type RelaySessionEnd = RelayEndReason | 'failed';

/** The companion worker's events as a relay session gives them: `ended` also when the worker dies. */
export type RelaySessionEvents = Omit<RelayEvents, 'ended'> & { readonly ended: { readonly why: RelaySessionEnd } };

/**
 * One opening of the phone remote (step 77c2a): its own companion worker, whose calls are
 * `RelayService`'s (packages/data/src/relay-service.ts). `close` sends a taken phone the bye, closes
 * the socket and ends the worker `RELAY_CLOSE_GRACE_MS` later; calls after it reject, and no event
 * comes after it. A worker that dies ends the session: `ended` with `failed`.
 */
export interface RelaySession {
  /** A new room (ending the one before it): its id, its end and T's public key (the QR's), or why not. `lang`: the TV's two letters; `sound`: the phone's sound buttons this TV takes (step 96x). */
  open(base: string, lang: string, sound?: readonly RelaySoundOp[]): Promise<RelayOpenResult>;
  /** A typed code for the room (step 78a2b): its second key registered with our API at `api` (an http(s) origin); each call a new code. */
  code(api: string): Promise<RelayCodeResult>;
  /** Takes the session whose `hello` came: false when it isn't waiting any more. */
  take(session: number): Promise<boolean>;
  /** Refuses the session whose `hello` came. */
  refuse(session: number): Promise<boolean>;
  /** Answers a `request` of the current session, once. */
  answer(body: RelayAnswer): Promise<boolean>;
  /** Tells a taken phone the focused field (step 78c). */
  field(field: RelayField): Promise<boolean>;
  /** "Allow" for the phone's `trust` request `n` (step 79a1): kept as a helper, and `trusted` sent with the TV's key and `tv`. */
  trust(n: number, tv: RelayTvPlatform): Promise<RelayTrustResult>;
  /** Hears the session's events until `close`. Returns an unsubscribe. */
  on<K extends keyof RelaySessionEvents>(name: K, listener: (value: RelaySessionEvents[K]) => void): () => void;
  /** Safe to repeat: a second close does nothing more. */
  close(): void;
}

/** The helper listener's events as main gets them (step 79b3a): `stopped` also when its worker dies. */
export type HelperListenerSessionEvents = Omit<HelperListenerEvents, 'stopped'> & { readonly stopped: { readonly why: RelaySessionEnd } };

/**
 * The helper listener (step 79b3a): a relay worker of its own while Lablo listens for its helper
 * phones, whose calls are `HelperListener`'s (packages/data/src/helper-listener.ts). `close` says
 * bye to every helper and ends the worker `RELAY_CLOSE_GRACE_MS` later; calls after it reject,
 * and no event comes after it. A worker that dies stops it: `stopped` with `failed`.
 */
export interface HelperListenerSession {
  /** Sits at the door when the record keeps a phone (`none`: no phone, no socket). `lang`: the TV's two letters. */
  listen(base: string, lang: string): Promise<HelperListenResult>;
  /** The helpers record changed: read again; false when no phone is left (the door closed). */
  helpersChanged(): Promise<boolean>;
  /** Answers request `body.re` of helper session `id`, once. */
  answer(id: number, body: RelayAnswer): Promise<boolean>;
  /** Hears the listener's events until `close`. Returns an unsubscribe. */
  on<K extends keyof HelperListenerSessionEvents>(name: K, listener: (value: HelperListenerSessionEvents[K]) => void): () => void;
  /** Safe to repeat: a second close does nothing more. */
  close(): void;
}

/** What the engine needs from a worker (a `Worker`, or a test double). */
export interface WorkerLike extends RpcPort {
  onerror: ((event: ErrorEvent) => void) | null;
  terminate(): void;
}

export interface DataEngineOptions {
  startQueryWorker: () => WorkerLike;
  startIngestWorker: () => WorkerLike;
  startEpgWorker: () => WorkerLike;
  startConfigWorker: () => WorkerLike;
  /** The pairing screen's worker (step 31c1); an engine without one can't pair. */
  startPairWorker?: () => WorkerLike;
  /** The backup's worker (step 32b); an engine without one can't back up. */
  startBackupWorker?: () => WorkerLike;
  /** Telemetry's worker (step 33b1); an engine without one sends no telemetry. */
  startTelemetryWorker?: () => WorkerLike;
  /** The extras worker (step 62b); an engine without one scans no guides. */
  startExtrasWorker?: () => WorkerLike;
  /** The licence worker (step 72a); an engine without one checks no licence. */
  startLicenceWorker?: () => WorkerLike;
  /** The phone remote's companion worker (step 77c2a); an engine without one opens no room. */
  startRelayWorker?: () => WorkerLike;
  /** The sync worker (step 80e1b), one per run (`syncNow`); an engine without one never syncs. */
  startSyncWorker?: () => WorkerLike;
  /** The clock `due` EPG refreshes are decided by (default `Date.now`). */
  now?: () => number;
  /** How long after the last remote key the UI counts as idle again (default 1000 ms). */
  idleMs?: number;
  /** Called when the busy flag changes. */
  onBusy?: (busy: boolean) => void;
  /**
   * Called after the profile may have changed (step 32c2: the backup's upload schedule): an
   * `editProfile` that changed it, and a catalog refresh that committed (a new source's record,
   * favourites matched again). A call too many costs an upload that finds nothing changed.
   */
  onProfileChanged?: () => void;
  /**
   * Called after each catalog refresh that resolves, and each EPG refresh that ran its worker
   * (step 33b2: telemetry's `ingest_done` and `epg_match`). A refused or failed refresh calls
   * nothing.
   */
  onRefreshed?: (done: RefreshDone) => void;
  /**
   * Called when a worker the engine started dies of an uncaught error (step 33c: telemetry's
   * `crash`), after its client has failed its calls. Only what the worker's `error` event says: its
   * message and position, and which worker.
   */
  onWorkerError?: (error: WorkerError) => void;
  /** Hears each catalog refresh, guide and profile save that failed for space or went through (step 39s1). */
  storage?: StorageWatch;
}

/** The engine's workers, as `onWorkerError` names them. */
export type WorkerName = 'query' | 'ingest' | 'epg' | 'config' | 'pair' | 'backup' | 'telemetry' | 'extras' | 'licence' | 'relay' | 'sync';

/** One text's programmes to come on live channels (`guideMatches`, step 68c). */
export interface GuideTextMatches {
  /** The text as asked. */
  readonly text: string;
  /** By start, then channel key; each a `Reminder`'s shape. */
  readonly matches: ProgrammeMatch[];
  /** More matched than `matches` holds. */
  readonly capped: boolean;
}

/** A worker's uncaught error as its `Worker` hears it (Chromium gives no stack, and `error: null`). */
export interface WorkerError {
  readonly worker: WorkerName;
  /** `Uncaught Error: …` (empty when the engine gave none). */
  readonly message: string;
  /** Where in the worker's bundle (0: unknown). */
  readonly line: number;
  readonly col: number;
}

/** A refresh that resolved (`DataEngineOptions.onRefreshed`): the catalog's source type and its result, or the guides'. */
export type RefreshDone = { readonly kind: 'catalog'; readonly source: IngestSource['type']; readonly result: IngestResult } | { readonly kind: 'epg'; readonly result: EpgRefreshResult };

export interface DataSummary {
  sources: number;
  /** Items in every active generation. */
  items: number;
  /** Segments that could not be loaded. */
  stale: number;
}

export interface SearchSummary {
  /** The normalized query that ran. */
  query: string;
  total: number;
  /** Display names of the first hits. */
  names: string[];
  /** Their keys, and which of them are live channels. */
  keys: ContentKey[];
  live: boolean[];
}

/**
 * A catalog refresh the app asks for: `IngestJob`'s, with a source that may lack its login (step
 * 32d4a: a backup without logins brought it back), which the engine refuses.
 */
export interface RefreshJob {
  src: string;
  source: RefreshSource;
  force?: boolean;
}

export interface RefreshOptions {
  /** A low-tier TV: the refresh runs the 50/50 duty cycle. */
  lowTier?: boolean;
  onProgress?: (progress: IngestProgress) => void;
  cancel?: CancelToken;
  /** An `m3u-file` source's frames (`PairSession.file`, step 31d2a): its port goes to the ingest worker, once. */
  file?: FileFeed;
}

export interface EpgRefreshOptions {
  tier: DeviceTier;
  /** Guides the user added, in their order (step 22). */
  user?: StoredGuide[];
  /** UI languages, most preferred first. */
  languages?: string[];
  /** Read only the guides that are due (`epgRefreshDue`); without it, every guide. */
  due?: boolean;
  /** Ignore validators and byte hashes. */
  force?: boolean;
  onProgress?: (progress: EpgProgress) => void;
  cancel?: CancelToken;
}

export const IDLE_MS = 1000;
/** How long a live channel keeps the focus before its short EPG is asked for (§1.5 item 1). */
export const FOCUS_MS = 600;

/** A focused live channel. */
export interface FocusedChannel {
  key: ContentKey;
  /** Its stream URL (the panel's stream id is read from it; it never leaves the data layer). */
  url: string;
  /** Its catalog source, as the app refreshes it (a link source: `LinkSource` fits). */
  source: ShortEpgSource;
}

const ignore = (): void => undefined;

/** The profile, as `storage` hears of its saves. */
const PROFILE: StorageItem = { kind: 'profile' };

/**
 * A refresh the data engine refused because the source's server is on the signed config's
 * blocklist (RELAY step 30c3a): `code` is `blocklisted`, as onboarding's `loadError` reads it.
 */
export class BlockedSourceError extends Error {
  readonly code = 'blocklisted';

  constructor() {
    super("The source's server is on the blocklist");
    this.name = 'BlockedSourceError';
  }
}

/**
 * A refresh the data engine refused because the source has no login on the TV (step 32d4a: a
 * backup made without logins brought it back): `code` is `needs-login`. Nothing was asked of the
 * source's server.
 */
export class NeedsLoginError extends Error {
  readonly code = 'needs-login';

  constructor() {
    super('The source has no login on this TV');
    this.name = 'NeedsLoginError';
  }
}

/** A source on a blocked server (step 40a's check never asks it). */
const BLOCKED_PROBE: SourceProbe = { kind: 'blocked' };

/**
 * The URL whose host a source's catalog comes from: an Xtream account's server, an M3U link (for a
 * source without its login, step 32d4a: the server or the link's origin it kept). (The phone's file
 * has none: its streams meet the blocklist when they play.)
 */
export function sourceUrlOf(source: LinkSource | LinkWithoutLogin): string {
  if (source.type === 'xtream') return source.account === null ? source.base : source.account.base;
  return source.url === null ? source.origin : source.url;
}

function summarize(status: QueryStatus): DataSummary {
  return {
    sources: status.sources.length,
    items: status.segments.reduce((sum, s) => sum + s.count, 0),
    stale: status.stale.length,
  };
}

export class DataEngine {
  private queryWorker: WorkerLike | null = null;
  private queryClient: DataClient | null = null;
  /** The extras worker once started (step 62b), until it dies or the engine is disposed. */
  private extrasWorker: WorkerLike | null = null;
  private extrasClient: ExtrasClient | null = null;
  private started: Promise<number> | null = null;
  /** The refresh running (catalog or EPG), or `null`. */
  private slot: 'catalog' | 'epg' | null = null;
  /** Tells the running refresh's worker that the UI is busy. */
  private sendBusy: ((busy: boolean) => void) | null = null;
  private busyFlag = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  /** The focus waiting out `FOCUS_MS`, and the newest focus (older answers are dropped). */
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  private focusWaiting: ((value: null) => void) | null = null;
  private focusSeq = 0;

  constructor(private readonly options: DataEngineOptions) {}

  /** The query worker's client (starts the worker on first use). */
  get query(): DataClient {
    return this.queryClientOrStart();
  }

  /** True while remote keys are being pressed. */
  get busy(): boolean {
    return this.busyFlag;
  }

  /** True while a refresh (catalog or EPG) runs. */
  get refreshing(): boolean {
    return this.slot !== null;
  }

  /**
   * App start: starts the query worker and prunes leftovers in a short-lived ingest worker.
   * Resolves with the number of sources. Calling it again returns the same promise.
   */
  start(): Promise<number> {
    if (this.started === null) {
      this.started = (async () => {
        this.queryClientOrStart();
        return this.withIngestWorker((client) => client.call('prune'));
      })();
    }
    return this.started;
  }

  /** Sources and item counts, as the query worker sees them. */
  async summary(): Promise<DataSummary> {
    return summarize(await this.query.call('status'));
  }

  /**
   * Each source's facts from its last login, for the player's URLs:
   * - `outputFormats`: an Xtream account's `allowed_output_formats` (step 20c2a), for
   *   `streamCandidates` and `catchupCandidates`; `null` for playlists and sources no refresh has
   *   logged in to yet;
   * - `zone` (step 25a): the panel's zone (`panelZone` of its `server_info`, ADR-010), in which
   *   Xtream catch-up starts are written; UTC without one.
   */
  async sourceFacts(): Promise<Map<string, SourceFacts>> {
    const facts = new Map<string, SourceFacts>();
    for (const s of (await this.query.call('status')).sources) {
      facts.set(s.src, { outputFormats: s.outputFormats ?? null, zone: panelZone(s.server ?? null).offset });
    }
    return facts;
  }

  /** The ids of every catalog source stored (a refresh that never reached the profile included). */
  async sourceIds(): Promise<string[]> {
    return (await this.query.call('status')).sources.map((s) => s.src);
  }

  /** Every catalog source's record: its generation and when it was last checked (step 22a's schedule). */
  async sourceStatus(): Promise<SourceMeta[]> {
    return (await this.query.call('status')).sources;
  }

  /**
   * The profile (step 13b), upgraded first if an older app version wrote it; `null` when there
   * is none yet. Read and written by the query worker.
   */
  profile(): Promise<LoadedProfile | null> {
    return this.query.call('profile');
  }

  /**
   * Changes the profile in one read-modify-write transaction (creating it when there is none).
   * Resolves `false` when nothing changed or the stored profile is from a newer app version.
   */
  editProfile(edit: ProfileEdit): Promise<boolean> {
    const storage = this.options.storage;
    return this.query
      .call('editProfile', edit)
      .catch((error: unknown) => {
        if (!isStorageError(error)) throw error;
        // The store is full (step 39s1): room from the guides, then once more.
        return this.dropGuides().then(() => this.query.call('editProfile', edit));
      })
      .then(
        (changed) => {
          if (changed) storage?.saved(PROFILE);
          if (changed) this.options.onProfileChanged?.();
          return changed;
        },
        (error: unknown) => {
          if (isStorageError(error)) storage?.failed(PROFILE);
          throw error;
        },
      );
  }

  /**
   * Removes a source (step 40f): its catalog first (in the refresh slot, so no refresh of it runs
   * meanwhile; one running makes this throw as a second refresh does), then the profile's record of
   * it and everything that names it (favourites, locks, places, mappings), both in the ingest
   * worker; the query worker then reads it all again. A failure after the catalog went leaves the
   * source listed with an empty catalog: removing it again works, so does refreshing it. Resolves
   * `false` when the profile held no such source.
   */
  async removeSource(src: string): Promise<boolean> {
    await this.claim('catalog');
    let changed: boolean;
    try {
      changed = await this.withIngestWorker((client) => client.call('removeSource', { src }));
    } finally {
      this.release();
    }
    await this.query.call('reload');
    if (changed) this.options.onProfileChanged?.();
    return changed;
  }

  /** Deletes the stored guides to make room (step 39s1) in a short-lived ingest worker; the query worker then reads the guides again. */
  private async dropGuides(): Promise<void> {
    await this.withIngestWorker((client) => client.call('dropGuides'));
    await this.query.call('reload').catch(ignore);
  }

  /**
   * One refresh in a fresh ingest worker. Waits for the start-up prune first (a prune would
   * abandon a refresh running next to it). When the refresh swaps generations, or ends unchanged
   * (its check time and account facts stored, RELAY step 59), the query worker reloads before
   * this resolves, so the next read sees the new catalog and facts.
   */
  async refresh(job: RefreshJob, options: RefreshOptions = {}): Promise<IngestResult> {
    const source = job.source;
    // A source without its login (step 32d4a) is never read, before anything: no URL can be built.
    if (lacksLogin(source)) throw new NeedsLoginError();
    const ingest: IngestJob = { src: job.src, source };
    if (job.force !== undefined) ingest.force = job.force;
    // The slot first, at once: a second refresh called meanwhile is refused as before.
    await this.claim('catalog');
    let reload: Promise<unknown> = Promise.resolve();
    try {
      // The blocklist (step 30c3a): a source on a blocked server is never read; no ingest worker starts.
      // A file from the phone has no catalog server (`PlayerController.play` checks its streams).
      if (source.type !== 'm3u-file') {
        const blocked = await this.blockedOrNone([sourceUrlOf(source)]);
        if (blocked[0] === true) throw new BlockedSourceError();
      }
      return await this.withIngestWorker(async (client) => {
        this.busyTo((busy) => client.call('setBusy', { busy }).catch(ignore));
        client.on('swapped', () => {
          reload = this.query.call('reload');
          reload.catch(ignore);
        });
        // The refresh deleted the guides to make room (step 39s1): the query worker reads them again.
        client.on('room', () => {
          reload = this.query.call('reload');
          reload.catch(ignore);
        });
        if (options.onProgress) client.on('progress', options.onProgress);
        const file = options.file;
        const result = await client.call(
          'run',
          file === undefined ? { job: ingest, lowTier: options.lowTier } : { job: ingest, lowTier: options.lowTier, file },
          file === undefined ? { cancel: options.cancel } : { cancel: options.cancel, transfer: [file.port as MessagePort] },
        );
        // An unchanged catalog still stored its check time and its account's facts (step 59):
        // the query worker reads them again too, after any reload already running.
        if (result.status === 'unchanged') reload = reload.catch(ignore).then(() => this.query.call('reload'));
        // The refresh itself succeeded; a query worker that can't reload reports that on the
        // next read.
        await reload.catch(ignore);
        this.options.storage?.saved({ kind: 'source', id: job.src });
        if (result.status === 'committed') this.options.onProfileChanged?.();
        this.options.onRefreshed?.({ kind: 'catalog', source: source.type, result });
        return result;
      });
    } catch (error) {
      if (isStorageError(error)) this.options.storage?.failed({ kind: 'source', id: job.src });
      throw error;
    } finally {
      this.release();
    }
  }

  /**
   * One EPG refresh in a fresh EPG worker, for the guides of `catalogs` (plus the user's), in
   * the refresh slot. With `due`, only the guides `epgRefreshDue` names are read, and no worker
   * starts when none is, unless a stored guide is no longer listed (it is deleted) or has moved
   * in the order (step 22b: its rank is set, with no download). When a guide swaps in or moves,
   * the query worker reloads before this resolves.
   */
  async refreshEpg(catalogs: readonly EpgCatalogSource[], options: EpgRefreshOptions): Promise<EpgRefreshResult> {
    await this.claim('epg');
    let reload: Promise<unknown> = Promise.resolve();
    try {
      const status = await this.query.call('epgStatus');
      const guides = epgGuides(catalogs, status.sources, options.user);
      const listed = guides.map((g) => g.epgSrc);
      // A guide on a blocked server (step 30c3a) isn't read, but stays listed: its programmes are kept.
      const blocked = await this.blockedOrNone(guides.map((g) => g.url));
      let only: string[] | undefined;
      if (options.due) {
        const now = this.options.now ? this.options.now() : Date.now();
        only = guides.filter((g, i) => !blocked[i] && epgRefreshDue(findGuide(status, g.epgSrc), now, status.mapping) !== null).map((g) => g.epgSrc);
        // A guide gone from the list, or one in another place (its rank is its place).
        const changed = status.guides.some((m) => listed.indexOf(m.epgSrc) !== m.rank);
        if (only.length === 0 && !changed) return { outcomes: [], deleted: [], reranked: [], wanted: 0 };
      } else if (blocked.indexOf(true) !== -1) {
        only = guides.filter((_, i) => !blocked[i]).map((g) => g.epgSrc);
      }
      return await this.withWorker('epg', this.options.startEpgWorker, createEpgClient, async (client) => {
        this.busyTo((busy) => client.call('setBusy', { busy }).catch(ignore));
        client.on('swapped', () => {
          reload = this.query.call('reload');
          reload.catch(ignore);
        });
        if (options.onProgress) client.on('progress', options.onProgress);
        // (No mappings in the job: the EPG worker reads the profile's.)
        const job = { guides, only, tier: options.tier, languages: options.languages, force: options.force };
        const result = await client.call('run', { job, lowTier: options.tier === 'low' }, { cancel: options.cancel });
        // A guide that only moved sends no swap: the query worker orders the guides by rank.
        if (result.reranked.length > 0) reload = this.query.call('reload');
        await reload.catch(ignore);
        this.noteGuides(result);
        this.options.onRefreshed?.({ kind: 'epg', result });
        return result;
      });
    } finally {
      this.release();
    }
  }

  /** Tells `storage` which guides failed for space and which went through or are gone (step 39s1). */
  private noteGuides(result: EpgRefreshResult): void {
    const storage = this.options.storage;
    if (storage === undefined) return;
    for (let i = 0; i < result.outcomes.length; i++) {
      const outcome = result.outcomes[i]!;
      const guide = { kind: 'guide', id: outcome.epgSrc } as const;
      if (outcome.error === null) storage.saved(guide);
      else if (outcome.error.code === 'storage') storage.failed(guide);
    }
    for (let i = 0; i < result.deleted.length; i++) storage.saved({ kind: 'guide', id: result.deleted[i]! });
  }

  /**
   * One config refresh in a fresh config worker (step 30b2): `onCached` gets the cached copy's
   * policy (or the defaults) as soon as it is read, then this resolves with the fetched one (or,
   * on any failure, the cached one again and why). A worker that dies rejects; the cached copy
   * stays. Not in the refresh slot. A running query worker reads its blocklist again afterwards.
   */
  async refreshConfig(request: ConfigRunRequest, onCached?: (result: ConfigResult) => void): Promise<ConfigResult> {
    const result = await this.withWorker('config', this.options.startConfigWorker, createConfigClient, (client) => {
      if (onCached) client.on('cached', onCached);
      return client.call('run', request);
    });
    // A new copy, or a copy this build no longer trusts deleted: the blocklist may have changed.
    // A query worker not started yet reads it when first asked.
    if (this.queryClient !== null) await this.queryClient.call('reloadConfig').catch(ignore);
    return result;
  }

  /**
   * A pairing session in a pair worker of its own (step 31c1), started now. The worker ends with
   * the session's `close` (or when it dies: its calls reject). Its status names `platform`, the
   * build's (step 83b: the phone's "Rate Lablo" opens that store); `null` names none.
   */
  pairing(platform: Platform | null): PairSession {
    const start = this.options.startPairWorker;
    if (start === undefined) throw new Error('This data engine has no pair worker');
    const worker = start();
    const client = createPairClient(worker);
    this.watch('pair', worker);
    return {
      open: (base, purpose) => client.call('open', purpose === undefined ? { base } : { base, purpose }),
      poll: () => client.call('poll'),
      file: () => {
        // One end to the pair worker, which serves the frames; the other for the refresh.
        const channel = new MessageChannel();
        return client.call('file', { port: channel.port1 }, { transfer: [channel.port1] }).then(
          (result): PairFileFeedResult => {
            if (result.ok) return { ok: true, feed: { port: channel.port2, size: result.size } };
            channel.port2.close();
            return result;
          },
          (error: unknown) => {
            channel.port2.close();
            throw error;
          },
        );
      },
      status: (status) => client.call('status', platform === null ? { status } : { status, platform }),
      // Both are safe to repeat: a second close does nothing more.
      close: () => {
        client.close();
        worker.terminate();
      },
    };
  }

  /**
   * A phone remote's session in a companion worker of its own (step 77c2a), started now. The
   * worker ends `RELAY_CLOSE_GRACE_MS` after the session's `close`, or at once when it dies.
   */
  relay(): RelaySession {
    const { client, on, close } = this.relayWorker(createRelayClient, 'ended', 'close');
    return {
      open: (base, lang, sound) => client.call('open', sound === undefined ? { base, lang } : { base, lang, sound }),
      code: (api) => client.call('code', { api }),
      take: (session) => client.call('take', { session }),
      refuse: (session) => client.call('refuse', { session }),
      answer: (body) => client.call('answer', { body }),
      field: (field) => client.call('field', field),
      trust: (n, tv) => client.call('trust', { n, tv }),
      on: on as RelaySession['on'],
      close,
    };
  }

  /**
   * The helper listener (step 79b3a) in a relay worker of its own, started now: main keeps it while
   * Lablo listens for its helpers. The worker ends `RELAY_CLOSE_GRACE_MS` after `close` (its
   * `stopListening` says bye to every helper first), or at once when it dies.
   */
  helperListener(): HelperListenerSession {
    const { client, on, close } = this.relayWorker(createHelperListenerClient, 'stopped', 'stopListening');
    return {
      listen: (base, lang) => client.call('listen', { base, lang }),
      helpersChanged: () => client.call('helpersChanged'),
      answer: (id, body) => client.call('answerHelper', { id, body }),
      on: on as HelperListenerSession['on'],
      close,
    };
  }

  /**
   * A relay worker for `relay` or `helperListener`, started now. `end` is the event that also hears
   * the worker's death (`failed`, once: the worker ends, nothing more comes); `stop` is the call
   * `close` posts before it stops listening, so the byes and the sockets' close go out in the grace.
   */
  private relayWorker<C extends RelayClient | HelperListenerClient>(make: (worker: WorkerLike) => C, end: string, stop: string) {
    const start = this.options.startRelayWorker;
    if (start === undefined) throw new Error('This data engine has no relay worker');
    const worker = start();
    const client = make(worker);
    const loose = client as unknown as { on(name: string, listener: (value: unknown) => void): () => void; call(method: string): Promise<unknown>; close(): void };
    let over = false;
    /** `end` listeners, which also hear the worker's death. */
    const enders: ((value: { why: RelaySessionEnd }) => void)[] = [];
    // After the client's own handler (its calls fail with the worker's error from now on), the
    // session ends: nothing more comes from a terminated worker.
    const failed = worker.onerror;
    worker.onerror = (event: ErrorEvent) => {
      if (failed !== null) failed.call(worker, event);
      if (over) return;
      over = true;
      worker.terminate();
      for (const listener of enders.slice()) listener({ why: 'failed' });
    };
    this.watch('relay', worker);
    return {
      client,
      on: (name: string, listener: (value: never) => void): (() => void) => {
        const heard = listener as (value: unknown) => void;
        const off = loose.on(name, heard);
        if (name !== end) return off;
        enders.push(heard);
        return () => {
          off();
          const i = enders.indexOf(heard);
          if (i !== -1) enders.splice(i, 1);
        };
      },
      close: (): void => {
        if (over) return;
        over = true;
        loose.call(stop).catch(ignore);
        loose.close();
        setTimeout(() => worker.terminate(), RELAY_CLOSE_GRACE_MS);
      },
    };
  }

  /**
   * The phones this TV trusts as helpers (step 79a1, Settings › Family helpers): ids, names and
   * dates, the last added first, from a companion worker of its own, started now and ended when it
   * answers. Rejects when the worker can't read them.
   */
  helpers(): Promise<HelperListItem[]> {
    return this.withRelayWorker((client) => client.call('helpers'));
  }

  /** Forgets the trusted phone `id` (step 79a1), as `helpers`: false when there is none. */
  forgetHelper(id: string): Promise<boolean> {
    return this.withRelayWorker((client) => client.call('forgetHelper', { id }));
  }

  private withRelayWorker<T>(use: (client: ReturnType<typeof createRelayClient>) => Promise<T>): Promise<T> {
    const start = this.options.startRelayWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no relay worker'));
    return this.withWorker('relay', start, createRelayClient, use);
  }

  /**
   * Makes sure the backup's master key for `request`'s secret is kept (step 32b), in a backup
   * worker of its own, started now and ended when it answers: the device ID after "Allow", else
   * the backup code (made and kept at the first call). `onProgress` gets scrypt's progress, 0 to 1
   * in whole percents, when it has to run. Not in the refresh slot.
   */
  prepareBackup(request: BackupPrepareRequest, onProgress?: (fraction: number) => void): Promise<BackupPrepareResult> {
    return this.withBackupWorker((client) => {
      if (onProgress) client.on('progress', onProgress);
      return client.call('prepare', request);
    });
  }

  /**
   * Sends the profile to the backup API at `request.base` when it changed since the last send
   * (step 32c1), in a backup worker of its own: `sent`, `same`, `none` (nothing worth sending),
   * `held` (a backup this TV hasn't seen is there: never written over), `too-large`, `off` (step
   * 32d2a: the backup is off; copies still to delete were tried) or `failed`.
   * The master is derived first when none is kept (scrypt). Not in the refresh slot.
   */
  uploadBackup(request: BackupCallRequest): Promise<BackupUploadResult> {
    return this.withBackupWorker((client) => client.call('upload', request));
  }

  /**
   * Looks for this TV's backup with its device ID and restores it where there is no profile (step
   * 32c1), in a backup worker of its own: `onProgress` gets scrypt's progress. Nothing is kept
   * unless a backup is restored. A cancel (the app's time limit) rejects with `CancelError` and
   * ends the worker. Not in the refresh slot.
   */
  restoreBackup(request: BackupCallRequest, options: { readonly onProgress?: (fraction: number) => void; readonly cancel?: CancelToken } = {}): Promise<BackupRestoreResult> {
    return this.withBackupWorker((client) => {
      if (options.onProgress) client.on('progress', options.onProgress);
      return client.call('restore', request, { cancel: options.cancel });
    });
  }

  /**
   * What Settings' backup page shows (step 32d2a), in a backup worker of its own: on or off, the
   * master's source, the backup code while on with the code as the secret (made and kept then if
   * there is none), when the copy on the server was last written, deletes still pending.
   */
  backupStatus(request: BackupPrepareRequest): Promise<BackupStatus> {
    return this.withBackupWorker((client) => client.call('status', request));
  }

  /**
   * Turns the backup on or off (step 32d2a). Off is kept first (no upload sends after it), then
   * every copy this TV wrote, and the one under this request's lookup ID, is deleted; what can't
   * be deleted yet is tried again by each upload (which answers `off`).
   */
  setBackup(request: BackupSwitchRequest): Promise<BackupSwitchResult> {
    return this.withBackupWorker((client) => client.call('setEnabled', request));
  }

  /**
   * A held backup (step 32d2a): restores it over the profile, which is kept as a snapshot
   * (`restored`, or `none`, `unreadable`, `newer`, `failed`; `kept` when the profile is from a
   * newer app). The caller starts the app again: every screen holds the old profile.
   */
  restoreHeldBackup(request: BackupCallRequest): Promise<BackupRestoreResult> {
    return this.withBackupWorker((client) => client.call('restoreHeld', request));
  }

  /**
   * The backup code typed at a first start (step 32d3b), in a backup worker of its own: restores
   * the backup it finds where there is no profile or one with no source yet (`restored`; `kept`
   * when a source is there; `none`, `unreadable`, `newer`, `failed` keep nothing). `onProgress`
   * gets scrypt's progress; a cancel rejects with `CancelError` and ends the worker. Text that
   * can't be a code rejects (check it with `readBackupCode` first).
   */
  restoreBackupCode(request: BackupCodeRequest, options: { readonly onProgress?: (fraction: number) => void; readonly cancel?: CancelToken } = {}): Promise<BackupRestoreResult> {
    return this.withBackupWorker((client) => {
      if (options.onProgress) client.on('progress', options.onProgress);
      return client.call('restoreCode', request, { cancel: options.cancel });
    });
  }

  /** A held backup (step 32d2a): sends the profile over it, as an upload does without its `GET`. */
  replaceHeldBackup(request: BackupCallRequest): Promise<BackupUploadResult> {
    return this.withBackupWorker((client) => client.call('replaceHeld', request));
  }

  /**
   * One sync with the household (step 80e2, ADR-018 §G) in a sync worker of its own, started now
   * and ended when it answers: it pulls, merges, pushes and commits (`SyncRunResult`). When its
   * commits changed a section (step 80f2), the query worker reloads before this resolves, so the
   * next read sees them (a reload that fails still answers). Not in the refresh slot; main's
   * schedule runs one at a time.
   */
  syncNow(request: SyncRunRequest): Promise<SyncRunResult> {
    const start = this.options.startSyncWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no sync worker'));
    return this.withWorker('sync', start, createSyncClient, (client) => client.call('run', request)).then((answer) =>
      'changed' in answer && answer.changed.sections.length > 0 ? this.query.call('reload').then(() => answer, () => answer) : answer,
    );
  }

  /**
   * Hands `request.events` to the telemetry queue and posts it (step 33b1), in a telemetry worker
   * of its own: `sent`, `refused` (gone for good), `failed` (kept), `empty`, or `off` (this TV
   * hasn't said yes to the reports: the queue and the install ID are gone).
   */
  sendTelemetry(request: TelemetrySendRequest): Promise<TelemetrySendResult> {
    const start = this.options.startTelemetryWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no telemetry worker'));
    return this.withWorker('telemetry', start, createTelemetryClient, (client) => client.call('send', request));
  }

  /**
   * One licence run (step 72a, ADR-016 §E) in a licence worker of its own, started now and ended
   * when it answers: `onCached` gets the state from the cached token first, then this resolves with
   * the check's (or, on a failure, the cached one again and why). A worker that dies rejects; what
   * it kept stays. Not in the refresh slot (it reads and writes four small records).
   */
  checkLicence(request: LicenceRunRequest, onCached?: (result: LicenceResult) => void): Promise<LicenceResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => {
      if (onCached) client.on('cached', onCached);
      return client.call('run', request);
    });
  }

  /**
   * Keeps that this TV used the licence whose money could be asked back while it wasn't (`usedFrom`,
   * `LicenceResult.refund`), in a licence worker of its own.
   */
  licenceUsed(usedFrom: number): Promise<void> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('used', usedFrom));
  }

  /**
   * The kept Lablo code (step 73a), from a licence worker of its own: licence.js shows it, once
   * after it is made and then behind the PIN. `null`: none kept.
   */
  licenceCode(): Promise<string | null> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('code'));
  }

  /**
   * The household's TVs (step 73b1), from a licence worker of its own: the kept code's household,
   * or a typed code's (a TV with no seat freeing one on a full code). Labels come opened.
   */
  licenceSeats(request: LicenceSeatsRequest): Promise<LicenceSeatsResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('seats', request));
  }

  /**
   * The kept household's id (step 74a2), from a licence worker of its own: the store's `CustomID`
   * for a purchase (licence.js hands it to the store only); `null` with none kept.
   */
  licenceHouseholdId(): Promise<string | null> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('householdId'));
  }

  /**
   * What one of Samsung Checkout's lists needs from the server (step 76a2: the store's key), from a
   * licence worker of its own: the app id, the zone and the list's `CheckValue`. licence.js hands
   * it to the Samsung store only.
   */
  licenceSamsungList(request: LicenceSamsungRequest): Promise<LicenceSamsungResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('samsungList', request));
  }

  /**
   * Tells the server this TV is about to pay for the kept household at Paymentwall (decision 20,
   * step 90b1), from a licence worker of its own: the One the payment brings then covers this TV.
   */
  licencePaymentStart(request: LicencePaymentStartRequest): Promise<LicencePaymentStartResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('paymentStart', request));
  }

  /** Frees a seat of the household (step 73b1), in a licence worker of its own; answers the TVs left. */
  licenceRemoveSeat(request: LicenceRemoveRequest): Promise<LicenceSeatsResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('remove', request));
  }

  /**
   * "Your data" (legal run, Task 11), each in a worker of its own: `data`, what the server keeps
   * about this TV, counted, and the page's address, and `erase`, its erase, from a licence worker;
   * `reports`, the usage reports' erase by the install's number alone, from a telemetry worker.
   * One method for the three: main.js is at its budget.
   */
  yourData(what: 'data', request: LicenceDataRequest): Promise<LicenceDataResult>;
  yourData(what: 'erase', request: LicenceDataRequest): Promise<LicenceEraseResult>;
  yourData(what: 'reports', request: LicenceDataRequest): Promise<TelemetryEraseResult>;
  yourData(what: 'data' | 'erase' | 'reports', request: LicenceDataRequest): Promise<LicenceDataResult | LicenceEraseResult | TelemetryEraseResult> {
    const reports = what === 'reports';
    const start = reports ? this.options.startTelemetryWorker : this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no worker for ' + what));
    return reports ? this.withWorker('telemetry', start, createTelemetryClient, (client) => client.call('erase', request)) : this.withWorker('licence', start, createLicenceClient, (client) => client.call(what, request));
  }

  /** Sends the kept Lablo code to a new TV's link code (step 73b2b2: "Add a TV"), in a licence worker of its own. */
  licenceLink(request: LicenceLinkRequest): Promise<LicenceLinkResult> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('link', request));
  }

  /** How far the code sent to a new TV got (step 73b2b2), in a licence worker of its own for each read. */
  licenceLinkProgress(request: LicenceLinkRequest): Promise<LicenceLinkProgress> {
    const start = this.options.startLicenceWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no licence worker'));
    return this.withWorker('licence', start, createLicenceClient, (client) => client.call('linkProgress', request));
  }

  /**
   * Sends the diagnostics report (step 33d2) in a telemetry worker of its own: `sent` with the
   * support code, or `failed`. The worker reads the rest of the report from the database.
   */
  sendDiagReport(request: DiagSendRequest): Promise<DiagSendResult> {
    const start = this.options.startTelemetryWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no telemetry worker'));
    return this.withWorker('telemetry', start, createTelemetryClient, (client) => client.call('report', request));
  }

  /** For each URL, whether its host is on the signed config's blocklist (step 30b2; enforced in 30c). */
  /**
   * Starts the extras worker (step 62b) if this engine has one and it isn't running. main.tsx calls
   * it after the start's first paint, so no feature's first scan pays for the worker's start.
   */
  startExtras(): void {
    if (this.disposed || this.options.startExtrasWorker === undefined) return;
    this.extrasClientOrStart();
  }

  /**
   * Keeps an answer given at this TV (`tv.answers`, @lablo/data's tv-answers.ts), through the extras
   * worker; `profile()` has it from then on. What follows the profile's changes hears of it too: a
   * "yes" to the backup or the sync sends what waits.
   */
  answerTv(request: TvAnswerRequest): Promise<TvAnswers> {
    try {
      return this.extrasClientOrStart()
        .call('answerTv', request)
        .then((answers) => {
          this.options.onProfileChanged?.();
          return answers;
        });
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /**
   * The extras worker's guide scan (steps 62b and 68c): each text's matches per guide's current
   * generation, in guide time, read in chunks (pausing while keys are pressed) or from its cache.
   * Starts the worker if needed. Features want `guideMatches`, which puts them on live channels.
   */
  scanGuides(request: GuideScanRequest, cancel?: CancelToken): Promise<GuideScanResult> {
    try {
      const client = this.extrasClientOrStart();
      return cancel === undefined ? client.call('scan', request) : client.call('scan', request, { cancel });
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /**
   * The programmes still to come (or on air) whose titles hold every word of each text, on the
   * live channels that show them (step 68c): the extras worker's scan, then the query worker puts
   * each guide channel's matches on the live channels it feeds, in their own time, leaving out
   * ended, gone and locked ones. One answer per text, in order; at most `SCAN_TEXTS_MAX` texts.
   */
  async guideMatches(request: GuideScanRequest, cancel?: CancelToken): Promise<GuideTextMatches[]> {
    const at = request.at ?? (this.options.now ? this.options.now() : Date.now());
    const scan = await this.scanGuides({ texts: request.texts, at }, cancel);
    const found = await this.query.call('programmeMatches', { scans: scan.texts, at });
    return scan.texts.map((t, i) => ({ text: t.text, matches: found[i]!.matches, capped: found[i]!.capped }));
  }

  blocked(urls: string[]): Promise<boolean[]> {
    return this.query.call('blocked', { urls });
  }

  /**
   * `blocked`, or nothing blocked when the query worker can't answer (step 30c3a): the blocklist
   * is then unknown, and a broken worker is no reason to refuse a user's source. The player asks
   * it before each stream opens (step 30c3b).
   */
  blockedOrNone(urls: string[]): Promise<boolean[]> {
    return this.blocked(urls).catch((error: unknown) => {
      console.warn('The blocklist could not be read', error);
      return urls.map(() => false);
    });
  }

  /** A source's categories of one kind in its active generation (`[]`: none). */
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]> {
    return this.query.call('categories', { src, kind });
  }

  /** One chunk (up to 500 items) of a category in the source's active generation (`[]`: gone). */
  chunk(src: string, kind: ContentKind, catIdx: number, chunk: number): Promise<CatalogItem[]> {
    return this.query.call('chunk', { src, kind, catIdx, chunk });
  }

  /** Now and next for live channels, from the stored guides (through the query worker). */
  nowNext(keys: ContentKey[], at?: number): Promise<EpgNowNext[]> {
    return this.query.call('nowNext', { keys, at });
  }

  /**
   * The grid guide's rows: each live channel's programmes over `[from, to)` (UTC minutes), from the
   * guide channel its now/next comes from. Rejects an ask of too many channel-days at once.
   */
  guide(req: GuideRequest): Promise<GuideRow[]> {
    return this.query.call('guide', req);
  }

  /**
   * The programme details (step 24a): the whole programme of a live channel that starts at
   * `start` (UTC minutes, as the grid gives it), or `null` when its guide has none starting then.
   */
  programme(req: ProgrammeRequest): Promise<EpgProgramme | null> {
    return this.query.call('programme', req);
  }

  /** The stored guides and how many live channels have one. */
  epgStatus(): Promise<EpgStatus> {
    return this.query.call('epgStatus');
  }

  /**
   * The past days the stored guides keep (step 25c: the grid guide reaches that far back): the
   * longest of their last refreshes' windows, which keep their channels' longest catch-up within
   * the tier's limit (`EPG_WINDOWS`); 0 without a stored guide.
   */
  async guidePastDays(): Promise<number> {
    const guides = (await this.query.call('epgStatus')).guides;
    let days = 0;
    for (let i = 0; i < guides.length; i += 1) days = Math.max(days, guides[i]!.summary?.pastDays ?? 0);
    return days;
  }

  /**
   * A page of the live channels no guide matches (step 24c), over the sources in the order
   * given, as "All channels" lists them; its `count` is the whole list's.
   */
  unmatched(req: UnmatchedRequest): Promise<UnmatchedPage> {
    return this.query.call('unmatched', req);
  }

  /**
   * A page of the XMLTV channels the guides declare (step 24d: the manual mapping's picker), or
   * one guide's, whose names hold each word of the query; its `count` is the whole search's.
   */
  guideChannels(req: GuideChannelsRequest): Promise<GuideChannelsPage> {
    return this.query.call('guideChannels', req);
  }

  /**
   * A live channel got the focus (`null`: the focus left the live channels). Once it has kept
   * the focus for `FOCUS_MS`, the query worker gives its now/next: its guide's when one matches
   * it, otherwise its Xtream panel's short EPG (`from: 'panel'`). A focus that moves on before
   * then asks nothing, so scrolling through a list makes no requests.
   *
   * Resolves with the answer, or `null` when the focus moved on first (or the engine was
   * disposed): each call settles the one before. Rejects with the panel's error for the focused
   * channel (the next focus asks again).
   */
  focusChannel(channel: FocusedChannel | null): Promise<ShortEpgNowNext | null> {
    const seq = ++this.focusSeq;
    this.clearFocus();
    if (channel === null || this.disposed) return Promise.resolve(null);
    return new Promise<ShortEpgNowNext | null>((resolve, reject) => {
      this.focusWaiting = resolve;
      this.focusTimer = setTimeout(() => {
        this.focusTimer = null;
        this.focusWaiting = null;
        const current = (): boolean => seq === this.focusSeq && !this.disposed;
        if (!current()) {
          resolve(null);
          return;
        }
        this.query.call('shortEpg', { key: channel.key, url: channel.url, source: channel.source }).then(
          (answer) => resolve(current() ? answer : null),
          (error: unknown) => (current() ? reject(error) : resolve(null)),
        );
      }, FOCUS_MS);
    });
  }

  /**
   * How the account behind source `src` stands, for the player's error card (step 20a): its
   * Xtream panel's `player_api.php` answer through the query worker, or `null` for a playlist with
   * no panel. Rejects with the panel's error.
   */
  account(src: string): Promise<AccountCheck | null> {
    return this.query.call('account', { src });
  }

  /**
   * Settings' "Check the connection" (step 40a): how each source's server stands, in a fresh
   * ingest worker (`probeSource`), outside the refresh slot (it writes nothing), in `sources`'
   * order. A source whose server the config's blocklist names is never asked (`blocked`). Rejects
   * when the worker fails.
   */
  async checkSources(sources: readonly StoredSource[]): Promise<SourceProbe[]> {
    const linked: number[] = [];
    const urls: string[] = [];
    sources.forEach((source, i) => {
      if (source.type === 'm3u-file' || lacksLogin(source)) return;
      linked.push(i);
      urls.push(sourceUrlOf(source));
    });
    const blocked = urls.length === 0 ? [] : await this.blockedOrNone(urls);
    const asked = sources.filter((_, i) => blocked[linked.indexOf(i)] !== true);
    const answers = asked.length === 0 ? [] : await this.withIngestWorker((client) => client.call('probe', { sources: asked }));
    let next = 0;
    return sources.map((_, i) => (blocked[linked.indexOf(i)] === true ? BLOCKED_PROBE : answers[next++]!));
  }

  /**
   * A movie's details (step 26c): its Xtream panel's `get_vod_info` through the query worker, kept
   * 24 h per movie; `null` for a movie with no panel (a plain playlist's) or one the panel doesn't
   * know. Rejects with the panel's error (the next open asks again).
   */
  vodInfo(req: VodInfoRequest): Promise<XtreamVodInfo | null> {
    return this.query.call('vodInfo', req);
  }

  /**
   * A show's seasons and episodes (step 27b): its Xtream panel's `get_series_info` through the
   * query worker, kept 24 h per show; `null` for a show with no panel or one the panel doesn't
   * know. Rejects with the panel's error (the next open asks again).
   */
  seriesInfo(req: SeriesInfoRequest): Promise<XtreamSeriesInfo | null> {
    return this.query.call('seriesInfo', req);
  }

  /**
   * The newest items of a kind across the sources, newest first ("Recently added", step 26e): the
   * lists each catalog keeps from its ingest, merged in the query worker (no chunk is read).
   */
  recent(req: RecentRequest): Promise<RecentItem[]> {
    return this.query.call('recent', req);
  }

  /**
   * The catalog items of ContentKeys, of one kind, in the order asked ("Continue watching", step
   * 27d): found by the query worker's key maps, read from their chunks; a key of a source not
   * listed, or of an item no longer in its catalog, finds nothing.
   */
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    return this.query.call('itemsByKey', req);
  }

  /**
   * The channel the user numbered `req.number` in one of `req.sources` (step 36b: number entry):
   * its stored address, the item as shown, and whether the user hid it; `null` when none has it.
   */
  numbered(req: NumberRequest): Promise<NumberedChannel | null> {
    return this.query.call('numbered', req);
  }

  /**
   * Where live channel `req.key` is stored now, and its item (step 68b1: a reminder's Watch plays
   * it from its group); `null` when no catalog holds it (its source removed, or the channel gone), or it is locked now.
   */
  located(req: LocateRequest): Promise<LocatedChannel | null> {
    return this.query.call('located', req);
  }

  /**
   * Unlocks the session with `pin` (step 38): the query worker checks it against the profile's
   * PIN; five wrong ones in a row make it wait a minute. The answer says how it went.
   */
  unlock(pin: string): Promise<UnlockAnswer> {
    return this.query.call('unlock', { pin });
  }

  /**
   * Whether `pin` is the PIN, the session left as it is (step 38c: Settings' "Parental control",
   * "Unlock channel"); wrong ones count towards `unlock`'s wait.
   */
  checkPin(pin: string): Promise<UnlockAnswer> {
    return this.query.call('checkPin', { pin });
  }

  /** Who's watching on this TV (step 81b1): a viewer's id, the main viewer's when none was chosen or it is gone. */
  viewer(): Promise<string> {
    return this.query.call('viewer');
  }

  /**
   * Makes viewer `id` the one watching (step 81c2: the start's picker): `profile()` is its view
   * after `ok`. Where the start asks the PIN for an adult (from a kids viewer, or with one in the
   * household, step 96u), it answers `pin` without `pin`, else `wrong` or `wait` as `checkPin`
   * does (the same tries and wait). `chosen`: an adult's session has just started the app again
   * by itself, so only leaving a kids viewer asks.
   */
  setViewer(id: string, pin?: string, chosen = false): Promise<ViewerAnswer> {
    return this.query.call('setViewer', { id, pin, chosen });
  }

  /**
   * A new adult viewer from the start's picker (step 96v): where the household has a PIN and a
   * kids viewer it answers as `setViewer` does without the right `pin`; `no-viewer`, not added.
   */
  addViewer(viewer: { id: string; name: string | null; colour: number }, pin?: string): Promise<ViewerAnswer> {
    return this.query.call('addViewer', { ...viewer, pin }).then((answer) => {
      if (answer.result === 'ok') this.options.onProfileChanged?.();
      return answer;
    });
  }

  /** Locks the session again (step 38: the app hidden, or "Lock again"). */
  relock(): Promise<void> {
    return this.query.call('relock');
  }

  /** Whether a PIN is set, whether the session is unlocked, and the kinds with something locked (step 38). */
  lockState(): Promise<LockState> {
    return this.query.call('lockState');
  }

  /**
   * Keeps `pin` as the PIN (step 38: a new salt and its hash in the profile). Resolves `false` for
   * one that isn't four digits; a changed profile is told to the backup schedule, as an edit is.
   * `proven` (step 96u3): the start's "Forgot your PIN?", after the login check's match alone; it
   * goes through while a kids viewer is the one stored.
   */
  setPin(pin: string, proven?: boolean): Promise<boolean> {
    return this.query.call('setPin', proven === true ? { pin, proven } : { pin }).then((changed) => {
      if (changed) this.options.onProfileChanged?.();
      return changed;
    });
  }

  /**
   * The PIN's file proof (step 96e, packages/data/src/file-proof.ts): the phone's file read through
   * in a fresh ingest worker for a sample of its addresses (nothing written, outside the refresh
   * slot, as `probe`), then whether one of the TV's file sources holds them all. The addresses
   * never leave the TV.
   */
  async fileMatches(feed: FileFeed): Promise<boolean> {
    const urls = await this.withIngestWorker((client) => client.call('fileSample', { file: feed }, { transfer: [feed.port as MessagePort] }));
    return this.query.call('fileMatches', { urls });
  }

  /**
   * The search screen's search (step 28a): the query worker's ranked hits over the active
   * catalogs (`SEARCH_LIMIT` at most by default), in `req.sources`' order. `cancel` drops a search
   * the text has moved past: one still waiting never scans, and its answer is never sent back.
   */
  find(req: SearchRequest, cancel?: CancelToken): Promise<SearchResult> {
    return cancel === undefined ? this.query.call('search', req) : this.query.call('search', req, { cancel });
  }

  /** The items at `refs` (a search's hits), `null` where the chunk or slot is gone (an older generation's). */
  items(refs: ItemRef[]): Promise<(CatalogItem | null)[]> {
    return this.query.call('items', { refs });
  }

  /** Searches every active generation and resolves the first `names` hits to display names. */
  async search(query: string, options: { limit?: number; names?: number } = {}): Promise<SearchSummary> {
    const result = await this.query.call('search', { query, limit: options.limit });
    const refs: ItemRef[] = result.hits.slice(0, options.names ?? 3).map((h) => ({
      src: h.src,
      kind: h.kind,
      gen: h.gen,
      catIdx: h.catIdx,
      chunk: h.chunk,
      slot: h.slot,
    }));
    const items = refs.length === 0 ? [] : await this.query.call('items', { refs });
    return {
      query: result.query,
      total: result.total,
      names: items.map((item) => (item === null ? '?' : item.name)),
      keys: items.map((item) => (item === null ? '' : item.key)),
      live: refs.map((r) => r.kind === 'live'),
    };
  }

  /**
   * A remote key was pressed. The UI turns busy at once (a running refresh pauses at its next
   * checkpoint) and idle again `idleMs` after the last key. Busy is sent once per burst of keys,
   * so the worker's own 15 s expiry still lets a refresh finish under endless key presses.
   */
  noteActivity(): void {
    if (this.disposed) return;
    if (!this.busyFlag) this.setBusy(true);
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      this.setBusy(false);
    }, this.options.idleMs ?? IDLE_MS);
  }

  /** Stops the query worker and any refresh. */
  dispose(): void {
    this.disposed = true;
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.clearFocus();
    this.queryClient?.close();
    this.queryWorker?.terminate();
    this.queryClient = null;
    this.queryWorker = null;
    this.extrasClient?.close();
    this.extrasWorker?.terminate();
    this.extrasClient = null;
    this.extrasWorker = null;
  }

  private queryClientOrStart(): DataClient {
    if (this.disposed) throw new Error('The data engine was disposed');
    if (this.queryClient === null) {
      const worker = this.options.startQueryWorker();
      this.queryWorker = worker;
      this.queryClient = createDataClient(worker);
      this.watch('query', worker);
    }
    return this.queryClient;
  }

  /**
   * The extras worker's client, starting the worker if none runs. A worker that dies has its calls
   * rejected (its client's handler), is reported (`watch`), ended, and forgotten: the next call
   * starts a fresh one. A new worker hears at once that keys are down.
   */
  private extrasClientOrStart(): ExtrasClient {
    if (this.disposed) throw new Error('The data engine was disposed');
    const start = this.options.startExtrasWorker;
    if (start === undefined) throw new Error('This data engine has no extras worker');
    if (this.extrasClient !== null) return this.extrasClient;
    const worker = start();
    const client = createExtrasClient(worker);
    this.extrasWorker = worker;
    this.extrasClient = client;
    this.watch('extras', worker);
    const failed = worker.onerror;
    worker.onerror = (event: ErrorEvent) => {
      if (failed !== null) failed.call(worker, event);
      if (this.extrasClient !== client) return;
      this.extrasClient = null;
      this.extrasWorker = null;
      client.close();
      worker.terminate();
    };
    if (this.busyFlag) client.call('setBusy', { busy: true }).catch(ignore);
    return client;
  }

  /** Stops the focus timer; a focus still waiting resolves with `null`. */
  private clearFocus(): void {
    if (this.focusTimer !== null) clearTimeout(this.focusTimer);
    this.focusTimer = null;
    const waiting = this.focusWaiting;
    this.focusWaiting = null;
    waiting?.(null);
  }

  private setBusy(busy: boolean): void {
    this.busyFlag = busy;
    this.sendBusy?.(busy);
    this.extrasClient?.call('setBusy', { busy }).catch(ignore);
    this.options.onBusy?.(busy);
  }

  /**
   * Takes the one refresh slot, then waits for the start-up prune (a prune would abandon a
   * refresh running next to it). The slot is taken first, so a second refresh can't slip in
   * behind the prune. A failed prune (no IndexedDB, say) fails the refresh with its own error.
   */
  private async claim(kind: 'catalog' | 'epg'): Promise<void> {
    if (this.slot !== null) throw new Error(`A ${this.slot === 'epg' ? 'guide' : 'catalog'} refresh is already running`);
    this.slot = kind;
    await this.start().catch(ignore);
  }

  private release(): void {
    this.slot = null;
    this.sendBusy = null;
  }

  /** Routes busy changes to the running refresh's worker; tells it at once if keys are down. */
  private busyTo(send: (busy: boolean) => void): void {
    this.sendBusy = send;
    if (this.busyFlag) send(true);
  }

  /** Runs `use` with a fresh ingest worker, then terminates it whatever happened. */
  private withIngestWorker<T>(use: (client: IngestClient) => Promise<T>): Promise<T> {
    return this.withWorker('ingest', this.options.startIngestWorker, createIngestClient, use);
  }

  /** One call in a backup worker started now and ended when it answers (step 32b). */
  private withBackupWorker<T>(use: (client: ReturnType<typeof createBackupClient>) => Promise<T>): Promise<T> {
    const start = this.options.startBackupWorker;
    if (start === undefined) return Promise.reject(new Error('This data engine has no backup worker'));
    return this.withWorker('backup', start, createBackupClient, use);
  }

  /**
   * Tells `onWorkerError` of `worker`'s uncaught errors (step 33c), after the client's own handler
   * (which fails its calls) has run. A report that throws is logged; the client's handler still ran.
   */
  private watch(name: WorkerName, worker: WorkerLike): void {
    const report = this.options.onWorkerError;
    if (report === undefined) return;
    const failed = worker.onerror;
    worker.onerror = (event: ErrorEvent) => {
      if (failed !== null) failed.call(worker, event);
      try {
        // (A worker whose script didn't load fires a plain `Event`: no message, no position.)
        report({ worker: name, message: event.message || '', line: event.lineno || 0, col: event.colno || 0 });
      } catch (error) {
        console.warn('A worker error was not reported', error);
      }
    };
  }

  /** Runs `use` with a fresh worker and its client, then terminates it whatever happened. */
  private async withWorker<C extends { close(): void }, T>(name: WorkerName, start: () => WorkerLike, wrap: (worker: WorkerLike) => C, use: (client: C) => Promise<T>): Promise<T> {
    const worker = start();
    const client = wrap(worker);
    this.watch(name, worker);
    try {
      return await use(client);
    } finally {
      client.close();
      worker.terminate();
    }
  }
}

function findGuide(status: EpgStatus, epgSrc: string): EpgStatus['guides'][number] | null {
  for (const g of status.guides) if (g.epgSrc === epgSrc) return g;
  return null;
}
