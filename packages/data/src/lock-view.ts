/**
 * The query worker's locks (RELAY step 38, architecture.md §1.4 item 10, "Built in step 38a"): which categories and
 * live channels parental control locks, over the loaded catalogs' categories.
 *
 * - **A category** is adult when its panel marked one of its items adult (`CategoryInfo.adult`,
 *   kept by the ingest) or its name holds an adult word (core `adultName`). It is locked when the
 *   user locked it, or, while "Lock adult groups" is on, when it is adult and the user didn't open
 *   it (parental.ts). Its source, kind and name decide, as the user's choices are kept by them.
 * - **A live channel** is locked when the user locked it (`ChannelEdit.locked`).
 * - **A kids viewer** (step 81b2, `KidsLocks`) sees only its allow-list, and the PIN opens none of
 *   the rest: a category its groups name that is neither adult (whatever "Lock adult groups" or an
 *   opened choice says) nor locked by the user's choice; and an item of its allowed lists from any
 *   other category the catalog lists that is neither. A channel the user locked never shows. The
 *   others are left out of its categories, not marked.
 *
 * The query service serves the marks (`mark`) at every `categories`, and while the session is
 * locked (for a kids viewer, always) asks `categoryLocked`, `keyLocked`, `itemLocked` and
 * `searchHide` before handing out anything. Built from one load and one read of the locks; the
 * service drops it when either changes.
 */

import type { CatalogItem, ContentKey, ContentKind, SearchSegment } from '@lablo/core';
import { adultName, keySource } from '@lablo/core';
import type { ChannelEdit } from './channel-edits';
import type { CategoryInfo } from './chunker';
import type { LockRef, ParentalState } from './parental';
import { lockId } from './parental';
import { viewersOf } from './viewers';

/** One loaded catalog's categories of one kind. */
export interface LoadedCategories {
  src: string;
  kind: ContentKind;
  infos: readonly CategoryInfo[];
}

/** A kids viewer's allow-list as the locks take it (step 81b2): the groups it may open, and the keys of its allowed lists. */
export type KidsLocks = { groups: LockRef[]; keys: ContentKey[] };

/**
 * Viewer `id`'s allow-list in `doc`, a profile document as stored (never a view: there its lists
 * are at the top): `null` for an adult, the main viewer, or an id `viewersOf` doesn't read.
 */
export function kidsLocksOf(doc: unknown, id: string): KidsLocks | null {
  const viewers = viewersOf(doc);
  for (let v = 0; v < viewers.length; v += 1) {
    const viewer = viewers[v]!;
    if (viewer.id !== id) continue;
    const allow = viewer.kids;
    if (viewer.kind !== 'kids' || allow === undefined) return null;
    const keys: ContentKey[] = [];
    const lists: readonly unknown[] = viewer.data !== undefined && viewer.data.favouriteLists !== undefined ? viewer.data.favouriteLists : [];
    for (let l = 0; l < lists.length; l += 1) {
      const list = lists[l] as { id?: unknown; keys?: unknown } | null;
      if (typeof list !== 'object' || list === null || allow.lists.indexOf(list.id as string) === -1 || !Array.isArray(list.keys)) continue;
      for (let k = 0; k < list.keys.length; k += 1) {
        const key: unknown = list.keys[k];
        if (typeof key === 'string' && key !== '') keys.push(key);
      }
    }
    return { groups: allow.groups, keys };
  }
  return null;
}

/** A catalog's categories of one kind in a set: by `catIdx`, and by name. */
interface Cats {
  idx: Record<number, true>;
  names: Record<string, true>;
}

export class LockView {
  /** The user's choices, by `lockId`. */
  private readonly choices = Object.create(null) as Record<string, boolean>;
  /** Per catalog and kind (`src|kind`), its locked categories (an adult's). */
  private readonly locked = Object.create(null) as Record<string, Cats>;
  /** A kids viewer's, per catalog and kind: the categories it may open. */
  private readonly open = Object.create(null) as Record<string, Cats>;
  /** A kids viewer's, per catalog and kind: the categories its lists' items may show from (neither adult nor locked by the user). */
  private readonly listable = Object.create(null) as Record<string, Cats>;
  /** A kids viewer's groups, by `lockId`. */
  private readonly allowed = Object.create(null) as Record<string, true>;
  /** A kids viewer's allowed lists' keys. */
  private readonly listed = Object.create(null) as Record<ContentKey, true>;
  /** The locked live channels' keys. */
  private readonly channels = Object.create(null) as Record<ContentKey, true>;
  /** The kinds with something locked, in `CONTENT_KINDS`' order (a kids viewer's: none, since the PIN opens nothing). */
  readonly kinds: ContentKind[] = [];

  constructor(
    lists: readonly LoadedCategories[],
    private readonly state: ParentalState,
    edits: readonly ChannelEdit[],
    private readonly kids: KidsLocks | null = null,
  ) {
    for (let i = 0; i < state.groups.length; i += 1) this.choices[lockId(state.groups[i]!)] = state.groups[i]!.locked;
    if (kids !== null) {
      for (let g = 0; g < kids.groups.length; g += 1) this.allowed[lockId(kids.groups[g]!)] = true;
      for (let k = 0; k < kids.keys.length; k += 1) this.listed[kids.keys[k]!] = true;
    }
    const any: Record<string, true> = {};
    for (let l = 0; l < lists.length; l += 1) {
      const { src, kind, infos } = lists[l]!;
      const locked: Cats = { idx: {}, names: Object.create(null) as Record<string, true> };
      const open: Cats = { idx: {}, names: Object.create(null) as Record<string, true> };
      const listable: Cats = { idx: {}, names: Object.create(null) as Record<string, true> };
      for (let c = 0; c < infos.length; c += 1) {
        const info = infos[c]!;
        const lock = this.lockOf(src, kind, info);
        if (lock.locked) {
          locked.idx[info.catIdx] = true;
          locked.names[info.name] = true;
          any[kind] = true;
        }
        if (lock.kidsSee === 'none') continue;
        listable.idx[info.catIdx] = true;
        listable.names[info.name] = true;
        if (lock.kidsSee !== 'all') continue;
        open.idx[info.catIdx] = true;
        open.names[info.name] = true;
      }
      this.locked[src + '|' + kind] = locked;
      this.open[src + '|' + kind] = open;
      this.listable[src + '|' + kind] = listable;
    }
    for (let e = 0; e < edits.length; e += 1) {
      if (edits[e]!.locked !== true) continue;
      this.channels[edits[e]!.key] = true;
      any['live'] = true;
    }
    if (kids !== null) return;
    const all: ContentKind[] = ['live', 'movie', 'series'];
    for (let k = 0; k < all.length; k += 1) if (any[all[k]!] === true) this.kinds.push(all[k]!);
  }

  /**
   * Whether `info` of `src`'s `kind` is adult and whether it is locked; and what a kids viewer
   * sees of it: `all` (one of its groups), `listed` (only its lists' items), or `none` (adult, or
   * locked by the user).
   */
  private lockOf(src: string, kind: ContentKind, info: CategoryInfo): { adult: boolean; locked: boolean; kidsSee: 'all' | 'listed' | 'none' } {
    const adult = info.adult === true || adultName(info.name);
    const ref: LockRef = { src, kind, name: info.name };
    const id = lockId(ref);
    const choice = this.choices[id];
    const kidsSee = adult || choice === true ? 'none' : this.allowed[id] === true ? 'all' : 'listed';
    return { adult, locked: choice === undefined ? this.state.adult && adult : choice, kidsSee };
  }

  /**
   * `infos` of `src`'s `kind` as served: an adult or locked one a copy with `adult` and `locked`,
   * the others as they are. A kids viewer's: only those it may open, as they are.
   */
  mark(src: string, kind: ContentKind, infos: readonly CategoryInfo[]): CategoryInfo[] {
    if (this.kids !== null) return infos.filter((info) => this.lockOf(src, kind, info).kidsSee === 'all');
    return infos.map((info) => {
      const lock = this.lockOf(src, kind, info);
      if (!lock.adult && !lock.locked) return info;
      const out: CategoryInfo = { ...info };
      if (lock.adult) out.adult = true;
      if (lock.locked) out.locked = true;
      return out;
    });
  }

  /**
   * Whether an item of category `cat` of catalog `id` (`src|kind`) is kept back by its category,
   * found by its `catIdx` or name (`by`); `key` the item's key (`null`: the category's chunks).
   */
  private kept(id: string, by: 'idx' | 'names', cat: number | string, key: ContentKey | null): boolean {
    if (this.kids === null) {
      const locked = this.locked[id];
      return locked !== undefined && (locked[by] as Record<string, true>)[cat] === true;
    }
    const open = this.open[id];
    if (open !== undefined && (open[by] as Record<string, true>)[cat] === true) return false;
    const listable = this.listable[id];
    return !(key !== null && this.listed[key] === true && listable !== undefined && (listable[by] as Record<string, true>)[cat] === true);
  }

  /** Whether category `catIdx` of `src`'s `kind` is locked, or not one a kids viewer may open (its chunks served empty). */
  categoryLocked(src: string, kind: ContentKind, catIdx: number): boolean {
    return this.kept(src + '|' + kind, 'idx', catIdx, null);
  }

  /** Whether the user locked live channel `key`. */
  channelLocked(key: ContentKey): boolean {
    return this.channels[key] === true;
  }

  /** Whether the item `key` stored in category `catIdx` of `src`'s `kind` is kept back (a key lookup's). */
  keyLocked(src: string, kind: ContentKind, catIdx: number, key: ContentKey): boolean {
    return this.channelLocked(key) || this.kept(src + '|' + kind, 'idx', catIdx, key);
  }

  /** Whether `item` is kept back: its category (its `group` is its category's name), or the channel itself. */
  itemLocked(item: CatalogItem): boolean {
    return (item.kind === 'live' && this.channelLocked(item.key)) || this.kept(item.src + '|' + item.kind, 'names', item.group, item.key);
  }

  /** For search: whether item `index` of `segment` is kept back (`null`: nothing of the segment is). */
  searchHide(segment: SearchSegment): ((index: number) => boolean) | null {
    const id = segment.src + '|' + segment.kind;
    const items: Record<number, true> = {};
    let some = false;
    if (segment.kind === 'live') {
      for (const key in this.channels) {
        // (Another source's key is never looked up: a hash that only collides would hide a channel.)
        const index = keySource(key) === segment.src ? segment.indexOfKey(key) : -1;
        if (index === -1) continue;
        items[index] = true;
        some = true;
      }
    }
    if (this.kids === null) {
      const locked = this.locked[id];
      if (!some && (locked === undefined || Object.keys(locked.idx).length === 0)) return null;
      return (index) => items[index] === true || (locked !== undefined && locked.idx[segment.chunkOf(index).catIdx] === true);
    }
    // A kids viewer's lists' items in this segment (`items` reads each hit again by its own key).
    const listed: Record<number, true> = {};
    for (const key in this.listed) {
      const index = keySource(key) === segment.src ? segment.indexOfKey(key) : -1;
      if (index !== -1) listed[index] = true;
    }
    const open = this.open[id];
    const listable = this.listable[id];
    return (index) => {
      if (items[index] === true) return true;
      const cat = segment.chunkOf(index).catIdx;
      if (open !== undefined && open.idx[cat] === true) return false;
      return !(listed[index] === true && listable !== undefined && listable.idx[cat] === true);
    };
  }
}
