// What one download may cost the TV (download-limits.ts, RELAY step 98f1): the limits by themselves,
// then in the catalog and the guide refresh, which hold the only refresh slot while they run.
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import type { ByteResponse, ByteTransport } from './bytes';
import type { DownloadLimits } from './download-limits';
import { DOWNLOAD_LIMITS, PIECE_BYTES, limitedBytes, limitedTransport } from './download-limits';
import { runEpgRefresh } from './epg-ingest';
import { MaybeGunzip, STEP_BYTES } from './gunzip';
import { openDatabase } from './idb';
import { runIngest } from './ingest';
import type { CancelToken } from './rpc';
import { CancelSource, NEVER } from './rpc';
import { freshFactory, ingest, item } from './test-support';

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);
const after = <T>(ms: number, value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));

interface Server extends ByteTransport {
  cancelled: number;
}

/** A server whose answer's piece `i` is `piece(i)` (`null`: the end). */
function server(piece: (i: number, url: string) => Promise<Uint8Array | null>): Server {
  const s: Server = {
    cancelled: 0,
    get(url) {
      let i = 0;
      let over = false;
      return Promise.resolve<ByteResponse>({
        status: 200,
        header: (name) => (name === 'etag' ? 'e1' : null),
        read: () => (over ? Promise.resolve(null) : piece(i++, url)),
        cancel: () => {
          if (!over) s.cancelled += 1;
          over = true;
        },
      });
    },
  };
  return s;
}

const limits = (over: Partial<DownloadLimits>): DownloadLimits => ({ ...DOWNLOAD_LIMITS, ...over });
async function all(res: { read(): Promise<Uint8Array | null> }): Promise<number[]> {
  const sizes: number[] = [];
  for (let c = await res.read(); c !== null; c = await res.read()) sizes.push(c.length);
  return sizes;
}

describe('DOWNLOAD_LIMITS', () => {
  it('leaves room for the largest list and guide the app is built for, and for a panel that builds its list first', () => {
    expect(DOWNLOAD_LIMITS.items).toBeGreaterThan(200_000);
    expect(DOWNLOAD_LIMITS.bytes).toBeGreaterThan(300 * 1024 * 1024);
    expect(DOWNLOAD_LIMITS.silentMs).toBeGreaterThan(2 * 60_000);
    expect(DOWNLOAD_LIMITS.waitMs).toBeGreaterThan(DOWNLOAD_LIMITS.silentMs);
  });
});

describe('limitedTransport', () => {
  it('passes an answer within the limits through', async () => {
    const res = await limitedTransport(server((i) => Promise.resolve(i < 3 ? text('abc') : null)), limits({ bytes: 9 }), NEVER).get('http://h.test/');
    expect([res.status, res.header('etag'), await all(res)]).toEqual([200, 'e1', [3, 3, 3]]);
  });

  it('fails as `network` when no answer comes, and lets a late one go', async () => {
    const s = server(() => never());
    const late: ByteTransport = { get: (url) => after(60, undefined).then(() => s.get(url)) };
    await expect(limitedTransport(late, limits({ silentMs: 20 }), NEVER).get('http://h.test/')).rejects.toMatchObject({ code: 'network' });
    await after(80, undefined);
    expect(s.cancelled).toBe(1);
  });

  it('fails as `network` when the answer falls silent, and lets it go', async () => {
    const s = server((i) => (i === 0 ? Promise.resolve(text('a')) : never()));
    const res = await limitedTransport(s, limits({ silentMs: 20 }), NEVER).get('http://h.test/');
    expect((await res.read())!.length).toBe(1);
    await expect(res.read()).rejects.toMatchObject({ code: 'network' });
    expect(s.cancelled).toBe(1);
  });

  it('counts the waits of one answer together, and only the waits', async () => {
    const slow = server(() => after(15, text('a')));
    const res = await limitedTransport(slow, limits({ silentMs: 5_000, waitMs: 120 }), NEVER).get('http://h.test/');
    await expect(all(res)).rejects.toMatchObject({ code: 'network' });
    expect(slow.cancelled).toBe(1);
    // The TV's own work between the pieces takes longer than that, and costs nothing.
    const quick = await limitedTransport(server((i) => (i < 5 ? after(20, text('a')) : Promise.resolve(null))), limits({ waitMs: 600 }), NEVER).get('http://h.test/');
    let pieces = 0;
    for (let c = await quick.read(); c !== null; c = await quick.read()) {
      pieces += 1;
      await after(200, undefined);
    }
    expect(pieces).toBe(5);
  });

  it('fails as `format` past its bytes, and lets the answer go', async () => {
    const s = server(() => Promise.resolve(text('abc')));
    const res = await limitedTransport(s, limits({ bytes: 8 }), NEVER).get('http://h.test/');
    expect([(await res.read())!.length, (await res.read())!.length]).toEqual([3, 3]);
    await expect(res.read()).rejects.toMatchObject({ code: 'format' });
    expect(s.cancelled).toBe(1);
  });

  it('ends a request still waiting for its answer with the cancel', async () => {
    const cancel = new CancelSource();
    const asked = limitedTransport({ get: () => never() }, DOWNLOAD_LIMITS, cancel.token).get('http://h.test/');
    cancel.cancel();
    await expect(asked).rejects.toMatchObject({ name: 'CancelError' });
  });

  it('leaves no timer and no cancel listener behind, however many pieces came', async () => {
    vi.useFakeTimers();
    try {
      let listening = 0;
      const token: CancelToken = {
        cancelled: false,
        throwIfCancelled: () => undefined,
        onCancel: () => {
          listening += 1;
          return () => {
            listening -= 1;
          };
        },
      };
      const res = await limitedTransport(server((i) => Promise.resolve(i < 3 ? text('a') : null)), DOWNLOAD_LIMITS, token).get('http://h.test/');
      expect(await all(res)).toEqual([1, 1, 1]);
      expect([vi.getTimerCount(), listening]).toEqual([0, 0]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('limitedBytes and the steps of MaybeGunzip', () => {
  const once = (bytes: Uint8Array): { read(): Promise<Uint8Array | null>; cancel(): void } => {
    let sent = false;
    return {
      read: () => {
        const first = !sent;
        sent = true;
        return Promise.resolve(first ? bytes : null);
      },
      cancel: () => undefined,
    };
  };

  it('hands on pieces of PIECE_BYTES at most, whole and in order', async () => {
    const bytes = new Uint8Array(PIECE_BYTES * 2 + 5).map((_, i) => i % 251);
    const source = limitedBytes(once(bytes), bytes.length);
    const out: Uint8Array[] = [];
    for (let c = await source.read(); c !== null; c = await source.read()) out.push(c);
    expect(out.map((c) => c.length)).toEqual([PIECE_BYTES, PIECE_BYTES, 5]);
    expect(Buffer.compare(Buffer.concat(out), Buffer.from(bytes))).toBe(0);
    await expect(limitedBytes(once(bytes), bytes.length - 1).read()).rejects.toMatchObject({ code: 'format' });
  });

  it('adds up what it reads, lets the answer go past its limit, and drops the rest with a cancel', async () => {
    const s = server(() => Promise.resolve(text('abc')));
    const summed = limitedBytes(await s.get('http://h.test/'), 8);
    expect([(await summed.read())!.length, (await summed.read())!.length]).toEqual([3, 3]);
    await expect(summed.read()).rejects.toMatchObject({ code: 'format' });
    expect(s.cancelled).toBe(1);
    const large = server(() => Promise.resolve(new Uint8Array(PIECE_BYTES + 1)));
    const half = limitedBytes(await large.get('http://h.test/'), PIECE_BYTES * 4);
    expect((await half.read())!.length).toBe(PIECE_BYTES);
    half.cancel();
    expect([large.cancelled, await half.read()]).toEqual([1, null]);
  });

  it.each(['fflate', 'native'] as const)('unpacks one large packed chunk a step at a time (%s)', async (mode) => {
    const size = 100 * 1024 * 1024;
    const packed = new Uint8Array(gzipSync(Buffer.alloc(size)));
    expect(packed.length).toBeGreaterThan(STEP_BYTES * 2);
    const unzip = new MaybeGunzip(once(packed), mode);
    let total = 0;
    let largest = 0;
    for (let c = await unzip.read(); c !== null; c = await unzip.read()) {
      total += c.length;
      largest = Math.max(largest, c.length);
    }
    expect(total).toBe(size);
    expect(largest).toBeLessThan(STEP_BYTES * 1_100);
  });
});

describe('the refreshes within their limits', () => {
  const GUIDE = '<tv><channel id="a"><display-name>A</display-name></channel></tv>';
  const guide = (n: number): { epgSrc: string; url: string; zone: { minutes: number } } => ({ epgSrc: `s:tvg${n}`, url: `http://h.test/${n}.xml`, zone: { minutes: 0 } });
  const run = async (transport: ByteTransport, over: Partial<DownloadLimits>): Promise<unknown> =>
    runIngest({ src: 's', source: { type: 'm3u', url: 'http://h.test/l.m3u' } }, { db: await openDatabase(freshFactory()), transport, limits: limits(over) }).then(
      (r) => r.status,
      (e: unknown) => (e as { code?: string }).code,
    );
  const list = (n: number): string => `#EXTM3U\n${Array.from({ length: n }, (_, i) => `#EXTINF:-1,A${i}\nhttp://h.test/${i}\n`).join('')}`;
  const body = (bytes: Uint8Array): Server => server((i) => Promise.resolve(i === 0 ? bytes : null));

  it('ends a catalog refresh whose server never answers, stops half way or never ends', async () => {
    expect(await run({ get: () => never() }, { silentMs: 20 })).toBe('network');
    expect(await run(server((i) => (i === 0 ? Promise.resolve(text(list(2))) : never())), { silentMs: 20 })).toBe('network');
    expect(await run(server(() => after(0, text('# a comment\n'))), { bytes: 100 })).toBe('format');
  });

  it('counts a packed list as unpacked, and its items', async () => {
    const packed = new Uint8Array(gzipSync(list(400)));
    expect(packed.length).toBeLessThan(4_000);
    expect(await run(body(packed), { bytes: 4_000 })).toBe('format');
    expect(await run(body(packed), {})).toBe('committed');
    expect(await run(body(text(list(6))), { items: 5 })).toBe('format');
    expect(await run(body(text(list(5))), { items: 5 })).toBe('committed');
  });

  it('fails a guide that falls silent or is too long, and reads the next one', async () => {
    const db = await openDatabase(freshFactory());
    await ingest(db, 's', [item('s', 'live', 1, 'A')]);
    const packed = new Uint8Array(gzipSync(`<tv><!--${' '.repeat(50_000)}-->${GUIDE.slice(4)}`));
    const transport = server((i, url) => (url.endsWith('/0.xml') ? never() : Promise.resolve(i > 0 ? null : url.endsWith('/1.xml') ? packed : text(GUIDE))));
    const { outcomes } = await runEpgRefresh({ guides: [guide(0), guide(1), guide(2)], tier: 'low', languages: ['en'] }, { db, transport, limits: limits({ silentMs: 20, bytes: 10_000 }) });
    expect(outcomes.map((o) => (o.error === null ? o.result!.status : o.error.code))).toEqual(['network', 'format', 'committed']);
  });

  it('lets go of the slot at once when a refresh is cancelled before its server answers', async () => {
    const cancel = new CancelSource();
    const db = await openDatabase(freshFactory());
    const refresh = runIngest({ src: 's', source: { type: 'm3u', url: 'http://h.test/l' } }, { db, transport: { get: () => never() }, token: cancel.token });
    setTimeout(() => cancel.cancel(), 10);
    await expect(refresh).rejects.toMatchObject({ name: 'CancelError' });
    await ingest(db, 's', [item('s', 'live', 1, 'A')]);
    const stop = new CancelSource();
    const guides = runEpgRefresh({ guides: [guide(0)], tier: 'low', languages: ['en'] }, { db, transport: { get: () => never() }, token: stop.token });
    setTimeout(() => stop.cancel(), 10);
    await expect(guides).rejects.toMatchObject({ name: 'CancelError' });
  });
});
