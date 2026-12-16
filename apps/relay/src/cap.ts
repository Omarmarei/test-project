/**
 * The relay's cost guard (ADR-017 "Abuse and load", RELAY step 78y3): at most `ROOMS_PER_ADDRESS`
 * live rooms per address, and `USE_PER_DAY` units of use a UTC day (use.ts, step 98d3), counted by a
 * Durable Object per address (`Address` in worker.ts). Its logic runs over the room's narrow storage
 * interface, so the unit tests run it with fakes.
 *
 * - **Its name:** `addressName`, the HMAC-SHA256 of the limits' key (`rateKey`: IPv6 by its /64)
 *   under the Worker secret `LABLO_RELAY_ADDRESS_KEY`, never the address: an unkeyed hash of an
 *   IPv4 address could be guessed back. Without a key of 32 characters or more, no name: the
 *   relay opens no room.
 * - **What it keeps:** per live room, a random ticket (not the room's id) and when its place runs
 *   out (`until`: the claim's time plus the room's TTL) and the use it told, and the day's use as one
 *   number, in one record; nothing once the address has no live room and the UTC day is over.
 * - **Its requests**, from the worker: `POST /claim {ticket}` before a room opens (200, or 409 at the
 *   cap or past the day's use, writing nothing); from the room, `POST /spend {ticket, units}` as it
 *   runs (204, or 409 once both the day's use and the room's own share of it, `roomShare`, are
 *   reached: the room ends) and `POST /release {ticket, units}` when it ends (204). The share keeps
 *   one room's use from ending the others behind a shared address (step 98d4).
 * - **Its alarm**, at the earliest `until`: drops the places past their end, in case a room's
 *   release was lost. A claim drops them too before counting. With no live room, at the day's end:
 *   nothing is left then.
 */
import { hmacSha256, toBase64Url, utf8 } from '@lablo/crypto';
import { lowered, ROOMS_PER_ADDRESS } from './limits';
import type { RoomStorage } from './room';
import { roomShare, USE_OPEN } from './use';

export const CLAIM_PATH = '/claim';
export const SPEND_PATH = '/spend';
export const RELEASE_PATH = '/release';
/** A UTC day. */
export const DAY_MS = 86_400_000;
/** A ticket's random bytes. */
export const TICKET_BYTES = 16;
/** The shortest address key: 32 characters (step 34 sets 32 random bytes as base64). */
const KEY_MIN_LENGTH = 32;

const TICKET = /^[A-Za-z0-9_-]{22}$/;
const NAME = /^[A-Za-z0-9_-]{43}$/;
const RECORD = 'rooms';

/** A room's place at its address: the address object's name and the room's ticket. */
export interface AddressClaim {
  readonly address: string;
  readonly ticket: string;
}

interface AddressRecord {
  /** Each live room's ticket, with the time its place runs out. */
  readonly rooms: Record<string, number>;
  /** The use each live room has told since it opened (step 98d4); none for a room that told none. */
  readonly told?: Record<string, number>;
  /** The UTC day `units` were used in, and how many (step 98d3). A record from before has neither. */
  readonly day?: number;
  readonly units?: number;
}

/** The record as it counts at one moment: the places still live, and that day's use. */
interface AddressNow {
  readonly rooms: Record<string, number>;
  readonly told: Record<string, number>;
  readonly day: number;
  readonly units: number;
}

/** The cap, from `wrangler dev --var` in test:relay and load:relay: it can only be lowered. */
export function roomCap(env: { readonly LABLO_RELAY_ROOM_CAP?: string }): number {
  return lowered(env.LABLO_RELAY_ROOM_CAP, ROOMS_PER_ADDRESS);
}

/** The address object's name for a limits key, or null without a usable key. */
export function addressName(key: string | undefined, limitKey: string): string | null {
  if (key === undefined || key.length < KEY_MIN_LENGTH) return null;
  return toBase64Url(hmacSha256(utf8(key), utf8(limitKey)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** A well-formed claim from a room's open, or null. */
export function readClaim(body: unknown): AddressClaim | null {
  if (!isRecord(body)) return null;
  const { address, ticket } = body;
  if (typeof address !== 'string' || !NAME.test(address) || typeof ticket !== 'string' || !TICKET.test(ticket)) return null;
  return { address, ticket };
}

function readTicket(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const { ticket } = body;
  return typeof ticket === 'string' && TICKET.test(ticket) ? ticket : null;
}

/** A whole number of units, 0 or more, or null. */
function readUnits(body: unknown): number | null {
  if (!isRecord(body)) return null;
  const { units } = body;
  return typeof units === 'number' && Number.isSafeInteger(units) && units >= 0 ? units : null;
}

/** The worker's request for `ticket`'s place. */
export function claimRequest(ticket: string): Request {
  return new Request(`https://address${CLAIM_PATH}`, { method: 'POST', body: JSON.stringify({ ticket }) });
}

/** The request that adds the `units` of `ticket`'s live room to the day. */
export function spendRequest(ticket: string, units: number): Request {
  return new Request(`https://address${SPEND_PATH}`, { method: 'POST', body: JSON.stringify({ ticket, units }) });
}

/** The request that gives `ticket`'s place back, with the use not told before. */
export function releaseRequest(ticket: string, units: number): Request {
  return new Request(`https://address${RELEASE_PATH}`, { method: 'POST', body: JSON.stringify({ ticket, units }) });
}

/** The places still live at `now`. */
function live(rooms: Record<string, number>, now: number): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const [ticket, until] of Object.entries(rooms)) if (until > now) kept[ticket] = until;
  return kept;
}

/** When the record next changes by itself: the earliest place's end, or with no room the day's. */
function nextChange(at: AddressNow): number {
  const ends = Object.values(at.rooms);
  return ends.length > 0 ? Math.min(...ends) : (at.day + 1) * DAY_MS;
}

export class AddressCore {
  constructor(
    private readonly storage: RoomStorage,
    private readonly now: () => number,
    private readonly ttlMs: number,
    private readonly cap: number,
    private readonly perDay: number,
  ) {}

  /** Takes a place for `ticket`, whose open counts in the day's use: false at the cap or past the day's use, writing nothing then. */
  async claim(ticket: string): Promise<boolean> {
    const now = this.now();
    const at = await this.read(now);
    if (Object.keys(at.rooms).length >= this.cap || at.units >= this.perDay) return false;
    const next: AddressNow = { ...at, rooms: { ...at.rooms, [ticket]: now + this.ttlMs }, units: at.units + USE_OPEN };
    await this.storage.put<AddressRecord>(RECORD, next);
    await this.storage.setAlarm(nextChange(next));
    return true;
  }

  /** Adds the `units` of `ticket`'s room to the day and to its own: false once the day's use and the room's share of it are both reached. */
  async spend(ticket: string, units: number): Promise<boolean> {
    const at = await this.read(this.now());
    const own = (at.told[ticket] ?? 0) + units;
    const placed = at.rooms[ticket] !== undefined;
    const next: AddressNow = { ...at, units: at.units + units, told: placed ? { ...at.told, [ticket]: own } : at.told };
    await this.storage.put<AddressRecord>(RECORD, next);
    // With a live room its alarm is set already, at or before the earliest place.
    if (Object.keys(next.rooms).length === 0) await this.storage.setAlarm(nextChange(next));
    return next.units < this.perDay || (placed && own < roomShare(this.perDay));
  }

  /** Gives `ticket`'s place back and adds its last `units`; an unknown ticket (released already, or swept) with none changes nothing. */
  async release(ticket: string, units: number): Promise<void> {
    const at = await this.read(this.now());
    if (at.rooms[ticket] === undefined && units === 0) return;
    const rooms = { ...at.rooms };
    const told = { ...at.told };
    delete rooms[ticket];
    delete told[ticket];
    await this.keep({ ...at, rooms, told, units: at.units + units }, Object.keys(rooms).length === 0);
  }

  /** The one alarm: drops the places past their end and a day that is over, then waits for what ends next. */
  async alarm(): Promise<void> {
    await this.keep(await this.read(this.now()), true);
  }

  /** The record as it counts at `now`: a place past its end, or the use of a day before, counts no more. */
  private async read(now: number): Promise<AddressNow> {
    const record = await this.storage.get<AddressRecord>(RECORD);
    const day = Math.floor(now / DAY_MS);
    const rooms = live(record?.rooms ?? {}, now);
    const told = Object.fromEntries(Object.entries(record?.told ?? {}).filter(([ticket]) => rooms[ticket] !== undefined));
    return { rooms, told, day, units: record?.day === day ? (record.units ?? 0) : 0 };
  }

  /** Stores `at`, its alarm moved when asked; with no live room and no use today, nothing is stored and no alarm set. */
  private async keep(at: AddressNow, moveAlarm: boolean): Promise<void> {
    if (Object.keys(at.rooms).length === 0 && at.units === 0) {
      await this.storage.deleteAlarm();
      await this.storage.deleteAll();
      return;
    }
    await this.storage.put<AddressRecord>(RECORD, at);
    if (moveAlarm) await this.storage.setAlarm(nextChange(at));
  }
}

/** The address object's requests: a claim (200 or 409), a room's use (204 or 409) and a release (204). */
export async function addressFetch(core: AddressCore, request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (request.method !== 'POST' || (path !== CLAIM_PATH && path !== SPEND_PATH && path !== RELEASE_PATH)) return new Response(null, { status: 404 });
  const body: unknown = await request.json().catch(() => null);
  const units = readUnits(body);
  const ticket = readTicket(body);
  if (ticket === null) return new Response(null, { status: 400 });
  if (path === CLAIM_PATH) return new Response(null, { status: (await core.claim(ticket)) ? 200 : 409 });
  if (units === null) return new Response(null, { status: 400 });
  if (path === SPEND_PATH) return new Response(null, { status: (await core.spend(ticket, units)) ? 204 : 409 });
  await core.release(ticket, units);
  return new Response(null, { status: 204 });
}
