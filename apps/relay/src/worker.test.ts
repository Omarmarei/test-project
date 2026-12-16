import { RELAY_CLOSE, RELAY_PING, RELAY_PONG, RELAY_ROOM_TTL_MS } from '@lablo/protocol/relay';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddressClaim } from './cap';
import { FakeSocket, FakeState } from './fakes';
import { OPEN_PATH } from './join';
import { USE_REPORT, USE_SLICE, USE_SLICE_MS } from './use';
import type { Env } from './worker';
import { Door, Room } from './worker';

/** workerd's `WebSocketRequestResponsePair`, which Node lacks. */
class FakePair {
  constructor(
    readonly request: string,
    readonly response: string,
  ) {}
}

describe("the Room object's heartbeat (step 77e)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pins the heartbeat by value: the clients send "ping", the runtime answers "pong"', () => {
    expect([RELAY_PING, RELAY_PONG]).toEqual(['ping', 'pong']);
  });

  it("sets the runtime's auto-response each time the object starts, so Cloudflare answers a ping without waking the room", () => {
    vi.stubGlobal('WebSocketRequestResponsePair', FakePair);
    const pairs: unknown[] = [];
    const ctx = { setWebSocketAutoResponse: (pair: unknown) => pairs.push(pair) } as unknown as DurableObjectState;
    new Room(ctx, {} as Env);
    expect(pairs).toEqual([new FakePair('ping', 'pong')]);
    // A room woken from hibernation is a new object: it sets it again.
    new Room(ctx, {} as Env);
    expect(pairs).toHaveLength(2);
  });

  it('sets it for a door too (step 79b1): the TV holds its socket there for hours', () => {
    vi.stubGlobal('WebSocketRequestResponsePair', FakePair);
    const pairs: unknown[] = [];
    const ctx = { setWebSocketAutoResponse: (pair: unknown) => pairs.push(pair) } as unknown as DurableObjectState;
    new Door(ctx);
    expect(pairs).toEqual([new FakePair('ping', 'pong')]);
  });
});

describe("a room's way to its address's object (step 98d3)", () => {
  const T0 = 1795000000000;
  const CLAIM: AddressClaim = { address: 'n'.repeat(43), ticket: `${'T'.repeat(21)}A` };

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** An open `Room` with a TV in it; its address's object answers a room's use with `status`. */
  async function room(status: number) {
    vi.useFakeTimers({ now: T0 });
    vi.stubGlobal('WebSocketRequestResponsePair', FakePair);
    const asked: unknown[] = [];
    const object = (name: string) => ({
      fetch: async (request: Request): Promise<Response> => {
        const { pathname } = new URL(request.url);
        asked.push([name, request.method, pathname, await request.json()]);
        return new Response(null, { status: pathname === '/spend' ? status : 204 });
      },
    });
    const state = Object.assign(new FakeState(), { setWebSocketAutoResponse: () => undefined });
    const made = new Room(state as unknown as DurableObjectState, { ADDRESSES: { idFromName: (name: string) => name, get: object } } as unknown as Env);
    expect((await made.fetch(new Request(`https://room${OPEN_PATH}`, { method: 'POST', body: JSON.stringify(CLAIM) }))).status).toBe(200);
    const tv = new FakeSocket();
    state.acceptWebSocket(tv, ['tv']);
    let slices = 0;
    /** A frame of the TV in each of the next `times` slices of 10 s. */
    async function awake(times: number): Promise<void> {
      for (let i = 0; i < times; i++) {
        vi.setSystemTime(T0 + ++slices * USE_SLICE_MS);
        await made.webSocketMessage(tv as unknown as WebSocket, new Uint8Array(40).buffer);
      }
    }
    return { made, tv, asked, awake };
  }

  it("tells the object named by its claim what it used, and gives the rest back with its place's ticket", async () => {
    const r = await room(204);
    await r.awake(USE_REPORT / USE_SLICE);
    expect(r.asked).toEqual([[CLAIM.address, 'POST', '/spend', { units: USE_REPORT }]]);
    await r.awake(3);
    vi.setSystemTime(T0 + RELAY_ROOM_TTL_MS);
    await r.made.alarm();
    expect(r.asked.slice(1)).toEqual([[CLAIM.address, 'POST', '/release', { ticket: CLAIM.ticket, units: 3 * USE_SLICE }]]);
  });

  it("ends at the object's 409: the day is used up", async () => {
    const r = await room(409);
    await r.awake(USE_REPORT / USE_SLICE);
    expect(r.tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(r.asked).toHaveLength(2);
  });

  it('goes on at any other answer, and tells it again with the next hundred', async () => {
    const r = await room(500);
    await r.awake(19);
    expect(r.asked).toHaveLength(1);
    await r.awake(1);
    // The 20th frame is a unit of its own.
    expect(r.asked[1]).toEqual([CLAIM.address, 'POST', '/spend', { units: 2 * USE_REPORT + 1 }]);
    expect(r.tv.closedWith).toBeNull();
  });
});
