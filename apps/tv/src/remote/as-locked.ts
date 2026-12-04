import type { CatalogItem } from '@lablo/core';
import type { CategoryInfo } from '@lablo/data';
import type { RailLocks } from '../live/live-state';

/**
 * A family helper's view of the TV (RELAY step 79d1, ADR-017 "What a helper can do"): the TV reads
 * as locked whatever its parental session is. Someone at the TV who unlocked with the PIN unlocked
 * it for the TV, not for a phone far away, so a helper's lineup and edits never see a locked group
 * or channel. While the TV's session is locked the query worker keeps them back itself; while it is
 * unlocked it serves them, and these leave them out:
 *
 * - **Groups:** the rail's locks read with `unlocked: false` (`asLockedLocks`), so a locked
 *   category (the adult lock included: the worker's `CategoryInfo.locked`) is left out.
 * - **Channels:** one the user locked (its edit's `locked`), or one in a locked category of its
 *   source by name (`shutItem`: the wire names a group by its source and name), is left out.
 *
 * A group's count may still hold its locked channels' places (the worker counts them while the
 * TV is unlocked); a helper never gets their names.
 */

/** A source's locked groups by name: `src` + newline + the name. */
export type ShutGroups = Record<string, true>;

/** The rail's locks as a helper reads them: never unlocked. */
export function asLockedLocks(locks: RailLocks): RailLocks {
  return { unlocked: false, entry: locks.entry };
}

/** The locked live groups of `srcs` by name (each source's categories as the worker serves them). */
export async function shutGroups(engine: { categories(src: string, kind: 'live'): Promise<CategoryInfo[]> }, srcs: readonly string[]): Promise<ShutGroups> {
  const infos = await Promise.all(srcs.map((src) => engine.categories(src, 'live')));
  const shut = Object.create(null) as ShutGroups;
  for (let s = 0; s < srcs.length; s += 1) {
    const cats = infos[s]!;
    for (let c = 0; c < cats.length; c += 1) if (cats[c]!.locked === true) shut[srcs[s]! + '\n' + cats[c]!.name] = true;
  }
  return shut;
}

/** Whether a helper may not see `item`: the user locked it (`locked`, by key), or its group is locked. */
export function shutItem(item: Pick<CatalogItem, 'key' | 'src' | 'group'>, locked: (key: string) => boolean, shut: ShutGroups): boolean {
  return locked(item.key) || shut[item.src + '\n' + item.group] === true;
}
