/**
 * The relay's front (ADR-017): what the worker does before a room's Durable Object.
 *
 * - `GET /v1/health`: 200 `{ok: true}`.
 * - `POST /v1/rooms`: under the address's open limit, its cap of live rooms (step 78y3: a place
 *   claimed from the address's object, cap.ts) and its day's use (step 98d3), a new random 16-byte
 *   id, its room opened with that claim, 201 `{room, exp}`; 429 over any of the three; 500 without
 *   the address key.
 * - `GET /v1/rooms/<room>/<seat>?key=<seat key>` with `Upgrade: websocket`: under the address's
 *   join limit and well-formed, handed to the room as it came; otherwise a socket closed with
 *   4429 or 4400 (a browser can't read a refused upgrade's status). A room that refuses the join
 *   answers a status, and the socket that carries its code is made here too (step 98d4): the room
 *   holds none. Without the upgrade, 426.
 * - `GET /v1/doors/<door>?key=<door key>` with `Upgrade: websocket` (step 79b1, door.ts): a TV
 *   sitting at its door, as a join: the name must be the key's, else 4400.
 * - `POST /v1/doors/<door>/knock` with `{room}` as text (step 79b1): under the knocker's join
 *   limit (429), 256 bytes of UTF-8 JSON at most (400), passed to the door with the knocker's keyed
 *   hash (step 98d3: a limit of its own there): its 202, 404 or 429; 500 without the address key.
 *
 * The address is Cloudflare's `cf-connecting-ip`, used only as the limits' key: as it came for IPv4,
 * by its /64 for IPv6 (`address.ts`, step 77e); the cap's object is named by a keyed hash of that
 * key, never the address. Nothing is logged.
 */
import { concatBytes, toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE, RELAY_KNOCK_MAX_BYTES, relayKnockSchema } from '@lablo/protocol/relay';
import { addressGroup } from '@lablo/protocol/address';
import type { AddressClaim } from './cap';
import { claimRequest, releaseRequest, TICKET_BYTES } from './cap';
import { DOOR_PATH, KNOCK_PATH, knockRequest, readDoorSit, readKnockDoor } from './door';
import { JOIN_PATH, OPEN_PATH, readJoin } from './join';

/** The Workers rate-limit binding's call. */
export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** A room's Durable Object, as the worker reaches it. */
export interface RoomStub {
  fetch(request: Request): Promise<Response>;
}

export interface RelayDeps {
  rooms(room: string): RoomStub;
  /** An address's object (step 78y3), by its name. */
  addresses(name: string): RoomStub;
  /** A door's object (step 79b1), by the door's name. */
  doors(door: string): RoomStub;
  /** The address object's name for a limits key: a keyed hash, or null without the key. */
  addressName(limitKey: string): string | null;
  readonly openLimit: Limiter;
  readonly joinLimit: Limiter;
  random(length: number): Uint8Array;
  /** A 101 whose socket is closed at once with `code`. */
  refuse(code: number, reason: string): Response;
}

const ROOM_BYTES = 16;

/** Every HTTP answer: never cached, readable by the TV's dev app from another origin (no credentials). */
function answer(status: number, body: unknown = null, headers: Record<string, string> = {}): Response {
  const all = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', ...headers };
  return body === null ? new Response(null, { status, headers: all }) : Response.json(body, { status, headers: all });
}

function address(request: Request): string {
  return addressGroup(request.headers.get('cf-connecting-ip'));
}

/** Over the open limit, at the cap or past the day's use: the same answer, so a client needs one way to wait. */
function tooMany(): Response {
  return answer(429, null, { 'Retry-After': '60' });
}

async function openRoom(request: Request, deps: RelayDeps): Promise<Response> {
  const key = address(request);
  if (!(await deps.openLimit.limit({ key })).success) return tooMany();
  const name = deps.addressName(key);
  if (name === null) return answer(500);
  const room = toBase64Url(deps.random(ROOM_BYTES));
  const claim: AddressClaim = { address: name, ticket: toBase64Url(deps.random(TICKET_BYTES)) };
  const claimed = await deps.addresses(name).fetch(claimRequest(claim.ticket));
  if (claimed.status === 409) return tooMany();
  if (claimed.status !== 200) return answer(500);
  const opened = await deps.rooms(room).fetch(new Request(`https://room${OPEN_PATH}`, { method: 'POST', body: JSON.stringify(claim) }));
  if (opened.status !== 200) {
    await deps.addresses(name).fetch(releaseRequest(claim.ticket, 0));
    return answer(500);
  }
  const { exp } = (await opened.json()) as { exp: number };
  return answer(201, { room, exp });
}

/** An object's refusal of a join or a sit (room.ts, door.ts) as the close its client reads; its 101 as it is. */
function seated(answered: Response, deps: RelayDeps): Response {
  if (answered.status === 400) return deps.refuse(RELAY_CLOSE.badRequest, 'malformed');
  if (answered.status === 404) return deps.refuse(RELAY_CLOSE.noRoom, 'no room');
  if (answered.status === 409) return deps.refuse(RELAY_CLOSE.seatTaken, 'seat taken');
  return answered;
}

/** A sit at a door (step 79b1): a join's rules, and the door's object checks the key again. */
async function sitAtDoor(request: Request, url: URL, deps: RelayDeps): Promise<Response> {
  if (request.method !== 'GET') return answer(405, null, { Allow: 'GET' });
  if ((request.headers.get('Upgrade') ?? '').toLowerCase() !== 'websocket') return answer(426, null, { Upgrade: 'websocket' });
  if (!(await deps.joinLimit.limit({ key: address(request) })).success) return deps.refuse(RELAY_CLOSE.tooMany, 'too many');
  const sit = readDoorSit(url);
  if (sit === null) return deps.refuse(RELAY_CLOSE.badRequest, 'malformed');
  return seated(await deps.doors(sit.door).fetch(request), deps);
}

/** The body as UTF-8 text when it is `max` bytes at most and decodes; otherwise null. */
async function cappedText(request: Request, max: number): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body !== null) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(chunks.reduce(concatBytes, new Uint8Array(0)));
  } catch {
    return null;
  }
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** A knock (step 79b1): under the knocker's join limit, the room passed to the door's object. */
async function knockOnDoor(request: Request, url: URL, deps: RelayDeps): Promise<Response> {
  if (request.method !== 'POST') return answer(405, null, { Allow: 'POST' });
  const key = address(request);
  if (!(await deps.joinLimit.limit({ key })).success) return tooMany();
  const from = deps.addressName(key);
  if (from === null) return answer(500);
  const door = readKnockDoor(url);
  const text = await cappedText(request, RELAY_KNOCK_MAX_BYTES);
  const knock = text === null ? null : relayKnockSchema.safeParse(readJson(text));
  if (door === null || knock === null || !knock.success) return answer(400);
  const status = (await deps.doors(door).fetch(knockRequest(knock.data.room, from))).status;
  if (status === 429) return tooMany();
  return status === 202 || status === 404 ? answer(status) : answer(500);
}

async function joinRoom(request: Request, url: URL, deps: RelayDeps): Promise<Response> {
  if (request.method !== 'GET') return answer(405, null, { Allow: 'GET' });
  if ((request.headers.get('Upgrade') ?? '').toLowerCase() !== 'websocket') return answer(426, null, { Upgrade: 'websocket' });
  if (!(await deps.joinLimit.limit({ key: address(request) })).success) return deps.refuse(RELAY_CLOSE.tooMany, 'too many');
  const join = readJoin(url);
  if (join === null) return deps.refuse(RELAY_CLOSE.badRequest, 'malformed');
  return seated(await deps.rooms(join.room).fetch(request), deps);
}

export async function handle(request: Request, deps: RelayDeps): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/v1/health') return answer(200, { ok: true });
  if (url.pathname === '/v1/rooms') return request.method === 'POST' ? openRoom(request, deps) : answer(405, null, { Allow: 'POST' });
  if (JOIN_PATH.test(url.pathname)) return joinRoom(request, url, deps);
  if (DOOR_PATH.test(url.pathname)) return sitAtDoor(request, url, deps);
  if (KNOCK_PATH.test(url.pathname)) return knockOnDoor(request, url, deps);
  return answer(404);
}
