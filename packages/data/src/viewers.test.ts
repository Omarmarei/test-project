import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BACKUP_CT_MAX_BYTES } from '@lablo/protocol/backup-limits';
import type { CatalogItem } from '@lablo/core';
import { backupPlain } from './backup-plain';
import { MAX_CHANNEL_EDITS } from './channel-edits';
import { MAX_FAVOURITE_LISTS, MAX_FAVOURITES, MAX_GROUP_REFS, MAX_LIST_ITEMS } from './favourite-lists';
import { MAX_FOLLOWS } from './follows';
import { backupDoc } from './logins';
import { MAX_GROUP_LOCKS } from './parental';
import type { FavouriteRef, LastChannel, ProfileDoc, ShowProgress, WatchProgress } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, MAX_SHOWS, MAX_TRACK_CHOICES, applyProfileEdit, emptyProfile } from './profile';
import { MAX_REMINDERS } from './reminders';
import type { Viewer, ViewerData } from './viewers';
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_CAPS, VIEWER_COLOURS, VIEWER_NAME_MAX, asViewer, fromViewer, isViewerId, mainViewer, viewersOf } from './viewers';

const fav = (n: number, src = 'tv'): FavouriteRef => ({ key: `x:${src}:live:${n}`, src, kind: 'live', normName: `ch ${n}`, added: n, missingSince: null });
const place = (n: number): WatchProgress => ({ positionMs: n * 1000, lengthMs: null, updated: n });
const episode = (n: number): ShowProgress => ({ episode: `x:tv:episode:${n}`, watched: false, updated: n });
const data = (n: number, lists = false): ViewerData => {
  const d: ViewerData = { favourites: [fav(n)], progress: { [`x:tv:movie:${n}`]: place(n) }, shows: { [`x:tv:series:${n}`]: episode(n) }, channels: [] };
  if (lists) d.favouriteLists = [{ id: `l${n}`, name: `List ${n}`, keys: [fav(n).key] }];
  return d;
};
const viewer = (id: string, n: number, extra: Partial<Viewer> = {}): Viewer => ({ id, name: `Viewer ${n}`, colour: n % VIEWER_COLOURS, kind: 'adult', data: data(n), ...extra });
/** A profile whose main viewer has favourite 1 and a list, with `others` after it. */
const household = (...others: unknown[]): ProfileDoc => ({
  ...emptyProfile(),
  ...data(1, true),
  channelEdits: [{ ...fav(50), hidden: true }],
  viewers: [{ ...mainViewer(), name: 'Hala', colour: 3 }, ...others] as Viewer[],
});

describe('viewersOf (step 81a)', () => {
  it('reads the main viewer alone before version 10, or with no list it can read', () => {
    for (const doc of [null, 'x', [], {}, { v: 9 }, { viewers: null }, { viewers: 'x' }, { viewers: {} }, { viewers: [] }]) expect(viewersOf(doc)).toEqual([mainViewer()]);
    expect(mainViewer()).toEqual({ id: MAIN_VIEWER, name: null, colour: 0, kind: 'adult' });
    expect(viewersOf(emptyProfile())).toEqual([mainViewer()]);
  });

  it("reads the main viewer's name and colour, and nothing else of it: always the main id, an adult, with no data", () => {
    const main = { id: 'other', name: '  Hala  ', colour: 7, kind: 'kids', data: data(2), kids: { lists: ['a'], groups: [] } };
    expect(viewersOf({ viewers: [main] })).toEqual([{ id: MAIN_VIEWER, name: 'Hala', colour: 7, kind: 'adult' }]);
    expect(viewersOf({ viewers: ['x'] })).toEqual([mainViewer()]);
    expect(viewersOf({ viewers: [{ name: 3, colour: 8 }] })).toEqual([mainViewer()]);
  });

  it('reads viewers 2 to 5 with their data, and a kids viewer with its allow-list', () => {
    const kid = viewer('k1', 3, { kind: 'kids', kids: { lists: ['l3', 'l3', '', 4, 'l4'] as string[], groups: [{ src: 'tv', kind: 'live', name: 'Cartoons' }, { src: 'tv', kind: 'radio', name: 'x' }, 'x'] as never } });
    const read = viewersOf(household(viewer('v2', 2), kid));
    expect(read).toEqual([
      { id: MAIN_VIEWER, name: 'Hala', colour: 3, kind: 'adult' },
      { id: 'v2', name: 'Viewer 2', colour: 2, kind: 'adult', data: data(2) },
      { id: 'k1', name: 'Viewer 3', colour: 3, kind: 'kids', data: data(3), kids: { lists: ['l3', 'l4'], groups: [{ src: 'tv', kind: 'live', name: 'Cartoons' }] } },
    ]);
    // An adult's allow-list isn't read; a kids viewer with none can open nothing.
    expect(viewersOf(household(viewer('v2', 2, { kids: { lists: ['l2'], groups: [] } })))[1]).toEqual(viewer('v2', 2));
    expect(viewersOf(household(viewer('k1', 3, { kind: 'kids' })))[1]!.kids).toEqual({ lists: [], groups: [] });
  });

  it("reads a name that isn't one as none, cuts a long one, and reads a colour that isn't one as the first", () => {
    const names: [unknown, string | null][] = [[null, null], [3, null], ['   ', null], [' Sara ', 'Sara'], ['x'.repeat(VIEWER_NAME_MAX + 5), 'x'.repeat(VIEWER_NAME_MAX)]];
    for (const [name, read] of names) expect(viewersOf(household({ ...viewer('v2', 2), name }))[1]!.name).toBe(read);
    for (const colour of [-1, VIEWER_COLOURS, 1.5, '2', null]) expect(viewersOf(household({ ...viewer('v2', 2), colour }))[1]!.colour).toBe(0);
    expect(viewersOf(household({ ...viewer('v2', 2), colour: VIEWER_COLOURS - 1 }))[1]!.colour).toBe(VIEWER_COLOURS - 1);
  });

  it('reads data of the wrong type as empty, and no data as none yet', () => {
    const empty: ViewerData = { favourites: [], progress: {}, shows: {}, channels: [] };
    expect(viewersOf(household({ ...viewer('v2', 2), data: undefined }))[1]!.data).toEqual(empty);
    expect(viewersOf(household({ ...viewer('v2', 2), data: 'x' }))[1]!.data).toEqual(empty);
    const wrong = { favourites: {}, favouriteLists: 'x', progress: [], shows: null, channels: 'x' };
    expect(viewersOf(household({ ...viewer('v2', 2), data: wrong }))[1]!.data).toEqual(empty);
    expect(viewersOf(household({ ...viewer('v2', 2), data: data(2, true) }))[1]!.data).toEqual(data(2, true));
  });

  it("leaves out an entry it can't read (id, kind, a second of an id), and any past the fifth", () => {
    const bad = [null, 'x', [], { ...viewer('v2', 2), id: undefined }, { ...viewer('v2', 2), id: 'main' }, { ...viewer('v2', 2), id: 'V2' }, { ...viewer('v2', 2), id: 'a/b' }, { ...viewer('v2', 2), id: '' }, { ...viewer('v2', 2), id: 'x'.repeat(17) }, { ...viewer('v2', 2), kind: 'teen' }, { ...viewer('v2', 2), kind: undefined }];
    for (const entry of bad) expect(viewersOf(household(entry))).toHaveLength(1);
    expect(viewersOf(household(viewer('v2', 2), viewer('v2', 3))).map((v) => v.name)).toEqual(['Hala', 'Viewer 2']);
    const many = [2, 3, 4, 5, 6, 7].map((n) => viewer(`v${n}`, n));
    expect(viewersOf(household(...many)).map((v) => v.id)).toEqual([MAIN_VIEWER, 'v2', 'v3', 'v4', 'v5']);
    expect(MAX_VIEWERS).toBe(5);
    // A left-out entry doesn't count toward the five.
    expect(viewersOf(household('x', null, ...many)).map((v) => v.id)).toEqual([MAIN_VIEWER, 'v2', 'v3', 'v4', 'v5']);
  });

  it('takes viewer ids of 1 to 16 lower-case letters or digits', () => {
    for (const id of ['a', '0', 'main', 'k1', 'z'.repeat(16), 'abc123']) expect(isViewerId(id)).toBe(true);
    for (const id of ['', 'A', 'a-b', 'a/b', 'a b', 'z'.repeat(17), 'é', 1, null, undefined]) expect(isViewerId(id)).toBe(false);
  });
});

describe('asViewer and fromViewer (step 81a)', () => {
  it("serves the main viewer's profile as the document itself", () => {
    const doc = household(viewer('v2', 2));
    expect(asViewer(doc, MAIN_VIEWER)).toBe(doc);
    expect(fromViewer(doc, MAIN_VIEWER)).toBe(doc);
  });

  it("swaps another viewer's data to the top, and keeps the main viewer's in its entry", () => {
    const doc = household(viewer('v2', 2), viewer('v3', 3));
    const v2 = asViewer(doc, 'v2')!;
    expect(v2.favourites).toEqual([fav(2)]);
    expect(v2.progress).toEqual({ 'x:tv:movie:2': place(2) });
    expect(v2.shows).toEqual({ 'x:tv:series:2': episode(2) });
    expect(v2.channels).toEqual([]);
    expect('favouriteLists' in v2).toBe(false);
    expect(v2.viewers).toEqual([{ ...doc.viewers[0], data: data(1, true) }, { id: 'v2', name: 'Viewer 2', colour: 2, kind: 'adult' }, viewer('v3', 3)]);
    // The shared and per-TV fields are the document's.
    expect(v2.channelEdits).toBe(doc.channelEdits);
    expect(v2.sources).toBe(doc.sources);
    expect(v2.player).toBe(doc.player);
    // The document itself is left as it was.
    expect(doc.favourites).toEqual([fav(1)]);
    expect(doc.viewers[1]).toEqual(viewer('v2', 2));
    expect(fromViewer(v2, 'v2')).toEqual(doc);
  });

  it('serves a viewer with no data yet as one with nothing, and stores what it then adds', () => {
    const doc = household({ id: 'v2', name: null, colour: 1, kind: 'adult' });
    const v2 = asViewer(doc, 'v2')!;
    expect([v2.favourites, v2.progress, v2.shows, v2.channels]).toEqual([[], {}, {}, []]);
    const added = applyProfileEdit(v2, { kind: 'progress', key: 'x:tv:movie:9', progress: place(9) })!;
    const stored = fromViewer(added, 'v2');
    expect(stored.progress).toEqual(doc.progress);
    expect(stored.favouriteLists).toEqual(doc.favouriteLists);
    expect(stored.viewers[0]).toEqual(doc.viewers[0]);
    expect(stored.viewers[1]).toEqual({ id: 'v2', name: null, colour: 1, kind: 'adult', data: { favourites: [], progress: { 'x:tv:movie:9': place(9) }, shows: {}, channels: [] } });
  });

  it("keeps a viewer's own change in its data, and a change to a shared field shared", () => {
    const doc = household(viewer('v2', 2));
    const v2 = asViewer(doc, 'v2')!;
    const edited: ProfileDoc = { ...v2, favourites: [fav(2), fav(7)], favouriteLists: [{ id: 'l9', name: 'Mine', keys: [fav(7).key] }], channelEdits: [] };
    const stored = fromViewer(edited, 'v2');
    expect(stored.favourites).toEqual([fav(1)]);
    expect(stored.favouriteLists).toEqual(doc.favouriteLists);
    expect(stored.channelEdits).toEqual([]);
    expect((stored.viewers[1] as Viewer).data).toEqual({ ...data(2), favourites: [fav(2), fav(7)], favouriteLists: [{ id: 'l9', name: 'Mine', keys: [fav(7).key] }] });
    expect('data' in stored.viewers[0]!).toBe(false);
  });

  it('keeps entries it leaves out where they are, and finds the viewer past them', () => {
    const doc = household('x', { id: 'v2' }, viewer('v2', 2));
    const v2 = asViewer(doc, 'v2')!;
    expect(v2.favourites).toEqual([fav(2)]);
    expect(v2.viewers.slice(1, 3)).toEqual(['x', { id: 'v2' }]);
    expect(fromViewer(v2, 'v2')).toEqual(doc);
  });

  it("answers no view for a viewer it doesn't read, and refuses to store from what isn't a view", () => {
    const doc = household(viewer('v2', 2), { ...viewer('v3', 3), kind: 'teen' });
    for (const id of ['v9', 'v3', '', 'V2']) expect(asViewer(doc, id)).toBeNull();
    expect(asViewer({ ...doc, viewers: 'x' } as never, 'v2')).toBeNull();
    expect(asViewer({ ...doc, viewers: ['x', viewer('v2', 2)] } as never, 'v2')).toBeNull();
    expect(() => fromViewer(doc, 'v2')).toThrow();
    expect(() => fromViewer(asViewer(doc, 'v2')!, 'v9')).toThrow();
    expect(() => fromViewer({ ...doc, viewers: 'x' } as never, 'v2')).toThrow();
  });

  it('gives the document back from any viewer’s view, edited or not (property)', () => {
    const dataArb = fc.record(
      {
        favourites: fc.array(fc.nat(50).map((n) => fav(n)), { maxLength: 4 }),
        favouriteLists: fc.array(fc.record({ id: fc.constantFrom('a', 'b'), name: fc.option(fc.string(), { nil: null }), keys: fc.array(fc.string(), { maxLength: 2 }) }), { maxLength: 2 }),
        progress: fc.dictionary(fc.string({ maxLength: 4 }), fc.nat(9).map(place), { maxKeys: 3 }),
        shows: fc.dictionary(fc.string({ maxLength: 4 }), fc.nat(9).map(episode), { maxKeys: 3 }),
        channels: fc.constant([] as LastChannel[]),
      },
      { requiredKeys: ['favourites', 'progress', 'shows', 'channels'] },
    );
    const entryArb = fc.oneof(
      fc.record({ id: fc.constantFrom('v2', 'v3', 'k1', 'main'), name: fc.option(fc.string({ maxLength: 4 }), { nil: null }), colour: fc.nat(9), kind: fc.constantFrom('adult', 'kids', 'teen'), data: fc.option(dataArb, { nil: undefined }) }, { requiredKeys: ['id', 'kind'] }),
      fc.constantFrom('x', null),
    );
    fc.assert(
      fc.property(dataArb, fc.array(entryArb, { maxLength: 7 }), fc.nat(6), dataArb, (main, others, pick, edit) => {
        const doc = { ...emptyProfile(), ...main, viewers: [mainViewer(), ...others] } as ProfileDoc;
        if (main.favouriteLists === undefined) delete doc.favouriteLists;
        const ids = viewersOf(doc).map((v) => v.id);
        const id = ids[pick % ids.length]!;
        const view = asViewer(doc, id)!;
        // Back as it was: the same viewers read, the same fields, every entry in its place (a
        // viewer served with no data yet comes back with its empty data, which reads the same).
        const back = fromViewer(view, id);
        const noData = (entries: unknown[]): unknown[] => entries.map((e) => (typeof e === 'object' && e !== null ? { ...e, data: null } : e));
        expect(viewersOf(back)).toEqual(viewersOf(doc));
        expect({ ...back, viewers: noData(back.viewers) }).toEqual({ ...doc, viewers: noData(doc.viewers) });
        // Every other viewer's data, and the main viewer's when another is served, come back as they were.
        const changed = { ...view, ...edit } as ProfileDoc;
        if (edit.favouriteLists === undefined) delete changed.favouriteLists;
        const edited = fromViewer(changed, id);
        if (edit.favouriteLists === undefined) expect('favouriteLists' in asViewer(edited, id)!).toBe(false);
        expect(asViewer(edited, id)!.favourites).toEqual(edit.favourites);
        for (const other of ids) if (other !== id) expect(asViewer(edited, other)!.favourites).toEqual(asViewer(doc, other)!.favourites);
      }),
      { numRuns: 300 },
    );
  });
});

/** A deterministic generator (mulberry32), so the fixture's size is the same at every run. */
function random(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

const SYLLABLES = ['al', 'ba', 'ce', 'dar', 'el', 'fal', 'gu', 'ha', 'in', 'ja', 'ka', 'lu', 'men', 'na', 'o', 'pa', 'qu', 'ra', 'sa', 'ta', 'um', 'va', 'wa', 'xi', 'ya', 'za', 'con', 'sis', 'tor', 'mar', 'neo', 'lin', 'ris', 'tam', 'bel', 'cor', 'dan', 'fen', 'gor', 'hul'];
const TAGS = ['HD', 'FHD', '4K', 'SD', '', '', '', '+1', 'HEVC', 'Backup'];
const SOURCES = ['q7Rk2pX9aB', 'Tz4mW8cN1e', 'H3vLs6Yd0u'];

type Caps = { readonly favourites: number; readonly lists: number; readonly listItems: number; readonly progress: number; readonly shows: number; readonly channels: number };
/** The main viewer's caps: the profile's own (favourite-lists.ts, profile-caps.ts). */
const MAIN_CAPS: Caps = { favourites: MAX_FAVOURITES, lists: MAX_FAVOURITE_LISTS, listItems: MAX_LIST_ITEMS, progress: MAX_PROGRESS, shows: MAX_SHOWS, channels: MAX_CHANNELS };

/**
 * A large household in a profile document, every per-viewer part at its cap for each of `viewers`,
 * with names, groups and keys as varied as a real catalog's (a fixed seed). The shared parts are at
 * a large household's size: three sources and guides, 300 channel edits, 300 groups ordered, 100
 * hidden, 200 group locks, 100 reminders, every follow, 300 track choices.
 */
function largeHousehold(viewers: number, caps: Caps = VIEWER_CAPS): ProfileDoc {
  const r = random(81);
  const word = (): string => {
    let w = '';
    for (let i = 0, n = 2 + r(2); i < n; i += 1) w += SYLLABLES[r(SYLLABLES.length)];
    return w;
  };
  const name = (): string => {
    const words: string[] = [];
    for (let i = 0, n = 1 + r(3); i < n; i += 1) words.push(word());
    const tag = TAGS[r(TAGS.length)]!;
    return (r(3) === 0 ? `${word().slice(0, 2).toUpperCase()}: ` : '') + words.join(' ') + (r(2) === 0 ? ` ${1 + r(12)}` : '') + (tag === '' ? '' : ` ${tag}`);
  };
  const src = (): string => SOURCES[r(SOURCES.length)]!;
  const groups: string[] = [];
  for (let i = 0; i < 400; i += 1) groups.push(name());
  const ref = (kind: 'live' | 'movie' | 'series' | 'episode'): FavouriteRef => {
    const s = src();
    const n = name();
    return { key: `x:${s}:${kind}:${1 + r(3_000_000)}`, src: s, kind: kind === 'episode' ? 'movie' : kind, normName: n.toLowerCase(), group: groups[r(groups.length)]!, epgId: r(4) === 0 ? null : `${word()}.${word()}.ae`, added: 1_764_000_000_000 + r(1e10), missingSince: r(20) === 0 ? 1_765_000_000_000 + r(1e9) : null };
  };
  const item = (): CatalogItem => {
    const f = ref('live');
    return { key: f.key, src: f.src, kind: 'live', name: name(), normName: f.normName, group: f.group!, url: `http://panel.test:8080/live/user${r(1e6)}/pass${r(1e6)}/${r(1e6)}.ts`, logo: `http://img.test/logos/${word()}/${r(1e9)}.png`, epgId: f.epgId ?? null, tvgName: r(2) === 0 ? null : name(), matchName: f.normName, chno: r(2) === 0 ? null : r(2000), tvgShift: 0, catchup: null, radio: false, hints: null };
  };
  const viewerData = (cap: Caps): ViewerData => {
    const kinds = ['live', 'movie', 'series'] as const;
    const favourites: FavouriteRef[] = [];
    for (let i = 0; i < cap.favourites; i += 1) favourites.push(ref(kinds[r(3)]!));
    const favouriteLists = [];
    for (let l = 0; l < cap.lists; l += 1) {
      const keys: string[] = [];
      for (let i = 0; i < cap.listItems; i += 1) keys.push(favourites[r(favourites.length)]!.key);
      favouriteLists.push({ id: `${word()}${r(1e6)}`, name: name(), keys });
    }
    const progress: Record<string, WatchProgress> = {};
    while (Object.keys(progress).length < cap.progress) progress[ref(r(2) === 0 ? 'movie' : 'episode').key] = { positionMs: r(9e6), lengthMs: r(5) === 0 ? null : 9e6, updated: 1_764_000_000_000 + r(1e10) };
    const shows: Record<string, ShowProgress> = {};
    while (Object.keys(shows).length < cap.shows) shows[ref('series').key] = { episode: ref('episode').key, watched: r(2) === 0, updated: 1_764_000_000_000 + r(1e10) };
    const channels: LastChannel[] = [];
    for (let i = 0; i < cap.channels; i += 1) channels.push({ item: item(), number: 1 + r(2000), category: { src: src(), name: groups[r(groups.length)]! }, index: r(500), started: 1_764_000_000_000 + r(1e10) });
    return { favourites, favouriteLists, progress, shows, channels };
  };
  const main = viewerData(MAIN_CAPS);
  const others: Viewer[] = [];
  for (let v = 1; v < viewers; v += 1) others.push({ id: `v${v + 1}`, name: name().slice(0, VIEWER_NAME_MAX), colour: v, kind: v === viewers - 1 ? 'kids' : 'adult', data: viewerData(caps) });
  const gref = (): { src: string; name: string } => ({ src: src(), name: groups[r(groups.length)]! });
  const doc: ProfileDoc = {
    ...emptyProfile(),
    ...main,
    sources: SOURCES.map((id, i) => ({ id, type: 'xtream' as const, name: name(), account: { base: `http://panel${i}.test:8080`, username: `user${r(1e6)}`, password: `pass${r(1e9)}` }, added: 1 })),
    guides: SOURCES.map((id) => ({ id, url: `http://guide.test/${word()}/xmltv.php?username=u${r(1e6)}&password=p${r(1e9)}` })),
    channelEdits: Array.from({ length: 300 }, () => ({ ...ref('live'), name: name(), number: r(3000) })),
    groupOrder: Array.from({ length: 300 }, gref),
    hiddenGroups: Array.from({ length: 100 }, gref),
    parental: { salt: 'c2FsdHNhbHRzYWx0c2FsdA', hash: 'aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g', groups: Array.from({ length: 200 }, () => ({ src: src(), kind: 'live' as const, name: groups[r(groups.length)]!, locked: r(2) === 0 })) },
    reminders: Array.from({ length: MAX_REMINDERS }, () => {
      const start = 29_400_000 + r(100_000);
      return { key: ref('live').key, start, end: start + 30 + r(120), title: name() };
    }),
    follows: Array.from({ length: MAX_FOLLOWS }, () => ({ text: word() })),
    player: { ...emptyProfile().player, tracks: Object.fromEntries(Array.from({ length: MAX_TRACK_CHOICES }, () => [ref('movie').key, { audio: { id: `${r(9)}`, lang: 'ar', label: name() }, text: 'off', used: r(1e9) }])) },
    viewers: [{ ...mainViewer(), name: 'Main' }, ...others],
  };
  return doc;
}

describe('a large household under the backup’s cap (step 81a)', () => {
  // The caps the fixture fills: raising one makes this check the new size.
  it("fills every per-viewer cap: the main viewer's, and viewers 2 to 5's", () => {
    expect(MAIN_CAPS).toEqual({ favourites: 1000, lists: 20, listItems: 300, progress: 500, shows: 200, channels: 20 });
    expect(VIEWER_CAPS).toEqual({ favourites: 500, lists: 10, listItems: 300, progress: 250, shows: 100, channels: 20 });
    expect([VIEWER_CAPS.listItems, VIEWER_CAPS.channels]).toEqual([MAX_LIST_ITEMS, MAX_CHANNELS]);
    const doc = largeHousehold(MAX_VIEWERS);
    expect(viewersOf(doc)).toHaveLength(MAX_VIEWERS);
    for (const v of viewersOf(doc)) {
      const view = asViewer(doc, v.id)!;
      const caps = v.id === MAIN_VIEWER ? MAIN_CAPS : VIEWER_CAPS;
      expect([view.favourites.length, view.favouriteLists!.length, view.favouriteLists![0]!.keys.length, Object.keys(view.progress).length, Object.keys(view.shows).length, view.channels.length]).toEqual([caps.favourites, caps.lists, caps.listItems, caps.progress, caps.shows, caps.channels]);
    }
    expect(viewersOf(doc)[4]!.kind).toBe('kids');
    // The shared parts are a large household's, not at their caps (those are for one TV's edits).
    expect([MAX_CHANNEL_EDITS, MAX_GROUP_REFS, MAX_GROUP_LOCKS]).toEqual([2000, 1000, 2000]);
  });

  it(`backs up ${MAX_VIEWERS} viewers at every cap in one plaintext the ciphertext's ${BACKUP_CT_MAX_BYTES} bytes hold`, () => {
    const plain = backupPlain(JSON.stringify(backupDoc(largeHousehold(MAX_VIEWERS))));
    // The seal adds a 16-byte tag (backup-service.ts's TAG_BYTES), as `upload` checks. A real
    // catalog's names compress less than the fixture's: 15% of the room stays for that.
    expect(plain.length + 16).toBeLessThanOrEqual(BACKUP_CT_MAX_BYTES * 0.85);
  });

  it("wouldn't back up five viewers each at the main viewer's caps (why viewers 2 to 5 keep less)", () => {
    const plain = backupPlain(JSON.stringify(backupDoc(largeHousehold(MAX_VIEWERS, { favourites: MAX_FAVOURITES, lists: MAX_FAVOURITE_LISTS, listItems: MAX_LIST_ITEMS, progress: MAX_PROGRESS, shows: MAX_SHOWS, channels: MAX_CHANNELS }))));
    expect(plain.length + 16).toBeGreaterThan(BACKUP_CT_MAX_BYTES);
  });
});
