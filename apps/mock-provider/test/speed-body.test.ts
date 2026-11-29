import { describe, expect, it, vi } from 'vitest';
import { speedBody } from '../src/speed-file';

/**
 * The speed test file's body (RELAY step 64a) on its own, with no server: a fake clock paces it,
 * and no other timer (a server's, a client's) is counted.
 */

describe('speedBody', () => {
  it('sends kbps/8 bytes a millisecond at most, and stops its timer when the client goes', async () => {
    vi.useFakeTimers({ now: 0 });
    try {
      // 8 kbit/s: a byte a millisecond.
      const body = speedBody(1_000_000, 8);
      const got: number[] = [];
      body.on('data', (chunk: Buffer) => got.push(chunk.length));
      await vi.advanceTimersByTimeAsync(1000);
      const sent = got.reduce((a, b) => a + b, 0);
      expect(sent).toBeGreaterThan(900);
      expect(sent).toBeLessThanOrEqual(1000);
      body.destroy();
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ends after exactly its bytes, unpaced', async () => {
    const chunks: Buffer[] = [];
    for await (const chunk of speedBody(150_000, null)) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).length).toBe(150_000);
  });
});
