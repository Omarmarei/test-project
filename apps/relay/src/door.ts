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
 *   there; 429 past the knocker's bucket (`KNOCKER_KNOCKS`, step 98d3: by the keyed hash of its
 *   address the worker gives) or the door's (`DOOR_KNOCKS`), spent only while a TV is there.
 * - **Nothing else:** whatever the TV sends but the heartbeat's ping (which the runtime answers
 *   itself) closes its socket with 1003; one that goes on sending after a close is cut off, with
 *   every other connection to the door (closed.ts, step 98d4). The door stores nothing and sets no alarm: its name
 *   proves its owner, and a held socket hibernates. Its buckets go with the TV's socket, as that
 *   socket's attachment, so a door that hibernated goes on counting.
 *
 * A refused sit gets a status, and its socket from the worker, as a room's join does. Nothing here
 * logs.
 */
import { fromBase64Url, relayDoorName, toBase64Url } from '@lablo/crypto';
import type { RelayDoorNotice } from '@lablo/protocol/relay';
import { RELAY_CLOSE, relayId, relayKnockSchema } from '@lablo/protocol/relay';
import { ClosedSockets } from './closed';
import type { Bucket } from './limits';
import { DOOR_KNOCKERS, DOOR_KNOCKS, fullBucket, KNOCKER_KNOCKS, take } from './limits';
import type { RoomSocket, SocketPair } from './room';

/** What the door uses of its Durable Object's state: hibernatable sockets only. */
export interface DoorState<S extends RoomSocket> {
  acceptWebSocket(ws: S, tags: string[]): void;
  getWebSockets(tag?: string): S[];
  /** Starts the object again: every connection to it is cut. */
  abort(reason: string): void;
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

/** The knocks a door has passed: its bucket, and one for each address it heard of late, the last heard last. */
interface Knocks {
  readonly all: Bucket;
  from: Array<{ readonly who: string; readonly bucket: Bucket }>;
}

/** An address's keyed hash (cap.ts's `addressName`), as the worker gives it. */
const KNOCKER = /^[A-Za-z0-9_-]{43}$/;
/** As much of it as a door keeps: 48 bits tell its few knockers apart, in an attachment of 2 KB at most. */
const WHO_LENGTH = 8;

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

/** The worker's request that passes a knock to the door; `from`: the keyed hash of the knocker's address. */
export function knockRequest(room: string, from: string): Request {
  return new Request(`https://door${DOOR_KNOCK_PATH}`, { method: 'POST', body: JSON.stringify({ room, from }) });
}

/** The knocker of a knock's body, or null. */
function readKnocker(body: unknown): string | null {
  const from = typeof body === 'object' && body !== null ? (body as { from?: unknown }).from : undefined;
  return typeof from === 'string' && KNOCKER.test(from) ? from : null;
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
  /** Null until this start of the object has read them. */
  private knocks: Knocks | null = null;
  private readonly gone = new ClosedSockets<S>();

  constructor(
    private readonly state: DoorState<S>,
    private readonly now: () => number,
  ) {}

  /** Seats `server` as the door's TV, replacing the socket before. */
  sit(server: S): void {
    const before = this.live();
    const knocks = this.heard(before[0]);
    for (const old of before) this.letGo(old, RELAY_CLOSE.replaced, 'replaced');
    this.state.acceptWebSocket(server, [TV]);
    server.serializeAttachment(knocks);
    notify(server, { t: 'door' });
  }

  /** A helper's knock: 202 when the TV's socket got the room, 404 with no TV there, 429 past the knocker's bucket or the door's. */
  knock(room: string, from: string): 202 | 404 | 429 {
    const tv = this.live()[0];
    if (tv === undefined) return 404;
    const now = this.now();
    const knocks = this.heard(tv);
    // The knocker's own first: one past it takes nothing from the others.
    const passed = take(this.knocker(knocks, from.slice(0, WHO_LENGTH), now), KNOCKER_KNOCKS, now, 1) && take(knocks.all, DOOR_KNOCKS, now, 1);
    tv.serializeAttachment(knocks);
    if (!passed) return 429;
    return notify(tv, { t: 'knock', room }) ? 202 : 404;
  }

  /** Anything the TV sends, text or binary: the door takes nothing, so its socket is closed, then cut off if it goes on. */
  message(ws: S, _message: string | ArrayBuffer): void {
    if (!this.gone.has(ws)) this.letGo(ws, RELAY_CLOSE.unsupported, 'unsupported');
    else if (this.gone.heard(ws)) this.state.abort('a closed socket went on sending');
  }

  /** The runtime says `ws` closed or failed: answered with a close of the door's own, as a room does. */
  closed(ws: S): void {
    this.letGo(ws, 1000, 'closed');
  }

  /** The knocks so far: as this start of the object counted them, else as the TV's socket kept them, else none. */
  private heard(tv: S | undefined): Knocks {
    this.knocks ??= (tv?.deserializeAttachment() as Knocks | null | undefined) ?? { all: fullBucket(DOOR_KNOCKS, this.now()), from: [] };
    return this.knocks;
  }

  /** `who`'s bucket, moved to the end of the list; past `DOOR_KNOCKERS`, the one heard longest ago is forgotten. */
  private knocker(knocks: Knocks, who: string, now: number): Bucket {
    const known = knocks.from.find((k) => k.who === who) ?? { who, bucket: fullBucket(KNOCKER_KNOCKS, now) };
    knocks.from = [...knocks.from.filter((k) => k !== known), known].slice(-DOOR_KNOCKERS);
    return known.bucket;
  }

  /** The TV's open sockets: one at most, since a socket the door closes is CLOSING at once. */
  private live(): S[] {
    return this.state.getWebSockets(TV).filter((ws) => ws.readyState === OPEN);
  }

  private letGo(ws: S, code: number, reason: string): void {
    this.gone.add(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Closed already.
    }
  }
}

/**
 * The door's requests, from the worker: `POST /knock` with `{room, from}` (the door's status, 400
 * when it doesn't read), and a sit's upgrade, seated on a new socket pair, or 400.
 */
export async function doorFetch<S extends RoomSocket>(core: DoorCore<S>, request: Request, pair: () => SocketPair<S>): Promise<Response> {
  const url = new URL(request.url);
  // Only the worker reaches the door: a knock is its POST to this path, anything else a sit.
  if (url.pathname === DOOR_KNOCK_PATH) {
    const body: unknown = await request.json().catch(() => null);
    const knock = relayKnockSchema.safeParse(body);
    const from = readKnocker(body);
    return new Response(null, { status: knock.success && from !== null ? core.knock(knock.data.room, from) : 400 });
  }
  if (readDoorSit(url) === null) return new Response(null, { status: 400 });
  const made = pair();
  core.sit(made.server);
  return made.answer();
}
