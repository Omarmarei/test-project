import { describe, expect, it } from 'vitest';
import type { RelayFetcher } from '../src/remote/relay-http';
import { knockOnDoor, openRelayRoom } from '../src/remote/relay-http';

/**
 * The helper's page's two requests to the relay (RELAY step 79c1, ADR-017 "The family helper"):
 * the room's open and the knock, each over a fake `fetch` that records what was asked.
 */

const BASE = 'https://relay.example.test';
const ROOM = 'A'.repeat(21) + 'Q';
const DOOR = 'B'.repeat(21) + 'g';

interface Asked {
  readonly url: string;
  readonly init: RequestInit;
}

function fake(answer: () => Response | Promise<Response>): { fetcher: RelayFetcher; asked: Asked[] } {
  const asked: Asked[] = [];
  return {
    asked,
    fetcher: (url, init) => {
      asked.push({ url, init });
      return Promise.resolve().then(answer);
    },
  };
}

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const PRIVATE = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };

describe("the room's open (step 79c1)", () => {
  it('POSTs /v1/rooms with no body, privately, and answers the room of a 201', async () => {
    const { fetcher, asked } = fake(() => json(201, { room: ROOM, exp: 1_800_000_000_000 }));
    expect(await openRelayRoom(BASE, fetcher)).toEqual({ ok: true, room: ROOM });
    expect(asked).toEqual([{ url: `${BASE}/v1/rooms`, init: { method: 'POST', ...PRIVATE } }]);
  });

  it('is `limited` on a 429, and `unreachable` on any other answer, a body that isn’t a room, or no answer', async () => {
    expect(await openRelayRoom(BASE, fake(() => new Response(null, { status: 429 })).fetcher)).toEqual({ ok: false, why: 'limited' });
    for (const answer of [
      () => json(200, { room: ROOM, exp: 1 }),
      () => json(500, { room: ROOM, exp: 1 }),
      () => new Response(null, { status: 503 }),
      () => json(201, { room: 'short', exp: 1 }),
      () => json(201, { exp: 1 }),
      () => new Response('not json', { status: 201 }),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ]) {
      expect(await openRelayRoom(BASE, fake(answer).fetcher)).toEqual({ ok: false, why: 'unreachable' });
    }
  });

  it('asks only an http(s) origin: anything else is `unreachable` and asks nothing', async () => {
    for (const base of ['', 'relay.example.test', 'ftp://relay.example.test', `${BASE}/`, `${BASE}/v1`, 'https://relay.example.test?x', 'javascript:alert(1)']) {
      const { fetcher, asked } = fake(() => json(201, { room: ROOM, exp: 1 }));
      expect(await openRelayRoom(base, fetcher)).toEqual({ ok: false, why: 'unreachable' });
      expect(asked).toEqual([]);
    }
    const { fetcher, asked } = fake(() => json(201, { room: ROOM, exp: 1 }));
    expect(await openRelayRoom('http://127.0.0.1:8790', fetcher)).toEqual({ ok: true, room: ROOM });
    expect(asked[0]!.url).toBe('http://127.0.0.1:8790/v1/rooms');
  });
});

describe('the knock (step 79c1)', () => {
  it("POSTs the room's id as text to the door's knock, privately: 202 is `knocked`", async () => {
    const { fetcher, asked } = fake(() => new Response(null, { status: 202 }));
    expect(await knockOnDoor(BASE, DOOR, ROOM, fetcher)).toBe('knocked');
    expect(asked).toEqual([
      {
        url: `${BASE}/v1/doors/${DOOR}/knock`,
        init: { method: 'POST', ...PRIVATE, headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: `{"room":"${ROOM}"}` },
      },
    ]);
  });

  it('is `closed` on a 404, `limited` on a 429, else `unreachable`', async () => {
    expect(await knockOnDoor(BASE, DOOR, ROOM, fake(() => new Response(null, { status: 404 })).fetcher)).toBe('closed');
    expect(await knockOnDoor(BASE, DOOR, ROOM, fake(() => new Response(null, { status: 429 })).fetcher)).toBe('limited');
    for (const status of [200, 201, 204, 400, 500]) {
      expect(await knockOnDoor(BASE, DOOR, ROOM, fake(() => new Response(null, { status })).fetcher)).toBe('unreachable');
    }
    expect(await knockOnDoor(BASE, DOOR, ROOM, fake(() => Promise.reject(new TypeError('Failed to fetch'))).fetcher)).toBe('unreachable');
  });

  it("knocks only with an http(s) origin and a door's and a room's 16 bytes: anything else asks nothing", async () => {
    for (const [base, door, room] of [
      ['ftp://relay.example.test', DOOR, ROOM],
      [`${BASE}/`, DOOR, ROOM],
      [BASE, 'B'.repeat(21) + 'B', ROOM],
      [BASE, '../rooms', ROOM],
      [BASE, DOOR, 'A'.repeat(43)],
      [BASE, DOOR, ''],
    ] as const) {
      const { fetcher, asked } = fake(() => new Response(null, { status: 202 }));
      expect(await knockOnDoor(base, door, room, fetcher)).toBe('unreachable');
      expect(asked).toEqual([]);
    }
  });
});
