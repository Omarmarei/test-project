// The guide scan's matches on live channels (RELAY step 68c): `QueryService.programmeMatches` maps
// what the extras worker found per guide channel to the live channels each feeds now (one guide
// per channel, as the grid's), in each channel's own time, without ended, gone or locked ones.

import type { CatalogItem, EpgMatchMethod, GuideMatch } from '@lablo/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StoredEpgMatch } from './epg-store';
import { beginEpgGeneration, commitEpgGeneration, putEpgChannels } from './epg-store';
import type { GuideScanFound } from './extras-service';
import { openDatabase } from './idb';
import { emptyProfile, saveProfile } from './profile';
import type { ProgrammeMatches } from './query-service';
import { PROGRAMME_MATCHES_MAX, QueryService } from './query-service';
import { favItem, freshFactory, ingest, item } from './test-support';

const MIN = 60_000;
/** 2026-11-29 12:00 UTC, in epoch minutes. */
const NOW = Date.UTC(2026, 10, 29, 12) / MIN;
const PIN = '4821';

/** Live channels of source `tv`: "News" 1-3, 5 and 6, "XXX Night" 4 (adult by its name: locked until unlocked). */
const TV: CatalogItem[] = [
  item('tv', 'live', 1, 'One', 'News'),
  item('tv', 'live', 2, 'One +1', 'News'),
  item('tv', 'live', 3, 'Three', 'News'),
  item('tv', 'live', 4, 'Night', 'XXX Night'),
  item('tv', 'live', 5, 'Five', 'News'),
  item('tv', 'live', 6, 'Six', 'News'),
];
const key = (n: number): string => TV[n - 1]!.key;
/** A key whose channel the catalog doesn't hold (gone at the last refresh). */
const GONE = item('tv', 'live', 99, 'Gone').key;

const match = (k: string, channel: string, method: EpgMatchMethod, shift = 0): StoredEpgMatch => ({ key: k, channel, method, ambiguous: false, shift });

/** Commits a generation of `epgSrc` with its match table (the scan's matches are given, so no bucket is needed). */
async function storeGuide(db: IDBDatabase, epgSrc: string, rank: number, matches: StoredEpgMatch[]): Promise<number> {
  const gen = await beginEpgGeneration(db, epgSrc, rank);
  await putEpgChannels(db, epgSrc, gen, { matches, channels: [], unmatched: [] });
  await commitEpgGeneration(db, epgSrc, gen, NOW * MIN, { rank });
  return gen;
}

/** A programme the scan found on guide channel `channel`, `start` and `end` in minutes from NOW. */
const found = (channel: string, start: number, end: number, title = `${channel} ${start}`): GuideMatch => ({ channel, start: NOW + start, end: NOW + end, title });
const scanned = (epgSrc: string, gen: number, matches: GuideMatch[], capped = false): GuideScanFound => ({ epgSrc, gen, matches, capped });

/** Each match as `<channel number> <start - NOW>..<end - NOW> <title>`. */
const shown = (answer: ProgrammeMatches): string[] => answer.matches.map((m) => `${TV.findIndex((x) => x.key === m.key) + 1} ${m.start - NOW}..${m.end - NOW} ${m.title}`);

let db: IDBDatabase;
let q: QueryService;
beforeEach(async () => {
  db = await openDatabase(freshFactory());
  await ingest(db, 'tv', TV, { chunkSize: 2 });
  // Guide `g`: a.tv feeds 1 and its +1 variant 2; b.tv feeds 3, 4 (locked) and a gone channel.
  // Guide `h` (listed second): its h.a matches 1 more weakly than g, and h.e feeds 5.
  await storeGuide(db, 'g', 0, [match(key(1), 'a.tv', 'id'), match(key(2), 'a.tv', 'id', 1), match(key(3), 'b.tv', 'id'), match(key(4), 'b.tv', 'id'), match(GONE, 'b.tv', 'id')]);
  await storeGuide(db, 'h', 1, [match(key(1), 'h.a', 'match-name'), match(key(5), 'h.e', 'id')]);
  q = new QueryService({ openDb: async () => db, now: () => NOW * MIN, random: (n) => new Uint8Array(n).fill(7) });
});
afterEach(() => {
  db.close();
});

describe('QueryService.programmeMatches', () => {
  it("gives each guide channel's matches on the live channels it feeds, in their own time, by start then channel", async () => {
    const [answer] = await q.programmeMatches({
      scans: [{ guides: [scanned('g', 1, [found('a.tv', 30, 60, 'News at noon'), found('b.tv', 0, 45, 'Talk')]), scanned('h', 1, [found('h.e', 10, 20, 'Short'), found('h.e', 30, 40, 'Same time')])] }],
    });
    // At 30, channel 1's key before channel 5's.
    expect(shown(answer!)).toEqual(['3 0..45 Talk', '5 10..20 Short', '1 30..60 News at noon', '5 30..40 Same time', '2 90..120 News at noon']);
    expect(answer!.capped).toBe(false);
    expect(answer!.matches[0]).toEqual({ key: key(3), start: NOW, end: NOW + 45, title: 'Talk' });
  });

  it('leaves out a programme that has ended on that channel: one ending now is past, one an hour later on the +1 is not', async () => {
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('a.tv', -60, 0, 'Morning'), found('a.tv', -59, 1, 'Late')])] }] });
    expect(shown(answer!)).toEqual(['1 -59..1 Late', '2 0..60 Morning', '2 1..61 Late']);
    // At another time.
    const [later] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('a.tv', -60, 0, 'Morning')])] }], at: (NOW + 60) * MIN });
    expect(later!.matches).toEqual([]);
  });

  it("gives a live channel only its own guide's programmes: another guide's channel that matches it more weakly gives nothing", async () => {
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('h', 1, [found('h.a', 0, 30), found('h.e', 0, 30)]), scanned('g', 1, [found('nobody.tv', 0, 30)])] }] });
    expect(shown(answer!)).toEqual(['5 0..30 h.e 0']);
  });

  it('leaves out a guide scanned in another generation than the one the channels are linked to now', async () => {
    await storeGuide(db, 'g', 0, [match(key(1), 'a.tv', 'id')]);
    await q.reload();
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('a.tv', 0, 30)], true), scanned('h', 1, [found('h.e', 0, 30)])] }] });
    expect(shown(answer!)).toEqual(['5 0..30 h.e 0']);
    // The left-out guide's cap doesn't count.
    expect(answer!.capped).toBe(false);
    const [now] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 2, [found('a.tv', 0, 30)])] }] });
    expect(shown(now!)).toEqual(['1 0..30 a.tv 0']);
  });

  it('leaves out a channel gone from the catalog, and a locked one until the session is unlocked', async () => {
    const ask = () => q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('b.tv', 0, 30)])] }] });
    expect(shown((await ask())[0]!)).toEqual(['3 0..30 b.tv 0']);
    expect(await q.setPin(PIN)).toBe(true);
    expect(await q.unlock(PIN)).toEqual({ result: 'ok', waitMs: 0 });
    expect(shown((await ask())[0]!)).toEqual(['3 0..30 b.tv 0', '4 0..30 b.tv 0']);
    await q.relock();
    // A channel the user locked.
    expect(await q.editProfile({ kind: 'channel', change: { op: 'lock', item: favItem(TV[2]!) } })).toBe(true);
    expect((await ask())[0]!.matches).toEqual([]);
  });

  it("gives a kids viewer only its allow-list's channels, whatever the session (step 81b2)", async () => {
    const favs = [TV[2]!, TV[3]!].map((x) => ({ ...favItem(x), missingSince: null }));
    const data = { favourites: favs, favouriteLists: [{ id: 'k', name: null, keys: [key(3), key(4)] }], progress: {}, shows: {}, channels: [] };
    const kid = { id: 'kid', name: null, colour: 1, kind: 'kids' as const, data, kids: { lists: ['k'], groups: [{ src: 'tv', kind: 'live' as const, name: 'XXX Night' }] } };
    await saveProfile(db, { ...emptyProfile(), viewers: [{ id: 'main', name: null, colour: 0, kind: 'adult' }, kid] });
    expect(await q.setPin(PIN)).toBe(true);
    expect(await q.unlock(PIN)).toEqual({ result: 'ok', waitMs: 0 });
    expect(await q.setViewer('kid')).toEqual({ result: 'ok', waitMs: 0 });
    expect(await q.unlock(PIN)).toEqual({ result: 'ok', waitMs: 0 });
    // Channel 3 from its list; 4 (adult) neither from its list nor its group; 1 and 2 from neither.
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('a.tv', 0, 30), found('b.tv', 0, 30)])] }] });
    expect(shown(answer!)).toEqual(['3 0..30 b.tv 0']);
  });

  it("shifts by the guide's offset too", async () => {
    expect(await q.editProfile({ kind: 'epgOffset', epgSrc: 'g', minutes: -30 })).toBe(true);
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('a.tv', 30, 60)])] }] });
    expect(shown(answer!)).toEqual(['1 0..30 a.tv 30', '2 60..90 a.tv 30']);
  });

  it('answers each scan of the call apart, in order', async () => {
    const answers = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, [found('b.tv', 0, 30, 'X')])] }, { guides: [] }, { guides: [scanned('h', 1, [found('h.e', 5, 30, 'Y')], true)] }] });
    expect(answers.map(shown)).toEqual([['3 0..30 X'], [], ['5 5..30 Y']]);
    expect(answers.map((a) => a.capped)).toEqual([false, false, true]);
    expect(await q.programmeMatches({ scans: [] })).toEqual([]);
  });

  it(`keeps the ${PROGRAMME_MATCHES_MAX} soonest, and says there were more`, async () => {
    const many: GuideMatch[] = [];
    // 1 and 2 share a.tv: two matches each.
    for (let i = PROGRAMME_MATCHES_MAX / 2; i >= 0; i--) many.push(found('a.tv', i, i + 1, `p${i}`));
    const [answer] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, many)] }] });
    expect(answer!.matches).toHaveLength(PROGRAMME_MATCHES_MAX);
    expect(answer!.capped).toBe(true);
    expect(shown(answer!).slice(0, 2)).toEqual(['1 0..1 p0', '1 1..2 p1']);
    const [exact] = await q.programmeMatches({ scans: [{ guides: [scanned('g', 1, many.slice(1))] }] });
    expect(exact!.matches).toHaveLength(PROGRAMME_MATCHES_MAX);
    expect(exact!.capped).toBe(false);
  });

  it('is served over RPC', async () => {
    const answer = await q.handlers().programmeMatches({ scans: [{ guides: [scanned('h', 1, [found('h.e', 0, 30)])] }] });
    expect(answer.map(shown)).toEqual([['5 0..30 h.e 0']]);
  });
});
