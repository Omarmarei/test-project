/**
 * The ingest worker's half of the PIN's file proof (RELAY step 96e; file-proof.ts): the phone's
 * M3U file read through once, parsed as a refresh would (gunzip, UTF-8, the M3U parser), keeping a
 * sample of `FILE_SAMPLE` distinct stream addresses spread over the whole file (a reservoir). No
 * generation is begun and nothing is written. A failed read rejects as the refresh's would.
 */
import type { M3uEntry } from '@lablo/core';
import { M3uParser } from '@lablo/core';
import type { ByteResponse } from './bytes';
import { decodeUtf8 } from './bytes';
import { FILE_SAMPLE } from './file-proof';
import type { GunzipMode } from './gunzip';
import { MaybeGunzip } from './gunzip';

export interface FileSampleOptions {
  readonly gunzip?: GunzipMode;
  /** A number in [0, 1) (tests pin it): `Math.random` by default. */
  readonly random?: () => number;
}

/** Up to `FILE_SAMPLE` distinct stream addresses of the file, in no set order. */
export async function sampleFileUrls(res: ByteResponse, options: FileSampleOptions = {}): Promise<string[]> {
  const random = options.random ?? Math.random;
  const sample: string[] = [];
  /** Entries offered to the reservoir (an address already in it is not offered again). */
  let offered = 0;
  const see = (entries: readonly M3uEntry[]): void => {
    for (const entry of entries) {
      // (A flat copy, as core's `ownString`: a slice would keep its whole decoded chunk alive.)
      const url = (' ' + entry.url).slice(1);
      if (url === '' || sample.indexOf(url) !== -1) continue;
      offered += 1;
      if (sample.length < FILE_SAMPLE) {
        sample.push(url);
        continue;
      }
      const at = Math.floor(random() * offered);
      if (at < FILE_SAMPLE) sample[at] = url;
    }
  };
  const unzip = new MaybeGunzip(res, options.gunzip);
  const text = decodeUtf8(unzip);
  const parser = new M3uParser();
  try {
    for (let chunk = await text.read(); chunk !== null; chunk = await text.read()) see(parser.push(chunk));
    see(parser.end());
  } catch (error) {
    text.cancel();
    throw error;
  }
  return sample;
}
