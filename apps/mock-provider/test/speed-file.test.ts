import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MockServer } from '../src/server';
import { SPEED_FILE_MAX_BYTES } from '../src/speed-file';
import { listen, mock } from './helpers';

/**
 * The speed test's file (RELAY step 64a): Lablo's own storage serves it in production; the mock
 * serves one for dev and e2e at `/speedtest/<bytes>`, paced by `?kbps=` so a test can read a slow
 * connection on any PC.
 */

let app: MockServer;
beforeAll(async () => {
  app = await mock();
});
afterAll(async () => {
  await app.close();
});

const get = (url: string) => app.inject({ method: 'GET', url });
let base: string | null = null;
/** The mock on a port (once), for the requests that read a body as it comes. */
const origin = async (): Promise<string> => (base ??= await listen(app));

describe('GET /speedtest/:bytes', () => {
  it('serves that many incompressible bytes, uncached, to any origin', async () => {
    const res = await get('/speedtest/200000?t=1800000000000');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-length']).toBe('200000');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.rawPayload.length).toBe(200_000);
    // Random bytes: gzip can't shrink them (a CDN or a proxy compressing them would skew the test).
    expect(gzipSync(res.rawPayload).length).toBeGreaterThan(199_000);
    expect(new Set(res.rawPayload.subarray(0, 4096)).size).toBeGreaterThan(200);
  });

  it(`takes 1 to ${SPEED_FILE_MAX_BYTES} bytes`, async () => {
    expect(SPEED_FILE_MAX_BYTES).toBe(50_000_000);
    expect((await get('/speedtest/1')).rawPayload.length).toBe(1);
    for (const bad of ['0', String(SPEED_FILE_MAX_BYTES + 1), '1.5', 'x', '-5', '1e6']) {
      const res = await get(`/speedtest/${bad}`);
      expect(res.statusCode, bad).toBe(400);
    }
    for (const bad of ['0', '-5', 'x']) expect((await get(`/speedtest/200?kbps=${bad}`)).statusCode, `kbps=${bad}`).toBe(400);
  });

  it('sends the largest file whole', async () => {
    const res = await fetch(`${await origin()}/speedtest/${SPEED_FILE_MAX_BYTES}`);
    expect(res.headers.get('content-length')).toBe(String(SPEED_FILE_MAX_BYTES));
    let total = 0;
    for await (const chunk of res.body!) total += (chunk as Uint8Array).length;
    expect(total).toBe(SPEED_FILE_MAX_BYTES);
  });

  it('paces the bytes at ?kbps= (never faster)', async () => {
    // 40,000 bytes at 320 kbit/s (40,000 bytes a second) take at least a second.
    const started = Date.now();
    const res = await fetch(`${await origin()}/speedtest/40000?kbps=320`);
    expect(res.headers.get('content-length')).toBe('40000');
    expect((await res.arrayBuffer()).byteLength).toBe(40_000);
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
  });
});
