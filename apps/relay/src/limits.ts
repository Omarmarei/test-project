/**
 * A socket's rate limits (ADR-017): token buckets of frames and bytes, kept in memory by the
 * room. A room that hibernated forgets them, which costs nothing: it hibernates only after its
 * sockets were quiet for seconds, long enough to refill each bucket (capacity / rate ≤ 10 s).
 */

import type { RelayRate } from '@lablo/protocol/relay';
import { RELAY_SOCKET_BYTES, RELAY_SOCKET_FRAMES } from '@lablo/protocol/relay';

export type Rate = RelayRate;

/** Frames: a burst of 100 (a lineup page's replies), then 20 a second (protocol's, step 77b2: the clients pace under them). */
export const SOCKET_FRAMES: Rate = RELAY_SOCKET_FRAMES;
/** Bytes: a burst of 1 MiB (16 frames at the 64 KiB limit), then 256 KiB a second. */
export const SOCKET_BYTES: Rate = RELAY_SOCKET_BYTES;

/**
 * The cost guard (step 78y3, Omar 2026-12-02): an address's live rooms at once, IPv6 by its /64.
 * Generous, for a carrier NAT's many homes behind one address; a TV holds one room at a time.
 */
export const ROOMS_PER_ADDRESS = 50;

/**
 * A door's knocks (steps 79b1 and 98d3): each address 5 at once, then one every 20 s, inside 30 at
 * once, then one a second, for all of them together. So one knocker's knocks leave the others
 * theirs. Each address's knocks count against its join limit too. Both take longer to refill than
 * a door takes to hibernate, so the door keeps them with its TV's socket (door.ts).
 */
export const KNOCKER_KNOCKS: Rate = { capacity: 5, perSecond: 0.05 };
export const DOOR_KNOCKS: Rate = { capacity: 30, perSecond: 1 };
/** The knockers a door tells apart at once: the one it heard longest ago makes room for a new one. */
export const DOOR_KNOCKERS = 16;

/**
 * A `wrangler dev --var` that may only lower a number (test:relay's times and cap): a whole number
 * below `fallback`, or `fallback`. The production config sets no vars.
 */
export function lowered(text: string | undefined, fallback: number): number {
  if (text === undefined || !/^[1-9]\d*$/.test(text)) return fallback;
  const value = Number(text);
  return value < fallback ? value : fallback;
}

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
