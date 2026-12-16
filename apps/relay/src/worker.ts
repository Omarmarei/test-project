/**
 * The relay's Cloudflare Worker (ADR-017, RELAY step 77a): workerd's objects wired into `http.ts`
 * (the front) and `room.ts` (each room's logic). The `Room` class is a plain class, not
 * `cloudflare:workers`' DurableObject, so the unit tests can import this file in Node; it uses the
 * WebSocket hibernation API (`ctx.acceptWebSocket` with the seat as the socket's tag), and the
 * runtime answers the heartbeat's ping itself (step 77e). The `Address` class counts an address's
 * live rooms and its day's use (the cost guard of steps 78y3 and 98d3, `cap.ts`). The `Door` class is a TV's door (step 79b1,
 * `door.ts`), where a family helper's phone knocks.
 */
import { handle } from './http';
import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import { AddressCore, addressFetch, addressName, releaseRequest, roomCap, spendRequest } from './cap';
import { DoorCore, doorFetch } from './door';
import type { SocketPair } from './room';
import { RoomCore, roomFetch, roomTimes } from './room';
import { dayUse } from './use';

export interface Env {
  readonly ROOMS: DurableObjectNamespace;
  readonly ADDRESSES: DurableObjectNamespace;
  readonly DOORS: DurableObjectNamespace;
  readonly OPEN_LIMIT: RateLimit;
  readonly JOIN_LIMIT: RateLimit;
  /** The secret that names each address's object (step 78y3): `wrangler secret put` at step 34, `--var` locally. */
  readonly LABLO_RELAY_ADDRESS_KEY?: string;
  /** Only `wrangler dev --var` in `pnpm test:relay` and `load:relay` sets these; they can only lower the times, the cap and the day's use. */
  readonly LABLO_RELAY_TTL_MS?: string;
  readonly LABLO_RELAY_IDLE_MS?: string;
  readonly LABLO_RELAY_ROOM_CAP?: string;
  readonly LABLO_RELAY_DAY_USE?: string;
}

function addressObject(env: Env, name: string): DurableObjectStub {
  return env.ADDRESSES.get(env.ADDRESSES.idFromName(name));
}

function socketPair(): SocketPair<WebSocket> {
  const pair = new WebSocketPair();
  const client = pair[0];
  return { server: pair[1], answer: () => new Response(null, { status: 101, webSocket: client }) };
}

/** A 101 whose server end closes at once with `code`. */
function refuse(code: number, reason: string): Response {
  const { server, answer } = socketPair();
  server.accept();
  server.close(code, reason);
  return answer();
}

export class Room implements DurableObject {
  private readonly core: RoomCore<WebSocket>;

  constructor(ctx: DurableObjectState, env: Env) {
    this.core = new RoomCore(ctx, () => Date.now(), roomTimes(env), {
      spend: async (claim, units) => {
        const { status } = await addressObject(env, claim.address).fetch(spendRequest(claim.ticket, units));
        if (status !== 204 && status !== 409) throw new Error(`the address object answered ${status}`);
        return status === 204;
      },
      release: async (claim, units) => {
        await addressObject(env, claim.address).fetch(releaseRequest(claim.ticket, units));
      },
    });
    // Each start (a wake from hibernation is one): the runtime answers the ping without waking the
    // room or reaching `webSocketMessage`, so it never counts against the socket's buckets.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(RELAY_PING, RELAY_PONG));
  }

  fetch(request: Request): Promise<Response> {
    return roomFetch(this.core, request, socketPair);
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    return this.core.message(ws, message);
  }

  webSocketClose(ws: WebSocket): Promise<void> {
    return this.core.closed(ws);
  }

  webSocketError(ws: WebSocket): Promise<void> {
    return this.core.closed(ws);
  }

  alarm(): Promise<void> {
    return this.core.alarm();
  }
}

/**
 * A TV's door (step 79b1, `door.ts`): named by crypto's `relayDoorName` of the TV's door key. It
 * stores nothing; the runtime answers the heartbeat's ping, as in a room.
 */
export class Door implements DurableObject {
  private readonly core: DoorCore<WebSocket>;

  constructor(ctx: DurableObjectState) {
    this.core = new DoorCore(ctx, () => Date.now());
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(RELAY_PING, RELAY_PONG));
  }

  fetch(request: Request): Promise<Response> {
    return doorFetch(this.core, request, socketPair);
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    this.core.message(ws, message);
  }

  webSocketClose(ws: WebSocket): void {
    this.core.closed(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.core.closed(ws);
  }
}

/** One address's live rooms (step 78y3) and its day's use (step 98d3): named by a keyed hash of the address, never the address. */
export class Address implements DurableObject {
  private readonly core: AddressCore;

  constructor(ctx: DurableObjectState, env: Env) {
    this.core = new AddressCore(ctx.storage, () => Date.now(), roomTimes(env).ttlMs, roomCap(env), dayUse(env));
  }

  fetch(request: Request): Promise<Response> {
    return addressFetch(this.core, request);
  }

  alarm(): Promise<void> {
    return this.core.alarm();
  }
}

export default {
  fetch(request, env) {
    return handle(request, {
      rooms: (room) => env.ROOMS.get(env.ROOMS.idFromName(room)),
      addresses: (name) => addressObject(env, name),
      doors: (door) => env.DOORS.get(env.DOORS.idFromName(door)),
      addressName: (limitKey) => addressName(env.LABLO_RELAY_ADDRESS_KEY, limitKey),
      openLimit: env.OPEN_LIMIT,
      joinLimit: env.JOIN_LIMIT,
      random: (length) => crypto.getRandomValues(new Uint8Array(length)),
      refuse,
    });
  },
} satisfies ExportedHandler<Env>;
