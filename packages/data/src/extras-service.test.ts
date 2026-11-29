import type { EpgBucket, EpgProgramme } from '@lablo/core';
import { buildEpgBucket } from '@lablo/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createExtrasClient } from './client';
import { GUIDE_SCAN_MAX } from '@lablo/core';
import { beginEpgGeneration, commitEpgGeneration, deleteEpgSource, putEpgBuckets } from './epg-store';
import type { GuideScanResult } from './extras-service';
import { ExtrasService, SCAN_CACHE_TEXTS, SCAN_SHIFT_MARGIN, SCAN_TEXTS_MAX } from './extras-service';
import { openDatabase } from './idb';
import type { RpcPort } from './rpc';
import { CancelError, CancelSource, serveRpc } from './rpc';
import { freshFactory } from './test-support';
import type { Clock } from './throttle';
import { BUSY_MAX_MS } from './throttle';

/**
 * The extras worker's service (RELAY steps 62b and 68c): the guide scan, its texts matched by
 * core's `scanGuide` over every guide's current generation, cached per text and generation.
 */

const D0 = 20394;
const DAY = 1440;
const MINUTE = 60_000;
/** A scan's time that keeps every programme of the fixtures (they start on day D0). */
const AT = D0 * DAY * MINUTE;

let factory: IDBFactory;
let db: IDBDatabase;
const ports: MessagePort[] = [];
beforeEach(async () => {
  factory = freshFactory();
  db = await openDatabase(factory);
});
afterEach(() => {
  db.close();
  for (const port of ports.splice(0)) port.close();
});

const prog = (start: number, title: string): EpgProgramme => ({ start, end: start + 30, title, sub: '', desc: `about ${title}`, category: '', episode: '', flags: 0 });
const bucket = (channel: string, day: number, titles: string[]): EpgBucket =>
  buildEpgBucket(
    channel,
    D0 + day,
    titles.map((t, i) => prog((D0 + day) * DAY + i * 30, t)),
    false,
  );

/** Stores and commits a generation of `epgSrc` holding `buckets`, at `committed` (default: the generation's number in seconds). */
async function guide(epgSrc: string, buckets: EpgBucket[], rank = 0, committed?: number): Promise<number> {
  const gen = await beginEpgGeneration(db, epgSrc, rank);
  await putEpgBuckets(db, epgSrc, gen, buckets);
  await commitEpgGeneration(db, epgSrc, gen, committed ?? gen * 1_000, { rank });
  return gen;
}

/** A clock whose sleeps take a real task but no real time: busy waits run fast, and the time they waited adds up. */
function quickClock(): Clock & { slept: number } {
  let t = 0;
  const clock = {
    slept: 0,
    now: () => t,
    sleep: (ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          t += ms;
          clock.slept += ms;
          resolve();
        }, 0);
      }),
  };
  return clock;
}

const service = (options: Partial<ConstructorParameters<typeof ExtrasService>[0]> = {}): ExtrasService => new ExtrasService({ openDb: () => openDatabase(factory), ...options });

describe('ExtrasService.scan', () => {
  /** Each text's matches as `epgSrc channel day+minute title`, guide by guide. */
  const shown = (result: GuideScanResult): string[][] => result.texts.map((t) => t.guides.flatMap((g) => g.matches.map((m) => `${g.epgSrc} ${m.channel} ${m.start - D0 * DAY} ${m.title}`)));

  it('answers each text with the programmes holding all its words, per guide in rank order, and what it read', async () => {
    await guide('g', [bucket('a', 0, ['Evening News', 'NEWS at Ten', 'Cartoons']), bucket('b', 1, ['نشرة الأخبار', 'أخبار المساء'])], 1);
    await guide('h', [bucket('z', 0, ['World News Tonight', 'Évening Newsroom'])], 0);
    const result = await service().scan({ texts: ['news', 'news EVENING', 'اخبار', 'zzz', ' , '], at: AT });
    expect(shown(result)).toEqual([
      ['h z 0 World News Tonight', 'h z 30 Évening Newsroom', 'g a 0 Evening News', 'g a 30 NEWS at Ten'],
      ['h z 30 Évening Newsroom', 'g a 0 Evening News'],
      ['g b 1440 نشرة الأخبار', 'g b 1470 أخبار المساء'],
      [],
      [],
    ]);
    expect(result.texts.map((t) => t.text)).toEqual(['news', 'news EVENING', 'اخبار', 'zzz', ' , ']);
    // Every text lists every guide read, in rank order, with its generation.
    expect(result.texts[3]!.guides).toEqual([
      { epgSrc: 'h', gen: 1, matches: [], capped: false },
      { epgSrc: 'g', gen: 1, matches: [], capped: false },
    ]);
    expect(result.texts[0]!.guides[0]!.matches[0]).toEqual({ channel: 'z', start: D0 * DAY, end: D0 * DAY + 30, title: 'World News Tonight' });
    expect({ programmes: result.programmes, buckets: result.buckets, restarts: result.restarts, cached: result.cached }).toEqual({ programmes: 7, buckets: 3, restarts: 0, cached: 0 });
  });

  it(`keeps programmes still to come on a channel shifted ${SCAN_SHIFT_MARGIN / 60} h: one ending at the scan's minute less that is left out`, async () => {
    // Programmes ending at D0's 00:30, 01:00 and 01:30.
    await guide('g', [bucket('a', 0, ['News 1', 'News 2', 'News 3'])]);
    const at = (D0 * DAY + 30 + SCAN_SHIFT_MARGIN) * MINUTE + 59_999;
    expect(shown(await service().scan({ texts: ['news'], at }))).toEqual([['g a 30 News 2', 'g a 60 News 3']]);
    // Without `at`, the service's clock.
    expect(shown(await service({ now: () => at + 30 * MINUTE }).scan({ texts: ['news'] }))).toEqual([['g a 60 News 3']]);
  });

  it(`refuses more than ${SCAN_TEXTS_MAX} texts`, async () => {
    const texts = Array.from({ length: SCAN_TEXTS_MAX + 1 }, (_, i) => `t${i}`);
    await expect(service().scan({ texts })).rejects.toThrow(RangeError);
    await expect(service().scan({ texts: texts.slice(1), at: AT })).resolves.toMatchObject({ cached: 0 });
  });

  it(`keeps a text's ${GUIDE_SCAN_MAX} soonest per guide, and says when there were more`, async () => {
    const many: EpgBucket[] = [];
    for (let c = 0; c <= GUIDE_SCAN_MAX; c++) many.push(bucket(`c${String(c).padStart(3, '0')}`, 0, ['News']));
    await guide('g', many);
    const [found] = (await service().scan({ texts: ['news'], at: AT })).texts[0]!.guides;
    expect(found!.matches).toHaveLength(GUIDE_SCAN_MAX);
    expect(found!.capped).toBe(true);
    expect(found!.matches[GUIDE_SCAN_MAX - 1]!.channel).toBe(`c${GUIDE_SCAN_MAX - 1}`);
  });

  describe('the cache, per text and generation', () => {
    it('answers a text asked again from the cache, reading no bucket: the same words in any order and case too', async () => {
      await guide('g', [bucket('a', 0, ['Film news', 'Film'])]);
      await guide('h', [bucket('z', 0, ['News film'])], 1);
      const extras = service();
      // (Words of one length: the search keeps them in the order typed.)
      const first = await extras.scan({ texts: ['film news'], at: AT });
      expect(first.buckets).toBe(2);
      const again = await extras.scan({ texts: ['NEWS  Film'], at: AT });
      expect({ buckets: again.buckets, programmes: again.programmes, cached: again.cached }).toEqual({ buckets: 0, programmes: 0, cached: 2 });
      expect(again.texts[0]!.guides).toEqual(first.texts[0]!.guides);
      expect(shown(again)).toEqual([['g a 0 Film news', 'h z 0 News film']]);
      expect(again.texts[0]!.text).toBe('NEWS  Film');
    });

    it('reads again only the guide a refresh replaced, even one committed at the same time', async () => {
      await guide('g', [bucket('a', 0, ['Old news'])], 0, 1_000);
      await guide('h', [bucket('z', 0, ['News'])], 1);
      const extras = service();
      await extras.scan({ texts: ['news'], at: AT });
      // (A clock that didn't move: only the generation's number tells them apart.)
      await guide('g', [bucket('a', 0, ['Fresh news', 'More news', 'Sport'])], 0, 1_000);
      const after = await extras.scan({ texts: ['news'], at: AT });
      expect(shown(after)).toEqual([['g a 0 Fresh news', 'g a 30 More news', 'h z 0 News']]);
      expect(after.texts[0]!.guides.map((g) => g.gen)).toEqual([2, 1]);
      expect({ buckets: after.buckets, cached: after.cached }).toEqual({ buckets: 1, cached: 1 });
    });

    it('reads a guide stored again under its old generation number (deleted, then added back)', async () => {
      await guide('g', [bucket('a', 0, ['Old news'])], 0, 1_000);
      const extras = service();
      expect(shown(await extras.scan({ texts: ['news'], at: AT }))).toEqual([['g a 0 Old news']]);
      await deleteEpgSource(db, 'g');
      // No scan between: the cache still holds generation 1 of `g`.
      await guide('g', [bucket('a', 0, ['New news'])], 0, 2_000);
      const again = await extras.scan({ texts: ['news'], at: AT });
      expect(again.texts[0]!.guides[0]!.gen).toBe(1);
      expect(shown(again)).toEqual([['g a 0 New news']]);
      expect(again.cached).toBe(0);
    });

    it('reads a pass only for the texts not cached, and answers the cached ones beside them', async () => {
      await guide('g', [bucket('a', 0, ['News', 'Film', 'Film news'])]);
      const extras = service();
      await extras.scan({ texts: ['news'], at: AT });
      const both = await extras.scan({ texts: ['film', 'news'], at: AT });
      expect(shown(both)).toEqual([
        ['g a 30 Film', 'g a 60 Film news'],
        ['g a 0 News', 'g a 60 Film news'],
      ]);
      expect({ buckets: both.buckets, cached: both.cached }).toEqual({ buckets: 1, cached: 0 });
      // Now both are: nothing read.
      expect((await extras.scan({ texts: ['news', 'film'], at: AT })).buckets).toBe(0);
    });

    it('reuses it at a later time, without what has ended since; scans again when the clock goes back', async () => {
      await guide('g', [bucket('a', 0, ['News 1', 'News 2'])]);
      const extras = service();
      // News 1 ends at D0's 00:30: still kept at that minute plus the margin, less a millisecond.
      const at = (D0 * DAY + 30 + SCAN_SHIFT_MARGIN) * MINUTE - 1;
      // A minute later News 1 has ended there: the first scan doesn't keep it.
      const first = await extras.scan({ texts: ['news'], at: at + 1 });
      expect(shown(first)).toEqual([['g a 30 News 2']]);
      expect(first.buckets).toBe(1);
      // The clock set back: the cache lacks News 1, so it reads again.
      const back = await extras.scan({ texts: ['news'], at });
      expect(shown(back)).toEqual([['g a 0 News 1', 'g a 30 News 2']]);
      expect(back.buckets).toBe(1);
      // Later again: that cache serves, without what has ended since.
      const later = await extras.scan({ texts: ['news'], at: at + 1 });
      expect(shown(later)).toEqual([['g a 30 News 2']]);
      expect(later.buckets).toBe(0);
    });

    it(`keeps the ${SCAN_CACHE_TEXTS} texts asked most recently`, async () => {
      await guide('g', [bucket('a', 0, ['News'])]);
      const extras = service();
      const read = async (text: string): Promise<number> => (await extras.scan({ texts: [text], at: AT })).buckets;
      for (let i = 0; i < SCAN_CACHE_TEXTS; i++) expect(await read(`text ${i}`)).toBe(1);
      // Asked again: now the most recent.
      expect(await read('text 0')).toBe(0);
      // A new one drops the least recent: text 1.
      expect(await read('another')).toBe(1);
      expect(await read('text 0')).toBe(0);
      expect(await read('text 2')).toBe(0);
      expect(await read('text 1')).toBe(1);
    });

    it('answers no generation of a guide gone since', async () => {
      await guide('g', [bucket('a', 0, ['News'])]);
      await guide('h', [bucket('z', 0, ['News'])], 1);
      const extras = service();
      await extras.scan({ texts: ['news'], at: AT });
      await deleteEpgSource(db, 'g');
      const after = await extras.scan({ texts: ['news'], at: AT });
      expect(after.texts[0]!.guides.map((g) => g.epgSrc)).toEqual(['h']);
      expect(after.cached).toBe(1);
    });

    it('reads no bucket for texts with no words, and lists every guide for them', async () => {
      await guide('g', [bucket('a', 0, ['One', 'Two'])]);
      const result = await service().scan({ texts: ['  ,  '], at: AT });
      expect(result.texts[0]!.guides).toEqual([{ epgSrc: 'g', gen: 1, matches: [], capped: false }]);
      expect(result.buckets).toBe(0);
      expect((await service().scan({ texts: [], at: AT })).texts).toEqual([]);
    });
  });

  it('opens the database at its first call, not before, and once', async () => {
    let opened = 0;
    const extras = service({
      openDb: () => {
        opened++;
        return openDatabase(factory);
      },
    });
    expect(opened).toBe(0);
    await extras.scan({ texts: ['a'], at: AT });
    await extras.scan({ texts: ['b'], at: AT });
    expect(opened).toBe(1);
  });

  it('opens it again after a failed open', async () => {
    let opened = 0;
    const extras = service({
      openDb: () => {
        opened++;
        return opened === 1 ? Promise.reject(new Error('no IndexedDB yet')) : openDatabase(factory);
      },
    });
    await expect(extras.scan({ texts: ['a'], at: AT })).rejects.toThrow('no IndexedDB yet');
    await expect(extras.scan({ texts: ['a'], at: AT })).resolves.toMatchObject({ buckets: 0 });
    expect(opened).toBe(2);
  });

  it('pauses between chunks while the UI is busy, and goes on once it is idle again', async () => {
    const many: EpgBucket[] = [];
    for (let i = 0; i < 250; i++) many.push(bucket(`c${String(i).padStart(3, '0')}`, 0, ['News']));
    await guide('g', many);
    const clock = quickClock();
    const extras = service({ clock });
    const handlers = extras.handlers();
    handlers.setBusy({ busy: true });
    let done = false;
    const scan = extras.scan({ texts: ['news'], at: AT }).then((r) => {
      done = true;
      return r;
    });
    // A second of busy polls: not one chunk read.
    while (clock.slept < 1_000) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    handlers.setBusy({ busy: false });
    expect((await scan).texts[0]!.guides[0]!.matches).toHaveLength(250);
    expect(clock.slept).toBeLessThan(BUSY_MAX_MS);
  });

  it("doesn't wait out a busy flag older than 15 s (a UI that forgot to clear it)", async () => {
    await guide('g', [bucket('a', 0, ['News'])]);
    const clock = quickClock();
    const extras = service({ clock });
    extras.handlers().setBusy({ busy: true });
    expect((await extras.scan({ texts: ['news'], at: AT })).texts[0]!.guides[0]!.matches).toHaveLength(1);
    expect(clock.slept).toBeGreaterThanOrEqual(BUSY_MAX_MS);
  });

  it('serves scan and setBusy over RPC, and a cancelled scan rejects with CancelError', async () => {
    await guide('g', [bucket('a', 0, ['News', 'Film'])]);
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    serveRpc(port1 as unknown as RpcPort, service().handlers());
    const client = createExtrasClient(port2 as unknown as RpcPort);
    await expect(client.call('scan', { texts: ['news'], at: AT })).resolves.toMatchObject({ programmes: 2, texts: [{ text: 'news', guides: [{ epgSrc: 'g', gen: 1, matches: [{ title: 'News' }], capped: false }] }] });
    await expect(client.call('setBusy', { busy: false })).resolves.toBeUndefined();
    const source = new CancelSource();
    const cancelled = client.call('scan', { texts: ['news'], at: AT }, { cancel: source.token });
    source.cancel();
    await expect(cancelled).rejects.toBeInstanceOf(CancelError);
  });

  it('ends a scan cancelled from the client at its next checkpoint', async () => {
    const many: EpgBucket[] = [];
    for (let i = 0; i < 300; i++) many.push(bucket(`c${String(i).padStart(3, '0')}`, 0, ['News']));
    await guide('g', many);
    const clock = quickClock();
    const extras = service({ clock });
    const handlers = extras.handlers();
    handlers.setBusy({ busy: true });
    const source = new CancelSource();
    let settled: unknown = null;
    const scan = handlers.scan({ texts: ['news'], at: AT }, { token: source.token, transfer: () => undefined, emit: () => undefined }).then(
      () => 'resolved',
      (error: unknown) => error,
    );
    void scan.then((v) => (settled = v));
    while (clock.slept < 500) await new Promise((resolve) => setTimeout(resolve, 0));
    source.cancel();
    expect(await scan).toBeInstanceOf(CancelError);
    expect(settled).toBeInstanceOf(CancelError);
  });
});
