/**
 * What a room uses of the plan's day (ADR-017 "Abuse and load", RELAY steps 98d3 and 98d4), counted
 * in units of a hundred-thousandth of Workers Free's day: 100,000 requests to objects, 100,000 rows
 * written and 13,000 GB-s, which is 104,000 seconds of an object billed at 128 MB.
 *
 * - **Frames**: Cloudflare counts 20 incoming messages as one request, so 20 frames are a unit. The
 *   heartbeat's pings wake nothing and count nothing.
 * - **A join** and the leave after it: the rows both write. **An open**: the rows of the claim, the
 *   room's record, its end and the place given back; its address counts it at the claim.
 * - **Time awake** (`USE_AWAKE_MS`): an object is billed while it runs, and while it is idle but
 *   can't hibernate. An idle one that could isn't, even before it sleeps, so an open remote nobody
 *   touches uses nothing, and a key's few milliseconds are far under its frame's share. What can
 *   keep a room from its sleep is output a socket hasn't taken: past `USE_OUTPUT` bytes forwarded
 *   without a sleep, the room counts its time too (room.ts), by an alarm each `USE_WATCH_MS` when
 *   nobody speaks. That alarm's own rows are `USE_WATCH`. A room that ends then starts its object
 *   again `USE_CUT_MS` later, which is `USE_CUT`: what was never taken would keep it awake.
 *
 * The room tells its address each `USE_REPORT` units, and the rest when it ends (room.ts). An
 * address has `USE_PER_DAY` units a UTC day (cap.ts): past it, no new room, and a room goes on only
 * within its own share of the day, `roomShare`. Pure: the numbers and two functions.
 */
import { lowered } from './limits';

/** The frames that make a unit. */
export const USE_FRAMES = 20;
export const USE_JOIN = 4;
export const USE_OPEN = 8;
/** A unit of time awake: a hundred-thousandth of the day's 104,000 seconds. */
export const USE_AWAKE_MS = 1_040;
/** The bytes a room forwards without a sleep before its time counts: a 1 MiB backlog kept workerd awake, 512 KiB didn't. */
export const USE_OUTPUT = 256 * 1024;
/** How long a room whose time counts may go on unheard before its alarm counts it. */
export const USE_WATCH_MS = 5 * 60_000;
/** The rows of the alarm moved to that look and back to the room's end, counted as the time starts to. */
export const USE_WATCH = 2;
/** How long a room that ends while its time counts leaves its sockets to hear it, before its object starts again. */
export const USE_CUT_MS = 5_000;
/** The units of those seconds awake, counted with the end. */
export const USE_CUT = 5;
/** The units a room holds before it tells its address: one request and one row for each hundred. */
export const USE_REPORT = 100;
/** An address's units a UTC day, a fifth of the free day: 400,000 frames. */
export const USE_PER_DAY = 20_000;

/** A room's use its address hasn't heard of. */
export interface RoomUse {
  readonly units: number;
  /** The frames since the last whole unit of them. */
  readonly frames: number;
}

export const NO_USE: RoomUse = { units: 0, frames: 0 };

/** `use` with `units` more and `frames` more. */
export function countUse(use: RoomUse, units: number, frames = 0): RoomUse {
  const all = use.frames + frames;
  return { units: use.units + units + Math.floor(all / USE_FRAMES), frames: all % USE_FRAMES };
}

/** An address's day, from `wrangler dev --var` in test:relay: it can only be lowered. */
export function dayUse(env: { readonly LABLO_RELAY_DAY_USE?: string }): number {
  return lowered(env.LABLO_RELAY_DAY_USE, USE_PER_DAY);
}

/** A room's own share of its address's day, a hundredth: what it may use whatever the address's other rooms did. */
export function roomShare(perDay: number): number {
  return perDay / 100;
}
