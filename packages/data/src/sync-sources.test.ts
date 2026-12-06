// Sync's `sources` section and the id map (RELAY step 80d2b, ADR-018 §A, §B and §F): a source's
// identity, `syncIds` (what keeps, makes and matches each household id), the login and link rule
// both ways, and what an apply removes. The properties over all seven sections are in
// sync-sections.test.ts.

import type { SyncDoc, SyncItem } from '@lablo/core/sync-merge';
import { describe, expect, it } from 'vitest';
import type { StoredGuide } from './epg-sources';
import type { FavouriteRef, ProfileDoc, StoredSource } from './profile';
import { emptyProfile } from './profile';
import type { SyncIdMakers, SyncIds } from './sync-sections';
import { applySection, representable, sectionValues, sourceIdentity, syncIds } from './sync-sections';
import { restoredIds } from './sync-sources';

const SA = 'SourceA_______________';
const SB = 'SourceB_______________';
const SC = 'SourceC_______________';
const SD = 'SourceD_______________';
const SE = 'SourceE_______________';
const GA = 'GuideA________________';
const GB = 'GuideB________________';

const X1: StoredSource = { id: 's1', type: 'xtream', name: 'Cedar', account: { base: 'http://panel.test:8080', username: 'u1', password: 'p1' }, added: 5 };
const M2: StoredSource = { id: 's2', type: 'm3u', name: 'Falcon', url: 'http://p.test/get.php?username=u2&password=p2', added: 6 };
const F3: StoredSource = { id: 's3', type: 'm3u-file', name: 'Oasis', added: 7 };
const B4: StoredSource = { id: 's4', type: 'xtream', name: 'Lumen', account: null, base: 'http://panel.test:8080', added: 8 };
const G1: StoredGuide = { id: 'g1', url: 'http://g.test/a.xml', offsetMinutes: 120 };
const G2: StoredGuide = { id: 'g2', url: null, origin: 'http://g.test' };
const G9: StoredGuide = { id: 'g9', url: 'http://epg.test/b.xml' };

/** s1 to s4 and g1, g2 have household ids; g9 has none. */
const IDS: SyncIds = { sources: { s1: SA, s2: SB, s3: SC, s4: SD }, lists: {}, guides: { g1: GA, g2: GB } };

function profile(more: Partial<ProfileDoc> = {}): ProfileDoc {
  return { ...emptyProfile(), ...more };
}

function doc(items: Record<string, Record<string, unknown>>, gone: string[] = []): SyncDoc {
  const out: Record<string, SyncItem> = {};
  for (const id of Object.keys(items)) out[id] = { t: 1, ...items[id] };
  for (const id of gone) out[id] = { t: 2, gone: true };
  return { v: 1, section: 'sources', rev: 1, pruned: 0, items: out, registers: {} };
}

/** Household ids from texts, readable in the tests; lists numbered. */
function makers(): SyncIdMakers {
  let n = 0;
  return {
    sourceSid: (identity) => 'sid.' + identity.replace(/[^A-Za-z0-9]+/g, '.'),
    guideSid: (link) => 'gid.' + link.replace(/[^A-Za-z0-9]+/g, '.'),
    listId: () => 'lid' + String((n += 1)),
  };
}

function fav(key: string): FavouriteRef {
  return { key, src: key.slice(2, key.indexOf(':', 2)), kind: 'live', normName: 'n', added: 1, missingSince: null };
}

describe('sourceIdentity', () => {
  it("is an Xtream source's server with its scheme and host in lower case, a newline and its user", () => {
    const panel = (base: string): StoredSource => ({ id: 's1', type: 'xtream', name: 'Cedar', account: { base, username: 'Ali', password: 'pw' }, added: 1 });
    expect(sourceIdentity(panel('HTTP://Panel.TEST:8080/Sub/Path'))).toBe('http://panel.test:8080/Sub/Path\nAli');
    expect(sourceIdentity(panel('http://Panel.TEST:8080'))).toBe('http://panel.test:8080\nAli');
  });

  it("is an M3U link's whole link, and a file's name after `file`", () => {
    expect(sourceIdentity({ id: 's2', type: 'm3u', name: 'Falcon', url: 'http://P.test/Get.php?u=A&p=B', added: 1 })).toBe('http://P.test/Get.php?u=A&p=B');
    expect(sourceIdentity(F3)).toBe('file\nOasis');
  });

  it('is null for a source without its login, or an empty link', () => {
    expect(sourceIdentity(B4)).toBeNull();
    expect(sourceIdentity({ id: 's5', type: 'm3u', name: 'Cedar', url: null, origin: 'http://p.test', added: 1 })).toBeNull();
    expect(sourceIdentity({ id: 's6', type: 'm3u', name: 'Cedar', url: '', added: 1 })).toBeNull();
  });
});

describe('syncIds', () => {
  it("gives new sources their identity's id, and keeps the id a source had through a changed link", () => {
    const moved: StoredSource = { ...M2, url: 'http://p.test/new.m3u' } as StoredSource;
    const ids = syncIds(profile({ sources: [X1, moved, F3] }), { sources: { s2: 'Old', s9: 'Gone' }, lists: {}, guides: {} }, makers());
    expect(ids.sources).toEqual({ s1: 'sid.http.panel.test.8080.u1', s2: 'Old', s3: 'sid.file.Oasis' });
  });

  it('never gives one household id twice: the id a source had comes first, then sources in order', () => {
    const twin: StoredSource = { ...X1, id: 's5' } as StoredSource;
    const ids = syncIds(profile({ sources: [X1, M2, twin] }), { sources: { s2: 'sid.http.panel.test.8080.u1' }, lists: {}, guides: {} }, makers());
    expect(ids.sources).toEqual({ s2: 'sid.http.panel.test.8080.u1' });
    expect(syncIds(profile({ sources: [X1, twin] }), null, makers()).sources).toEqual({ s1: 'sid.http.panel.test.8080.u1' });
  });

  it('matches a source without its login to the one household entry of its type, server and name', () => {
    const household = doc({
      [`s:${SA}`]: { type: 'xtream', name: 'Lumen', server: 'http://panel.test:8080' },
      [`s:${SB}`]: { type: 'xtream', name: 'Cedar', server: 'http://panel.test:8080' },
      [`s:${SC}`]: { type: 'm3u', name: 'Lumen', server: 'http://panel.test:8080' },
      [`s:${SD}`]: { type: 'xtream', name: 'Lumen', server: 'http://other.test' },
    });
    expect(syncIds(profile({ sources: [B4] }), null, makers(), { household }).sources).toEqual({ s4: SA });
  });

  it('matches none of two entries alike, unless another source here has one of them', () => {
    const alike = { type: 'xtream', name: 'Lumen', server: 'http://panel.test:8080' };
    const two = doc({ [`s:${SA}`]: alike, [`s:${SB}`]: alike });
    expect(syncIds(profile({ sources: [B4] }), null, makers(), { household: two }).sources).toEqual({});
    const taken = doc({ [`s:${SA}`]: alike, 's:sid.http.panel.test.8080.u1': alike });
    expect(syncIds(profile({ sources: [B4, X1] }), null, makers(), { household: taken }).sources).toEqual({ s1: 'sid.http.panel.test.8080.u1', s4: SA });
    expect(syncIds(profile({ sources: [B4] }), null, makers(), { household: doc({ [`s:${SA}`]: alike }, [`s:${SB}`]) }).sources).toEqual({ s4: SA });
  });

  it('never matches an empty server, and leaves a source without its login unmapped without the household', () => {
    const blank: StoredSource = { id: 's4', type: 'xtream', name: 'Lumen', account: null, base: '', added: 1 };
    expect(syncIds(profile({ sources: [blank] }), null, makers(), { household: doc({ [`s:${SA}`]: { type: 'xtream', name: 'Lumen', server: '' } }) }).sources).toEqual({});
    expect(syncIds(profile({ sources: [B4] }), null, makers()).sources).toEqual({});
  });

  it("keeps a guide's id, gives a linked one its link's, and matches one without its link by a unique origin", () => {
    const blank: StoredGuide = { id: 'g3', url: null, origin: '' };
    const household = doc({ [`u:${GA}`]: { origin: 'http://g.test' }, [`u:${GB}`]: { origin: 'http://epg.test' }, [`u:${SC}`]: { origin: '' } });
    const ids = syncIds(profile({ guides: [G1, G2, blank, G9] }), { sources: {}, lists: {}, guides: { g9: 'Kept' } }, makers(), { household });
    expect(ids.guides).toEqual({ g1: 'gid.http.g.test.a.xml', g2: GA, g9: 'Kept' });
    expect(syncIds(profile({ guides: [G2] }), null, makers(), { household: doc({ [`u:${GA}`]: { origin: 'http://g.test' }, [`u:${GB}`]: { origin: 'http://g.test' } }) }).guides).toEqual({});
  });

  it("keeps a list's lid, takes the one the merge joined it to unless another list here has it, and makes new ones", () => {
    const lists = [
      { id: 'l1', name: 'Kids', keys: [] },
      { id: 'l2', name: 'kids', keys: [] },
      { id: 'l3', name: 'News', keys: [] },
      { id: 'l4', name: 'Sport', keys: [] },
    ];
    const previous: SyncIds = { sources: {}, lists: { l1: 'A', l2: 'B', l4: 'D', l8: 'Gone' }, guides: {} };
    const ids = syncIds(profile({ favouriteLists: lists }), previous, makers(), { joined: { A: 'B', D: 'E' } });
    expect(ids.lists).toEqual({ l1: 'A', l2: 'B', l3: 'lid1', l4: 'E' });
  });

  it("does the same for each viewer's lists, keyed `<vid>/<local id>` and joined within its scope (step 81g3)", () => {
    const list = (id: string): { id: string; name: string | null; keys: string[] } => ({ id, name: null, keys: [] });
    const data = (ids: string[]): Record<string, unknown> => ({ favourites: [], progress: {}, shows: {}, channels: [], favouriteLists: ids.map(list) });
    const p = profile({
      favouriteLists: [list('l1'), list('l2')],
      viewers: [
        { id: 'main', name: null, colour: 0, kind: 'adult' },
        { id: 'v2', name: null, colour: 1, kind: 'adult', data: data(['l1', 'l2', 'l3']) },
        { id: 'v3', name: null, colour: 2, kind: 'kids', data: data(['l1']), kids: { lists: ['l1'], groups: [] } },
      ] as ProfileDoc['viewers'],
    });
    // v2's l1 and l2 joined at a first sync: l1 to a lid of its own scope, l2 to one its l3 has; a
    // join naming another scope's lid (or main's) is no join; the main viewer's `A` is never v2's.
    const previous: SyncIds = { sources: {}, lists: { l1: 'A', 'v2/l1': 'B', 'v2/l2': 'C', 'v2/l3': 'D', 'v3/l1': 'F', 'v9/l1': 'Gone' }, guides: {} };
    const joined = { A: 'M', 'v2/B': 'v2/E', 'v2/C': 'v2/D', 'v3/F': 'v2/G' };
    const ids = syncIds(p, previous, makers(), { joined });
    expect(ids.lists).toEqual({ l1: 'M', l2: 'lid1', 'v2/l1': 'E', 'v2/l2': 'C', 'v2/l3': 'D', 'v3/l1': 'F' });
    // A new viewer's lists get new lids, after the main viewer's.
    expect(syncIds(p, null, makers()).lists).toEqual({ l1: 'lid1', l2: 'lid2', 'v2/l1': 'lid3', 'v2/l2': 'lid4', 'v2/l3': 'lid5', 'v3/l1': 'lid6' });
  });
});

describe('restoredIds (step 80d3b2)', () => {
  const LISTS = { l1: 'ListA_________________', l2: 'ListB_________________', l3: 'ListC_________________' };
  const ALL: SyncIds = { ...IDS, lists: LISTS };
  const lists = (...names: (string | null)[]): ProfileDoc['favouriteLists'] => names.map((name, i) => ({ id: 'l' + (i + 1), name, keys: [] }));
  const P0 = profile({ sources: [X1, M2, F3, B4], guides: [G1, G2], favouriteLists: lists(null, 'Sports', 'Kids') });

  it('gives the map itself back when the restore holds the same sources, guides and lists under every id', () => {
    // A changed password, name or offset is still the same thing.
    const P1 = profile({
      sources: [{ ...X1, name: 'Renamed', account: { base: 'HTTP://PANEL.test:8080', username: 'u1', password: 'new' } }, M2, F3, B4],
      guides: [{ ...G1, offsetMinutes: 0 }, G2],
      favouriteLists: lists(null, 'Sports', 'Kids'),
    });
    // (B4 and G2 lack their login or link, so the map here leaves them out: see below.)
    const same: SyncIds = { ...ALL, sources: { s1: SA, s2: SB, s3: SC }, guides: { g1: GA } };
    expect(restoredIds(same, P0, P1)).toBe(same);
    expect(restoredIds(ALL, P0, P1)).toEqual(same);
  });

  it('drops an id whose source, guide or list is another one in the restore, or is gone from it', () => {
    const P1 = profile({
      // s1 is another account, s2 another link, s3 another file; s4 is gone.
      sources: [{ ...X1, account: { base: 'http://panel.test:8080', username: 'u9', password: 'p1' } }, { ...M2, url: 'http://p.test/other.m3u' }, { ...F3, name: 'Other' }],
      // g1 another link, g2 gone.
      guides: [{ ...G1, url: 'http://g.test/b.xml' }],
      // l2 renamed, l3 gone.
      favouriteLists: lists(null, 'Films'),
    });
    // (l9 is in neither profile.)
    expect(restoredIds({ ...ALL, lists: { ...LISTS, l9: 'ListD_________________' } }, P0, P1)).toEqual({ sources: {}, lists: { l1: LISTS.l1 }, guides: {} });
  });

  it("drops a source or guide without its login or link on either side (the next sync's syncIds matches it)", () => {
    const noLogin = { ...X1, account: null, base: 'http://panel.test:8080' } as StoredSource;
    const noLink: StoredGuide = { id: 'g1', url: null, origin: 'http://g.test' };
    const blank: StoredGuide = { id: 'g3', url: '' };
    const map: SyncIds = { ...ALL, guides: { ...ALL.guides, g3: 'GuideC________________' } };
    const before = profile({ ...P0, guides: [G1, G2, blank] });
    // s4 and g2 lack it on both sides, g3's link is empty; the lists and g1 stay.
    expect(restoredIds(map, before, profile({ ...before, sources: [noLogin, M2, F3, B4] }))).toEqual({ sources: { s2: SB, s3: SC }, lists: LISTS, guides: { g1: GA } });
    // One side lacking it is enough, either way round.
    expect(restoredIds(map, before, profile({ ...before, guides: [noLink, G2, blank] })).guides).toEqual({});
    expect(restoredIds(map, profile({ ...before, sources: [noLogin, M2, F3, B4] }), before).sources).toEqual({ s2: SB, s3: SC });
    expect(restoredIds(map, profile({ ...before, guides: [noLink, G2, blank] }), before).guides).toEqual({});
  });

  it('keeps a map that loses nothing as it is when another loses one', () => {
    const map: SyncIds = { sources: { s1: SA, s2: SB }, lists: { l1: LISTS.l1 }, guides: { g1: GA } };
    expect(restoredIds(map, P0, profile({ ...P0, sources: [M2, F3, B4] }))).toEqual({ ...map, sources: { s2: SB } });
    expect(restoredIds(map, P0, profile({ ...P0, guides: [] }))).toEqual({ ...map, guides: {} });
    expect(restoredIds(map, P0, profile({ ...P0, favouriteLists: [] }))).toEqual({ ...map, lists: {} });
  });

  it('drops every id when there was no profile before (emptyProfile)', () => {
    expect(restoredIds(ALL, emptyProfile(), P0)).toEqual({ sources: {}, lists: {}, guides: {} });
  });
});

describe('the sources section out of the profile', () => {
  const full = profile({ sources: [X1, M2, F3, B4], guides: [G1, G2, G9], epgOffsets: { 'u~g1': 30, 'u~g9': 60, 's1:xmltv': -30, 's9:tvg0': 90, '': 30 } });

  it('sends each mapped source and guide with its login or link, and each offset of a guide it maps', () => {
    expect(sectionValues(full, 'sources', IDS)).toEqual({
      items: {
        [`s:${SA}`]: { type: 'xtream', name: 'Cedar', server: 'http://panel.test:8080', user: 'u1', password: 'p1' },
        [`s:${SB}`]: { type: 'm3u', name: 'Falcon', server: 'http://p.test', url: 'http://p.test/get.php?username=u2&password=p2' },
        [`s:${SC}`]: { type: 'm3u-file', name: 'Oasis' },
        [`s:${SD}`]: { type: 'xtream', name: 'Lumen', server: 'http://panel.test:8080' },
        [`u:${GA}`]: { origin: 'http://g.test', url: 'http://g.test/a.xml', offsetMinutes: 120 },
        [`u:${GB}`]: { origin: 'http://g.test' },
        [`z:u~${GA}`]: { minutes: 30 },
        [`z:${SA}:xmltv`]: { minutes: -30 },
      },
      registers: {},
    });
  });

  it('keeps logins and links to a TV that keeps them: its server alone, or what the base has', () => {
    const off = { ...full, backupLogins: false as const };
    const values = sectionValues(off, 'sources', IDS);
    expect(values.items[`s:${SA}`]).toEqual({ type: 'xtream', name: 'Cedar', server: 'http://panel.test:8080' });
    expect(values.items[`s:${SB}`]).toEqual({ type: 'm3u', name: 'Falcon', server: 'http://p.test' });
    expect(values.items[`u:${GA}`]).toEqual({ origin: 'http://g.test', offsetMinutes: 120 });
    const base = doc(
      {
        [`s:${SA}`]: { type: 'xtream', name: 'Old', server: 'http://new.test', user: 'u1', password: 'theirs' },
        [`u:${GA}`]: { origin: 'http://h.test', url: 'http://h.test/a.xml' },
        [`s:${SD}`]: { type: 'xtream', name: 'Lumen', server: 'http://moved.test', user: 'u4', password: 'p4' },
      },
      [`s:${SB}`],
    );
    const kept = sectionValues(off, 'sources', IDS, base);
    expect(kept.items[`s:${SA}`]).toEqual({ type: 'xtream', name: 'Cedar', server: 'http://new.test', user: 'u1', password: 'theirs' });
    expect(kept.items[`s:${SB}`]).toEqual({ type: 'm3u', name: 'Falcon', server: 'http://p.test' });
    expect(kept.items[`u:${GA}`]).toEqual({ origin: 'http://h.test', url: 'http://h.test/a.xml', offsetMinutes: 120 });
    // A source without its login sends its own server, whatever the base has.
    expect(kept.items[`s:${SD}`]).toEqual({ type: 'xtream', name: 'Lumen', server: 'http://panel.test:8080' });
  });

  it('sends one entry for a household id two sources claim: the first one that has it', () => {
    const twice: SyncIds = { ...IDS, sources: { s1: SA, s5: SA } };
    const values = sectionValues(profile({ sources: [X1, { ...F3, id: 's5' } as StoredSource] }), 'sources', twice);
    expect(Object.keys(values.items)).toEqual([`s:${SA}`]);
    expect(values.items[`s:${SA}`]?.name).toBe('Cedar');
  });

  it("holds only the household's sources, guides and offsets it maps", () => {
    expect(representable('sources', `s:${SA}`, IDS)).toBe(true);
    expect(representable('sources', `s:${SB}x`, IDS)).toBe(false);
    expect(representable('sources', `u:${GB}`, IDS)).toBe(true);
    expect(representable('sources', 'u:GuideC', IDS)).toBe(false);
    expect(representable('sources', `z:u~${GA}`, IDS)).toBe(true);
    expect(representable('sources', `z:${SB}:tvg0`, IDS)).toBe(true);
    expect(representable('sources', 'z:u~GuideC', IDS)).toBe(false);
    expect(representable('sources', 'z:', IDS)).toBe(false);
    expect(representable('sources', `f:x:${SA}:live:1`, IDS)).toBe(false);
  });
});

describe('the sources section into the profile', () => {
  const entry = (more: Record<string, unknown>): Record<string, unknown> => ({ type: 'xtream', name: 'Cedar', server: 'http://panel.test:8080', ...more });

  it("takes the household's names, logins and links on a TV that sends its own", () => {
    const p = profile({ sources: [X1, M2, F3] });
    const next = applySection(
      p,
      'sources',
      doc({
        [`s:${SA}`]: entry({ name: 'Cedar 2', server: 'http://moved.test', user: 'u1', password: 'new' }),
        [`s:${SB}`]: { type: 'm3u', name: 'Falcon 2', server: 'http://p.test', url: 'http://p.test/new.m3u' },
        [`s:${SC}`]: { type: 'm3u-file', name: 'Oasis 2' },
      }),
      IDS,
    ).profile;
    expect(next.sources).toEqual([
      { id: 's1', type: 'xtream', name: 'Cedar 2', account: { base: 'http://moved.test', username: 'u1', password: 'new' }, added: 5 },
      { id: 's2', type: 'm3u', name: 'Falcon 2', url: 'http://p.test/new.m3u', added: 6 },
      { id: 's3', type: 'm3u-file', name: 'Oasis 2', added: 7 },
    ]);
  });

  it('keeps its own login on a TV that keeps them, and takes one only where it has none', () => {
    const bare5: StoredSource = { id: 's5', type: 'm3u', name: 'Cedar', url: null, origin: 'http://p.test', added: 9 };
    const p = profile({ sources: [X1, M2, B4, bare5], backupLogins: false });
    const ids: SyncIds = { ...IDS, sources: { ...IDS.sources, s5: SE } };
    const next = applySection(
      p,
      'sources',
      doc({
        [`s:${SA}`]: entry({ name: 'Cedar 2', user: 'u1', password: 'new' }),
        [`s:${SB}`]: { type: 'm3u', name: 'Falcon 2', server: 'http://p.test', url: 'http://p.test/new.m3u' },
        [`s:${SD}`]: entry({ name: 'Lumen', user: 'u4', password: 'p4' }),
        [`s:${SE}`]: { type: 'm3u', name: 'Cedar', server: 'http://p.test', url: 'http://p.test/c.m3u' },
      }),
      ids,
    ).profile;
    expect(next.sources).toEqual([
      { ...X1, name: 'Cedar 2' },
      { ...M2, name: 'Falcon 2' },
      { id: 's4', type: 'xtream', name: 'Lumen', account: { base: 'http://panel.test:8080', username: 'u4', password: 'p4' }, added: 8 },
      { id: 's5', type: 'm3u', name: 'Cedar', url: 'http://p.test/c.m3u', added: 9 },
    ]);
  });

  it("moves a source without its login to the household's server while neither has the login", () => {
    const bare5: StoredSource = { id: 's5', type: 'm3u', name: 'Cedar', url: null, origin: 'http://p.test', added: 9 };
    const ids: SyncIds = { ...IDS, sources: { ...IDS.sources, s5: SE } };
    const next = applySection(
      profile({ sources: [B4, bare5] }),
      'sources',
      doc({ [`s:${SD}`]: entry({ name: 'Lumen' }), [`s:${SE}`]: { type: 'm3u', name: 'Cedar', server: 'http://q.test' } }),
      ids,
    ).profile;
    expect(next.sources).toEqual([
      { ...B4, base: 'http://panel.test:8080' },
      { ...bare5, origin: 'http://q.test' },
    ]);
    const moved = applySection(profile({ sources: [B4] }), 'sources', doc({ [`s:${SD}`]: { type: 'xtream', name: 'Lumen', server: 'http://far.test' } }), IDS).profile;
    expect(moved.sources).toEqual([{ ...B4, base: 'http://far.test' }]);
  });

  it('takes no entry of another type, and no half login or empty link', () => {
    const p = profile({ sources: [X1, M2] });
    const next = applySection(
      p,
      'sources',
      doc({
        [`s:${SA}`]: { type: 'm3u', name: 'Other', server: 'http://p.test', url: 'http://p.test/x.m3u' },
        [`s:${SB}`]: { type: 'm3u', name: 'Falcon', server: 'http://p.test', url: '' },
      }),
      IDS,
    ).profile;
    expect(next.sources).toEqual([X1, M2]);
    const half = applySection(profile({ sources: [X1] }), 'sources', doc({ [`s:${SA}`]: entry({ user: 'u1' }) }), IDS).profile;
    expect(half.sources).toEqual([X1]);
  });

  it("updates only the first source that has a household id two claim", () => {
    const twice: SyncIds = { ...IDS, sources: { s1: SA, s5: SA } };
    const twin: StoredSource = { ...X1, id: 's5', name: 'Twin' } as StoredSource;
    const next = applySection(profile({ sources: [X1, twin] }), 'sources', doc({ [`s:${SA}`]: entry({ name: 'Renamed', user: 'u1', password: 'p1' }) }), twice);
    expect(next.profile.sources.map((s) => s.name)).toEqual(['Renamed', 'Twin']);
  });

  it("takes a guide's link and zone as a source's login, and drops a zone that isn't whole minutes within a day", () => {
    const p = profile({ guides: [G1, G2, G9] });
    const on = applySection(p, 'sources', doc({ [`u:${GA}`]: { origin: 'http://h.test', url: 'http://h.test/a.xml', offsetMinutes: -60 }, [`u:${GB}`]: { origin: 'http://k.test' } }), IDS).profile;
    expect(on.guides).toEqual([{ id: 'g1', url: 'http://h.test/a.xml', offsetMinutes: -60 }, { id: 'g2', url: null, origin: 'http://k.test' }, G9]);
    const off = applySection({ ...p, backupLogins: false }, 'sources', doc({ [`u:${GA}`]: { origin: 'http://h.test', url: 'http://h.test/a.xml', offsetMinutes: 1.5 }, [`u:${GB}`]: { origin: 'http://k.test', url: 'http://k.test/b.xml', offsetMinutes: 1500 } }), IDS).profile;
    expect(off.guides).toEqual([{ id: 'g1', url: 'http://g.test/a.xml' }, { id: 'g2', url: 'http://k.test/b.xml' }, G9]);
  });

  it('removes a source the household removed, with everything that names it, and its ids', () => {
    const p = profile({
      sources: [X1, M2],
      guides: [{ id: 's1', url: 'http://panel.test:8080/xmltv.php' }, G1],
      favourites: [fav('x:s1:live:1'), fav('x:s2:live:2')],
      favouriteLists: [{ id: 'l1', name: null, keys: ['x:s1:live:1', 'x:s2:live:2'] }],
      epgOffsets: { 's1:xmltv': 30 },
    });
    const ids: SyncIds = { ...IDS, guides: { s1: SC, g1: GA } };
    const applied = applySection(p, 'sources', doc({ [`s:${SB}`]: { type: 'm3u', name: 'Falcon', server: 'http://p.test', url: M2.type === 'm3u' ? M2.url : '' }, [`u:${SC}`]: { origin: 'http://panel.test:8080' }, [`u:${GA}`]: { origin: 'http://g.test', url: 'http://g.test/a.xml', offsetMinutes: 120 } }, [`s:${SA}`]), ids);
    expect(applied.profile.sources).toEqual([M2]);
    expect(applied.profile.guides).toEqual([G1]);
    expect(applied.profile.favourites).toEqual([fav('x:s2:live:2')]);
    expect(applied.profile.favouriteLists).toEqual([{ id: 'l1', name: null, keys: ['x:s2:live:2'] }]);
    expect('epgOffsets' in applied.profile).toBe(false);
    expect(applied.ids).toEqual({ sources: { s2: SB }, lists: {}, guides: { g1: GA } });
  });

  it('removes a guide the household removed, with its offset and the channels mapped into it', () => {
    const p = profile({ guides: [G1, G9], epgOffsets: { 'u~g1': 30, 'u~g9': 60 }, epgOverrides: { 'x:s1:live:1': { epgSrc: 'u~g1', channel: 'a' }, 'x:s1:live:2': { epgSrc: 'u~g9', channel: 'b' } } });
    const applied = applySection(p, 'sources', doc({ [`z:u~${GA}`]: { minutes: 90 } }, [`u:${GA}`]), IDS);
    expect(applied.profile.guides).toEqual([G9]);
    expect(applied.profile.epgOffsets).toEqual({ 'u~g9': 60 });
    expect(applied.profile.epgOverrides).toEqual({ 'x:s1:live:2': { epgSrc: 'u~g9', channel: 'b' } });
    // g2 isn't in this profile, so its id goes too.
    expect(applied.ids.guides).toEqual({});
  });

  it("takes the household's offsets it can place, keeps its own it can't send, and drops what the household removed", () => {
    const p = profile({ sources: [X1, M2], guides: [G1, G2, G9], epgOffsets: { 'u~g1': 30, 'u~g9': 60, 's1:xmltv': -30, 's9:tvg0': 90 } });
    const next = applySection(
      p,
      'sources',
      doc({
        [`s:${SA}`]: entry({ user: 'u1', password: 'p1' }),
        [`s:${SB}`]: { type: 'm3u', name: 'Falcon', server: 'http://p.test', url: 'http://p.test/get.php?username=u2&password=p2' },
        [`u:${GA}`]: { origin: 'http://g.test', url: 'http://g.test/a.xml', offsetMinutes: 120 },
        [`u:${GB}`]: { origin: 'http://g.test' },
        [`z:u~${GB}`]: { minutes: 90 },
        [`z:${SB}:tvg0`]: { minutes: 0 },
        [`z:${SB}:tvg1`]: { minutes: 45 },
        [`z:${SB}:tvg2`]: { minutes: '30' },
        'z:': { minutes: 30 },
        'z:u~GuideC': { minutes: 30 },
      }),
      IDS,
    ).profile;
    expect(next.epgOffsets).toEqual({ 'u~g2': 90, 'u~g9': 60, 's9:tvg0': 90 });
  });

  it('keeps an empty offsets record where the profile had one, and adds none where it had none', () => {
    expect(applySection(profile({ epgOffsets: {} }), 'sources', doc({}), IDS).profile.epgOffsets).toEqual({});
    expect('epgOffsets' in applySection(profile(), 'sources', doc({}), IDS).profile).toBe(false);
    const all = profile({ guides: [G1], epgOffsets: { 'u~g1': 30 } });
    expect(applySection(all, 'sources', doc({ [`u:${GA}`]: { origin: 'http://g.test', url: 'http://g.test/a.xml', offsetMinutes: 120 } }), IDS).profile.epgOffsets).toEqual({});
  });
});
