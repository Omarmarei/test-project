/**
 * The relay's front (ADR-017): what the worker does before a room's Durable Object.
 *
 * - `GET /v1/health`: 200 `{ok: true}`.
 * - `POST /v1/rooms`: under the address's open limit and its cap of live rooms (step 78y3: a place
 *   claimed from the address's object, cap.ts), a new random 16-byte id, its room opened with that
 *   claim, 201 `{room, exp}`; 429 over the limit or at the cap; 500 without the address key.
 * - `GET /v1/rooms/<room>/<seat>?key=<seat key>` with `Upgrade: websocket`: under the address's
 *   join limit and well-formed, handed to the room as it came; otherwise a socket closed with
 *   4429 or 4400 (a browser can't read a refused upgrade's status). Without the upgrade, 426.
 *
 * The address is Cloudflare's `cf-connecting-ip`, used only as the limits' key: as it came for IPv4,
 * by its /64 for IPv6 (`address.ts`, step 77e); the cap's object is named by a keyed hash of that
 * key, never the address. Nothing is logged.
 */
import { toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE } from '@lablo/protocol/relay';
import { rateKey } from './address';
import type { AddressClaim } from './cap';
import { claimRequest, releaseRequest, TICKET_BYTES } from './cap';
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
  return rateKey(request.headers.get('cf-connecting-ip'));
}

/** Over the open limit or at the cap: the same answer, so a client needs one way to wait. */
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
    await deps.addresses(name).fetch(releaseRequest(claim.ticket));
    return answer(500);
  }
  const { exp } = (await opened.json()) as { exp: number };
  return answer(201, { room, exp });
}

async function joinRoom(request: Request, url: URL, deps: RelayDeps): Promise<Response> {
  if (request.method !== 'GET') return answer(405, null, { Allow: 'GET' });
  if ((request.headers.get('Upgrade') ?? '').toLowerCase() !== 'websocket') return answer(426, null, { Upgrade: 'websocket' });
  if (!(await deps.joinLimit.limit({ key: address(request) })).success) return deps.refuse(RELAY_CLOSE.tooMany, 'too many');
  const join = readJoin(url);
  if (join === null) return deps.refuse(RELAY_CLOSE.badRequest, 'malformed');
  return deps.rooms(join.room).fetch(request);
}

export async function handle(request: Request, deps: RelayDeps): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/v1/health') return answer(200, { ok: true });
  if (url.pathname === '/v1/rooms') return request.method === 'POST' ? openRoom(request, deps) : answer(405, null, { Allow: 'POST' });
  if (JOIN_PATH.test(url.pathname)) return joinRoom(request, url, deps);
  return answer(404);
}
