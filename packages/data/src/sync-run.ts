/**
 * One sync run's pure parts (ADR-018 §E and §G; RELAY step 80e1a). The sync service (step 80e1b)
 * does the I/O around them: it reads the state and the profile, pulls with the revisions it has
 * (`haveOf`), reads each slot against its base (`remoteOf`, opening it with `openSlot`), merges
 * every section (`planRun`), pushes what the household lacks (`sealDoc`), and commits what
 * `settle` returns in one transaction, on the profile read there.
 *
 * - **The household's side** (`remoteOf`): a slot the pull didn't list is empty (or swept), at the
 *   household's floor (step 80e3). A base at or below the floor predates a sweep, and one above
 *   the slot's revision means a server sending an old copy: either way the household's document
 *   doesn't descend from the base, so the section merges as a first sync (`first`: a union, this
 *   TV's side still its base with its changes). A slot without its envelope when this TV lacks that
 *   revision is skipped. A `newer` section is neither applied nor pushed.
 * - **The run's ids** (`planRun`): `syncIds` with the household's `sources` as pulled (else as last
 *   seen), so a source without its login matches the household's entry before its items are sent.
 * - **Opening a slot** (`openSlot`): an envelope that doesn't open with its section's key, isn't
 *   gzip and JSON, unpacks past `SYNC_PLAIN_MAX_BYTES`, isn't a document of that section, or names another revision than its slot's is
 *   `unreadable`: it is merged as no document and written over at this TV's next push, on the
 *   slot's revision. A higher format (`v`) is `newer`: that section is neither applied nor pushed.
 * - **This TV's side** (`localOf`): with a base, the base and its changes, stamped again with the
 *   run's ids (so the items of a source or list that only now has a household id are sent in this
 *   run) and clamped to household time (`clampStamps`). Without one (a first sync), the profile's
 *   values with their own times (`firstSyncDoc`).
 * - **The merge** (`mergeOne`): the section's layout, then the tombstones past `SYNC_KEEP_DAYS`
 *   pruned. A push is needed when the household has no document there or another one.
 * - **The commit** (`settle`): each section's new base is the document as stored (or the
 *   household's, when nothing was pushed). The edits made since `local` was read stay changes:
 *   the profile at the commit stamped against what was merged as `local`, with the run's ids (a
 *   source removed during the run still takes its items), each kept only where the household's
 *   document differs and stamped after its entry. The profile takes each merged section with those
 *   changes over it (`applySection`, `sources` first, `viewers` once more after `fav` for a kids
 *   viewer's allow-list of the lists fav brought), with the ids `syncIds` gives once the
 *   household's `sources` and fav's `joined` are known, but only those the run knew (`knownIds`):
 *   a source or list added during the run, mapped now, would read as one the household removed.
 *   Their ids join after the apply (`withNew`), and the states are stamped once more with the ids
 *   stored, as the next writer will: what those ids name differently (a list joined at a first
 *   sync, a source gone) becomes a change now. So a stamp right after the commit records nothing,
 *   and the next edit is stamped against the household's document. An apply that removes a source,
 *   or more than `SYNC_SNAPSHOT_ITEMS` of the sections' items, asks for a snapshot of the profile it
 *   replaces (`snapshot`, step 80f1).
 *
 * Worker code: no `split`, `Map` or `Set`; own-property reads.
 */

import type { SyncEnvelope } from '@lablo/crypto';
import { openSection, sealSection, utf8 } from '@lablo/crypto';
import type { SyncDoc, SyncItem, SyncRegister } from '@lablo/core/sync-merge';
import { canonicalJson, clampStamps, mergeSection, pruneTombstones } from '@lablo/core/sync-merge';
import { SYNC_CT_MAX_BYTES, SYNC_DOC_VERSION, SYNC_KEEP_DAYS } from '@lablo/protocol/sync-limits';
import { gzipSync } from 'fflate';
import { gunzipText } from './gunzip-sync';
import type { ProfileDoc } from './profile';
import type { PulledSlot } from './sync-api';
import type { SyncIds } from './sync-refs';
import { own, put } from './sync-refs';
import type { SectionName } from './sync-sections';
import { SECTION_LAYOUTS, applySection, sectionValues } from './sync-sections';
import type { SyncIdMakers } from './sync-sources';
import { syncIds } from './sync-sources';
import type { SectionState, SectionStates, SyncChanges } from './sync-state';
import { NO_CHANGES, SYNC_STATE_SECTIONS, changedSections, firstSyncDoc, idsIn, localDoc, stampSections, syncDocOf } from './sync-state';

/** How long a tombstone is kept (ADR-018 §E): 180 days. */
export const SYNC_KEEP_MS = SYNC_KEEP_DAYS * 86_400_000;

/**
 * The most a section's document may unpack to. Its envelope holds under 400 KB, and a document's
 * JSON packs about tenfold.
 */
export const SYNC_PLAIN_MAX_BYTES = 8 * 1024 * 1024;

/** A secretbox's tag. */
const TAG_BYTES = 16;

/** A pulled slot's document, or why there is none to merge. */
export type OpenedSlot = SyncDoc | 'newer' | 'unreadable';

/** The envelope pulled for `section` at revision `rev`, opened with the section's key (see the header). */
export function openSlot(envelope: SyncEnvelope, key: Uint8Array, section: SectionName, rev: number): OpenedSlot {
  const plain = openSection(envelope, key);
  const text = plain === null ? null : gunzipText(plain, SYNC_PLAIN_MAX_BYTES);
  if (text === null) return 'unreadable';
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return 'unreadable';
  }
  // Only its own key opens it, so a higher format is this section's, whatever else it holds.
  if (typeof parsed === 'object' && parsed !== null) {
    const v = (parsed as { v?: unknown }).v;
    if (typeof v === 'number' && v > SYNC_DOC_VERSION) return 'newer';
  }
  const doc = syncDocOf(parsed, section);
  return doc === null || doc.v !== SYNC_DOC_VERSION || doc.rev !== rev ? 'unreadable' : doc;
}

/** `doc` gzipped and sealed under its section's key, or `null` when its envelope would pass `SYNC_ENVELOPE_MAX_BYTES` or its JSON `SYNC_PLAIN_MAX_BYTES`. */
export function sealDoc(doc: SyncDoc, key: Uint8Array): SyncEnvelope | null {
  const json = utf8(JSON.stringify(doc));
  // No TV would open it (`openSlot`).
  if (json.length > SYNC_PLAIN_MAX_BYTES) return null;
  const plain = gzipSync(json);
  return plain.length + TAG_BYTES > SYNC_CT_MAX_BYTES ? null : sealSection(plain, key);
}

/**
 * This TV's side of the merge for `section` (see the header): `state` as stored (`null`: none),
 * `profile` as read with it, `ids` the run's, `now` household time.
 */
export function localOf(section: SectionName, state: SectionState | null, profile: ProfileDoc, ids: SyncIds, now: number): SyncDoc {
  if (state === null || state.base === null) return firstSyncDoc(section, sectionValues(profile, section, ids, null));
  const states: { [S in SectionName]?: SectionState } = {};
  states[section] = state;
  const stamped = stampSections(states, profile, ids, now)[section] ?? state;
  return clampStamps(state.base, localDoc(state.base, stamped.changes), now);
}

/** A section merged in a run. */
export interface Merged {
  /** The merged document at the slot's revision, its old tombstones pruned. */
  readonly doc: SyncDoc;
  /** What to push, at the slot's revision plus one; `null` when the household has it already. */
  readonly push: SyncDoc | null;
  /** At a first sync, this TV's lists joined to the household's (`mergeSection`'s `joined`). */
  readonly joined: Readonly<Record<string, string>>;
}

/**
 * Merges `section`: `base` as stored (`null` at a first sync), `local` from `localOf`, `remote` the
 * household's document (`null`: an empty or swept slot, or one that didn't open), `slotRev` the
 * slot's revision as pulled (the household's floor: none), `now` household time.
 */
export function mergeOne(section: SectionName, base: SyncDoc | null, local: SyncDoc, remote: SyncDoc | null, slotRev: number, now: number): Merged {
  const merged = mergeSection(base, local, remote, SECTION_LAYOUTS[section]);
  const doc: SyncDoc = { ...pruneTombstones(merged.doc, now, SYNC_KEEP_MS), rev: slotRev };
  const push = remote !== null && canonicalJson(doc) === canonicalJson(remote) ? null : { ...doc, rev: slotRev + 1 };
  return { doc, push, joined: merged.joined };
}

/**
 * The household's side of a section: its document at the slot's revision (`doc` `null`: an empty
 * or swept slot, `rev` the household's floor; or one that didn't open, written over on its
 * revision) and whether it merges as a first sync (`first`: it doesn't descend from the base),
 * `newer` (a higher format: neither applied nor pushed) or `skip` (a slot without the envelope this
 * TV lacks).
 */
export type Remote = { readonly doc: SyncDoc | null; readonly rev: number; readonly first?: boolean } | 'newer' | 'skip';

/** The revisions this TV has, by slot: a pull's `have`. */
export function haveOf(states: SectionStates, slots: Readonly<Record<string, string>>): Record<string, number> {
  const have: Record<string, number> = {};
  for (const section of SYNC_STATE_SECTIONS) {
    const state = states[section];
    const slot = own(slots, section);
    if (state !== undefined && state.base !== null && state.base.rev >= 1 && slot !== undefined) put(have, slot, state.base.rev);
  }
  return have;
}

/**
 * `section`'s household side from its pulled slot (`undefined`: the pull didn't list it, so it is
 * at `floor`, the household's), `base` as stored. A base at or below the floor (a sweep since) or
 * above the slot's revision (an old copy) makes a first sync (ADR-018 §G, step 80e3).
 */
export function remoteOf(section: SectionName, base: SyncDoc | null, slot: PulledSlot | undefined, key: Uint8Array, floor: number): Remote {
  if (slot === undefined) return { doc: null, rev: floor };
  const first = base !== null && (base.rev <= floor || slot.rev < base.rev);
  if (slot.envelope === undefined) return base !== null && slot.rev === base.rev ? { doc: base, rev: slot.rev, first } : 'skip';
  const opened = openSlot(slot.envelope, key, section, slot.rev);
  if (opened === 'newer') return 'newer';
  return { doc: opened === 'unreadable' ? null : opened, rev: slot.rev, first };
}

/** A run's merges: the run's ids, each section's `local` and merge, and the sections of a newer format. */
export interface RunPlan {
  readonly ids: SyncIds;
  readonly sections: { readonly [S in SectionName]?: { readonly local: SyncDoc; readonly merged: Merged } };
  readonly newer: readonly SectionName[];
}

/**
 * Merges every section (see the header): `profile` and `states` as read, `ids` as stored (empty at
 * a first sync), `remotes` each section's household side, `make` the household's id makers, `now`
 * household time. The run's ids are `syncIds` with the household's `sources` as pulled (else as
 * last seen), so a source without its login matches the household's entry before its items are
 * sent.
 */
export function planRun(profile: ProfileDoc, states: SectionStates, ids: SyncIds, remotes: { readonly [S in SectionName]?: Remote }, make: SyncIdMakers, now: number): RunPlan {
  const pulled = remotes.sources;
  const known = states.sources;
  const household = pulled !== undefined && pulled !== 'newer' && pulled !== 'skip' && pulled.doc !== null ? pulled.doc : known === undefined ? null : known.base;
  const runIds = syncIds(profile, ids, make, { household });
  const sections: { [S in SectionName]?: { local: SyncDoc; merged: Merged } } = {};
  const newer: SectionName[] = [];
  for (const section of SYNC_STATE_SECTIONS) {
    const remote = remotes[section];
    if (remote === undefined || remote === 'skip') continue;
    if (remote === 'newer') {
      newer.push(section);
      continue;
    }
    const state = states[section];
    const local = localOf(section, state ?? null, profile, runIds, now);
    // A first remote merges as a union: this TV's side is still its base with its changes.
    sections[section] = { local, merged: mergeOne(section, state === undefined || remote.first === true ? null : state.base, local, remote.doc, remote.rev, now) };
  }
  return { ids: runIds, sections, newer };
}

/** What a run settled for one section. */
export interface SectionRun {
  /** What was merged as this TV's (`localOf`): the edits since are measured against it. */
  readonly local: SyncDoc;
  /** The section's new base: the document as stored, or the household's when nothing was pushed. */
  readonly doc: SyncDoc;
  /** `Merged.joined`. */
  readonly joined: Readonly<Record<string, string>>;
}

export type SectionRuns = { readonly [S in SectionName]?: SectionRun };

/** What a run commits: the profile, the ids (pruned to it) and the settled sections' states. */
export interface Settled {
  readonly profile: ProfileDoc;
  readonly ids: SyncIds;
  readonly states: { readonly [S in SectionName]?: SectionState };
  /** The apply removed a source or more than `SYNC_SNAPSHOT_ITEMS` items: the profile it replaces is kept (step 80f1). */
  readonly snapshot: boolean;
}

/** An apply that removes more items than this keeps the profile it replaces as a snapshot (ADR-018 §G "Apply"). */
export const SYNC_SNAPSHOT_ITEMS = 20;

/**
 * Whether the apply from `before` (its items in household ids by `beforeIds`) to `after` (by
 * `afterIds`) removed a source, or more than `SYNC_SNAPSHOT_ITEMS` items: the sections' items
 * (`sectionValues`) in `before` that `after` lacks, in the sections whose values changed.
 */
function removesMuch(before: ProfileDoc, beforeIds: SyncIds, after: ProfileDoc, afterIds: SyncIds): boolean {
  if (before.sources.some((source) => !after.sources.some((kept) => kept.id === source.id))) return true;
  let removed = 0;
  for (const section of changedSections(before, after)) {
    const was = sectionValues(before, section, beforeIds).items;
    const now = sectionValues(after, section, afterIds).items;
    for (const id of Object.keys(was)) if (own(now, id) === undefined) removed += 1;
  }
  return removed > SYNC_SNAPSHOT_ITEMS;
}

function sameEntry(a: object, b: object): boolean {
  return canonicalJson({ ...a, t: 0 }) === canonicalJson({ ...b, t: 0 });
}

/** `changes` without what `doc` already holds, each stamped after the entry of `doc` it replaces. */
function overDoc(changes: SyncChanges, doc: SyncDoc): SyncChanges {
  const items: Record<string, SyncItem> = {};
  for (const id of Object.keys(changes.items)) {
    const change = changes.items[id] as SyncItem;
    const was = own(doc.items, id);
    if (was !== undefined && sameEntry(was, change)) continue;
    put(items, id, was !== undefined && was.t >= change.t ? { ...change, t: was.t + 1 } : change);
  }
  const registers: Record<string, SyncRegister> = {};
  for (const name of Object.keys(changes.registers)) {
    const change = changes.registers[name] as SyncRegister;
    const was = own(doc.registers, name);
    if (was !== undefined && sameEntry(was, change)) continue;
    put(registers, name, was !== undefined && was.t >= change.t ? { ...change, t: was.t + 1 } : change);
  }
  return { items, registers };
}

/**
 * The commit (see the header): `profile` as read at the commit, `runs` the sections the run settled,
 * `ids` the run's (those `local` was built with), `make` the household's id makers, `now`
 * household time.
 */
export function settle(profile: ProfileDoc, runs: SectionRuns, ids: SyncIds, make: SyncIdMakers, now: number): Settled {
  const sources = runs.sources;
  const fav = runs.fav;
  const changes: { [S in SectionName]?: SyncChanges } = {};
  for (const section of SYNC_STATE_SECTIONS) {
    const run = runs[section];
    if (run === undefined) continue;
    const states: { [S in SectionName]?: SectionState } = {};
    states[section] = { base: run.local, changes: NO_CHANGES };
    const edited = stampSections(states, profile, ids, now)[section];
    changes[section] = overDoc(edited === undefined ? NO_CHANGES : edited.changes, run.doc);
  }
  const all = syncIds(profile, ids, make, { household: sources === undefined ? null : sources.doc, joined: fav === undefined ? {} : fav.joined });
  // The apply maps only what the run knew: a source or list added during it, mapped now, would
  // read as one the household removed. Its id joins the map after, for the stamp below.
  let next = knownIds(all, ids);
  let out = profile;
  const states: { [S in SectionName]?: SectionState } = {};
  for (const section of SYNC_STATE_SECTIONS) {
    const run = runs[section];
    const kept = changes[section];
    if (run === undefined || kept === undefined) continue;
    const applied = applySection(out, section, localDoc(run.doc, kept), next);
    out = applied.profile;
    next = applied.ids;
    states[section] = { base: run.doc, changes: kept };
  }
  // `viewers` again, with the lists fav brought: a kids viewer's allow-list names them (step 81g4).
  const viewers = runs.viewers;
  const keptViewers = changes.viewers;
  if (viewers !== undefined && keptViewers !== undefined) out = applySection(out, 'viewers', localDoc(viewers.doc, keptViewers), next).profile;
  // The profile put is stamped with the ids it is stored with, as the next writer will stamp: what
  // the new ids name differently (a list joined, a source gone) becomes a change now.
  const kept = idsIn(withNew(next, all, ids), out);
  return { profile: out, ids: kept, states: stampSections(states, out, kept, now), snapshot: out !== profile && removesMuch(profile, all, out, kept) };
}

function within(map: Readonly<Record<string, string>>, known: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of Object.keys(map)) if (own(known, id) !== undefined) put(out, id, map[id] as string);
  return out;
}

/** `next` with only the local ids `ids` has. */
function knownIds(next: SyncIds, ids: SyncIds): SyncIds {
  return { sources: within(next.sources, ids.sources), lists: within(next.lists, ids.lists), guides: within(next.guides, ids.guides) };
}

function joinNew(map: Readonly<Record<string, string>>, all: Readonly<Record<string, string>>, known: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = { ...map };
  const taken: Record<string, true> = {};
  for (const id of Object.keys(out)) put(taken, out[id] as string, true);
  for (const id of Object.keys(all)) {
    const to = all[id] as string;
    if (own(known, id) === undefined && own(out, id) === undefined && own(taken, to) !== true) put(out, id, to);
  }
  return out;
}

/** `ids` (after the apply) with what `all` names that the run didn't know (`known`): a source or list added during it. */
function withNew(ids: SyncIds, all: SyncIds, known: SyncIds): SyncIds {
  return { sources: joinNew(ids.sources, all.sources, known.sources), lists: joinNew(ids.lists, all.lists, known.lists), guides: joinNew(ids.guides, all.guides, known.guides) };
}
