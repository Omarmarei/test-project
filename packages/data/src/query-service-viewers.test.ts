/**
 * The query worker per viewer (RELAY step 81b1): who's watching (`setViewer`, `viewer`, the `kv`
 * record), the profile served as that viewer's view, edits put back in that viewer's data within
 * its caps, and the favourites search boosts.
 */

import { describe, expect, it } from 'vitest';
import type { CatalogItem } from '@lablo/core';
import { getValue, openDatabase, transact } from './idb';
import type { LastChannel, ProfileDoc, WatchProgress } from './profile';
import { MAX_PROGRESS, PROFILE_CAPS, applyProfileEdit, emptyProfile, saveProfile, storedProfileDoc } from './profile';
import { QueryService } from './query-service';
import { STORE } from './schema';
import { favItem, freshFactory, ingest, item } from './test-support';
import type { ViewerData } from './viewers';
import { VIEWER_CAPS, VIEWER_KEY } from './viewers';

const at = (positionMs: number, updated: number): WatchProgress => ({ positionMs, lengthMs: 100_000, updated });
const fav = (i: CatalogItem): ProfileDoc['favourites'][number] => ({ ...favItem(i), missingSince: null });
const last = (src: string, n: number): LastChannel =>
  ({ item: { key: `x:${src}:live:${n}`, src, kind: 'live', name: `Ch ${n}` }, number: n, category: { src, name: 'News' }, index: 0, started: n }) as unknown as LastChannel;
const noData = (): ViewerData => ({ favourites: [], progress: {}, shows: {}, channels: [] });

const skiNews = item('a', 'live', 2, 'Ski News', 'UK | News');
const news24 = item('a', 'live', 4, 'News 24', 'UK | News');

/** The main viewer with Ski News, Sara with News 24 and a movie's place, and a third viewer with nothing. */
function household(): ProfileDoc {
  return {
    ...emptyProfile(),
    favourites: [fav(skiNews)],
    favouriteLists: [{ id: 'l1', name: null, keys: [skiNews.key] }],
    progress: { 'x:a:movie:10': at(5_000, 1) },
    viewers: [
      { id: 'main', name: 'Hala', colour: 1, kind: 'adult' },
      { id: 'sara', name: 'Sara', colour: 2, kind: 'adult', data: { favourites: [fav(news24)], favouriteLists: [{ id: 'm1', name: 'Mine', keys: [news24.key] }], progress: { 'x:a:movie:11': at(9_000, 2) }, shows: {}, channels: [] } },
      { id: 'guest', name: null, colour: 3, kind: 'adult' },
    ],
  };
}

async function service(): Promise<{ db: IDBDatabase; svc: QueryService; another: () => QueryService }> {
  const factory = freshFactory();
  const db = await openDatabase(factory);
  const make = (): QueryService => new QueryService({ openDb: () => openDatabase(factory) });
  return { db, svc: make(), another: make };
}

const stored = async (db: IDBDatabase): Promise<ProfileDoc> => (await storedProfileDoc(db)) as ProfileDoc;
const SWITCHED = { result: 'ok', waitMs: 0 };
const NO_VIEWER = { result: 'no-viewer', waitMs: 0 };

describe('QueryService: who is watching (step 81b1)', () => {
  it('serves the main viewer until another is chosen, and refuses an id that is no viewer', async () => {
    const { db, svc } = await service();
    await saveProfile(db, household());
    expect(await svc.viewer()).toBe('main');
    expect((await svc.profile())!.doc).toEqual(household());

    expect(await svc.setViewer('nobody')).toEqual(NO_VIEWER);
    expect(await svc.setViewer('Sara')).toEqual(NO_VIEWER);
    expect(await svc.setViewer('')).toEqual(NO_VIEWER);
    expect(await getValue<unknown>(db, STORE.kv, VIEWER_KEY)).toBeUndefined();

    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    expect(await svc.viewer()).toBe('sara');
    expect(await getValue<unknown>(db, STORE.kv, VIEWER_KEY)).toBe('sara');
    const doc = (await svc.profile())!.doc as ProfileDoc;
    expect(doc.favourites).toEqual([fav(news24)]);
    expect(doc.favouriteLists).toEqual([{ id: 'm1', name: 'Mine', keys: [news24.key] }]);
    expect(doc.progress).toEqual({ 'x:a:movie:11': at(9_000, 2) });
    // The main viewer's are kept in its entry; the shared fields as they are.
    expect(doc.viewers[0]!.data!.favourites).toEqual([fav(skiNews)]);
    expect(doc.sources).toEqual(household().sources);
    // Serving a view writes nothing.
    expect(await stored(db)).toEqual(household());

    // A viewer with nothing of its own yet sees nothing of the others'.
    expect(await svc.setViewer('guest')).toEqual(SWITCHED);
    expect((await svc.profile())!.doc).toMatchObject({ favourites: [], progress: {}, shows: {}, channels: [] });
    expect(((await svc.profile())!.doc as ProfileDoc).favouriteLists).toBeUndefined();
    expect(await svc.setViewer('main')).toEqual(SWITCHED);
    expect((await svc.profile())!.doc).toEqual(household());
  });

  it("keeps the choice for a new worker, and reads a viewer that is gone as the main viewer", async () => {
    const { db, svc, another } = await service();
    await saveProfile(db, household());
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    const next = another();
    expect(await next.viewer()).toBe('sara');
    expect(((await next.profile())!.doc as ProfileDoc).favourites).toEqual([fav(news24)]);

    // Sara removed (by sync, or a restore): the main viewer's, and edits go to the main viewer.
    const gone = household();
    gone.viewers = [gone.viewers[0]!, gone.viewers[2]!];
    await saveProfile(db, gone);
    const third = another();
    expect(await third.viewer()).toBe('main');
    expect((await third.profile())!.doc).toEqual(gone);
    expect(await third.editProfile({ kind: 'progress', key: 'x:a:movie:12', progress: at(1_000, 3) })).toBe(true);
    expect((await stored(db)).progress['x:a:movie:12']).toEqual(at(1_000, 3));
    // A stored record that is no viewer's id reads as the main viewer.
    await transact(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put('Not An Id!', VIEWER_KEY);
    });
    expect(await another().viewer()).toBe('main');
  });

  it("puts the viewer's edits in its own data, and shared edits in the shared fields", async () => {
    const { db, svc } = await service();
    await saveProfile(db, household());
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);

    expect(await svc.editProfile({ kind: 'progress', key: 'x:a:movie:12', progress: at(3_000, 4) })).toBe(true);
    expect(await svc.editProfile({ kind: 'favourite', change: { op: 'add', list: 'm1', item: favItem(skiNews) } })).toBe(true);
    expect(await svc.editProfile({ kind: 'player', change: { field: 'last', last: last('a', 4) } })).toBe(true);
    expect(await svc.editProfile({ kind: 'epgOffset', epgSrc: 'a:xmltv', minutes: 60 })).toBe(true);
    // Nothing changed: false, and nothing written.
    const before = await stored(db);
    expect(await svc.editProfile({ kind: 'progress', key: 'x:a:movie:12', progress: at(3_000, 9) })).toBe(false);
    expect(await stored(db)).toEqual(before);

    const doc = await stored(db);
    // The main viewer's own fields are as they were.
    expect(doc.favourites).toEqual([fav(skiNews)]);
    expect(doc.progress).toEqual({ 'x:a:movie:10': at(5_000, 1) });
    expect(doc.channels).toEqual([]);
    expect(doc.viewers[0]).toEqual({ id: 'main', name: 'Hala', colour: 1, kind: 'adult' });
    // Sara's have the edits.
    const sara = doc.viewers[1]!;
    expect(sara.data!.progress).toEqual({ 'x:a:movie:11': at(9_000, 2), 'x:a:movie:12': at(3_000, 4) });
    expect(sara.data!.favourites.map((f) => f.key)).toEqual([news24.key, skiNews.key]);
    expect(sara.data!.favouriteLists).toEqual([{ id: 'm1', name: 'Mine', keys: [news24.key, skiNews.key] }]);
    expect(sara.data!.channels).toEqual([last('a', 4)]);
    // The channel played last is this TV's, and the guide's offset everyone's.
    expect(doc.player.last).toEqual(last('a', 4));
    expect(doc.epgOffsets).toEqual({ 'a:xmltv': 60 });
    // The view served has them on top.
    expect(((await svc.profile())!.doc as ProfileDoc).progress['x:a:movie:12']).toEqual(at(3_000, 4));
  });

  it("serves each viewer its own subtitles, audio language and captions, and the TV's options to all (step 81f)", async () => {
    const { db, svc, another } = await service();
    const doc = household();
    doc.player = { ...doc.player, subtitleSize: 'l', audioLang: 'ar', options: { captionColor: 'yellow', buffer: 'stable' } };
    await saveProfile(db, doc);
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    const player = async (s: QueryService): Promise<ProfileDoc['player']> => ((await s.profile())!.doc as ProfileDoc).player;
    // Sara has none of the main viewer's choices yet, and the TV's buffer.
    expect(await player(svc)).toEqual({ ...doc.player, subtitleSize: null, audioLang: undefined, options: { buffer: 'stable' } });

    expect(await svc.editProfile({ kind: 'player', change: { field: 'subtitleLang', lang: 'en' } })).toBe(true);
    expect(await svc.editProfile({ kind: 'player', change: { field: 'option', name: 'captionBg', value: 'none' } })).toBe(true);
    expect(await svc.editProfile({ kind: 'player', change: { field: 'option', name: 'clock', value: 'on' } })).toBe(true);
    const saved = await stored(db);
    expect(saved.viewers[1]!.data!.prefs).toEqual({ subtitleLang: 'en', captionBg: 'none' });
    expect(saved.player).toEqual({ ...doc.player, options: { captionColor: 'yellow', buffer: 'stable', clock: 'on' } });
    expect((await player(svc)).options).toEqual({ buffer: 'stable', clock: 'on', captionBg: 'none' });
    expect((await player(svc)).subtitleLang).toBe('en');

    // The main viewer's own come back at a switch, with the clock Sara turned on.
    expect(await svc.setViewer('main')).toEqual(SWITCHED);
    const main = await player(another());
    expect([main.subtitleSize, main.audioLang, main.subtitleLang]).toEqual(['l', 'ar', undefined]);
    expect(main.options).toEqual({ captionColor: 'yellow', buffer: 'stable', clock: 'on' });
  });

  it("boosts the viewer's favourites in search: at load, at a switch, and at an edit", async () => {
    const { db, svc, another } = await service();
    await ingest(db, 'a', [skiNews, news24, item('a', 'live', 5, 'News 9', 'UK | News')]);
    await saveProfile(db, household());
    const first = async (q: QueryService): Promise<string> => (await q.items((await q.search({ query: 'news' })).hits))[0]!.name;
    expect(await first(svc)).toBe('Ski News');
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    expect(await first(svc)).toBe('News 24');
    // A new worker reads the choice at its load.
    expect(await first(another())).toBe('News 24');
    // An edit's favourites are the viewer's.
    const news9 = item('a', 'live', 5, 'News 9', 'UK | News');
    expect(await svc.setViewer('guest')).toEqual(SWITCHED);
    expect(await svc.editProfile({ kind: 'favourite', change: { op: 'newList', id: 'n1', name: null, item: favItem(news9) } })).toBe(true);
    expect(await first(svc)).toBe('News 9');
    expect(await svc.setViewer('main')).toEqual(SWITCHED);
    expect(await first(svc)).toBe('Ski News');
  });

  it('holds viewers 2 to 5 to VIEWER_CAPS and the main viewer to its own', async () => {
    const { db, svc } = await service();
    const full: Record<string, WatchProgress> = {};
    for (let i = 0; i < VIEWER_CAPS.progress; i += 1) full[`x:a:movie:${i}`] = at(1_000, 100 + i);
    const doc = household();
    doc.progress = full;
    doc.viewers[1] = { ...doc.viewers[1]!, data: { ...noData(), progress: full } };
    await saveProfile(db, doc);
    const add = { kind: 'progress' as const, key: 'x:a:movie:999', progress: at(2_000, 9_999) };

    expect(await svc.editProfile(add)).toBe(true);
    expect(Object.keys((await stored(db)).progress)).toHaveLength(VIEWER_CAPS.progress + 1);
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    expect(await svc.editProfile(add)).toBe(true);
    const sara = (await stored(db)).viewers[1]!.data!.progress;
    expect(Object.keys(sara)).toHaveLength(VIEWER_CAPS.progress);
    // The one saved longest ago went.
    expect(sara['x:a:movie:0']).toBeUndefined();
    expect(sara['x:a:movie:999']).toEqual(at(2_000, 9_999));
    // What was watched (step 92c): the viewer's own, the main viewer's left alone.
    const entry = { key: 'x:a:movie:999', kind: 'movie' as const, updated: 9_999 };
    expect(await svc.editProfile({ kind: 'watched', entry })).toBe(true);
    expect((await stored(db)).viewers[1]!.data!.watched).toEqual([entry]);
    expect((await stored(db)).watched).toBeUndefined();
    // Recent searches (step 96p3): the viewer's own too, read back in its view; cleared, the field goes.
    expect(await svc.editProfile({ kind: 'search', text: 'Lablo' })).toBe(true);
    expect((await stored(db)).viewers[1]!.data!.searches).toEqual(['Lablo']);
    expect((await stored(db)).searches).toBeUndefined();
    expect((await svc.profile())!.doc.searches).toEqual(['Lablo']);
    expect(await svc.editProfile({ kind: 'searchesClear' })).toBe(true);
    expect((await stored(db)).viewers[1]!.data!).not.toHaveProperty('searches');
    expect(await svc.editProfile({ kind: 'searchesClear' })).toBe(false);
  });
});

describe('applyProfileEdit with VIEWER_CAPS (step 81b1)', () => {
  const keyed = (i: number): CatalogItem => item('a', 'live', i, `Channel ${i}`);

  it('refuses a favourite past the caps, a list item past a list, and a list past the lists', () => {
    expect(VIEWER_CAPS).toEqual({ favourites: 500, lists: 10, listItems: 300, progress: 250, shows: 100, channels: 50, watched: 100 });
    // 500 favourites in two lists (300 and 200).
    const pool = Array.from({ length: VIEWER_CAPS.favourites }, (_, i) => fav(keyed(i)));
    const doc: ProfileDoc = {
      ...emptyProfile(),
      favourites: pool,
      favouriteLists: [
        { id: 'l1', name: null, keys: pool.slice(0, 300).map((f) => f.key) },
        { id: 'l2', name: null, keys: pool.slice(300).map((f) => f.key) },
      ],
    };
    const addNew = { kind: 'favourite' as const, change: { op: 'add' as const, list: 'l2', item: favItem(keyed(600)) } };
    expect(applyProfileEdit(doc, addNew, VIEWER_CAPS)).toBeNull();
    expect(applyProfileEdit(doc, addNew, PROFILE_CAPS)!.favourites).toHaveLength(VIEWER_CAPS.favourites + 1);
    // One already in the pool goes in another list: no new favourite.
    expect(applyProfileEdit(doc, { kind: 'favourite', change: { op: 'add', list: 'l2', item: favItem(keyed(0)) } }, VIEWER_CAPS)!.favouriteLists![1]!.keys).toHaveLength(201);
    // A full list (300) refuses at VIEWER_CAPS.listItems.
    const fewer: ProfileDoc = { ...doc, favourites: pool.slice(0, 300), favouriteLists: [{ id: 'l1', name: null, keys: pool.slice(0, 300).map((f) => f.key) }] };
    expect(applyProfileEdit(fewer, { kind: 'favourite', change: { op: 'add', list: 'l1', item: favItem(keyed(601)) } }, { ...VIEWER_CAPS, listItems: 300 })).toBeNull();
    expect(applyProfileEdit(fewer, { kind: 'favourite', change: { op: 'add', list: 'l1', item: favItem(keyed(601)) } }, { ...VIEWER_CAPS, listItems: 301 })).not.toBeNull();
    // A new list past VIEWER_CAPS.lists.
    const lists: ProfileDoc = { ...emptyProfile(), favouriteLists: Array.from({ length: VIEWER_CAPS.lists }, (_, i) => ({ id: `l${i}`, name: null, keys: [] })) };
    const newList = { kind: 'favourite' as const, change: { op: 'newList' as const, id: 'extra', name: null } };
    expect(applyProfileEdit(lists, newList, VIEWER_CAPS)).toBeNull();
    expect(applyProfileEdit(lists, newList, PROFILE_CAPS)!.favouriteLists).toHaveLength(VIEWER_CAPS.lists + 1);
    // A new list holding an item past the pool's cap.
    expect(applyProfileEdit(doc, { kind: 'favourite', change: { op: 'newList', id: 'n', name: null, item: favItem(keyed(700)) } }, VIEWER_CAPS)).toBeNull();
  });

  it('drops the oldest places, shows and channels played last past the caps', () => {
    const caps = { ...PROFILE_CAPS, progress: 3, shows: 2, channels: 2 };
    let doc: ProfileDoc = emptyProfile();
    for (let i = 0; i < 4; i += 1) doc = applyProfileEdit(doc, { kind: 'progress', key: `x:a:movie:${i}`, progress: at(1_000, i) }, caps)!;
    expect(Object.keys(doc.progress)).toEqual(['x:a:movie:1', 'x:a:movie:2', 'x:a:movie:3']);
    for (let i = 0; i < 3; i += 1) doc = applyProfileEdit(doc, { kind: 'episode', show: `x:a:series:${i}`, last: { episode: `x:a:episode:${i}`, watched: false, updated: i }, progress: null }, caps)!;
    expect(Object.keys(doc.shows)).toEqual(['x:a:series:1', 'x:a:series:2']);
    for (let i = 0; i < 3; i += 1) doc = applyProfileEdit(doc, { kind: 'player', change: { field: 'last', last: last('a', i) } }, caps)!;
    expect(doc.channels).toEqual([last('a', 2), last('a', 1)]);
    // The main viewer's caps by default.
    expect(MAX_PROGRESS).toBe(PROFILE_CAPS.progress);
  });
});

describe('QueryService: the viewers themselves (step 81d1)', () => {
  it("changes the stored viewers, never a view's, whoever is watching", async () => {
    const { db, svc } = await service();
    await saveProfile(db, household());
    expect(await svc.setViewer('sara')).toEqual(SWITCHED);
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'add', id: 'kid', name: 'Kid', colour: 4 } })).toBe(true);
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'name', id: 'main', name: 'Nour' } })).toBe(true);
    const doc = await stored(db);
    // The main viewer's data stay at the top, Sara's in her entry: the document as stored.
    expect(doc.favourites).toEqual([fav(skiNews)]);
    expect(doc.viewers).toEqual([{ ...household().viewers[0], name: 'Nour' }, household().viewers[1], household().viewers[2], { id: 'kid', name: 'Kid', colour: 4, kind: 'adult' }]);
    // Sara still watches, with her own data.
    expect((await svc.profile())!.doc.favourites).toEqual([fav(news24)]);
  });

  it('refuses to remove the viewer watching, and writes nothing for a change refused', async () => {
    const { db, svc } = await service();
    await saveProfile(db, household());
    await svc.setViewer('sara');
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'remove', id: 'sara' } })).toBe(false);
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'colour', id: 'sara', colour: 2 } })).toBe(false);
    expect(await stored(db)).toEqual(household());
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'remove', id: 'guest' } })).toBe(true);
    expect((await stored(db)).viewers.map((v) => v.id)).toEqual(['main', 'sara']);
    // The main viewer watching: Sara can go.
    await svc.setViewer('main');
    expect(await svc.editProfile({ kind: 'viewer', change: { op: 'remove', id: 'sara' } })).toBe(true);
    expect(await stored(db)).toEqual({ ...household(), viewers: [household().viewers[0]] });
  });
});
