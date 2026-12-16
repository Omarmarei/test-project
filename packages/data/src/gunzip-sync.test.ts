// A backup's and a synced section's text is sized by its gzip trailer before anything is unpacked
// (gunzip-sync.ts). Its other edges are in backup-plain.test.ts and sync-run.test.ts.
import { gzipSync } from 'node:zlib';
import type * as Fflate from 'fflate';
import { gunzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gunzipText } from './gunzip-sync';

vi.mock('fflate', async (original) => {
  const real = await original<typeof Fflate>();
  return { ...real, gunzipSync: vi.fn(real.gunzipSync) };
});

/** "hello" packed, with a trailer that says it unpacks to `size` bytes. */
function saying(size: number): Uint8Array {
  const bytes = new Uint8Array(gzipSync('hello'));
  new DataView(bytes.buffer, bytes.byteOffset).setUint32(bytes.length - 4, size, true);
  return bytes;
}

describe('gunzipText', () => {
  beforeEach(() => {
    vi.mocked(gunzipSync).mockClear();
  });

  it('opens a text up to its cap', () => {
    expect(gunzipText(saying(5), 5)).toBe('hello');
    expect(gunzipSync).toHaveBeenCalledTimes(1);
  });

  it.each([6, 0x7fffffff, 0x80000000, 0xffffffff])('unpacks nothing when the trailer says %d bytes, past the cap', (size) => {
    expect(gunzipText(saying(size), 5)).toBeNull();
    expect(gunzipSync).not.toHaveBeenCalled();
  });
});
