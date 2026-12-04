import { toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE, relayOpenResponseSchema } from '@lablo/protocol/relay';
import { describe, expect, it } from 'vitest';
import type { FakeSocket } from './fakes';
import { FakeState, fakePair } from './fakes';
import { AddressCore, addressFetch, addressName, RELEASE_PATH, releaseRequest } from './cap';
import type { Limiter, RelayDeps, RoomStub } from './http';
import { handle } from './http';
import { RoomCore, roomFetch } from './room';

const T0 = 1795000000000;
const EXP = T0 + 12 * 60 * 60000;
const ROOM = 'rrrrrrrrrrrrrrrrrrrrrQ';
const KEY = 'tttttttttttttttttttttg';
const BASE = 'https://relay.example';
const ADDRESS_KEY = 'a'.repeat(32);

/** A limiter that says yes `allow` times, and records each key it was asked about. */
function limiter(allow = Infinity): Limiter & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }) => {
      keys.push(key);
      return { success: keys.length <= allow };
    },
  };
}

interface Harness {
  deps: RelayDeps;
  /** Every request a room was sent, with the room's id. */
  sent: Array<{ room: string; method: string; url: string }>;
  /** The body of each room's open. */
  opens: unknown[];
  /** Every request an address object was sent (step 78y3): its name, the path and the ticket. */
  claims: Array<{ address: string; path: string; ticket: string }>;
  /** The order of the requests: `claim`, `release` and `room`. */
  log: string[];
  refused: Array<{ code: number; reason: string }>;
  openLimit: ReturnType<typeof limiter>;
  joinLimit: ReturnType<typeof limiter>;
}

interface HarnessOptions {
  open?: number;
  join?: number;
  /** Each address object's cap of live rooms. */
  rooms?: number;
  /** The status a claim gets instead (an address object that fails). */
  claimStatus?: number;
  /** The address key; null for none. */
  key?: string | null;
}

/** The nth random draw: n counting from 1, so the room's id is the first draw and the ticket the second. */
function draw(n: number, length = 16): string {
  return toBase64Url(Uint8Array.from({ length }, (_, i) => i * 7 + n));
}

/** The worker's dependencies, each room answering with `answer`, each address object keeping its tickets. */
function harness(answer: (request: Request) => Response | Promise<Response> = () => Response.json({ exp: EXP }), options: HarnessOptions = {}): Harness {
  const sent: Harness['sent'] = [];
  const opens: unknown[] = [];
  const claims: Harness['claims'] = [];
  const log: string[] = [];
  const refused: Harness['refused'] = [];
  const openLimit = limiter(options.open);
  const joinLimit = limiter(options.join);
  const held = new Map<string, Set<string>>();
  const rooms = (room: string): RoomStub => ({
    fetch: async (request: Request) => {
      sent.push({ room, method: request.method, url: request.url });
      log.push('room');
      if (request.method === 'POST') opens.push(await request.clone().json());
      return answer(request);
    },
  });
  const addresses = (address: string): RoomStub => ({
    fetch: async (request: Request) => {
      const path = new URL(request.url).pathname;
      const { ticket } = (await request.json()) as { ticket: string };
      claims.push({ address, path, ticket });
      log.push(path.slice(1));
      const tickets = held.get(address) ?? new Set<string>();
      held.set(address, tickets);
      if (path === RELEASE_PATH) {
        tickets.delete(ticket);
        return new Response(null, { status: 204 });
      }
      if (options.claimStatus !== undefined) return new Response(null, { status: options.claimStatus });
      if (tickets.size >= (options.rooms ?? Infinity)) return new Response(null, { status: 409 });
      tickets.add(ticket);
      return new Response(null, { status: 200 });
    },
  });
  const key = options.key === undefined ? ADDRESS_KEY : options.key;
  let draws = 0;
  const deps: RelayDeps = {
    rooms,
    addresses,
    addressName: (limitKey) => (key === null ? null : addressName(key, limitKey)),
    openLimit,
    joinLimit,
    random: (length) => {
      draws += 1;
      return Uint8Array.from({ length }, (_, i) => i * 7 + draws);
    },
    refuse: (code, reason) => {
      refused.push({ code, reason });
      return new Response(null, { status: 200, headers: { 'x-refused': String(code) } });
    },
  };
  return { deps, sent, opens, claims, log, refused, openLimit, joinLimit };
}

function upgrade(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${BASE}${path}`, { headers: { Upgrade: 'websocket', 'cf-connecting-ip': '203.0.113.9', ...headers } });
}

function expectOpenHeaders(response: Response): void {
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('access-control-allow-origin')).toBe('*');
}

describe('the health check', () => {
  it('answers ok without touching a room', async () => {
    const h = harness();
    const response = await handle(new Request(`${BASE}/v1/health`), h.deps);
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expectOpenHeaders(response);
    expect(h.sent).toEqual([]);
  });
});

describe('opening a room', () => {
  it('makes a random 16-byte id, opens its room and answers 201 with its end', async () => {
    const h = harness();
    const response = await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } }), h.deps);
    const body = await response.json();
    const room = draw(1);
    expect([response.status, body]).toEqual([201, { room, exp: EXP }]);
    expect(relayOpenResponseSchema.safeParse(body).success).toBe(true);
    expectOpenHeaders(response);
    expect(h.sent).toEqual([{ room, method: 'POST', url: 'https://room/open' }]);
    expect(h.openLimit.keys).toEqual(['203.0.113.9']);
    expect(h.joinLimit.keys).toEqual([]);
  });

  it("claims a place from the address's object first, with a ticket of its own, and gives the room that claim (step 78y3)", async () => {
    const h = harness();
    await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } }), h.deps);
    const name = addressName(ADDRESS_KEY, '203.0.113.9');
    const ticket = draw(2);
    expect(h.log).toEqual(['claim', 'room']);
    expect(h.claims).toEqual([{ address: name, path: '/claim', ticket }]);
    expect(h.opens).toEqual([{ address: name, ticket }]);
    // The ticket is not the room's id.
    expect(ticket).not.toBe(h.sent[0]!.room);
  });

  it("answers 429 at the address's cap of live rooms, as the open limit does, and opens no room (step 78y3)", async () => {
    const h = harness(undefined, { rooms: 2 });
    const post = (address: string): Request => new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': address } });
    expect([(await handle(post('203.0.113.9'), h.deps)).status, (await handle(post('203.0.113.9'), h.deps)).status]).toEqual([201, 201]);
    const refused = await handle(post('203.0.113.9'), h.deps);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('60');
    expectOpenHeaders(refused);
    expect(await refused.text()).toBe('');
    expect(h.sent).toHaveLength(2);
    // Another address has places of its own.
    expect((await handle(post('203.0.113.10'), h.deps)).status).toBe(201);
    expect(h.sent).toHaveLength(3);
  });

  it("answers 429 over the address's limit, and neither claims nor opens anything", async () => {
    const h = harness(undefined, { open: 1 });
    const post = (): Request => new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } });
    expect((await handle(post(), h.deps)).status).toBe(201);
    const refused = await handle(post(), h.deps);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('60');
    expectOpenHeaders(refused);
    expect(h.sent).toHaveLength(1);
    expect(h.claims).toHaveLength(1);
  });

  it('counts requests without an address under one key', async () => {
    const h = harness();
    await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST' }), h.deps);
    expect(h.openLimit.keys).toEqual(['unknown']);
    expect(h.claims.map((claim) => claim.address)).toEqual([addressName(ADDRESS_KEY, 'unknown')]);
  });

  it('counts an IPv6 address by its /64, and an IPv4-mapped one as its IPv4 address (step 77e), in the limit and the cap alike', async () => {
    const h = harness();
    for (const address of ['2001:db8:77:1::1', '2001:db8:77:1:abcd::2', '2001:db8:77:2::1', '::ffff:203.0.113.9']) {
      await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': address } }), h.deps);
    }
    expect(h.openLimit.keys).toEqual(['2001:db8:77:1::/64', '2001:db8:77:1::/64', '2001:db8:77:2::/64', '203.0.113.9']);
    expect(h.claims.map((claim) => claim.address)).toEqual(h.openLimit.keys.map((key) => addressName(ADDRESS_KEY, key)));
  });

  it("answers 500 when the room won't open (an id that exists already), and gives its place back", async () => {
    const h = harness(() => new Response(null, { status: 409 }));
    expect((await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST' }), h.deps)).status).toBe(500);
    const ticket = draw(2);
    expect(h.claims.map((claim) => [claim.path, claim.ticket])).toEqual([
      ['/claim', ticket],
      ['/release', ticket],
    ]);
    expect(h.log).toEqual(['claim', 'room', 'release']);
  });

  it('answers 500 without the address key, and neither claims nor opens anything', async () => {
    const h = harness(undefined, { key: null });
    const response = await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST' }), h.deps);
    expect(response.status).toBe(500);
    expectOpenHeaders(response);
    expect([h.claims, h.sent]).toEqual([[], []]);
  });

  it("answers 500 when the address's object fails, and opens no room", async () => {
    const h = harness(undefined, { claimStatus: 500 });
    expect((await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST' }), h.deps)).status).toBe(500);
    expect(h.sent).toEqual([]);
  });

  it('answers 405 to any other method', async () => {
    const h = harness();
    const response = await handle(new Request(`${BASE}/v1/rooms`), h.deps);
    expect([response.status, response.headers.get('allow')]).toEqual([405, 'POST']);
    expect(h.sent).toEqual([]);
  });
});

describe('joining a room', () => {
  it("hands a well-formed upgrade to the room's object as it came", async () => {
    const h = harness(() => new Response(null, { status: 200, headers: { 'x-room': 'answered' } }));
    const response = await handle(upgrade(`/v1/rooms/${ROOM}/tv?key=${KEY}`), h.deps);
    expect(response.headers.get('x-room')).toBe('answered');
    expect(h.sent).toEqual([{ room: ROOM, method: 'GET', url: `${BASE}/v1/rooms/${ROOM}/tv?key=${KEY}` }]);
    expect(h.joinLimit.keys).toEqual(['203.0.113.9']);
    expect(h.refused).toEqual([]);
  });

  it('counts a join from an IPv6 address by its /64 (step 77e)', async () => {
    const h = harness(() => new Response(null, { status: 200 }));
    await handle(upgrade(`/v1/rooms/${ROOM}/phone?key=${KEY}`, { 'cf-connecting-ip': '2001:DB8:77:1:5:6:7:8' }), h.deps);
    await handle(upgrade(`/v1/rooms/${ROOM}/phone?key=${KEY}`, { 'cf-connecting-ip': 'nonsense' }), h.deps);
    await handle(new Request(`${BASE}/v1/rooms/${ROOM}/phone?key=${KEY}`, { headers: { Upgrade: 'websocket' } }), h.deps);
    expect(h.joinLimit.keys).toEqual(['2001:db8:77:1::/64', 'nonsense', 'unknown']);
  });

  it('answers 426 to a join that is not a WebSocket upgrade', async () => {
    const h = harness();
    const response = await handle(new Request(`${BASE}/v1/rooms/${ROOM}/tv?key=${KEY}`), h.deps);
    expect([response.status, response.headers.get('upgrade')]).toEqual([426, 'websocket']);
    expect(h.sent).toEqual([]);
  });

  it("closes with 4429 over the address's limit, before reading the join", async () => {
    const h = harness(undefined, { join: 1 });
    await handle(upgrade(`/v1/rooms/${ROOM}/tv?key=${KEY}`), h.deps);
    await handle(upgrade(`/v1/rooms/${ROOM}/phone?key=${KEY}`), h.deps);
    await handle(upgrade('/v1/rooms/x/y'), h.deps);
    expect(h.refused.map((r) => r.code)).toEqual([RELAY_CLOSE.tooMany, RELAY_CLOSE.tooMany]);
    expect(h.sent).toHaveLength(1);
  });

  it.each([
    ['a short room id', `/v1/rooms/${ROOM.slice(1)}/tv?key=${KEY}`],
    ['a 32-byte room id', `/v1/rooms/${'x'.repeat(42)}w/tv?key=${KEY}`],
    ['an unknown seat', `/v1/rooms/${ROOM}/admin?key=${KEY}`],
    ['no seat key', `/v1/rooms/${ROOM}/tv`],
    ['a malformed seat key', `/v1/rooms/${ROOM}/phone?key=${KEY}=`],
  ])('closes with 4400 for %s, and never reaches a room', async (_, path) => {
    const h = harness();
    await handle(upgrade(path), h.deps);
    expect(h.refused.map((r) => r.code)).toEqual([RELAY_CLOSE.badRequest]);
    expect(h.sent).toEqual([]);
  });

  it('answers 405 to a join that is not a GET', async () => {
    const h = harness();
    const response = await handle(new Request(`${BASE}/v1/rooms/${ROOM}/tv?key=${KEY}`, { method: 'POST', headers: { Upgrade: 'websocket' } }), h.deps);
    expect(response.status).toBe(405);
    expect(h.sent).toEqual([]);
  });
});

describe('anything else', () => {
  it.each(['/', '/v1', '/v1/rooms/', `/v1/rooms/${ROOM}`, `/v1/rooms/${ROOM}/tv/more`, '/open', '/v1/pair'])('answers 404 for %s', async (path) => {
    const h = harness();
    const response = await handle(upgrade(path), h.deps);
    expect(response.status).toBe(404);
    expectOpenHeaders(response);
    expect([h.sent, h.refused]).toEqual([[], []]);
  });
});

describe('the worker and its rooms, in one process', () => {
  it('opens a room, seats a TV and a phone, and carries a frame between them', async () => {
    const rooms = new Map<string, RoomCore<FakeSocket>>();
    const made: FakeSocket[] = [];
    const h = harness();
    const deps: RelayDeps = {
      ...h.deps,
      rooms: (room) => ({
        fetch: (request) => {
          let core = rooms.get(room);
          if (core === undefined) rooms.set(room, (core = new RoomCore(new FakeState(), () => T0)));
          return roomFetch(core, request, fakePair(made));
        },
      }),
    };
    const opened = relayOpenResponseSchema.parse(await (await handle(new Request(`${BASE}/v1/rooms`, { method: 'POST' }), deps)).json());
    expect(opened.exp).toBe(EXP);
    await handle(upgrade(`/v1/rooms/${opened.room}/tv?key=${KEY}`), deps);
    await handle(upgrade(`/v1/rooms/${opened.room}/phone?key=pppppppppppppppppppppw`), deps);
    // A room nobody opened.
    await handle(upgrade(`/v1/rooms/${ROOM}/phone?key=pppppppppppppppppppppw`), deps);
    const [tv, phone, stranger] = made;
    expect(stranger!.closedWith).toBe(RELAY_CLOSE.noRoom);
    await rooms.get(opened.room)!.message(tv!, new Uint8Array(48).fill(5).buffer);
    expect(phone!.frames()).toEqual([new Uint8Array(48).fill(5)]);
    expect(phone!.notices()).toEqual([{ t: 'state', peer: true, exp: EXP }]);
  });

  it("holds an address to its cap, and a room's end gives its place back (step 78y3)", async () => {
    let now = T0;
    const rooms = new Map<string, RoomCore<FakeSocket>>();
    const states = new Map<string, FakeState>();
    const addresses = new Map<string, AddressCore>();
    const addressOf = (name: string): AddressCore => {
      let core = addresses.get(name);
      if (core === undefined) addresses.set(name, (core = new AddressCore(new FakeState().storage, () => now, 12 * 60 * 60000, 1)));
      return core;
    };
    const h = harness();
    const deps: RelayDeps = {
      ...h.deps,
      addresses: (name) => ({ fetch: (request) => addressFetch(addressOf(name), request) }),
      rooms: (room) => ({
        fetch: (request) => {
          let core = rooms.get(room);
          if (core === undefined) {
            const state = new FakeState();
            states.set(room, state);
            const release = async (claim: { address: string; ticket: string }): Promise<void> => {
              await addressFetch(addressOf(claim.address), releaseRequest(claim.ticket));
            };
            rooms.set(room, (core = new RoomCore(state, () => now, { ttlMs: 12 * 60 * 60000, idleMs: 600000 }, release)));
          }
          return roomFetch(core, request, fakePair([]));
        },
      }),
    };
    const post = (): Request => new Request(`${BASE}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } });
    const first = relayOpenResponseSchema.parse(await (await handle(post(), deps)).json());
    expect((await handle(post(), deps)).status).toBe(429);
    // The room ends idle (nobody joined): its alarm ends it, and it tells its address.
    now = T0 + 600000;
    states.get(first.room)!.storage.alarm = null;
    await rooms.get(first.room)!.alarm();
    expect(states.get(first.room)!.storage.data.size).toBe(0);
    expect((await handle(post(), deps)).status).toBe(201);
  });
});
