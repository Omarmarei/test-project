import { toBase64Url, utf8 } from '@lablo/crypto';
import type { ByteTransport, RelaySocket, RpcPort, RpcServer } from '@lablo/data';
import { relayHandlers, serveRpc } from '@lablo/data';
import { RELAY_PING, RELAY_PONG, RELAY_SOCKET_FRAMES } from '@lablo/protocol/relay';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RelaySession, WorkerLike } from '../data/engine';
import { DataEngine, RELAY_CLOSE_GRACE_MS } from '../data/engine';
import type { PhoneSocket, RelayCheckOptions } from './relay-check';
import { RELAY_CHECK_BURST, RELAY_CHECK_END_MS, RELAY_CHECK_NAMES, RELAY_CHECK_PAGE_MIN, RELAY_CHECK_PAGE_ROWS, RELAY_CHECK_SKEW_MS, RELAY_CHECK_STEP_MS, checkRelay } from './relay-check';

/**
 * The vectors page's relay run (RELAY step 77c2b) over an in-memory relay: the real `DataEngine.relay()`
 * and the real `relayHandlers` behind a message channel (the worker), and a relay with both seats, its
 * notices, the frame bucket and its 4008, the 64 KiB limit and each room's end. The real engine runs
 * the same checks in `pnpm verify:engines` against `wrangler dev`.
 */

const BASE = 'http://relay.test';
/** Short runs: a burst just past the paced capacity (80), room B's end soon after its exp. */
const FAST: Partial<RelayCheckOptions> = { burst: 100, endMs: 1500, stepMs: 3000 };

const timers: ReturnType<typeof setTimeout>[] = [];
const ports: MessagePort[] = [];
afterEach(() => {
  for (const timer of timers.splice(0)) clearTimeout(timer);
  for (const port of ports.splice(0)) port.close();
});

function later(run: () => void, ms = 0): void {
  timers.push(setTimeout(run, ms));
}

interface RelayOptions {
  /** Each room's time-to-live by its opening order (default: room B 200 ms, the rest a minute). */
  readonly ttlMs?: (index: number) => number;
  /** When each room ends after its opening, if not at its exp. */
  readonly endAfterMs?: (index: number) => number;
  /** The close code a room's end sends (default 4000). */
  readonly endCode?: number;
  /** Frames a socket may send at once (default the relay's 100), and then a second. */
  readonly bucket?: number;
  /** A notice to the phone that says the TV isn't there, whatever it is. */
  readonly hideTv?: boolean;
  /** Called when the phone's socket is made. */
  readonly onPhone?: () => void;
  /** The TV never hears that the phone came. */
  readonly quietTv?: boolean;
  /** The phone never hears that the TV left. */
  readonly silentLeave?: boolean;
  /** After this many frames from the TV, the phone hears the TV left (it didn't). */
  readonly phantomLeaveAfter?: number;
  /** The phone hears the TV left this late. */
  readonly leaveLagMs?: number;
  /** Frames a TV socket sent as it closed reach the phone this late. */
  readonly byeLagMs?: number;
  /** Each room's answered exp this much earlier than its real one, by its opening order. */
  readonly expShiftMs?: (index: number) => number;
  /** The relay loses the TV's frame with this number (from 1, room A's accept first). */
  readonly dropTvFrame?: number;
}

/** One seat's socket, as the relay's side of it. */
class Seat implements RelaySocket, PhoneSocket {
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  /** No more sends from this side (its close, its worker's end, or the relay's). */
  closed = false;
  /** The relay closed it: what it sent and the relay hasn't forwarded yet is dropped. */
  cut = false;
  /** The close codes sent by this side. */
  readonly closes: (number | undefined)[] = [];
  private tokens: number;
  private last = Date.now();

  constructor(
    readonly room: Room,
    readonly side: 'tv' | 'phone',
    private readonly capacity: number,
  ) {
    this.tokens = capacity;
  }

  send(data: Uint8Array | string): void {
    if (this.closed) return;
    if (typeof data === 'string') {
      // The heartbeat (step 78b2): the runtime answers a ping outside the room; any other text is refused.
      later(() => {
        if (this.closed) return;
        if (data === RELAY_PING) this.onmessage?.({ data: RELAY_PONG });
        else this.end(1003);
      });
      return;
    }
    const copy = new Uint8Array(data);
    later(() => this.room.forward(this, copy));
  }

  /** The socket's own close: a close frame the relay reads. */
  close(code?: number): void {
    this.closes.push(code);
    if (this.closed) return;
    this.closed = true;
    later(() => {
      this.onclose?.({ code: code ?? 1005 });
      this.room.leave(this);
    });
  }

  /** The worker ended under it: the relay sees the connection go, nobody sees an event. */
  drop(): void {
    if (this.closed) return;
    this.closed = true;
    later(() => this.room.leave(this));
  }

  /** The relay closes it. */
  end(code: number): void {
    if (this.closed) return;
    this.closed = true;
    this.cut = true;
    later(() => {
      this.onclose?.({ code });
      this.room.leave(this);
    });
  }

  /** The relay's bucket for this socket: false once it is empty. */
  spend(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * RELAY_SOCKET_FRAMES.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }

  deliver(data: Uint8Array): void {
    if (!this.closed) this.onmessage?.({ data: data.slice().buffer });
  }

  notice(peer: boolean): void {
    if (!this.closed) this.onmessage?.({ data: JSON.stringify({ t: 'state', peer, exp: this.room.exp }) });
  }
}

class Room {
  tv: Seat | null = null;
  phone: Seat | null = null;
  ended = false;
  private fromTv = 0;
  constructor(
    readonly exp: number,
    private readonly options: RelayOptions,
  ) {}

  join(seat: Seat): void {
    if (this.ended) {
      seat.end(4404);
      return;
    }
    this[seat.side]?.end(4001);
    this[seat.side] = seat;
    later(() => {
      seat.onopen?.({});
      const other = seat.side === 'tv' ? this.phone : this.tv;
      seat.notice(other !== null && !(seat.side === 'phone' && this.options.hideTv === true));
      if (!(seat.side === 'phone' && this.options.quietTv === true)) other?.notice(true);
    });
  }

  /** A frame `from` sent: frames sent before a socket's own close still go (they left first). */
  forward(from: Seat, data: Uint8Array): void {
    if (from.cut || this[from.side] !== from) return;
    if (data.length > 65536) return from.end(1009);
    if (!from.spend()) return from.end(4008);
    const to = from.side === 'tv' ? this.phone : this.tv;
    if (to === null) return;
    if (from.side === 'tv' && this.fromTv + 1 === this.options.dropTvFrame) {
      this.fromTv++;
      return;
    }
    if (from.closed && this.options.byeLagMs !== undefined) return later(() => to.deliver(data), this.options.byeLagMs);
    to.deliver(data);
    if (from.side === 'tv' && ++this.fromTv === this.options.phantomLeaveAfter) to.notice(false);
  }

  leave(seat: Seat): void {
    if (this[seat.side] !== seat) return;
    this[seat.side] = null;
    const other = seat.side === 'tv' ? this.phone : this.tv;
    if (other === null || (seat.side === 'tv' && this.options.silentLeave === true)) return;
    if (seat.side === 'tv' && this.options.leaveLagMs !== undefined) later(() => other.notice(false), this.options.leaveLagMs);
    else other.notice(false);
  }

  end(code: number): void {
    this.ended = true;
    this.tv?.end(code);
    this.phone?.end(code);
  }
}

/** The relay: `POST /v1/rooms`, and each socket's seat. */
class FakeRelay {
  readonly rooms = new Map<string, Room>();
  readonly seats: Seat[] = [];
  private opened = 0;
  constructor(private readonly options: RelayOptions = {}) {}

  readonly transport: ByteTransport = {
    get: (url, request) => {
      if (url !== `${BASE}/v1/rooms` || request?.method !== 'POST') return Promise.reject(new Error(`unexpected ${url}`));
      const index = this.opened++;
      const id = toBase64Url(new Uint8Array(16).fill(index + 1));
      const ttl = this.options.ttlMs?.(index) ?? (index === 0 ? 200 : 60000);
      const room = new Room(Date.now() + ttl, this.options);
      this.rooms.set(id, room);
      later(() => room.end(this.options.endCode ?? 4000), this.options.endAfterMs?.(index) ?? ttl);
      let body: Uint8Array | null = utf8(JSON.stringify({ room: id, exp: room.exp - (this.options.expShiftMs?.(index) ?? 0) }));
      return Promise.resolve({
        status: 201,
        header: () => null,
        read: () => {
          const chunk = body;
          body = null;
          return Promise.resolve(chunk);
        },
        cancel: () => undefined,
      });
    },
  };

  socket(url: string): Seat {
    const match = /^ws:\/\/relay\.test\/v1\/rooms\/([A-Za-z0-9_-]{22})\/(tv|phone)\?key=[A-Za-z0-9_-]{22}$/.exec(url);
    if (match === null) throw new Error(`unexpected socket ${url}`);
    const room = this.rooms.get(match[1]!)!;
    const seat = new Seat(room, match[2] as 'tv' | 'phone', this.options.bucket ?? RELAY_SOCKET_FRAMES.capacity);
    this.seats.push(seat);
    room.join(seat);
    if (seat.side === 'phone') this.options.onPhone?.();
    return seat;
  }
}

interface RelayWorker extends WorkerLike {
  terminated: boolean;
  fire(message: string): void;
}

/** A companion worker: the real handlers behind a message channel; its end drops its sockets. */
function relayWorker(relay: FakeRelay, dropClose: boolean): RelayWorker {
  const { port1, port2 } = new MessageChannel();
  ports.push(port1, port2);
  const seats: Seat[] = [];
  let server: RpcServer | null = null;
  server = serveRpc(
    port1 as unknown as RpcPort,
    relayHandlers({
      transport: relay.transport,
      socket: (url) => {
        const seat = relay.socket(url);
        seats.push(seat);
        return seat;
      },
      emit: (name, value) => server?.emit(name, value),
    }),
  );
  const worker: RelayWorker = {
    onerror: null,
    terminated: false,
    postMessage: (message, transfer) => {
      if (dropClose && (message as { m?: string }).m === 'close') return;
      port2.postMessage(message, transfer ?? []);
    },
    addEventListener: (type, listener) => port2.addEventListener(type, listener),
    removeEventListener: (type, listener) => port2.removeEventListener(type, listener),
    start: () => port2.start(),
    terminate: () => {
      worker.terminated = true;
      port1.close();
      for (const seat of seats) seat.drop();
    },
    fire: (message) => worker.onerror?.({ message, lineno: 1, colno: 2, preventDefault: () => undefined } as unknown as ErrorEvent),
  };
  return worker;
}

/** The page's run: an engine whose only worker is the companion worker, as vectors-main.ts makes it. */
function setUp(options: RelayOptions = {}, worker: { dropClose?: boolean } = {}) {
  const relay = new FakeRelay(options);
  const workers: RelayWorker[] = [];
  const errors: string[] = [];
  const unused = (): never => {
    throw new Error('not in this test');
  };
  const engine = new DataEngine({
    startQueryWorker: unused,
    startIngestWorker: unused,
    startEpgWorker: unused,
    startConfigWorker: unused,
    // Room B's worker first, then room A's (the one a seed may cut the close of).
    startRelayWorker: () => {
      const started = relayWorker(relay, workers.length === 1 && worker.dropClose === true);
      workers.push(started);
      return started;
    },
    onWorkerError: (error) => errors.push(`${error.worker}: ${error.message}`),
  });
  const phones: Seat[] = [];
  const check = (more: Partial<RelayCheckOptions> = {}) =>
    checkRelay({
      base: BASE,
      session: () => engine.relay(),
      socket: (url) => {
        const seat = relay.socket(url);
        phones.push(seat);
        return seat;
      },
      workerErrors: () => errors,
      ...FAST,
      ...more,
    });
  return { relay, engine, workers, errors, phones, check };
}

const byName = <T extends { readonly name: string }>(results: readonly T[], name: string): T => results.find((r) => r.name === name)!;

/** The failing checks' names and details, and how many after them were not run. */
function failures(results: readonly { name: string; ok: boolean; detail: string }[]): { failed: [string, string][]; notRun: number } {
  const failed = results.filter((r) => !r.ok && r.detail !== 'not run: an earlier check failed').map((r): [string, string] => [r.name, r.detail]);
  return { failed, notRun: results.filter((r) => r.detail === 'not run: an earlier check failed').length };
}

describe('checkRelay', () => {
  it('pins its limits', () => {
    expect([RELAY_CHECK_BURST, RELAY_CHECK_END_MS, RELAY_CHECK_STEP_MS, RELAY_CHECK_SKEW_MS, RELAY_CHECK_PAGE_ROWS, RELAY_CHECK_PAGE_MIN]).toEqual([150, 2500, 10000, 2000, 200, 50]);
    // Past the relay's bucket: an unpaced burst would be closed with 4008.
    expect(RELAY_CHECK_BURST).toBeGreaterThan(RELAY_SOCKET_FRAMES.capacity);
    expect(RELAY_CHECK_NAMES).toEqual(['relay.open', 'relay.link', 'relay.join', 'relay.accept', 'relay.hello', 'relay.take', 'relay.key', 'relay.page', 'relay.burst', 'relay.bye', 'relay.left', 'relay.end']);
  });

  it('passes every check in order over a relay that behaves, and leaves nothing open', async () => {
    const { relay, workers, errors, phones, check } = setUp();
    const results = await check();
    expect(failures(results)).toEqual({ failed: [], notRun: 0 });
    expect(results.map((r) => r.name)).toEqual(RELAY_CHECK_NAMES);
    expect(results.every((r) => r.detail === '' && r.ms >= 0)).toBe(true);
    // The burst was paced: 20 frames past the 80 sent at once, at 18 a second.
    expect(byName(results, 'relay.burst').ms).toBeGreaterThan(800);
    expect(byName(results, 'relay.bye').ms).toBeLessThan(RELAY_CLOSE_GRACE_MS);
    expect(byName(results, 'relay.left').ms).toBeLessThan(RELAY_CLOSE_GRACE_MS);
    // Room B ended at its exp (200 ms after its opening), well before the run reached the check.
    expect(byName(results, 'relay.end').ms).toBeGreaterThanOrEqual(0);
    expect(byName(results, 'relay.end').ms).toBeLessThan(500);
    // Two rooms, the TV's socket closed by itself with 1000, the phone's too; both workers end after the grace.
    expect(relay.rooms.size).toBe(2);
    const tvSeats = relay.seats.filter((s) => s.side === 'tv');
    expect(tvSeats).toHaveLength(2);
    expect(tvSeats[1]!.closes).toEqual([1000]);
    expect(phones).toHaveLength(1);
    expect(phones[0]!.closes).toEqual([1000]);
    expect(phones[0]!.binaryType).toBe('arraybuffer');
    await vi.waitFor(() => expect(workers.map((w) => w.terminated)).toEqual([true, true]), { timeout: RELAY_CLOSE_GRACE_MS + 1000 });
    expect(errors).toEqual([]);
  }, 20_000);

  it('fails relay.bye when the worker never gets the close and only its end cuts the socket (the self-test seed), and runs nothing after it', async () => {
    const { check } = setUp({}, { dropClose: true });
    const results = await check();
    expect(failures(results)).toEqual({ failed: [['relay.bye', `waited ${2 * RELAY_CLOSE_GRACE_MS} ms for a frame from the TV`]], notRun: 2 });
    expect(results.map((r) => r.name)).toEqual(RELAY_CHECK_NAMES);
  }, 20_000);

  it('fails relay.burst when the relay drops the TV mid-burst (a bucket smaller than the worker paces for)', async () => {
    const { check } = setUp({ bucket: 40 });
    const { failed, notRun } = failures(await check());
    expect(failed).toHaveLength(1);
    expect(failed[0]![0]).toBe('relay.burst');
    expect(failed[0]![1]).toMatch(/^the (TV's socket dropped after \d+ of 100 frames: \[\{"connected":false|relay told the phone the TV left after \d+ of 100 frames)/);
    expect(notRun).toBe(3);
  }, 20_000);

  it("stops at once when room A ends, naming the room's reason", async () => {
    const { check } = setUp({ ttlMs: (i) => (i === 0 ? 60000 : 60000), endAfterMs: (i) => (i === 1 ? 50 : 60000) });
    const { failed, notRun } = failures(await check());
    expect(failed).toHaveLength(1);
    expect(failed[0]![1]).toBe('room A ended: time');
    expect(notRun).toBe(RELAY_CHECK_NAMES.length - 1 - RELAY_CHECK_NAMES.indexOf(failed[0]![0] as (typeof RELAY_CHECK_NAMES)[number]));
  }, 20_000);

  it("names room A's end when it lands between a step's wait and its call, as under load (take answered false, step 95c)", async () => {
    const { relay, engine, check } = setUp();
    let made = 0;
    const results = await check({
      session: () => {
        const session = engine.relay();
        // Room B's session first, then room A's: room A ends as the take goes out, and its end
        // reaches the page before take's false answer.
        if (made++ === 0) return session;
        const wrapped: RelaySession = {
          open: (base, lang) => session.open(base, lang),
          code: (api) => session.code(api),
          take: async (id) => {
            const ended = new Promise<void>((resolve) => {
              const off = session.on('ended', () => {
                off();
                resolve();
              });
            });
            [...relay.rooms.values()][1]!.end(4000);
            await ended;
            return session.take(id);
          },
          refuse: (id) => session.refuse(id),
          answer: (body) => session.answer(body),
          field: (field) => session.field(field),
          trust: (n, tv) => session.trust(n, tv),
          on: (name, listener) => session.on(name, listener),
          close: () => session.close(),
        };
        return wrapped;
      },
    });
    expect(failures(results).failed).toEqual([['relay.take', 'room A ended: time']]);
  }, 20_000);

  it("stops at once when a companion worker dies, with the worker's error", async () => {
    // Room A's worker dies as the phone joins: the wait for the relay's notice to the phone ends at once.
    const box: { fire?: () => void } = {};
    const { workers, check } = setUp({ onPhone: () => box.fire?.() });
    box.fire = () => workers[1]!.fire('boom');
    const started = Date.now();
    expect(failures(await check()).failed).toEqual([['relay.join', 'a companion worker failed: relay: boom']]);
    expect(Date.now() - started).toBeLessThan(FAST.stepMs!);
  }, 20_000);

  it("fails relay.end when room B's end comes late, early or for another reason", async () => {
    const late = setUp({ ttlMs: (i) => (i === 0 ? 100 : 60000), endAfterMs: (i) => (i === 0 ? 4000 : 60000) });
    const lateFailed = failures(await late.check({ endMs: 1000 })).failed;
    expect(lateFailed).toHaveLength(1);
    expect(lateFailed[0]![0]).toBe('relay.end');
    expect(lateFailed[0]![1]).toMatch(/^waited \d+ ms for room B's end$/);
    const early = setUp({ ttlMs: (i) => (i === 0 ? 60000 : 60000), endAfterMs: (i) => (i === 0 ? 100 : 60000) });
    const earlyFailed = failures(await early.check()).failed;
    expect(earlyFailed).toHaveLength(1);
    expect(earlyFailed[0]![0]).toBe('relay.end');
    expect(earlyFailed[0]![1]).toMatch(/^room B ended \d+ ms before its exp$/);
    const gone = setUp({ endCode: 4404 });
    expect(failures(await gone.check()).failed).toEqual([['relay.end', 'room B ended: gone']]);
  }, 30_000);

  it("passes when room B's end comes as 1006 and its retry finds no room, as on Chromium 68 (leg 250)", async () => {
    const results = await setUp({ endCode: 1006 }).check({ endMs: 3000 });
    expect(failures(results)).toEqual({ failed: [], notRun: 0 });
    // After the retry's 1 s.
    expect(byName(results, 'relay.end').ms).toBeGreaterThanOrEqual(900);
  }, 20_000);

  it('fails relay.join when the relay tells the phone the tv seat is empty, and still closes both sessions', async () => {
    const { workers, check } = setUp({ hideTv: true });
    expect(failures(await check()).failed).toEqual([['relay.join', 'the relay told the phone the tv seat is empty']]);
    await vi.waitFor(() => expect(workers.map((w) => w.terminated)).toEqual([true, true]), { timeout: RELAY_CLOSE_GRACE_MS + 1000 });
  }, 20_000);

  it('fails relay.join when the TV never hears that the phone came', async () => {
    const { check } = setUp({ quietTv: true });
    expect(failures(await check()).failed).toEqual([['relay.join', `waited ${FAST.stepMs} ms for the phone at the TV`]]);
  }, 20_000);

  it("fails relay.burst on the TV's link dropping, and on the relay telling the phone the TV left, each alone", async () => {
    const dropped = failures(await setUp({ bucket: 40, silentLeave: true }).check()).failed;
    expect(dropped).toHaveLength(1);
    expect(dropped[0]![1]).toMatch(/^the TV's socket dropped after \d+ of 100 frames: \[\{"connected":false/);
    // Four frames from the TV before the burst (the accept, two acks, the page): the phantom comes in it.
    const phantom = failures(await setUp({ phantomLeaveAfter: 14 }).check()).failed;
    expect(phantom).toHaveLength(1);
    expect(phantom[0]![0]).toBe('relay.burst');
    expect(phantom[0]![1]).toMatch(/^the relay told the phone the TV left after \d+ of 100 frames$/);
  }, 30_000);

  it('fails relay.bye when the bye comes after the grace, and relay.left when the TV leaves after it', async () => {
    const bye = failures(await setUp({ byeLagMs: 1300 }).check()).failed;
    expect(bye).toHaveLength(1);
    expect(bye[0]![0]).toBe('relay.bye');
    expect(bye[0]![1]).toMatch(/^the bye came 1\d{3} ms after the close: the worker ends at 1000 ms$/);
    const left = failures(await setUp({ leaveLagMs: 1300 }).check()).failed;
    expect(left).toHaveLength(1);
    expect(left[0]![0]).toBe('relay.left');
    expect(left[0]![1]).toMatch(/^the TV left 1\d{3} ms after the close: its socket ended with the worker \(1000 ms\), not by its own close$/);
  }, 30_000);

  it('fails relay.burst when a frame of it goes missing: the phone reads the next one in its place', async () => {
    // The accept, two acks and the page come first: the tenth frame is the burst's sixth.
    const { failed } = failures(await setUp({ dropTvFrame: 10 }).check());
    expect(failed).toEqual([['relay.burst', 'frame 5 of the burst is {"f":7,"input":"text","k":"field","label":"","max":10,"value":"6"}']]);
  }, 20_000);

  it("records room B's end as the time after its exp, and fails one later than endMs", async () => {
    const results = await setUp({ ttlMs: (i) => (i === 0 ? 100 : 60000), endAfterMs: (i) => (i === 0 ? 450 : 60000) }).check();
    expect(failures(results)).toEqual({ failed: [], notRun: 0 });
    expect(byName(results, 'relay.end').ms).toBeGreaterThanOrEqual(300);
    expect(byName(results, 'relay.end').ms).toBeLessThan(1000);
    const shifted = failures(await setUp({ expShiftMs: (i) => (i === 0 ? 2500 : 0) }).check()).failed;
    expect(shifted).toHaveLength(1);
    expect(shifted[0]![0]).toBe('relay.end');
    expect(shifted[0]![1]).toMatch(/^room B ended 2\d{3} ms after its exp$/);
  }, 30_000);

  it('fails relay.open when the relay answers no room', async () => {
    const { relay, check } = setUp();
    (relay as { transport: ByteTransport }).transport.get = () => Promise.reject(new Error('offline'));
    const results = await check();
    const { failed, notRun } = failures(results);
    expect(failed).toHaveLength(1);
    expect(failed[0]![0]).toBe('relay.open');
    expect(failed[0]![1]).toMatch(/^room B: /);
    expect(notRun).toBe(RELAY_CHECK_NAMES.length - 1);
  }, 20_000);
});
