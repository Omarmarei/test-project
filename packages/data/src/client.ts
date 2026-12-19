/**
 * The UI's side of the data workers: typed RPC clients over the query worker, the ingest worker,
 * the EPG worker, the config worker, the pair worker, the backup worker, the telemetry worker, the
 * extras worker, the licence worker, the companion worker and the sync worker (architecture.md
 * §1.2, §3.3 A, B and C, §3.4, §3.5; RELAY steps 62b, 72a, 77c2a and 80e2).
 * `ui` imports only this part of `@lablo/data`.
 */

export type { EpgCatalogSource, EpgDueReason, EpgGuide, GuideWithoutLink, StoredGuide, UserGuide } from './epg-sources';
// Pure helpers the app decides EPG refreshes with (no data module behind them).
export { EPG_AHEAD_MS, EPG_OFFSET_MAX, EPG_OFFSET_STEP, EPG_REFRESH_MS, EPG_RETRY_MS, epgGuides, epgOffsetsOf, epgRefreshDue, isEpgOffset } from './epg-sources';

import type { BackupEvents, backupHandlers } from './backup-service';
import type { ConfigEvents, configHandlers } from './config-service';
import type { LicenceEvents, licenceHandlers } from './licence-service';
import type { pairHandlers } from './pair-service';
import type { HelperListenerEvents, helperListenerHandlers } from './helper-listener';
import type { RelayEvents, relayHandlers } from './relay-service';
import type { EpgEvents, EpgService } from './epg-service';
import type { ExtrasService } from './extras-service';
import type { IngestEvents, IngestService } from './ingest-service';
import type { QueryService } from './query-service';
import type { syncHandlers } from './sync-service';
import type { telemetryHandlers } from './telemetry-service';
import type { RpcPort } from './rpc';
import { RpcClient } from './rpc';

// The favourites lists and the live groups as main reads them (step 35a): favourite-lists.ts imports
// nothing and uses nothing Babel polyfills; the edits themselves are the query worker's.
export type { FavouriteList, GroupRef } from './favourite-lists';
export { sourceFavouriteCount } from './source-removal';
export { LIST_NAME_MAX, MAX_FAVOURITES, MAX_FAVOURITE_LISTS, MAX_LIST_ITEMS, favouriteListsOf, groupId, groupOrderOf, hiddenGroupsOf } from './favourite-lists';
export type { FavouriteChange, FavouriteItem, GroupChange } from './favourite-edits';
// The changed channels as main and settings.js read them (step 36a): channel-edits.ts imports
// nothing at run time and uses nothing Babel polyfills; the edits are the query worker's.
export type { ChannelEdit } from './channel-edits';
export { CHANNEL_NAME_MAX, CHANNEL_NUMBER_MAX, MAX_CHANNEL_EDITS, channelEditsOf, cleanNamesOn, shownChunks } from './channel-edits';
export type { ChannelChange } from './channel-changes';

// A source without its login (step 32d4a): logins.ts imports no data module.
export type { LinkWithoutLogin, RefreshSource } from './logins';
export { lacksLogin } from './logins';

// The ingest's version (a constant of its own module): the refresh schedule refreshes a catalog an
// older version built (step 26e).
export { INGEST_VERSION } from './ingest-version';
// "Recently added"'s types (step 26e).
export type { RecentItem } from './recent';
export type { RecentRequest } from './query-service';
// "Continue watching"'s lookup by key (step 27d).
export type { KeyItemsRequest } from './query-service';
// Number entry's lookup of a user's number (step 36a2).
export type { NumberRequest, NumberedChannel } from './query-service';
// A reminder's Watch (step 68b1): a live channel's place by its key.
export type { LocateRequest, LocatedChannel, ProgrammeMatch, ProgrammeMatches, ProgrammeMatchesRequest } from './query-service';
// Parental control (step 38): parental.ts imports nothing at run time and uses nothing Babel
// polyfills; the PIN's hash and the locks are the query worker's.
export type { LockState, UnlockAnswer, ViewerAnswer } from './query-service';
export type { GroupLock, LockRef, ParentalChange, ParentalState } from './parental';
export { PIN_LENGTH, isPin, parentalOf } from './parental';
// Reminders (step 68a): reminders.ts imports nothing at run time, so main reads them as stored.
export type { Reminder, ReminderChange, ReminderSkip } from './reminders';
export { MAX_REMINDERS, MAX_REMINDER_SKIPS, REMINDER_AUTO_AHEAD_MS, REMINDER_AUTO_MAX, REMINDER_TITLE_MAX, applyReminderChange, reminderSkipsAfter, reminderSkipsOf, remindersOf } from './reminders';
// The followed texts (step 68d1): follows.ts imports nothing, so settings.js reads them as stored.
export type { Follow, FollowChange } from './follows';
export { FOLLOW_TEXT_MAX, MAX_FOLLOWS, followText, followsOf, sameFollow, titleFollow } from './follows';
// The prayer settings (step 69e1): prayer.ts imports nothing at run time, so main and settings.js read them as stored.
export type { AlertedPrayer, PrayerAlert, PrayerAlertKind, PrayerCity, PrayerDoc, StoredHighLatitude } from './prayer';
export { ALERTED_PRAYERS, PRAYER_ADJUST_MAX, PRAYER_ALERT_DEFAULT, PRAYER_ALERT_KINDS, PRAYER_ALERT_MINUTES, PRAYER_LABEL_MAX, PRAYER_METHOD_NAMES, applyPrayer, applyPrayerOff, prayerOf, prayerOffOf, samePrayer } from './prayer';
// The Hijri date's settings (step 69f2): hijri.ts imports nothing, so main and settings.js read them as stored.
export type { HijriDoc } from './hijri';
export { applyHijri, hijriOf, sameHijri } from './hijri';
// What was watched (step 92c): watched.ts imports nothing, so main reads it as stored.
export type { WatchedEntry, WatchedKind } from './watched';
export { watchedOf } from './watched';
// The trial's warning shown (step 96h2): trial-warned.ts imports nothing, so main reads it as stored.
export type { TrialWarnedDoc } from './trial-warned';
export { trialWarnedOf } from './trial-warned';
// The tips shown on this TV (step 96i1): tips.ts imports nothing, so main reads them as stored.
export { MAX_TIPS, isTipId, tipsShownOf } from './tips';
// Recent searches (step 96p3): searches.ts imports nothing, so main reads them as stored.
export { MAX_SEARCHES, searchesOf, withSearch } from './searches';

// The signed config's policy as the app keeps and enforces it (steps 30b2 and 30c): config-policy.ts
// and config-constants.ts import no schema, so main gets none of the config worker's code.
export type { ConfigPlatform, ConfigPolicy, PolicyMessage, PolicyRule } from './config-policy';
export { KILL_STRENGTH, neverOnlinePolicy, noPolicy, policyStops } from './config-policy';
// Where the config says Lablo is offered: main asks it of the TV's store country.
export { offeredIn } from '@lablo/protocol/rules';
export { CONFIG_REFRESH_MS, CONFIG_RETRY_MS, MAX_NOTICES, isRuleId } from './config-constants';
export type { ConfigEvents, ConfigFailure, ConfigResult, ConfigRunRequest, ConfigStatus } from './config-service';

// Cancel tokens and the errors calls reject with (rpc.ts is bundled here anyway): the app cancels
// a refresh and reads its error code without importing the package index (step 13b).
export type { CancelToken } from './rpc';
export { CancelError, CancelSource, RpcError } from './rpc';

/** The query worker's RPC methods. */
export type QueryHandlers = ReturnType<QueryService['handlers']>;

/** Calls the query worker: `client.call('search', { query })`. */
export type DataClient = RpcClient<QueryHandlers>;

/**
 * Wraps a started query worker (or any port serving `QueryService`). If the worker dies, every
 * pending and later call rejects with its error.
 */
export function createDataClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): DataClient {
  const client = new RpcClient<QueryHandlers>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Query worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

/** The ingest worker's RPC methods. */
export type IngestHandlers = ReturnType<IngestService['handlers']>;

/** Calls an ingest worker: `client.call('run', { job }, { cancel })`, events `progress` and `swapped`. */
export type IngestClient = RpcClient<IngestHandlers, IngestEvents>;

/**
 * Wraps a started ingest worker. If the worker dies (or is terminated mid-refresh), pending
 * calls reject; the refresh's half-written generation is pruned by the next one.
 */
export function createIngestClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): IngestClient {
  const client = new RpcClient<IngestHandlers, IngestEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Ingest worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

/** The EPG worker's RPC methods. */
export type EpgHandlers = ReturnType<EpgService['handlers']>;

/** Calls an EPG worker: `client.call('run', { job }, { cancel })`, events `progress` and `swapped`. */
export type EpgClient = RpcClient<EpgHandlers, EpgEvents>;

/** Wraps a started EPG worker. If it dies mid-refresh, the next refresh prunes what it left. */
export function createEpgClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): EpgClient {
  const client = new RpcClient<EpgHandlers, EpgEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`EPG worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

/** The config worker's RPC methods. */
export type ConfigHandlers = ReturnType<typeof configHandlers>;

/** Calls a config worker: `client.call('run', request)`, event `cached` first. */
export type ConfigClient = RpcClient<ConfigHandlers, ConfigEvents>;

/** Wraps a started config worker. If it dies, the run rejects; the cached copy is untouched. */
export function createConfigClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): ConfigClient {
  const client = new RpcClient<ConfigHandlers, ConfigEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Config worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

export type { PairCode, PairFailure, PairFileFailure, PairFileResult, PairOpenResult, PairPollResult, PairStatusResult } from './pair-service';
// The phone's file as the ingest worker gets it (RELAY step 31d2a): a port and the plain length.
export type { FileFeed } from './file-feed';
// A file the phone itself holds (step 103a2b), as the same feed.
export { fetchedFileFeed } from './file-feed';
export { PAIR_POLL_MS, PAIR_RETRY_MS, PAIR_TIMEOUT_MS } from './pair-constants';

/** The pair worker's RPC methods (pair.worker.ts, RELAY step 31c1). */
export type PairHandlers = ReturnType<typeof pairHandlers>;

/** Calls a pair worker: `open`, `poll`, `file`, `status`, `close`. */
export type PairClient = RpcClient<PairHandlers>;

/** Wraps a started pair worker. If it dies, the pending calls reject (the screen makes a new code). */
export function createPairClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): PairClient {
  const client = new RpcClient<PairHandlers>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Pair worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

// The backup (RELAY steps 32b and 32c1): the requests and the answers; no key leaves the worker.
export type { BackupCallRequest, BackupCodeRequest, BackupEvents, BackupFailure, BackupPrepareRequest, BackupPrepareResult, BackupRestoreResult, BackupSource, BackupStatus, BackupSwitchRequest, BackupSwitchResult, BackupUploadResult } from './backup-service';

/** The backup worker's RPC methods (backup.worker.ts, RELAY step 32b). */
export type BackupHandlers = ReturnType<typeof backupHandlers>;

/** Calls a backup worker: `prepare`, `upload` or `restore`, event `progress` (scrypt's). */
export type BackupClient = RpcClient<BackupHandlers, BackupEvents>;

// Telemetry (RELAY step 33b1): the request and the answer.
export type { DiagParts, DiagSendRequest, DiagSendResult, TelemetryEraseResult, TelemetrySendRequest, TelemetrySendResult } from './telemetry-service';

/** The telemetry worker's RPC methods (telemetry.worker.ts, RELAY step 33b1). */
export type TelemetryHandlers = ReturnType<typeof telemetryHandlers>;

/** Calls a telemetry worker: `send`. */
export type TelemetryClient = RpcClient<TelemetryHandlers>;

/** Wraps a started telemetry worker. If it dies, the send rejects; the queue in `kv` stays. */
export function createTelemetryClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): TelemetryClient {
  const client = new RpcClient<TelemetryHandlers>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Telemetry worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

// The sync (RELAY steps 80e1b and 80e2): one run's request and its answer; no key leaves the worker.
export type { SyncChanged, SyncIdChanges, SyncRunDone, SyncRunFailure, SyncRunRequest, SyncRunResult } from './sync-service';

/** The sync worker's RPC methods (sync.worker.ts, RELAY step 80e1b). */
export type SyncHandlers = ReturnType<typeof syncHandlers>;

/** Calls a sync worker: `run`. */
export type SyncClient = RpcClient<SyncHandlers>;

/** Wraps a started sync worker. If it dies, the run rejects; what its commits kept stays kept. */
export function createSyncClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): SyncClient {
  const client = new RpcClient<SyncHandlers>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Sync worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

/** Wraps a started backup worker. If it dies, the call rejects; what it kept stays kept. */
export function createBackupClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): BackupClient {
  const client = new RpcClient<BackupHandlers, BackupEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Backup worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

// The licence (RELAY step 72a): the run's request and its answer, which main reads as a small state.
export type {
  LicenceAgreed,
  LicenceDataRequest,
  LicenceDataResult,
  LicenceEraseResult,
  LicenceFailure,
  LicenceHeldCount,
  LicenceLinkFailure,
  LicenceLinkProgress,
  LicenceLinkRequest,
  LicenceLinkResult,
  LicencePaymentStartRequest,
  LicencePaymentStartResult,
  LicencePurchase,
  LicenceRemoveRequest,
  LicenceResult,
  LicenceRunRequest,
  LicenceSamsungRequest,
  LicenceSamsungResult,
  LicenceSeat,
  LicenceSeatsRequest,
  LicenceSeatsResult,
  LicenceTokenSource,
} from './licence-service';
export type { LicenceHeld, LicenceLockReason, LicenceStatus, LicenceViewState, ServerReach } from './licence-state';
export type { PolicyLicence } from './config-policy';

/** The licence worker's RPC methods (licence.worker.ts, RELAY step 72a). */
export type LicenceHandlers = ReturnType<typeof licenceHandlers>;

/** Calls a licence worker: `run`, event `cached` first. */
export type LicenceClient = RpcClient<LicenceHandlers, LicenceEvents>;

/** Wraps a started licence worker. If it dies, the run rejects; what it kept stays kept. */
export function createLicenceClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): LicenceClient {
  const client = new RpcClient<LicenceHandlers, LicenceEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Licence worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

// The companion worker (RELAY step 77c2a, ADR-017 "The TV's client"): the room's answer, the
// client's events and what the app answers with. Types only: the client's code stays in the worker.
export type { RelayAnswer, RelayCodeResult, RelayEndReason, RelayEvents, RelayFailure, RelayField, RelayKey, RelayOpenResult, RelayRequest, RelayTrustRequest, RelayTrustResult } from './relay-service';
// The family helpers (step 79a1): Settings › Family helpers' rows.
export type { HelperListItem } from './helper-record';

/** The companion worker's RPC methods (relay.worker.ts, RELAY step 77c2a). */
export type RelayHandlers = ReturnType<typeof relayHandlers>;

/** Calls a companion worker: `open`, `take`, `refuse`, `answer`, `field`, `close`; events `link`, `hello`, `request`, `left`, `ended`. */
export type RelayClient = RpcClient<RelayHandlers, RelayEvents>;

/** Wraps a started companion worker. If it dies, the pending calls reject (the app opens a new room). */
export function createRelayClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): RelayClient {
  const client = new RpcClient<RelayHandlers, RelayEvents>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Relay worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}

// The helper listener (step 79b2b; main's side in step 79b3a): the same worker bundle, an instance
// of its own that serves `helperListenerHandlers`. What `listen` found and the listener's events.
export type { HelperListenResult, HelperListenerEvents } from './helper-listener';

/** The helper listener's RPC methods (relay.worker.ts). */
export type HelperListenerHandlers = ReturnType<typeof helperListenerHandlers>;

/** Calls a relay worker started for listening: `listen`, `helpersChanged`, `answerHelper`, `stopListening`; events `helper`, `helperLeft`, `helperRequest`, `stopped`. */
export type HelperListenerClient = RpcClient<HelperListenerHandlers, HelperListenerEvents>;

/** Wraps a relay worker started for listening, as `createRelayClient` does (the same port and failure). */
export function createHelperListenerClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): HelperListenerClient {
  return createRelayClient(port) as unknown as HelperListenerClient;
}

// The extras worker (RELAY steps 62b and 68c): the scan's request and its answer, and an answer given at this TV.
export type { GuideScanFound, GuideScanRequest, GuideScanResult, TextScan, TvAnswerRequest } from './extras-service';
export type { TvAnswers } from './tv-answers';
export type { TvTexts } from './tv-answers-store';
export { answeredYes, readTvAnswers, saidYes } from './tv-answers';

/** The extras worker's RPC methods (extras.worker.ts, RELAY step 62b). */
export type ExtrasHandlers = ReturnType<ExtrasService['handlers']>;

/** Calls the extras worker: `scan`, `setBusy`, `answerTv`. */
export type ExtrasClient = RpcClient<ExtrasHandlers>;

/**
 * Wraps a started extras worker. If it dies (an out-of-memory on a big scan), every pending and
 * later call rejects with its error; the app starts a fresh one for the next call.
 */
export function createExtrasClient(port: RpcPort & { onerror?: ((event: ErrorEvent) => void) | null }): ExtrasClient {
  const client = new RpcClient<ExtrasHandlers>(port);
  if ('onerror' in port) {
    port.onerror = (event: ErrorEvent) => {
      client.fail(new Error(`Extras worker failed: ${event.message || 'unknown error'}`));
    };
  }
  return client;
}
