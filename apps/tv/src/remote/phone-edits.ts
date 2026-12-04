import type { CatalogItem, ContentKey } from '@lablo/core';
import type { CategoryInfo, LoadedProfile, ProfileEdit, StoredSource } from '@lablo/data';
import type { FavouriteList, GroupRef, KeyItemsRequest, LockState } from '@lablo/data/client';
import { channelEditsOf, favouriteListsOf, groupId, groupOrderOf } from '@lablo/data/client';
import type { RelayAckReason, RelayEdit } from '@lablo/protocol/relay-frames';
import { railEntries, readLocks } from '../live/live-state';
import { storedSources } from '../onboarding/engine-loader';
import { favouriteItem } from '../player/favourite-menu';
import { shutGroups, shutItem } from './as-locked';

/**
 * A phone's lineup edits on the TV (RELAY step 78f1, ADR-017 "A phone's edits"): each wire edit
 * becomes the `ProfileEdit` the TV's own screens make, through the query worker (`editProfile`).
 *
 * - **A key** is looked up in the catalog first (`itemsByKey`: live, the stored sources, one key):
 *   it gives the `FavouriteItem` the TV's menus make (`favouriteItem(item, now())`), and a locked
 *   channel is left out while the session is locked. Not found: `missing`.
 * - **Favourites** go as they come, with the item for `add` and `newList`'s key. A list that isn't
 *   there, or a key `remove` and `move` name that isn't in it: `missing` (a key no source has now
 *   is still the list's to take out, as on the TV's list screen).
 * - **Groups:** `hide` and `show` as they come; `move {group, to}` becomes the order Settings ›
 *   "Channel groups" would store: every stored source's groups in the rail's order, once each
 *   (hidden ones in, locked ones only while the session is unlocked), with the source's own put
 *   back in their slots after the moved one goes to `to` among them. A group that isn't among its
 *   source's groups as the phone's `groups {src}` lists them: `missing`. A move to its own place
 *   writes nothing, as the screen's.
 * - **Channels:** `hide`, `rename` and `number` with the item; `show` and `reset` by key. **The
 *   PIN stays on the TV:** the wire has no `lock` or `unlock`, and a `reset` of a locked channel
 *   (its lock would go with its other changes) is `locked`.
 * - **A family helper's** (step 79d1, `asLocked`, as-locked.ts): the TV reads as locked whatever
 *   its session is: a locked group, a locked channel and a channel of a locked group are
 *   `missing` (a reset too: not even its `locked` says it is there).
 * - **The answer:** `null` when it went through (then main's live screen reads again, `changed`);
 *   `refused` where a key would be (`free`), when the worker changed nothing (an edit past a cap
 *   too: `editProfile` gives false) and when a read or the write fails. The licence's lock doesn't
 *   stop an edit: Settings' groups and channels stay open under it.
 * - Edits run one after another, each answered in turn.
 */

/** What the router reads and writes (a `DataEngine` fits). */
export interface PhoneEditsEngine {
  profile(): Promise<LoadedProfile | null>;
  categories(src: string, kind: 'live'): Promise<CategoryInfo[]>;
  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]>;
  lockState?(): Promise<LockState>;
  editProfile(edit: ProfileEdit): Promise<boolean>;
}

/** What main gives a phone's edits. */
export interface PhoneEditSources {
  readonly engine: PhoneEditsEngine;
  /** An edit went through: the live screen reads the lists and groups again (`lists`), or the channels. */
  changed(lists: boolean): void;
}

export interface PhoneEditsOptions {
  readonly sources: PhoneEditSources;
  /** Nothing is in a phone's way: no gate, no alert, the app not hidden (`PhoneKeys.free`). */
  readonly free: () => boolean;
  /** The wall clock (epoch ms): a new favourite's or entry's `added`. */
  readonly now?: () => number;
  /** A family helper's (step 79d1, as-locked.ts): the TV reads as locked whatever its session is. */
  readonly asLocked?: boolean;
}

export interface PhoneEdits {
  /** A phone's edit: null once it went through, else why not. */
  edit(edit: RelayEdit): Promise<RelayAckReason | null>;
}

type FavouriteWire = Extract<RelayEdit, { kind: 'favourite' }>['change'];
type GroupWire = Extract<RelayEdit, { kind: 'group' }>['change'];
type ChannelWire = Extract<RelayEdit, { kind: 'channel' }>['change'];

/** What an edit reads first: the profile's document and its stored sources. */
interface Stored {
  readonly doc: unknown;
  readonly records: StoredSource[];
}

const ignore = (): void => undefined;

export function createPhoneEdits(options: PhoneEditsOptions): PhoneEdits {
  const { engine } = options.sources;
  const now = options.now ?? (() => Date.now());
  /** The edits, one after another. */
  let chain: Promise<unknown> = Promise.resolve();

  const stored = async (): Promise<Stored> => {
    const profile = await engine.profile();
    return { doc: profile === null ? null : profile.doc, records: storedSources(profile) };
  };

  const asLocked = options.asLocked === true;

  /**
   * Live channel `key`'s item in the stored sources now (`null`: none, or locked while the session
   * is; a helper's: locked, or of a locked group, whatever the session).
   */
  const itemOf = async (key: ContentKey, doc: unknown, records: readonly StoredSource[]): Promise<CatalogItem | null> => {
    const ids = records.map((r) => r.id);
    const [found, shut] = await Promise.all([engine.itemsByKey({ keys: [key], kind: 'live', sources: ids, limit: 1 }), asLocked ? shutGroups(engine, ids) : null]);
    // (The worker checks each item's own key.)
    if (found.length === 0) return null;
    const item = found[0]!;
    if (shut === null) return item;
    const edits = channelEditsOf(doc);
    const locked = (k: string): boolean => {
      for (let i = 0; i < edits.length; i += 1) if (edits[i]!.key === k && edits[i]!.locked === true) return true;
      return false;
    };
    return shutItem(item, locked, shut) ? null : item;
  };

  /** Writes `edit`: null when it went through (main reads again), `refused` when it changed nothing. */
  const save = async (edit: ProfileEdit, lists: boolean): Promise<RelayAckReason | null> => {
    if (!(await engine.editProfile(edit))) return 'refused';
    options.sources.changed(lists);
    return null;
  };

  const favourite = async (change: FavouriteWire): Promise<RelayAckReason | null> => {
    const { doc, records } = await stored();
    if (change.op === 'newList') {
      if (change.key === undefined) return save({ kind: 'favourite', change: { op: 'newList', id: change.id, name: change.name } }, true);
      const item = await itemOf(change.key, doc, records);
      return item === null ? 'missing' : save({ kind: 'favourite', change: { op: 'newList', id: change.id, name: change.name, item: favouriteItem(item, now()) } }, true);
    }
    let list: FavouriteList | null = null;
    const lists = favouriteListsOf(doc);
    for (let i = 0; i < lists.length; i += 1) if (lists[i]!.id === change.list) list = lists[i]!;
    if (list === null) return 'missing';
    if (change.op === 'add') {
      const item = await itemOf(change.key, doc, records);
      return item === null ? 'missing' : save({ kind: 'favourite', change: { op: 'add', list: change.list, item: favouriteItem(item, now()) } }, true);
    }
    if ((change.op === 'remove' || change.op === 'move') && list.keys.indexOf(change.key) === -1) return 'missing';
    return save({ kind: 'favourite', change }, true);
  };

  /** Every stored source's live groups as Settings › "Channel groups" lists them, once each. */
  const railGroups = async (doc: unknown, records: readonly StoredSource[]): Promise<GroupRef[]> => {
    const [infos, locks] = await Promise.all([Promise.all(records.map((r) => engine.categories(r.id, 'live'))), readLocks(engine, 'live')]);
    const entries = railEntries(
      records.map((r, i) => ({ src: r.id, categories: infos[i]! })),
      { lists: [], hidden: [], order: groupOrderOf(doc) },
      // (A helper's: never unlocked.)
      { unlocked: locks.unlocked && !asLocked, entry: false },
    );
    const groups: GroupRef[] = [];
    const seen = Object.create(null) as Record<string, true>;
    // (Entry 0 is "All channels"; a source's categories of one name are one group.)
    for (let i = 1; i < entries.length; i += 1) {
      const ref: GroupRef = { src: entries[i]!.parts[0]!.src, name: entries[i]!.name };
      const id = groupId(ref);
      if (seen[id] === true) continue;
      seen[id] = true;
      groups.push(ref);
    }
    return groups;
  };

  const group = async (change: GroupWire): Promise<RelayAckReason | null> => {
    const { doc, records } = await stored();
    const all = await railGroups(doc, records);
    const src = change.group.src;
    const id = groupId(change.group);
    /** The source's groups in their order, and the moved one's place among them. */
    const mine: GroupRef[] = [];
    let at = -1;
    for (let i = 0; i < all.length; i += 1) {
      if (all[i]!.src !== src) continue;
      if (groupId(all[i]!) === id) at = mine.length;
      mine.push(all[i]!);
    }
    if (at === -1) return 'missing';
    const ref = mine[at]!;
    if (change.op !== 'move') return save({ kind: 'group', change: { op: change.op, group: ref } }, true);
    const to = Math.min(mine.length - 1, change.to);
    if (to === at) return 'refused';
    const moved = mine.slice();
    moved.splice(at, 1);
    moved.splice(to, 0, ref);
    let next = 0;
    const groups = all.map((g) => (g.src === src ? moved[next++]! : g));
    return save({ kind: 'group', change: { op: 'order', groups } }, true);
  };

  const channel = async (change: ChannelWire): Promise<RelayAckReason | null> => {
    const { doc, records } = await stored();
    const item = await itemOf(change.key, doc, records);
    if (item === null) return 'missing';
    if (change.op === 'show') return save({ kind: 'channel', change: { op: 'show', key: item.key } }, false);
    if (change.op === 'reset') {
      // The lock would go with the other changes: the PIN stays on the TV.
      const edits = channelEditsOf(doc);
      for (let i = 0; i < edits.length; i += 1) if (edits[i]!.key === item.key && edits[i]!.locked === true) return 'locked';
      return save({ kind: 'channel', change: { op: 'reset', key: item.key } }, false);
    }
    const made = favouriteItem(item, now());
    if (change.op === 'hide') return save({ kind: 'channel', change: { op: 'hide', item: made } }, false);
    if (change.op === 'rename') return save({ kind: 'channel', change: { op: 'rename', item: made, name: change.name } }, false);
    return save({ kind: 'channel', change: { op: 'number', item: made, number: change.number } }, false);
  };

  const run = async (edit: RelayEdit): Promise<RelayAckReason | null> => {
    if (!options.free()) return 'refused';
    try {
      if (edit.kind === 'favourite') return await favourite(edit.change);
      if (edit.kind === 'group') return await group(edit.change);
      return await channel(edit.change);
    } catch (error) {
      console.warn("A phone's edit didn't go through", error);
      return 'refused';
    }
  };

  return {
    edit(edit) {
      const answer = chain.then(() => run(edit));
      chain = answer.then(ignore, ignore);
      return answer;
    },
  };
}
