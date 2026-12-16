/**
 * One room of the relay (ADR-017): the logic of the `Room` Durable Object, over narrow interfaces
 * of its runtime (sockets, storage with one alarm, a clock), so the unit tests run it with fakes
 * and `worker.ts` only wires workerd's objects in.
 *
 * - **Opening:** `open(claim)` stores `{exp, idleFrom, seats, claim}` once; the room ends at `exp`,
 *   or after `idleMs` with no socket in it, then gives its place back to its address (`claim`,
 *   step 78y3's cost guard: cap.ts).
 * - **Use** (step 98d3, use.ts): the room counts what it uses of the plan's day and tells its address
 *   each `USE_REPORT` units, then the rest at its end; an address past its day ends the room with
 *   `ended`, as its time does. The count is kept in each open socket's attachment, which outlives
 *   hibernation and writes no row, and in the record while the room is empty. Once it has forwarded
 *   `USE_OUTPUT` bytes without a sleep, the time it is awake counts too (step 98d4).
 * - **Seats:** `tv` and `phone`, each held by the first seat key that takes it (its sha256 is
 *   kept) for the room's life. The same key connecting again replaces the old socket.
 * - **Frames:** binary, 40 bytes to 64 KiB, under each socket's buckets, forwarded to the other
 *   seat without being read. Text, or a frame outside those sizes or rates, closes the sender.
 * - **Notices:** the relay's own text frames, `{t: 'state', peer, exp}`.
 *
 * - **A refused join** gets a status, and no socket here: the worker makes one and closes it with
 *   the code (http.ts, step 98d4), so the room holds nothing for it.
 * - **A socket the room has closed** that goes on sending ends the room, and the object starts again
 *   (closed.ts, step 98d4).
 *
 * Nothing here logs, and nothing here reads a frame's bytes.
 */
import { fromBase64Url, sha256, toBase64Url } from '@lablo/crypto';
import type { RelayNotice, RelaySeat } from '@lablo/protocol/relay';
import { RELAY_CLOSE, RELAY_FRAME_MAX_BYTES, RELAY_FRAME_MIN_BYTES, RELAY_ROOM_IDLE_MS, RELAY_ROOM_TTL_MS, RELAY_SEATS } from '@lablo/protocol/relay';
import type { Join } from './join';
import { OPEN_PATH, readJoin } from './join';
import type { Bucket } from './limits';
import { fullBucket, lowered, SOCKET_BYTES, SOCKET_FRAMES, take } from './limits';
import type { AddressClaim } from './cap';
import { readClaim } from './cap';
import { ClosedSockets } from './closed';
import type { RoomUse } from './use';
import { countUse, NO_USE, USE_AWAKE_MS, USE_CUT, USE_CUT_MS, USE_JOIN, USE_OUTPUT, USE_REPORT, USE_WATCH, USE_WATCH_MS } from './use';

/** What the room uses of a server-side WebSocket. */
export interface RoomSocket {
  readonly readyState: number;
  accept(): void;
  send(message: string | ArrayBuffer): void;
  close(code: number, reason: string): void;
  /** A small value the runtime keeps with the socket through hibernation. */
  serializeAttachment(value: unknown): void;
  /** That value, or null. */
  deserializeAttachment(): unknown;
}

/** What the room uses of its Durable Object's storage. */
export interface RoomStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

/** What the room uses of its Durable Object's state: storage and hibernatable sockets. */
export interface RoomState<S extends RoomSocket> {
  readonly storage: RoomStorage;
  acceptWebSocket(ws: S, tags: string[]): void;
  getWebSockets(tag?: string): S[];
  getTags(ws: S): string[];
  /** Starts the object again, with nothing in memory: every connection to it is cut. */
  abort(reason: string): void;
}

export interface RoomTimes {
  readonly ttlMs: number;
  readonly idleMs: number;
}

/** Why a join is refused, as the status the worker turns into the socket's close code: malformed, no such room, a held seat. */
export type JoinRefusal = 400 | 404 | 409;

/** A new socket pair: the server end for the room, and the 101 answer that carries the client end. */
export interface SocketPair<S> {
  readonly server: S;
  answer(): Response;
}

/** The room's stored record. */
interface RoomRecord {
  readonly exp: number;
  /** Since when no socket has been in the room; null while one is. */
  readonly idleFrom: number | null;
  /** Each seat's key, as base64url sha256. */
  readonly seats: { readonly tv?: string; readonly phone?: string };
  /** Its place at its address (step 78y3), given back when it ends. */
  readonly claim: AddressClaim;
  /** Its use as the last join or the last leave left it (step 98d3): what counts while no socket is in it. */
  readonly use?: RoomUse;
}

/** A room's way to its address's object (worker.ts; a fake in the tests). */
export interface RoomAddress {
  /** Adds `units` of use to the address's day: false once the day is used up. */
  spend(claim: AddressClaim, units: number): Promise<boolean>;
  /** Gives the room's place back, with the use not told before. */
  release(claim: AddressClaim, units: number): Promise<void>;
}

const NO_ADDRESS: RoomAddress = { spend: async () => true, release: async () => undefined };

const RECORD = 'room';
/** WebSocket's OPEN ready state. */
const OPEN = 1;

function otherSeat(seat: RelaySeat): RelaySeat {
  return seat === 'tv' ? 'phone' : 'tv';
}

function keyHash(key: string): string {
  return toBase64Url(sha256(fromBase64Url(key) ?? new Uint8Array(0)));
}

function notify(ws: RoomSocket, peer: boolean, exp: number): void {
  const notice: RelayNotice = { t: 'state', peer, exp };
  try {
    ws.send(JSON.stringify(notice));
  } catch {
    // Closing already: its close event follows.
  }
}

/**
 * The times, from `wrangler dev --var` in `pnpm test:relay` (ADR-017): a whole number of
 * milliseconds shorter than the default, or the default. The production config sets no vars.
 */
export function roomTimes(env: { readonly LABLO_RELAY_TTL_MS?: string; readonly LABLO_RELAY_IDLE_MS?: string }): RoomTimes {
  return { ttlMs: lowered(env.LABLO_RELAY_TTL_MS, RELAY_ROOM_TTL_MS), idleMs: lowered(env.LABLO_RELAY_IDLE_MS, RELAY_ROOM_IDLE_MS) };
}

export class RoomCore<S extends RoomSocket> {
  private readonly buckets = new Map<S, { readonly frames: Bucket; readonly bytes: Bucket }>();
  /** Sockets the room has let go of (closed by it, or reported closed), so it tells nobody twice. */
  private readonly gone = new ClosedSockets<S>();
  /** The use its address hasn't heard of; null until this start of the object has read it. */
  private use: RoomUse | null = null;
  /** The units at which it tells its address next; `Infinity` while it is telling. */
  private tellAt = USE_REPORT;
  /** The bytes forwarded since this start of the object: a room that sleeps has none waiting, and starts again. */
  private output = 0;
  /** Since when its time awake is still to be counted; null while it isn't counted. */
  private awakeFrom: number | null = null;
  /** The room's end, until its place is given back: the object starts again only after it. */
  private ending: Promise<void> | null = null;
  /** The object is about to start again. */
  private cutting = false;

  constructor(
    private readonly state: RoomState<S>,
    private readonly now: () => number,
    private readonly times: RoomTimes = { ttlMs: RELAY_ROOM_TTL_MS, idleMs: RELAY_ROOM_IDLE_MS },
    private readonly address: RoomAddress = NO_ADDRESS,
  ) {}

  /** Opens the room with its place at its address: its end, or null when it was opened before. */
  async open(claim: AddressClaim): Promise<number | null> {
    if ((await this.record()) !== undefined) return null;
    const now = this.now();
    const record: RoomRecord = { exp: now + this.times.ttlMs, idleFrom: now, seats: {}, claim };
    await this.state.storage.put(RECORD, record);
    await this.state.storage.setAlarm(this.deadline(record));
    return record.exp;
  }

  /** Seats a new socket for `join` and gives it back, or says why not with no socket made. */
  async connect(join: Join | null, make: () => S): Promise<JoinRefusal | S> {
    if (join === null) return 400;
    const record = await this.record();
    if (record === undefined) return 404;
    if (this.over(record, this.now())) {
      await this.end(record);
      return 404;
    }
    const hash = keyHash(join.key);
    const held = record.seats[join.seat];
    if (held !== undefined && held !== hash) return 409;

    const use = countUse(this.useNow(record), USE_JOIN + this.awakeUnits());
    for (const old of this.live(join.seat)) this.letGo(old, RELAY_CLOSE.replaced, 'replaced');
    const server = make();
    this.state.acceptWebSocket(server, [join.seat]);
    this.keepUse(use);
    const next: RoomRecord = { ...record, idleFrom: null, seats: { ...record.seats, [join.seat]: hash }, use };
    await this.state.storage.put(RECORD, next);
    await this.state.storage.setAlarm(this.nextAlarm(next));

    const peers = this.live(otherSeat(join.seat));
    notify(server, peers.length > 0, next.exp);
    for (const peer of peers) notify(peer, true, next.exp);
    await this.tell();
    return server;
  }

  /** A frame from `ws`: forwarded to the other seat as it came, or the sender is closed. */
  async message(ws: S, message: string | ArrayBuffer): Promise<void> {
    // A socket with buckets is one this start of the object heard and hasn't closed.
    if (!this.buckets.has(ws) && this.gone.has(ws)) return this.late(ws);
    if (typeof message === 'string') return this.drop(ws, RELAY_CLOSE.unsupported, 'text');
    const size = message.byteLength;
    if (size < RELAY_FRAME_MIN_BYTES) return this.drop(ws, RELAY_CLOSE.unsupported, 'too short');
    if (size > RELAY_FRAME_MAX_BYTES) return this.drop(ws, RELAY_CLOSE.tooBig, 'too big');
    const now = this.now();
    let buckets = this.buckets.get(ws);
    if (buckets === undefined) {
      buckets = { frames: fullBucket(SOCKET_FRAMES, now), bytes: fullBucket(SOCKET_BYTES, now) };
      this.buckets.set(ws, buckets);
    }
    if (!take(buckets.frames, SOCKET_FRAMES, now, 1) || !take(buckets.bytes, SOCKET_BYTES, now, size)) return this.drop(ws, RELAY_CLOSE.tooFast, 'too fast');
    const seat = this.seatOf(ws);
    if (seat === null) return;
    for (const peer of this.live(otherSeat(seat))) {
      try {
        peer.send(message);
        this.output += size;
      } catch {
        // Closing already: its close event follows.
      }
    }
    this.keepUse(countUse(this.useNow(), this.awakeUnits(), 1));
    if (this.awakeFrom === null && this.output >= USE_OUTPUT) await this.watch(now);
    await this.tell();
  }

  /**
   * The runtime says `ws` closed (`webSocketClose`) or failed (`webSocketError`). The runtime has
   * answered a client's close already (the socket arrives CLOSED), but local workerd ends the
   * connection only when the room calls `close` here too: without it the client waits until the
   * room hibernates (`pnpm test:relay` caught it). Harmless where it's not needed.
   */
  async closed(ws: S): Promise<void> {
    try {
      ws.close(1000, 'closed');
    } catch {
      // Gone already.
    }
    await this.release(ws);
  }

  /**
   * The room's one alarm: the end of its time or of its idle minutes, a look at a room that may be kept
   * awake, or the restart after the end of one.
   */
  async alarm(): Promise<void> {
    const record = await this.record();
    // A fired alarm is cleared by the runtime: with no room and no time that counts, there is nothing left to do.
    if (record === undefined) return this.awakeFrom === null ? undefined : this.cut('the room has ended');
    if (this.over(record, this.now())) return this.end(record);
    this.keepUse(countUse(this.useNow(record), this.awakeUnits()));
    await this.state.storage.setAlarm(this.nextAlarm(record));
    await this.tell();
  }

  private async record(): Promise<RoomRecord | undefined> {
    return this.state.storage.get<RoomRecord>(RECORD);
  }

  private deadline(record: RoomRecord): number {
    return record.idleFrom === null ? record.exp : Math.min(record.exp, record.idleFrom + this.times.idleMs);
  }

  /** The alarm's time: the room's deadline, or `USE_WATCH_MS` on while its time awake counts. */
  private nextAlarm(record: RoomRecord): number {
    const deadline = this.deadline(record);
    return this.awakeFrom === null ? deadline : Math.min(deadline, this.now() + USE_WATCH_MS);
  }

  /**
   * Counts the time awake from `now`: a socket may not have taken all of its output. Nothing says
   * when it has, but the room sleeps then, and its next start counts no time.
   */
  private async watch(now: number): Promise<void> {
    this.awakeFrom = now;
    this.keepUse(countUse(this.useNow(), USE_WATCH));
    const record = await this.record();
    if (record !== undefined) await this.state.storage.setAlarm(this.nextAlarm(record));
  }

  /** The units of the time awake since they were last counted; what is left of one waits for the next. */
  private awakeUnits(): number {
    if (this.awakeFrom === null) return 0;
    const units = Math.max(0, Math.floor((this.now() - this.awakeFrom) / USE_AWAKE_MS));
    this.awakeFrom += units * USE_AWAKE_MS;
    return units;
  }

  /** Past its end, or idle too long (`idleFrom` is null whenever a socket is in the room). */
  private over(record: RoomRecord, now: number): boolean {
    if (now >= record.exp) return true;
    return record.idleFrom !== null && now >= record.idleFrom + this.times.idleMs;
  }

  /** The open sockets the room hasn't let go of, of one seat or all. */
  private live(seat?: RelaySeat): S[] {
    return this.state.getWebSockets(seat).filter((ws) => ws.readyState === OPEN && !this.gone.has(ws));
  }

  private seatOf(ws: S): RelaySeat | null {
    const tags = this.state.getTags(ws);
    return RELAY_SEATS.find((seat) => tags.indexOf(seat) !== -1) ?? null;
  }

  /** Closes `ws` and forgets it, without telling anyone (a replacement, or the room's end). */
  private letGo(ws: S, code: number, reason: string): void {
    this.gone.add(ws);
    this.buckets.delete(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Closed already.
    }
  }

  /**
   * A frame on a socket the room has closed: counted, and when it isn't one that was on its way, the
   * room ends and the object starts again, which cuts its connections (closed.ts).
   */
  private async late(ws: S): Promise<void> {
    if (!this.gone.heard(ws)) {
      this.keepUse(countUse(this.useNow(), 0, 1));
      return this.tell();
    }
    await this.cut('a closed socket went on sending');
  }

  /**
   * Ends the room if it lives, and starts the object again, which cuts its connections: once, and only
   * when the room's end has given its place back, since a restart drops what is under way.
   */
  private async cut(reason: string): Promise<void> {
    if (this.cutting) return;
    this.cutting = true;
    const record = await this.record();
    await (record === undefined ? this.ending : this.end(record));
    this.state.abort(reason);
  }

  /** Closes `ws` for what it sent, and tells the room at once (the runtime's close may come later). */
  private async drop(ws: S, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // Closed already.
    }
    await this.release(ws);
  }

  /** `ws` has left: the other seat hears it if the seat is empty now, and an empty room starts its idle clock. */
  private async release(ws: S): Promise<void> {
    if (this.gone.has(ws)) return;
    // Read while `ws` still counts and keeps it: it may be the only socket that does.
    this.use = this.useNow(undefined, ws);
    this.gone.add(ws);
    this.buckets.delete(ws);
    const record = await this.record();
    if (record === undefined) return;
    const use = countUse(this.use, this.awakeUnits());
    this.keepUse(use);
    const seat = this.seatOf(ws);
    if (seat !== null && this.live(seat).length === 0) for (const peer of this.live(otherSeat(seat))) notify(peer, false, record.exp);
    if (this.live().length > 0) return;
    const next: RoomRecord = { ...record, idleFrom: this.now(), use };
    await this.state.storage.put(RECORD, next);
    await this.state.storage.setAlarm(this.nextAlarm(next));
  }

  /**
   * The use its address hasn't heard of: as this start of the object counted it, else from a socket's
   * attachment (`leaving`'s when no other is open), else from the record.
   */
  private useNow(record?: RoomRecord, leaving?: S): RoomUse {
    if (this.use !== null) return this.use;
    for (const ws of [...this.live(), ...(leaving === undefined ? [] : [leaving])]) {
      const kept = ws.deserializeAttachment() as RoomUse | null;
      if (kept !== null) return kept;
    }
    return record?.use ?? NO_USE;
  }

  /** Keeps `use`, and with each open socket: a room that sleeps after any frame forgets none. It costs no row. */
  private keepUse(use: RoomUse): void {
    this.use = use;
    for (const ws of this.live()) ws.serializeAttachment(use);
  }

  private addUnits(units: number): void {
    const use = this.useNow();
    this.keepUse({ ...use, units: use.units + units });
  }

  /**
   * Tells the address's object the use so far once it reached `tellAt`, one telling at a time; an
   * address past its day ends the room. A telling that fails is added to the next one, `USE_REPORT`
   * units on.
   */
  private async tell(): Promise<void> {
    if (this.useNow().units < this.tellAt) return;
    this.tellAt = Infinity;
    const record = await this.record();
    if (record === undefined) return;
    const told = this.useNow().units;
    // Off before it is told, so a room that ends meanwhile gives back only the rest.
    this.addUnits(-told);
    let left = true;
    try {
      left = await this.address.spend(record.claim, told);
      this.tellAt = USE_REPORT;
    } catch {
      this.addUnits(told);
      this.tellAt = this.useNow().units + USE_REPORT;
    }
    if (left) return;
    const now = await this.record();
    if (now !== undefined) await this.end(now);
  }

  /**
   * Ends the room: every socket closed with `ended`, its record and alarm deleted, so its id is
   * dead; then its place goes back to its address. A release that fails is swallowed: the address
   * object's alarm frees that place at the room's latest end. While its time counts, a socket may never
   * take its output and keep the object awake with no room in it: it starts again `USE_CUT_MS` on.
   */
  private end(record: RoomRecord): Promise<void> {
    this.ending = this.finish(record);
    return this.ending;
  }

  private async finish(record: RoomRecord): Promise<void> {
    const awake = this.awakeFrom !== null;
    const { units } = countUse(this.useNow(record), this.awakeUnits() + (awake ? USE_CUT : 0));
    this.use = NO_USE;
    for (const ws of this.live()) this.letGo(ws, RELAY_CLOSE.ended, 'room ended');
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    // After `deleteAll`, which takes the alarm too.
    if (awake) await this.state.storage.setAlarm(this.now() + USE_CUT_MS);
    try {
      await this.address.release(record.claim, units);
    } catch {
      // Swept by the address object's alarm.
    }
  }
}

/**
 * The room's requests, from the worker: `POST /open` with its claim (200 with its end, 409 when
 * opened before, 400 without a claim), and a join's upgrade: seated on a new socket pair, or the
 * status that says why not.
 */
export async function roomFetch<S extends RoomSocket>(core: RoomCore<S>, request: Request, pair: () => SocketPair<S>): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'POST' && url.pathname === OPEN_PATH) {
    const claim = readClaim(await request.json().catch(() => null));
    if (claim === null) return new Response(null, { status: 400 });
    const exp = await core.open(claim);
    return exp === null ? new Response(null, { status: 409 }) : Response.json({ exp });
  }
  const made: Array<SocketPair<S>> = [];
  const seated = await core.connect(readJoin(url), () => {
    made.push(pair());
    return made[0]!.server;
  });
  return typeof seated === 'number' ? new Response(null, { status: seated }) : made[0]!.answer();
}
