// Sync's `viewers` section (RELAY step 81g4, sync-viewers.ts): viewers 2 to 5 themselves as
// `v:<vid>` items, the main viewer's name and colour and the viewers' order as registers; a kids
// viewer's allow-list in household ids, with what this TV can't map kept from the base; an apply
// that takes the household's viewers and keeps each one's data on this TV.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ProfileDoc } from './profile';
import type { SyncIds } from './sync-sections';
import { LV3, LV9, SA, SB, SC, VIEWER_IDS, docOf, fav, profile, viewersArb } from './sync-test-support';
import { applyViewers, viewersValues } from './sync-viewers';
import type { Viewer, ViewerData } from './viewers';
import { MAX_VIEWERS, VIEWER_AVATARS, VIEWER_COLOURS, VIEWER_NAME_MAX, setAvatar, viewersOf } from './viewers';

const K1 = 'x:s1:live:1';
const LZ = 'ListZ_________________';
/** `VIEWER_IDS` with v3's `l2`. */
const IDS3: SyncIds = { ...VIEWER_IDS, lists: { ...VIEWER_IDS.lists, 'v3/l2': LV9 } };
const kidsData: ViewerData = { favourites: [], favouriteLists: [{ id: 'l1', name: 'K', keys: [] }, { id: 'l2', name: 'L', keys: [] }], progress: {}, shows: {}, channels: [] };
const saraData: ViewerData = { favourites: [fav(K1)], progress: {}, shows: {}, channels: [], prefs: { audioLang: 'fr' } };
const MAIN: Viewer = { id: 'main', name: 'Dad', colour: 3, kind: 'adult' };
const V3: Viewer = { id: 'v3', name: null, colour: 1, kind: 'kids', data: kidsData, kids: { lists: ['l2', 'l1'], groups: [{ src: 's2', kind: 'live', name: 'Kids' }, { src: 's1', kind: 'movie', name: 'Cartoons' }] } };
const V2: Viewer = { id: 'v2', name: 'Sara', colour: 2, kind: 'adult', data: saraData };
const mine = profile({ viewers: [MAIN, V3, V2] });
const viewersDoc = (items: Record<string, Record<string, unknown>>, registers: Record<string, unknown> = {}) => docOf('viewers', { items, registers });

describe('the viewers section: values (step 81g4)', () => {
  it("sends viewers 2 to 5 without their data or player choices, a kids viewer's allow-list in household ids, sorted; the main viewer's name and colour; the order", () => {
    expect(viewersValues(mine, IDS3)).toEqual({
      items: {
        'v:v3': { name: null, colour: 1, kind: 'kids', kids: { lists: [LV3, LV9], groups: [{ sid: SA, kind: 'movie', name: 'Cartoons' }, { sid: SB, kind: 'live', name: 'Kids' }] } },
        'v:v2': { name: 'Sara', colour: 2, kind: 'adult' },
      },
      registers: { main: { name: 'Dad', colour: 3 }, order: ['v3', 'v2'] },
    });
  });

  it('sends a picture only for a viewer that has one, the main one too (step 96w)', () => {
    const { items, registers } = viewersValues(profile({ viewers: [{ ...MAIN, avatar: 0 }, { ...V2, avatar: 15 }, V3] }), IDS3);
    expect(registers.main).toEqual({ name: 'Dad', colour: 3, avatar: 0 });
    expect(items['v:v2']).toEqual({ name: 'Sara', colour: 2, kind: 'adult', avatar: 15 });
    expect(Object.keys(items['v:v3']!).sort()).toEqual(['colour', 'kids', 'kind', 'name']);
    expect(Object.keys(viewersValues(mine, IDS3).registers.main as object)).toEqual(['name', 'colour']);
  });

  it('sends the main viewer alone as registers at their defaults, and no items', () => {
    expect(viewersValues(profile(), VIEWER_IDS)).toEqual({ items: {}, registers: { main: { name: null, colour: 0 }, order: [] } });
  });

  it("leaves out an allow-list's list or group this TV can't send yet (no household id)", () => {
    const kids = { ...V3, kids: { lists: ['l1', 'l7'], groups: [{ src: 's9', kind: 'live' as const, name: 'Far' }] } };
    expect(viewersValues(profile({ viewers: [MAIN, kids] }), IDS3).items['v:v3']?.kids).toEqual({ lists: [LV3], groups: [] });
  });

  it("keeps the base's allow-list entries this TV can't map, and drops the ones it maps and no longer allows", () => {
    // The base: v3's l1 and l2 (this TV maps both), a list of v3's this TV hasn't got (LZ);
    // a group of s1 (this TV's) and one of a source this TV lacks (SC).
    const base = viewersDoc({ 'v:v3': { name: null, colour: 1, kind: 'kids', kids: { lists: [LV3, LV9, LZ], groups: [{ sid: SA, kind: 'live', name: 'Old' }, { sid: SC, kind: 'live', name: 'Far' }] } } });
    const now = { ...V3, kids: { lists: ['l1'], groups: [] } };
    expect(viewersValues(profile({ viewers: [MAIN, now] }), IDS3, base).items['v:v3']?.kids).toEqual({ lists: [LV3, LZ], groups: [{ sid: SC, kind: 'live', name: 'Far' }] });
    // A base entry that is malformed, or gone, adds nothing.
    const odd = viewersDoc({ 'v:v3': { name: null, colour: 1, kind: 'kids', kids: { lists: [7, LZ], groups: [{ sid: SC }, 'x'] } } });
    expect(viewersValues(profile({ viewers: [MAIN, now] }), IDS3, odd).items['v:v3']?.kids).toEqual({ lists: [LV3, LZ], groups: [] });
    const gone = { ...base, items: { 'v:v3': { t: 2, gone: true as const } } };
    expect(viewersValues(profile({ viewers: [MAIN, now] }), IDS3, gone).items['v:v3']?.kids).toEqual({ lists: [LV3], groups: [] });
  });
});

describe('the viewers section: apply (step 81g4)', () => {
  it("takes the household's viewers in its order: a new one with no data, a known one keeping its data and choices, the main viewer's name and colour; one the household lacks goes", () => {
    const doc = viewersDoc(
      {
        'v:v4': { name: 'Omar', colour: 4, kind: 'adult' },
        'v:v3': { name: 'Kid', colour: 6, kind: 'kids', kids: { lists: [LV3], groups: [{ sid: SB, kind: 'live', name: 'Kids' }] } },
      },
      { main: { name: 'Mum', colour: 5 }, order: ['v4', 'v3'] },
    );
    expect(applyViewers(mine, doc, IDS3).viewers).toEqual([
      { id: 'main', name: 'Mum', colour: 5, kind: 'adult' },
      { id: 'v4', name: 'Omar', colour: 4, kind: 'adult' },
      { ...V3, name: 'Kid', colour: 6, kids: { lists: ['l1'], groups: [{ src: 's2', kind: 'live', name: 'Kids' }] } },
    ]);
    // The rest of the profile is this TV's.
    expect({ ...applyViewers(mine, doc, IDS3), viewers: undefined }).toEqual({ ...mine, viewers: undefined });
  });

  it("takes the household's pictures, and takes off one the household took off or that isn't one (step 96w)", () => {
    const item = (avatar?: unknown) => ({ name: 'Sara', colour: 2, kind: 'adult', ...(avatar === undefined ? {} : { avatar }) });
    const taken = (here: Partial<Viewer>, main: object, theirs: object) =>
      (applyViewers(profile({ viewers: [{ ...MAIN, ...here }, { ...V2, ...here }] }), viewersDoc({ 'v:v2': { ...item(), ...theirs } }, { main: { name: 'Dad', colour: 3, ...main }, order: ['v2'] }), IDS3).viewers ?? []).map((v) => ('avatar' in v ? v.avatar : 'none'));
    expect(taken({}, { avatar: 0 }, { avatar: 7 })).toEqual([0, 7]);
    expect(taken({ avatar: 3 }, { avatar: 5 }, { avatar: 15 })).toEqual([5, 15]);
    expect(taken({ avatar: 3 }, {}, {})).toEqual(['none', 'none']);
    expect(taken({ avatar: 3 }, { avatar: 32 }, { avatar: 'owl' })).toEqual(['none', 'none']);
  });

  it("keeps this TV's allow-list entries it can't send yet, and drops the household's it can't map", () => {
    const kids = { ...V3, kids: { lists: ['l1', 'l5'], groups: [{ src: 's3', kind: 'series' as const, name: 'New' }] } };
    const doc = viewersDoc({ 'v:v3': { name: null, colour: 1, kind: 'kids', kids: { lists: [LV9, LZ], groups: [{ sid: SA, kind: 'movie', name: 'Cartoons' }, { sid: SC, kind: 'live', name: 'Far' }] } } }, { order: ['v3'] });
    expect(applyViewers(profile({ viewers: [MAIN, kids] }), doc, IDS3).viewers?.[1]?.kids).toEqual({
      lists: ['l2', 'l5'],
      groups: [
        { src: 's1', kind: 'movie', name: 'Cartoons' },
        { src: 's3', kind: 'series', name: 'New' },
      ],
    });
  });

  it("follows a change of kind: an adult's allow-list goes, a new kids viewer's is the household's alone", () => {
    const doc = viewersDoc({ 'v:v3': { name: null, colour: 1, kind: 'adult', kids: { lists: [LV3], groups: [] } }, 'v:v2': { name: 'Sara', colour: 2, kind: 'kids', kids: { lists: [], groups: [{ sid: SA, kind: 'live', name: 'News' }] } } }, { order: ['v3', 'v2'] });
    const out = applyViewers(mine, doc, IDS3).viewers ?? [];
    expect(out[1]).toEqual({ id: 'v3', name: null, colour: 1, kind: 'adult', data: kidsData });
    expect(out[2]).toEqual({ ...V2, kind: 'kids', kids: { lists: [], groups: [{ src: 's1', kind: 'live', name: 'News' }] } });
  });

  it('reads what is not a viewer as nothing: a bad id or kind, a tombstone, a register of the wrong shape; and takes four at most', () => {
    const items: Record<string, Record<string, unknown>> = { 'v:BAD!': { name: 'x', colour: 1, kind: 'adult' }, 'v:v7': { name: 'x', colour: 1, kind: 'admin' } };
    for (const vid of ['a1', 'a2', 'a3', 'a4', 'a5']) items['v:' + vid] = { name: vid, colour: 99, kind: 'adult' };
    // v7 first in the order: only its kind keeps it out.
    const named = viewersDoc(items, { main: 'x', order: ['v7', 'a5', 'a4', 'a3', 'a2', 'a1'] });
    const doc = { ...named, items: { ...named.items, 'v:v2': { t: 1, gone: true as const } } };
    const out = applyViewers(mine, doc, IDS3).viewers ?? [];
    expect(out.map((v) => v.id)).toEqual(['main', 'a5', 'a4', 'a3', 'a2']);
    expect(out).toHaveLength(MAX_VIEWERS);
    expect(out[0]).toEqual({ id: 'main', name: null, colour: 0, kind: 'adult' });
    expect(out[1]).toEqual({ id: 'a5', name: 'a5', colour: 0, kind: 'adult' });
  });

  it("keeps a name to its limit and makes a stored main viewer that isn't one the main viewer", () => {
    const long = 'n'.repeat(VIEWER_NAME_MAX + 5);
    const doc = viewersDoc({ 'v:v2': { name: '  ' + long, colour: 2, kind: 'adult' } }, { main: { name: '   ', colour: VIEWER_COLOURS - 1 }, order: ['v2'] });
    const odd = { ...mine, viewers: ['main', V2] } as unknown as ProfileDoc;
    const out = applyViewers(odd, doc, IDS3).viewers ?? [];
    expect(out[0]).toEqual({ id: 'main', name: null, colour: VIEWER_COLOURS - 1, kind: 'adult' });
    expect(out[1]?.name).toBe(long.slice(0, VIEWER_NAME_MAX));
  });

  it('gives back the profile from its own values (a property)', () => {
    fc.assert(
      fc.property(viewersArb, (p) => {
        expect(applyViewers(p, docOf('viewers', viewersValues(p, VIEWER_IDS)), VIEWER_IDS)).toEqual(p);
      }),
    );
  });

  it("brings any household's viewers to a TV without them, names, colours, pictures, kinds and order kept (a property)", () => {
    const viewerArb = fc.record({ name: fc.option(fc.string({ minLength: 1, maxLength: VIEWER_NAME_MAX }).filter((s) => s.trim() === s && s !== ''), { nil: null }), colour: fc.nat(VIEWER_COLOURS - 1), avatar: fc.option(fc.nat(VIEWER_AVATARS - 1), { nil: undefined }), kids: fc.boolean() });
    fc.assert(
      fc.property(fc.uniqueArray(fc.stringMatching(/^[a-z0-9]{1,16}$/), { minLength: 0, maxLength: MAX_VIEWERS - 1 }).filter((ids) => ids.indexOf('main') === -1), fc.array(viewerArb, { minLength: MAX_VIEWERS - 1, maxLength: MAX_VIEWERS - 1 }), (ids, shapes) => {
        const viewers: Viewer[] = [{ id: 'main', name: 'Main', colour: 3, kind: 'adult' }];
        ids.forEach((id, i) => {
          const s = shapes[i] as (typeof shapes)[number];
          viewers.push(s.kids ? { id, name: s.name, colour: s.colour, kind: 'kids', kids: { lists: [], groups: [] } } : { id, name: s.name, colour: s.colour, kind: 'adult' });
        });
        viewers.forEach((v, i) => setAvatar(v, shapes[i]?.avatar));
        const theirs = profile({ viewers });
        const out = applyViewers(profile(), docOf('viewers', viewersValues(theirs, VIEWER_IDS)), VIEWER_IDS);
        expect(viewersOf(out)).toEqual(viewersOf(theirs));
        expect(viewersValues(out, VIEWER_IDS)).toEqual(viewersValues(theirs, VIEWER_IDS));
      }),
    );
  });
});
