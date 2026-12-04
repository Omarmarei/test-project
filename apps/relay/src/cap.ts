/**
 * The relay's cost guard (ADR-017 "Abuse and load", RELAY step 78y3): at most `ROOMS_PER_ADDRESS`
 * live rooms per address, counted by a Durable Object per address (`Address` in worker.ts). Its
 * logic runs over the room's narrow storage interface, so the unit tests run it with fakes.
 *
 * - **Its name:** `addressName`, the HMAC-SHA256 of the limits' key (`rateKey`: IPv6 by its /64)
 *   under the Worker secret `LABLO_RELAY_ADDRESS_KEY`, never the address: an unkeyed hash of an
 *   IPv4 address could be guessed back. Without a key of 32 characters or more, no name: the
 *   relay opens no room.
 * - **What it keeps:** per live room, a random ticket (not the room's id) and when its place runs
 *   out (`until`: the claim's time plus the room's TTL), in one record; nothing once the address
 *   has no live room.
 * - **Its requests**, from the worker: `POST /claim {ticket}` before a room opens (200, or 409 at the
 *   cap, writing nothing), and `POST /release {ticket}` from the room when it ends (204).
 * - **Its alarm**, at the earliest `until`: drops the places past their end, in case a room's
 *   release was lost. A claim drops them too before counting.
 */
import { hmacSha256, toBase64Url, utf8 } from '@lablo/crypto';
import { lowered, ROOMS_PER_ADDRESS } from './limits';
import type { RoomStorage } from './room';

export const CLAIM_PATH = '/claim';
export const RELEASE_PATH = '/release';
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

/** Each live room's ticket, with the time its place runs out. */
interface AddressRecord {
  readonly rooms: Record<string, number>;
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

/** The worker's request for `ticket`'s place. */
export function claimRequest(ticket: string): Request {
  return new Request(`https://address${CLAIM_PATH}`, { method: 'POST', body: JSON.stringify({ ticket }) });
}

/** The request that gives `ticket`'s place back. */
export function releaseRequest(ticket: string): Request {
  return new Request(`https://address${RELEASE_PATH}`, { method: 'POST', body: JSON.stringify({ ticket }) });
}

/** The places still live at `now`. */
function live(rooms: Record<string, number>, now: number): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const [ticket, until] of Object.entries(rooms)) if (until > now) kept[ticket] = until;
  return kept;
}

function earliest(rooms: Record<string, number>): number {
  return Math.min(...Object.values(rooms));
}

export class AddressCore {
  constructor(
    private readonly storage: RoomStorage,
    private readonly now: () => number,
    private readonly ttlMs: number,
    private readonly cap: number,
  ) {}

  /** Takes a place for `ticket`: false at the cap, writing nothing then. */
  async claim(ticket: string): Promise<boolean> {
    const now = this.now();
    const rooms = live(await this.rooms(), now);
    if (Object.keys(rooms).length >= this.cap) return false;
    rooms[ticket] = now + this.ttlMs;
    await this.storage.put<AddressRecord>(RECORD, { rooms });
    await this.storage.setAlarm(earliest(rooms));
    return true;
  }

  /** Gives `ticket`'s place back; an unknown ticket (released already, or swept) changes nothing. */
  async release(ticket: string): Promise<void> {
    const rooms = await this.rooms();
    if (rooms[ticket] === undefined) return;
    delete rooms[ticket];
    if (Object.keys(rooms).length === 0) return this.clear();
    // The alarm stays: it is at or before the earliest place left.
    await this.storage.put<AddressRecord>(RECORD, { rooms });
  }

  /** The one alarm: drops the places past their end, then waits for the earliest left. */
  async alarm(): Promise<void> {
    const rooms = live(await this.rooms(), this.now());
    if (Object.keys(rooms).length === 0) return this.clear();
    await this.storage.put<AddressRecord>(RECORD, { rooms });
    await this.storage.setAlarm(earliest(rooms));
  }

  private async rooms(): Promise<Record<string, number>> {
    return (await this.storage.get<AddressRecord>(RECORD))?.rooms ?? {};
  }

  /** No live room: nothing stored, no alarm. */
  private async clear(): Promise<void> {
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }
}

/** The address object's requests: a claim (200 or 409) and a release (204). */
export async function addressFetch(core: AddressCore, request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (request.method !== 'POST' || (path !== CLAIM_PATH && path !== RELEASE_PATH)) return new Response(null, { status: 404 });
  const ticket = readTicket(await request.json().catch(() => null));
  if (ticket === null) return new Response(null, { status: 400 });
  if (path === RELEASE_PATH) {
    await core.release(ticket);
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: (await core.claim(ticket)) ? 200 : 409 });
}
