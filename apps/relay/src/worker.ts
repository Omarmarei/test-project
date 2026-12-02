/**
 * The relay's Cloudflare Worker (ADR-017, RELAY step 77a): workerd's objects wired into `http.ts`
 * (the front) and `room.ts` (each room's logic). The `Room` class is a plain class, not
 * `cloudflare:workers`' DurableObject, so the unit tests can import this file in Node; it uses the
 * WebSocket hibernation API (`ctx.acceptWebSocket` with the seat as the socket's tag), and the
 * runtime answers the heartbeat's ping itself (step 77e).
 */
import { handle } from './http';
import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import type { SocketPair } from './room';
import { RoomCore, roomFetch, roomTimes } from './room';

export interface Env {
  readonly ROOMS: DurableObjectNamespace;
  readonly OPEN_LIMIT: RateLimit;
  readonly JOIN_LIMIT: RateLimit;
  /** Only `wrangler dev --var` in `pnpm test:relay` sets these; they can only shorten the times. */
  readonly LABLO_RELAY_TTL_MS?: string;
  readonly LABLO_RELAY_IDLE_MS?: string;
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
    this.core = new RoomCore(ctx, () => Date.now(), roomTimes(env));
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

export default {
  fetch(request, env) {
    return handle(request, {
      rooms: (room) => env.ROOMS.get(env.ROOMS.idFromName(room)),
      openLimit: env.OPEN_LIMIT,
      joinLimit: env.JOIN_LIMIT,
      random: (length) => crypto.getRandomValues(new Uint8Array(length)),
      refuse,
    });
  },
} satisfies ExportedHandler<Env>;
