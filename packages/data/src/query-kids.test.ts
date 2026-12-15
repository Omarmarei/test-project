/**
 * A kids viewer in the query worker's locks (RELAY step 81b2): only its allow-list served (the
 * groups it may open, and its allowed lists' items), by every read, whatever the session; adult
 * categories and the user's locks kept back even when allowed or opened; leaving it for an adult
 * held by the PIN; the locks rebuilt when the allow-list changes.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogItem, ContentKind } from '@lablo/core';
import type { ChannelChange } from './channel-changes';
import type { FavouriteList } from './favourite-lists';
import { newSourceMeta } from './catalog-store';
import { openDatabase, transact } from './idb';
import type { LockRef, ParentalChange } from './parental';
import type { ProfileDoc, ProfileEdit } from './profile';
import { emptyProfile, saveProfile, storedProfileDoc } from './profile';
import type { ItemRef } from './query-service';
import { QueryService, UNLOCK_TRIES, UNLOCK_WAIT_MS } from './query-service';
import { STORE } from './schema';
import { favItem, freshFactory, ingest, item } from './test-support';
import type { ViewerData } from './viewers';

/**
 * Source `tv` (chunks of 2): live "News" (1-3), "XXX Night" (4-5: adult by its name), "Late" (6:
 * its panel marked channel 6 adult), "Sport" (7-8); movies "Films" (9) and "Adult Films" (10);
 * series "Shows" (11). Source `tw`: live "Misc" (1) and "Misc 2" (2).
 */
const TV: CatalogItem[] = [
  item('tv', 'live', 1, 'News One', 'News'),
  item('tv', 'live', 2, 'News Two', 'News'),
  item('tv', 'live', 3, 'News Three', 'News'),
  item('tv', 'live', 4, 'Night One', 'XXX Night'),
  item('tv', 'live', 5, 'Night Two', 'XXX Night'),
  item('tv', 'live', 6, 'Late One', 'Late'),
  item('tv', 'live', 7, 'Sport One', 'Sport'),
  item('tv', 'live', 8, 'Sport Two', 'Sport'),
  item('tv', 'movie', 9, 'Big Film', 'Films'),
  item('tv', 'movie', 10, 'Night Film', 'Adult Films'),
  item('tv', 'series', 11, 'Night Show', 'Shows'),
];
const TW: CatalogItem[] = [item('tw', 'live', 1, 'Morning', 'Misc'), item('tw', 'live', 2, 'Night Other', 'Misc 2')];
const ch = (n: number): CatalogItem => TV[n - 1]!;
const PIN = '4821';
const OK = { result: 'ok', waitMs: 0 };
const WRONG = { result: 'wrong', waitMs: 0 };

const fav = (i: CatalogItem): ProfileDoc['favourites'][number] => ({ ...favItem(i), missingSince: null });
const live = (src: string, name: string): LockRef => ({ src, kind: 'live', name });

/** `kid`'s own: list `k1` (Sport One, Night One, Morning, and the series Night Show), allowed; list `k2` (Sport Two), not. */
function kidData(): ViewerData {
  const lists: FavouriteList[] = [
    { id: 'k1', name: 'Mine', keys: [ch(7).key, ch(4).key, TW[0]!.key, ch(11).key] },
    { id: 'k2', name: null, keys: [ch(8).key] },
  ];
  return { favourites: [ch(7), ch(4), TW[0]!, ch(11), ch(8)].map(fav), favouriteLists: lists, progress: {}, shows: {}, channels: [] };
}

/**
 * The main viewer; `kid`, allowed tv's live "News", "XXX Night" (adult by its name) and "Late"
 * (adult by its panel), its movies "Films" and "Adult Films" (adult by its name), and its list
 * `k1`; `kid2`, allowed tw's "Misc" alone; `grown`, an adult.
 */
function household(): ProfileDoc {
  const groups: LockRef[] = [live('tv', 'News'), live('tv', 'XXX Night'), live('tv', 'Late'), { src: 'tv', kind: 'movie', name: 'Films' }, { src: 'tv', kind: 'movie', name: 'Adult Films' }];
  return {
    ...emptyProfile(),
    viewers: [
      { id: 'main', name: null, colour: 0, kind: 'adult' },
      { id: 'kid', name: 'Kid', colour: 1, kind: 'kids', data: kidData(), kids: { lists: ['k1'], groups } },
      { id: 'kid2', name: null, colour: 2, kind: 'kids', kids: { lists: [], groups: [live('tw', 'Misc')] } },
      { id: 'grown', name: null, colour: 3, kind: 'adult' },
    ],
  };
}

let db: IDBDatabase;
let q: QueryService;
let now = 1_000_000;
const make = (): QueryService => new QueryService({ openDb: async () => db, now: () => now, random: (n) => new Uint8Array(n).fill(7) });
const parental = (change: ParentalChange): Promise<boolean> => q.editProfile({ kind: 'parental', change });
const choose = (group: LockRef, locked: boolean): Promise<boolean> => parental({ op: 'group', group, locked });
const channel = (change: ChannelChange): Promise<boolean> => q.editProfile({ kind: 'channel', change });
const as = async (id: string, pin?: string): Promise<void> => {
  expect(await q.setViewer(id, pin)).toEqual(OK);
};

beforeEach(async () => {
  now = 1_000_000;
  db = await openDatabase(freshFactory());
  await ingest(db, 'tv', TV, { chunkSize: 2, adult: [ch(6).key], recent: { movie: [{ added: 20, item: ch(10) }, { added: 10, item: ch(9) }] } });
  await ingest(db, 'tw', TW, { chunkSize: 2 });
  await saveProfile(db, household());
  q = make();
  // News Two, locked by the user (the channel edits are shared).
  expect(await channel({ op: 'lock', item: favItem(ch(2)) })).toBe(true);
});
afterEach(() => {
  db.close();
});

/** Each category of `src`'s `kind` as served: `name count [marks]`. */
async function cats(src = 'tv', kind: ContentKind = 'live'): Promise<string[]> {
  return (await q.categories(src, kind)).map((c) => `${c.name} ${c.count}${c.adult === true ? ' adult' : ''}${c.locked === true ? ' locked' : ''}${c.hidden ? ` hidden${c.hidden.join(',')}` : ''}`);
}

/** Every item of `src`'s `kind` as served, chunk by chunk, by name. */
async function served(src = 'tv', kind: ContentKind = 'live'): Promise<string[]> {
  const out: string[] = [];
  for (const info of await q.categories(src, kind)) {
    for (let c = 0; c < info.chunks.length; c += 1) for (const x of await q.chunk({ src, kind, catIdx: info.catIdx, chunk: c })) out.push(x.name);
  }
  return out;
}

const found = async (query: string): Promise<{ names: string[]; total: number }> => {
  const result = await q.search({ query });
  const items = await q.items(result.hits);
  return { names: items.map((x) => (x === null ? 'null' : `${x.src}:${x.name}`)), total: result.total };
};

/** Where item `n` of `tv` is stored (12: tw's Morning). */
const LIVE_AT: Record<number, [number, number, number]> = { 1: [0, 0, 0], 2: [0, 0, 1], 3: [0, 1, 0], 4: [1, 0, 0], 5: [1, 0, 1], 6: [2, 0, 0], 7: [3, 0, 0], 8: [3, 0, 1] };
const refOf = (n: number): ItemRef => {
  if (n === 9 || n === 10) return { src: 'tv', kind: 'movie', gen: 1, catIdx: n - 9, chunk: 0, slot: 0 };
  if (n === 11) return { src: 'tv', kind: 'series', gen: 1, catIdx: 0, chunk: 0, slot: 0 };
  if (n === 12) return { src: 'tw', kind: 'live', gen: 1, catIdx: 0, chunk: 0, slot: 0 };
  const [catIdx, chunk, slot] = LIVE_AT[n]!;
  return { src: 'tv', kind: 'live', gen: 1, catIdx, chunk, slot };
};
const names = async (ns: number[]): Promise<(string | null)[]> => (await q.items(ns.map(refOf))).map((x) => (x === null ? null : x.name));
const byKey = async (ns: number[], kind: ContentKind = 'live'): Promise<string[]> =>
  (await q.itemsByKey({ keys: ns.map((n) => (n === 12 ? TW[0]! : ch(n)).key), kind, sources: ['tv', 'tw'], limit: ns.length })).map((x) => x.name);
const unmatchedNames = async (): Promise<{ rows: string[]; version: number }> => {
  const page = await q.unmatched({ sources: ['tv', 'tw'], offset: 0, limit: 50 });
  return { rows: page.rows.map((r) => r.name), version: page.version };
};

/** What `kid` sees of tv's live channels, chunk by chunk. */
const KID_LIVE = ['News One', 'News Three'];
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** What `kid` reads of `ALL` by place: its groups' (News Two locked), and its list `k1`'s (Night One's category adult). */
const KID_ALL = ['News One', null, 'News Three', null, null, null, 'Sport One', null, 'Big Film', null, 'Night Show', 'Morning'];

describe('QueryService: a kids viewer sees its allow-list alone (step 81b2)', () => {
  it('serves only the categories it may open, left out rather than marked', async () => {
    await as('kid');
    expect(await cats()).toEqual(['News 3 hidden1']);
    expect(await cats('tv', 'movie')).toEqual(['Films 1']);
    expect(await cats('tv', 'series')).toEqual([]);
    expect(await cats('tw')).toEqual([]);
    await as('kid2');
    expect(await cats()).toEqual([]);
    expect(await cats('tw')).toEqual(['Misc 1']);
    // An adult's, marked as before.
    await as('grown');
    expect(await cats()).toEqual(['News 3 hidden1', 'XXX Night 2 adult locked', 'Late 1 adult locked', 'Sport 2']);
    expect(await cats('tv', 'series')).toEqual(['Shows 1']);
  });

  it("serves its groups' chunks, and nothing of another category's", async () => {
    await as('kid');
    expect(await served()).toEqual(KID_LIVE);
    expect(await served('tv', 'movie')).toEqual(['Big Film']);
    for (const catIdx of [1, 2, 3]) expect(await q.chunk({ src: 'tv', kind: 'live', catIdx, chunk: 0 })).toEqual([]);
    expect(await q.chunk({ src: 'tv', kind: 'movie', catIdx: 1, chunk: 0 })).toEqual([]);
    expect(await q.chunk({ src: 'tv', kind: 'series', catIdx: 0, chunk: 0 })).toEqual([]);
    expect(await q.chunk({ src: 'tw', kind: 'live', catIdx: 0, chunk: 0 })).toEqual([]);
    // A category the catalog doesn't list is never open.
    expect(await q.chunk({ src: 'tv', kind: 'live', catIdx: 7, chunk: 0 })).toEqual([]);
  });

  it("reads by place and by key its groups' items and its allowed lists' (of any kind), never an adult category's or a locked channel", async () => {
    await as('kid');
    expect(await names(ALL)).toEqual(KID_ALL);
    expect(await byKey([4, 1, 2, 7, 8, 12, 6, 3])).toEqual(['News One', 'Sport One', 'Morning', 'News Three']);
    expect(await byKey([10, 9], 'movie')).toEqual(['Big Film']);
    expect(await byKey([11], 'series')).toEqual(['Night Show']);
    expect(await q.located({ key: ch(8).key })).toBeNull();
    expect((await q.located({ key: ch(7).key }))!.item.name).toBe('Sport One');
    // A number the user gave a channel it may not see finds nothing.
    await as('main');
    expect(await channel({ op: 'number', item: favItem(ch(8)), number: 50 })).toBe(true);
    expect(await channel({ op: 'number', item: favItem(ch(7)), number: 51 })).toBe(true);
    await as('kid');
    expect(await q.numbered({ number: 50, sources: ['tv'] })).toBeNull();
    expect((await q.numbered({ number: 51, sources: ['tv'] }))!.item.name).toBe('Sport One');
  });

  it('finds only what it may see in search, "Recently added" and the channels without a guide', async () => {
    await as('kid');
    expect(await found('one')).toEqual({ names: ['tv:Sport One', 'tv:News One'], total: 2 });
    expect(await found('night')).toEqual({ names: ['tv:Night Show'], total: 1 });
    expect(await found('morning')).toEqual({ names: ['tw:Morning'], total: 1 });
    expect(await found('two')).toEqual({ names: [], total: 0 });
    expect((await q.recent({ sources: ['tv'], kind: 'movie' })).map((r) => r.item.name)).toEqual(['Big Film']);
    expect((await unmatchedNames()).rows).toEqual(['News One', 'News Three', 'Sport One', 'Morning']);
    await as('kid2');
    expect(await found('night')).toEqual({ names: [], total: 0 });
    expect(await found('morning')).toEqual({ names: ['tw:Morning'], total: 1 });
  });

  it('keeps adult categories and what the user locked back, even when allowed or opened', async () => {
    // "Lock adult groups" off, and the adult groups opened by the user: still not a kids viewer's.
    expect(await parental({ op: 'adult', on: false })).toBe(true);
    expect(await choose(live('tv', 'XXX Night'), false)).toBe(true);
    expect(await choose(live('tv', 'Late'), false)).toBe(true);
    await as('kid');
    expect(await cats()).toEqual(['News 3 hidden1']);
    expect(await names([4, 5, 6])).toEqual([null, null, null]);
    expect(await found('night')).toEqual({ names: ['tv:Night Show'], total: 1 });
    // A group the user locked: neither its groups' nor its lists' any more.
    await as('main');
    expect(await choose(live('tw', 'Misc'), true)).toBe(true);
    expect(await choose(live('tv', 'News'), true)).toBe(true);
    await as('kid');
    expect(await cats()).toEqual([]);
    expect(await names([1, 12, 7])).toEqual([null, null, 'Sport One']);
    expect(await byKey([12, 7])).toEqual(['Sport One']);
    expect(await found('morning')).toEqual({ names: [], total: 0 });
    await as('kid2');
    expect(await cats('tw')).toEqual([]);
    // Opened again by the user: both back.
    await as('main');
    expect(await choose(live('tw', 'Misc'), false)).toBe(true);
    await as('kid');
    expect(await names([12])).toEqual(['Morning']);
  });

  it('holds whatever the session: an unlock opens nothing of its, and a switch to it locks the session again', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    expect(await q.unlock(PIN)).toEqual(OK);
    expect(await q.lockState()).toEqual({ pin: true, unlocked: true, kinds: ['live', 'movie'], kids: false });
    await as('kid');
    expect(await q.lockState()).toEqual({ pin: true, unlocked: false, kinds: [], kids: true });
    expect(await q.unlock(PIN)).toEqual(OK);
    expect(await cats()).toEqual(['News 3 hidden1']);
    expect(await served()).toEqual(KID_LIVE);
    expect(await names(ALL)).toEqual(KID_ALL);
    expect(await byKey([2, 4, 8])).toEqual([]);
    expect(await found('night')).toEqual({ names: ['tv:Night Show'], total: 1 });
    expect(await q.lockState()).toEqual({ pin: true, unlocked: true, kinds: [], kids: true });
    // Back to an adult (with the PIN), the session as it is.
    await as('main', PIN);
    expect(await served()).toEqual(['News One', 'News Two', 'News Three', 'Night One', 'Night Two', 'Late One', 'Sport One', 'Sport Two']);
  });

  it('starts a new worker with the kids viewer chosen: its allow-list read at the first load', async () => {
    await as('kid');
    q = make();
    expect(await names(ALL)).toEqual(KID_ALL);
    q = make();
    expect(await served()).toEqual(KID_LIVE);
  });
});

describe('QueryService: leaving a kids viewer (step 81b2)', () => {
  it('asks the PIN for an adult; another kids viewer, and the same one, are free', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    expect(await q.setViewer('main')).toEqual({ result: 'pin', waitMs: 0 });
    expect(await q.setViewer('grown', '0000')).toEqual(WRONG);
    expect(await q.viewer()).toBe('kid');
    expect(await names([7])).toEqual(['Sport One']);
    await as('kid');
    await as('kid2');
    expect(await q.setViewer('nobody')).toEqual({ result: 'no-viewer', waitMs: 0 });
    expect(await q.setViewer('Not An Id!', PIN)).toEqual({ result: 'no-viewer', waitMs: 0 });
    expect(await q.setViewer('grown')).toEqual({ result: 'pin', waitMs: 0 });
    // (Through the worker's handlers, as the app asks.)
    expect(await q.handlers().setViewer({ id: 'grown' })).toEqual({ result: 'pin', waitMs: 0 });
    expect(await q.handlers().setViewer({ id: 'grown', pin: PIN })).toEqual(OK);
    expect(await q.viewer()).toBe('grown');
    // An adult goes anywhere without it.
    await as('kid');
    await as('kid2');
  });

  it("shares checkPin's wrong tries and wait", async () => {
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    for (let i = 1; i < UNLOCK_TRIES; i += 1) expect(await q.setViewer('main', '0000')).toEqual(WRONG);
    expect(await q.setViewer('main', '0000')).toEqual({ result: 'wait', waitMs: UNLOCK_WAIT_MS });
    now += 1_000;
    expect(await q.setViewer('main', PIN)).toEqual({ result: 'wait', waitMs: UNLOCK_WAIT_MS - 1_000 });
    expect(await q.checkPin(PIN)).toEqual({ result: 'wait', waitMs: UNLOCK_WAIT_MS - 1_000 });
    expect(await q.viewer()).toBe('kid');
    now += UNLOCK_WAIT_MS;
    await as('main', PIN);
    expect(await q.viewer()).toBe('main');
  });

  it('asks the PIN for every adult at a start with a kids viewer in the household, the one watching too (step 96u)', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    const ASKS = { result: 'pin', waitMs: 0 };
    // The main viewer watched last: the same one again, and another adult.
    expect(await q.setViewer('main')).toEqual(ASKS);
    expect(await q.setViewer('grown')).toEqual(ASKS);
    expect(await q.setViewer('main', '0000')).toEqual(WRONG);
    expect(await q.viewer()).toBe('main');
    expect(await q.setViewer('main', PIN)).toEqual(OK);
    expect(await q.setViewer('grown', PIN)).toEqual(OK);
    expect(await q.viewer()).toBe('grown');
    // A kids viewer is free from an adult.
    await as('kid');
  });

  it("asks nothing more at a start an adult's session made itself, but still holds a kids viewer (step 96u)", async () => {
    expect(await q.setPin(PIN)).toBe(true);
    expect(await q.handlers().setViewer({ id: 'grown', chosen: true })).toEqual(OK);
    expect(await q.setViewer('main', undefined, true)).toEqual(OK);
    expect(await q.setViewer('main', undefined, false)).toEqual({ result: 'pin', waitMs: 0 });
    await as('kid');
    expect(await q.setViewer('main', undefined, true)).toEqual({ result: 'pin', waitMs: 0 });
  });

  it('asks an adult only from a kids viewer with "Ask the PIN for adult profiles" off, or no kids viewer left (step 96u)', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    expect(await parental({ op: 'adults', on: false })).toBe(true);
    await as('grown');
    await as('kid');
    expect(await q.setViewer('grown')).toEqual({ result: 'pin', waitMs: 0 });
    await as('main', PIN);
    expect(await parental({ op: 'adults', on: true })).toBe(true);
    expect(await q.setViewer('grown')).toEqual({ result: 'pin', waitMs: 0 });
    for (const id of ['kid', 'kid2']) expect(await q.editProfile({ kind: 'viewer', change: { op: 'remove', id } })).toBe(true);
    await as('grown');
  });

  it('keeps the viewer already watching without a write: a TV with no storage left still starts (step 96u)', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    const open = db.transaction.bind(db);
    db.transaction = ((names: string | string[], mode?: IDBTransactionMode) => {
      if (mode === 'readwrite') throw new DOMException('full', 'QuotaExceededError');
      return open(names, mode);
    }) as typeof db.transaction;
    await as('kid');
    await expect(q.setViewer('kid2')).rejects.toThrow('full');
    expect(await q.viewer()).toBe('kid');
  });

  describe('while nothing on the TV can play (step 96u3)', () => {
    const XTREAM = { id: 's1', type: 'xtream', name: 'Panel', account: null, base: 'http://panel.test', added: 1 } as const;
    const LINK = { id: 's2', type: 'm3u', name: 'List', url: null, origin: 'http://list.test', added: 2 } as const;
    const FILE = { id: 's3', type: 'm3u-file', name: 'File', added: 3 } as const;
    const ASKS = { result: 'pin', waitMs: 0 };
    /** A TV with the household, these sources and no catalog, `PIN` set. */
    const bare = async (sources: ProfileDoc['sources']): Promise<void> => {
      db.close();
      db = await openDatabase(freshFactory());
      await saveProfile(db, { ...household(), sources });
      q = make();
      expect(await q.setPin(PIN)).toBe(true);
    };

    it('starts an adult with no PIN when no source has its login and no catalog is stored, but never from a kids viewer', async () => {
      await bare([XTREAM, LINK, FILE]);
      await as('main');
      await as('grown');
      await as('kid');
      expect(await q.setViewer('grown')).toEqual(ASKS);
      await bare([]);
      await as('main');
      // A source whose first load never finished is no catalog.
      await bare([XTREAM]);
      await transact<void>(db, STORE.sources, 'readwrite', (tx) => void tx.objectStore(STORE.sources).put(newSourceMeta('s1')));
      await as('main');
    });

    it('asks again once a source has its login or its link, or a catalog is stored', async () => {
      await bare([LINK, { id: 's1', type: 'xtream', name: 'Panel', account: { base: 'http://panel.test', username: 'u', password: 'p' }, added: 1 }]);
      expect(await q.setViewer('main')).toEqual(ASKS);
      await bare([XTREAM, { id: 's2', type: 'm3u', name: 'List', url: 'http://list.test/a.m3u', added: 2 }]);
      expect(await q.setViewer('main')).toEqual(ASKS);
      await bare([FILE]);
      await ingest(db, 's3', TW, { chunkSize: 2 });
      expect(await q.setViewer('main')).toEqual(ASKS);
    });
  });

  it('is free with no PIN set', async () => {
    await as('kid');
    await as('main');
    expect(await served()).toEqual(['News One', 'News Three', 'Sport One', 'Sport Two']);
  });

  it('reads a kids viewer gone (by sync, or a restore) as the main viewer: nothing holds it', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    const gone = (await storedProfileDoc(db)) as ProfileDoc;
    gone.viewers = [gone.viewers[0]!, gone.viewers[3]!];
    await saveProfile(db, gone);
    await q.reload();
    expect(await served()).toEqual(['News One', 'News Three', 'Sport One', 'Sport Two']);
    await as('grown');
  });
});

describe("QueryService: a kids viewer's locks rebuilt (step 81b2)", () => {
  it('at each switch, with a new version of the channels without a guide', async () => {
    const before = await unmatchedNames();
    await as('kid');
    const kid = await unmatchedNames();
    expect(kid.rows).toEqual(['News One', 'News Three', 'Sport One', 'Morning']);
    expect(kid.version).toBeGreaterThan(before.version);
    await as('kid2');
    const kid2 = await unmatchedNames();
    expect(kid2.rows).toEqual(['Morning']);
    expect(kid2.version).toBeGreaterThan(kid.version);
    await as('main');
    const main = await unmatchedNames();
    expect(main.rows).toEqual(before.rows);
    expect(main.version).toBeGreaterThan(kid2.version);
  });

  it("at the kids viewer's own favourites edit: its allowed lists' items", async () => {
    await as('kid');
    const before = await unmatchedNames();
    expect(await names([8])).toEqual([null]);
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'add', list: 'k1', item: favItem(ch(8)) } })).toBe(true);
    expect(await names([8])).toEqual(['Sport Two']);
    expect(await byKey([8])).toEqual(['Sport Two']);
    const after = await unmatchedNames();
    expect(after.rows).toEqual(['News One', 'News Three', 'Sport One', 'Sport Two', 'Morning']);
    expect(after.version).toBeGreaterThan(before.version);
    // Out of k1 (k2, not allowed, still holds it): kept back again.
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'remove', list: 'k1', key: ch(8).key } })).toBe(true);
    expect(await names([8])).toEqual([null]);
    expect(await found('two')).toEqual({ names: [], total: 0 });
  });

  it("keeps an adult's locks through another viewer's favourites edit", async () => {
    await as('grown');
    const before = await unmatchedNames();
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'g1', name: null, item: favItem(ch(4)) } })).toBe(true);
    expect(await names([4])).toEqual([null]);
    expect((await unmatchedNames()).version).toBe(before.version);
  });

  it('never lets a reload that went out before a switch undo it', async () => {
    const reload = q.reload();
    await as('kid');
    await reload;
    expect(await names(ALL)).toEqual(KID_ALL);
    const back = q.reload();
    await as('main');
    await back;
    expect(await names([7, 8])).toEqual(['Sport One', 'Sport Two']);
  });

  it('at each reload: an allow-list changed by sync or a restore', async () => {
    await as('kid');
    expect(await cats()).toEqual(['News 3 hidden1']);
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    doc.viewers[1]!.kids = { lists: ['k1', 'k2'], groups: [live('tv', 'Sport')] };
    await saveProfile(db, doc);
    expect(await cats()).toEqual(['News 3 hidden1']);
    await q.reload();
    expect(await cats()).toEqual(['Sport 2']);
    expect(await names([1, 7, 8, 12])).toEqual([null, 'Sport One', 'Sport Two', 'Morning']);
    // Made an adult (81d's edit, or by sync): nothing of its kept back but the adult's locks.
    doc.viewers[1]!.kind = 'adult';
    delete doc.viewers[1]!.kids;
    await saveProfile(db, doc);
    await q.reload();
    expect(await cats('tv', 'series')).toEqual(['Shows 1']);
    expect(await names([1, 4])).toEqual(['News One', null]);
  });
});

describe('QueryService: what a kids viewer may change (step 81e1)', () => {
  const at = Date.UTC(2026, 11, 1, 18, 0);
  /** One edit of each kind a kids viewer may make, each a change. */
  const OWN: ProfileEdit[] = [
    { kind: 'favourite', change: { op: 'add', list: 'k1', item: favItem(ch(1)) } },
    { kind: 'progress', key: ch(9).key, progress: { positionMs: 60_000, lengthMs: 600_000, updated: at } },
    { kind: 'episode', show: ch(11).key, last: { episode: 'tv:x:episode:1', watched: false, updated: at }, progress: { positionMs: 1_000, lengthMs: 9_000, updated: at } },
    // What it watched (step 92c).
    { kind: 'watched', entry: { key: ch(11).key, kind: 'series', updated: at } },
    { kind: 'player', change: { field: 'option', name: 'buffer', value: 'stable' } },
    { kind: 'reminder', change: { op: 'add', reminder: { key: ch(1).key, start: at / 60_000 + 30, end: at / 60_000 + 60, title: 'Late show' }, now: at } },
    { kind: 'follow', change: { op: 'add', text: 'Clock' } },
    { kind: 'notice', id: 'r1' },
  ];
  /** One edit of every other kind (Settings, the locks, the channels, the viewers), each a change for an adult. */
  const ADULTS: ProfileEdit[] = [
    { kind: 'answers', answers: { language: 'ar' } },
    { kind: 'source', source: { id: 's9', type: 'm3u', name: 'L', url: 'http://lists.test/tv.m3u', added: 2 } },
    { kind: 'guide', change: { op: 'add', guide: { id: 'g1', url: 'http://epg.test/guide.xml' } } },
    { kind: 'epgOffset', epgSrc: 'tv', minutes: 60 },
    { kind: 'epgOverride', key: ch(1).key, pin: { epgSrc: 'tv:xmltv', channel: 'a.tv' } },
    { kind: 'backupLogins', on: false },
    { kind: 'telemetry', on: false },
    { kind: 'group', change: { op: 'hide', group: { src: 'tv', name: 'News' } } },
    { kind: 'channel', change: { op: 'lock', item: favItem(ch(7)) } },
    { kind: 'cleanNames', on: true },
    { kind: 'parental', change: { op: 'adult', on: false } },
    { kind: 'parental', change: { op: 'group', group: live('tv', 'Sport'), locked: true } },
    {
      kind: 'prayer',
      prayer: { city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 }, method: 'ummAlQura', adjust: { fajr: 0, isha: 2 } },
    },
    { kind: 'hijri', hijri: { show: true } },
    { kind: 'prayerOff', off: true },
    // The trial's warning (step 96h2): a kids viewer sees none, so it writes none.
    { kind: 'trialWarned', ends: 5_000_000_000, bucket: 7 },
    // A tip (step 96i1): a kids viewer is offered none, so it marks none.
    { kind: 'tip', id: 'follow-after-reminder' },
    // A recent search (step 96p3): a kids viewer keeps none, and has none to clear.
    { kind: 'search', text: 'Clock' },
    { kind: 'searchesClear' },
    { kind: 'viewer', change: { op: 'name', id: 'grown', name: 'Zed' } },
    { kind: 'viewer', change: { op: 'add', id: 'v5', name: 'Quill', colour: 4 } },
  ];
  const kinds = (edits: ProfileEdit[], answer: boolean): string[] => edits.map((e) => `${e.kind} ${answer}`);
  const each = async (edits: ProfileEdit[]): Promise<string[]> => {
    const out: string[] = [];
    for (const edit of edits) out.push(`${edit.kind} ${await q.editProfile(edit)}`);
    return out;
  };

  it("refuses its edits of Settings, the locks, the channels and the viewers, and its PIN; an adult's the same go through", async () => {
    await as('kid');
    const before = await storedProfileDoc(db);
    expect(await each(ADULTS)).toEqual(kinds(ADULTS, false));
    expect(await q.setPin(PIN)).toBe(false);
    expect(await storedProfileDoc(db)).toEqual(before);
    expect((await q.lockState()).pin).toBe(false);
    await as('grown');
    expect(await each(ADULTS)).toEqual(kinds(ADULTS, true));
  });

  it('keeps a new PIN once the login check proved an adult, and nothing else of Settings (step 96u3)', async () => {
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    expect(await q.handlers().setPin({ pin: '9753' })).toBe(false);
    expect(await q.handlers().setPin({ pin: '97x3', proven: true })).toBe(false);
    // Wrong tries of the old one, and their wait, end with it.
    for (let i = 1; i <= UNLOCK_TRIES; i += 1) await q.setViewer('main', '0000');
    expect((await q.setViewer('main', PIN)).result).toBe('wait');
    const before = (await storedProfileDoc(db)) as ProfileDoc;
    expect(await q.handlers().setPin({ pin: '9753', proven: true })).toBe(true);
    const after = (await storedProfileDoc(db)) as ProfileDoc;
    expect(after.viewers).toEqual(before.viewers);
    expect(after.sources).toEqual(before.sources);
    // The kids viewer still watches, its other edits of Settings still refused.
    expect(await q.viewer()).toBe('kid');
    expect(await each(ADULTS)).toEqual(kinds(ADULTS, false));
    expect((await q.lockState()).unlocked).toBe(false);
    // (No handler lets an edit say it: `editProfile` takes the edit alone.)
    const said = q.handlers().editProfile as (edit: unknown, proven: boolean) => Promise<boolean>;
    expect(await said({ kind: 'parental', change: { op: 'adults', on: false } }, true)).toBe(false);
    expect(await q.setViewer('main', PIN)).toEqual(WRONG);
    await as('main', '9753');
  });

  it("adds an adult from the start's picker only with the PIN, from a kids session and from an adult's (step 96v)", async () => {
    const add = (id: string, pin?: string) => q.handlers().addViewer({ id, name: ' Zed ', colour: 4, pin });
    const ids = async (): Promise<string[]> => ((await storedProfileDoc(db)) as ProfileDoc).viewers.map((v) => v.id);
    expect(await q.setPin(PIN)).toBe(true);
    const before = await ids();
    // "Ask the PIN for adult profiles" on, then off: the add asks either way.
    for (const on of [true, false]) {
      if (!on) expect(await q.editProfile({ kind: 'parental', change: { op: 'adults', on } })).toBe(true);
      for (const watching of ['kid', 'main']) {
        await as(watching, PIN);
        expect(await add('zed')).toEqual({ result: 'pin', waitMs: 0 });
        expect(await add('zed', '0000')).toEqual(WRONG);
        expect(await ids()).toEqual(before);
      }
    }
    await as('kid');
    expect(await add('zed', PIN)).toEqual({ result: 'ok', waitMs: 0 });
    expect(await ids()).toEqual(before.concat('zed'));
    expect(((await storedProfileDoc(db)) as ProfileDoc).viewers.slice(-1)).toEqual([{ id: 'zed', name: 'Zed', colour: 4, kind: 'adult' }]);
    // The kids viewer still watches, and Settings' own edit is still refused.
    expect(await q.viewer()).toBe('kid');
    expect(await q.editProfile({ kind: 'viewer', change: { op: 'remove', id: 'zed' } })).toBe(false);
    // Refused as Settings' add is (the id is taken), and the wrong tries wait as everywhere.
    expect(await add('zed', PIN)).toEqual({ result: 'no-viewer', waitMs: 0 });
    for (let i = 1; i <= UNLOCK_TRIES; i += 1) await add('yan', '0000');
    expect((await add('yan', PIN)).result).toBe('wait');
    expect(await ids()).toEqual(before.concat('zed'));
  });

  it("adds an adult from the picker with no PIN while none is set, or while no kids viewer is there (step 96v)", async () => {
    await as('kid');
    expect(await q.addViewer('zed', null, 4)).toEqual({ result: 'ok', waitMs: 0 });
    await as('main');
    expect(await q.setPin(PIN)).toBe(true);
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    for (const viewer of doc.viewers) if (viewer.kind === 'kids') expect(await q.editProfile({ kind: 'viewer', change: { op: 'remove', id: viewer.id } })).toBe(true);
    expect(await q.addViewer('yan', null, 5)).toEqual({ result: 'ok', waitMs: 0 });
  });

  it('makes its own edits: favourites, progress, the player, reminders, teams and notices', async () => {
    await as('kid');
    expect(await each(OWN)).toEqual(kinds(OWN, true));
    expect(await q.setPin(PIN)).toBe(false);
    // An adult's PIN set, the kids viewer's still go through.
    await as('main');
    expect(await q.setPin(PIN)).toBe(true);
    await as('kid');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'remove', list: 'k1', key: ch(1).key } })).toBe(true);
    expect(await q.editProfile({ kind: 'parental', change: { op: 'adult', on: false } })).toBe(false);
  });

  it('says in lockState whether a kids viewer is watching', async () => {
    expect((await q.lockState()).kids).toBe(false);
    await as('kid');
    expect((await q.lockState()).kids).toBe(true);
    await as('kid2');
    expect((await q.lockState()).kids).toBe(true);
    await as('grown');
    expect((await q.lockState()).kids).toBe(false);
    // A new worker with the kids viewer chosen: read at its first load.
    await as('kid');
    q = make();
    expect((await q.lockState()).kids).toBe(true);
  });

  it('says `kids` in a kids viewer’s profile, so the TV hides Settings before the catalogs load (step 81e2)', async () => {
    const kids = async (): Promise<boolean> => 'kids' in (await q.profile())!;
    expect(await kids()).toBe(false);
    await as('kid');
    expect((await q.profile())!.kids).toBe(true);
    // (kid2 has no lists at all: still a kids viewer.)
    await as('kid2');
    expect(await kids()).toBe(true);
    await as('grown');
    expect(await kids()).toBe(false);
    // A new worker with the kids viewer chosen.
    await as('kid');
    q = make();
    expect(await kids()).toBe(true);
  });

  it('serves a kids viewer only the lists its allow-list names; the others stay stored', async () => {
    const lists = async (): Promise<string[]> => (((await q.profile())!.doc as ProfileDoc).favouriteLists ?? []).map((l) => `${l.id} ${l.keys.length}`);
    expect(await lists()).toEqual([]);
    await as('kid');
    expect(await lists()).toEqual(['k1 4']);
    // An edit of a list not served goes to the list as stored (by id), and leaves it out.
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'add', list: 'k2', item: favItem(ch(1)) } })).toBe(true);
    expect(await lists()).toEqual(['k1 4']);
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    expect(doc.viewers[1]!.data!.favouriteLists!.map((l) => `${l.id} ${l.keys.length}`)).toEqual(['k1 4', 'k2 2']);
    expect(doc.viewers[1]!.kids!.lists).toEqual(['k1']);
    // No lists at all: none served.
    await as('kid2');
    expect(await lists()).toEqual([]);
    // An adult viewer: all its own.
    await as('grown');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'g1', name: null, item: favItem(ch(4)) } })).toBe(true);
    expect(await lists()).toEqual(['g1 1']);
  });

  it('allows the lists a kids viewer makes itself, and nothing else of its', async () => {
    await as('kid');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'k3', name: 'New', item: favItem(ch(1)) } })).toBe(true);
    const stored = async (): Promise<string[]> => ((await storedProfileDoc(db)) as ProfileDoc).viewers[1]!.kids!.lists;
    expect(await stored()).toEqual(['k1', 'k3']);
    expect((((await q.profile())!.doc as ProfileDoc).favouriteLists ?? []).map((l) => l.id)).toEqual(['k1', 'k3']);
    // Its items are its allowed lists' at once.
    expect(await names([1])).toEqual(['News One']);
    // An empty new list too; an edit of a list it had (k2, not allowed) allows nothing.
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'k4', name: 'Empty' } })).toBe(true);
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'add', list: 'k2', item: favItem(ch(3)) } })).toBe(true);
    expect(await stored()).toEqual(['k1', 'k3', 'k4']);
    // The groups stay as they were, and another viewer's allow-list is untouched.
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    expect(doc.viewers[1]!.kids!.groups).toEqual(household().viewers[1]!.kids!.groups);
    expect(doc.viewers[2]!.kids).toEqual({ lists: [], groups: [live('tw', 'Misc')] });
  });

  it('names a new list once when its allow-list already named that id (a list gone, by sync)', async () => {
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    doc.viewers[1]!.kids = { lists: ['k1', 'k7'], groups: [] };
    await saveProfile(db, doc);
    await as('kid');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'k7', name: 'Back', item: favItem(ch(1)) } })).toBe(true);
    expect(((await storedProfileDoc(db)) as ProfileDoc).viewers[1]!.kids!.lists).toEqual(['k1', 'k7']);
  });

  it("never allows a list an adult makes, nor one of another viewer's", async () => {
    await as('grown');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'g1', name: null, item: favItem(ch(4)) } })).toBe(true);
    await as('kid2');
    expect(await q.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'k9', name: 'Two', item: favItem(TW[0]!) } })).toBe(true);
    const doc = (await storedProfileDoc(db)) as ProfileDoc;
    expect(doc.viewers[1]!.kids!.lists).toEqual(['k1']);
    expect(doc.viewers[2]!.kids!.lists).toEqual(['k9']);
    expect(doc.viewers[3]!.kids).toBeUndefined();
  });
});
