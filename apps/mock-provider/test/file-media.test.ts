// FileMedia against a synthetic media folder (no ffmpeg): manifest lookups, fallbacks, live
// pacing and limits, HLS/archive alignment, VOD files by extension and the open-movie switch.
// The real ffmpeg output is validated with ffprobe in ffprobe.media.test.ts (pnpm verify:media).

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MediaManifest } from '../src/file-media';
import { FileMedia } from '../src/file-media';
import { PlaceholderMedia } from '../src/media';
import type { MockServer } from '../src/server';
import { NOW, mock } from './helpers';
import { VIDEO_PID, syntheticSegment, timestamps } from './ts-helpers';

let dir: string;
const SEGMENTS = 3;

function writeLoop(name: string): void {
  mkdirSync(join(dir, 'live', name), { recursive: true });
  for (let i = 0; i < SEGMENTS; i++) writeFileSync(join(dir, 'live', name, `seg-${i}.ts`), syntheticSegment(i));
}

const loopEntry = (name: string) => ({ dir: `live/${name}`, segments: SEGMENTS, segmentSeconds: 6, video: null, audio: [] });
const fileEntry = (path: string, ext: string, openMovie?: string) => ({
  path,
  ext,
  durationSecs: 60,
  video: { codec: 'h264', width: 640, height: 360, fps: 25 },
  audio: [],
  subtitles: [],
  ...(openMovie ? { openMovie } : {}),
});

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'lablo-file-media-'));
  writeLoop('ch101');
  writeLoop('generic');
  mkdirSync(join(dir, 'files'));
  mkdirSync(join(dir, 'open-movies'));
  writeFileSync(join(dir, 'files', 'm205.mp4'), Buffer.from('MOVIE-205-BYTES'));
  writeFileSync(join(dir, 'files', 'm201.mp4'), Buffer.from('STAND-IN-201'));
  writeFileSync(join(dir, 'files', 'm202.mkv'), Buffer.from('STAND-IN-202'));
  writeFileSync(join(dir, 'files', 'g.mkv'), Buffer.from('GENERIC-MKV'));
  writeFileSync(join(dir, 'open-movies', 'big-buck-bunny.mp4'), Buffer.from('THE-REAL-FILM'));
  const manifest: MediaManifest = {
    version: 1,
    generatedAt: '2026-11-02T00:00:00Z',
    ffmpeg: 'test',
    font: null,
    live: { '101': loopEntry('ch101'), generic: loopEntry('generic') },
    files: {
      'movie:205': fileEntry('files/m205.mp4', 'mp4'),
      'movie:201': fileEntry('files/m201.mp4', 'mp4', 'big-buck-bunny'),
      'movie:202': fileEntry('files/m202.mkv', 'mkv', 'sintel'),
      'generic:mkv': fileEntry('files/g.mkv', 'mkv'),
    },
  };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(dir, 'open-movies', 'manifest.json'), JSON.stringify({ 'big-buck-bunny': { path: 'big-buck-bunny.mp4', ext: 'mp4', sha256: 'x', bytes: 13 } }));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const media = (options: Partial<ConstructorParameters<typeof FileMedia>[0]> = {}): FileMedia => new FileMedia({ dir, now: () => NOW, ...options });

/** Everything the stream sends until it ends, or until `maxMs` (then it is destroyed). */
function collect(stream: Readable, maxMs = 5000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const done = (): void => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => {
      stream.destroy();
      done();
    }, maxMs);
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', done);
    stream.on('error', reject);
  });
}

/** Lets a stream's pushes reach its 'data' listener (setImmediate stays real under the fake timers). */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const seqNow = Math.floor(NOW / 1000 / 6);
const firstPcr = (buf: Buffer): number => timestamps(buf).find((t) => t.pcr !== undefined)!.pcr!;

describe('FileMedia', () => {
  it('opens only folders with a manifest', () => {
    expect(FileMedia.open({ dir })).toBeInstanceOf(FileMedia);
    expect(FileMedia.open({ dir: join(dir, 'files') })).toBeUndefined();
    expect(media().kind).toBe('files');
  });

  it('serves HLS segment seq with timestamps for epoch second seq × 6, from the generic loop when a channel has none', () => {
    const m = media();
    expect(firstPcr(m.hlsSegment(101, seqNow))).toBe((seqNow * 6 * 90_000) % 2 ** 33);
    expect(m.hlsSegment(999, seqNow).equals(m.hlsSegment(101, seqNow))).toBe(true); // same synthetic loop bytes
    expect(m.loop(999)).toBe(m.loop(12345));
    expect(m.loop(101)).not.toBe(m.loop(999));
  });

  it('starts live at the current segment, bursts it, then paces the rest', async () => {
    const m = media({ liveSpeed: 20, liveLimitBytes: syntheticSegment(0).length * 2 });
    const started = Date.now();
    const body = await collect(m.liveTs(101));
    expect(body.length).toBe(syntheticSegment(0).length * 2);
    expect(firstPcr(body)).toBe((seqNow * 6 * 90_000) % 2 ** 33);
    // The second segment is paced over 6 s / 20 = 300 ms (timer granularity aside).
    expect(Date.now() - started).toBeGreaterThanOrEqual(270);
    const pts = timestamps(body).filter((t) => t.pid === VIDEO_PID && t.pts !== undefined);
    expect(pts.at(-1)!.dts! - pts[0]!.dts!).toBe(11 * 90_000);
  });

  it('paces live from the clock: late timer ticks catch up, and a long stall sends one segment, not the backlog (RELAY step 42)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let t = 0;
      const m = media({ paceClock: () => t });
      const loop = m.loop(101)!;
      /** The burst and the next `n` segments, in bytes. */
      const through = (n: number): number => Array.from({ length: n + 1 }, (_, i) => loop.segmentSize(seqNow + i)).reduce((a, b) => a + b, 0);
      const stream = m.liveTs(101);
      let bytes = 0;
      stream.on('data', (chunk: Buffer) => (bytes += chunk.length));
      await settle();
      expect(bytes).toBe(through(0));
      // 150 ticks of the 300 ms timer, each 30% late: 58.5 s of wall time. One chunk a tick
      // would bring 45 s (7.5 segments); the clock says 9 whole segments and part of the tenth.
      for (let i = 0; i < 150; i++) {
        t += 390;
        vi.advanceTimersByTime(300);
      }
      await settle();
      expect(bytes).toBeGreaterThanOrEqual(through(9));
      expect(bytes).toBeLessThan(through(10));
      // A minute's stall (a sleep, a blocked event loop): one segment, then real time again.
      const beforeStall = bytes;
      t += 60_000;
      vi.advanceTimersByTime(300);
      await settle();
      expect(bytes - beforeStall).toBe(loop.segmentSize(seqNow)); // the synthetic segments are one size
      const afterStall = bytes;
      t += 300;
      vi.advanceTimersByTime(300);
      await settle();
      expect(bytes - afterStall).toBeGreaterThan(0);
      expect(bytes - afterStall).toBeLessThanOrEqual(2 * 188); // one chunk: 1 or 2 of the 26 packets
      stream.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("paces the placeholder's live from the clock too (RELAY step 42)", async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let t = 0;
      const p = new PlaceholderMedia({ liveIntervalMs: 100, paceClock: () => t });
      const chunk = p.liveBytesPerSecond(101) / 10;
      const stream = p.liveTs(101);
      let bytes = 0;
      stream.on('data', (c: Buffer) => (bytes += c.length));
      await settle();
      expect(bytes).toBe(chunk);
      // 100 ticks, each 30% late: 13 s of wall time is 130 chunks after the first (not 100).
      for (let i = 0; i < 100; i++) {
        t += 130;
        vi.advanceTimersByTime(100);
      }
      await settle();
      expect(bytes).toBe(131 * chunk);
      // A minute's stall catches up 6 s at most, then one chunk a tick again.
      t += 60_000;
      vi.advanceTimersByTime(100);
      await settle();
      expect(bytes).toBe(191 * chunk);
      t += 100;
      vi.advanceTimersByTime(100);
      await settle();
      expect(bytes).toBe(192 * chunk);
      stream.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is endless without a limit', async () => {
    const stream = media({ liveSpeed: 1000 }).liveTs(101);
    const body = await collect(stream, 400);
    // More than the burst: it kept going until we hung up.
    expect(body.length).toBeGreaterThan(syntheticSegment(0).length * 1.5);
    expect(stream.destroyed).toBe(true);
  });

  it("gives a live channel's rate: its loop's bytes over its seconds, else the generic loop's, else the fallback's", () => {
    const loopBytes = Array.from({ length: SEGMENTS }, (_, i) => syntheticSegment(i).length).reduce((a, b) => a + b, 0);
    const m = media();
    expect(m.liveBytesPerSecond(101)).toBe(loopBytes / (SEGMENTS * 6));
    expect(m.liveBytesPerSecond(999)).toBe(loopBytes / (SEGMENTS * 6));
    const bare = mkdtempSync(join(tmpdir(), 'lablo-file-media-bare-'));
    try {
      writeFileSync(join(bare, 'manifest.json'), JSON.stringify({ version: 1, generatedAt: '', ffmpeg: 'test', font: null, live: {}, files: {} }));
      const fallback = new PlaceholderMedia({ liveIntervalMs: 50, livePacketsPerChunk: 10 });
      expect(new FileMedia({ dir: bare, fallback }).liveBytesPerSecond(101)).toBe(37_600);
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });

  it('serves a catch-up window as whole segments, unpaced', async () => {
    const m = media();
    const start = (seqNow - 100) * 6 + 2; // mid-segment start: the segment that holds it is included
    const body = await collect(m.archiveTs(101, start, 13));
    expect(body.length).toBe(syntheticSegment(0).length * 3);
    expect(firstPcr(body)).toBe(((seqNow - 100) * 6 * 90_000) % 2 ** 33);
  });

  it('serves VOD by extension: own file, generic file, open movie when fetched, else the stand-in', async () => {
    const m = media();
    const read = async (kind: 'movie' | 'episode', id: number, ext: string): Promise<string | undefined> => {
      const f = m.file(kind, id, ext);
      return f ? (await collect(f.read(0, f.size - 1))).toString() : undefined;
    };
    expect(await read('movie', 205, 'mp4')).toBe('MOVIE-205-BYTES');
    expect(await read('movie', 205, 'mkv')).toBeUndefined(); // listed as mp4: other extensions 404
    expect(await read('movie', 201, 'mp4')).toBe('THE-REAL-FILM');
    expect(await read('movie', 202, 'mkv')).toBe('STAND-IN-202'); // sintel not fetched
    expect(await read('episode', 9999, 'mkv')).toBe('GENERIC-MKV');
    const f = m.file('movie', 205, 'mp4')!;
    expect(f.contentType).toBe('video/mp4');
    expect((await collect(f.read(6, 8))).toString()).toBe('205');
    // No generated media at all for this id and extension: placeholder bytes.
    expect(m.file('episode', 9999, 'avi')?.size).toBe(1024 * 1024 + 9999);
  });

  it('plugs into the server: health shows the media, HLS and VOD answer from files', async () => {
    const app: MockServer = await mock({ media: media() });
    try {
      expect((await app.inject({ url: '/__mock/health' })).json()).toMatchObject({ media: 'files' });
      const seg = await app.inject({ url: `/hls/lablo/lablo-test/101/${seqNow - 1}.ts` });
      expect(seg.statusCode).toBe(200);
      expect(firstPcr(seg.rawPayload)).toBe(((seqNow - 1) * 6 * 90_000) % 2 ** 33);
      const vod = await app.inject({ url: '/movie/lablo/lablo-test/205.mp4', headers: { range: 'bytes=0-4' } });
      expect(vod.statusCode).toBe(206);
      expect(vod.body).toBe('MOVIE');
      expect((await app.inject({ url: '/movie/lablo/lablo-test/205.mkv' })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
