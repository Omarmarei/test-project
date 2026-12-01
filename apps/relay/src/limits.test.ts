import { describe, expect, it } from 'vitest';
import { fullBucket, SOCKET_BYTES, SOCKET_FRAMES, take } from './limits';

describe("a socket's token buckets", () => {
  it('pins the rates by value: each refills within 10 s, so a hibernated room loses nothing by forgetting them', () => {
    expect(SOCKET_FRAMES).toEqual({ capacity: 100, perSecond: 20 });
    expect(SOCKET_BYTES).toEqual({ capacity: 1048576, perSecond: 262144 });
    for (const rate of [SOCKET_FRAMES, SOCKET_BYTES]) expect(rate.capacity / rate.perSecond).toBeLessThanOrEqual(10);
  });

  it('gives its capacity at once, then nothing until time passes', () => {
    const bucket = fullBucket({ capacity: 3, perSecond: 2 }, 1000);
    const rate = { capacity: 3, perSecond: 2 };
    expect([take(bucket, rate, 1000, 1), take(bucket, rate, 1000, 1), take(bucket, rate, 1000, 1)]).toEqual([true, true, true]);
    expect(take(bucket, rate, 1000, 1)).toBe(false);
    // Half a second refills one token at 2 a second, not two.
    expect(take(bucket, rate, 1500, 1)).toBe(true);
    expect(take(bucket, rate, 1500, 1)).toBe(false);
  });

  it('takes an amount whole or not at all', () => {
    const rate = { capacity: 10, perSecond: 1 };
    const bucket = fullBucket(rate, 0);
    expect(take(bucket, rate, 0, 7)).toBe(true);
    expect(take(bucket, rate, 0, 4)).toBe(false);
    expect(take(bucket, rate, 0, 3)).toBe(true);
    expect(take(bucket, rate, 0, 1)).toBe(false);
  });

  it('never refills past its capacity, and a clock going back adds nothing', () => {
    const rate = { capacity: 5, perSecond: 100 };
    const bucket = fullBucket(rate, 0);
    expect(take(bucket, rate, 60000, 5)).toBe(true);
    expect(take(bucket, rate, 60000, 1)).toBe(false);
    expect(take(bucket, rate, 50000, 1)).toBe(false);
    // 10 ms after the latest time seen refills one token: the step back didn't move the clock.
    expect(take(bucket, rate, 60010, 1)).toBe(true);
    expect(take(bucket, rate, 60010, 1)).toBe(false);
    // A full bucket whose clock steps back still gives what it holds.
    const full = fullBucket(rate, 60000);
    expect(take(full, rate, 50000, 5)).toBe(true);
  });
});
