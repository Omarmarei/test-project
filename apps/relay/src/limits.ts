/**
 * A socket's rate limits (ADR-017): token buckets of frames and bytes, kept in memory by the
 * room. A room that hibernated forgets them, which costs nothing: it hibernates only after its
 * sockets were quiet for seconds, long enough to refill each bucket (capacity / rate ≤ 10 s).
 */

export interface Rate {
  readonly capacity: number;
  readonly perSecond: number;
}

/** Frames: a burst of 100 (a lineup page's replies), then 20 a second. */
export const SOCKET_FRAMES: Rate = { capacity: 100, perSecond: 20 };
/** Bytes: a burst of 1 MiB (16 frames at the 64 KiB limit), then 256 KiB a second. */
export const SOCKET_BYTES: Rate = { capacity: 1048576, perSecond: 262144 };

export interface Bucket {
  level: number;
  /** The latest time the bucket saw: a clock going back never refills it. */
  at: number;
}

export function fullBucket(rate: Rate, now: number): Bucket {
  return { level: rate.capacity, at: now };
}

/** Takes `amount` from the bucket if it holds that much after refilling to `now`; whole or nothing. */
export function take(bucket: Bucket, rate: Rate, now: number, amount: number): boolean {
  if (now > bucket.at) {
    bucket.level = Math.min(rate.capacity, bucket.level + ((now - bucket.at) * rate.perSecond) / 1000);
    bucket.at = now;
  }
  if (bucket.level < amount) return false;
  bucket.level -= amount;
  return true;
}
