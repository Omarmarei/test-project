import type { RelayPhoneSession } from '@lablo/crypto';
import { boxKeyPairFromSecretKey, relayDoorKey, relayDoorName, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import type { ByteTransport, RelaySocket, RpcHandlers, RpcPort, RpcServer } from '@lablo/data';
import { helperListenerHandlers, openDatabase, relayHandlers, serveRpc } from '@lablo/data';
import { IDBFactory as FakeIDBFactory } from 'fake-indexeddb';
import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import type { RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataEngineOptions, RelaySessionEvents, WorkerError, WorkerLike } from './engine';
import { DataEngine, RELAY_CLOSE_GRACE_MS } from './engine';

/**
 * `DataEngine.relay` (RELAY step 77c2a): one companion worker per opening of the phone remote. The
 * worker here serves the real `relayHandlers` over a message channel, with a fake relay (the
 * room's answer and its socket) and a phone made from `@lablo/crypto`'s session.
 */

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  vi.useRealTimers();
});

const BASE = 'http://relay.test';
const ROOM = 'R'.repeat(21) + 'A';
const EXP = 1_900_000_000_000;
/** T in these tests, so the phone can seal to it. */
const ROOM_KEYS = boxKeyPairFromSecretKey(new Uint8Array(32).fill(7));
/** The TV's helper key pair (step 79a1). */
const HELPER_KEYS = boxKeyPairFromSecretKey(new Uint8Array(32).fill(8));

interface FakeWorker extends WorkerLike {
  fire(event: Partial<ErrorEvent>): void;
  terminated: boolean;
  /** The methods the app called, in order, as posted (whether or not anything answers). */
  readonly posted: string[];
  /** What serves `handlers` (null: nothing answers). */
  readonly server: RpcServer | null;
}

/** A worker serving `handlers` (none: it never answers). */
function fakeWorker(handlers: RpcHandlers | null): FakeWorker {
  let post: RpcPort['postMessage'] = () => undefined;
  let listen: RpcPort['addEventListener'] = () => undefined;
  let unlisten: RpcPort['removeEventListener'] = () => undefined;
  let start: () => void = () => undefined;
  let server: RpcServer | null = null;
  const posted: string[] = [];
  if (handlers !== null) {
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    server = serveRpc(port1 as unknown as RpcPort, handlers);
    post = (message, transfer) => port2.postMessage(message, transfer ?? []);
    listen = (type, listener) => port2.addEventListener(type, listener);
    unlisten = (type, listener) => port2.removeEventListener(type, listener);
    start = () => port2.start();
  }
  const worker: FakeWorker = {
    onerror: null,
    terminated: false,
    posted,
    server,
    postMessage: (message, transfer) => {
      const call = message as { t?: string; m?: string };
      if (call.t === 'call' && call.m !== undefined) posted.push(call.m);
      post(message, transfer);
    },
    addEventListener: (type, listener) => listen(type, listener),
    removeEventListener: (type, listener) => unlisten(type, listener),
    start: () => start(),
    terminate: () => {
      worker.terminated = true;
    },
    fire: (event) => worker.onerror?.(event as ErrorEvent),
  };
  return worker;
}

/** The relay's side of the tv seat. */
class FakeSocket implements RelaySocket {
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: Uint8Array[] = [];
  /** The text frames sent (the heartbeat's pings, step 78b2), each answered at once as the relay's runtime does. */
  readonly texts: string[] = [];
  readonly closes: (number | undefined)[] = [];
  constructor(readonly url: string) {}
  send(data: Uint8Array | string): void {
    if (typeof data === 'string') {
      this.texts.push(data);
      if (data === RELAY_PING) this.onmessage?.({ data: RELAY_PONG });
      return;
    }
    this.sent.push(new Uint8Array(data));
  }
  close(code?: number): void {
    this.closes.push(code);
  }
  /** Opens, then the relay's notice. */
  seat(peer: boolean): void {
    this.onopen?.({});
    this.onmessage?.({ data: JSON.stringify({ t: 'state', peer, exp: EXP }) });
  }
  frame(bytes: Uint8Array): void {
    this.onmessage?.({ data: bytes.slice().buffer });
  }
  drop(code: number): void {
    this.onclose?.({ code });
  }
}

/** Our API's origin, for the typed code (step 78a2b). */
const API = 'http://api.test';
/** The typed code's registrations the API heard: their bodies. */
const registered: string[] = [];

/** `POST /v1/rooms` answered with a room; `POST <API>/v1/remote` with a code. */
const transport: ByteTransport = {
  get: (url, request) => {
    if (request?.method !== 'POST' || (url !== `${BASE}/v1/rooms` && url !== `${API}/v1/remote`)) return Promise.reject(new Error(`unexpected ${url}`));
    const room = url === `${BASE}/v1/rooms`;
    if (!room) registered.push(request.body ?? '');
    let body: Uint8Array | null = utf8(JSON.stringify(room ? { room: ROOM, exp: EXP } : { code: 'ABCD2345', exp: EXP + 600_000 }));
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

/** A phone in the room: its open, then frames sealed to the TV's session. */
class Phone {
  private readonly start = startRelaySession(ROOM_KEYS.publicKey);
  session: RelayPhoneSession | null = null;
  private read = 0;
  constructor(private readonly socket: FakeSocket) {}

  /** Sends the open: the TV's hello from its accept. */
  join(): RelayTvBody | null {
    this.socket.frame(this.start.frame);
    const accepted = this.start.accept(this.socket.sent[this.read++]!);
    if (accepted === null) return null;
    this.session = accepted.session;
    return readTvBody(new TextDecoder().decode(accepted.body));
  }

  send(body: Record<string, unknown>): void {
    this.socket.frame(this.session!.seal(utf8(JSON.stringify(body))));
  }

  /** The TV bodies sent since the last look. */
  bodies(): (RelayTvBody | null)[] {
    const out: (RelayTvBody | null)[] = [];
    while (this.read < this.socket.sent.length) {
      const plain = this.session!.open(this.socket.sent[this.read++]!);
      out.push(plain === null ? null : readTvBody(new TextDecoder().decode(plain)));
    }
    return out;
  }
}

type Heard = { [K in keyof RelaySessionEvents]: [K, RelaySessionEvents[K]] }[keyof RelaySessionEvents];

/** An engine whose relay workers serve the real client over fake sockets; the other workers never answer. */
function setup(options: Partial<DataEngineOptions> = {}) {
  const workers: FakeWorker[] = [];
  const sockets: FakeSocket[] = [];
  const reports: WorkerError[] = [];
  const factory = new FakeIDBFactory();
  const idle = () => fakeWorker(null);
  const engine = new DataEngine({
    startQueryWorker: idle,
    startIngestWorker: idle,
    startEpgWorker: idle,
    startConfigWorker: idle,
    startRelayWorker: () => {
      // As the worker entry does: the client's events go out through the server.
      let server: RpcServer | null = null;
      const worker = fakeWorker(
        relayHandlers({
          transport,
          socket: (url) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
          },
          emit: (name, value) => server?.emit(name, value),
          keyPair: () => ROOM_KEYS,
          random: (length) => new Uint8Array(length).fill(9),
          // The helpers record (step 79a1): one database for every worker of this engine, as the TV's.
          openDb: () => openDatabase(factory),
          helperKeyPair: () => HELPER_KEYS,
          now: () => 5000,
        }),
      );
      server = worker.server;
      workers.push(worker);
      return worker;
    },
    onWorkerError: (error) => reports.push(error),
    ...options,
  });
  return { engine, workers, sockets, reports };
}

/** Every event of `session`, in order. */
function listen(session: { on<K extends keyof RelaySessionEvents>(name: K, listener: (value: RelaySessionEvents[K]) => void): () => void }): Heard[] {
  const heard: Heard[] = [];
  for (const name of ['link', 'hello', 'request', 'left', 'ended'] as const) session.on(name, (value) => heard.push([name, value] as Heard));
  return heard;
}

describe('the data engine: relay (step 77c2a)', () => {
  it("registers the room's typed code through its worker (step 78a2b): the room and a second key, never T", async () => {
    registered.length = 0;
    const t = setup();
    const session = t.engine.relay();
    await session.open(BASE, 'en');
    expect(await session.code(API)).toEqual({ ok: true, code: 'ABCD2345', exp: EXP + 600_000 });
    expect(t.workers[0]!.posted).toEqual(['open', 'code']);
    expect(registered).toHaveLength(1);
    const sent = JSON.parse(registered[0]!) as { room: string; tvPk: string };
    expect(sent.room).toBe(ROOM);
    expect(sent.tvPk).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sent.tvPk).not.toBe(toBase64Url(ROOM_KEYS.publicKey));
    session.close();
  });

  it("runs a phone remote's session in a companion worker of its own: the calls and the events pass through, and close says bye and ends the worker", async () => {
    const t = setup();
    const session = t.engine.relay();
    expect(t.workers).toHaveLength(1);
    const heard = listen(session);

    expect(await session.open(BASE, 'ar')).toEqual({ ok: true, room: ROOM, exp: EXP, key: toBase64Url(ROOM_KEYS.publicKey) });
    expect(t.sockets.map((s) => s.url)).toEqual([`ws://relay.test/v1/rooms/${ROOM}/tv?key=${toBase64Url(new Uint8Array(16).fill(9))}`]);
    const socket = t.sockets[0]!;
    socket.seat(true);
    await vi.waitFor(() => expect(heard).toEqual([['link', { connected: true, peer: true }]]));

    // The phone joins (the TV's hello in its language) and says hello: the app sees its six digits and takes it.
    const phone = new Phone(socket);
    expect(phone.join()).toEqual({ k: 'hello', v: 1, lang: 'ar' });
    phone.send({ k: 'hello', n: 1, v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) });
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    expect(heard[1]).toEqual(['hello', { session: 1, sas: phone.session!.sas, lang: 'en', via: 'qr' }]);
    expect(await session.take(1)).toBe(true);
    expect(phone.bodies()).toEqual([{ k: 'ack', re: 1 }]);

    // A request, its answer, the focused field.
    phone.send({ k: 'key', n: 2, key: 'OK' });
    await vi.waitFor(() => expect(heard).toHaveLength(3));
    expect(heard[2]).toEqual(['request', { session: 1, body: { k: 'key', n: 2, key: 'OK' } }]);
    expect(await session.answer({ k: 'ack', re: 2 })).toBe(true);
    expect(await session.answer({ k: 'ack', re: 2 })).toBe(false);
    expect(await session.field({ f: 1, input: 'text', label: '', value: 'abc', max: 40 })).toBe(true);
    expect(await session.refuse(1)).toBe(false);
    expect(phone.bodies()).toEqual([
      { k: 'ack', re: 2 },
      { k: 'field', f: 1, input: 'text', label: '', value: 'abc', max: 40 },
    ]);
    const worker = t.workers[0]!;
    expect(worker.posted).toEqual(['open', 'take', 'answer', 'answer', 'field', 'refuse']);

    // Close: the worker's close goes out (the bye, the socket closed with 1000); calls after it
    // reject at once, events stop, and the worker ends after the grace.
    session.close();
    expect(worker.posted).toEqual(['open', 'take', 'answer', 'answer', 'field', 'refuse', 'close']);
    await expect(session.take(1)).rejects.toThrow('RPC client closed');
    await vi.waitFor(() => expect(socket.closes).toEqual([1000]));
    expect(phone.bodies()).toEqual([{ k: 'bye' }]);
    expect(worker.terminated).toBe(false);
    worker.server!.emit('link', { connected: false, peer: false });
    await vi.waitFor(() => expect(worker.terminated).toBe(true), { timeout: RELAY_CLOSE_GRACE_MS + 2000 });
    expect(heard).toHaveLength(3);
    session.close();
    expect(worker.posted).toHaveLength(7);

    // The next opening has a worker of its own.
    t.engine.relay();
    expect(t.workers).toHaveLength(2);
    expect(t.workers[1]!.terminated).toBe(false);
    expect(t.reports).toEqual([]);
  });

  it("passes the TV's sound buttons to the room's hello (step 96x)", async () => {
    const t = setup();
    const session = t.engine.relay();
    expect((await session.open(BASE, 'en', ['up', 'down', 'mute'])).ok).toBe(true);
    const socket = t.sockets[0]!;
    socket.seat(true);
    const phone = new Phone(socket);
    expect(phone.join()).toEqual({ k: 'hello', v: 1, lang: 'en', sound: ['up', 'down', 'mute'] });
    session.close();
  });

  it("refuses a phone's hello: its ack says refused, and the session leaves", async () => {
    const t = setup();
    const session = t.engine.relay();
    const heard = listen(session);
    expect((await session.open(BASE, 'en')).ok).toBe(true);
    const socket = t.sockets[0]!;
    socket.seat(true);
    const phone = new Phone(socket);
    expect(phone.join()).toEqual({ k: 'hello', v: 1, lang: 'en' });
    phone.send({ k: 'hello', n: 4, v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) });
    await vi.waitFor(() => expect(heard.map(([name]) => name)).toEqual(['link', 'hello']));
    expect(await session.refuse(1)).toBe(true);
    expect(phone.bodies()).toEqual([{ k: 'ack', re: 4, why: 'refused' }]);
    await vi.waitFor(() => expect(heard[2]).toEqual(['left', { session: 1 }]));
    expect(await session.take(1)).toBe(false);
    expect(t.workers[0]!.posted).toEqual(['open', 'refuse', 'take']);
    session.close();
  });

  it("gives the room's end to `ended`, and an unsubscribed listener hears nothing", async () => {
    const t = setup();
    const session = t.engine.relay();
    const ends: RelaySessionEvents['ended'][] = [];
    const missed: RelaySessionEvents['ended'][] = [];
    session.on('ended', (value) => ends.push(value));
    const off = session.on('ended', (value) => missed.push(value));
    off();
    off();
    expect((await session.open(BASE, 'ar')).ok).toBe(true);
    t.sockets[0]!.seat(false);
    t.sockets[0]!.drop(4404);
    await vi.waitFor(() => expect(ends).toEqual([{ why: 'gone' }]));
    expect(missed).toEqual([]);
    // The room is over, the worker not: the app opens another room or closes.
    expect(t.workers[0]!.terminated).toBe(false);
    session.close();
  });

  it('ends the worker exactly RELAY_CLOSE_GRACE_MS after close, posting its close first', () => {
    expect(RELAY_CLOSE_GRACE_MS).toBe(1000);
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const t = setup({
      startRelayWorker: () => {
        const worker = fakeWorker(null);
        workers.push(worker);
        return worker;
      },
    });
    const session = t.engine.relay();
    session.close();
    expect(workers[0]!.posted).toEqual(['close']);
    vi.advanceTimersByTime(RELAY_CLOSE_GRACE_MS - 1);
    expect(workers[0]!.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    expect(workers[0]!.terminated).toBe(true);
    // A second close: no second call, nothing more.
    session.close();
    expect(workers[0]!.posted).toEqual(['close']);
  });

  it('ends the session when its worker dies: the calls reject, `ended` says `failed` once, the worker ends, the error is reported as the relay\'s', async () => {
    const workers: FakeWorker[] = [];
    const t = setup({
      startRelayWorker: () => {
        const worker = fakeWorker(null);
        workers.push(worker);
        return worker;
      },
    });
    const session = t.engine.relay();
    const ends: RelaySessionEvents['ended'][] = [];
    const missed: RelaySessionEvents['ended'][] = [];
    const links: RelaySessionEvents['link'][] = [];
    session.on('ended', (value) => ends.push(value));
    session.on('link', (value) => links.push(value));
    session.on('ended', (value) => missed.push(value))();
    const pending = session.open(BASE, 'en');
    workers[0]!.fire({ message: 'Uncaught Error: boom', lineno: 3, colno: 4 });
    await expect(pending).rejects.toThrow(/^Relay worker failed: Uncaught Error: boom$/);
    await expect(session.field({ f: 1, input: 'none', label: '', value: '', max: 0 })).rejects.toThrow(/^Relay worker failed/);
    expect(ends).toEqual([{ why: 'failed' }]);
    expect(missed).toEqual([]);
    expect(links).toEqual([]);
    expect(workers[0]!.terminated).toBe(true);
    expect(t.reports).toEqual([{ worker: 'relay', message: 'Uncaught Error: boom', line: 3, col: 4 }]);
    // A later error is reported but ends nothing twice; a close after it posts nothing.
    workers[0]!.fire({ message: 'Uncaught Error: again', lineno: 5, colno: 6 });
    expect(ends).toHaveLength(1);
    expect(t.reports).toHaveLength(2);
    session.close();
    expect(workers[0]!.posted).toEqual(['open']);
    // Calls still say why: the worker's error, not the close's.
    await expect(session.take(1)).rejects.toThrow(/^Relay worker failed: Uncaught Error: again$/);

    // A worker whose script didn't load fires an error with no message.
    const other = t.engine.relay();
    const failed = other.take(1);
    workers[1]!.fire({});
    await expect(failed).rejects.toThrow(/^Relay worker failed: unknown error$/);
  });

  it('hears no failure after close: a worker dying in its grace is reported, and nothing ends twice', () => {
    const workers: FakeWorker[] = [];
    const t = setup({
      startRelayWorker: () => {
        const worker = fakeWorker(null);
        workers.push(worker);
        return worker;
      },
    });
    const session = t.engine.relay();
    const ends: RelaySessionEvents['ended'][] = [];
    session.on('ended', (value) => ends.push(value));
    session.close();
    workers[0]!.fire({ message: 'Uncaught Error: late', lineno: 1, colno: 1 });
    expect(ends).toEqual([]);
    expect(t.reports).toHaveLength(1);
  });

  it('refuses without a relay worker', async () => {
    const t = setup({ startRelayWorker: undefined });
    expect(() => t.engine.relay()).toThrow('This data engine has no relay worker');
    expect(() => t.engine.helperListener()).toThrow('This data engine has no relay worker');
    await expect(t.engine.helpers()).rejects.toThrow('This data engine has no relay worker');
    await expect(t.engine.forgetHelper('x')).rejects.toThrow('This data engine has no relay worker');
  });

  it("keeps a helper phone through the session's `trust` (step 79a1); Settings' list and remove each run in a worker of their own, ended after", async () => {
    const t = setup();
    const session = t.engine.relay();
    const heard = listen(session);
    await session.open(BASE, 'en');
    const socket = t.sockets[0]!;
    socket.seat(true);
    const phone = new Phone(socket);
    phone.join();
    phone.send({ k: 'hello', n: 1, v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) });
    await vi.waitFor(() => expect(heard.filter(([name]) => name === 'hello')).toHaveLength(1));
    expect(await session.take(1)).toBe(true);
    phone.bodies();

    const phoneKey = toBase64Url(new Uint8Array(32).fill(5));
    phone.send({ k: 'trust', n: 2, key: phoneKey, name: 'Sara' });
    await vi.waitFor(() => expect(heard.filter(([name]) => name === 'request')).toEqual([['request', { session: 1, body: { k: 'trust', n: 2, name: 'Sara' } }]]));
    expect(await session.trust(2, 'tizen')).toBe('trusted');
    expect(phone.bodies()).toEqual([{ k: 'trusted', re: 2, key: toBase64Url(HELPER_KEYS.publicKey), tv: 'tizen', door: toBase64Url(relayDoorName(relayDoorKey(HELPER_KEYS.secretKey))) }]);
    expect(t.workers[0]!.posted).toContain('trust');

    const id = toBase64Url(new Uint8Array(8).fill(9));
    expect(await t.engine.helpers()).toEqual([{ id, name: 'Sara', added: 5000 }]);
    expect(t.workers).toHaveLength(2);
    expect(t.workers[1]!.posted).toEqual(['helpers']);
    expect(t.workers[1]!.terminated).toBe(true);
    expect(await t.engine.forgetHelper(id)).toBe(true);
    expect(t.workers[2]!.posted).toEqual(['forgetHelper']);
    expect(t.workers[2]!.terminated).toBe(true);
    expect(await t.engine.helpers()).toEqual([]);
    // The session's own worker runs on.
    expect(t.workers[0]!.terminated).toBe(false);
    session.close();
    expect(t.reports).toEqual([]);
  });
});

describe('the data engine: the helper listener (step 79b3a)', () => {
  /** A relay worker serving stand-ins of the listener's calls: what each got, and its events by hand. */
  function standIn() {
    const got: unknown[] = [];
    const workers: FakeWorker[] = [];
    const t = setup({
      startRelayWorker: () => {
        const worker = fakeWorker({
          listen: (req: unknown) => {
            got.push(['listen', req]);
            return 'listening';
          },
          helpersChanged: () => {
            got.push(['helpersChanged']);
            return false;
          },
          answerHelper: (req: unknown) => {
            got.push(['answerHelper', req]);
            return true;
          },
          stopListening: () => {
            got.push(['stopListening']);
          },
        });
        workers.push(worker);
        return worker;
      },
    });
    return { ...t, got, workers };
  }

  it('runs in a relay worker of its own: the calls and the events pass through, and close posts `stopListening` and ends the worker after the grace', async () => {
    const t = standIn();
    const listener = t.engine.helperListener();
    expect(t.workers).toHaveLength(1);
    const heard: [string, unknown][] = [];
    for (const name of ['helper', 'helperLeft', 'helperRequest', 'stopped'] as const) listener.on(name, (value) => heard.push([name, value]));
    expect(await listener.listen(BASE, 'ar')).toBe('listening');
    expect(await listener.helpersChanged()).toBe(false);
    expect(await listener.answer(2, { k: 'ack', re: 4, why: 'refused' })).toBe(true);
    expect(t.got).toEqual([['listen', { base: BASE, lang: 'ar' }], ['helpersChanged'], ['answerHelper', { id: 2, body: { k: 'ack', re: 4, why: 'refused' } }]]);

    const server = t.workers[0]!.server!;
    server.emit('helper', { id: 1, phone: 'p1', name: 'Sara', lang: 'en' });
    server.emit('helperRequest', { id: 1, body: { k: 'key', n: 3, key: 'OK' } });
    server.emit('helperLeft', { id: 1 });
    server.emit('stopped', { why: 'taken' });
    await vi.waitFor(() => expect(heard).toHaveLength(4));
    expect(heard).toEqual([
      ['helper', { id: 1, phone: 'p1', name: 'Sara', lang: 'en' }],
      ['helperRequest', { id: 1, body: { k: 'key', n: 3, key: 'OK' } }],
      ['helperLeft', { id: 1 }],
      ['stopped', { why: 'taken' }],
    ]);

    vi.useFakeTimers();
    listener.close();
    expect(t.workers[0]!.posted).toEqual(['listen', 'helpersChanged', 'answerHelper', 'stopListening']);
    vi.advanceTimersByTime(RELAY_CLOSE_GRACE_MS - 1);
    expect(t.workers[0]!.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.workers[0]!.terminated).toBe(true);
    listener.close();
    expect(t.workers[0]!.posted).toHaveLength(4);
    await expect(listener.helpersChanged()).rejects.toThrow();
    expect(t.reports).toEqual([]);
  });

  it('stops when its worker dies: `stopped` says `failed` once (an unsubscribed listener hears nothing), the calls reject, the worker ends', async () => {
    const workers: FakeWorker[] = [];
    const t = setup({
      startRelayWorker: () => {
        const worker = fakeWorker(null);
        workers.push(worker);
        return worker;
      },
    });
    const listener = t.engine.helperListener();
    const stops: unknown[] = [];
    const missed: unknown[] = [];
    const helpers: unknown[] = [];
    listener.on('stopped', (value) => stops.push(value));
    listener.on('helper', (value) => helpers.push(value));
    listener.on('stopped', (value) => missed.push(value))();
    const pending = listener.listen(BASE, 'en');
    workers[0]!.fire({ message: 'Uncaught Error: boom', lineno: 1, colno: 2 });
    await expect(pending).rejects.toThrow(/^Relay worker failed: Uncaught Error: boom$/);
    await expect(listener.answer(1, { k: 'ack', re: 1, why: 'refused' })).rejects.toThrow(/^Relay worker failed/);
    expect(stops).toEqual([{ why: 'failed' }]);
    expect(missed).toEqual([]);
    expect(helpers).toEqual([]);
    expect(workers[0]!.terminated).toBe(true);
    expect(t.reports).toEqual([{ worker: 'relay', message: 'Uncaught Error: boom', line: 1, col: 2 }]);
    workers[0]!.fire({ message: 'again' });
    expect(stops).toHaveLength(1);
    listener.close();
    expect(workers[0]!.posted).toEqual(['listen']);
  });

  it("serves the real listener: with no helper kept, `listen` answers `none` and opens no socket", async () => {
    const sockets: string[] = [];
    const factory = new FakeIDBFactory();
    const t = setup({
      startRelayWorker: () => {
        let server: RpcServer | null = null;
        const options = {
          transport,
          socket: (url: string) => {
            sockets.push(url);
            return new FakeSocket(url);
          },
          emit: (name: string, value: unknown) => server?.emit(name, value),
          openDb: () => openDatabase(factory),
        };
        const worker = fakeWorker({ ...relayHandlers(options), ...helperListenerHandlers(options) });
        server = worker.server;
        return worker;
      },
    });
    const listener = t.engine.helperListener();
    expect(await listener.listen(BASE, 'en')).toBe('none');
    expect(await listener.helpersChanged()).toBe(false);
    expect(sockets).toEqual([]);
    listener.close();
  });
});
