// The speed test's file (RELAY step 64a). In production Lablo's own storage serves it (the signed
// config's `speedTest`); the mock serves one for dev and e2e:
//
//   /speedtest/<bytes>[?kbps=<N>]
//
// `bytes` random bytes (1 to 50,000,000), so neither gzip nor a proxy can shrink them, with a
// `content-length` and `cache-control: no-store`. `kbps` paces them at N kbit/s at most, so a
// test reads a slow connection on any PC. The TV adds `?t=` (its own cache never answers); the
// route ignores it. Faults apply as on any provider path; CORS is added as on every route.

import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';

/** The largest file (the config's `SPEED_TEST_MAX_BYTES`; the mock imports nothing internal). */
export const SPEED_FILE_MAX_BYTES = 50000000;

/** 64 KiB of random bytes, sent round and round: a period over deflate's 32 KiB window. */
const BLOCK = randomBytes(65536);
/** A paced body's wait before it looks again. */
const PACE_MS = 10;

const WHOLE = /^[1-9]\d{0,8}$/;

/** `bytes` bytes of `BLOCK`, at most `kbps` kbit/s (`null`: as fast as the client reads). */
export function speedBody(bytes: number, kbps: number | null): Readable {
  const start = Date.now();
  let sent = 0;
  let timer: NodeJS.Timeout | undefined;
  return new Readable({
    read() {
      const next = (): void => {
        timer = undefined;
        const left = bytes - sent;
        if (left <= 0) {
          this.push(null);
          return;
        }
        // kbit/s is kbps / 8 bytes a millisecond.
        const allowed = kbps === null ? left : Math.floor(((Date.now() - start) * kbps) / 8) - sent;
        if (allowed <= 0) {
          timer = setTimeout(next, PACE_MS);
          return;
        }
        const offset = sent % BLOCK.length;
        const n = Math.min(left, allowed, BLOCK.length - offset);
        sent += n;
        this.push(BLOCK.subarray(offset, offset + n));
      };
      next();
    },
    destroy(error, callback) {
      clearTimeout(timer);
      callback(error);
    },
  });
}

export function registerSpeedFile(app: FastifyInstance): void {
  app.get<{ Params: { bytes: string }; Querystring: { kbps?: string } }>('/speedtest/:bytes', async (request, reply) => {
    const { bytes } = request.params;
    const { kbps } = request.query;
    const size = WHOLE.test(bytes) ? Number(bytes) : NaN;
    if (!(size <= SPEED_FILE_MAX_BYTES)) return reply.code(400).type('text/plain; charset=utf-8').send(`bytes: 1 to ${SPEED_FILE_MAX_BYTES}`);
    if (kbps !== undefined && !WHOLE.test(kbps)) return reply.code(400).type('text/plain; charset=utf-8').send('kbps: a whole number from 1');
    return reply
      .type('application/octet-stream')
      .header('content-length', String(size))
      .header('cache-control', 'no-store')
      .send(speedBody(size, kbps === undefined ? null : Number(kbps)));
  });
}
