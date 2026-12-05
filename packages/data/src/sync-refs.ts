/**
 * Sync's id map and the refs it rewrites both ways (ADR-018 §F; RELAY steps 80d1 to 80d2b): the
 * helpers `sync-sections.ts` and `sync-sources.ts` share. Pure, and worker code: no `split`, `Map`
 * or `Set`; ids that are Object.prototype's names are own properties.
 */

import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';

/**
 * This TV's ids to the household's (ADR-018 §F). A household id maps back to the first local id
 * that claims it (`syncIds` never gives one twice).
 */
export interface SyncIds {
  /** Source ids to their `sid`. */
  readonly sources: Readonly<Record<string, string>>;
  /** Favourites lists' ids to their `lid`. */
  readonly lists: Readonly<Record<string, string>>;
  /** User guides' ids to their guide `sid`. */
  readonly guides: Readonly<Record<string, string>>;
}

/** A section's items' fields and registers' values, in household ids, without `t`. */
export interface SectionValues {
  readonly items: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly registers: Readonly<Record<string, unknown>>;
}

const hasOwn = Object.prototype.hasOwnProperty;

export function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return hasOwn.call(record, key) ? record[key] : undefined;
}

/** `record[key] = value` as an own property, whatever the key. */
export function put<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
}

export function table<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** `map` the other way round: each value to the first key that has it. */
export function invert(map: Readonly<Record<string, string>>): Record<string, string> {
  const out = table<string>();
  for (const key of Object.keys(map)) {
    const value = map[key] as string;
    if (out[value] === undefined) out[value] = key;
  }
  return out;
}

/**
 * A content key (`x:<src>:…`, `m:<src>:…`) with its source mapped by `map`, or `null` when it isn't
 * one or its source isn't in `map`.
 */
export function swapSource(key: string, map: Readonly<Record<string, string>>): string | null {
  if (key.indexOf('x:') !== 0 && key.indexOf('m:') !== 0) return null;
  const end = key.indexOf(':', 2);
  if (end < 3) return null;
  const to = own(map, key.slice(2, end));
  return to === undefined ? null : key.slice(0, 2) + to + key.slice(end);
}

/** A local content key in household ids (`null`: its source has no `sid` here). */
export function householdKey(key: string, ids: SyncIds): string | null {
  return swapSource(key, ids.sources);
}

/** A household content key in this TV's ids (`null`: no source here has its `sid`). */
export function localKey(key: string, ids: SyncIds): string | null {
  return swapSource(key, invert(ids.sources));
}

/** An id's text after its kind (`f:<key>` gives the key), or `null` for another kind. */
export function after(id: string, kind: string): string | null {
  return id.indexOf(kind + ':') === 0 ? id.slice(kind.length + 1) : null;
}

/**
 * A guide ref (`u~<guide>`, `<src>:xmltv`, `<src>:tvg<n>`, or `''` for none) with its guide or
 * source mapped, or `null` when it isn't one or isn't mapped.
 */
function swapGuide(ref: string, guides: Readonly<Record<string, string>>, sources: Readonly<Record<string, string>>): string | null {
  if (ref === '') return '';
  if (ref.indexOf('u~') === 0) {
    const to = own(guides, ref.slice(2));
    return to === undefined ? null : 'u~' + to;
  }
  const at = ref.indexOf(':');
  if (at === -1) return null;
  const to = own(sources, ref.slice(0, at));
  return to === undefined ? null : to + ref.slice(at);
}

/** A local guide ref in household ids (`null`: its guide or source has no `sid` here). */
export function householdGuide(ref: string, ids: SyncIds): string | null {
  return swapGuide(ref, ids.guides, ids.sources);
}

/** A household guide ref in this TV's ids (`null`: no guide or source here has its `sid`). */
export function localGuide(ref: string, ids: SyncIds): string | null {
  return swapGuide(ref, invert(ids.guides), invert(ids.sources));
}

/** The live items of `doc` of one kind: each one's text after the kind, its fields and its `t`. */
export function liveItems(doc: SyncDoc, kind: string): { rest: string; item: SyncItem }[] {
  const out: { rest: string; item: SyncItem }[] = [];
  for (const id of Object.keys(doc.items)) {
    const item = doc.items[id] as SyncItem;
    const rest = after(id, kind);
    if (rest !== null && item.gone !== true) out.push({ rest, item });
  }
  return out;
}
