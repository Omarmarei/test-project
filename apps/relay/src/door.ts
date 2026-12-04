/**
 * A door of the relay (ADR-017 "The family helper", RELAY step 79b1): the logic of the `Door`
 * Durable Object, over the same narrow interfaces as a room's (`room.ts`), so the unit tests run
 * it with fakes and `worker.ts` only wires workerd's objects in.
 *
 * - **Sitting:** a TV with helpers holds one socket at `/v1/doors/<door>?key=<door key>` while
 *   Lablo is open. The name is crypto's `relayDoorName` of the key, checked at each connection,
 *   so only the key's holder sits there. The same owner sitting again replaces the old socket
 *   (4001). Once seated, the TV gets the notice `{t: 'door'}`.
 * - **Knocking:** a helper's phone opens a room, takes its phone seat, and knocks with the room's
 *   id. The door passes `{t: 'knock', room}` to the TV's socket and answers 202; 404 with no TV
 *   there; 429 past its bucket (`DOOR_KNOCKS`), spent only on knocks that reach a TV.
 * - **Nothing else:** whatever the TV sends but the heartbeat's ping (which the runtime answers
 *   itself) closes its socket with 1003. The door stores nothing and sets no alarm: its name
 *   proves its owner, and a held socket hibernates.
 *
 * A refused socket is accepted, then closed with a code, as a room's is. Nothing here logs.
 */
import { fromBase64Url, relayDoorName, toBase64Url } from '@lablo/crypto';
import type { RelayDoorNotice } from '@lablo/protocol/relay';
import { RELAY_CLOSE, relayId, relayKnockSchema } from '@lablo/protocol/relay';
import type { Bucket } from './limits';
import { DOOR_KNOCKS, fullBucket, take } from './limits';
import type { RoomSocket, SocketPair } from './room';

/** What the door uses of its Durable Object's state: hibernatable sockets only. */
export interface DoorState<S extends RoomSocket> {
  acceptWebSocket(ws: S, tags: string[]): void;
  getWebSockets(tag?: string): S[];
}

/** A TV sitting at its door: the door's name, and the key it is made from. */
export interface DoorSit {
  readonly door: string;
  readonly key: string;
}

/** A sit's path: one segment after `/v1/doors/`, whatever it holds. */
export const DOOR_PATH = /^\/v1\/doors\/([^/]+)$/;
/** A knock's path. */
export const KNOCK_PATH = /^\/v1\/doors\/([^/]+)\/knock$/;
/** The path the worker passes a knock on, inside the door's Durable Object (never public). */
export const DOOR_KNOCK_PATH = '/knock';

/** The socket's tag: the door has one seat, the TV's. */
const TV = 'tv';
/** WebSocket's OPEN ready state. */
const OPEN = 1;

/** The sit, or null when the name or the key is malformed, or the name isn't the key's. */
export function readDoorSit(url: URL): DoorSit | null {
  const match = DOOR_PATH.exec(url.pathname);
  if (match === null) return null;
  const door = match[1]!;
  const key = url.searchParams.get('key');
  // A key of 16 bytes reads; the name needs no check of its own: only a well-formed one can equal the key's.
  if (key === null || !relayId.safeParse(key).success || toBase64Url(relayDoorName(fromBase64Url(key)!)) !== door) return null;
  return { door, key };
}

/** A knock's door name, or null when the path isn't a knock's or the name is malformed. */
export function readKnockDoor(url: URL): string | null {
  const match = KNOCK_PATH.exec(url.pathname);
  if (match === null) return null;
  const door = match[1]!;
  return relayId.safeParse(door).success ? door : null;
}

/** The worker's request that passes a knock to the door. */
export function knockRequest(room: string): Request {
  return new Request(`https://door${DOOR_KNOCK_PATH}`, { method: 'POST', body: JSON.stringify({ room }) });
}

function notify(ws: RoomSocket, notice: RelayDoorNotice): boolean {
  try {
    ws.send(JSON.stringify(notice));
    return true;
  } catch {
    // Closing already: its close event follows.
    return false;
  }
}

export class DoorCore<S extends RoomSocket> {
  private knocks: Bucket | null = null;

  constructor(
    private readonly state: DoorState<S>,
    private readonly now: () => number,
  ) {}

  /** Seats `server` as the door's TV, replacing the socket before, or closes it with 4400. */
  sit(server: S, sit: DoorSit | null): void {
    if (sit === null) {
      server.accept();
      server.close(RELAY_CLOSE.badRequest, 'malformed');
      return;
    }
    for (const old of this.live()) this.letGo(old, RELAY_CLOSE.replaced, 'replaced');
    this.state.acceptWebSocket(server, [TV]);
    notify(server, { t: 'door' });
  }

  /** A helper's knock: 202 when the TV's socket got the room, 404 with no TV there, 429 past the bucket. */
  knock(room: string): 202 | 404 | 429 {
    const tv = this.live()[0];
    if (tv === undefined) return 404;
    const now = this.now();
    this.knocks ??= fullBucket(DOOR_KNOCKS, now);
    if (!take(this.knocks, DOOR_KNOCKS, now, 1)) return 429;
    return notify(tv, { t: 'knock', room }) ? 202 : 404;
  }

  /** Anything the TV sends, text or binary: the door takes nothing, so its socket is closed. */
  message(ws: S, _message: string | ArrayBuffer): void {
    this.letGo(ws, RELAY_CLOSE.unsupported, 'unsupported');
  }

  /** The runtime says `ws` closed or failed: answered with a close of the door's own, as a room does. */
  closed(ws: S): void {
    this.letGo(ws, 1000, 'closed');
  }

  /** The TV's open sockets: one at most, since a socket the door closes is CLOSING at once. */
  private live(): S[] {
    return this.state.getWebSockets(TV).filter((ws) => ws.readyState === OPEN);
  }

  private letGo(ws: S, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // Closed already.
    }
  }
}

/**
 * The door's requests, from the worker: `POST /knock` with `{room}` (the door's status, 400 when
 * it doesn't read), and a sit's upgrade, seated or refused on a new socket pair.
 */
export async function doorFetch<S extends RoomSocket>(core: DoorCore<S>, request: Request, pair: () => SocketPair<S>): Promise<Response> {
  const url = new URL(request.url);
  // Only the worker reaches the door: a knock is its POST to this path, anything else a sit.
  if (url.pathname === DOOR_KNOCK_PATH) {
    const knock = relayKnockSchema.safeParse(await request.json().catch(() => null));
    return new Response(null, { status: knock.success ? core.knock(knock.data.room) : 400 });
  }
  const made = pair();
  core.sit(made.server, readDoorSit(url));
  return made.answer();
}
