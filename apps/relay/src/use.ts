/**
 * What a room uses of the plan's day (ADR-017 "Abuse and load", RELAY step 98d3), counted in units
 * of a hundred-thousandth of Workers Free's day: 100,000 requests to objects, 100,000 rows written
 * and 13,000 GB-s, which is 10,400 slices of 10 s for an object billed at 128 MB.
 *
 * - **An awake slice** (`USE_SLICE`): a room is billed from an event until about 10 s without one,
 *   so each 10 s slice of the clock with an event in it counts once. The heartbeat's pings wake
 *   nothing and count nothing, so an open remote nobody touches uses nothing.
 * - **Frames**: Cloudflare counts 20 incoming messages as one request, so 20 frames are a unit.
 * - **A join** and the leave after it: the rows both write. **An open**: the rows of the claim, the
 *   room's record, its end and the place given back; its address counts it at the claim.
 *
 * The room tells its address each `USE_REPORT` units, and the rest when it ends (room.ts). An
 * address has `USE_PER_DAY` units a UTC day (cap.ts): past it, no new room, and its rooms end at
 * their next report. Pure: the numbers and one function.
 */
import { lowered } from './limits';

export const USE_SLICE_MS = 10_000;
/** An awake slice: 1.25 GB-s of the day's 13,000, rounded up from 9.6. */
export const USE_SLICE = 10;
/** The frames that make a unit. */
export const USE_FRAMES = 20;
export const USE_JOIN = 4;
export const USE_OPEN = 8;
/** The units a room holds before it tells its address: one request and one row for each hundred. */
export const USE_REPORT = 100;
/** An address's units a UTC day: a fifth of the free day, 5.5 hours of one room awake without a pause. */
export const USE_PER_DAY = 20_000;

/** A room's use its address hasn't heard of, with the slice and the frames it is counted up to. */
export interface RoomUse {
  readonly units: number;
  /** The last slice counted. */
  readonly slice: number;
  /** The frames since the last whole unit of them. */
  readonly frames: number;
}

export const NO_USE: RoomUse = { units: 0, slice: -1, frames: 0 };

/** `use` after an event at `now`: its slice if it is a new one, `units` more and `frames` more. */
export function countUse(use: RoomUse, now: number, units: number, frames = 0): RoomUse {
  const slice = Math.floor(now / USE_SLICE_MS);
  const all = use.frames + frames;
  return {
    units: use.units + units + (slice === use.slice ? 0 : USE_SLICE) + Math.floor(all / USE_FRAMES),
    slice,
    frames: all % USE_FRAMES,
  };
}

/** An address's day, from `wrangler dev --var` in test:relay: it can only be lowered. */
export function dayUse(env: { readonly LABLO_RELAY_DAY_USE?: string }): number {
  return lowered(env.LABLO_RELAY_DAY_USE, USE_PER_DAY);
}
