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
import type { FavouriteRef, LastChannel, PlayerMemoryDoc, ProfileDoc, ShowProgress, WatchProgress } from './profile';
import { MAX_CHANNELS, MAX_PROGRESS, MAX_SHOWS, MAX_TRACK_CHOICES, MAX_WATCHED, applyProfileEdit, emptyProfile } from './profile';
import { MAX_REMINDERS } from './reminders';
import type { Viewer, ViewerChange, ViewerData, ViewerPrefs } from './viewers';
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_AVATARS, VIEWER_CAPS, VIEWER_COLOURS, VIEWER_NAME_MAX, applyViewerChange, asViewer, asksAtStart, eachViewer, fromViewer, isViewerId, mainViewer, viewersOf } from './viewers';
import type { WatchedEntry } from './watched';

/** Longer than `VIEWER_NAME_MAX`, every letter different: a cut from the wrong end shows (step 86a's mutation sample). */
const LONG_NAME = 'Abcdefghijklmnopqrstuvwxyz';

const fav = (n: number, src = 'tv'): FavouriteRef => ({ key: `x:${src}:live:${n}`, src, kind: 'live', normName: `ch ${n}`, added: n, missingSince: null });
const place = (n: number): WatchProgress => ({ positionMs: n * 1000, lengthMs: null, updated: n });
const episode = (n: number): ShowProgress => ({ episode: `x:tv:episode:${n}`, watched: false, updated: n });
const data = (n: number, lists = false): ViewerData => {
  const d: ViewerData = { favourites: [fav(n)], progress: { [`x:tv:movie:${n}`]: place(n) }, shows: { [`x:tv:series:${n}`]: episode(n) }, channels: [] };
  if (lists) d.favouriteLists = [{ id: `l${n}`, name: `List ${n}`, keys: [fav(n).key] }];
  // What it watched (step 92c): every viewer with it but viewer 3, so a view with none shows.
  if (n !== 3) d.watched = [{ key: `x:tv:series:${n}`, kind: 'series', updated: n }];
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
    const names: [unknown, string | null][] = [[null, null], [3, null], ['   ', null], [' Sara ', 'Sara'], ['x'.repeat(VIEWER_NAME_MAX + 5), 'x'.repeat(VIEWER_NAME_MAX)], [LONG_NAME, LONG_NAME.slice(0, VIEWER_NAME_MAX)]];
    for (const [name, read] of names) expect(viewersOf(household({ ...viewer('v2', 2), name }))[1]!.name).toBe(read);
    for (const colour of [-1, VIEWER_COLOURS, 1.5, '2', null]) expect(viewersOf(household({ ...viewer('v2', 2), colour }))[1]!.colour).toBe(0);
    expect(viewersOf(household({ ...viewer('v2', 2), colour: VIEWER_COLOURS - 1 }))[1]!.colour).toBe(VIEWER_COLOURS - 1);
  });

  it("reads each viewer's picture, the main one's too, and one that isn't one as none (step 96w)", () => {
    const read = (avatar: unknown): unknown[] => viewersOf({ viewers: [{ ...mainViewer(), avatar }, { ...viewer('v2', 2), avatar }] }).map((v) => ('avatar' in v ? v.avatar : 'none'));
    expect(VIEWER_AVATARS).toBe(32);
    for (const avatar of [0, 3, VIEWER_AVATARS - 1]) expect(read(avatar)).toEqual([avatar, avatar]);
    for (const avatar of [undefined, null, '3', -1, VIEWER_AVATARS, 1.5, NaN]) expect(read(avatar)).toEqual(['none', 'none']);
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

describe('asksAtStart (step 96u)', () => {
  const KID = { id: 'kid', name: null, colour: 1, kind: 'kids' };
  const GROWN = { id: 'grown', name: null, colour: 2, kind: 'adult' };
  const ME = { id: 'main', name: null, colour: 0, kind: 'adult' };
  const PIN = { salt: 's', hash: 'h' };

  it('is on with a PIN and a kids viewer, unless the switch is off', () => {
    expect(asksAtStart({ viewers: [ME, KID], parental: PIN })).toBe(true);
    expect(asksAtStart({ viewers: [ME, GROWN, KID], parental: { ...PIN, adult: false } })).toBe(true);
    expect(asksAtStart({ viewers: [ME, KID], parental: { ...PIN, adults: false } })).toBe(false);
  });

  it('is off with no PIN, with no kids viewer, and for one that cannot be read', () => {
    expect(asksAtStart({ viewers: [ME, KID] })).toBe(false);
    expect(asksAtStart({ viewers: [ME, KID], parental: { salt: 's' } })).toBe(false);
    expect(asksAtStart({ viewers: [ME, GROWN], parental: PIN })).toBe(false);
    expect(asksAtStart({ viewers: [ME, { ...KID, id: 'BAD ID' }], parental: PIN })).toBe(false);
    // The main viewer is always an adult, whatever is stored.
    expect(asksAtStart({ viewers: [{ ...ME, kind: 'kids' }, GROWN], parental: PIN })).toBe(false);
    expect(asksAtStart({ parental: PIN })).toBe(false);
    expect(asksAtStart(null)).toBe(false);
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

describe("each viewer's player choices (step 81f)", () => {
  /** The main viewer's choices and the TV's own options, beside its picture and last channel. */
  const player = (): PlayerMemoryDoc => ({
    ...emptyProfile().player,
    containers: { tv: 'hls' },
    tracks: { 'x:tv:movie:1': { audio: { id: '1', lang: 'ar', label: '' }, text: 'off', used: 1 } },
    subtitleSize: 'l',
    picture: 'zoom',
    audioLang: 'ar',
    subtitleLang: 'en',
    options: { captionBg: 'none', captionColor: 'yellow', buffer: 'stable', clock: 'on', largeText: 'on' },
  });
  const MAIN_PREFS: ViewerPrefs = { subtitleSize: 'l', audioLang: 'ar', subtitleLang: 'en', captionBg: 'none', captionColor: 'yellow' };
  const withPrefs = (id: string, n: number, prefs: ViewerPrefs): Viewer => ({ ...viewer(id, n), data: { ...data(n), prefs } });
  const choices = (doc: ProfileDoc): unknown => {
    const { subtitleSize, audioLang, subtitleLang, options } = doc.player;
    return { subtitleSize, audioLang, subtitleLang, captionBg: options?.['captionBg'], captionColor: options?.['captionColor'] };
  };

  it("serves a viewer its own choices, and the TV's own options, picture, containers and tracks as they are", () => {
    const doc: ProfileDoc = { ...household(withPrefs('v2', 2, { subtitleSize: 's', captionColor: 'green' }), viewer('v3', 3)), player: player() };
    const v2 = asViewer(doc, 'v2')!;
    expect(v2.player).toEqual({ ...player(), subtitleSize: 's', audioLang: undefined, subtitleLang: undefined, options: { captionColor: 'green', buffer: 'stable', clock: 'on', largeText: 'on' } });
    expect('audioLang' in v2.player || 'subtitleLang' in v2.player).toBe(false);
    expect(v2.player.containers).toBe(doc.player.containers);
    expect(v2.player.tracks).toBe(doc.player.tracks);
    expect((v2.viewers[0] as Viewer).data!.prefs).toEqual(MAIN_PREFS);
    expect('prefs' in (v2.viewers[1] as Viewer)).toBe(false);
    // A viewer with none set gets none: the app's defaults.
    const v3 = asViewer(doc, 'v3')!;
    expect(choices(v3)).toEqual({ subtitleSize: null, audioLang: undefined, subtitleLang: undefined, captionBg: undefined, captionColor: undefined });
    expect(v3.player.options).toEqual({ buffer: 'stable', clock: 'on', largeText: 'on' });
    expect(v3.player.picture).toBe('zoom');
    // And back as it was; the document itself is left alone.
    expect(fromViewer(v2, 'v2')).toEqual(doc);
    expect(fromViewer(v3, 'v3')).toEqual(doc);
    expect(doc.player).toEqual(player());
  });

  it("stores a viewer's change of its own choices in its data, and a change of the TV's options for every viewer", () => {
    const doc: ProfileDoc = { ...household(viewer('v2', 2)), player: player() };
    let view = asViewer(doc, 'v2')!;
    view = applyProfileEdit(view, { kind: 'player', change: { field: 'subtitleLang', lang: 'ar' } })!;
    view = applyProfileEdit(view, { kind: 'player', change: { field: 'subtitleSize', size: 'm' } })!;
    view = applyProfileEdit(view, { kind: 'player', change: { field: 'option', name: 'captionBg', value: 'dark' } })!;
    view = applyProfileEdit(view, { kind: 'player', change: { field: 'option', name: 'buffer', value: null } })!;
    view = applyProfileEdit(view, { kind: 'player', change: { field: 'picture', mode: 'fit' } })!;
    const stored = fromViewer(view, 'v2');
    expect((stored.viewers[1] as Viewer).data!.prefs).toEqual({ subtitleSize: 'm', subtitleLang: 'ar', captionBg: 'dark' });
    // The main viewer's choices stay its own; the buffer and the picture are the TV's.
    expect(choices(stored)).toEqual({ ...MAIN_PREFS });
    expect(stored.player.options).toEqual({ captionBg: 'none', captionColor: 'yellow', clock: 'on', largeText: 'on' });
    expect(stored.player.picture).toBe('fit');
    expect(choices(asViewer(stored, 'v2')!)).toEqual({ subtitleSize: 'm', audioLang: undefined, subtitleLang: 'ar', captionBg: 'dark', captionColor: undefined });
  });

  it('copies nothing when no viewer has a choice, makes options only for a caption, and keeps an empty one', () => {
    const plain = household(viewer('v2', 2));
    expect(asViewer(plain, 'v2')!.player).toBe(plain.player);
    const captioned = household(withPrefs('v2', 2, { captionBg: 'none' }));
    const v2 = asViewer(captioned, 'v2')!;
    expect(v2.player.options).toEqual({ captionBg: 'none' });
    expect('options' in fromViewer(v2, 'v2').player).toBe(false);
    const empty: ProfileDoc = { ...household(withPrefs('v2', 2, { audioLang: 'en' })), player: { ...emptyProfile().player, options: {} } };
    expect(asViewer(empty, 'v2')!.player.options).toEqual({});
    expect(fromViewer(asViewer(empty, 'v2')!, 'v2')).toEqual(empty);
  });

  it('reads stored choices that are strings only, and keeps them through a change to every viewer', () => {
    const doc = household({ ...viewer('v2', 2), data: { ...data(2), prefs: { subtitleSize: 3, audioLang: 'ar', captionBg: null, other: 'x' } } }, { ...viewer('v3', 3), data: { ...data(3), prefs: 'l' } });
    const [, v2, v3] = viewersOf(doc);
    expect(v2!.data!.prefs).toEqual({ audioLang: 'ar' });
    expect('prefs' in v3!.data!).toBe(false);
    expect(asViewer(doc, 'v2')!.player.audioLang).toBe('ar');
    const viewers = eachViewer(doc, (v) => ({ ...v, data: { ...v.data!, favourites: [] } }))!;
    expect((viewers[1] as Viewer).data!.prefs).toEqual({ audioLang: 'ar' });
  });

  it('gives the document back from any viewer’s view, and each viewer its own choices (property)', () => {
    const word = fc.constantFrom('s', 'm', 'l', 'ar', 'en', 'none', 'dark', 'green');
    // (A stored `prefs: {}` reads as none, and comes back without it once that viewer is served.)
    const prefsArb = fc.record({ subtitleSize: word, audioLang: word, subtitleLang: word, captionBg: word, captionColor: word }, { requiredKeys: [] }).filter((p) => Object.keys(p).length > 0);
    // (An empty `options` beside another viewer's caption comes back absent: withPrefs' comment.)
    const optionsArb = fc.option(fc.dictionary(fc.constantFrom('captionBg', 'captionColor', 'buffer', 'clock'), word, { minKeys: 1, maxKeys: 4 }), { nil: undefined });
    fc.assert(
      fc.property(prefsArb, optionsArb, fc.option(word, { nil: null }), fc.array(fc.option(prefsArb, { nil: undefined }), { minLength: 1, maxLength: 4 }), fc.nat(4), (lang, options, size, others, pick) => {
        const main: PlayerMemoryDoc = { ...emptyProfile().player, subtitleSize: size };
        if (lang.audioLang !== undefined) main.audioLang = lang.audioLang;
        if (options !== undefined) main.options = options;
        const entries = others.map((prefs, i) => (prefs === undefined ? viewer(`v${i + 2}`, i + 2) : withPrefs(`v${i + 2}`, i + 2, prefs)));
        const doc: ProfileDoc = { ...household(...entries), player: main };
        const ids = viewersOf(doc).map((v) => v.id);
        const id = ids[pick % ids.length]!;
        const view = asViewer(doc, id)!;
        expect(fromViewer(view, id)).toEqual(doc);
        // The TV's own options are every viewer's.
        const tvOptions = (d: ProfileDoc): unknown => ({ buffer: d.player.options?.['buffer'], clock: d.player.options?.['clock'] });
        expect(tvOptions(view)).toEqual(tvOptions(doc));
        if (id !== MAIN_VIEWER) {
          const prefs = others[ids.indexOf(id) - 1] ?? {};
          expect(choices(view)).toEqual({ subtitleSize: prefs.subtitleSize ?? null, audioLang: prefs.audioLang, subtitleLang: prefs.subtitleLang, captionBg: prefs.captionBg, captionColor: prefs.captionColor });
        }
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

type Caps = { readonly favourites: number; readonly lists: number; readonly listItems: number; readonly progress: number; readonly shows: number; readonly channels: number; readonly watched: number };
/** The main viewer's caps: the profile's own (favourite-lists.ts, profile-caps.ts). */
const MAIN_CAPS: Caps = { favourites: MAX_FAVOURITES, lists: MAX_FAVOURITE_LISTS, listItems: MAX_LIST_ITEMS, progress: MAX_PROGRESS, shows: MAX_SHOWS, channels: MAX_CHANNELS, watched: MAX_WATCHED };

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
    // What was watched (step 92c): movies and shows.
    const watched: WatchedEntry[] = [];
    for (let i = 0; i < cap.watched; i += 1) {
      const kind = r(2) === 0 ? 'movie' : 'series';
      watched.push({ key: ref(kind).key, kind, updated: 1_764_000_000_000 + r(1e10) });
    }
    return { favourites, favouriteLists, progress, shows, channels, watched };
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
    expect(MAIN_CAPS).toEqual({ favourites: 1000, lists: 20, listItems: 300, progress: 500, shows: 200, channels: 50, watched: 200 });
    expect(VIEWER_CAPS).toEqual({ favourites: 500, lists: 10, listItems: 300, progress: 250, shows: 100, channels: 50, watched: 100 });
    expect([VIEWER_CAPS.listItems, VIEWER_CAPS.channels]).toEqual([MAX_LIST_ITEMS, MAX_CHANNELS]);
    const doc = largeHousehold(MAX_VIEWERS);
    expect(viewersOf(doc)).toHaveLength(MAX_VIEWERS);
    for (const v of viewersOf(doc)) {
      const view = asViewer(doc, v.id)!;
      const caps = v.id === MAIN_VIEWER ? MAIN_CAPS : VIEWER_CAPS;
      expect([view.favourites.length, view.favouriteLists!.length, view.favouriteLists![0]!.keys.length, Object.keys(view.progress).length, Object.keys(view.shows).length, view.channels.length, view.watched!.length]).toEqual([caps.favourites, caps.lists, caps.listItems, caps.progress, caps.shows, caps.channels, caps.watched]);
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
    const plain = backupPlain(JSON.stringify(backupDoc(largeHousehold(MAX_VIEWERS, MAIN_CAPS))));
    expect(plain.length + 16).toBeGreaterThan(BACKUP_CT_MAX_BYTES);
  });
});

describe('applyViewerChange (step 81d1)', () => {
  const PIN = { parental: { salt: 's', hash: 'h' } };
  const zed = (extra: Partial<Viewer> = {}): Viewer => viewer('zed', 2, extra);
  const kid = (extra: Partial<Viewer> = {}): Viewer => viewer('kid', 3, { kind: 'kids', kids: { lists: ['l3'], groups: [] }, ...extra });
  /** `change` applied with the main viewer watching, `doc` checked unchanged. */
  const apply = (doc: ProfileDoc, change: ViewerChange, watching = MAIN_VIEWER): Viewer[] | null => {
    const before = JSON.stringify(doc);
    const out = applyViewerChange(doc, change, watching);
    expect(JSON.stringify(doc)).toBe(before);
    return out;
  };

  it('adds an adult viewer last, with nothing of its own and its name as viewersOf reads one', () => {
    const doc = household(zed());
    const added = apply(doc, { op: 'add', id: 'quill', name: '  Quill  ', colour: 5 });
    expect(added).toEqual([doc.viewers[0], zed(), { id: 'quill', name: 'Quill', colour: 5, kind: 'adult' }]);
    expect(added![1]).toBe(doc.viewers[1]);
    expect(apply(doc, { op: 'add', id: 'q2', name: '   ', colour: 0 })![2]).toEqual({ id: 'q2', name: null, colour: 0, kind: 'adult' });
    expect(apply(doc, { op: 'add', id: 'q3', name: 'x'.repeat(30), colour: 7 })![2]!.name).toBe('x'.repeat(VIEWER_NAME_MAX));
    expect(viewersOf({ ...doc, viewers: added })[2]).toEqual({ id: 'quill', name: 'Quill', colour: 5, kind: 'adult', data: { favourites: [], progress: {}, shows: {}, channels: [] } });
  });

  it('adds up to MAX_VIEWERS, counting the viewers viewersOf reads', () => {
    const four = household(zed(), viewer('b', 3), viewer('c', 4));
    const five = apply(four, { op: 'add', id: 'd', name: null, colour: 1 })!;
    expect(five).toHaveLength(MAX_VIEWERS);
    expect(apply({ ...four, viewers: five }, { op: 'add', id: 'e', name: null, colour: 1 })).toBeNull();
    // (An entry viewersOf leaves out takes no place.)
    const junk = household(zed(), { id: 'Bad', kind: 'adult' }, viewer('b', 3), { id: 'c', kind: 'x' }, viewer('d', 4));
    expect(apply(junk, { op: 'add', id: 'e', name: null, colour: 1 })).toHaveLength(7);
  });

  it("refuses an id that isn't a viewer's or that a stored entry has, and a colour that isn't one", () => {
    const doc = household(zed(), { id: 'gone', kind: 'x' });
    for (const id of ['', 'Quill', 'a-b', 'x'.repeat(17), MAIN_VIEWER, 'zed', 'gone']) expect(apply(doc, { op: 'add', id, name: null, colour: 1 })).toBeNull();
    for (const colour of [-1, VIEWER_COLOURS, 1.5, '1' as unknown as number, Number.NaN]) expect(apply(doc, { op: 'add', id: 'quill', name: null, colour })).toBeNull();
    expect(apply(doc, { op: 'add', id: 'x'.repeat(16), name: null, colour: VIEWER_COLOURS - 1 })).toHaveLength(4);
    // A kids viewer in one edit (step 96v): with nothing allowed, and only while a PIN is set; no other kind.
    const sam = { op: 'add', id: 'sam', name: 'Sam', colour: 4, kind: 'kids' } as const;
    expect(apply({ ...doc, parental: { adult: true } } as unknown as ProfileDoc, sam)).toBeNull();
    const pinned = { ...doc, parental: { salt: 's', hash: 'h' } } as unknown as ProfileDoc;
    expect(apply(pinned, sam)!.slice(-1)).toEqual([{ id: 'sam', name: 'Sam', colour: 4, kind: 'kids', kids: { lists: [], groups: [] } }]);
    expect(apply(pinned, { ...sam, kind: 'adult' })!.slice(-1)).toEqual([{ id: 'sam', name: 'Sam', colour: 4, kind: 'adult' }]);
    expect(apply(pinned, { ...sam, kind: 'boss' as never })).toBeNull();
    // (The main viewer's id, also while the first entry has no id of its own.)
    expect(apply({ ...emptyProfile(), viewers: [{ name: 'Hala' }] as unknown as Viewer[] }, { op: 'add', id: MAIN_VIEWER, name: null, colour: 1 })).toBeNull();
  });

  it('starts from the main viewer when the list is missing, empty or starts with no object', () => {
    const added = { id: 'quill', name: null, colour: 2, kind: 'adult' };
    expect(apply({ ...emptyProfile(), viewers: [] }, { op: 'add', id: 'quill', name: null, colour: 2 })).toEqual([mainViewer(), added]);
    const none = emptyProfile() as Partial<ProfileDoc>;
    delete none.viewers;
    expect(apply(none as ProfileDoc, { op: 'add', id: 'quill', name: null, colour: 2 })).toEqual([mainViewer(), added]);
    expect(apply({ ...emptyProfile(), viewers: ['x', zed()] as unknown as Viewer[] }, { op: 'add', id: 'quill', name: null, colour: 2 })).toEqual([mainViewer(), zed(), added]);
    expect(apply({ ...emptyProfile(), viewers: [null] as unknown as Viewer[] }, { op: 'name', id: MAIN_VIEWER, name: 'Hala' })).toEqual([{ ...mainViewer(), name: 'Hala' }]);
  });

  it('renames and recolours any viewer, the main one and the one watching among them', () => {
    const doc = household(zed(), { id: 'gone', kind: 'x' });
    expect(apply(doc, { op: 'name', id: MAIN_VIEWER, name: ' Nour ' })).toEqual([{ ...doc.viewers[0], name: 'Nour' }, zed(), doc.viewers[2]]);
    const renamed = apply(doc, { op: 'name', id: 'zed', name: 'Zed' }, 'zed')!;
    expect(renamed).toEqual([doc.viewers[0], zed({ name: 'Zed' }), doc.viewers[2]]);
    expect(renamed[0]).toBe(doc.viewers[0]);
    expect(apply(doc, { op: 'name', id: 'zed', name: null })![1]).toEqual(zed({ name: null }));
    expect(apply(doc, { op: 'name', id: 'zed', name: '   ' })![1]).toEqual(zed({ name: null }));
    expect(apply(doc, { op: 'colour', id: MAIN_VIEWER, colour: 6 })![0]).toEqual({ ...doc.viewers[0], colour: 6 });
    expect(apply(doc, { op: 'colour', id: 'zed', colour: 0 }, 'zed')![1]).toEqual(zed({ colour: 0 }));
    // The same name or colour again, a colour that isn't one, and a viewer viewersOf doesn't read change nothing.
    expect(apply(doc, { op: 'name', id: 'zed', name: ' Viewer 2 ' })).toBeNull();
    expect(apply(household({ ...zed(), name: 'x'.repeat(30) }), { op: 'name', id: 'zed', name: 'x'.repeat(25) })).toBeNull();
    expect(apply(doc, { op: 'colour', id: 'zed', colour: 2 })).toBeNull();
    expect(apply(household({ ...zed(), colour: 99 }), { op: 'colour', id: 'zed', colour: 0 })).toBeNull();
    for (const colour of [-1, VIEWER_COLOURS, 0.5]) expect(apply(doc, { op: 'colour', id: 'zed', colour })).toBeNull();
    for (const id of ['gone', 'nobody', 'Zed']) {
      expect(apply(doc, { op: 'name', id, name: 'New' })).toBeNull();
      expect(apply(doc, { op: 'colour', id, colour: 4 })).toBeNull();
    }
  });

  it('gives any viewer a picture, the main one and the one watching among them, and takes it off (step 96w)', () => {
    const doc = household(zed(), { id: 'gone', kind: 'x' });
    expect(apply(doc, { op: 'avatar', id: MAIN_VIEWER, avatar: 0 })).toEqual([{ ...doc.viewers[0], avatar: 0 }, zed(), doc.viewers[2]]);
    const owl = apply(doc, { op: 'avatar', id: 'zed', avatar: 1 }, 'zed')!;
    expect(owl).toEqual([doc.viewers[0], zed({ avatar: 1 }), doc.viewers[2]]);
    // (The stored entry is left alone: the change is on a copy.)
    expect(doc.viewers[1]).toEqual(zed());
    const with1 = household(zed({ avatar: 1 }));
    expect(apply(with1, { op: 'avatar', id: 'zed', avatar: 31 })![1]).toEqual(zed({ avatar: 31 }));
    const off = apply(with1, { op: 'avatar', id: 'zed', avatar: null })![1]!;
    expect(off).toEqual(zed());
    expect('avatar' in off).toBe(false);
    // The same one again, none again, one that isn't one, and a viewer viewersOf doesn't read change nothing.
    expect(apply(with1, { op: 'avatar', id: 'zed', avatar: 1 })).toBeNull();
    expect(apply(doc, { op: 'avatar', id: 'zed', avatar: null })).toBeNull();
    for (const avatar of [-1, VIEWER_AVATARS, 0.5]) expect(apply(with1, { op: 'avatar', id: 'zed', avatar })).toBeNull();
    for (const id of ['gone', 'nobody']) expect(apply(doc, { op: 'avatar', id, avatar: 4 })).toBeNull();
  });

  it('removes viewers 2 to 5 with everything of their own, never the main one or the one watching', () => {
    const doc = household({ id: 'gone', kind: 'x' }, zed(), kid());
    expect(apply(doc, { op: 'remove', id: 'zed' })).toEqual([doc.viewers[0], doc.viewers[1], kid()]);
    expect(apply(doc, { op: 'remove', id: 'kid' }, 'zed')).toEqual([doc.viewers[0], doc.viewers[1], zed()]);
    for (const id of [MAIN_VIEWER, 'gone', 'nobody']) expect(apply(doc, { op: 'remove', id })).toBeNull();
    // (The main viewer never goes, also while another viewer watches.)
    expect(apply(doc, { op: 'remove', id: MAIN_VIEWER }, 'zed')).toBeNull();
    expect(apply(doc, { op: 'remove', id: 'zed' }, 'zed')).toBeNull();
    expect(apply(doc, { op: 'remove', id: 'kid' }, 'kid')).toBeNull();
  });

  it('makes a kids viewer only while a PIN is set, with an empty allow-list, and an adult again without one', () => {
    const doc = { ...household(zed(), kid()), ...PIN } as ProfileDoc;
    expect(apply(doc, { op: 'kind', id: 'zed', kind: 'kids' })).toEqual([doc.viewers[0], zed({ kind: 'kids', kids: { lists: [], groups: [] } }), kid()]);
    expect(apply(household(zed()), { op: 'kind', id: 'zed', kind: 'kids' })).toBeNull();
    // (An allow-list an adult's entry carries, as from another version, never becomes the new kids viewer's.)
    const stray = { ...household(zed({ kids: { lists: ['l9'], groups: [] } }), kid()), ...PIN } as ProfileDoc;
    expect(apply(stray, { op: 'kind', id: 'zed', kind: 'kids' })![1]!.kids).toEqual({ lists: [], groups: [] });
    const adult = apply(doc, { op: 'kind', id: 'kid', kind: 'adult' })!;
    expect(adult[2]).toEqual({ ...viewer('kid', 3), kind: 'adult' });
    expect('kids' in adult[2]!).toBe(false);
    // (No PIN is needed to make a kids viewer an adult: no screen leaves kids that way but an adult's.)
    expect(apply(household(zed(), kid()), { op: 'kind', id: 'kid', kind: 'adult' })![2]!.kind).toBe('adult');
    expect(apply(doc, { op: 'kind', id: 'zed', kind: 'adult' })).toBeNull();
    expect(apply(doc, { op: 'kind', id: 'kid', kind: 'kids' })).toBeNull();
    expect(apply(doc, { op: 'kind', id: 'zed', kind: 'teen' as 'kids' })).toBeNull();
    expect(apply(doc, { op: 'kind', id: MAIN_VIEWER, kind: 'kids' })).toBeNull();
    expect(apply(doc, { op: 'kind', id: MAIN_VIEWER, kind: 'kids' }, 'zed')).toBeNull();
    expect(apply(doc, { op: 'kind', id: 'zed', kind: 'kids' }, 'zed')).toBeNull();
    expect(apply(doc, { op: 'kind', id: 'kid', kind: 'adult' }, 'kid')).toBeNull();
  });

  it("keeps a kids viewer's allow-list as viewersOf reads one, never an adult's, the main one's or the watching one's", () => {
    const doc = household(zed(), kid());
    const group = { src: 'tv', kind: 'live' as const, name: 'Cartoons' };
    const kids = { lists: ['l3', 'l3', '', 'l4'], groups: [group, { src: '', kind: 'live', name: 'x' }, { ...group, extra: 1 }] } as unknown as Viewer['kids'] & object;
    expect(apply(doc, { op: 'kids', id: 'kid', kids })![2]).toEqual(kid({ kids: { lists: ['l3', 'l4'], groups: [group, group] } }));
    expect(apply(doc, { op: 'kids', id: 'zed', kids })).toBeNull();
    expect(apply(doc, { op: 'kids', id: MAIN_VIEWER, kids })).toBeNull();
    expect(apply(doc, { op: 'kids', id: 'kid', kids }, 'kid')).toBeNull();
  });

  it('is never applied by applyProfileEdit (the sync and ingest workers carry it)', () => {
    expect(applyProfileEdit(household(zed()), { kind: 'viewer', change: { op: 'remove', id: 'zed' } })).toBeNull();
  });
});
