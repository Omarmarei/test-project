/**
 * Sync's state on the TV (ADR-018 §G; RELAY step 80d3a): the base and the changes, kept in `kv`
 * beside the profile. Pure: the writers that keep it (step 80d3b) and the sync worker (80e) do the
 * I/O, and pass household time in.
 *
 * - **One record per section** (`sync.<section>`): the **base**, the document this TV last pulled
 *   or pushed (with its `rev`; `null` before the first sync), and the **changes** since: each
 *   changed item with its fields and `t`, a removal as a tombstone, each changed register. They
 *   are a partial document, so the merge's `local` is built from kv alone (`localDoc`).
 * - **One record for the ids and the clock** (`sync.ids`): the id map (`SyncIds`) and the offset
 *   from this TV's clock to household time.
 * - **Every profile write stamps** (`stampSections`): each section's values against base plus
 *   changes. A changed item or register is stamped `stampAfter(now, the entry it replaces)`; one
 *   back at the base's value is no change; a removal is a tombstone only where the base has the
 *   item live and this TV can hold it (`representable`, with the ids from before the write).
 *   Recent never tombstones (channels leave by the cap). A register the base lacks counts as its
 *   default. No base, nothing is stamped: the first sync stamps (`firstSyncDoc`).
 * - **A source removed here takes its items with it in every section** (`stampSections`): each
 *   live entry that names it, that this TV could hold and that the profile no longer has, becomes
 *   a tombstone, recent's channels included, so the household drops them and a source added again
 *   later starts fresh, as on one TV (step 40f). The household's items this TV couldn't hold for
 *   another reason (a member of a list it skipped, a pin to a guide it lacks) stay pending.
 * - **The ids follow the profile** (`idsIn`): a source, list or guide the profile no longer has
 *   leaves the map, since its local id can come back for a new one (`nextSourceId`).
 * - **A write stamps the sections it touched** (`touchedSections`, step 80d3b1): those with a field
 *   that is another object after it; a `sources` field counts as all of them. The writers'
 *   transactions are in `sync-write.ts`.
 * - **Viewers 2 to 5** (step 81g3): their items in fav, watch and recent are scoped by viewer
 *   (`sync-sections.ts`); one of a viewer this TV lacks is pending (`representable` with
 *   `viewerIds`). A viewer's empty lists' order (`lists:<vid>/`) reads as unset, as `lists` does.
 * - **A removed viewer takes its items with it** (step 81g4, `stampSections`): each live entry of
 *   fav, watch and recent in the scope of a viewer the `viewers` section holds as removed (this
 *   TV's change or its base) becomes a tombstone, held or pending alike: the viewer goes from
 *   every TV with its data, so nothing of it is left pending for ever. Only where `viewers` is
 *   stamped in the same call (the writers stamp it with the three: they read `viewers`).
 * - **A restore removes nothing elsewhere** (`withoutNewTombstones`, step 80d3b2): it is stamped
 *   as an edit, then each tombstone that adds goes back to the entry it replaced.
 *
 * Worker code: no `split`, `Map` or `Set`; ids that are Object.prototype's names are own
 * properties.
 */

import type { SyncDoc, SyncItem, SyncRegister } from '@lablo/core/sync-merge';
import { canonicalJson, scopeOf, stampAfter } from '@lablo/core/sync-merge';
import { SYNC_DOC_VERSION } from '@lablo/protocol/sync-limits';
import { favouriteListsOf } from './favourite-lists';
import type { ProfileDoc } from './profile';
import { emptyProfile } from './profile';
import type { SectionValues, SyncIds } from './sync-refs';
import { own, put } from './sync-refs';
import type { SectionName } from './sync-sections';
import { hasViewers, representable, sectionValues } from './sync-sections';
import { asViewer, viewerIds } from './viewers';

/** The sections in the order they are stamped (`sources` first, then `viewers`, as they are applied). */
export const SYNC_STATE_SECTIONS: readonly SectionName[] = ['sources', 'viewers', 'fav', 'lineup', 'watch', 'recent', 'settings', 'parental'];

/** The kv key of the ids and the clock. */
export const SYNC_IDS_KEY = 'sync.ids';

/**
 * The kv key of "Keep this TV in sync" turned off (step 80f1): `true`, absent while on (anything
 * else counts as on). A TV's own choice, never in the profile (it would sync itself), and kept
 * when the seat or the household is gone.
 */
export const SYNC_OFF_KEY = 'sync.off';

/** The kv key of a section's state. */
export function syncSectionKey(section: SectionName): string {
  return 'sync.' + section;
}

/** This TV's entries that differ from the base: a partial document. */
export interface SyncChanges {
  readonly items: Readonly<Record<string, SyncItem>>;
  readonly registers: Readonly<Record<string, SyncRegister>>;
}

/** A section's sync state: the document last pulled or pushed (`null`: none yet), and the changes since. */
export interface SectionState {
  readonly base: SyncDoc | null;
  readonly changes: SyncChanges;
}

/** The sections' states, each where there is one. */
export type SectionStates = { readonly [S in SectionName]?: SectionState };

/** The ids and the clock: the id map, and household time less this TV's clock, in ms. */
export interface SyncIdsRecord {
  readonly ids: SyncIds;
  readonly offset: number;
}

/** No changes. */
export const NO_CHANGES: SyncChanges = { items: {}, registers: {} };

const NO_IDS: SyncIds = { sources: {}, lists: {}, guides: {} };

const hasOwn = Object.prototype.hasOwnProperty;

function has(record: object, key: string): boolean {
  return hasOwn.call(record, key);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && isFinite(value);
}

function itemsOf(value: unknown): Record<string, SyncItem> | null {
  if (!isObject(value)) return null;
  for (const id of Object.keys(value)) {
    const item = value[id];
    if (!isObject(item) || !isTime(item.t) || (has(item, 'gone') && item.gone !== true)) return null;
  }
  return value as Record<string, SyncItem>;
}

function registersOf(value: unknown): Record<string, SyncRegister> | null {
  if (!isObject(value)) return null;
  for (const name of Object.keys(value)) {
    const register = value[name];
    if (!isObject(register) || !isTime(register.t) || !has(register, 'value')) return null;
  }
  return value as Record<string, SyncRegister>;
}

/** A stored or opened document of `section`, or `null` when it isn't one. */
export function syncDocOf(value: unknown, section: SectionName): SyncDoc | null {
  if (!isObject(value) || value.section !== section || typeof value.v !== 'number') return null;
  const { rev, pruned } = value;
  if (typeof rev !== 'number' || rev < 0 || Math.floor(rev) !== rev || !isTime(pruned)) return null;
  if (itemsOf(value.items) === null || registersOf(value.registers) === null) return null;
  return value as unknown as SyncDoc;
}

/** A stored section state, or `null` when it isn't one (the next sync is then a first sync). */
export function sectionStateOf(value: unknown, section: SectionName): SectionState | null {
  if (!isObject(value) || !isObject(value.changes)) return null;
  const base = value.base === null ? null : syncDocOf(value.base, section);
  if (base === null && value.base !== null) return null;
  if (itemsOf(value.changes.items) === null || registersOf(value.changes.registers) === null) return null;
  return value as unknown as SectionState;
}

function idMapOf(value: unknown): boolean {
  if (!isObject(value)) return false;
  for (const id of Object.keys(value)) if (typeof value[id] !== 'string') return false;
  return true;
}

/** The stored ids and clock, or `null` when they aren't. */
export function syncIdsRecordOf(value: unknown): SyncIdsRecord | null {
  if (!isObject(value) || !isTime(value.offset) || !isObject(value.ids)) return null;
  const { sources, lists, guides } = value.ids;
  return idMapOf(sources) && idMapOf(lists) && idMapOf(guides) ? (value as unknown as SyncIdsRecord) : null;
}

function overlay<T>(base: Readonly<Record<string, T>>, changes: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const id of Object.keys(base)) put(out, id, base[id] as T);
  for (const id of Object.keys(changes)) put(out, id, changes[id] as T);
  return out;
}

/** The merge's `local`: the base with this TV's changes over it. */
export function localDoc(base: SyncDoc, changes: SyncChanges): SyncDoc {
  return { ...base, items: overlay(base.items, changes.items), registers: overlay(base.registers, changes.registers) };
}

/** A section's registers at their default: the empty profile's. */
function registerDefaults(section: SectionName): Readonly<Record<string, unknown>> {
  return sectionValues(emptyProfile(), section, NO_IDS, null).registers;
}

/** Whether register `name` holds its default: a viewer's (`lists:<vid>/`, step 81g3) its kind's. */
function atDefault(defaults: Readonly<Record<string, unknown>>, name: string, value: unknown): boolean {
  const at = name.indexOf(':');
  const key = at < 0 ? name : name.slice(0, at);
  return has(defaults, key) && same(defaults[key], value);
}

function same(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

/** An entry's fields, without `t` and `gone`. */
function fieldsOf(item: SyncItem): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of Object.keys(item)) if (field !== 't' && field !== 'gone') put(out, field, item[field]);
  return out;
}

/** The profile's own time of an item (`added`, `updated` or `started`), else 0. */
function ownTime(fields: Readonly<Record<string, unknown>>): number {
  for (const field of ['added', 'updated', 'started']) {
    const value = own(fields, field);
    if (isTime(value) && value >= 0) return value;
  }
  return 0;
}

/**
 * A first sync's `local` (no base: a TV that just joined, was restored or rejoined; ADR-018 §G):
 * every item stamped with its own time (else 0), so a household edit of the same item wins;
 * every register not at its default stamped 0, so it fills only what the household lacks.
 */
export function firstSyncDoc(section: SectionName, values: SectionValues): SyncDoc {
  const items: Record<string, SyncItem> = {};
  for (const id of Object.keys(values.items)) {
    const fields = values.items[id] as Readonly<Record<string, unknown>>;
    put(items, id, { ...fields, t: ownTime(fields) });
  }
  const defaults = registerDefaults(section);
  const registers: Record<string, SyncRegister> = {};
  for (const name of Object.keys(values.registers)) {
    const value = values.registers[name];
    if (!atDefault(defaults, name, value)) put(registers, name, { t: 0, value });
  }
  return { v: SYNC_DOC_VERSION, section, rev: 0, pruned: 0, items, registers };
}

/** The changes being built for one section: copies, and whether anything differs. */
class Draft {
  readonly items: Record<string, SyncItem>;
  readonly registers: Record<string, SyncRegister>;
  changed = false;

  constructor(
    readonly base: SyncDoc,
    readonly changes: SyncChanges,
    readonly values: SectionValues,
  ) {
    this.items = overlay({}, changes.items);
    this.registers = overlay({}, changes.registers);
  }

  /** This TV's entry: its change, else the base's. */
  item(id: string): SyncItem | undefined {
    const change = own(this.changes.items, id);
    return change !== undefined ? change : own(this.base.items, id);
  }

  setItem(id: string, item: SyncItem): void {
    put(this.items, id, item);
    this.changed = true;
  }

  /** Back to the base's entry. */
  dropItem(id: string): void {
    if (!has(this.items, id)) return;
    delete this.items[id];
    this.changed = true;
  }

  /**
   * A tombstone where the base has the item live, else back to the base (absent, or gone
   * already). `cur` is the entry it replaces (none: one this write added).
   */
  remove(id: string, cur: SyncItem | undefined, now: number): void {
    const was = own(this.base.items, id);
    if (was === undefined || was.gone === true) this.dropItem(id);
    else this.setItem(id, { t: stampAfter(now, cur), gone: true });
  }

  /** Every id of the base and the changes, each once. */
  ids(): string[] {
    const out = Object.keys(this.base.items);
    for (const id of Object.keys(this.changes.items)) if (!has(this.base.items, id)) out.push(id);
    return out;
  }

  state(previous: SectionState): SectionState {
    return this.changed ? { base: this.base, changes: { items: this.items, registers: this.registers } } : previous;
  }
}

function stampItems(draft: Draft, section: SectionName, values: SectionValues, ids: SyncIds, viewers: readonly string[], now: number): void {
  for (const id of Object.keys(values.items)) {
    const fields = values.items[id] as Readonly<Record<string, unknown>>;
    const cur = draft.item(id);
    if (cur !== undefined && cur.gone !== true && same(fieldsOf(cur), fields)) continue;
    const was = own(draft.base.items, id);
    if (was !== undefined && was.gone !== true && same(fieldsOf(was), fields)) draft.dropItem(id);
    else draft.setItem(id, { ...fields, t: stampAfter(now, cur) });
  }
  for (const id of draft.ids()) {
    if (has(values.items, id)) continue;
    const cur = draft.item(id) as SyncItem;
    if (cur.gone === true) continue;
    // Not one this TV removed: a channel past the cap, or an item it can't hold (pending).
    if (section === 'recent' || !representable(section, id, ids, fieldsOf(cur), viewers)) draft.dropItem(id);
    else draft.remove(id, cur, now);
  }
}

function stampRegisters(draft: Draft, section: SectionName, values: SectionValues, now: number): void {
  const defaults = registerDefaults(section);
  // A register the base lacks reads as its default (the household never set it).
  for (const name of Object.keys(values.registers)) {
    const value = values.registers[name];
    const change = own(draft.changes.registers, name);
    const cur = change !== undefined ? change : own(draft.base.registers, name);
    if (cur !== undefined ? same(cur.value, value) : atDefault(defaults, name, value)) continue;
    const was = own(draft.base.registers, name);
    if (was !== undefined ? same(was.value, value) : atDefault(defaults, name, value)) {
      if (has(draft.registers, name)) {
        delete draft.registers[name];
        draft.changed = true;
      }
    } else {
      put(draft.registers, name, { t: stampAfter(now, cur), value });
      draft.changed = true;
    }
  }
  for (const name of Object.keys(draft.changes.registers)) {
    if (has(values.registers, name) || !has(draft.registers, name)) continue;
    delete draft.registers[name];
    draft.changed = true;
  }
}

/** The draft's entry as stamped so far: its new change, else the base's. */
function current(draft: Draft, id: string): SyncItem | undefined {
  return has(draft.items, id) ? (draft.items[id] as SyncItem) : own(draft.base.items, id);
}

/** `ids` without the sources whose household ids are `sids`. */
function without(ids: SyncIds, sids: readonly string[]): SyncIds {
  const sources: Record<string, string> = {};
  for (const id of Object.keys(ids.sources)) {
    const sid = ids.sources[id] as string;
    if (sids.indexOf(sid) === -1) put(sources, id, sid);
  }
  return { ...ids, sources };
}

/**
 * The sections' states with this TV's profile stamped in (see the header): `profile` is the
 * profile as the write leaves it, `ids` the map from before the write, `now` household time. A
 * section with no state, or no base yet, is left as it is; so is one the write didn't change (the
 * same object comes back, so a writer puts only what differs).
 */
export function stampSections(states: SectionStates, profile: ProfileDoc, ids: SyncIds, now: number): SectionStates {
  const out: { [S in SectionName]?: SectionState } = {};
  const drafts: { [S in SectionName]?: Draft } = {};
  const viewers = viewerIds(profile);
  for (const section of SYNC_STATE_SECTIONS) {
    const state = states[section];
    if (state === undefined) continue;
    out[section] = state;
    if (state.base === null) continue;
    const values = sectionValues(profile, section, ids, state.base);
    const draft = new Draft(state.base, state.changes, values);
    stampItems(draft, section, values, ids, viewers, now);
    stampRegisters(draft, section, values, now);
    drafts[section] = draft;
  }
  // The sources this write removed: their items go in every section.
  const sources = drafts.sources;
  const gone: string[] = [];
  if (sources !== undefined) {
    for (const id of Object.keys(sources.items)) {
      const item = sources.items[id] as SyncItem;
      const cur = sources.item(id);
      if (id.slice(0, 2) === 's:' && item.gone === true && cur !== undefined && cur.gone !== true) gone.push(id.slice(2));
    }
  }
  const left = without(ids, gone);
  // The viewers removed (step 81g4): their items go in fav, watch and recent.
  const removed: string[] = [];
  const people = drafts.viewers;
  if (people !== undefined) {
    for (const id of people.ids()) {
      // (A viewer added and removed between two syncs has no entry left.)
      const cur = current(people, id);
      if (id.slice(0, 2) === 'v:' && cur !== undefined && cur.gone === true) removed.push(id.slice(2));
    }
  }
  for (const section of SYNC_STATE_SECTIONS) {
    const draft = drafts[section];
    if (draft === undefined) continue;
    const viewersGone = removed.length > 0 && hasViewers(section);
    if (gone.length > 0 || viewersGone) {
      for (const id of draft.ids()) {
        if (has(draft.values.items, id)) continue;
        const cur = current(draft, id);
        if (cur === undefined || cur.gone === true) continue;
        const fields = fieldsOf(cur);
        if ((viewersGone && removed.indexOf(scopeOf(id)) !== -1) || (representable(section, id, ids, fields, viewers) && !representable(section, id, left, fields, viewers))) {
          draft.remove(id, draft.item(id), now);
        }
      }
    }
    out[section] = draft.state(states[section] as SectionState);
  }
  return out;
}

/** Whether `a` and `b` hold the same entries, each the same object. */
function sameEntries<T>(a: Readonly<Record<string, T>>, b: Readonly<Record<string, T>>): boolean {
  const ids = Object.keys(a);
  if (ids.length !== Object.keys(b).length) return false;
  for (const id of ids) if (!has(b, id) || b[id] !== a[id]) return false;
  return true;
}

/**
 * `stamped`, what `stampSections` made of `states`, without the tombstones it added: each goes back
 * to the entry the section's changes had for it, else to the base (step 80d3b2: a restore removes
 * nothing elsewhere). A tombstone the changes had already stays. A section left with the changes it
 * had comes back as the same object, so a writer puts only what differs.
 */
export function withoutNewTombstones(states: SectionStates, stamped: SectionStates): SectionStates {
  const out: { [S in SectionName]?: SectionState } = {};
  for (const section of SYNC_STATE_SECTIONS) {
    const state = stamped[section];
    if (state === undefined) continue;
    const was = states[section];
    out[section] = state;
    if (was === undefined || state === was) continue;
    const items: Record<string, SyncItem> = {};
    for (const id of Object.keys(state.changes.items)) {
      const item = state.changes.items[id] as SyncItem;
      // (A tombstone the changes had comes back as the same entry: a stamp never stamps one again.)
      const earlier = own(was.changes.items, id);
      if (item.gone !== true) put(items, id, item);
      else if (earlier !== undefined) put(items, id, earlier);
    }
    const registers = state.changes.registers;
    out[section] = sameEntries(items, was.changes.items) && sameEntries(registers, was.changes.registers) ? was : { base: state.base, changes: { items, registers } };
  }
  return out;
}

/** The profile fields each section's values are read from (`sectionValues` and the readers it calls). */
const SECTION_FIELDS: { readonly [S in SectionName]: readonly string[] } = {
  sources: ['sources', 'guides', 'epgOffsets', 'backupLogins'],
  viewers: ['viewers'],
  fav: ['favourites', 'favouriteLists', 'viewers'],
  lineup: ['channelEdits', 'cleanNames', 'epgOverrides', 'groupOrder', 'hiddenGroups'],
  watch: ['progress', 'shows', 'watched', 'viewers'],
  recent: ['channels', 'viewers'],
  settings: ['follows', 'prayer', 'hijri', 'prayerOff'],
  parental: ['parental'],
};

/**
 * The sections whose values a write from `before` to `after` may have changed, in stamping order:
 * those with a field (`SECTION_FIELDS`) that isn't the same object in both (step 80d3b1). An edit
 * spreads the document, so the fields it leaves keep their objects: most writes (a position saved,
 * a channel played) touch one section, and a profile at the caps takes about 25 ms to stamp whole
 * on a PC. A change to a `sources` field counts as every section: the ids every key goes through,
 * and a removal's cascade.
 */
export function touchedSections(before: ProfileDoc, after: ProfileDoc): SectionName[] {
  const was = before as unknown as Readonly<Record<string, unknown>>;
  const now = after as unknown as Readonly<Record<string, unknown>>;
  const differs = (section: SectionName): boolean => SECTION_FIELDS[section].some((field) => was[field] !== now[field]);
  if (differs('sources')) return SYNC_STATE_SECTIONS.slice();
  return SYNC_STATE_SECTIONS.filter(differs);
}

/**
 * The sections whose profile fields (`SECTION_FIELDS`) hold other values in `after` than in
 * `before`, in stamping order: what a sync's apply changed (step 80e1b), whatever objects it made.
 */
export function changedSections(before: ProfileDoc, after: ProfileDoc): SectionName[] {
  const was = before as unknown as Readonly<Record<string, unknown>>;
  const now = after as unknown as Readonly<Record<string, unknown>>;
  return SYNC_STATE_SECTIONS.filter((section) => SECTION_FIELDS[section].some((field) => was[field] !== now[field] && canonicalJson(was[field]) !== canonicalJson(now[field])));
}

/** The ids of the sources, lists and guides `profile` has; `ids` itself when that is all of them. */
export function idsIn(ids: SyncIds, profile: ProfileDoc): SyncIds {
  const keep = (map: Readonly<Record<string, string>>, present: readonly string[]): Record<string, string> | null => {
    let dropped = false;
    const out: Record<string, string> = {};
    for (const id of Object.keys(map)) {
      if (present.indexOf(id) === -1) dropped = true;
      else put(out, id, map[id] as string);
    }
    return dropped ? out : null;
  };
  const sources = keep(ids.sources, profile.sources.map((s) => s.id));
  // A viewer's lists are keyed `<vid>/<local id>` (step 81g3).
  const present = favouriteListsOf(profile).map((l) => l.id);
  for (const vid of viewerIds(profile)) for (const list of favouriteListsOf(asViewer(profile, vid))) present.push(vid + '/' + list.id);
  const lists = keep(ids.lists, present);
  const guides = keep(ids.guides, profile.guides.map((g) => g.id));
  if (sources === null && lists === null && guides === null) return ids;
  return { sources: sources ?? ids.sources, lists: lists ?? ids.lists, guides: guides ?? ids.guides };
}
