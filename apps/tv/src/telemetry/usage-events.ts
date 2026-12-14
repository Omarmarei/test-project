import type { ContentKind } from '@lablo/core';
import type { EpgRefreshResult, EpgStatus, IngestResult } from '@lablo/data';
import type { PlaybackError, PlayerReport } from '@lablo/player';
import type { TelemetryEvent } from '@lablo/protocol';
import type { TipAnswer } from '@lablo/protocol/telemetry-buckets';
import { countBucket, rateBucket, TIP_ANSWERS, TIP_IDS } from '@lablo/protocol/telemetry-buckets';
import type { RefreshDone } from '../data/engine';
import { eventMs } from './telemetry-events';

/**
 * The events of use (RELAY step 33b2, architecture.md §3.4): `play_result` and `stall` from the
 * player controller's reports, `ingest_done` and `epg_match` from the data engine's refreshes.
 * Plain objects in the shape `telemetryEventSchema` reads, as 33b1's start events: no URL, host,
 * name or login can be in them; their fields are kinds, buckets, times and short codes.
 *
 * Step 63a adds the setup funnel's steps main sees: `install` at each start, `first_source` at a
 * catalog read with items, `first_play` at a first frame. Main records each once a session; the
 * telemetry worker keeps each once an install and adds the day-7 return itself. Step 72c adds the
 * licence's: `trial_start` the first time it reads a trial, `locked` the first time it reads the
 * lock (`licenceStep`).
 */

/** A play's report (`PlayerReport` of type `play`). */
export type PlayReport = Extract<PlayerReport, { type: 'play' }>;
/** A stall's report. */
export type StallReport = Extract<PlayerReport, { type: 'stall' }>;

/** The funnel's steps main sees (step 63a; the licence's, step 72c); the telemetry worker adds `return_d7`. */
export type SeenStep = 'install' | 'first_source' | 'first_play' | 'trial_start' | 'locked';
/** Reports a funnel step main has seen, at a time. */
export type Funnel = (step: SeenStep, at: number) => void;

/**
 * The funnel's recorder for this session (step 63a): each step once, as a `funnel` event. The
 * telemetry worker drops a step this install has sent before, so a later session's repeat costs
 * only its few bytes.
 */
export function createFunnel(record: (event: TelemetryEvent) => void): Funnel {
  const seen: SeenStep[] = [];
  return (step, at) => {
    if (seen.indexOf(step) !== -1) return;
    seen.push(step);
    record({ kind: 'funnel', at, step });
  };
}

/** The funnel's step a licence state reaches (step 72c): a trial `trial_start`, the lock `locked`; none for the others. */
export function licenceStep(state: 'trial' | 'licensed' | 'locked' | 'exempt'): SeenStep | null {
  if (state === 'trial') return 'trial_start';
  return state === 'locked' ? 'locked' : null;
}

/** "What's new"'s tip ids (`new-<version>`, ../tips/whats-new.ts) all send `whats-new`: the batch names the version. */
const WHATS_NEW_PREFIX = 'new-';

/**
 * A one-time tip's `tip` event (step 96i6, ux-pass L2): the card's id from the protocol's list and
 * its answer, a button's (`show`, `later`, `ok`) or `closed` for any end the app made (the player
 * opened over it). `null` for an id the list doesn't hold: nothing of a tip's own text goes out.
 */
export function tipEvent(at: number, id: string, answer: string): TelemetryEvent | null {
  const tip = id.indexOf(WHATS_NEW_PREFIX) === 0 ? 'whats-new' : id;
  const ids: readonly string[] = TIP_IDS;
  const index = ids.indexOf(tip);
  if (index === -1) return null;
  const answers: readonly string[] = TIP_ANSWERS;
  // `timeout` and `replaced` (the alert host's own ends) never reach a tip's card today; they read `closed` too.
  return { kind: 'tip', at, id: TIP_IDS[index]!, answer: answers.indexOf(answer) === -1 ? 'closed' : (answer as TipAnswer) };
}

/** An error code's longest length (the protocol's `errorCode`). */
export const ERROR_CODE_MAX = 64;
/** What a code becomes when it isn't a plain token. */
export const OTHER_CODE = 'OTHER';
/** The most retries a stall reports (the schema's limit). */
export const STALL_ATTEMPTS_MAX = 100;

/** Whether `code` is a letter, a digit, `_` or `-`. */
function codeChar(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 45;
}

/**
 * An engine's or the watchdog's code as telemetry takes it: 1 to 64 letters, digits, `_` or `-`
 * (`MEDIA_ERR_NETWORK`, `PLAYER_ERROR_CONNECTION_FAILED`, `FROZEN`), anything else `OTHER`. No
 * `.`, although the protocol takes one: a dotted code could be a host. Nothing is replaced
 * character by character: what is left of a URL would still spell its host.
 */
export function errorCode(code: string): string {
  if (code.length === 0 || code.length > ERROR_CODE_MAX) return OTHER_CODE;
  for (let i = 0; i < code.length; i++) if (!codeChar(code.charCodeAt(i))) return OTHER_CODE;
  return code;
}

/** A play's error: its kind, its code as a token, and an `http` error's status. */
function playError(error: PlaybackError): { kind: PlaybackError['kind']; code: string; status?: number } {
  const out: { kind: PlaybackError['kind']; code: string; status?: number } = { kind: error.kind, code: errorCode(error.code) };
  const status = error.status ?? 0;
  if (error.kind === 'http' && status >= 100 && status <= 599 && Math.floor(status) === status) out.status = status;
  return out;
}

/** `play_result`: the engine, the container, the mode, the time to the first frame or the error given up on. */
export function playEvent(at: number, report: PlayReport): TelemetryEvent {
  return {
    kind: 'play_result',
    at,
    engine: report.engine,
    container: report.container,
    mode: report.mode,
    ttffMs: report.ttffMs === null ? null : eventMs(report.ttffMs),
    error: report.error === null ? null : playError(report.error),
  };
}

/** `stall`: recovered or given up, and its retries. */
export function stallEvent(at: number, report: StallReport): TelemetryEvent {
  return { kind: 'stall', at, recovered: report.recovered, attempts: Math.min(report.attempts, STALL_ATTEMPTS_MAX) };
}

/** The event of a player's report (`ControllerOptions.report`). */
export function playerEvent(at: number, report: PlayerReport): TelemetryEvent {
  return report.type === 'play' ? playEvent(at, report) : stallEvent(at, report);
}

/** Records a player's report as its event, and reports the funnel's `first_play` at a play whose first frame came. */
export function recordPlayer(at: number, report: PlayerReport, record: (event: TelemetryEvent) => void, reached: Funnel): void {
  record(playerEvent(at, report));
  if (report.type === 'play' && report.ttffMs !== null) reached('first_play', at);
}

/** The items of every kind in a catalog's counts. */
function itemCount(counts: IngestResult['counts']): number {
  let items = 0;
  for (const kind in counts) items += counts[kind as ContentKind] ?? 0;
  return items;
}

/**
 * `ingest_done` of a catalog refresh: the source's type (the phone's file is an `m3u`), its time,
 * the download's bytes and the items stored, as buckets. `null` when nothing was downloaded (a
 * 304): the event measures a download and its parse.
 */
export function catalogIngestEvent(at: number, source: 'xtream' | 'm3u' | 'm3u-file', result: Pick<IngestResult, 'elapsedMs' | 'fetch' | 'counts'>): TelemetryEvent | null {
  const fetched = result.fetch;
  if (fetched === null) return null;
  return { kind: 'ingest_done', at, source: source === 'xtream' ? 'xtream' : 'm3u', ms: eventMs(result.elapsedMs), bytes: countBucket(fetched.bytes), items: countBucket(itemCount(result.counts)) };
}

/**
 * `ingest_done` of each guide an EPG refresh downloaded: its time, its bytes, and the programmes
 * it read for the channels it feeds. A guide that failed or answered 304 has none.
 */
export function epgIngestEvents(at: number, result: Pick<EpgRefreshResult, 'outcomes'>): TelemetryEvent[] {
  const events: TelemetryEvent[] = [];
  result.outcomes.forEach((outcome) => {
    const read = outcome.result;
    if (read === null || read.fetch === null) return;
    const programmes = read.summary === null ? 0 : read.summary.programmes;
    events.push({ kind: 'ingest_done', at, source: 'epg', ms: eventMs(read.elapsedMs), bytes: countBucket(read.fetch.bytes), items: countBucket(programmes) });
  });
  return events;
}

/** Whether an EPG refresh changed which channels have a guide: a guide swapped in, deleted or moved. */
export function epgChanged(result: Pick<EpgRefreshResult, 'outcomes' | 'deleted' | 'reranked'>): boolean {
  return result.deleted.length > 0 || result.reranked.length > 0 || result.outcomes.some((outcome) => outcome.result !== null && outcome.result.status === 'committed');
}

/** `epg_match`: the share of `live` channels with a guide, `matched` of them (at most all: `rateBucket`). */
export function epgMatchEvent(at: number, live: number, matched: number): TelemetryEvent {
  return { kind: 'epg_match', at, rate: rateBucket(matched, live) };
}

/** What the guide match asks of the data engine (a `DataEngine` fits). */
export interface MatchEngine {
  epgStatus(): Promise<Pick<EpgStatus, 'sources' | 'matched'>>;
}

/**
 * The guide match now: the stored sources' live channels, and those the loaded guides give a
 * guide once combined (`EpgStatus.matched`). No chunk is walked: the query worker holds the
 * links, and the sources' records hold their counts. A link to a channel a newer catalog
 * dropped still counts until its guide is read again; the bucket stops at all. `null` with no
 * live channel.
 */
export async function epgMatch(engine: MatchEngine, at: number): Promise<TelemetryEvent | null> {
  const status = await engine.epgStatus();
  let live = 0;
  status.sources.forEach((source) => {
    live += source.counts.live ?? 0;
  });
  return live === 0 ? null : epgMatchEvent(at, live, status.matched);
}

/**
 * Records a refresh's events (`DataEngineOptions.onRefreshed`): a catalog's `ingest_done`, then the
 * funnel's `first_source` when it holds items (a 304's too); each guide's, then `epg_match` when the
 * refresh changed the match. Never throws: a count that fails is logged and records nothing.
 */
export async function recordRefresh(done: RefreshDone, engine: MatchEngine, record: (event: TelemetryEvent) => void, now: () => number, reached: Funnel): Promise<void> {
  try {
    const at = now();
    if (done.kind === 'catalog') {
      const event = catalogIngestEvent(at, done.source, done.result);
      if (event !== null) record(event);
      if (itemCount(done.result.counts) > 0) reached('first_source', at);
      return;
    }
    epgIngestEvents(at, done.result).forEach((event) => record(event));
    if (!epgChanged(done.result)) return;
    const match = await epgMatch(engine, at);
    if (match !== null) record(match);
  } catch (error) {
    console.warn('A refresh was not recorded', error);
  }
}
