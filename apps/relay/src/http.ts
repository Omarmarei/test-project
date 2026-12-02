/**
 * The relay's front (ADR-017): what the worker does before a room's Durable Object.
 *
 * - `GET /v1/health`: 200 `{ok: true}`.
 * - `POST /v1/rooms`: under the address's open limit, a new random 16-byte id, its room opened,
 *   201 `{room, exp}`; 429 over the limit.
 * - `GET /v1/rooms/<room>/<seat>?key=<seat key>` with `Upgrade: websocket`: under the address's
 *   join limit and well-formed, handed to the room as it came; otherwise a socket closed with
 *   4429 or 4400 (a browser can't read a refused upgrade's status). Without the upgrade, 426.
 *
 * The address is Cloudflare's `cf-connecting-ip`, used only as the limits' key: as it came for IPv4,
 * by its /64 for IPv6 (`address.ts`, step 77e). Nothing is logged.
 */
import { toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE } from '@lablo/protocol/relay';
import { rateKey } from './address';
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

async function openRoom(request: Request, deps: RelayDeps): Promise<Response> {
  if (!(await deps.openLimit.limit({ key: address(request) })).success) return answer(429, null, { 'Retry-After': '60' });
  const room = toBase64Url(deps.random(ROOM_BYTES));
  const opened = await deps.rooms(room).fetch(new Request(`https://room${OPEN_PATH}`, { method: 'POST' }));
  if (opened.status !== 200) return answer(500);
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
