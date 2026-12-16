/**
 * What one download from a provider may cost the TV (RELAY step 98f1): a playlist, a panel's list
 * or a guide is as long, as slow and as tightly packed as its server makes it, and the one that
 * runs holds the only refresh slot.
 *
 * - **Silence** (`silentMs`): the wait for the answer, and for each next piece of it. A panel that
 *   builds its list first can take a minute or two before its first byte.
 * - **Waiting** (`waitMs`): the waits of one answer together. Only time spent waiting for the
 *   server counts, so a slow TV, a pause for the busy UI and the low tier's duty cycle don't.
 *   Too slow or silent fails as `network`, as a broken connection does.
 * - **Size** (`bytes`): of one answer, counted as it came and as unpacked. Past it the answer is no
 *   playlist or guide Lablo can read (`format`).
 * - **Items** (`items`): of one source, over all its lists (`format` too).
 * - **Pieces:** what comes out of the decompressor is handed on `PIECE_BYTES` at a time, so a small
 *   packed chunk is never decoded and parsed as one huge text (gunzip.ts packs it out in steps).
 * - **Cancel:** a request still waiting for its answer ends with the cancel, not with the answer.
 *
 * The scale these are measured against: 200,000 items (about 150 MB of a panel's JSON) and a guide
 * of 300 MB.
 */

import type { ByteResponse, ByteSource, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import { IngestError } from './ingest-errors';
import type { CancelToken } from './rpc';
import { CancelError } from './rpc';

export interface DownloadLimits {
  silentMs: number;
  waitMs: number;
  bytes: number;
  items: number;
}

export const DOWNLOAD_LIMITS: DownloadLimits = {
  silentMs: 3 * 60_000,
  waitMs: 20 * 60_000,
  bytes: 512 * 1024 * 1024,
  items: 1_000_000,
};

/** The most bytes handed on at once. */
export const PIECE_BYTES = 64 * 1024;

const ignore = (): void => undefined;

/** An answer past `DownloadLimits.bytes` or `items`. */
export function tooLong(): IngestError {
  return new IngestError('format', null, 'The answer is longer than any list or guide');
}

/** `transport` with the limits on each answer's silence, waiting and size as it came. */
export function limitedTransport(transport: ByteTransport, limits: DownloadLimits, token: CancelToken): ByteTransport {
  return {
    async get(url, request) {
      let waited = 0;
      /** `step`'s result, unless the server takes too long over it or the refresh is cancelled first. */
      const within = async <T>(step: Promise<T>): Promise<T> => {
        const from = Date.now();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let stopCancel = ignore;
        const late = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new NetworkError('The server took too long')), Math.min(limits.silentMs, limits.waitMs - waited));
          stopCancel = token.onCancel(() => reject(new CancelError()));
        });
        try {
          return await Promise.race([step, late]);
        } finally {
          clearTimeout(timer);
          stopCancel();
          waited += Date.now() - from;
        }
      };
      const asked = transport.get(url, request);
      let res: ByteResponse;
      try {
        res = await within(asked);
      } catch (error) {
        // An answer that comes after all is let go.
        asked.then((late) => late.cancel(), ignore);
        throw error;
      }
      let bytes = 0;
      return {
        status: res.status,
        header: (name) => res.header(name),
        async read() {
          let chunk: Uint8Array | null;
          try {
            chunk = await within(res.read());
          } catch (error) {
            res.cancel();
            throw error;
          }
          if (chunk !== null) bytes += chunk.length;
          if (bytes > limits.bytes) {
            res.cancel();
            throw tooLong();
          }
          return chunk;
        },
        cancel: () => res.cancel(),
      };
    },
  };
}

/** An unpacked answer in pieces of at most `PIECE_BYTES`, refused past `maxBytes`. */
export function limitedBytes(source: ByteSource, maxBytes: number): ByteSource {
  let bytes = 0;
  let rest: Uint8Array | null = null;
  return {
    async read() {
      let chunk = rest;
      rest = null;
      if (chunk === null) {
        chunk = await source.read();
        if (chunk === null) return null;
        bytes += chunk.length;
        if (bytes > maxBytes) {
          source.cancel();
          throw tooLong();
        }
      }
      if (chunk.length <= PIECE_BYTES) return chunk;
      rest = chunk.subarray(PIECE_BYTES);
      return chunk.subarray(0, PIECE_BYTES);
    },
    cancel() {
      rest = null;
      source.cancel();
    },
  };
}
