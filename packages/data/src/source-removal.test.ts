import { describe, expect, it } from 'vitest';
import type { LastChannel, ProfileDoc, SourceRecord } from './profile';
import { emptyProfile } from './profile';
import { keySource, removeSourceFromProfile, sourceFavouriteCount } from './source-removal';
import type { Viewer, ViewerData } from './viewers';
import { asViewer } from './viewers';

const source = (id: string): SourceRecord => ({ id, type: 'xtream', name: id.toUpperCase(), account: { base: 'http://panel.test', username: 'u', password: 'p' }, added: 7 });
const fav = (src: string, n: number): ProfileDoc['favourites'][number] => ({ key: `x:${src}:live:${n}`, src, kind: 'live', normName: `ch ${n}`, added: n, missingSince: null });
const last = (src: string, n: number): LastChannel =>
  ({ item: { key: `x:${src}:live:${n}`, src, kind: 'live', name: `Ch ${n}` }, number: n, category: { src, name: 'News' }, index: 0, started: n }) as unknown as LastChannel;
const pin = { epgSrc: 's2:xmltv', channel: 'abc' };
const watch = { positionMs: 5, lengthMs: 10, updated: 1 };
const choice = { audio: null, text: null, used: 1 };

/** Two sources; every part of the profile that can name a source names both. */
function full(): ProfileDoc {
  return {
    ...emptyProfile(),
    sources: [source('s1'), source('s2')],
    guides: [
      { id: 's1', url: 'http://g.test/s1.xml' },
      { id: 's2', url: 'http://g.test/s2.xml' },
      { id: 'g1', url: 'http://g.test/g1.xml' },
    ],
    favourites: [fav('s1', 1), fav('s2', 2), fav('s2', 3)],
    favouriteLists: [
      { id: 'a', name: null, keys: ['x:s1:live:1', 'x:s2:live:2'] },
      { id: 'b', name: 'Kids', keys: ['x:s2:live:3'] },
    ],
    hiddenGroups: [
      { src: 's1', name: 'News' },
      { src: 's2', name: 'Sport' },
    ],
    groupOrder: [{ src: 's2', name: 'Sport' }],
    channelEdits: [{ ...fav('s1', 1), kind: 'live', hidden: true }, { ...fav('s2', 2), kind: 'live', name: 'Two' }],
    parental: { salt: 'x', hash: 'y', groups: [{ src: 's2', kind: 'live', name: 'Adult', locked: true }, { src: 's1', kind: 'movie', name: 'Horror', locked: false }] },
    player: {
      last: last('s2', 2),
      containers: { s1: 'ts', s2: 'hls' },
      redirects: { s2: 'redirects' },
      tracks: { 'x:s1:movie:5': choice, 'x:s2:movie:6': choice },
      subtitleSize: 'm',
    },
    channels: [last('s2', 2), last('s1', 1)],
    progress: { 'x:s1:movie:5': watch, 'x:s2:movie:6': watch, 'x:s2:episode:90': watch },
    shows: { 'x:s2:series:8': { episode: 'x:s2:episode:90', watched: false, updated: 1 }, 'x:s1:series:9': { episode: 'x:s1:episode:91', watched: true, updated: 1 } },
    // What was watched (step 92c), by key.
    watched: [
      { key: 'x:s2:series:8', kind: 'series', updated: 3 },
      { key: 'x:s1:movie:5', kind: 'movie', updated: 2 },
      { key: 'm:s2:abc:0', kind: 'movie', updated: 1 },
    ],
    epgOffsets: { 's1:xmltv': 60, 's2:xmltv': 30, 's2:tvg1': -30, 'u~s2': 90, 'u~g1': 120 },
    epgOverrides: { 'x:s2:live:2': pin, 'x:s1:live:1': { epgSrc: 's2:xmltv', channel: 'q' }, 'x:s1:live:4': { epgSrc: 'u~g1', channel: 'z' }, 'x:s1:live:5': { epgSrc: '', channel: null } },
    reminders: [
      { key: 'x:s2:live:2', start: 100, end: 130, title: 'Two' },
      { key: 'x:s1:live:1', start: 110, end: 140, title: 'One' },
      { key: 'm:s2:abc:0', start: 120, end: 150, title: 'M3U' },
    ],
    // The skips (step 68e1): the channel's key, as the reminders.
    reminderSkips: [
      { key: 'x:s1:live:1', start: 200 },
      { key: 'm:s2:abc:0', start: 210 },
      { key: 'x:s2:live:2', start: 190 },
    ],
    // The followed texts (step 68d1) are no source's.
    follows: [{ text: 'Clock', remind: true }, { text: 'Bars' }],
    // Nor are the prayer settings (step 69e1).
    prayer: { city: { id: 292223, label: { en: 'Dubai, United Arab Emirates', ar: 'دبي، الإمارات' }, country: 'AE', latitude: 25.08, longitude: 55.31 }, method: 'dubai', adjust: { isha: 2 } },
    // Nor are the Hijri date's settings (step 69f2).
    hijri: { show: true, adjust: 1 },
    // Nor is the prayer feature's switch (step 69h).
    prayerOff: true,
    // Nor is the trial's warning shown (step 96h2).
    trialWarned: { ends: 5_000, bucket: 7 },
    // Nor are the tips shown (step 96i1).
    tipsShown: ['follow-after-reminder'],
  };
}

describe('keySource', () => {
  it('names the source of Xtream and M3U keys, nothing else', () => {
    expect(keySource('x:s2:live:5')).toBe('s2');
    expect(keySource('m:s10:abc:0')).toBe('s10');
    expect(keySource('s2:live:5')).toBeNull();
    expect(keySource('x:s2')).toBeNull();
    expect(keySource('')).toBeNull();
    expect(keySource('y:s2:live:5')).toBeNull();
  });
});

describe('removeSourceFromProfile (step 40f)', () => {
  it("takes the source and every place that names it, and keeps the other source's", () => {
    const removed = removeSourceFromProfile(full(), 's2')!;
    expect(removed.sources.map((s) => s.id)).toEqual(['s1']);
    expect(removed.guides.map((g) => g.id)).toEqual(['s1', 'g1']);
    expect(removed.favourites.map((f) => f.key)).toEqual(['x:s1:live:1']);
    expect(removed.favouriteLists).toEqual([
      { id: 'a', name: null, keys: ['x:s1:live:1'] },
      { id: 'b', name: 'Kids', keys: [] },
    ]);
    expect(removed.hiddenGroups).toEqual([{ src: 's1', name: 'News' }]);
    expect(removed.groupOrder).toBeUndefined();
    expect(removed.channelEdits!.map((e) => e.key)).toEqual(['x:s1:live:1']);
    expect(removed.parental).toEqual({ salt: 'x', hash: 'y', groups: [{ src: 's1', kind: 'movie', name: 'Horror', locked: false }] });
    expect(removed.player.last).toBeNull();
    expect(removed.player.containers).toEqual({ s1: 'ts' });
    expect(removed.player.redirects).toEqual({});
    expect(Object.keys(removed.player.tracks)).toEqual(['x:s1:movie:5']);
    expect(removed.player.subtitleSize).toBe('m');
    expect(removed.channels.map((c) => c.item.key)).toEqual(['x:s1:live:1']);
    expect(Object.keys(removed.progress)).toEqual(['x:s1:movie:5']);
    expect(Object.keys(removed.shows)).toEqual(['x:s1:series:9']);
    expect(removed.watched).toEqual([{ key: 'x:s1:movie:5', kind: 'movie', updated: 2 }]);
    expect(removed.epgOffsets).toEqual({ 's1:xmltv': 60, 'u~g1': 120 });
    expect(Object.keys(removed.epgOverrides!).sort()).toEqual(['x:s1:live:4', 'x:s1:live:5']);
    expect(removed.reminders).toEqual([{ key: 'x:s1:live:1', start: 110, end: 140, title: 'One' }]);
    expect(removed.reminderSkips).toEqual([{ key: 'x:s1:live:1', start: 200 }]);
    expect(removed.follows).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(removed.prayer).toEqual(full().prayer);
    expect(removed.hijri).toEqual({ show: true, adjust: 1 });
    expect(removed.prayerOff).toBe(true);
    expect(removed.trialWarned).toEqual({ ends: 5_000, bucket: 7 });
    expect(removed.tipsShown).toEqual(['follow-after-reminder']);
  });

  it('keeps the last channel when it is the other source’s, and the user’s own guides and offsets', () => {
    const removed = removeSourceFromProfile(full(), 's1')!;
    expect(removed.player.last!.item.key).toBe('x:s2:live:2');
    expect(removed.guides.map((g) => g.id)).toEqual(['s2', 'g1']);
    expect(removed.epgOffsets).toEqual({ 's2:xmltv': 30, 's2:tvg1': -30, 'u~s2': 90, 'u~g1': 120 });
    expect(Object.keys(removed.epgOverrides!)).toEqual(['x:s2:live:2']);
    expect(removed.reminders!.map((r) => r.key)).toEqual(['x:s2:live:2', 'm:s2:abc:0']);
    expect(removed.reminderSkips!.map((s) => s.key)).toEqual(['m:s2:abc:0', 'x:s2:live:2']);
  });

  it('is a source never in the profile: nothing changes, and the document is left alone', () => {
    const doc = full();
    const before = JSON.stringify(doc);
    expect(removeSourceFromProfile(doc, 's9')).toBeNull();
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('leaves a profile of one source with nothing optional behind, and does not touch the input', () => {
    const doc: ProfileDoc = { ...emptyProfile(), sources: [source('s1')], favourites: [fav('s1', 1)], hiddenGroups: [{ src: 's1', name: 'X' }], epgOffsets: { 's1:xmltv': 30 }, parental: { groups: [{ src: 's1', kind: 'live', name: 'A', locked: true }] }, reminders: [{ key: 'm:s1:abc:0', start: 1, end: 2, title: '' }], reminderSkips: [{ key: 'x:s1:live:3', start: 5 }], watched: [{ key: 'x:s1:movie:2', kind: 'movie', updated: 1 }] };
    const before = JSON.stringify(doc);
    const removed = removeSourceFromProfile(doc, 's1')!;
    expect(removed).toEqual({ ...emptyProfile() });
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('keeps the PIN when its last group lock goes', () => {
    const doc: ProfileDoc = { ...emptyProfile(), sources: [source('s1')], parental: { salt: 'a', hash: 'b', groups: [{ src: 's1', kind: 'live', name: 'A', locked: true }] } };
    expect(removeSourceFromProfile(doc, 's1')!.parental).toEqual({ salt: 'a', hash: 'b' });
  });

  it('a source id that is the start of another one’s (s1, s10) takes only its own', () => {
    const doc: ProfileDoc = {
      ...emptyProfile(),
      sources: [source('s1'), source('s10')],
      favourites: [fav('s1', 1), fav('s10', 2)],
      epgOffsets: { 's1:xmltv': 30, 's10:xmltv': 60 },
      progress: { 'x:s1:movie:1': watch, 'x:s10:movie:2': watch },
      player: { ...emptyProfile().player, containers: { s1: 'ts', s10: 'hls' } },
    reminders: [
      { key: 'x:s1:live:1', start: 1, end: 2, title: 'a' },
      { key: 'x:s10:live:1', start: 1, end: 2, title: 'b' },
    ],
      reminderSkips: [
        { key: 'x:s10:live:1', start: 3 },
        { key: 'x:s1:live:1', start: 3 },
      ],
    };
    const removed = removeSourceFromProfile(doc, 's1')!;
    expect(removed.favourites.map((f) => f.src)).toEqual(['s10']);
    expect(removed.epgOffsets).toEqual({ 's10:xmltv': 60 });
    expect(Object.keys(removed.progress)).toEqual(['x:s10:movie:2']);
    expect(removed.player.containers).toEqual({ s10: 'hls' });
    expect(removed.reminders).toEqual([{ key: 'x:s10:live:1', start: 1, end: 2, title: 'b' }]);
    expect(removed.reminderSkips).toEqual([{ key: 'x:s10:live:1', start: 3 }]);
  });
});

describe('removeSourceFromProfile: every viewer (step 81b1)', () => {
  /** A viewer's data naming both sources everywhere it can. */
  const data = (): ViewerData => ({
    favourites: [fav('s1', 1), fav('s2', 3)],
    favouriteLists: [{ id: 'k', name: 'Mine', keys: ['x:s2:live:3', 'x:s1:live:1'] }],
    progress: { 'x:s1:movie:5': watch, 'x:s2:movie:6': watch },
    shows: { 'x:s2:series:8': { episode: 'x:s2:episode:90', watched: false, updated: 1 }, 'x:s1:series:9': { episode: 'x:s1:episode:91', watched: true, updated: 1 } },
    channels: [last('s2', 2), last('s1', 1)],
    watched: [
      { key: 'x:s1:series:9', kind: 'series', updated: 2 },
      { key: 'x:s2:movie:6', kind: 'movie', updated: 1 },
    ],
    // Its player choices name no source: they stay.
    prefs: { subtitleSize: 'l', audioLang: 'ar' },
  });
  const kept: ViewerData = {
    favourites: [fav('s1', 1)],
    favouriteLists: [{ id: 'k', name: 'Mine', keys: ['x:s1:live:1'] }],
    progress: { 'x:s1:movie:5': watch },
    shows: { 'x:s1:series:9': { episode: 'x:s1:episode:91', watched: true, updated: 1 } },
    channels: [last('s1', 1)],
    watched: [{ key: 'x:s1:series:9', kind: 'series', updated: 2 }],
    prefs: { subtitleSize: 'l', audioLang: 'ar' },
  };
  const kidsGroups = [
    { src: 's2', kind: 'live' as const, name: 'Cartoons' },
    { src: 's1', kind: 'live' as const, name: 'Kids' },
  ];
  function withViewers(): ProfileDoc {
    return {
      ...full(),
      viewers: [
        { id: 'main', name: 'Hala', colour: 1, kind: 'adult' },
        { id: 'sara', name: 'Sara', colour: 2, kind: 'adult', data: data() },
        { id: 'kid', name: null, colour: 3, kind: 'kids', data: data(), kids: { lists: ['k'], groups: kidsGroups } },
        { id: 'empty', name: null, colour: 4, kind: 'adult' },
      ],
    };
  }

  it("takes the source out of every viewer's data and a kids viewer's groups, and keeps the rest", () => {
    const doc = withViewers();
    const removed = removeSourceFromProfile(doc, 's2')!;
    // The main viewer's own fields, as without viewers.
    expect(removed.favourites).toEqual([fav('s1', 1)]);
    expect(removed.viewers[0]).toBe(doc.viewers[0]);
    expect(removed.viewers[1]).toEqual({ id: 'sara', name: 'Sara', colour: 2, kind: 'adult', data: kept });
    expect(removed.viewers[2]).toEqual({ id: 'kid', name: null, colour: 3, kind: 'kids', data: kept, kids: { lists: ['k'], groups: [kidsGroups[1]] } });
    // A viewer with nothing of its own is left as stored (no `data` added).
    expect(removed.viewers[3]).toBe(doc.viewers[3]);
    // The input is left alone.
    expect(doc).toEqual(withViewers());
  });

  it("changes a viewer only for what names the source: a kids viewer's groups alone, or its data alone", () => {
    const doc = withViewers();
    const kid = doc.viewers[2]!;
    // Nothing of s2 in its data: only its groups change.
    const onlyGroups: Viewer = { ...kid, data: kept };
    // No group of s2: only its data change.
    const onlyData: Viewer = { ...kid, id: 'kid2', kids: { lists: [], groups: [kidsGroups[1]!] } };
    const removed = removeSourceFromProfile({ ...doc, viewers: [doc.viewers[0]!, onlyGroups, onlyData] }, 's2')!;
    expect(removed.viewers[1]).toEqual({ ...onlyGroups, kids: { lists: ['k'], groups: [kidsGroups[1]] } });
    expect(removed.viewers[2]).toEqual({ ...onlyData, data: kept });
  });

  it('finds the source in what a viewer watched alone, and leaves no field when none is left (step 92c)', () => {
    const doc = withViewers();
    const only: Viewer = { ...doc.viewers[1]!, data: { ...kept, watched: [{ key: 'x:s2:movie:6', kind: 'movie', updated: 1 }] } };
    const removed = removeSourceFromProfile({ ...doc, viewers: [doc.viewers[0]!, only] }, 's2')!;
    const { watched: _gone, ...rest } = kept;
    expect(removed.viewers[1]).toEqual({ ...only, data: rest });
    expect('watched' in removed.viewers[1]!.data!).toBe(false);
    // The main viewer's too.
    const main = removeSourceFromProfile({ ...emptyProfile(), sources: [source('s1'), source('s2')], watched: [{ key: 'm:s2:abc:0', kind: 'movie', updated: 1 }] }, 's2')!;
    expect('watched' in main).toBe(false);
  });

  it('keeps every viewer as stored when none holds the source', () => {
    const doc = withViewers();
    const removed = removeSourceFromProfile({ ...doc, sources: doc.sources.concat([source('s9')]) }, 's9')!;
    expect(removed.viewers).toBe(doc.viewers);
  });

  it("finds the source in a list's keys alone (a malformed list, its key in no pool)", () => {
    const doc = withViewers();
    const sara: Viewer = { ...doc.viewers[1]!, data: { ...kept, favouriteLists: [{ id: 'k', name: 'Mine', keys: ['x:s1:live:1'] }, { id: 'j', name: null, keys: ['x:s1:live:7', 'x:s2:live:9'] }] } };
    const removed = removeSourceFromProfile({ ...doc, viewers: [doc.viewers[0]!, sara] }, 's2')!;
    expect(removed.viewers[1]!.data).toEqual({
      ...kept,
      favouriteLists: [
        { id: 'k', name: 'Mine', keys: ['x:s1:live:1'] },
        { id: 'j', name: null, keys: ['x:s1:live:7'] },
      ],
    });
  });
});

describe('sourceFavouriteCount', () => {
  it('counts the pool’s items of the source, each once; none for no profile', () => {
    expect(sourceFavouriteCount(full(), 's2')).toBe(2);
    expect(sourceFavouriteCount(full(), 's1')).toBe(1);
    expect(sourceFavouriteCount(full(), 's9')).toBe(0);
    expect(sourceFavouriteCount(null, 's2')).toBe(0);
  });

  it("counts every viewer's, in the document as stored and in any viewer's view of it (step 81b1)", () => {
    const doc: ProfileDoc = {
      ...full(),
      viewers: [
        { id: 'main', name: null, colour: 0, kind: 'adult' },
        { id: 'sara', name: null, colour: 1, kind: 'adult', data: { favourites: [fav('s2', 3), fav('s2', 4), fav('s1', 1)], progress: {}, shows: {}, channels: [] } },
        { id: 'empty', name: null, colour: 2, kind: 'adult' },
      ],
    };
    expect(sourceFavouriteCount(doc, 's2')).toBe(4);
    expect(sourceFavouriteCount(doc, 's1')).toBe(2);
    expect(sourceFavouriteCount(asViewer(doc, 'sara'), 's2')).toBe(4);
    expect(sourceFavouriteCount(asViewer(doc, 'empty'), 's1')).toBe(2);
  });
});
