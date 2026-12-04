import type { CatalogItem, ContentKey } from '@lablo/core';
import { MAX_TEXT } from '@lablo/core';
import type { CategoryInfo, ItemRef, LoadedProfile, StoredSource } from '@lablo/data';
import type { ChannelEdit, KeyItemsRequest, LocatedChannel, LockState, RelayAnswer, RelayRequest } from '@lablo/data/client';
import { channelEditsOf, favouriteListsOf, groupId, groupOrderOf, hiddenGroupsOf } from '@lablo/data/client';
import type { RelayAckReason, RelayRow } from '@lablo/protocol/relay-frames';
import { storedOffset } from '../live/channel-index';
import type { RailLocks } from '../live/live-state';
import { KEY_BATCH, categoryKey, categoryParts, railEntries, readLocks } from '../live/live-state';
import { storedSources } from '../onboarding/engine-loader';
import type { ShutGroups } from './as-locked';
import { asLockedLocks, shutGroups, shutItem } from './as-locked';

/**
 * A phone's lineup on the TV (RELAY step 78e1, ADR-017 "A phone's lineup"): the TV's sources,
 * favourites lists, a source's groups and a group's or a list's channels, as the TV's own screens
 * list them, paged to the phone; a channel's `play` plays it from its group.
 *
 * - **`sources`**: the profile's stored sources in its order. **`lists`**: the favourites lists in
 *   the user's order, each with its count of keys (the rail's).
 * - **`groups {src}`**: that source's live groups in the rail's order, as Settings › "Channel
 *   groups" lists them: hidden ones too (`hidden`), a locked one only while the session is
 *   unlocked (`locked`), none with no channel left. A source's categories of one name are one row
 *   (the wire names a group by its source and name), counts summed; `count` is the channels the
 *   TV's list shows.
 * - **`group {src, name}`**: every channel of that source's categories of that name, read where each
 *   is stored (`items`, `PAGE` refs a call, the source's generation): hidden ones too, the user's
 *   names and numbers, `num` as the TV's list numbers it (the item's `chno`, else its place in the
 *   provider's whole list + 1). `total` is the group's places.
 * - **`list {id}`**: its channels in its order, read by key (`itemsByKey`), `num` its place + 1.
 * - **Marks:** `hidden` and `locked` (the user's), `fav` (in a favourites list; not in a list's own
 *   rows), `edited` (renamed or renumbered). While the session is locked the worker reads a locked
 *   channel `null` and it is left out; the rows built count `from`.
 * - **A family helper's** (step 79d1, `asLocked`, as-locked.ts): the TV reads as locked whatever
 *   its session is: no locked group, no locked channel or channel of a locked group in a list.
 * - **Not there** (a source, a group, or a list): `missing`. **`refused`** where a key would be
 *   (`free`) and on a failed read. The licence's lock doesn't stop a read (Settings' groups stay
 *   open under it); a play is `locked` under it.
 * - **`play`** looks the key up among the rows built, finds the channel where it is stored now
 *   (`locate`), closes the TV's keyboard, reports the activity and plays it from its group (`open`,
 *   a reminder's Watch). Not among the rows, or not found: `missing`.
 * - **`drop`** (step 78f1): an edit went through, so the held rows may be stale; the next page
 *   reads its scope again.
 * - **The lists and the sources are read whole for each page and never held** (step 78f2b): the
 *   phone's "Add to a list" reads the lists between a group's pages and its taps, and the group's
 *   rows stay held for them.
 */

/** The rows of one page (the worker may cut a page that doesn't fit one body). */
export const PHONE_LINEUP_PAGE = 100;

type ItemRow = Extract<RelayRow, { t: 'item' }>;
export type LineupScope = Extract<RelayRequest, { k: 'lineup' }>['of'];
/** The scopes read whole for each page: the sources and the lists. */
type WholeScope = Extract<LineupScope, { t: 'sources' | 'lists' }>;

/** What the router reads (a `DataEngine` fits). */
export interface PhoneLineupEngine {
  profile(): Promise<LoadedProfile | null>;
  categories(src: string, kind: 'live'): Promise<CategoryInfo[]>;
  /** Each catalog source's active generation. */
  sourceStatus(): Promise<readonly { readonly src: string; readonly gen: number }[]>;
  items(refs: ItemRef[]): Promise<(CatalogItem | null)[]>;
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
  lockState?(): Promise<LockState>;
}

/** What main gives a phone's lineup (`remoteLineup` in lazy/remote-file.ts). */
export interface PhoneLineupSources {
  readonly engine: PhoneLineupEngine;
  /** The licence's lock holds (step 72c). */
  locked(): boolean;
  /** Where live channel `key` is stored now (`null`: not found, or locked). */
  locate(key: ContentKey): Promise<LocatedChannel | null>;
  /** Plays a located channel from its group, over any screen (a reminder's Watch). */
  open(channel: LocatedChannel): void;
}

export interface PhoneLineupOptions {
  readonly sources: PhoneLineupSources;
  /** Nothing is in a phone's way: no gate, no alert, the app not hidden (`PhoneKeys.free`). */
  readonly free: () => boolean;
  /** Closes the TV's keyboard as Back does (`PhoneText.closeKeyboard`). */
  readonly closeKeyboard: () => void;
  /** What a remote key tells the live screen and the player. */
  readonly activity: () => void;
  /** A family helper's (step 79d1, as-locked.ts): the TV reads as locked whatever its session is. */
  readonly asLocked?: boolean;
}

export interface PhoneLineup {
  /** A phone's `lineup` request numbered `n`: its page of rows from `from`, or an `ack` saying why not. */
  page(n: number, of: LineupScope, from: number): Promise<RelayAnswer>;
  /** A phone's `play` of a channel among the rows built: null when it plays, else why not. */
  play(key: string): Promise<RelayAckReason | null>;
  /** No phone any more: the held scope goes. */
  stop(): void;
  /** An edit went through (step 78f1): the held rows go, so a later page reads afresh. */
  drop(): void;
}

/** The scope a phone is paging, and the rows built from it so far. */
interface Held {
  readonly id: string;
  readonly total: number;
  readonly rows: RelayRow[];
  /** Reads the next rows into `rows`: false once nothing is left. */
  readonly more: (() => Promise<boolean>) | null;
}

/** What the marks are read from: the user's changes by key, and the keys in a favourites list. */
interface Marks {
  readonly edits: Record<string, ChannelEdit>;
  readonly favs: Record<string, true> | null;
}

/** A scope as one string, to tell the held one from another. */
function scopeId(of: LineupScope): string {
  if (of.t === 'groups') return 'groups\n' + of.src;
  if (of.t === 'group') return 'group\n' + of.src + '\n' + of.name;
  if (of.t === 'list') return 'list\n' + of.id;
  return of.t;
}

function itemRow(item: CatalogItem, num: number | null, marks: Marks): ItemRow {
  const row: ItemRow = { t: 'item', key: item.key, kind: item.kind, name: item.name };
  // (The wire's numbers start at 1: a provider's 0 shows on the TV only.)
  if (num !== null && num >= 1 && Math.floor(num) === num) row.num = num;
  const edit = marks.edits[item.key];
  if (edit !== undefined && edit.hidden === true) row.hidden = true;
  if (edit !== undefined && edit.locked === true) row.locked = true;
  if (marks.favs !== null && marks.favs[item.key] === true) row.fav = true;
  if (edit !== undefined && (edit.name !== undefined || edit.number !== undefined)) row.edited = true;
  return row;
}

/** Whether the user locked channel `key` (its edit's `locked`). */
function lockedKey(edits: Record<string, ChannelEdit>, key: string): boolean {
  const edit = edits[key];
  return edit !== undefined && edit.locked === true;
}

/** A fixed set of rows: read once, paged from what was read. */
const fixed = (id: string, rows: RelayRow[]): Held => ({ id, total: rows.length, rows, more: null });

export function createPhoneLineup(options: PhoneLineupOptions): PhoneLineup {
  const { sources } = options;
  const { engine } = sources;
  let held: Held | null = null;
  /** Bumps on each stop: a read or a lookup that answers after it is dropped. */
  let seq = 0;

  const ack = (n: number, why: RelayAckReason): RelayAnswer => ({ k: 'ack', re: n, why });
  const asLocked = options.asLocked === true;
  /** The live locks: a helper's never unlocked. */
  const locksOf = (): Promise<RailLocks> => readLocks(engine, 'live').then((locks) => (asLocked ? asLockedLocks(locks) : locks));

  /** A source's live groups in the rail's order, one row per name. */
  const groupsOf = async (id: string, doc: unknown, src: string): Promise<Held> => {
    const [infos, locks] = await Promise.all([engine.categories(src, 'live'), locksOf()]);
    const entries = railEntries([{ src, categories: infos }], { lists: [], hidden: [], order: groupOrderOf(doc) }, { unlocked: locks.unlocked, entry: false });
    const hidden = hiddenGroupsOf(doc).map(groupId);
    const rows: Extract<RelayRow, { t: 'group' }>[] = [];
    const at = Object.create(null) as Record<string, number>;
    // (Entry 0 is "All channels".)
    for (let i = 1; i < entries.length; i += 1) {
      const entry = entries[i]!;
      const seen = at[entry.name];
      if (seen !== undefined) {
        rows[seen]!.count += entry.count;
        continue;
      }
      at[entry.name] = rows.length;
      const row: Extract<RelayRow, { t: 'group' }> = { t: 'group', src, name: entry.name, count: entry.count };
      if (hidden.indexOf(groupId({ src, name: entry.name })) !== -1) row.hidden = true;
      if (entry.opened === true) row.locked = true;
      rows.push(row);
    }
    return fixed(id, rows);
  };

  /** A group's channels, read a page of places at a time (`null`: no such group). */
  const groupOf = async (id: string, records: readonly StoredSource[], src: string, name: string, marks: Marks): Promise<Held | null> => {
    const [infos, locks, status] = await Promise.all([Promise.all(records.map((r) => engine.categories(r.id, 'live'))), locksOf(), engine.sourceStatus()]);
    let gen = 0;
    for (let i = 0; i < status.length; i += 1) if (status[i]!.src === src) gen = status[i]!.gen;
    const parts = categoryParts(records.map((r, i) => ({ src: r.id, categories: infos[i]! })));
    const refs: ItemRef[] = [];
    const places: number[] = [];
    for (let r = 0; r < records.length; r += 1) {
      if (records[r]!.id !== src) continue;
      const cats = infos[r]!;
      for (let c = 0; c < cats.length; c += 1) {
        const info = cats[c]!;
        if (info.name !== name || (info.locked === true && !locks.unlocked)) continue;
        const part = parts.get(categoryKey(src, info.catIdx))!;
        for (let chunk = 0; chunk < info.chunks.length; chunk += 1) {
          for (let slot = 0; slot < info.chunks[chunk]!; slot += 1) {
            refs.push({ src, kind: 'live', gen, catIdx: info.catIdx, chunk, slot });
            places.push(part.first + storedOffset(part, chunk, slot));
          }
        }
      }
    }
    if (refs.length === 0) return null;
    const rows: RelayRow[] = [];
    let next = 0;
    const more = async (): Promise<boolean> => {
      if (next >= refs.length) return false;
      const start = next;
      const slice = refs.slice(start, start + PHONE_LINEUP_PAGE);
      const items = await engine.items(slice);
      next = start + slice.length;
      for (let i = 0; i < slice.length; i += 1) {
        const item = items[i];
        // (A helper's: a locked channel of an unlocked group, served while the TV is unlocked, is left out too.)
        if (item === null || item === undefined || (asLocked && lockedKey(marks.edits, item.key))) continue;
        rows.push(itemRow(item, item.chno !== null ? item.chno : places[start + i]! + 1, marks));
      }
      return true;
    };
    return { id, total: refs.length, rows, more };
  };

  /** A favourites list's channels, read by key a page at a time (`null`: no such list). */
  const listOf = (id: string, doc: unknown, records: readonly StoredSource[], listId: string, edits: Record<string, ChannelEdit>): Held | null => {
    const lists = favouriteListsOf(doc);
    let keys: ContentKey[] | null = null;
    for (let i = 0; i < lists.length; i += 1) if (lists[i]!.id === listId) keys = lists[i]!.keys;
    if (keys === null) return null;
    const all = keys;
    const ids = records.map((s) => s.id);
    const rows: RelayRow[] = [];
    let next = 0;
    /** A helper's: the stored sources' locked groups, read with the first keys. */
    let shut: ShutGroups | null = null;
    const more = async (): Promise<boolean> => {
      if (next >= all.length) return false;
      const start = next;
      const batch = all.slice(start, start + KEY_BATCH);
      const [found, groups] = await Promise.all([engine.itemsByKey({ keys: batch, kind: 'live', sources: ids, limit: batch.length }), asLocked && shut === null ? shutGroups(engine, ids) : Promise.resolve(shut)]);
      shut = groups;
      next = start + batch.length;
      const byKey = Object.create(null) as Record<string, CatalogItem>;
      for (let i = 0; i < found.length; i += 1) byKey[found[i]!.key] = found[i]!;
      for (let i = 0; i < batch.length; i += 1) {
        const item = byKey[batch[i]!];
        if (item === undefined || (groups !== null && shutItem(item, (key) => lockedKey(edits, key), groups))) continue;
        rows.push(itemRow(item, start + i + 1, { edits, favs: null }));
      }
      return true;
    };
    return { id, total: all.length, rows, more };
  };

  /** The lists or the sources, read whole. */
  const whole = async (of: WholeScope): Promise<Held> => {
    const profile = await engine.profile();
    if (of.t === 'lists') return fixed(of.t, favouriteListsOf(profile === null ? null : profile.doc).map((list): RelayRow => ({ t: 'list', id: list.id, name: list.name, count: list.keys.length })));
    return fixed(of.t, storedSources(profile).map((r): RelayRow => ({ t: 'source', src: r.id, name: r.name.slice(0, MAX_TEXT) })));
  };

  /** Reads `of` from its start (`null`: it isn't there). */
  const open = async (of: Exclude<LineupScope, WholeScope>): Promise<Held | null> => {
    const id = scopeId(of);
    const profile = await engine.profile();
    const doc = profile === null ? null : profile.doc;
    const records = storedSources(profile);
    const edits = Object.create(null) as Record<string, ChannelEdit>;
    const changed = channelEditsOf(doc);
    for (let i = 0; i < changed.length; i += 1) edits[changed[i]!.key] = changed[i]!;
    if (of.t === 'list') return listOf(id, doc, records, of.id, edits);
    let stored = false;
    for (let i = 0; i < records.length; i += 1) if (records[i]!.id === of.src) stored = true;
    if (!stored) return null;
    if (of.t === 'groups') return groupsOf(id, doc, of.src);
    const favs = Object.create(null) as Record<string, true>;
    const lists = favouriteListsOf(doc);
    for (let l = 0; l < lists.length; l += 1) for (let k = 0; k < lists[l]!.keys.length; k += 1) favs[lists[l]!.keys[k]!] = true;
    return groupOf(id, records, of.src, of.name, { edits, favs });
  };

  return {
    async page(n, of, from) {
      if (!options.free()) return ack(n, 'refused');
      const mine = seq;
      let scope = held;
      try {
        // The lists and the sources: read whole, the held scope left as it was.
        if (of.t === 'lists' || of.t === 'sources') scope = await whole(of);
        else if (scope === null || from === 0 || scope.id !== scopeId(of)) {
          held = null;
          const opened = await open(of);
          if (mine !== seq) return ack(n, 'refused');
          if (opened === null) return ack(n, 'missing');
          scope = opened;
          held = opened;
        }
        if (scope.more !== null) while (scope.rows.length < from + PHONE_LINEUP_PAGE && (await scope.more()));
        if (mine !== seq) return ack(n, 'refused');
      } catch (error) {
        console.warn("A phone's lineup could not be read", error);
        return ack(n, 'refused');
      }
      return { k: 'lineup', re: n, total: scope.total, from, rows: scope.rows.slice(from, from + PHONE_LINEUP_PAGE) };
    },

    async play(key) {
      if (!options.free()) return 'refused';
      if (sources.locked()) return 'locked';
      const scope = held;
      let found = false;
      if (scope !== null) for (let i = 0; i < scope.rows.length && !found; i += 1) found = scope.rows[i]!.t === 'item' && (scope.rows[i] as ItemRow).key === key;
      if (!found) return 'missing';
      const mine = seq;
      let channel: LocatedChannel | null;
      try {
        channel = await sources.locate(key);
      } catch (error) {
        console.warn("A phone's channel could not be found", error);
        return 'missing';
      }
      if (mine !== seq) return 'refused';
      if (channel === null) return 'missing';
      options.closeKeyboard();
      options.activity();
      sources.open(channel);
      return null;
    },

    stop() {
      seq += 1;
      held = null;
    },

    drop() {
      held = null;
    },
  };
}
