import type { CatalogItem, ContentKind, SearchHit, SearchResult } from '@lablo/core';
import type { ItemRef } from '@lablo/data';
import { describe, expect, it } from 'vitest';
import type { PhoneSearchSources } from './phone-search';
import { PHONE_SEARCH_PAGE, createPhoneSearch } from './phone-search';

/**
 * A phone's search on the TV (RELAY step 78d): the TV's own search answers it a page at a time,
 * and a phone's `play` does what OK on that row of the TV's search does.
 */

interface Held<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function held<T>(): Held<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

/** Hit `i` of the fake catalog: stored at chunk `i`, slot `i + 1`, generation 3. */
function hitOf(i: number, kind: ContentKind = 'live'): SearchHit {
  return { src: 's1', kind, gen: 3, index: i, catIdx: 7, chunk: i, slot: i + 1, match: 0 as never, favourite: false };
}

/** Item `i`: every other one has a group. */
function itemOf(i: number, kind: ContentKind = 'live'): CatalogItem {
  return { key: `x:s1:${kind}:${i}`, src: 's1', kind, name: `Channel ${i}`, group: i % 2 === 0 ? `Group ${i}` : '', url: `http://a.example/${i}` } as CatalogItem;
}

function setup(options: { hits?: number; total?: number } = {}) {
  const count = options.hits ?? 120;
  const finds: Array<{ query: string; kinds: readonly ContentKind[] | undefined }> = [];
  const reads: ItemRef[][] = [];
  const opened: Array<{ item: CatalogItem; hit: SearchHit }> = [];
  const order: string[] = [];
  const state = {
    free: true,
    locked: false,
    /** Items that read `null` now (locked or gone since the search). */
    gone: new Set<number>(),
    /** An item that reads as another key now (a catalog swap). */
    swapped: new Set<number>(),
    /** The next `find` (and `items`) answers wait for the test. */
    holdFind: null as Held<SearchResult> | null,
    holdItems: null as Held<(CatalogItem | null)[]> | null,
    failFind: false,
    failItems: false,
  };
  const sources: PhoneSearchSources = {
    find: (query, kinds) => {
      finds.push({ query, kinds });
      if (state.failFind) return Promise.reject(new Error('no worker'));
      if (state.holdFind !== null) return state.holdFind.promise;
      const hits: SearchHit[] = [];
      for (let i = 0; i < count; i += 1) hits.push(hitOf(i, kinds?.[0] ?? 'live'));
      return Promise.resolve({ query, hits, total: options.total ?? count });
    },
    items: (refs) => {
      reads.push(refs);
      if (state.failItems) return Promise.reject(new Error('no chunk'));
      if (state.holdItems !== null) return state.holdItems.promise;
      return Promise.resolve(refs.map((ref) => (state.gone.has(ref.chunk) ? null : state.swapped.has(ref.chunk) ? itemOf(ref.chunk + 1000, ref.kind) : itemOf(ref.chunk, ref.kind))));
    },
    locked: () => state.locked,
    open: (item, hit) => {
      order.push('open');
      opened.push({ item, hit });
    },
  };
  const search = createPhoneSearch({
    sources,
    free: () => state.free,
    closeKeyboard: () => order.push('keyboard'),
    activity: () => order.push('activity'),
  });
  return { search, state, finds, reads, opened, order };
}

const keysOf = (answer: unknown): string[] => (answer as { rows: Array<{ key: string }> }).rows.map((row) => row.key);

describe('a phone search page (step 78d)', () => {
  it("is the TV's search: the query and kinds asked once, the first page of rows with their kind, name and group", async () => {
    const t = setup({ total: 1234 });
    const answer = await t.search.page(4, 'chan', undefined, 0);
    expect(t.finds).toEqual([{ query: 'chan', kinds: undefined }]);
    expect(answer).toMatchObject({ k: 'results', re: 4, total: 1234, from: 0 });
    const rows = (answer as { rows: unknown[] }).rows;
    expect(rows).toHaveLength(PHONE_SEARCH_PAGE);
    expect(rows[0]).toEqual({ t: 'item', key: 'x:s1:live:0', kind: 'live', name: 'Channel 0', group: 'Group 0' });
    // A group the provider didn't give is left out, not sent empty.
    expect(rows[1]).toEqual({ t: 'item', key: 'x:s1:live:1', kind: 'live', name: 'Channel 1' });
    expect(PHONE_SEARCH_PAGE).toBe(50);
  });

  it("reads the hits' items 50 at a time, where each hit is stored", async () => {
    const t = setup();
    await t.search.page(4, 'chan', undefined, 0);
    expect(t.reads).toHaveLength(1);
    expect(t.reads[0]).toHaveLength(50);
    expect(t.reads[0]![3]).toEqual({ src: 's1', kind: 'live', gen: 3, catIdx: 7, chunk: 3, slot: 4 });
  });

  it('passes the kinds a phone asks for', async () => {
    const t = setup();
    const answer = await t.search.page(4, 'chan', ['movie'], 0);
    expect(t.finds).toEqual([{ query: 'chan', kinds: ['movie'] }]);
    expect(keysOf(answer)[0]).toBe('x:s1:movie:0');
  });

  it('pages the held search from a later `from`, reading only the hits it needs', async () => {
    const t = setup();
    await t.search.page(4, 'chan', undefined, 0);
    const second = await t.search.page(5, 'chan', undefined, 50);
    expect(t.finds).toHaveLength(1);
    expect(second).toMatchObject({ k: 'results', re: 5, total: 120, from: 50 });
    expect(keysOf(second)).toEqual(Array.from({ length: 50 }, (_, i) => `x:s1:live:${50 + i}`));
    expect(t.reads.map((r) => r[0]!.chunk)).toEqual([0, 50]);
    // The last page: the 20 left.
    const third = await t.search.page(6, 'chan', undefined, 100);
    expect(keysOf(third)).toHaveLength(20);
    expect(t.reads.map((r) => [r[0]!.chunk, r.length])).toEqual([
      [0, 50],
      [50, 50],
      [100, 20],
    ]);
    // Past the end: no rows, nothing read.
    const past = await t.search.page(7, 'chan', undefined, 120);
    expect(past).toEqual({ k: 'results', re: 7, total: 120, from: 120, rows: [] });
    expect(t.reads).toHaveLength(3);
  });

  it('runs the search again from 0, for another query, or for other kinds', async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    await t.search.page(2, 'chan', undefined, 0);
    expect(t.finds).toHaveLength(2);
    const other = await t.search.page(3, 'other', undefined, 50);
    expect(t.finds.map((f) => f.query)).toEqual(['chan', 'chan', 'other']);
    expect(keysOf(other)[0]).toBe('x:s1:live:50');
    await t.search.page(4, 'other', ['live'], 50);
    expect(t.finds).toHaveLength(4);
    await t.search.page(5, 'other', ['live'], 100);
    expect(t.finds).toHaveLength(4);
    await t.search.page(6, 'other', ['live', 'movie'], 100);
    expect(t.finds).toHaveLength(5);
  });

  it('leaves out a hit whose item reads null, and `from` counts the rows sent: no row twice, none skipped', async () => {
    const t = setup();
    t.state.gone.add(2);
    t.state.gone.add(60);
    const first = await t.search.page(1, 'chan', undefined, 0);
    // 49 of the first 50 hits read: one more read fills the page.
    expect(keysOf(first)).toHaveLength(50);
    expect(keysOf(first)).not.toContain('x:s1:live:2');
    expect(keysOf(first)[49]).toBe('x:s1:live:50');
    const second = await t.search.page(2, 'chan', undefined, 50);
    const all = [...keysOf(first), ...keysOf(second)];
    expect(new Set(all).size).toBe(all.length);
    expect(keysOf(second)[0]).toBe('x:s1:live:51');
    expect(keysOf(second)).not.toContain('x:s1:live:60');
    const third = await t.search.page(3, 'chan', undefined, 100);
    expect(keysOf(third)).toEqual(Array.from({ length: 18 }, (_, i) => `x:s1:live:${102 + i}`));
  });

  it("refuses where a key would be refused, and says `locked` under the licence's lock, searching nothing", async () => {
    const t = setup();
    t.state.free = false;
    expect(await t.search.page(1, 'chan', undefined, 0)).toEqual({ k: 'ack', re: 1, why: 'refused' });
    t.state.free = true;
    t.state.locked = true;
    expect(await t.search.page(2, 'chan', undefined, 0)).toEqual({ k: 'ack', re: 2, why: 'locked' });
    expect(t.finds).toEqual([]);
    expect(t.reads).toEqual([]);
  });

  it('refuses a search or a read that fails; the next page reads what it missed', async () => {
    const t = setup();
    t.state.failFind = true;
    expect(await t.search.page(1, 'chan', undefined, 0)).toEqual({ k: 'ack', re: 1, why: 'refused' });
    t.state.failFind = false;
    await t.search.page(2, 'chan', undefined, 0);
    t.state.failItems = true;
    expect(await t.search.page(3, 'chan', undefined, 50)).toEqual({ k: 'ack', re: 3, why: 'refused' });
    t.state.failItems = false;
    const again = await t.search.page(4, 'chan', undefined, 50);
    expect(keysOf(again)[0]).toBe('x:s1:live:50');
    expect(t.finds).toHaveLength(2);
  });
});

describe("a phone's play (step 78d)", () => {
  it("opens a row's item as OK on the TV's search does, after the TV's keyboard closes and the remote's activity", async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    expect(await t.search.play('x:s1:live:7')).toBeNull();
    expect(t.opened).toEqual([{ item: itemOf(7), hit: hitOf(7) }]);
    expect(t.order).toEqual(['keyboard', 'activity', 'open']);
    // The item is read again now, where its hit is stored.
    expect(t.reads[1]).toEqual([{ src: 's1', kind: 'live', gen: 3, catIdx: 7, chunk: 7, slot: 8 }]);
  });

  it('finds a row of a later page, a movie as a channel', async () => {
    const t = setup();
    await t.search.page(1, 'film', ['movie'], 0);
    await t.search.page(2, 'film', ['movie'], 50);
    expect(await t.search.play('x:s1:movie:77')).toBeNull();
    expect(t.opened.map((o) => [o.item.key, o.hit.chunk])).toEqual([['x:s1:movie:77', 77]]);
  });

  it('is `missing` for a key no row of the held search has: before any search, past the rows built, after a new search', async () => {
    const t = setup();
    expect(await t.search.play('x:s1:live:1')).toBe('missing');
    await t.search.page(1, 'chan', undefined, 0);
    expect(await t.search.play('x:s1:live:60')).toBe('missing');
    await t.search.page(2, 'chan', ['movie'], 0);
    expect(await t.search.play('x:s1:live:1')).toBe('missing');
    expect(t.opened).toEqual([]);
    expect(t.order).toEqual([]);
  });

  it("is `missing` when the row's item reads null now, or as another key, or can't be read", async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    t.state.gone.add(3);
    expect(await t.search.play('x:s1:live:3')).toBe('missing');
    t.state.swapped.add(4);
    expect(await t.search.play('x:s1:live:4')).toBe('missing');
    t.state.failItems = true;
    expect(await t.search.play('x:s1:live:5')).toBe('missing');
    expect(t.opened).toEqual([]);
    expect(t.order).toEqual([]);
  });

  it("refuses where a key would be refused, and says `locked` under the licence's lock, reading nothing", async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    t.state.free = false;
    expect(await t.search.play('x:s1:live:1')).toBe('refused');
    t.state.free = true;
    t.state.locked = true;
    expect(await t.search.play('x:s1:live:1')).toBe('locked');
    expect(t.reads).toHaveLength(1);
    expect(t.opened).toEqual([]);
  });

  it("opens nothing when the phone went while its item was read", async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    t.state.holdItems = held();
    const playing = t.search.play('x:s1:live:1');
    await flush();
    t.search.stop();
    t.state.holdItems.resolve([itemOf(1)]);
    expect(await playing).toBe('refused');
    expect(t.opened).toEqual([]);
  });
});

describe('stop (step 78d)', () => {
  it('forgets the held search: a play is missing, and a later page searches again', async () => {
    const t = setup();
    await t.search.page(1, 'chan', undefined, 0);
    t.search.stop();
    expect(await t.search.play('x:s1:live:1')).toBe('missing');
    await t.search.page(2, 'chan', undefined, 50);
    expect(t.finds).toHaveLength(2);
  });

  it("keeps no search that answers after the stop", async () => {
    const t = setup();
    t.state.holdFind = held();
    const paging = t.search.page(1, 'chan', undefined, 0);
    await flush();
    t.search.stop();
    const hits = Array.from({ length: 10 }, (_, i) => hitOf(i));
    t.state.holdFind.resolve({ query: 'chan', hits, total: 10 });
    await paging;
    t.state.holdFind = null;
    expect(await t.search.play('x:s1:live:1')).toBe('missing');
    await t.search.page(2, 'chan', undefined, 5);
    expect(t.finds).toHaveLength(2);
  });
});
