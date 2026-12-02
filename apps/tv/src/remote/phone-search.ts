import type { CatalogItem, ContentKind, SearchHit, SearchResult } from '@lablo/core';
import type { ItemRef } from '@lablo/data';
import type { RelayAnswer } from '@lablo/data/client';
import type { RelayAckReason, RelayRow } from '@lablo/protocol/relay-frames';

/**
 * A phone's search on the TV (RELAY step 78d, ADR-017 "A phone's search"): the query runs in the
 * TV's own search, and its hits go to the phone a page at a time; a phone's `play` does what OK on
 * that row of the TV's search does.
 *
 * - **The search** is the TV's: the profile's sources in its order, at most core's `SEARCH_LIMIT`
 *   hits, the parental gate as on the TV (main's `remoteSearch` gives `find`). The request's kinds
 *   pass through.
 * - **Pages** of `PHONE_SEARCH_PAGE` rows, read from the hits as the TV's screen reads them
 *   (`items`, a page of refs at a time). `from` 0, or a query or kinds unlike the held search's,
 *   searches again; a later `from` pages the held search. A hit whose item reads `null` (locked or
 *   gone since) is left out, so `from` counts the rows built, not the hits. `total` is every match.
 * - **A row** is the item's key, kind and name, and its group when it has one (the TV's search row
 *   shows the kind and group under the name).
 * - **`play`** looks the key up among the rows built for the held search and reads its item again
 *   where its hit is stored; not there, or reading as another key now, is `missing`. Then the TV's
 *   keyboard closes as Back closes it, the remote's activity is reported, and the item opens: a
 *   channel plays from its group, a movie's or a series' details open (main's `open`).
 * - **Refusals:** `refused` where a key would be (`free`: the gate, an alert, the app hidden) and
 *   when the search fails; `locked` while the licence's lock holds (it covers the TV's search, the
 *   player and the details).
 */

/** The rows of one page (the worker may cut a page that doesn't fit one body). */
export const PHONE_SEARCH_PAGE = 50;

type ItemRow = Extract<RelayRow, { t: 'item' }>;

/** What main gives a phone's search (`remoteSearch` in lazy/remote-file.ts). */
export interface PhoneSearchSources {
  /** The TV's search: the profile's sources in its order, at most core's `SEARCH_LIMIT` hits. */
  find(query: string, kinds: readonly ContentKind[] | undefined): Promise<SearchResult>;
  /** The hits' items (`null`: locked or gone since). */
  items(refs: ItemRef[]): Promise<(CatalogItem | null)[]>;
  /** The licence's lock holds (step 72c). */
  locked(): boolean;
  /** OK on a hit of the TV's search: a channel plays from its group, a movie's or a series' details open. */
  open(item: CatalogItem, hit: SearchHit): void;
}

export interface PhoneSearchOptions {
  readonly sources: PhoneSearchSources;
  /** Nothing is in a phone's way: no gate, no alert, the app not hidden (`PhoneKeys.free`). */
  readonly free: () => boolean;
  /** Closes the TV's keyboard as Back does (`PhoneText.closeKeyboard`). */
  readonly closeKeyboard: () => void;
  /** What a remote key tells the live screen and the player. */
  readonly activity: () => void;
}

export interface PhoneSearch {
  /** A phone's `search` request numbered `n`: its page of rows from `from`, or an `ack` saying why not. */
  page(n: number, query: string, kinds: readonly ContentKind[] | undefined, from: number): Promise<RelayAnswer>;
  /** A phone's `play`: null when its item opened, else why not. */
  play(key: string): Promise<RelayAckReason | null>;
  /** No phone any more: the held search goes. */
  stop(): void;
}

/** The search a phone is paging, and the rows built from it so far. */
interface Held {
  readonly query: string;
  /** The kinds asked for, joined (`''`: every kind). */
  readonly kinds: string;
  readonly total: number;
  readonly hits: readonly SearchHit[];
  /** The rows built (items that read `null` left out), and the hit of each. */
  readonly rows: ItemRow[];
  readonly found: SearchHit[];
  /** The next hit to read. */
  next: number;
}

/** Where a hit's item is stored. */
function refOf(hit: SearchHit): ItemRef {
  return { src: hit.src, kind: hit.kind, gen: hit.gen, catIdx: hit.catIdx, chunk: hit.chunk, slot: hit.slot };
}

function rowOf(item: CatalogItem): ItemRow {
  const row: ItemRow = { t: 'item', key: item.key, kind: item.kind, name: item.name };
  if (item.group !== '') row.group = item.group;
  return row;
}

const kindsKey = (kinds: readonly ContentKind[] | undefined): string => (kinds === undefined ? '' : kinds.join(','));

export function createPhoneSearch(options: PhoneSearchOptions): PhoneSearch {
  const { sources } = options;
  let held: Held | null = null;
  /** Bumps on each stop: a search or a read that answers after it is dropped. */
  let seq = 0;

  const ack = (n: number, why: RelayAckReason): RelayAnswer => ({ k: 'ack', re: n, why });

  return {
    async page(n, query, kinds, from) {
      if (!options.free()) return ack(n, 'refused');
      if (sources.locked()) return ack(n, 'locked');
      const mine = seq;
      const key = kindsKey(kinds);
      let search = held;
      try {
        if (search === null || from === 0 || search.query !== query || search.kinds !== key) {
          const result = await sources.find(query, kinds);
          if (mine !== seq) return ack(n, 'refused');
          search = { query, kinds: key, total: result.total, hits: result.hits, rows: [], found: [], next: 0 };
          held = search;
        }
        while (search.rows.length < from + PHONE_SEARCH_PAGE && search.next < search.hits.length) {
          const slice = search.hits.slice(search.next, search.next + PHONE_SEARCH_PAGE);
          const items = await sources.items(slice.map(refOf));
          search.next += slice.length;
          for (let i = 0; i < slice.length; i += 1) {
            const item = items[i];
            if (item === null || item === undefined) continue;
            search.rows.push(rowOf(item));
            search.found.push(slice[i]!);
          }
        }
      } catch (error) {
        console.warn("A phone's search failed", error);
        return ack(n, 'refused');
      }
      return { k: 'results', re: n, total: search.total, from, rows: search.rows.slice(from, from + PHONE_SEARCH_PAGE) };
    },

    async play(key) {
      if (!options.free()) return 'refused';
      if (sources.locked()) return 'locked';
      const search = held;
      let at = -1;
      if (search !== null) for (let i = 0; i < search.rows.length && at === -1; i += 1) if (search.rows[i]!.key === key) at = i;
      if (search === null || at === -1) return 'missing';
      const hit = search.found[at]!;
      const mine = seq;
      let item: CatalogItem | null | undefined;
      try {
        item = (await sources.items([refOf(hit)]))[0];
      } catch (error) {
        console.warn("A phone's pick could not be read", error);
        return 'missing';
      }
      if (mine !== seq) return 'refused';
      if (item === null || item === undefined || item.key !== key) return 'missing';
      options.closeKeyboard();
      options.activity();
      sources.open(item, hit);
      return null;
    },

    stop() {
      seq += 1;
      held = null;
    },
  };
}
