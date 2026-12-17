/**
 * The sync on the TV (ADR-018 §C and §G; RELAY step 80e1b). The sync worker serves it
 * (`syncHandlers`): main starts one for each run (step 80e2), as the backup worker is started, so
 * no key leaves it.
 *
 * `run({base, on?, lang?})`:
 * - **"Keep this TV in sync"** (step 80f1, ADR-018 §G "Apply"): `on` turns it on or off first,
 *   kept as this TV's own answer (`tv.answers`, tv-answers.ts). Without a "yes" a run answers
 *   `off` before anything else: nothing pulled, pushed or committed, the profile kept as it is,
 *   and edits still stamped into the sync state for the run after it is on.
 * - **reads** in one transaction: the licence master (the seat's `tvId` and `secret`), the
 *   household (its key), the profile, `sync.ids` and the sections' states. `none`, with nothing
 *   sent, when there is no master, no household key (a restore that brought only the code: the
 *   licence worker derives it again) or no profile this version can read (a start that may still
 *   restore, or a newer app's). No readable `sync.ids` makes a first sync: the states are ignored.
 * - **pulls** with the revisions it has (`haveOf`). Household time is the answer's `now` at the
 *   request's midpoint on this TV's clock; the offset is kept in `sync.ids` for the writers' stamps.
 *   Each section is read against its base and the household's floor (`remoteOf`: a base at or
 *   below it predates a sweep and merges as a first sync, step 80e3) and merged (`planRun`).
 * - **pushes** each section the household lacks, sealed (`sealDoc`) on its slot's revision. One
 *   too large to seal is neither pushed nor committed (`too-large`), nor is any section when the
 *   server refuses the push (413: the household's caps).
 * - **commits** in one transaction over `profile` and `kv`, on the profile read there (`settle`):
 *   the profile with the merged sections applied (an apply that removes a source or more than
 *   `SYNC_SNAPSHOT_ITEMS` items keeps the profile it replaces as a `sync` snapshot, step 80f1),
 *   the states of the sections settled (pushed and
 *   `stored`, or with nothing to push), the ids and the offset. A section whose push met a
 *   `conflict` (another TV pushed first, or the household's slots were swept) keeps its
 *   state, and the run pulls again: `SYNC_PUSH_TRIES` tries in all, then `failed` (`conflict`).
 *   A commit that finds no profile it can read puts nothing; storage that is full ends the run
 *   (`failed`, `storage`).
 * - **a 401 or 404** (`gone`: the seat or the household is gone) forgets the ids and the sections'
 *   states (not this TV's answer). The profile stays as it is.
 * - **answers** `synced`, `too-large` or `failed`, each with what its commits changed (`changed`:
 *   the sections whose values changed, and the sources and guides added or removed, for step 80f's
 *   catalogs and query worker) and the sections of a newer format (`newer`: neither applied nor
 *   pushed); or `none`, `gone` or `off`.
 *
 * Answers never hold a URL, an id or a key: the app may log them.
 *
 * Worker code: no `split`, `Map` or `Set`, no array spread; own-property reads.
 */

import { guideSid, householdKeys, licenceKeys, newListId, sourceSid, syncKeys } from '@lablo/crypto';
import type { SyncKeys } from '@lablo/crypto';
import { SYNC_PUSH_TRIES } from '@lablo/protocol/sync-limits';
import type { ByteTransport } from './bytes';
import { LICENCE_HOUSEHOLD_KEY, readHousehold } from './household-record';
import { onSuccess, transact } from './idb';
import { LICENCE_MASTER_KEY, readKeptMaster } from './licence-master';
import type { ProfileDoc } from './profile';
import { getStoredProfile, putSyncedProfile, readableProfile } from './profile';
import { STORE } from './schema';
import { isQuotaError } from './storage-room';
import type { PushSlot, SyncFailure, SyncProof } from './sync-api';
import { SyncApi } from './sync-api';
import { own, put } from './sync-refs';
import type { Remote, RunPlan, SectionRun } from './sync-run';
import { haveOf, planRun, remoteOf, sealDoc, settle } from './sync-run';
import type { SectionName, SyncIds } from './sync-sections';
import type { SyncIdMakers } from './sync-sources';
import type { SectionState, SyncIdsRecord } from './sync-state';
import { SYNC_IDS_KEY, SYNC_STATE_SECTIONS, changedSections, sectionStateOf, syncIdsRecordOf, syncSectionKey } from './sync-state';
import type { Clock } from './throttle';
import { REAL_CLOCK } from './throttle';
import { TV_ANSWERS_KEY, readTvAnswers, saidYes } from './tv-answers';
import { putTvAnswer } from './tv-answers-store';

export interface SyncServiceOptions {
  openDb: () => Promise<IDBDatabase>;
  /** The API's transport (`fetchTransport` in the worker). */
  transport: ByteTransport;
  /** This TV's clock: the requests' time limit, household time and the profile's save time (default the real one). */
  clock?: Clock;
}

/** One run of the sync worker. */
export interface SyncRunRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  readonly base: string;
  /** Turns "Keep this TV in sync" on or off first (step 80f1; this TV's answer). */
  readonly on?: boolean;
  /** With `on`: the language the switch was shown in, kept with the answer. */
  readonly lang?: string;
}

/** Why a run ended before every section was settled. */
export type SyncRunFailure = 'network' | 'timeout' | 'status' | 'answer' | 'conflict' | 'storage';

/** Local ids a run's commits added to the profile or removed from it. */
export interface SyncIdChanges {
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** What a run's commits changed in the profile (step 80f loads and clears catalogs from it). */
export interface SyncChanged {
  /** The sections whose values changed, in stamping order (`changedSections`). */
  readonly sections: readonly SectionName[];
  readonly sources: SyncIdChanges;
  readonly guides: SyncIdChanges;
}

/** A run that reached the server. */
export interface SyncRunDone {
  readonly state: 'synced' | 'too-large' | 'failed';
  /** `failed`'s reason; `null` otherwise. */
  readonly failure: SyncRunFailure | null;
  readonly changed: SyncChanged;
  /** The sections of a newer format: neither applied nor pushed ("Update Lablo to keep this TV in sync"). */
  readonly newer: readonly SectionName[];
}

/** `off`: this TV hasn't said yes to the sync (step 80f1), so nothing was read from the server or sent. */
export type SyncRunResult = SyncRunDone | { readonly state: 'none' } | { readonly state: 'gone' } | { readonly state: 'off' };

const NO_IDS: SyncIds = { sources: {}, lists: {}, guides: {} };

const ORIGIN = /^https?:\/\/[^/?#\s]+$/i;

function checkRequest(request: SyncRunRequest): void {
  // (`exec` reads anything that isn't text as text, which never matches.)
  if (typeof request !== 'object' || request === null || ORIGIN.exec(request.base) === null) throw new TypeError("A sync run's base is the API's http(s) origin");
  if (request.on !== undefined && (typeof request.on !== 'boolean' || typeof request.lang !== 'string')) throw new TypeError("A sync run's switch is on or off, in a language");
}

/** What a run reads before it pulls. */
interface RunRead {
  readonly master: Uint8Array;
  readonly householdKey: Uint8Array;
  readonly profile: ProfileDoc;
  /** `null`: a first sync. */
  readonly record: SyncIdsRecord | null;
  readonly states: { readonly [S in SectionName]?: SectionState };
}

/** The keys `run` reads from `kv`. */
function readKeys(): string[] {
  const keys = [TV_ANSWERS_KEY, LICENCE_MASTER_KEY, LICENCE_HOUSEHOLD_KEY, SYNC_IDS_KEY];
  for (const section of SYNC_STATE_SECTIONS) keys.push(syncSectionKey(section));
  return keys;
}

/** Everything a run reads, in one transaction; `off` or `null` when it can't run (see the header). */
function readRun(db: IDBDatabase): Promise<RunRead | 'off' | null> {
  return transact<RunRead | 'off' | null>(db, [STORE.profile, STORE.kv], 'readonly', (tx, done) => {
    done(null);
    const kv = tx.objectStore(STORE.kv);
    const keys = readKeys();
    const values: Record<string, unknown> = {};
    let stored: unknown;
    let left = keys.length + 1;
    const finish = (): void => {
      left -= 1;
      if (left > 0) return;
      if (!saidYes(readTvAnswers(own(values, TV_ANSWERS_KEY)), 'sync')) {
        done('off');
        return;
      }
      const kept = readKeptMaster(own(values, LICENCE_MASTER_KEY));
      const household = readHousehold(own(values, LICENCE_HOUSEHOLD_KEY));
      const profile = readableProfile(stored);
      if (kept === null || household === null || household.key === null || profile === null) return;
      const record = syncIdsRecordOf(own(values, SYNC_IDS_KEY));
      const states: { [S in SectionName]?: SectionState } = {};
      if (record !== null) {
        for (const section of SYNC_STATE_SECTIONS) {
          const state = sectionStateOf(own(values, syncSectionKey(section)), section);
          if (state !== null) states[section] = state;
        }
      }
      done({ master: kept.master, householdKey: household.key, profile, record, states });
    };
    for (const key of keys) {
      onSuccess(kv.get(key), (value) => {
        put(values, key, value);
        finish();
      });
    }
    getStoredProfile(tx.objectStore(STORE.profile), (doc) => {
      stored = doc;
      finish();
    });
  });
}

/** Keeps "Keep this TV in sync" as this TV's answer. */
function keepOn(db: IDBDatabase, on: boolean, at: number, lang: string): Promise<void> {
  return transact(db, STORE.kv, 'readwrite', (tx) => putTvAnswer(tx.objectStore(STORE.kv), ['sync'], { yes: on, at, lang }));
}

/** Forgets the sync state's records (a 401 or 404), not this TV's answer: the next sync after a join is a first sync. */
function forget(db: IDBDatabase): Promise<void> {
  return transact(db, STORE.kv, 'readwrite', (tx) => {
    const kv = tx.objectStore(STORE.kv);
    kv.delete(SYNC_IDS_KEY);
    for (const section of SYNC_STATE_SECTIONS) kv.delete(syncSectionKey(section));
  });
}

function makersOf(idKey: Uint8Array): SyncIdMakers {
  return { sourceSid: (identity) => sourceSid(idKey, identity), guideSid: (link) => guideSid(idKey, link), listId: newListId };
}

function proofOf(read: RunRead): SyncProof {
  const seat = licenceKeys(read.master);
  const household = householdKeys(read.householdKey);
  return { tvId: seat.tvId, secret: seat.secret, householdId: household.householdId, auth: household.auth };
}

/** Household time less this TV's clock: the answer's `now` at the request's midpoint. */
function offsetOf(now: number, sentAt: number, answeredAt: number): number {
  return now - Math.round((sentAt + answeredAt) / 2);
}

/** The ids in `after` and not in `before`. */
function missing(after: readonly { readonly id: string }[], before: readonly { readonly id: string }[]): string[] {
  const out: string[] = [];
  for (const one of after) if (!before.some((other) => other.id === one.id)) out.push(one.id);
  return out;
}

/** The run's changes so far, across its commits. */
class Changes {
  private readonly sections: Record<string, true> = {};
  private readonly sourceIds = { added: [] as string[], removed: [] as string[] };
  private readonly guideIds = { added: [] as string[], removed: [] as string[] };

  add(before: ProfileDoc, after: ProfileDoc): void {
    if (before === after) return;
    for (const section of changedSections(before, after)) put(this.sections, section, true);
    join(this.sourceIds.added, missing(after.sources, before.sources));
    join(this.sourceIds.removed, missing(before.sources, after.sources));
    join(this.guideIds.added, missing(after.guides, before.guides));
    join(this.guideIds.removed, missing(before.guides, after.guides));
  }

  get(): SyncChanged {
    const sections = SYNC_STATE_SECTIONS.filter((section) => own(this.sections, section) === true);
    return { sections, sources: { added: this.sourceIds.added.slice(), removed: this.sourceIds.removed.slice() }, guides: { added: this.guideIds.added.slice(), removed: this.guideIds.removed.slice() } };
  }
}

function join(into: string[], ids: readonly string[]): void {
  for (const id of ids) if (into.indexOf(id) === -1) into.push(id);
}

/** One try's push: the sections sent and their slots. */
interface Pushing {
  readonly sections: SectionName[];
  readonly slots: Record<string, PushSlot>;
  /** A section too large to seal. */
  readonly tooLarge: boolean;
}

export class SyncService {
  private readonly clock: Clock;
  private readonly api: SyncApi;

  constructor(private readonly options: SyncServiceOptions) {
    this.clock = options.clock ?? REAL_CLOCK;
    this.api = new SyncApi(options.transport, this.clock);
  }

  /** One sync run; see the module's comment. */
  async run(request: SyncRunRequest): Promise<SyncRunResult> {
    checkRequest(request);
    const db = await this.options.openDb();
    try {
      // (Off, the read answers `off` at once.)
      if (request.on !== undefined) await keepOn(db, request.on, this.clock.now(), request.lang!);
      return await this.runIn(db, request.base);
    } finally {
      db.close();
    }
  }

  private async runIn(db: IDBDatabase, base: string): Promise<SyncRunResult> {
    const changes = new Changes();
    let newer: readonly SectionName[] = [];
    const done = (state: SyncRunDone['state'], failure: SyncRunFailure | null): SyncRunDone => ({ state, failure, changed: changes.get(), newer });
    const end = async (failure: SyncFailure): Promise<SyncRunResult> => {
      if (failure !== 'gone') return failure === 'too-large' ? done('too-large', null) : done('failed', failure);
      await forget(db);
      return { state: 'gone' };
    };
    for (let tries = 1; ; tries++) {
      const read = await readRun(db);
      if (read === 'off') return { state: 'off' };
      if (read === null) return { state: 'none' };
      const keys = syncKeys(read.householdKey, SYNC_STATE_SECTIONS);
      const make = makersOf(keys.idKey);
      const proof = proofOf(read);
      const sentAt = this.clock.now();
      const pulled = await this.api.pull(base, proof, haveOf(read.states, keys.slots));
      if (!pulled.ok) return end(pulled.failure);
      let offset = offsetOf(pulled.now, sentAt, this.clock.now());
      const remotes: { [S in SectionName]?: Remote } = {};
      for (const section of SYNC_STATE_SECTIONS) {
        const state = read.states[section];
        remotes[section] = remoteOf(section, state === undefined ? null : state.base, own(pulled.slots, keys.slots[section] as string), keys.keys[section] as Uint8Array, pulled.floor);
      }
      const plan = planRun(read.profile, read.states, read.record === null ? NO_IDS : read.record.ids, remotes, make, this.clock.now() + offset);
      newer = plan.newer;
      const runs: { [S in SectionName]?: SectionRun } = {};
      const pushing = this.toPush(plan, keys, runs);
      let conflicts = 0;
      let refused: SyncFailure | null = null;
      if (pushing.sections.length > 0) {
        const pushedAt = this.clock.now();
        const pushed = await this.api.push(base, proof, pushing.slots);
        if (!pushed.ok && pushed.failure === 'gone') return end('gone');
        if (!pushed.ok) refused = pushed.failure;
        else {
          offset = offsetOf(pushed.now, pushedAt, this.clock.now());
          for (const section of pushing.sections) {
            const answer = own(pushed.slots, keys.slots[section] as string);
            const one = plan.sections[section];
            if (one === undefined || one.merged.push === null) continue;
            if (answer !== undefined && answer.state === 'stored') runs[section] = { local: one.local, doc: one.merged.push, joined: one.merged.joined };
            else conflicts += 1;
          }
        }
      }
      try {
        await this.commit(db, plan, runs, make, offset, changes);
      } catch (error) {
        if (isQuotaError(error)) return done('failed', 'storage');
        throw error;
      }
      if (refused !== null) return end(refused);
      if (pushing.tooLarge) return done('too-large', null);
      if (conflicts === 0) return done('synced', null);
      if (tries >= SYNC_PUSH_TRIES) return done('failed', 'conflict');
    }
  }

  /** The sections to push, sealed; those with nothing to push go into `runs` as settled. */
  private toPush(plan: RunPlan, keys: SyncKeys, runs: { [S in SectionName]?: SectionRun }): Pushing {
    const sections: SectionName[] = [];
    const slots: Record<string, PushSlot> = {};
    let tooLarge = false;
    for (const section of SYNC_STATE_SECTIONS) {
      const one = plan.sections[section];
      if (one === undefined) continue;
      const { local, merged } = one;
      if (merged.push === null) {
        runs[section] = { local, doc: merged.doc, joined: merged.joined };
        continue;
      }
      const envelope = sealDoc(merged.push, keys.keys[section] as Uint8Array);
      if (envelope === null) {
        tooLarge = true;
        continue;
      }
      put(slots, keys.slots[section] as string, { base: merged.doc.rev, envelope });
      sections.push(section);
    }
    return { sections, slots, tooLarge };
  }

  /** Commits `runs` on the profile read now (see the module's comment); nothing when there are none. */
  private async commit(db: IDBDatabase, plan: RunPlan, runs: { readonly [S in SectionName]?: SectionRun }, make: SyncIdMakers, offset: number, changes: Changes): Promise<void> {
    if (Object.keys(runs).length === 0) return;
    const profiles = await transact<{ before: ProfileDoc; after: ProfileDoc } | null>(db, [STORE.profile, STORE.kv], 'readwrite', (tx, done) => {
      done(null);
      const now = this.clock.now();
      putSyncedProfile(tx.objectStore(STORE.profile), now, (profile) => {
        if (profile === null) return null;
        const settled = settle(profile, runs, plan.ids, make, now + offset);
        const kv = tx.objectStore(STORE.kv);
        for (const section of SYNC_STATE_SECTIONS) {
          const state = settled.states[section];
          if (state !== undefined) kv.put(state, syncSectionKey(section));
        }
        kv.put({ ids: settled.ids, offset } satisfies SyncIdsRecord, SYNC_IDS_KEY);
        done({ before: profile, after: settled.profile });
        return { doc: settled.profile, snapshot: settled.snapshot };
      });
    });
    // Counted once the transaction is done: an aborted commit changed nothing.
    if (profiles !== null) changes.add(profiles.before, profiles.after);
  }
}

/** The sync worker's RPC methods (sync.worker.ts). */
export function syncHandlers(options: SyncServiceOptions) {
  const service = new SyncService(options);
  return {
    run: (request: SyncRunRequest): Promise<SyncRunResult> => service.run(request),
  };
}
