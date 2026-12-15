// Sync's test fixtures (imported by *.test.ts only; never by package code): the household ids,
// the profile helpers and the fast-check profiles that sync-sections.test.ts and
// sync-state.test.ts share (moved out of sync-sections.test.ts in RELAY step 80d3a).
import type { CatalogItem } from '@lablo/core';
import type { SyncDoc } from '@lablo/core/sync-merge';
import fc from 'fast-check';
import type { ChannelEdit } from './channel-edits';
import type { StoredGuide } from './epg-sources';
import type { PrayerDoc } from './prayer';
import type { FavouriteRef, LastChannel, ProfileDoc, StoredSource } from './profile';
import { emptyProfile } from './profile';
import type { SectionName, SectionValues, SyncIds } from './sync-sections';
import type { ViewerData, ViewerPrefs } from './viewers';

export const SA = 'SourceA_______________';
export const SB = 'SourceB_______________';
export const SC = 'SourceC_______________';
export const LA = 'ListA_________________';
export const LB = 'ListB_________________';
export const LC = 'ListC_________________';
export const GA = 'GuideA________________';
export const GB = 'GuideB________________';
export const GC = 'GuideC________________';

/** s1 and s2 have household ids; s3 (a source without its login, say) has none yet; so for g1, g2 and g9. */
export const IDS: SyncIds = { sources: { s1: SA, s2: SB }, lists: { l1: LA, l2: LB }, guides: { g1: GA, g2: GB } };

export function fav(key: string, more: Partial<FavouriteRef> = {}): FavouriteRef {
  const src = key.slice(2, key.indexOf(':', 2));
  return { key, src, kind: 'live', normName: 'name ' + key, added: 100, missingSince: null, ...more };
}

export function profile(more: Partial<ProfileDoc> = {}): ProfileDoc {
  return { ...emptyProfile(), ...more };
}

/** Values as a document: every entry stamped `t`. */
export function docOf(section: SectionName, values: SectionValues, t = 1, rev = 1): SyncDoc {
  const items: Record<string, { t: number; [field: string]: unknown }> = {};
  for (const id of Object.keys(values.items)) items[id] = { t, ...values.items[id] };
  const registers: Record<string, { t: number; value: unknown }> = {};
  for (const name of Object.keys(values.registers)) registers[name] = { t, value: values.registers[name] };
  return { v: 1, section, rev, pruned: 0, items, registers };
}

export function item(key: string): CatalogItem {
  const src = key.slice(2, key.indexOf(':', 2));
  return { key, src, kind: 'live', name: 'Ch ' + key, normName: 'ch', group: 'News', url: 'http://198.51.100.7/' + key, logo: null, epgId: null, tvgName: null, matchName: null, chno: null, tvgShift: 0, catchup: null, radio: false, hints: null };
}

export function channel(key: string, started: number, more: Partial<LastChannel> = {}): LastChannel {
  return { item: item(key), number: 7, category: { src: key.slice(2, key.indexOf(':', 2)), name: 'News' }, index: 3, started, ...more };
}

export function edit(key: string, more: Partial<ChannelEdit> = {}): ChannelEdit {
  return { ...fav(key), ...more };
}

export const MAKKAH: PrayerDoc = { city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 }, method: 'ummAlQura' };

export const SRCS = ['s1', 's2', 's3'];
export const keyArb = fc.tuple(fc.constantFrom(...SRCS), fc.constantFrom('x', 'm'), fc.nat(5)).map(([src, type, n]) => (type === 'x' ? `x:${src}:live:${n}` : `m:${src}:h${n}:0`));
export const favArb = fc.record({ group: fc.option(fc.constantFrom('News', 'Kids'), { nil: undefined }), epgId: fc.option(fc.option(fc.constantFrom('a.b'), { nil: null }), { nil: undefined }), added: fc.nat(9), missingSince: fc.option(fc.nat(9), { nil: null }) });
export const groupArb = fc.record({ src: fc.constantFrom(...SRCS), name: fc.constantFrom('News', 'Kids', 'A:b', '') });
export const groupKey = (g: { src: string; name: string }): string => g.src + '|' + g.name;
export const lineupArb = fc.record({
  edits: fc.uniqueArray(
    fc.record({
      key: keyArb,
      hidden: fc.boolean(),
      name: fc.option(fc.constantFrom('Cedar', 'Lumen'), { nil: undefined }),
      number: fc.option(fc.integer({ min: 1, max: 4 }), { nil: undefined }),
      locked: fc.boolean(),
      added: fc.nat(9),
      missingSince: fc.option(fc.nat(9), { nil: null }),
    }),
    { selector: (e) => e.key, maxLength: 5 },
  ),
  hidden: fc.uniqueArray(groupArb, { selector: groupKey, maxLength: 4 }),
  order: fc.uniqueArray(groupArb, { selector: groupKey, maxLength: 4 }),
  clean: fc.boolean(),
  pins: fc.uniqueArray(fc.record({ key: keyArb, guide: fc.constantFrom('', 'u~g1', 'u~g2', 'u~g9', 's1:xmltv', 's2:tvg0', 's3:xmltv') }), { selector: (p) => p.key, maxLength: 4 }),
  pinsField: fc.boolean(),
});
export const settingsArb = fc.record({
  follows: fc.uniqueArray(fc.record({ text: fc.constantFrom('Cedar FC', 'cedar fc', 'Falcon', 'Oasis Stars', 'Lumen'), remind: fc.boolean() }), { selector: (f) => f.text.toLowerCase(), maxLength: 4 }),
  method: fc.option(fc.constantFrom('ummAlQura' as const, 'mwl' as const), { nil: null }),
  show: fc.boolean(),
  adjust: fc.constantFrom(0, -1 as const, 1 as const),
  off: fc.boolean(),
});
export const parentalArb = fc.record({
  pin: fc.option(fc.constantFrom('salt1', 'salt2'), { nil: null }),
  adult: fc.boolean(),
  adults: fc.boolean(),
  groups: fc.uniqueArray(fc.record({ src: fc.constantFrom(...SRCS), kind: fc.constantFrom('live' as const, 'movie' as const, 'series' as const), name: fc.constantFrom('Adults', 'A:b', ''), locked: fc.boolean() }), {
    selector: (g) => [g.src, g.kind, g.name].join('|'),
    maxLength: 4,
  }),
});

export const sourceArb = fc.record({
  present: fc.boolean(),
  login: fc.boolean(),
  name: fc.constantFrom('Cedar', 'Falcon'),
  server: fc.constantFrom('http://panel.test:8080', 'http://p.test'),
  user: fc.constantFrom('u1', 'u2'),
  password: fc.constantFrom('p1', 'p2'),
  path: fc.constantFrom('a.m3u', 'b.m3u?x=1'),
});
export const guideArb = fc.record({
  present: fc.boolean(),
  link: fc.boolean(),
  host: fc.constantFrom('http://g.test', 'http://epg.test'),
  file: fc.constantFrom('a.xml', 'b.xml'),
  zone: fc.option(fc.constantFrom(0, 60, -120), { nil: undefined }),
});
export type SourceType = StoredSource['type'];
export const source = (id: string, type: SourceType, s: typeof sourceArb extends fc.Arbitrary<infer T> ? T : never): StoredSource => {
  if (type === 'm3u-file') return { id, type, name: s.name, added: 1 };
  if (type === 'xtream') return s.login ? { id, type, name: s.name, account: { base: s.server, username: s.user, password: s.password }, added: 1 } : { id, type, name: s.name, account: null, base: s.server, added: 1 };
  return s.login ? { id, type, name: s.name, url: s.server + '/' + s.path, added: 1 } : { id, type, name: s.name, url: null, origin: s.server, added: 1 };
};

/**
 * A profile as the app keeps one: lists hold pool items, the pool is what they hold, channels
 * newest first. A source's type is its household id's on every TV (`types`, by local id).
 */
export const profileFor = (types: Record<'s1' | 's2' | 's3', SourceType>): fc.Arbitrary<ProfileDoc> =>
  fc
  .record({
    sources: fc.tuple(sourceArb, sourceArb, sourceArb),
    guides: fc.tuple(guideArb, guideArb, guideArb),
    offsets: fc.uniqueArray(fc.record({ ref: fc.constantFrom('u~g1', 'u~g2', 'u~g9', 's1:xmltv', 's2:tvg0', 's3:xmltv'), minutes: fc.constantFrom(30, -60, 90) }), { selector: (o) => o.ref, maxLength: 4 }),
    offsetsField: fc.boolean(),
    off: fc.boolean(),
    keys: fc.uniqueArray(keyArb, { maxLength: 8 }),
    facts: fc.array(favArb, { minLength: 8, maxLength: 8 }),
    lists: fc.uniqueArray(fc.record({ id: fc.constantFrom('l1', 'l2', 'l9'), name: fc.constantFrom(null, 'Kids', 'kids'), pick: fc.array(fc.nat(7), { maxLength: 6 }) }), { selector: (l) => l.id, maxLength: 3 }),
    progress: fc.uniqueArray(fc.record({ key: keyArb, positionMs: fc.nat(99), lengthMs: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }), updated: fc.nat(99) }), { selector: (p) => p.key, maxLength: 5 }),
    shows: fc.uniqueArray(fc.record({ src: fc.constantFrom(...SRCS), n: fc.nat(3), epSrc: fc.constantFrom(...SRCS), watched: fc.boolean(), more: fc.option(fc.boolean(), { nil: undefined }), updated: fc.nat(99) }), { selector: (s) => s.src + s.n, maxLength: 4 }),
    channels: fc.uniqueArray(fc.record({ key: keyArb, started: fc.nat(50), list: fc.constantFrom(undefined, 'l1', 'l2'), cat: fc.boolean() }), { selector: (c) => c.key, maxLength: 6 }),
    watched: fc.uniqueArray(fc.record({ key: keyArb, kind: fc.constantFrom('movie' as const, 'series' as const), updated: fc.nat(99) }), { selector: (w) => w.key, maxLength: 5 }),
    lineup: lineupArb,
    settings: settingsArb,
    parental: parentalArb,
  })
  .map((g) => {
    const lists = g.lists.map((l) => {
      const keys: string[] = [];
      for (const i of l.pick) {
        const key = g.keys[i];
        if (key !== undefined && keys.indexOf(key) === -1) keys.push(key);
      }
      return { id: l.id, name: l.name, keys };
    });
    const held = (key: string): boolean => lists.some((l) => l.keys.indexOf(key) !== -1);
    const favourites = g.keys.filter(held).map((key) => {
      const f = g.facts[g.keys.indexOf(key)]!;
      const ref = fav(key, { added: f.added, missingSince: f.missingSince });
      if (f.group !== undefined) ref.group = f.group;
      if (f.epgId !== undefined) ref.epgId = f.epgId;
      return ref;
    });
    const progress: ProfileDoc['progress'] = {};
    for (const p of g.progress) progress[p.key] = { positionMs: p.positionMs, lengthMs: p.lengthMs, updated: p.updated };
    const shows: ProfileDoc['shows'] = {};
    for (const s of g.shows) {
      const show: ProfileDoc['shows'][string] = { episode: `x:${s.epSrc}:episode:${s.n}`, watched: s.watched, updated: s.updated };
      if (s.more !== undefined) show.more = s.more;
      shows[`x:${s.src}:series:${s.n}`] = show;
    }
    const channels = g.channels
      .map((c) => channel(c.key, c.started, { list: c.list, category: c.cat ? { src: c.key.slice(2, c.key.indexOf(':', 2)), name: 'News' } : null }))
      .map((c) => {
        if (c.list === undefined) delete c.list;
        return c;
      })
      .sort((a, b) => b.started - a.started || (a.item.key < b.item.key ? -1 : 1));
    const out = profile({ favourites, progress, shows, channels });
    if (lists.length > 0) out.favouriteLists = lists;
    // What was watched (step 92c): newest first, by key on an equal time (as an apply orders it).
    if (g.watched.length > 0) out.watched = g.watched.slice().sort((a, b) => b.updated - a.updated || (a.key < b.key ? -1 : 1));
    // lineup: each edit changes something, and no two hold one number.
    const taken: number[] = [];
    const channelEdits: ChannelEdit[] = [];
    for (const e of g.lineup.edits) {
      const ce = edit(e.key, { added: e.added, missingSince: e.missingSince });
      if (e.hidden) ce.hidden = true;
      if (e.name !== undefined) ce.name = e.name;
      if (e.number !== undefined && taken.indexOf(e.number) === -1) {
        ce.number = e.number;
        taken.push(e.number);
      }
      if (e.locked) ce.locked = true;
      if (ce.hidden || ce.name !== undefined || ce.number !== undefined || ce.locked) channelEdits.push(ce);
    }
    if (channelEdits.length > 0) out.channelEdits = channelEdits;
    if (g.lineup.hidden.length > 0) out.hiddenGroups = g.lineup.hidden;
    if (g.lineup.order.length > 0) out.groupOrder = g.lineup.order;
    if (g.lineup.clean) out.cleanNames = true;
    const pins: Record<string, { epgSrc: string; channel: string | null }> = {};
    for (const pin of g.lineup.pins) pins[pin.key] = { epgSrc: pin.guide, channel: pin.guide === '' ? null : 'ch.' + pin.key };
    if (g.lineup.pins.length > 0 || g.lineup.pinsField) out.epgOverrides = pins;
    // settings
    if (g.settings.follows.length > 0) out.follows = g.settings.follows.map((f) => (f.remind ? { text: f.text, remind: true as const } : { text: f.text }));
    if (g.settings.method !== null) out.prayer = { ...MAKKAH, method: g.settings.method };
    if (g.settings.show) out.hijri = { show: true };
    if (g.settings.adjust !== 0) out.hijri = { ...out.hijri, adjust: g.settings.adjust };
    if (g.settings.off) out.prayerOff = true;
    // parental
    const parental: NonNullable<ProfileDoc['parental']> = {};
    if (g.parental.pin !== null) {
      parental.salt = g.parental.pin;
      parental.hash = 'hash of ' + g.parental.pin;
    }
    if (!g.parental.adult) parental.adult = false;
    if (!g.parental.adults) parental.adults = false;
    if (g.parental.groups.length > 0) parental.groups = g.parental.groups;
    if (Object.keys(parental).length > 0) out.parental = parental;
    // sources
    const ids = ['s1', 's2', 's3'] as const;
    out.sources = [];
    g.sources.forEach((s, i) => {
      const id = ids[i]!;
      if (s.present) out.sources.push(source(id, types[id], s));
    });
    out.guides = [];
    g.guides.forEach((u, i) => {
      if (!u.present) return;
      const id = ['g1', 'g2', 'g9'][i]!;
      const guide: StoredGuide = u.link ? { id, url: u.host + '/' + id + u.file } : { id, url: null, origin: u.host };
      if (u.zone !== undefined) guide.offsetMinutes = u.zone;
      out.guides.push(guide);
    });
    const offsets: Record<string, number> = {};
    for (const o of g.offsets) offsets[o.ref] = o.minutes;
    if (g.offsets.length > 0 || g.offsetsField) out.epgOffsets = offsets;
    if (g.off) out.backupLogins = false;
    return out;
  });
export const profileArb = profileFor({ s1: 'xtream', s2: 'm3u', s3: 'm3u-file' });
/** Another TV's profile: its s1 is this TV's s2 (`OTHER`), its s3 this TV's s1. */
export const otherArb = profileFor({ s1: 'm3u', s2: 'm3u-file', s3: 'xtream' });
/**
 * `sources` first: it removes what the household removed, and its ids name only what the profile
 * has; then `viewers` (step 81g4), so a viewer exists to take its items.
 */
export const SECTIONS: SectionName[] = ['sources', 'viewers', 'fav', 'lineup', 'watch', 'recent', 'settings', 'parental'];

/** Another TV's ids: its s1 is this TV's s2, its s2 a source this TV lacks, its s3 this TV's s1; so for lists and guides. */
export const OTHER: SyncIds = { sources: { s1: SB, s2: SC, s3: SA }, lists: { l1: LB, l2: LC, l9: LA }, guides: { g1: GB, g2: GC, g9: GA } };
/** A profile as another TV sends it: a channel played from a list keeps it only while the list is there. */
export const sent = (q: ProfileDoc): ProfileDoc => {
  const lists = (q.favouriteLists ?? []).map((l) => l.id);
  return { ...q, channels: q.channels.map((c) => (c.list === undefined || lists.indexOf(c.list) !== -1 ? c : { ...c, list: undefined })).map((c) => JSON.parse(JSON.stringify(c)) as LastChannel) };
};

// ---- viewers 2 to 5 (step 81g3) ----

/** v2's and v3's lists in the household: each viewer's local `l1`, which the main viewer has too. */
export const LV2 = 'ListV2________________';
export const LV3 = 'ListV3________________';
/** Another TV's v2 lists this TV lacks, and its v9's (a viewer this TV lacks). */
export const LV2B = 'ListV2B_______________';
export const LV2C = 'ListV2C_______________';
export const LV9 = 'ListV9________________';
/** `IDS` with v2's and v3's `l1` mapped (a viewer's list is `<vid>/<local id>`). */
export const VIEWER_IDS: SyncIds = { ...IDS, lists: { ...IDS.lists, 'v2/l1': LV2, 'v3/l1': LV3 } };
/** `OTHER` with its v2's lists (its `l9` is this TV's v2 `l1`; each has a lid, as the main viewer's do) and its v9's. */
export const OTHER_VIEWERS: SyncIds = { ...OTHER, lists: { ...OTHER.lists, 'v2/l1': LV2B, 'v2/l2': LV2C, 'v2/l9': LV2, 'v9/l1': LV9 } };

/** A profile's own fields (as another TV sends them, `sent`) as a viewer's data, with player choices that never sync. */
export function viewerData(p: ProfileDoc, prefs: ViewerPrefs = { audioLang: 'fr', captionColor: 'yellow' }): ViewerData {
  const q = sent(p);
  const data: ViewerData = { favourites: q.favourites, progress: q.progress, shows: q.shows, channels: q.channels, prefs };
  if (q.favouriteLists !== undefined) data.favouriteLists = q.favouriteLists;
  if (q.watched !== undefined) data.watched = q.watched;
  return data;
}

/** `main` with viewers after the main one: an adult `a`'s data, then a kids viewer `b`'s (its allow-list holds its `l1`). */
export function withViewers(main: ProfileDoc, a: [string, ViewerData], b: [string, ViewerData]): ProfileDoc {
  return {
    ...main,
    viewers: [
      { id: 'main', name: 'Main', colour: 3, kind: 'adult' },
      { id: a[0], name: 'Sara', colour: 2, kind: 'adult', data: a[1] },
      { id: b[0], name: null, colour: 1, kind: 'kids', data: b[1], kids: { lists: ['l1'], groups: [] } },
    ],
  };
}

/** This TV's profiles with v2 and v3 (`VIEWER_IDS`), each viewer's data another profile's. */
export const viewersArb = fc.tuple(profileArb, profileArb, profileArb).map(([p, a, b]) => withViewers(p, ['v2', viewerData(a)], ['v3', viewerData(b)]));
/** Another TV's, with v2 and v9 (`OTHER_VIEWERS`). */
export const otherViewersArb = fc.tuple(otherArb, otherArb, otherArb).map(([q, a, b]) => withViewers(sent(q), ['v2', viewerData(a, { audioLang: 'de' })], ['v9', viewerData(b, {})]));
