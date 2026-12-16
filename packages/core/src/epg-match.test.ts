import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EpgOverride } from './epg-match';
import { EpgMatcher, MAX_CHANNEL_NAMES, MAX_DECLARED, EpgWantedSet, combineEpgMatches, epgMethodRank, epgWantedChannel, xmltvIdStem } from './epg-match';
import type { CatalogItem } from './model';
import { matchName, normalizeName } from './normalize';
import type { XmltvChannel } from './xmltv';

let serial = 0;
function liveItem(name: string, over: Partial<CatalogItem> = {}): CatalogItem {
  serial++;
  return {
    key: `m:tv:${serial.toString(36)}:0`,
    src: 'tv',
    kind: 'live',
    name,
    normName: normalizeName(name),
    group: 'News',
    url: `http://127.0.0.1/live/${serial}.ts`,
    logo: null,
    epgId: null,
    tvgName: null,
    matchName: matchName(name),
    chno: null,
    tvgShift: 0,
    catchup: null,
    radio: false,
    hints: null,
    ...over,
  };
}

const channel = (id: string, ...names: string[]): XmltvChannel => ({ type: 'channel', id, name: names[0] ?? id, names, icon: null });

function matcherFor(items: CatalogItem[], channels: XmltvChannel[], overrides: EpgOverride[] = [], epgSrc = 'g1'): EpgMatcher {
  const m = new EpgMatcher(epgSrc, EpgWantedSet.fromItems(items, overrides));
  for (const c of channels) m.addChannel(c);
  return m;
}

const byKey = (m: EpgMatcher): Record<string, string> => Object.fromEntries(m.matches().map((x) => [x.key, `${x.channel} ${x.method}${x.ambiguous ? ' ambiguous' : ''}`]));

describe('epgWantedChannel', () => {
  it('takes live items only, with both names, the Xtream flag, catch-up days and tvg-shift', () => {
    const m3u = liveItem('AR: LBO 1 HD', { epgId: ' lbo1.ae ', tvgName: 'LBO One', catchup: { mode: 'shift', days: 3, source: null }, tvgShift: -2 });
    const c = epgWantedChannel(m3u)!;
    expect(c).toEqual({
      key: m3u.key,
      name: 'AR: LBO 1 HD',
      epgId: 'lbo1.ae',
      xtream: false,
      names: ['ar lbo 1 hd', 'lbo one'],
      matchNames: ['lbo1', 'lboone'],
      catchupDays: 3,
      shiftHours: -2,
    });
    expect(epgWantedChannel(liveItem('X', { key: 'x:tv:live:7' }))!.xtream).toBe(true);
    expect(epgWantedChannel(liveItem('X', { epgId: '   ' }))!.epgId).toBeNull();
    expect(epgWantedChannel(liveItem('Movie', { kind: 'movie', matchName: null }))).toBeNull();
    // The same name and tvg-name collapse to one entry.
    expect(epgWantedChannel(liveItem('Lablo', { tvgName: 'LABLO' }))!.names).toEqual(['lablo']);
  });
});

describe('xmltvIdStem', () => {
  it('drops an @variant and a 2-3 letter country suffix, or gives null', () => {
    expect(xmltvIdStem('ORBOne.uk@HD')).toBe('ORBOne');
    expect(xmltvIdStem('ORBOne.uk')).toBe('ORBOne');
    expect(xmltvIdStem('lbo1.ae')).toBe('lbo1');
    expect(xmltvIdStem('Channel@SD')).toBe('Channel');
    expect(xmltvIdStem('epg1.lablo.test')).toBeNull();
    expect(xmltvIdStem('plain')).toBeNull();
    expect(xmltvIdStem('.uk')).toBeNull();
  });
});

describe('EpgMatcher: the cascade', () => {
  it('matches the id case-insensitively, as xtream-id for Xtream channels', () => {
    const a = liveItem('Lablo Kids', { epgId: 'Lablo.Kids' });
    const b = liveItem('Lablo Kids', { key: 'x:tv:live:5', epgId: 'LABLO.KIDS' });
    const m = matcherFor([a, b], [channel('lablo.kids', 'Something Else')]);
    expect(byKey(m)).toEqual({ [a.key]: 'lablo.kids id', [b.key]: 'lablo.kids xtream-id' });
  });

  it('matches the normalized display name, then the match name, then the id stem', () => {
    const byName = liveItem('Al Sahél  News', { epgId: 'nowhere' });
    const byTvgName = liveItem('Channel 9', { tvgName: 'قناة الأخبار' });
    const byMatch = liveItem('AR: LBO 1 HD');
    const byStem = liveItem('UK | ORB One FHD');
    const none = liveItem('Nothing Like It');
    const m = matcherFor(
      [byName, byTvgName, byMatch, byStem, none],
      [channel('aj', 'AL SAHEL NEWS'), channel('news.ar', 'قناه الاخبار'), channel('lbo', 'LBO1'), channel('ORBOne.uk@HD')],
    );
    expect(byKey(m)).toEqual({
      [byName.key]: 'aj name',
      [byTvgName.key]: 'news.ar name',
      [byMatch.key]: 'lbo match-name',
      [byStem.key]: 'ORBOne.uk@HD match-name',
    });
    expect(m.unmatched().map((c) => c.key)).toEqual([none.key]);
  });

  it('lets a stronger method win over an earlier channel, and frees the earlier one', () => {
    const a = liveItem('Lablo One', { epgId: 'z1' });
    const m = new EpgMatcher('g1', EpgWantedSet.fromItems([a]));
    m.addChannel(channel('first', 'Lablo One'));
    expect(m.isUsed('first')).toBe(true);
    m.addChannel(channel('z1', 'Different'));
    expect(byKey(m)).toEqual({ [a.key]: 'z1 id' });
    expect(m.isUsed('first')).toBe(false);
    expect(m.isUsed('z1')).toBe(true);
    expect(m.usedChannels().map((c) => c.id)).toEqual(['z1']);
    expect(m.stats()).toMatchObject({ declared: 2, used: 1, matched: 1, wanted: 1 });
  });

  it('keeps the first channel at the same level, flags name ties as ambiguous, never id ties', () => {
    const named = liveItem('Lablo One');
    const ided = liveItem('Other', { epgId: 'dup' });
    const m = matcherFor([named, ided], [channel('a', 'Lablo One'), channel('b', 'LABLO ONE'), channel('dup'), channel('DUP')]);
    expect(byKey(m)).toEqual({ [named.key]: 'a name ambiguous', [ided.key]: 'dup id' });
    expect(m.stats().ambiguous).toBe(1);
    // The same channel offering the same name twice is not a tie.
    const once = matcherFor([liveItem('Lablo One')], [channel('a', 'Lablo One', 'lablo one')]);
    expect(once.stats().ambiguous).toBe(0);
  });

  it('adds the names of a repeated channel id to the first declaration', () => {
    const a = liveItem('Second Name');
    const m = matcherFor([a], [channel('c1', 'First Name'), channel('c1', 'Second Name')]);
    expect(byKey(m)).toEqual({ [a.key]: 'c1 name' });
    expect(m.usedChannels()).toEqual([{ type: 'channel', id: 'c1', name: 'First Name', names: ['First Name', 'Second Name'], icon: null }]);
  });

  it('declares programme-only ids that match by id or override, nothing else', () => {
    const a = liveItem('A', { epgId: 'only.programmes' });
    const m = matcherFor([a], []);
    expect(m.declareById('nobody')).toBe(false);
    expect(m.isDeclared('nobody')).toBe(false);
    expect(m.declareById('ONLY.programmes')).toBe(true);
    expect(byKey(m)).toEqual({ [a.key]: 'ONLY.programmes id' });
    expect(m.declareById('ONLY.programmes')).toBe(true);
  });

  it('lists every declared channel, used or not, in declaration order (step 24d)', () => {
    const a = liveItem('Lablo One', { epgId: 'only.programmes' });
    const m = matcherFor([a], [channel('c2', 'Second'), channel('c1', 'First', 'Premier'), channel('c2', 'Deuxième'), channel('Lablo1', 'Lablo One')]);
    m.declareById('nobody');
    m.declareById('only.programmes');
    expect(m.declaredChannels()).toEqual([
      { type: 'channel', id: 'c2', name: 'Second', names: ['Second', 'Deuxième'], icon: null },
      { type: 'channel', id: 'c1', name: 'First', names: ['First', 'Premier'], icon: null },
      { type: 'channel', id: 'Lablo1', name: 'Lablo One', names: ['Lablo One'], icon: null },
      { type: 'channel', id: 'only.programmes', name: 'only.programmes', names: [], icon: null },
    ]);
    expect(m.usedChannels().map((c) => c.id)).toEqual(['only.programmes']);
  });

  it('reports catch-up days and tvg-shift of matched channels only', () => {
    const matched = liveItem('A', { epgId: 'a', catchup: { mode: null, days: 4, source: null }, tvgShift: -3 });
    const other = liveItem('B', { epgId: 'b', catchup: { mode: null, days: 7, source: null }, tvgShift: 5 });
    const m = matcherFor([matched, other], [channel('a')]);
    expect(m.maxCatchupDays()).toBe(4);
    expect(m.maxShiftHours()).toBe(3);
    expect(matcherFor([other], []).maxCatchupDays()).toBe(0);
  });
});

describe('EpgMatcher: overrides', () => {
  it('pins a channel to one XMLTV channel of one guide, and blocks it everywhere else', () => {
    const pinned = liveItem('Lablo One', { epgId: 'z1' });
    const free = liveItem('Lablo Two', { epgId: 'z2' });
    const overrides: EpgOverride[] = [{ key: pinned.key, epgSrc: 'g2', channel: 'Manual.Pick' }];
    const g1 = matcherFor([pinned, free], [channel('z1', 'Lablo One'), channel('z2')], overrides, 'g1');
    expect(byKey(g1)).toEqual({ [free.key]: 'z2 id' });
    expect(g1.stats().wanted).toBe(1);
    const g2 = matcherFor([pinned, free], [channel('z1', 'Lablo One'), channel('manual.pick', 'Whatever')], overrides, 'g2');
    expect(byKey(g2)).toEqual({ [pinned.key]: 'manual.pick override' });
    // Before the pinned channel is declared, nothing else may take it.
    const early = matcherFor([pinned], [channel('z1', 'Lablo One')], overrides, 'g2');
    expect(early.matches()).toEqual([]);
    expect(early.declareById('MANUAL.PICK')).toBe(true);
  });

  it('pins a channel to no EPG at all', () => {
    const off = liveItem('Lablo One', { epgId: 'z1' });
    const m = matcherFor([off], [channel('z1', 'Lablo One')], [{ key: off.key, epgSrc: 'g1', channel: null }]);
    expect(m.matches()).toEqual([]);
    expect(m.unmatched()).toEqual([]);
    expect(m.stats()).toMatchObject({ wanted: 0, matched: 0 });
  });

  it('ignores overrides for keys that are not in the wanted set', () => {
    const a = liveItem('A', { epgId: 'a' });
    const m = matcherFor([a], [channel('a')], [{ key: 'm:tv:gone:0', epgSrc: 'g1', channel: 'a' }]);
    expect(byKey(m)).toEqual({ [a.key]: 'a id' });
  });
});

describe('combineEpgMatches', () => {
  it('takes the stronger method first, then the guide listed first', () => {
    const one = { key: 'k1', channel: 'n1', method: 'name' as const, ambiguous: false };
    const result = combineEpgMatches([
      { epgSrc: 'first', matches: [one, { key: 'k2', channel: 'i2', method: 'id', ambiguous: false }] },
      {
        epgSrc: 'second',
        matches: [
          { key: 'k1', channel: 'i1', method: 'id', ambiguous: false },
          { key: 'k2', channel: 'x2', method: 'id', ambiguous: false },
          { key: 'k3', channel: 'm3', method: 'match-name', ambiguous: true },
        ],
      },
    ]);
    expect(Object.fromEntries([...result].map(([k, v]) => [k, `${v.epgSrc} ${v.channel} ${v.method}`]))).toEqual({
      k1: 'second i1 id',
      k2: 'first i2 id',
      k3: 'second m3 match-name',
    });
    expect(epgMethodRank('override')).toBeLessThan(epgMethodRank('id'));
    expect(epgMethodRank('xtream-id')).toBeLessThan(epgMethodRank('name'));
  });
});

describe('a guide of any size and repetition', () => {
  it('matches as the cascade says, however often a name or an id comes again', () => {
    const word = fc.constantFrom('News', 'news', 'News HD', 'Sport', 'Sport HD', 'sport.ae');
    const wantedArb = fc.array(fc.record({ name: word, epgId: fc.option(word, { nil: null }), xtream: fc.boolean() }), { minLength: 1, maxLength: 5 });
    const guideArb = fc.array(fc.record({ id: word, names: fc.array(word, { maxLength: 3 }) }), { maxLength: 8 });
    fc.assert(
      fc.property(wantedArb, guideArb, (wants, guide) => {
        const items = wants.map((w) => {
          const item = liveItem(w.name, { epgId: w.epgId });
          return w.xtream ? { ...item, key: item.key.replace('m:', 'x:') } : item;
        });
        const channels = guide.map((g) => channel(g.id, ...g.names));
        const expected: Record<string, string> = {};
        for (const item of items) {
          // Every offer in document order: [rank, channel].
          const offers: [number, string][] = [];
          const idRank = item.key.startsWith('x:') ? 2 : 1;
          for (const c of channels) {
            if (item.epgId !== null && c.id.toLowerCase() === item.epgId.toLowerCase()) offers.push([idRank, c.id]);
            for (const n of c.names) {
              if (normalizeName(n) === item.normName) offers.push([3, c.id]);
              if (matchName(n) === item.matchName) offers.push([4, c.id]);
            }
            const stem = xmltvIdStem(c.id);
            if (stem !== null && matchName(stem) === item.matchName) offers.push([4, c.id]);
          }
          if (offers.length === 0) continue;
          const rank = Math.min(...offers.map((o) => o[0]));
          const best = offers.filter((o) => o[0] === rank);
          expected[item.key] = `${best[0]![1]} ${['override', 'id', 'xtream-id', 'name', 'match-name'][rank]}${rank >= 3 && best.some((o) => o[1] !== best[0]![1]) ? ' ambiguous' : ''}`;
        }
        expect(byKey(matcherFor(items, channels))).toEqual(expected);
      }),
      { numRuns: 1_500 },
    );
  });

  it('takes a guide whose channels all have the one name the playlist has', () => {
    const items = Array.from({ length: 20_000 }, () => liveItem('Same', { epgId: 'same' }));
    const matcher = new EpgMatcher('g1', EpgWantedSet.fromItems(items));
    const from = performance.now();
    for (let i = 0; i < 20_000; i++) matcher.addChannel(channel(`c${i}`, 'Same'));
    expect(performance.now() - from).toBeLessThan(1_500);
    expect(matcher.matches()).toHaveLength(20_000);
    expect(matcher.matches()[19_999]).toMatchObject({ channel: 'c0', method: 'name', ambiguous: true });
  });

  it('keeps MAX_CHANNEL_NAMES names of a channel declared again and again', () => {
    const matcher = matcherFor([liveItem('Late Name')], Array.from({ length: 30 }, (_, i) => channel('one', `n${i}`, `o${i}`)));
    const [only] = matcher.declaredChannels();
    expect(only!.names).toHaveLength(MAX_CHANNEL_NAMES);
    expect(only!.names.slice(-2)).toEqual(['n7', 'o7']);
    // A name past them still matches.
    matcher.addChannel(channel('one', 'Late Name'));
    expect(matcher.matches()).toHaveLength(1);
  });

  it('declares channels while they fit MAX_DECLARED, by their count and by their text', () => {
    const bare = new EpgMatcher('g1', EpgWantedSet.fromItems([liveItem('Wanted', { epgId: 'wanted' })]));
    const most = Math.floor(MAX_DECLARED / (128 + 6 + 6));
    for (let i = 0; i < most + 10; i++) bare.addChannel(channel(String(100_000 + i)));
    expect(bare.declaredChannels()).toHaveLength(most);
    expect(bare.channelIndex(String(100_000 + most))).toBe(-1);
    const heavy = new EpgMatcher('g1', EpgWantedSet.fromItems([]));
    const icon = 'i'.repeat(4_000);
    const name = 'n'.repeat(250);
    for (let i = 0; i < 10_000; i++) heavy.addChannel({ type: 'channel', id: String(10_000 + i), name, names: [name], icon });
    expect(heavy.declaredChannels()).toHaveLength(Math.floor(MAX_DECLARED / (128 + 5 + 250 + 250 + 4_000)));
  });
});
