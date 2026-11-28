import type { EpgBucket, EpgProgramme } from '@lablo/core';
import { buildEpgBucket } from '@lablo/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createExtrasClient } from './client';
import { beginEpgGeneration, commitEpgGeneration, putEpgBuckets } from './epg-store';
import { ExtrasService } from './extras-service';
import { openDatabase } from './idb';
import type { RpcPort } from './rpc';
import { CancelError, CancelSource, serveRpc } from './rpc';
import { freshFactory } from './test-support';
import type { Clock } from './throttle';
import { BUSY_MAX_MS } from './throttle';

/**
 * The extras worker's service (RELAY step 62b): until step 68c its scan is a stand-in, one full
 * pass over every programme title, each through `normalizeName` and matched by every word of the
 * query, counted.
 */

const D0 = 20394;
const DAY = 1440;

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

async function guide(epgSrc: string, buckets: EpgBucket[], rank = 0): Promise<number> {
  const gen = await beginEpgGeneration(db, epgSrc, rank);
  await putEpgBuckets(db, epgSrc, gen, buckets);
  await commitEpgGeneration(db, epgSrc, gen, 1_000, { rank });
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

describe('ExtrasService.scan (the stand-in)', () => {
  it('counts every programme and the titles holding every word of the query, per guide in rank order, with Arabic forms and case folded', async () => {
    await guide('g', [bucket('a', 0, ['Evening News', 'NEWS at Ten', 'Cartoons']), bucket('b', 1, ['نشرة الأخبار', 'أخبار المساء'])], 1);
    await guide('h', [bucket('z', 0, ['World News Tonight', 'Évening Newsroom'])], 0);
    const extras = service();
    expect(await extras.scan({ query: 'news' })).toEqual({
      guides: [
        { epgSrc: 'h', gen: 1, programmes: 2, matched: 2 },
        { epgSrc: 'g', gen: 1, programmes: 5, matched: 2 },
      ],
      programmes: 7,
      matched: 4,
      buckets: 3,
      restarts: 0,
    });
    // Every word, any order; accents dropped ("Évening").
    expect((await extras.scan({ query: 'news EVENING' })).matched).toBe(2);
    // Arabic: the hamza forms of أخبار fold to اخبار.
    expect((await extras.scan({ query: 'اخبار' })).matched).toBe(2);
    expect((await extras.scan({ query: 'zzz' })).matched).toBe(0);
  });

  it('matches nothing for a query with no words, and still reads every programme', async () => {
    await guide('g', [bucket('a', 0, ['One', 'Two'])]);
    const result = await service().scan({ query: '  ,  ' });
    expect(result.matched).toBe(0);
    expect(result.programmes).toBe(2);
  });

  it('reads the current generations at each scan: a refresh between two scans is seen by the second', async () => {
    await guide('g', [bucket('a', 0, ['Old news'])]);
    const extras = service();
    expect((await extras.scan({ query: 'news' })).guides).toEqual([{ epgSrc: 'g', gen: 1, programmes: 1, matched: 1 }]);
    await guide('g', [bucket('a', 0, ['Fresh news', 'More news', 'Sport'])]);
    expect((await extras.scan({ query: 'news' })).guides).toEqual([{ epgSrc: 'g', gen: 2, programmes: 3, matched: 2 }]);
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
    await extras.scan({ query: 'a' });
    await extras.scan({ query: 'b' });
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
    await expect(extras.scan({ query: 'a' })).rejects.toThrow('no IndexedDB yet');
    await expect(extras.scan({ query: 'a' })).resolves.toMatchObject({ guides: [] });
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
    const scan = extras.scan({ query: 'news' }).then((r) => {
      done = true;
      return r;
    });
    // A second of busy polls: not one chunk read.
    while (clock.slept < 1_000) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    handlers.setBusy({ busy: false });
    expect((await scan).matched).toBe(250);
    expect(clock.slept).toBeLessThan(BUSY_MAX_MS);
  });

  it("doesn't wait out a busy flag older than 15 s (a UI that forgot to clear it)", async () => {
    await guide('g', [bucket('a', 0, ['News'])]);
    const clock = quickClock();
    const extras = service({ clock });
    extras.handlers().setBusy({ busy: true });
    expect((await extras.scan({ query: 'news' })).matched).toBe(1);
    expect(clock.slept).toBeGreaterThanOrEqual(BUSY_MAX_MS);
  });

  it('serves scan and setBusy over RPC, and a cancelled scan rejects with CancelError', async () => {
    await guide('g', [bucket('a', 0, ['News', 'Film'])]);
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    serveRpc(port1 as unknown as RpcPort, service().handlers());
    const client = createExtrasClient(port2 as unknown as RpcPort);
    await expect(client.call('scan', { query: 'news' })).resolves.toMatchObject({ programmes: 2, matched: 1 });
    await expect(client.call('setBusy', { busy: false })).resolves.toBeUndefined();
    const source = new CancelSource();
    const cancelled = client.call('scan', { query: 'news' }, { cancel: source.token });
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
    const scan = handlers.scan({ query: 'news' }, { token: source.token, transfer: () => undefined, emit: () => undefined }).then(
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
