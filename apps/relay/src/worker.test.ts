import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
