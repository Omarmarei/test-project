import { createHash, hkdfSync } from 'node:crypto';
import type { BoxKeyPair, RelayPhoneSession } from '@lablo/crypto';
import { fromBase64Url, newBoxKeyPair, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import { RELAY_CLOSE, RELAY_FRAME_MAX_BYTES, RELAY_PING, RELAY_PING_MS, RELAY_PONG_TIMEOUT_MS, RELAY_ROOM_IDLE_MS, RELAY_SOCKET_BYTES, RELAY_SOCKET_FRAMES } from '@lablo/protocol/relay';
import type { RelayRow, RelayTvBody } from '@lablo/protocol/relay-frames';
import { RELAY_BODY_MAX_BYTES, RELAY_PAGE_ROWS_MAX, readTvBody } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { ByteRequest, ByteResponse, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import { PAIR_RETRY_MS, PAIR_TIMEOUT_MS } from './pair-constants';
import type { HelperRecord } from './helper-record';
import { HELPERS_KEY, HELPERS_MAX } from './helper-record';
import { getValue, openDatabase, transact } from './idb';
import type { RelayEvents, RelayFailure, RelayHelperCheck, RelayHelperPhone, RelayServiceOptions } from './relay-service';
import {
  RELAY_ANSWER_MAX_BYTES,
  RELAY_CONNECT_TIMEOUT_MS,
  RELAY_PACE_BYTES,
  RELAY_PACE_FRAMES,
  RELAY_PENDING_MAX,
  RELAY_RETRY_MS,
  RELAY_TOO_MANY_RETRY_MS,
  RelayService,
  relayHandlers,
} from './relay-service';
import { FAKE_ROOM_EXP, FakeSocket, FakeTimers } from './relay-test-support';
import { RpcClient, serveRpc } from './rpc';
import { STORE } from './schema';
import type { FakeResponse } from './test-support';
import { fakeTransport, freshFactory } from './test-support';

/**
 * The TV's relay client (ADR-017, RELAY step 77c1) over a fake relay: a fake transport for
 * `POST /v1/rooms`, fake sockets the test plays the relay's side of, fake timers, and a phone made
 * from `@lablo/crypto`'s real session and `@lablo/protocol`'s reader. `test/relay-client.relay.test.ts`
 * runs it against a real `wrangler dev`.
 */

const BASE = 'http://127.0.0.1:8790';
const ROOM = 'R'.repeat(21) + 'A';
const EXP = FAKE_ROOM_EXP;
/** Our API's origin (step 78a2b's typed code). */
const API = 'http://127.0.0.1:3100';
const CODE = 'ABCD2345';
const CODE_EXP = 1_800_000_600_000;

type Event = { [K in keyof RelayEvents]: { name: K; value: RelayEvents[K] } }[keyof RelayEvents];

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/** The API's answer to a typed code's registration (step 78a2b), or how it fails. */
type CodeAnswer = FakeResponse | 'throw' | 'hang';

/**
 * The relay as a test plays it: the room's answer, the sockets the service made, the events it
 * sent. `codes.answer` is the API's answer to `POST /v1/remote` (step 78a2b); each room's T2 is the
 * next of `codeKeys` (made as asked).
 */
function setup(answer: FakeResponse | 'throw' | 'hang' = { status: 201, body: JSON.stringify({ room: ROOM, exp: EXP }) }, autoPong = true, extra: Partial<RelayServiceOptions> = {}) {
  const timers = new FakeTimers();
  const sockets: FakeSocket[] = [];
  const events: Event[] = [];
  const requests: { url: string; request: ByteRequest }[] = [];
  const codes: { answer: CodeAnswer } = { answer: { status: 201, body: JSON.stringify({ code: CODE, exp: CODE_EXP }) } };
  const fake = fakeTransport((url) => {
    const given = url.endsWith('/v1/remote') ? codes.answer : answer;
    return typeof given === 'string' ? {} : given;
  });
  const transport: ByteTransport = {
    get(url: string, request: ByteRequest = {}): Promise<ByteResponse> {
      requests.push({ url, request });
      const given = url.endsWith('/v1/remote') ? codes.answer : answer;
      if (given === 'throw') return Promise.reject(new NetworkError());
      if (given === 'hang') return new Promise<ByteResponse>(() => undefined);
      return fake.get(url, request);
    },
  };
  const keys: BoxKeyPair = newBoxKeyPair();
  const codeKeys: BoxKeyPair[] = [];
  const seat = new Uint8Array(16).fill(7);
  const service = new RelayService({
    transport,
    timers,
    socket: (url) => {
      const socket = new FakeSocket(url, autoPong);
      sockets.push(socket);
      return socket;
    },
    emit: (name, value) => events.push({ name, value } as Event),
    keyPair: () => keys,
    codeKeyPair: () => {
      const made = newBoxKeyPair();
      codeKeys.push(made);
      return made;
    },
    random: (length) => seat.slice(0, length),
    ...extra,
  });
  const socket = (): FakeSocket => sockets[sockets.length - 1]!;
  const named = <K extends keyof RelayEvents>(name: K): RelayEvents[K][] => events.filter((e) => e.name === name).map((e) => e.value as RelayEvents[K]);
  return { service, timers, sockets, socket, events, named, requests, keys, codeKeys, codes, cancelled: () => fake.cancelled };
}

/**
 * The door's name for a TV's helper key pair (step 79b2a), made with Node's HKDF and SHA-256, never
 * through the module: the first 16 bytes of sha256("lablo.relay.door" ‖ HKDF(sk, "lablo.helper.door", 16)).
 */
function doorOf(tv: { readonly sk: string }): string {
  const key = hkdfSync('sha256', Buffer.from(tv.sk, 'base64url'), new Uint8Array(0), Buffer.from('lablo.helper.door'), 16);
  return createHash('sha256').update('lablo.relay.door').update(Buffer.from(key)).digest().subarray(0, 16).toString('base64url');
}

/** A room opened, its socket open and seated (the relay's first notice). `autoPong`: the fake relay answers the pings. */
async function seated(peer = false, autoPong = true, extra: Partial<RelayServiceOptions> = {}) {
  const s = setup(undefined, autoPong, extra);
  const opened = await s.service.open(BASE, 'en');
  expect(opened.ok).toBe(true);
  s.socket().open();
  s.socket().notice(peer);
  return s;
}

/** A phone with the room's key: a real session from `@lablo/crypto`, reading the TV's frames. */
class Phone {
  readonly start: ReturnType<typeof startRelaySession>;
  session: RelayPhoneSession | null = null;
  n = 0;
  private readonly seen = new Map<FakeSocket, number>();

  /** `same`: the key pair and reveal of another phone's open, so both send the same open frame (a test of the TV's two accepts). */
  constructor(tvKey: Uint8Array, same?: { readonly pair: BoxKeyPair; readonly reveal: Uint8Array }) {
    this.start = same === undefined ? startRelaySession(tvKey) : startRelaySession(tvKey, same.pair, same.reveal);
  }

  /** Sends its open on `socket` (as the relay forwards it); returns the TV's hello from the accept it can open (step 78a2b: there may be two). */
  join(socket: FakeSocket): RelayTvBody | null {
    const before = socket.sent.length;
    socket.frame(this.start.frame);
    this.seen.set(socket, socket.sent.length);
    for (const accept of socket.sent.slice(before)) {
      const accepted = this.start.accept(accept);
      if (accepted === null) continue;
      this.session = accepted.session;
      return readTvBody(decode(accepted.body));
    }
    return null;
  }

  /** Sends its open frame only (the other phone of a pair already sent the same one). */
  acceptFrom(socket: FakeSocket, frames: Uint8Array[]): RelayTvBody | null {
    this.seen.set(socket, socket.sent.length);
    for (const accept of frames) {
      const accepted = this.start.accept(accept);
      if (accepted === null) continue;
      this.session = accepted.session;
      return readTvBody(decode(accepted.body));
    }
    return null;
  }

  send(socket: FakeSocket, body: unknown): void {
    socket.frame(this.session!.seal(utf8(JSON.stringify(body))));
  }

  sendText(socket: FakeSocket, text: string): void {
    socket.frame(this.session!.seal(utf8(text)));
  }

  hello(socket: FakeSocket, lang = 'ar', np = toBase64Url(this.session!.reveal)): number {
    const n = ++this.n;
    this.send(socket, { k: 'hello', n, v: 1, lang, np });
    return n;
  }

  request(socket: FakeSocket, body: Record<string, unknown>): number {
    const n = ++this.n;
    this.send(socket, { ...body, n });
    return n;
  }

  /** The TV's bodies sent on `socket` since the last read. */
  read(socket: FakeSocket): RelayTvBody[] {
    const from = this.seen.get(socket) ?? 0;
    this.seen.set(socket, socket.sent.length);
    return socket.sent.slice(from).map((frame) => {
      const body = this.session!.open(frame);
      expect(body, 'a TV frame the phone can open').not.toBeNull();
      return readTvBody(decode(body!))!;
    });
  }
}

/** A seated room with a phone whose hello the TV took. */
async function taken(autoPong = true, extra: Partial<RelayServiceOptions> = {}) {
  const s = await seated(true, autoPong, extra);
  const phone = new Phone(s.keys.publicKey);
  phone.join(s.socket());
  const hello = phone.hello(s.socket());
  const session = s.named('hello')[0]!.session;
  expect(s.service.take(session)).toBe(true);
  expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: hello }]);
  return { ...s, phone, session };
}

function itemRow(i: number, name = `Channel ${i}`): Extract<RelayRow, { t: 'item' }> {
  return { t: 'item', key: `x:s1:live:${i}`, kind: 'live', name, num: i + 1 };
}

describe('the pacing and the times', () => {
  it('paces at 80% of each relay burst and 90% of each rate, and keeps the times', () => {
    expect(RELAY_PACE_FRAMES).toEqual({ capacity: 80, perSecond: 18 });
    expect(RELAY_PACE_BYTES).toEqual({ capacity: 838860, perSecond: 235929 });
    expect(RELAY_PACE_FRAMES.capacity).toBeLessThan(RELAY_SOCKET_FRAMES.capacity);
    expect(RELAY_PACE_BYTES.perSecond).toBeLessThan(RELAY_SOCKET_BYTES.perSecond);
    expect(RELAY_RETRY_MS).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
    expect(RELAY_TOO_MANY_RETRY_MS).toBe(60000);
    expect(RELAY_CONNECT_TIMEOUT_MS).toBe(10000);
    expect(RELAY_PENDING_MAX).toBe(16);
    expect(RELAY_ANSWER_MAX_BYTES).toBe(1024);
  });
});

describe('opening a room', () => {
  it('posts for a room, then joins its tv seat with a new seat key; answers the room and the key for the QR', async () => {
    const s = setup();
    const opened = await s.service.open(BASE, 'en');
    expect(opened).toEqual({ ok: true, room: ROOM, exp: EXP, key: toBase64Url(s.keys.publicKey) });
    expect(s.requests).toEqual([{ url: `${BASE}/v1/rooms`, request: { method: 'POST', headers: {} } }]);
    expect(s.sockets.map((socket) => socket.url)).toEqual([`ws://127.0.0.1:8790/v1/rooms/${ROOM}/tv?key=${toBase64Url(new Uint8Array(16).fill(7))}`]);
    expect(s.socket().binaryType).toBe('arraybuffer');
    // Nothing to tell main until the relay seats the socket.
    s.socket().open();
    expect(s.events).toEqual([]);
    s.socket().notice(false);
    expect(s.events).toEqual([{ name: 'link', value: { connected: true, peer: false } }]);
    s.socket().notice(true);
    expect(s.named('link')).toEqual([
      { connected: true, peer: false },
      { connected: true, peer: true },
    ]);
  });

  it('joins over wss for an https relay', async () => {
    const s = setup();
    await s.service.open('https://relay.example', 'ar');
    expect(s.socket().url.startsWith('wss://relay.example/v1/rooms/')).toBe(true);
  });

  it('refuses a base that is not an http(s) origin, and a language that is not two letters', async () => {
    const s = setup();
    for (const base of ['ftp://x', 'http://x/path', 'http://x?q', 'relay.example', 'http://']) {
      await expect(s.service.open(base, 'en'), base).rejects.toThrow();
    }
    for (const lang of ['', 'EN', 'eng', 'e1']) await expect(s.service.open(BASE, lang), lang).rejects.toThrow();
    expect(s.requests).toEqual([]);
  });

  it.each<[string, FakeResponse | 'throw', RelayFailure, number | null]>([
    ['no connection', 'throw', 'network', null],
    ['429 with Retry-After', { status: 429, headers: { 'retry-after': '7' } }, 'rate', 7000],
    ['429 without it', { status: 429 }, 'rate', PAIR_RETRY_MS],
    ['429 with a date', { status: 429, headers: { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' } }, 'rate', PAIR_RETRY_MS],
    ['200 (not 201)', { status: 200, body: JSON.stringify({ room: ROOM, exp: EXP }) }, 'status', null],
    ['500', { status: 500 }, 'status', null],
    ['not JSON', { status: 201, body: '{room' }, 'malformed', null],
    ['a room id that is not 16 bytes', { status: 201, body: JSON.stringify({ room: 'abc', exp: EXP }) }, 'malformed', null],
    ['no exp', { status: 201, body: JSON.stringify({ room: ROOM }) }, 'malformed', null],
    ['an answer over the cap', { status: 201, body: JSON.stringify({ room: ROOM, exp: EXP, pad: 'x'.repeat(RELAY_ANSWER_MAX_BYTES) }) }, 'too-large', null],
  ])('answers why it failed: %s, and joins nothing', async (_name, answer, failure, retryMs) => {
    const s = setup(answer);
    expect(await s.service.open(BASE, 'en')).toEqual({ ok: false, failure, retryMs });
    expect(s.sockets).toEqual([]);
  });

  it('takes an answer exactly at the cap', async () => {
    const body = JSON.stringify({ room: ROOM, exp: EXP, pad: '' });
    const s = setup({ status: 201, body: body.slice(0, -2) + 'x'.repeat(RELAY_ANSWER_MAX_BYTES - body.length) + '"}' });
    expect((await s.service.open(BASE, 'en')).ok).toBe(true);
  });

  it('gives up on an answer after the time limit', async () => {
    const s = setup('hang');
    const opening = s.service.open(BASE, 'en');
    await Promise.resolve();
    s.timers.advance(PAIR_TIMEOUT_MS - 1);
    let done = false;
    void opening.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    s.timers.advance(1);
    expect(await opening).toEqual({ ok: false, failure: 'timeout', retryMs: null });
    expect(s.sockets).toEqual([]);
  });

  it('joins nothing when closed while the room was being opened', async () => {
    const s = setup();
    const opening = s.service.open(BASE, 'en');
    s.service.close();
    expect(await opening).toEqual({ ok: false, failure: 'closed', retryMs: null });
    expect(s.sockets).toEqual([]);
  });

  it('a second open ends the room before it: its socket closed, its handlers off', async () => {
    const s = await seated();
    const first = s.socket();
    expect((await s.service.open(BASE, 'en')).ok).toBe(true);
    expect(first.closes).toEqual([1000]);
    expect(first.detached).toBe(true);
    expect(s.sockets).toHaveLength(2);
  });

  it('ignores a notice it cannot read', async () => {
    const s = await seated();
    s.socket().onmessage?.({ data: '{"t":"state","peer":"yes","exp":1}' });
    s.socket().onmessage?.({ data: 'not json' });
    expect(s.named('link')).toHaveLength(1);
  });
});

describe('a phone joining', () => {
  it('accepts its open with the TV hello inside, and shows main its six digits once its reveal checks', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    expect(phone.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
    expect(s.named('hello')).toEqual([]);
    phone.hello(s.socket(), 'ar');
    expect(s.named('hello')).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'ar', via: 'qr' }]);
    // Nothing goes back until main decides.
    expect(phone.read(s.socket())).toEqual([]);
  });

  it("lists the sound buttons the TV takes in its hello, and only where it has some (step 96x)", async () => {
    const s = setup();
    expect((await s.service.open(BASE, 'en', ['mute'])).ok).toBe(true);
    s.socket().open();
    expect(new Phone(s.keys.publicKey).join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en', sound: ['mute'] });
    // A new room says its own; none leaves the hello as an older TV's.
    expect((await s.service.open(BASE, 'en', [])).ok).toBe(true);
    s.socket().open();
    expect(new Phone(s.keys.publicKey).join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
  });

  it('sends one accept while the room has no typed code (no T2)', async () => {
    const s = await seated(true);
    new Phone(s.keys.publicKey).join(s.socket());
    expect(s.socket().sent).toHaveLength(1);
    expect(s.codeKeys).toEqual([]);
  });

  it('take acks the hello once; take of another session, or again, does nothing', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    const n = phone.hello(s.socket());
    expect(s.service.take(2)).toBe(false);
    expect(s.service.refuse(2)).toBe(false);
    expect(s.service.take(1)).toBe(true);
    expect(s.service.take(1)).toBe(false);
    expect(s.service.refuse(1)).toBe(false);
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n }]);
  });

  it('refuse acks the hello `refused` and drops the session: its later frames get nothing', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    const n = phone.hello(s.socket());
    expect(s.service.refuse(1)).toBe(true);
    expect(s.named('left')).toEqual([{ session: 1 }]);
    phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.named('request')).toEqual([]);
    expect(s.service.take(1)).toBe(false);
  });

  it('refuses a first sealed frame that is not a hello, and drops the session without showing it', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    const n = phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    phone.hello(s.socket());
    expect(phone.read(s.socket())).toEqual([]);
    expect(s.named('hello')).toEqual([]);
    expect(s.named('left')).toEqual([]);
  });

  it('refuses a hello whose reveal is not the one committed to', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    const other = toBase64Url(new Uint8Array(32).fill(1));
    const n = phone.hello(s.socket(), 'en', other);
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.named('hello')).toEqual([]);
  });

  it('refuses an unreadable first frame that has a number, and ignores one without', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.sendText(s.socket(), '{"k":"hello","n":5}');
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: 5, why: 'refused' }]);
    const again = new Phone(s.keys.publicKey);
    again.join(s.socket());
    again.sendText(s.socket(), 'nonsense');
    expect(again.read(s.socket())).toEqual([]);
    // That session is gone too: its hello now gets nothing.
    again.hello(s.socket());
    expect(again.read(s.socket())).toEqual([]);
    expect(s.named('hello')).toEqual([]);
  });

  it('drops frames it cannot open: no session, a changed frame, an accept, junk', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    // A sealed frame before any open.
    s.socket().frame(new Uint8Array(60).fill(3));
    s.socket().frame(new Uint8Array(0));
    phone.join(s.socket());
    const frame = phone.session!.seal(utf8(JSON.stringify({ k: 'hello', n: 1, v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) })));
    frame[frame.length - 1] = frame[frame.length - 1]! ^ 1;
    s.socket().frame(frame);
    s.socket().frame(new Uint8Array([2, ...new Uint8Array(80)]));
    expect(phone.read(s.socket())).toEqual([]);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([]);
    // The session still waits for its hello.
    phone.hello(s.socket());
    expect(s.named('hello')).toHaveLength(1);
  });

  it('ignores an open it cannot accept (a low-order key)', async () => {
    const s = await seated(true);
    const open = new Uint8Array(65);
    open[0] = 1;
    s.socket().frame(open);
    expect(s.socket().sent).toEqual([]);
  });

  it('a new open replaces the session: the old one is left, its answers dropped', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'key', key: 'UP' });
    const again = new Phone(s.keys.publicKey);
    expect(again.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
    expect(s.named('left')).toEqual([{ session: 1 }]);
    expect(s.service.answer({ k: 'ack', re: n })).toBe(false);
    again.hello(s.socket(), 'en');
    expect(s.named('hello').map((h) => h.session)).toEqual([1, 2]);
    expect(s.service.take(1)).toBe(false);
    expect(s.service.take(2)).toBe(true);
  });

  it('a new open before the hello replaces a session main never saw, without a `left`', async () => {
    const s = await seated(true);
    new Phone(s.keys.publicKey).join(s.socket());
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.hello(s.socket());
    expect(s.named('left')).toEqual([]);
    expect(s.named('hello').map((h) => h.session)).toEqual([2]);
  });
});

describe('the typed code (step 78a2b)', () => {
  const closed = { ok: false, failure: 'closed', retryMs: null };

  it("registers the room's second key T2 with our API and answers the code; T stays the QR's", async () => {
    const s = await seated(true);
    expect(await s.service.code(API)).toEqual({ ok: true, code: CODE, exp: CODE_EXP });
    expect(s.codeKeys).toHaveLength(1);
    const t2 = s.codeKeys[0]!.publicKey;
    expect(toBase64Url(t2)).not.toBe(toBase64Url(s.keys.publicKey));
    expect(s.requests[1]).toEqual({ url: `${API}/v1/remote`, request: { method: 'POST', headers: {}, body: JSON.stringify({ room: ROOM, tvPk: toBase64Url(t2) }) } });
    // The room's own socket is untouched.
    expect(s.sockets).toHaveLength(1);
    expect(s.socket().closes).toEqual([]);
  });

  it('keeps T2 for the room: a second code sends the same key; a new room makes a new one', async () => {
    const s = await seated(true);
    await s.service.code(API);
    await s.service.code(API);
    expect(s.codeKeys).toHaveLength(1);
    expect(s.requests[2]).toEqual(s.requests[1]);
    expect((await s.service.open(BASE, 'en')).ok).toBe(true);
    await s.service.code(API);
    expect(s.codeKeys).toHaveLength(2);
    expect(s.requests[4]!.request.body).toBe(JSON.stringify({ room: ROOM, tvPk: toBase64Url(s.codeKeys[1]!.publicKey) }));
  });

  it('refuses an API base that is not an http(s) origin, and asks nothing', async () => {
    const s = await seated();
    for (const api of ['ftp://x', 'http://x/path', 'api.example', 'http://']) await expect(s.service.code(api), api).rejects.toThrow();
    expect(s.requests).toHaveLength(1);
    expect(s.codeKeys).toEqual([]);
  });

  it.each<[string, CodeAnswer, RelayFailure, number | null]>([
    ['no connection', 'throw', 'network', null],
    ['429 with Retry-After', { status: 429, headers: { 'retry-after': '90' } }, 'rate', 90000],
    ['429 without it', { status: 429 }, 'rate', PAIR_RETRY_MS],
    ['200 (not 201)', { status: 200, body: JSON.stringify({ code: CODE, exp: CODE_EXP }) }, 'status', null],
    ['503', { status: 503 }, 'status', null],
    ['not JSON', { status: 201, body: '{code' }, 'malformed', null],
    ['a code in lower case', { status: 201, body: JSON.stringify({ code: 'abcd2345', exp: CODE_EXP }) }, 'malformed', null],
    ['a code of 7 characters', { status: 201, body: JSON.stringify({ code: 'ABCD234', exp: CODE_EXP }) }, 'malformed', null],
    ['no exp', { status: 201, body: JSON.stringify({ code: CODE }) }, 'malformed', null],
    ['an answer over the cap', { status: 201, body: JSON.stringify({ code: CODE, exp: CODE_EXP, pad: 'x'.repeat(RELAY_ANSWER_MAX_BYTES) }) }, 'too-large', null],
  ])('answers why a code failed: %s, and keeps the room', async (_name, answer, failure, retryMs) => {
    const s = await seated(true);
    s.codes.answer = answer;
    expect(await s.service.code(API)).toEqual({ ok: false, failure, retryMs });
    expect(s.socket().closes).toEqual([]);
    expect(s.named('ended')).toEqual([]);
    // The QR's phone still gets in.
    const phone = new Phone(s.keys.publicKey);
    expect(phone.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
  });

  it('gives up on a code after the time limit', async () => {
    const s = await seated();
    s.codes.answer = 'hang';
    const asking = s.service.code(API);
    await Promise.resolve();
    s.timers.advance(PAIR_TIMEOUT_MS);
    expect(await asking).toEqual({ ok: false, failure: 'timeout', retryMs: null });
  });

  it('answers `closed` with no room, or when the room closed or changed while it asked', async () => {
    const s = setup();
    expect(await s.service.code(API)).toEqual(closed);
    expect(s.requests).toEqual([]);
    await s.service.open(BASE, 'en');
    const asking = s.service.code(API);
    s.service.close();
    expect(await asking).toEqual(closed);
    await s.service.open(BASE, 'en');
    const again = s.service.code(API);
    await s.service.open(BASE, 'en');
    expect(await again).toEqual(closed);
  });

  it("answers each phone open with T's accept, then T2's; a phone holding T2 opens the second, and its hello says `code`", async () => {
    const s = await seated(true);
    await s.service.code(API);
    const same = { pair: newBoxKeyPair(), reveal: new Uint8Array(32).fill(7) };
    const phone = new Phone(s.codeKeys[0]!.publicKey, same);
    expect(phone.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
    const accepts = s.socket().sent;
    expect(accepts).toHaveLength(2);
    // T's accept goes first (the QR's phone, the usual one, finds its own first): with the same open,
    // a phone holding T opens it and one holding T2 doesn't.
    expect(new Phone(s.keys.publicKey, same).acceptFrom(s.socket(), [accepts[0]!])).not.toBeNull();
    expect(new Phone(s.codeKeys[0]!.publicKey, same).acceptFrom(s.socket(), [accepts[0]!])).toBeNull();
    const n = phone.hello(s.socket(), 'ar');
    expect(s.named('hello')).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'ar', via: 'code' }]);
    expect(s.service.take(1)).toBe(true);
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n }]);
    const key = phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.named('request')).toEqual([{ session: 1, body: { k: 'key', n: key, key: 'OK' } }]);
  });

  it("a phone holding T opens the first accept: its hello says `qr`, after a code too", async () => {
    const s = await seated(true);
    await s.service.code(API);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.hello(s.socket());
    expect(s.named('hello')).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'ar', via: 'qr' }]);
  });

  it("refuses a T2 phone's hello with `refused` when the app refuses it", async () => {
    const s = await seated(true);
    await s.service.code(API);
    const phone = new Phone(s.codeKeys[0]!.publicKey);
    phone.join(s.socket());
    const n = phone.hello(s.socket());
    expect(s.service.refuse(1)).toBe(true);
    expect(phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
  });

  it('the first sealed frame decides the key: the other accept’s session is dropped', async () => {
    for (const firstIs of ['qr', 'code'] as const) {
      const s = await seated(true);
      await s.service.code(API);
      const pair = newBoxKeyPair();
      const reveal = new Uint8Array(32).fill(9);
      // Two phones with one open frame: one holds T, the other T2.
      const byQr = new Phone(s.keys.publicKey, { pair, reveal });
      const byCode = new Phone(s.codeKeys[0]!.publicKey, { pair, reveal });
      expect(byQr.join(s.socket())).not.toBeNull();
      expect(byCode.acceptFrom(s.socket(), s.socket().sent.slice(-2))).not.toBeNull();
      const [winner, loser] = firstIs === 'qr' ? [byQr, byCode] : [byCode, byQr];
      winner.hello(s.socket());
      expect(s.named('hello').map((h) => h.via), firstIs).toEqual([firstIs]);
      expect(s.service.take(1)).toBe(true);
      // The other key's frames open nothing now: no second hello, no request, no answer.
      const sent = s.socket().sent.length;
      loser.hello(s.socket());
      loser.request(s.socket(), { k: 'key', key: 'OK' });
      expect(s.named('hello'), firstIs).toHaveLength(1);
      expect(s.named('request'), firstIs).toEqual([]);
      expect(s.socket().sent.length, firstIs).toBe(sent + 0);
      // The winner's requests still go through.
      winner.request(s.socket(), { k: 'key', key: 'UP' });
      expect(s.named('request'), firstIs).toHaveLength(1);
    }
  });

  it('forgets T2 with the room: after a close, a phone holding it gets one accept it can’t open', async () => {
    const s = await seated(true);
    await s.service.code(API);
    const old = s.codeKeys[0]!.publicKey;
    await s.service.open(BASE, 'en');
    s.socket().open();
    s.socket().notice(true);
    const phone = new Phone(old);
    expect(phone.join(s.socket())).toBeNull();
    expect(s.socket().sent).toHaveLength(1);
  });
});

describe('requests', () => {
  it('before take, refuses each readable request and leaves on bye', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.hello(s.socket());
    const key = phone.request(s.socket(), { k: 'key', key: 'OK' });
    const hello = phone.hello(s.socket());
    expect(phone.read(s.socket())).toEqual([
      { k: 'ack', re: key, why: 'refused' },
      { k: 'ack', re: hello, why: 'refused' },
    ]);
    expect(s.named('request')).toEqual([]);
    phone.send(s.socket(), { k: 'bye' });
    expect(s.named('left')).toEqual([{ session: 1 }]);
    expect(s.service.take(1)).toBe(false);
  });

  it('hands each request to main once; answer sends one answer per request', async () => {
    const s = await taken();
    const key = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    const text = s.phone.request(s.socket(), { k: 'text', f: 1, text: 'نص', done: true });
    expect(s.named('request')).toEqual([
      { session: 1, body: { k: 'key', n: key, key: 'OK' } },
      { session: 1, body: { k: 'text', n: text, f: 1, text: 'نص', done: true } },
    ]);
    expect(s.service.answer({ k: 'ack', re: text, why: 'locked' })).toBe(true);
    expect(s.service.answer({ k: 'ack', re: key })).toBe(true);
    expect(s.service.answer({ k: 'ack', re: key })).toBe(false);
    expect(s.service.answer({ k: 'ack', re: 99 })).toBe(false);
    expect(s.phone.read(s.socket())).toEqual([
      { k: 'ack', re: text, why: 'locked' },
      { k: 'ack', re: key },
    ]);
  });

  it("hands a `prefs` to main and sends its `prefs` answer as it is (step 79d2): no page slot, no rows to cut", async () => {
    const s = await taken();
    const prefs = s.phone.request(s.socket(), { k: 'prefs', set: { large: true } });
    // A page in flight doesn't hold it up.
    const search = s.phone.request(s.socket(), { k: 'search', query: 'news', from: 0 });
    const read = s.phone.request(s.socket(), { k: 'prefs' });
    expect(s.named('request')).toEqual([
      { session: 1, body: { k: 'prefs', n: prefs, set: { large: true } } },
      { session: 1, body: { k: 'search', n: search, query: 'news', from: 0 } },
      { session: 1, body: { k: 'prefs', n: read } },
    ]);
    const after = { lang: 'ar', large: true, subs: null, size: 'm', bg: 'dark', color: 'white' } as const;
    expect(s.service.answer({ k: 'prefs', re: prefs, ...after })).toBe(true);
    expect(s.service.answer({ k: 'prefs', re: prefs, ...after })).toBe(false);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'prefs', re: prefs, ...after }]);
  });

  it("hands an `add` to main and sends its `added` as it is (step 79d3): no page slot, the long wait one pending request", async () => {
    const s = await taken();
    const payload = { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' }, name: 'Home' } as const;
    const add = s.phone.request(s.socket(), { k: 'add', payload });
    // A page in flight doesn't hold it up, nor it a page.
    const search = s.phone.request(s.socket(), { k: 'search', query: 'news', from: 0 });
    expect(s.named('request')).toEqual([
      { session: 1, body: { k: 'add', n: add, payload } },
      { session: 1, body: { k: 'search', n: search, query: 'news', from: 0 } },
    ]);
    expect(s.service.answer({ k: 'added', re: add, status: 'ok', pin: true })).toBe(true);
    expect(s.service.answer({ k: 'added', re: add, status: 'ok' })).toBe(false);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'added', re: add, status: 'ok', pin: true }]);
  });

  it('acks `bad` itself for an unreadable request with a number, and ignores one without', async () => {
    const s = await taken();
    s.phone.sendText(s.socket(), '{"k":"key","n":41,"key":"NOPE"}');
    s.phone.sendText(s.socket(), '{"k":"key","key":"OK"}');
    s.phone.sendText(s.socket(), 'not json');
    s.socket().frame(s.phone.session!.seal(new Uint8Array([0x7b, 0xff, 0x7d])));
    // Bytes that aren't UTF-8 inside an otherwise good body: unreadable, with no number to answer.
    const text = utf8('{"k":"text","n":50,"text":"?","done":true}');
    text[text.indexOf(0x3f)] = 0xff;
    s.socket().frame(s.phone.session!.seal(text));
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: 41, why: 'bad' }]);
    expect(s.named('request')).toEqual([]);
  });

  it('refuses a second hello on a taken session', async () => {
    const s = await taken();
    const n = s.phone.hello(s.socket());
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.named('hello')).toHaveLength(1);
  });

  it('answers `busy` to a page request while another is in flight, and takes one after its answer', async () => {
    const s = await taken();
    const search = s.phone.request(s.socket(), { k: 'search', query: 'news', from: 0 });
    const lineup = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'sources' }, from: 0 });
    const again = s.phone.request(s.socket(), { k: 'search', query: 'news', from: 0 });
    // Other requests still go through.
    const key = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.phone.read(s.socket())).toEqual([
      { k: 'ack', re: lineup, why: 'busy' },
      { k: 'ack', re: again, why: 'busy' },
    ]);
    expect(s.named('request').map((r) => r.body.n)).toEqual([search, key]);
    expect(s.service.answer({ k: 'results', re: search, total: 0, from: 0, rows: [] })).toBe(true);
    const next = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'lists' }, from: 0 });
    expect(s.named('request').map((r) => r.body.n)).toEqual([search, key, next]);
  });

  it('frees the page slot when the page request is answered with an ack', async () => {
    const s = await taken();
    const search = s.phone.request(s.socket(), { k: 'search', query: 'news', from: 0 });
    s.service.answer({ k: 'ack', re: search, why: 'locked' });
    const next = s.phone.request(s.socket(), { k: 'search', query: 'film', from: 0 });
    expect(s.named('request').map((r) => r.body.n)).toEqual([search, next]);
  });

  it(`answers \`busy\` past ${RELAY_PENDING_MAX} unanswered requests`, async () => {
    const s = await taken();
    for (let i = 0; i < RELAY_PENDING_MAX; i++) s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    const over = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: over, why: 'busy' }]);
    expect(s.named('request')).toHaveLength(RELAY_PENDING_MAX);
    s.service.answer({ k: 'ack', re: 2 });
    const one = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.named('request').map((r) => r.body.n).pop()).toBe(one);
  });

  it('drops a request whose number is still unanswered, and takes it again once answered', async () => {
    const s = await taken();
    s.phone.send(s.socket(), { k: 'key', n: 9, key: 'OK' });
    s.phone.send(s.socket(), { k: 'key', n: 9, key: 'BACK' });
    expect(s.named('request')).toHaveLength(1);
    s.service.answer({ k: 'ack', re: 9 });
    s.phone.send(s.socket(), { k: 'key', n: 9, key: 'BACK' });
    expect(s.named('request').map((r) => r.body)).toEqual([
      { k: 'key', n: 9, key: 'OK' },
      { k: 'key', n: 9, key: 'BACK' },
    ]);
  });

  it('a bye leaves the session: its unanswered requests get nothing', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    s.phone.send(s.socket(), { k: 'bye' });
    expect(s.named('left')).toEqual([{ session: 1 }]);
    expect(s.service.answer({ k: 'ack', re: n })).toBe(false);
    expect(s.service.field({ f: 1, input: 'text', label: '', value: '', max: 10 })).toBe(false);
  });

  it('sends the focused field only on a taken session', async () => {
    const s = await seated(true);
    expect(s.service.field({ f: 1, input: 'text', label: '', value: 'a', max: 10 })).toBe(false);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.hello(s.socket());
    expect(s.service.field({ f: 1, input: 'text', label: '', value: 'a', max: 10 })).toBe(false);
    s.service.take(1);
    expect(s.service.field({ f: 4, input: 'url', label: 'Server address', value: 'http://', max: 2048 })).toBe(true);
    expect(phone.read(s.socket()).pop()).toEqual({ k: 'field', f: 4, input: 'url', label: 'Server address', value: 'http://', max: 2048 });
  });
});

describe('family helpers (step 79a1)', () => {
  /** Lets fake-indexeddb's answers and the callbacks after them run (a first open migrates over several tasks). */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  };
  const keyOf = (fill: number): string => toBase64Url(new Uint8Array(32).fill(fill));
  /** The key the phone made for this TV. */
  const PHONE = keyOf(50);
  /** The seat key's bytes (`setup`'s `random`), 8 of them: each new phone's id. */
  const ID = toBase64Url(new Uint8Array(8).fill(7));

  async function helping(withDb = true) {
    const factory = freshFactory();
    const helper = newBoxKeyPair();
    let made = 0;
    const s = await taken(true, {
      ...(withDb ? { openDb: () => openDatabase(factory) } : {}),
      helperKeyPair: () => {
        made++;
        return helper;
      },
      now: () => 5000,
    });
    const stored = async (): Promise<unknown> => {
      const db = await openDatabase(factory);
      try {
        return await getValue(db, STORE.kv, HELPERS_KEY);
      } finally {
        db.close();
      }
    };
    const keep = async (record: HelperRecord): Promise<void> => {
      const db = await openDatabase(factory);
      try {
        await transact(db, STORE.kv, 'readwrite', (tx) => {
          tx.objectStore(STORE.kv).put(record, HELPERS_KEY);
        });
      } finally {
        db.close();
      }
    };
    /** The phone's `trust`, and main's view of it once the worker read the record. */
    const ask = async (key = PHONE, name = 'iPhone'): Promise<number> => {
      const n = s.phone.request(s.socket(), { k: 'trust', key, name });
      await settle();
      return n;
    };
    const tvKey = { pk: toBase64Url(helper.publicKey), sk: toBase64Url(helper.secretKey) };
    return { ...s, stored, keep, ask, tvKey, made: () => made };
  }

  /** A record of `count` phones, keys 10 up. */
  const phones = (count: number, tv: HelperRecord['tv']): HelperRecord => ({
    tv,
    phones: Array.from({ length: count }, (_, i) => ({ id: 'id' + String(i).padStart(9, '0'), key: keyOf(10 + i), name: 'Phone ' + i, added: 1000 + i })),
  });

  it("hands main a trust without its key; Allow keeps the phone (the TV's key pair made with it) and answers `trusted` with the TV's key", async () => {
    const s = await helping();
    const n = await s.ask();
    const requests = s.named('request');
    expect(requests).toEqual([{ session: s.session, body: { k: 'trust', n, name: 'iPhone' } }]);
    expect(JSON.stringify(s.events)).not.toContain(PHONE);
    // Nothing goes to the phone before the TV's answer.
    expect(s.phone.read(s.socket())).toEqual([]);
    // Another number is no question: nothing kept, nothing sent.
    expect(await s.service.trust(n + 1, 'webos')).toBe('gone');
    expect(s.phone.read(s.socket())).toEqual([]);
    expect(await s.stored()).toBeUndefined();
    expect(await s.service.trust(n, 'webos')).toBe('trusted');
    expect(s.phone.read(s.socket())).toEqual([{ k: 'trusted', re: n, key: s.tvKey.pk, tv: 'webos', door: doorOf(s.tvKey) }]);
    expect(await s.stored()).toEqual({ tv: s.tvKey, phones: [{ id: ID, key: PHONE, name: 'iPhone', added: 5000 }] });
    expect(s.made()).toBe(1);
    // Answered once: the request is gone.
    expect(await s.service.trust(n, 'webos')).toBe('gone');
    expect(s.phone.read(s.socket())).toEqual([]);
  });

  it("a second phone keeps the TV's key pair; the list is ids, names and dates, the last first; a phone is forgotten by its id", async () => {
    const s = await helping();
    await s.keep(phones(2, s.tvKey));
    const n = await s.ask(PHONE, 'Sara');
    expect(await s.service.trust(n, 'tizen')).toBe('trusted');
    expect(s.made()).toBe(0);
    // The door comes from the kept key pair (a restored TV keeps its door).
    expect(s.phone.read(s.socket())).toEqual([{ k: 'trusted', re: n, key: s.tvKey.pk, tv: 'tizen', door: doorOf(s.tvKey) }]);
    expect(await s.service.helpers()).toEqual([
      { id: ID, name: 'Sara', added: 5000 },
      { id: 'id000000001', name: 'Phone 1', added: 1001 },
      { id: 'id000000000', name: 'Phone 0', added: 1000 },
    ]);
    expect(await s.service.forgetHelper('id000000001')).toBe(true);
    expect(await s.service.forgetHelper('id000000001')).toBe(false);
    expect(await s.stored()).toEqual({ tv: s.tvKey, phones: [phones(1, s.tvKey).phones[0], { id: ID, key: PHONE, name: 'Sara', added: 5000 }] });
  });

  it('at the cap, a new key is acked `full` without reaching main; a key it keeps already is asked about (a new name)', async () => {
    const s = await helping();
    await s.keep(phones(HELPERS_MAX, s.tvKey));
    const n = await s.ask();
    expect(s.named('request')).toEqual([]);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'full' }]);
    expect(await s.service.trust(n, 'tizen')).toBe('gone');
    const again = await s.ask(keyOf(10), 'Sara');
    expect(s.named('request')).toEqual([{ session: s.session, body: { k: 'trust', n: again, name: 'Sara' } }]);
    expect(await s.service.trust(again, 'tizen')).toBe('trusted');
    expect(((await s.stored()) as HelperRecord).phones[0]).toEqual({ id: 'id000000000', key: keyOf(10), name: 'Sara', added: 1000 });
  });

  it('answers `full` when the cap was reached between the question and Allow, and keeps nothing', async () => {
    const s = await helping();
    const n = await s.ask();
    expect(s.named('request')).toHaveLength(1);
    await s.keep(phones(HELPERS_MAX, s.tvKey));
    expect(await s.service.trust(n, 'tizen')).toBe('full');
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'full' }]);
    expect(await s.stored()).toEqual(phones(HELPERS_MAX, s.tvKey));
  });

  it('asks one question at a time: a second trust while one waits is `busy`; another after its answer is asked', async () => {
    const s = await helping();
    const first = await s.ask();
    const second = await s.ask(keyOf(51), 'Other');
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: second, why: 'busy' }]);
    expect(s.named('request')).toHaveLength(1);
    // Don't allow: main's ack.
    expect(s.service.answer({ k: 'ack', re: first, why: 'refused' })).toBe(true);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: first, why: 'refused' }]);
    // Refused, it can't be allowed after, and nothing was kept.
    expect(await s.service.trust(first, 'tizen')).toBe('gone');
    expect(await s.stored()).toBeUndefined();
    const third = await s.ask(keyOf(51), 'Other');
    expect(s.named('request').map((r) => r.body.n)).toEqual([first, third]);
  });

  it('another request answered meanwhile leaves the question waiting', async () => {
    const s = await helping();
    const n = await s.ask();
    const key = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.service.answer({ k: 'ack', re: key })).toBe(true);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: key }]);
    // Still one question: a second trust is `busy`, and Allow answers the first.
    const second = await s.ask(keyOf(51), 'Other');
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: second, why: 'busy' }]);
    expect(await s.service.trust(n, 'tizen')).toBe('trusted');
  });

  it('Allow twice at once: one write, one `trusted`, the other `gone`', async () => {
    const s = await helping();
    const n = await s.ask();
    const results = await Promise.all([s.service.trust(n, 'tizen'), s.service.trust(n, 'tizen')]);
    expect(results).toEqual(['trusted', 'gone']);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'trusted', re: n, key: s.tvKey.pk, tv: 'tizen', door: doorOf(s.tvKey) }]);
    expect(((await s.stored()) as HelperRecord).phones).toHaveLength(1);
  });

  it('no question for a phone gone while the TV read its helpers', async () => {
    const s = await helping();
    s.phone.request(s.socket(), { k: 'trust', key: PHONE, name: 'iPhone' });
    s.phone.send(s.socket(), { k: 'bye' });
    await settle();
    expect(s.named('request')).toEqual([]);
  });

  it('no question for a trust main answered by its number while the TV read its helpers', async () => {
    const s = await helping();
    const n = s.phone.request(s.socket(), { k: 'trust', key: PHONE, name: 'iPhone' });
    expect(s.service.answer({ k: 'ack', re: n, why: 'refused' })).toBe(true);
    await settle();
    expect(s.named('request')).toEqual([]);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(await s.service.trust(n, 'tizen')).toBe('gone');
  });

  it("won't let main answer `trusted` itself: only `trust` sends the TV's key", async () => {
    const s = await helping();
    const n = await s.ask();
    expect(s.service.answer({ k: 'trusted', re: n, key: keyOf(9), tv: 'tizen' } as never)).toBe(false);
    expect(s.phone.read(s.socket())).toEqual([]);
    expect(await s.service.trust(n, 'tizen')).toBe('trusted');
  });

  it('a write that fails (no database) answers `refused` and says `failed`; the list rejects', async () => {
    const s = await helping(false);
    const n = await s.ask();
    expect(s.named('request')).toHaveLength(1);
    expect(await s.service.trust(n, 'tizen')).toBe('failed');
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    await expect(s.service.helpers()).rejects.toThrow();
    await expect(s.service.forgetHelper(ID)).rejects.toThrow();
  });

  it('a phone gone before Allow: `gone`, nothing kept and nothing sent', async () => {
    const s = await helping();
    const n = await s.ask();
    s.phone.send(s.socket(), { k: 'bye' });
    const before = s.socket().sent.length;
    expect(await s.service.trust(n, 'tizen')).toBe('gone');
    expect(await s.stored()).toBeUndefined();
    expect(s.socket().sent.length).toBe(before);
  });

  it('a phone gone while its Allow was being written: kept on the TV, but no answer reaches the session after it', async () => {
    const s = await helping();
    const n = await s.ask();
    const allowing = s.service.trust(n, 'tizen');
    s.phone.send(s.socket(), { k: 'bye' });
    const before = s.socket().sent.length;
    expect(await allowing).toBe('gone');
    expect(s.socket().sent.length).toBe(before);
    expect(((await s.stored()) as HelperRecord).phones).toHaveLength(1);
  });

  it('a record that does not read lists as none, and is replaced at the next Allow', async () => {
    const s = await helping();
    // Its phones read, its TV's key doesn't: none of them are listed.
    await s.keep({ tv: { pk: 'short', sk: 'short' }, phones: phones(2, s.tvKey).phones });
    expect(await s.service.helpers()).toEqual([]);
    const n = await s.ask();
    expect(await s.service.trust(n, 'tizen')).toBe('trusted');
    expect(await s.stored()).toEqual({ tv: s.tvKey, phones: [{ id: ID, key: PHONE, name: 'iPhone', added: 5000 }] });
  });
});

describe('pages', () => {
  it('sends a page whose rows fit as it is', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'group', src: 's1', name: 'News' }, from: 40 });
    const rows = Array.from({ length: 20 }, (_, i) => itemRow(i));
    s.service.answer({ k: 'lineup', re: n, total: 500, from: 40, rows });
    expect(s.phone.read(s.socket())).toEqual([{ k: 'lineup', re: n, total: 500, from: 40, rows }]);
  });

  it(`cuts a page to ${RELAY_PAGE_ROWS_MAX} rows`, async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'search', query: 'a', from: 0 });
    const rows = Array.from({ length: 250 }, (_, i) => itemRow(i));
    s.service.answer({ k: 'results', re: n, total: 250, from: 0, rows });
    const [page] = s.phone.read(s.socket());
    expect(page).toEqual({ k: 'results', re: n, total: 250, from: 0, rows: rows.slice(0, RELAY_PAGE_ROWS_MAX) });
  });

  it('cuts a page of long names to what fits one body, keeping its total and from', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'list', id: 'fav' }, from: 0 });
    // 256 characters of three UTF-8 bytes each: about 800 bytes a row.
    const rows = Array.from({ length: 200 }, (_, i) => itemRow(i, 'ق'.repeat(256)));
    s.service.answer({ k: 'lineup', re: n, total: 1000, from: 0, rows });
    const frame = s.socket().sent[s.socket().sent.length - 1]!;
    expect(frame.length).toBeLessThanOrEqual(RELAY_FRAME_MAX_BYTES);
    const [page] = s.phone.read(s.socket());
    if (page?.k !== 'lineup') throw new Error('not a page');
    expect(page.total).toBe(1000);
    expect(page.from).toBe(0);
    expect(page.rows.length).toBeGreaterThan(50);
    expect(page.rows.length).toBeLessThan(200);
    expect(page.rows).toEqual(rows.slice(0, page.rows.length));
    const bytes = new TextEncoder().encode(JSON.stringify(page)).length;
    expect(bytes).toBeLessThanOrEqual(RELAY_BODY_MAX_BYTES);
    // One more row would not have fitted.
    const more = { ...page, rows: rows.slice(0, page.rows.length + 1) };
    expect(new TextEncoder().encode(JSON.stringify(more)).length).toBeGreaterThan(RELAY_BODY_MAX_BYTES);
  });
});

describe('pages, by bytes', () => {
  it("cuts by the body's own head too: as many rows as fit with it, never one more", async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'sources' }, from: 0 });
    const head = new TextEncoder().encode(JSON.stringify({ k: 'lineup', re: n, total: 9999, from: 0, rows: [] })).length;
    const bytes = (row: RelayRow): number => new TextEncoder().encode(JSON.stringify(row)).length;
    // A name length whose rows fit one fewer with the head than without it.
    let rows: RelayRow[] = [];
    for (let length = 120; length <= 256 && rows.length === 0; length++) {
      const row = itemRow(0, 'ق'.repeat(length));
      const r = bytes(row);
      const withHead = Math.floor((RELAY_BODY_MAX_BYTES - head + 1) / (r + 1));
      const without = Math.floor((RELAY_BODY_MAX_BYTES + 1) / (r + 1));
      if (withHead < without && without < RELAY_PAGE_ROWS_MAX) rows = Array.from({ length: RELAY_PAGE_ROWS_MAX }, () => row);
    }
    expect(rows.length).toBe(RELAY_PAGE_ROWS_MAX);
    const r = bytes(rows[0]!);
    s.service.answer({ k: 'lineup', re: n, total: 9999, from: 0, rows });
    const [page] = s.phone.read(s.socket());
    if (page?.k !== 'lineup') throw new Error('not a page');
    expect(page.rows).toHaveLength(Math.floor((RELAY_BODY_MAX_BYTES - head + 1) / (r + 1)));
  });
});

describe('pacing', () => {
  it(`sends a burst of ${RELAY_PACE_FRAMES.capacity} frames, then ${RELAY_PACE_FRAMES.perSecond} a second, in order`, async () => {
    const s = await taken();
    // The accept and the hello's ack took two.
    expect(s.socket().sent).toHaveLength(2);
    for (let i = 0; i < 100; i++) s.service.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 });
    expect(s.socket().sent).toHaveLength(80);
    s.timers.advance(Math.ceil(1000 / 18) - 1);
    expect(s.socket().sent).toHaveLength(80);
    s.timers.advance(1);
    expect(s.socket().sent).toHaveLength(81);
    s.timers.advance(1000);
    // About 18 more in that second (each wait rounds up to a whole millisecond).
    expect(s.socket().sent.length - 81).toBeGreaterThanOrEqual(17);
    expect(s.socket().sent.length - 81).toBeLessThanOrEqual(18);
    s.timers.advance(1000);
    const values = s.phone.read(s.socket()).map((b) => (b.k === 'field' ? Number(b.value) : -1));
    expect(values).toEqual(Array.from({ length: 100 }, (_, i) => i));
  });

  it('refills an idle link only up to its burst', async () => {
    const s = await taken();
    s.timers.advance(60000);
    for (let i = 0; i < 100; i++) s.service.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 });
    expect(s.socket().sent).toHaveLength(2 + RELAY_PACE_FRAMES.capacity);
  });

  it('paces bytes too: a burst of about 800 KiB, then about 230 KiB a second', async () => {
    const s = await taken();
    // Pages of about 64 KB: the byte bucket holds about 12 of them, the frame bucket 78 more frames.
    const rows = Array.from({ length: 200 }, (_, i) => itemRow(i, '€'.repeat(100)));
    for (let i = 0; i < 20; i++) {
      const n = s.phone.request(s.socket(), { k: 'lineup', of: { t: 'sources' }, from: 0 });
      expect(s.service.answer({ k: 'lineup', re: n, total: 200, from: 0, rows })).toBe(true);
    }
    const frameBytes = s.socket().sent[2]!.length;
    expect(frameBytes).toBeGreaterThan(60000);
    expect(s.socket().sent.length).toBeLessThan(20);
    const sentBytes = (): number => s.socket().sent.reduce((sum, f) => sum + f.length, 0);
    expect(sentBytes()).toBeLessThanOrEqual(RELAY_PACE_BYTES.capacity);
    expect(sentBytes()).toBeGreaterThan(RELAY_PACE_BYTES.capacity - frameBytes);
    const before = sentBytes();
    s.timers.advance(1000);
    const second = sentBytes() - before;
    expect(second).toBeLessThanOrEqual(RELAY_PACE_BYTES.perSecond + frameBytes);
    expect(second).toBeGreaterThan(RELAY_PACE_BYTES.perSecond - frameBytes);
  });

  it('starts a new socket with full buckets and drops what was waiting', async () => {
    const s = await taken();
    for (let i = 0; i < 100; i++) s.service.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 });
    const old = s.socket();
    old.drop(1006);
    s.timers.advance(RELAY_RETRY_MS[0]!);
    const fresh = s.socket();
    expect(fresh).not.toBe(old);
    fresh.open();
    expect(fresh.sent).toEqual([]);
    for (let i = 0; i < 80; i++) s.service.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 });
    expect(fresh.sent).toHaveLength(80);
    expect(old.sent).toHaveLength(80);
  });
});

describe('reconnecting', () => {
  it('retries the same room and seat key after 1, 2, 4, 8, 16, then 30 s, and from 1 s again after a notice', async () => {
    const s = await seated();
    const url = s.socket().url;
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      s.socket().drop(1006);
      waits.push(s.timers.waits()[0]!);
      const count = s.sockets.length;
      s.timers.advance(waits[i]! - 1);
      expect(s.sockets).toHaveLength(count);
      s.timers.advance(1);
      expect(s.sockets).toHaveLength(count + 1);
      expect(s.socket().url).toBe(url);
      s.socket().open();
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    s.socket().notice(false);
    s.socket().drop(1001);
    expect(s.timers.waits()).toEqual([1000]);
  });

  it('tells main the link went down once, and up again with the next notice', async () => {
    const s = await seated(true);
    s.socket().drop(1006);
    s.timers.advance(1000);
    s.socket().drop(1006);
    expect(s.named('link')).toEqual([
      { connected: true, peer: true },
      { connected: false, peer: false },
    ]);
    s.timers.advance(2000);
    s.socket().open();
    s.socket().notice(true);
    expect(s.named('link').pop()).toEqual({ connected: true, peer: true });
  });

  it(`waits ${RELAY_TOO_MANY_RETRY_MS / 1000} s after too many connections (4429), and retries a 4008`, async () => {
    const s = await seated();
    s.socket().drop(RELAY_CLOSE.tooMany);
    expect(s.timers.waits()).toEqual([RELAY_TOO_MANY_RETRY_MS]);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS);
    s.socket().open();
    s.socket().drop(RELAY_CLOSE.tooFast);
    expect(s.sockets).toHaveLength(2);
    expect(s.timers.waits()).toEqual([2000]);
  });

  it(`drops a socket that has not opened within ${RELAY_CONNECT_TIMEOUT_MS / 1000} s, without waiting for its close`, async () => {
    const s = setup();
    await s.service.open(BASE, 'en');
    const first = s.socket();
    s.timers.advance(RELAY_CONNECT_TIMEOUT_MS - 1);
    expect(first.closes).toEqual([]);
    s.timers.advance(1);
    expect(first.closes).toEqual([1000]);
    expect(first.detached).toBe(true);
    s.timers.advance(1000);
    expect(s.sockets).toHaveLength(2);
    // An opened socket isn't dropped.
    s.socket().open();
    s.timers.advance(RELAY_CONNECT_TIMEOUT_MS * 2);
    expect(s.sockets).toHaveLength(2);
    expect(s.socket().closes).toEqual([]);
  });

  it('keeps the session across its own reconnect: the counters go on', async () => {
    const s = await taken();
    const old = s.socket();
    old.drop(1006);
    expect(old.detached).toBe(true);
    s.timers.advance(1000);
    const fresh = s.socket();
    fresh.open();
    fresh.notice(true);
    const n = s.phone.request(fresh, { k: 'key', key: 'DOWN' });
    expect(s.named('request').pop()).toEqual({ session: 1, body: { k: 'key', n, key: 'DOWN' } });
    s.service.answer({ k: 'ack', re: n });
    expect(s.phone.read(fresh)).toEqual([{ k: 'ack', re: n }]);
    expect(s.named('left')).toEqual([]);
  });

  it('drops what main sends while the link is down', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    s.socket().drop(1006);
    expect(s.service.answer({ k: 'ack', re: n })).toBe(true);
    expect(s.service.field({ f: 1, input: 'none', label: '', value: '', max: 0 })).toBe(true);
    s.timers.advance(1000);
    // A new socket not open yet takes nothing either: nothing stale goes out with the next send.
    expect(s.service.field({ f: 1, input: 'none', label: '', value: 'stale', max: 0 })).toBe(true);
    s.socket().open();
    expect(s.socket().sent).toEqual([]);
    s.service.field({ f: 1, input: 'text', label: '', value: 'fresh', max: 10 });
    expect(s.phone.read(s.socket())).toEqual([{ k: 'field', f: 1, input: 'text', label: '', value: 'fresh', max: 10 }]);
  });

  it.each([
    [RELAY_CLOSE.ended, 'time'],
    [RELAY_CLOSE.noRoom, 'gone'],
    [RELAY_CLOSE.replaced, 'taken'],
    [RELAY_CLOSE.seatTaken, 'taken'],
    [RELAY_CLOSE.badRequest, 'refused'],
    [RELAY_CLOSE.unsupported, 'refused'],
    [RELAY_CLOSE.tooBig, 'refused'],
  ] as const)('ends the room on %i (%s): the session left, then ended, and no retry', async (code, why) => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    s.socket().drop(code);
    expect(s.events.slice(-3)).toEqual([
      { name: 'link', value: { connected: false, peer: false } },
      { name: 'left', value: { session: 1 } },
      { name: 'ended', value: { why } },
    ]);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS * 2);
    expect(s.sockets).toHaveLength(1);
    expect(s.service.answer({ k: 'ack', re: n })).toBe(false);
    expect(s.service.take(1)).toBe(false);
  });

  it('ends a room before any phone with no `left`', async () => {
    const s = await seated();
    s.socket().drop(RELAY_CLOSE.ended);
    expect(s.events.slice(1)).toEqual([
      { name: 'link', value: { connected: false, peer: false } },
      { name: 'ended', value: { why: 'time' } },
    ]);
  });

  it("ends a room whose phone hasn't sent its hello with no `left`", async () => {
    const s = await seated(true);
    new Phone(s.keys.publicKey).join(s.socket());
    s.socket().drop(RELAY_CLOSE.ended);
    expect(s.named('left')).toEqual([]);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });

  it('ends a room whose socket never opened on a refusal code', async () => {
    const s = setup();
    await s.service.open(BASE, 'en');
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.events).toEqual([{ name: 'ended', value: { why: 'gone' } }]);
    s.timers.advance(RELAY_CONNECT_TIMEOUT_MS * 2);
    expect(s.sockets).toHaveLength(1);
  });

  it("ends a room by its time when the retry finds no room: Chromium 68's 1006 for the room's 4000 (step 77c2b)", async () => {
    const s = await taken();
    s.socket().drop(1006);
    s.timers.advance(1000);
    // The relay takes the upgrade, then closes it with a code.
    s.socket().open();
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.events.slice(-3)).toEqual([
      { name: 'link', value: { connected: false, peer: false } },
      { name: 'left', value: { session: 1 } },
      { name: 'ended', value: { why: 'time' } },
    ]);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS * 2);
    expect(s.sockets).toHaveLength(2);
  });

  it.each([
    [RELAY_ROOM_IDLE_MS - 1, 'time'],
    [RELAY_ROOM_IDLE_MS, 'gone'],
  ] as const)('a retry refused with 4404 %i ms after the seat was lost: %s (the relay drops a room idle that long)', async (after, why) => {
    const s = await seated();
    s.socket().drop(1006);
    s.timers.advance(1000);
    s.socket().open();
    s.timers.advance(after - 1000);
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why }]);
  });

  it('counts from the last time the seat was held: a later hold and loss start the idle minutes again', async () => {
    const s = await seated();
    s.socket().drop(1006);
    s.timers.advance(1000);
    s.socket().open();
    s.timers.advance(RELAY_ROOM_IDLE_MS - 1000);
    s.socket().notice(false);
    s.socket().drop(1006);
    s.timers.advance(1000);
    s.socket().open();
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });

  it("is gone when the held socket itself gets 4404, or a new room's first socket does", async () => {
    const held = await seated();
    held.socket().drop(RELAY_CLOSE.noRoom);
    expect(held.named('ended')).toEqual([{ why: 'gone' }]);
    // A room held and lost, then a new one opened: its refusal is its own.
    const s = await seated();
    s.socket().drop(1006);
    await s.service.open(BASE, 'en');
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'gone' }]);
  });
});

describe('the heartbeat (step 78b2)', () => {
  /** A room opened whose socket the test opens; the fake relay answers no ping unless told. */
  async function quiet() {
    const s = setup(undefined, false);
    expect((await s.service.open(BASE, 'en')).ok).toBe(true);
    return s;
  }

  it('pings as its socket opens, not before and not on the notice; the next ping goes 30 s after the pong', async () => {
    const s = await quiet();
    const ws = s.socket();
    expect(ws.texts).toEqual([]);
    ws.open();
    expect(ws.texts).toEqual([RELAY_PING]);
    expect(s.timers.waits()).toEqual([RELAY_PONG_TIMEOUT_MS]);
    ws.notice(false);
    expect(ws.texts).toEqual([RELAY_PING]);
    s.timers.advance(4000);
    ws.pong();
    expect(s.timers.waits()).toEqual([RELAY_PING_MS]);
    s.timers.advance(RELAY_PING_MS - 1);
    expect(ws.texts).toHaveLength(1);
    s.timers.advance(1);
    expect(ws.texts).toEqual([RELAY_PING, RELAY_PING]);
    expect(s.timers.waits()).toEqual([RELAY_PONG_TIMEOUT_MS]);
    expect(ws.sent).toEqual([]);
    expect(ws.closes).toEqual([]);
  });

  it('keeps pinging while the relay answers: one ping every 30 s, the link never dropped', async () => {
    const s = await seated(true);
    s.timers.advance(10 * RELAY_PING_MS);
    expect(s.socket().texts).toHaveLength(11);
    expect(s.sockets).toHaveLength(1);
    expect(s.named('link')).toEqual([{ connected: true, peer: true }]);
  });

  it('ignores a pong with no ping out: the next ping keeps its time', async () => {
    const s = await quiet();
    const ws = s.socket();
    ws.open();
    ws.pong();
    s.timers.advance(10000);
    ws.pong();
    s.timers.advance(RELAY_PING_MS - 10000);
    expect(ws.texts).toHaveLength(2);
  });

  it('drops the socket when a pong is 10 s late and reconnects as for a drop: the session goes on, nothing ends', async () => {
    const s = await taken(false);
    const ws = s.socket();
    expect(ws.texts).toEqual([RELAY_PING]);
    s.timers.advance(RELAY_PONG_TIMEOUT_MS - 1);
    expect(ws.closes).toEqual([]);
    s.timers.advance(1);
    expect(ws.closes).toEqual([1000]);
    expect(ws.detached).toBe(true);
    expect(s.events.slice(-1)).toEqual([{ name: 'link', value: { connected: false, peer: false } }]);
    expect(s.timers.waits()).toEqual([RELAY_RETRY_MS[0]]);
    s.timers.advance(RELAY_RETRY_MS[0]!);
    expect(s.sockets).toHaveLength(2);
    const again = s.socket();
    expect(again.url).toBe(ws.url);
    again.autoPong = true;
    again.open();
    again.notice(true);
    expect(again.texts).toEqual([RELAY_PING]);
    const n = s.phone.request(again, { k: 'key', key: 'UP' });
    expect(s.named('request').slice(-1)).toEqual([{ session: s.session, body: { k: 'key', n, key: 'UP' } }]);
    expect(s.named('left')).toEqual([]);
    expect(s.named('ended')).toEqual([]);
  });

  it('drops a socket whose later ping goes unanswered too', async () => {
    const s = await seated(true, false);
    const ws = s.socket();
    ws.pong();
    s.timers.advance(RELAY_PING_MS);
    expect(ws.texts).toHaveLength(2);
    s.timers.advance(RELAY_PONG_TIMEOUT_MS);
    expect(ws.closes).toEqual([1000]);
    expect(s.named('link').slice(-1)).toEqual([{ connected: false, peer: false }]);
  });

  it('pings again, not drops, when its pong wait ran 10 s or more late (the worker slept)', async () => {
    const s = await seated(true, false);
    const ws = s.socket();
    s.timers.jump(2 * RELAY_PONG_TIMEOUT_MS);
    s.timers.advance(0);
    expect(ws.texts).toEqual([RELAY_PING, RELAY_PING]);
    expect(ws.closes).toEqual([]);
    expect(s.timers.waits()).toEqual([RELAY_PONG_TIMEOUT_MS]);
    ws.pong();
    expect(s.timers.waits()).toEqual([RELAY_PING_MS]);
    expect(s.named('link')).toEqual([{ connected: true, peer: true }]);
  });

  it('drops when its pong wait ran less than 10 s late: the link was quiet, not the worker', async () => {
    const s = await seated(true, false);
    const ws = s.socket();
    s.timers.jump(2 * RELAY_PONG_TIMEOUT_MS - 1);
    s.timers.advance(0);
    expect(ws.texts).toEqual([RELAY_PING]);
    expect(ws.closes).toEqual([1000]);
  });

  it('sends its ping past frames waiting for the buckets: the relay counts no ping', async () => {
    const s = await taken();
    const ws = s.socket();
    const many = RELAY_PACE_FRAMES.capacity + RELAY_PACE_FRAMES.perSecond * (RELAY_PING_MS / 1000) + 100;
    for (let i = 0; i < many; i++) s.service.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 });
    s.timers.advance(RELAY_PING_MS);
    expect(ws.texts).toEqual([RELAY_PING, RELAY_PING]);
    expect(s.phone.read(ws).length).toBeLessThan(many);
  });

  it('stops with its socket: no ping after a drop, a close, or on the socket a new room replaced', async () => {
    const s = await seated(true);
    const first = s.socket();
    first.drop(1006);
    expect(s.timers.waits()).toEqual([RELAY_RETRY_MS[0]]);
    s.timers.advance(RELAY_RETRY_MS[0]!);
    const second = s.socket();
    second.open();
    expect((await s.service.open(BASE, 'en')).ok).toBe(true);
    const third = s.socket();
    third.open();
    s.service.close();
    expect(s.timers.waits()).toEqual([]);
    s.timers.advance(5 * RELAY_PING_MS);
    expect([first.texts, second.texts, third.texts]).toEqual([[RELAY_PING], [RELAY_PING], [RELAY_PING]]);
  });

  it("a missed pong is a drop of a held seat: a retry's 4404 soon after reads as the room's time", async () => {
    const s = await seated(false, false);
    s.timers.advance(RELAY_PONG_TIMEOUT_MS);
    s.timers.advance(RELAY_RETRY_MS[0]!);
    s.socket().open();
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });
});

describe('closing', () => {
  it('sends a sealed bye on a taken session, closes the socket with 1000 and says nothing more', async () => {
    const s = await taken();
    const n = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    const count = s.events.length;
    s.service.close();
    expect(s.phone.read(s.socket())).toEqual([{ k: 'bye' }]);
    expect(s.socket().closes).toEqual([1000]);
    expect(s.socket().detached).toBe(true);
    expect(s.events).toHaveLength(count);
    expect(s.service.answer({ k: 'ack', re: n })).toBe(false);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS);
    expect(s.sockets).toHaveLength(1);
    s.service.close();
  });

  it('sends no bye before take, and closes a room still retrying', async () => {
    const s = await seated(true);
    const phone = new Phone(s.keys.publicKey);
    phone.join(s.socket());
    phone.hello(s.socket());
    s.service.close();
    expect(phone.read(s.socket())).toEqual([]);
    const t = await seated();
    t.socket().drop(1006);
    t.service.close();
    t.timers.advance(RELAY_RETRY_MS[0]! * 10);
    expect(t.sockets).toHaveLength(1);
  });

  it('opens a new room after a close', async () => {
    const s = await taken();
    s.service.close();
    expect((await s.service.open(BASE, 'ar')).ok).toBe(true);
    s.socket().open();
    const phone = new Phone(s.keys.publicKey);
    expect(phone.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'ar' });
  });
});

/** A helper phone's hello (step 79b2a's body): its helper key for this TV and its proof over this session. */
function helperHello(phone: Phone, socket: FakeSocket, helper: BoxKeyPair, opts: { readonly np?: string; readonly proofKey?: Uint8Array } = {}): number {
  const n = ++phone.n;
  const proof = phone.session!.helperProof(opts.proofKey ?? helper.secretKey);
  phone.send(socket, { k: 'hello', n, v: 1, lang: 'ar', np: opts.np ?? toBase64Url(phone.session!.reveal), helper: { key: toBase64Url(helper.publicKey), proof: toBase64Url(proof) } });
  return n;
}

describe("a helper's room (step 79b2b)", () => {
  const PHONE_ID = 'phone-mum-0';
  const MUM: RelayHelperPhone = { id: PHONE_ID, name: 'Mum' };
  /** Lets a check's promise and the callbacks after it run. */
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  /** A helper's room joined and seated, its phone there: T is the TV's helper key pair; `check` answers for the record. */
  function joined(check: RelayHelperCheck = () => Promise.resolve(MUM)) {
    const s = setup();
    const tv = newBoxKeyPair();
    const asked: string[] = [];
    s.service.join(BASE, ROOM, tv, 'en', (key) => {
      asked.push(key);
      return check(key);
    });
    s.socket().open();
    s.socket().notice(true);
    return { ...s, tv, asked, helper: newBoxKeyPair(), phone: new Phone(tv.publicKey) };
  }

  /** A helper's session taken. */
  async function helping() {
    const s = joined();
    s.phone.join(s.socket());
    helperHello(s.phone, s.socket(), s.helper);
    await tick();
    expect(s.phone.read(s.socket())).toHaveLength(1);
    return s;
  }

  it("offers a helper no sound buttons (step 96x), after a phone's room that had some", async () => {
    const s = setup();
    await s.service.open(BASE, 'en', ['up', 'down', 'mute']);
    const tv = newBoxKeyPair();
    s.service.join(BASE, ROOM, tv, 'en', () => Promise.resolve(MUM));
    s.socket().open();
    s.socket().notice(true);
    expect(new Phone(tv.publicKey).join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
  });

  it("joins the room's tv seat with a new seat key and no POST; throws for a bad base, language or room first", () => {
    const s = joined();
    expect(s.requests).toEqual([]);
    expect(s.sockets.map((w) => w.url)).toEqual([`ws://127.0.0.1:8790/v1/rooms/${ROOM}/tv?key=${toBase64Url(new Uint8Array(16).fill(7))}`]);
    const keys = newBoxKeyPair();
    const check = (): Promise<null> => Promise.resolve(null);
    expect(() => s.service.join('ftp://127.0.0.1', ROOM, keys, 'en', check)).toThrow('origin');
    expect(() => s.service.join(BASE, ROOM, keys, 'eng', check)).toThrow('two letters');
    expect(() => s.service.join(BASE, ROOM.slice(1), keys, 'en', check)).toThrow('room');
    expect(s.sockets).toHaveLength(1);
    expect(s.socket().closes).toEqual([]);
  });

  it('takes a hello whose proof checks and whose key the record keeps, at once: `helper` with the phone', async () => {
    const s = joined();
    expect(s.phone.join(s.socket())).toEqual({ k: 'hello', v: 1, lang: 'en' });
    const n = helperHello(s.phone, s.socket(), s.helper);
    await tick();
    expect(s.asked).toEqual([toBase64Url(s.helper.publicKey)]);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n }]);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([{ name: 'helper', value: { session: 1, id: PHONE_ID, name: 'Mum', lang: 'ar' } }]);
  });

  it.each<[string, (s: ReturnType<typeof joined>) => number | null]>([
    ['a hello without a helper key', (s) => s.phone.hello(s.socket())],
    ['a proof made with another key', (s) => helperHello(s.phone, s.socket(), s.helper, { proofKey: newBoxKeyPair().secretKey })],
    ["a reveal that isn't the one committed to", (s) => helperHello(s.phone, s.socket(), s.helper, { np: toBase64Url(new Uint8Array(32).fill(1)) })],
    ['a request before the hello', (s) => s.phone.request(s.socket(), { k: 'key', key: 'OK' })],
    [
      'a bye before the hello (no answer)',
      (s) => {
        s.phone.send(s.socket(), { k: 'bye' });
        return null;
      },
    ],
  ])('refuses %s without asking the record, and leaves the room (`over`)', async (_, send) => {
    const s = joined();
    s.phone.join(s.socket());
    const n = send(s);
    await tick();
    expect(s.asked).toEqual([]);
    expect(s.phone.read(s.socket())).toEqual(n === null ? [] : [{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([{ name: 'ended', value: { why: 'over' } }]);
    expect(s.socket().closes).toEqual([1000]);
    expect(s.socket().detached).toBe(true);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS);
    expect(s.sockets).toHaveLength(1);
  });

  it.each<[string, RelayHelperCheck]>([
    ["a key the record doesn't keep", () => Promise.resolve(null)],
    ["a record that can't be read", () => Promise.reject(new Error('no database'))],
  ])('refuses %s after the proof checked, and leaves the room', async (_, check) => {
    const s = joined(check);
    s.phone.join(s.socket());
    const n = helperHello(s.phone, s.socket(), s.helper);
    await tick();
    expect(s.asked).toEqual([toBase64Url(s.helper.publicKey)]);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([{ name: 'ended', value: { why: 'over' } }]);
    expect(s.socket().closes).toEqual([1000]);
  });

  it('refuses requests while its hello is checked; a session replaced meanwhile gets nothing, and the new one is checked again', async () => {
    const answers: ((phone: RelayHelperPhone | null) => void)[] = [];
    const s = joined(() => new Promise((resolve) => answers.push(resolve)));
    s.phone.join(s.socket());
    helperHello(s.phone, s.socket(), s.helper);
    const k = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: k, why: 'refused' }]);
    const again = new Phone(s.tv.publicKey);
    again.join(s.socket());
    const sent = s.socket().sent.length;
    answers[0]!(MUM);
    await tick();
    expect(s.socket().sent).toHaveLength(sent);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([]);
    const n = helperHello(again, s.socket(), s.helper);
    answers[1]!(MUM);
    await tick();
    expect(again.read(s.socket())).toEqual([{ k: 'ack', re: n }]);
    expect(s.named('helper')).toEqual([{ session: 2, id: PHONE_ID, name: 'Mum', lang: 'ar' }]);
  });

  it('a room closed or ended while its hello is checked: nothing sent, no `left`', async () => {
    const answers: ((phone: RelayHelperPhone | null) => void)[] = [];
    const s = joined(() => new Promise((resolve) => answers.push(resolve)));
    s.phone.join(s.socket());
    helperHello(s.phone, s.socket(), s.helper);
    s.socket().drop(RELAY_CLOSE.ended);
    const sent = s.socket().sent.length;
    answers[0]!(MUM);
    await tick();
    expect(s.socket().sent).toHaveLength(sent);
    expect(s.events.filter((e) => e.name !== 'link')).toEqual([{ name: 'ended', value: { why: 'time' } }]);
  });

  it("passes a taken helper's requests to the app and refuses its trust", async () => {
    const s = await helping();
    const k = s.phone.request(s.socket(), { k: 'key', key: 'OK' });
    expect(s.named('request')).toEqual([{ session: 1, body: { k: 'key', n: k, key: 'OK' } }]);
    const t = s.phone.request(s.socket(), { k: 'trust', key: toBase64Url(s.helper.publicKey), name: 'Mum' });
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: t, why: 'refused' }]);
    expect(s.named('request')).toHaveLength(1);
    expect(s.service.answer({ k: 'ack', re: k })).toBe(true);
    expect(s.phone.read(s.socket())).toEqual([{ k: 'ack', re: k }]);
  });

  it("leaves the room after the phone's bye: `left`, then `ended` (over), and no bye back", async () => {
    const s = await helping();
    s.phone.send(s.socket(), { k: 'bye' });
    expect(s.events.slice(-2)).toEqual([
      { name: 'left', value: { session: 1 } },
      { name: 'ended', value: { why: 'over' } },
    ]);
    expect(s.socket().closes).toEqual([1000]);
    expect(s.phone.read(s.socket())).toEqual([]);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS);
    expect(s.sockets).toHaveLength(1);
  });

  it("a new open replaces a taken helper's session (`left`) and keeps the room", async () => {
    const s = await helping();
    new Phone(s.tv.publicKey).join(s.socket());
    expect(s.named('left')).toEqual([{ session: 1 }]);
    expect(s.named('ended')).toEqual([]);
    expect(s.socket().closes).toEqual([]);
  });

  it("the room's end: a taken helper's `left`, then `ended`", async () => {
    const s = await helping();
    s.socket().drop(RELAY_CLOSE.ended);
    expect(s.events.slice(-2)).toEqual([
      { name: 'left', value: { session: 1 } },
      { name: 'ended', value: { why: 'time' } },
    ]);
  });
});

describe('the door (step 79b2b)', () => {
  const DOOR_KEY = new Uint8Array(16).fill(9);
  /** The door's name, made with Node's SHA-256: the first 16 bytes of sha256("lablo.relay.door" ‖ key). */
  const NAME = createHash('sha256').update('lablo.relay.door').update(DOOR_KEY).digest().subarray(0, 16).toString('base64url');

  function sitting() {
    const s = setup();
    s.service.sit(BASE, DOOR_KEY);
    return s;
  }

  it("sits at the door's name with its key and no POST; throws for a base that isn't an origin, first", () => {
    const s = sitting();
    expect(s.requests).toEqual([]);
    expect(s.socket().url).toBe(`ws://127.0.0.1:8790/v1/doors/${NAME}?key=${toBase64Url(DOOR_KEY)}`);
    expect(() => s.service.sit('ftp://127.0.0.1', DOOR_KEY)).toThrow('origin');
    expect(s.sockets).toHaveLength(1);
    expect(s.socket().closes).toEqual([]);
  });

  it("seated: the link; each knock goes to the app; a room's notice, a malformed one and frames are ignored", () => {
    const s = sitting();
    s.socket().open();
    expect(s.socket().texts).toEqual([RELAY_PING]);
    s.socket().notice(true);
    s.socket().onmessage!({ data: 'not json' });
    s.socket().knock(ROOM.slice(1));
    s.socket().frame(new Phone(newBoxKeyPair().publicKey).start.frame);
    expect(s.events).toEqual([]);
    expect(s.socket().sent).toEqual([]);
    s.socket().seated();
    s.socket().knock(ROOM);
    expect(s.events).toEqual([
      { name: 'link', value: { connected: true, peer: false } },
      { name: 'knock', value: { room: ROOM } },
    ]);
  });

  it("reconnects with the room's waits, from the first again once seated", () => {
    const s = sitting();
    s.socket().open();
    s.socket().drop(1006);
    s.timers.advance(RELAY_RETRY_MS[0]!);
    s.socket().open();
    s.socket().drop(1006);
    s.timers.advance(RELAY_RETRY_MS[1]!);
    expect(s.sockets).toHaveLength(3);
    expect(s.socket().url).toBe(s.sockets[0]!.url);
    s.socket().open();
    s.socket().seated();
    s.socket().drop(1006);
    s.timers.advance(RELAY_RETRY_MS[0]! - 1);
    expect(s.sockets).toHaveLength(3);
    s.timers.advance(1);
    expect(s.sockets).toHaveLength(4);
    expect(s.named('link')).toEqual([
      { connected: true, peer: false },
      { connected: false, peer: false },
    ]);
  });

  it.each([
    [RELAY_CLOSE.replaced, 'taken'],
    [RELAY_CLOSE.badRequest, 'refused'],
  ])('ends on %i (%s), with no retry', (code, why) => {
    const s = sitting();
    s.socket().open();
    s.socket().seated();
    s.socket().drop(code);
    expect(s.named('ended')).toEqual([{ why }]);
    s.timers.advance(RELAY_TOO_MANY_RETRY_MS);
    expect(s.sockets).toHaveLength(1);
  });
});

describe('relayHandlers over RPC', () => {
  it('answers in plain objects and pushes its events as the worker would', async () => {
    const channel = new MessageChannel();
    const timers = new FakeTimers();
    const sockets: FakeSocket[] = [];
    const keys = newBoxKeyPair();
    const fake = fakeTransport((url) => ({ status: 201, body: JSON.stringify(url.endsWith('/v1/remote') ? { code: CODE, exp: CODE_EXP } : { room: ROOM, exp: EXP }) }));
    // eslint-disable-next-line prefer-const
    let server: ReturnType<typeof serveRpc>;
    const handlers = relayHandlers({
      transport: fake,
      timers,
      socket: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      emit: (name, value) => server.emit(name, value),
      keyPair: () => keys,
    });
    server = serveRpc(channel.port1, handlers);
    const client = new RpcClient<typeof handlers, RelayEvents & Record<string, unknown>>(channel.port2);
    const seen: unknown[] = [];
    client.on('hello', (value) => seen.push(value));
    const opened = await client.call('open', { base: BASE, lang: 'en' });
    expect(opened).toEqual({ ok: true, room: ROOM, exp: EXP, key: toBase64Url(keys.publicKey) });
    const socket = sockets[0]!;
    socket.open();
    socket.notice(true);
    expect(await client.call('code', { api: API })).toEqual({ ok: true, code: CODE, exp: CODE_EXP });
    const phone = new Phone(fromBase64Url((opened as { key: string }).key)!);
    phone.join(socket);
    phone.hello(socket);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(seen).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'ar', via: 'qr' }]);
    expect(await client.call('take', { session: 1 })).toBe(true);
    expect(await client.call('field', { f: 1, input: 'text', label: '', value: 'x', max: 5 })).toBe(true);
    expect(await client.call('answer', { body: { k: 'ack', re: 77 } })).toBe(false);
    expect(await client.call('refuse', { session: 1 })).toBe(false);
    await client.call('close');
    expect(socket.closes).toEqual([1000]);
    client.close();
    server.close();
    channel.port1.close();
    channel.port2.close();
  });
});
