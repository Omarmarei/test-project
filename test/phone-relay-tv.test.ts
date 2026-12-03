import { toBase64Url } from '@lablo/crypto';
import type { ByteTransport, RelayAnswer, RelayEvents, RelaySocket, RelayTimers } from '@lablo/data';
import { RELAY_CONNECT_TIMEOUT_MS, RELAY_PACE_BYTES, RELAY_PACE_FRAMES, RELAY_PENDING_MAX, RELAY_RETRY_MS, RELAY_TOO_MANY_RETRY_MS, RelayService } from '@lablo/data';
import { RELAY_CLOSE, RELAY_PING, RELAY_PING_MS, RELAY_PONG, RELAY_PONG_TIMEOUT_MS, RELAY_SOCKET_FRAMES } from '@lablo/protocol/relay';
import type { RelayPhoneBody, RelayRow } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import { leaks } from '../e2e/no-plaintext';
import type { PhoneOutcome, PhoneRelayEvents, PhoneRequest, PhoneSocket } from '../apps/web/src/remote/phone-relay';
import {
  PHONE_CONNECT_TIMEOUT_MS,
  PHONE_PACE_BYTES,
  PHONE_PACE_FRAMES,
  PHONE_PENDING_MAX,
  PHONE_RETRY_MS,
  PHONE_TOO_MANY_RETRY_MS,
  PhoneRelay,
  newPhoneSeatKey,
} from '../apps/web/src/remote/phone-relay';
import { fakeTransport } from '../packages/data/src/test-support';

/**
 * The phone's client (RELAY step 77d1) and the TV's (step 77c1) together, each the real one, over an
 * in-memory relay on one fake clock: the seats, the notices, the frame bucket and its 4008, a
 * replaced socket, the room's end. Both see the same six digits; the requests, a page, bursts both
 * ways, each side's reconnect and each side's bye work end to end. The relay answers the heartbeat's
 * pings as Cloudflare's runtime does (step 78b2). test/phone-relay.relay.test.ts
 * runs the two against `wrangler dev`.
 */

const BASE = 'http://relay.test';
const TTL_MS = 3_600_000;

class Clock implements RelayTimers {
  private time = 5_000_000;
  private seq = 0;
  private due: { id: number; at: number; run: () => void }[] = [];
  now = (): number => this.time;
  set = (run: () => void, ms: number): number => {
    const id = ++this.seq;
    this.due.push({ id, at: this.time + ms, run });
    return id;
  };
  clear = (handle: unknown): void => {
    this.due = this.due.filter((d) => d.id !== handle);
  };
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      this.due.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.due[0];
      if (next === undefined || next.at > end) break;
      this.due.shift();
      this.time = Math.max(this.time, next.at);
      next.run();
    }
    this.time = end;
  }
}

type Side = 'tv' | 'phone';

/** One socket, as the relay's side of it sees it. Every hop takes a turn of the clock. */
class MemSocket implements RelaySocket, PhoneSocket {
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  closed = false;
  readonly closes: (number | undefined)[] = [];
  tokens = RELAY_SOCKET_FRAMES.capacity;
  last: number;

  constructor(
    readonly relay: MemRelay,
    readonly room: string,
    readonly side: Side,
    readonly key: string,
  ) {
    this.last = relay.clock.now();
    relay.clock.set(() => relay.join(this), 0);
  }

  send(data: Uint8Array | string): void {
    if (this.closed) return;
    this.relay.wire.push({ side: this.side, data: typeof data === 'string' ? data : new Uint8Array(data) });
    if (typeof data === 'string') {
      this.relay.clock.set(() => this.relay.text(this, data), 0);
      return;
    }
    const copy = new Uint8Array(data);
    this.relay.clock.set(() => this.relay.forward(this, copy), 0);
  }

  close(code?: number): void {
    this.closes.push(code);
    if (this.closed) return;
    this.closed = true;
    this.relay.clock.set(() => this.relay.leave(this), 0);
  }

  /** The relay closes it (or the network cuts it: 1006). */
  end(code: number): void {
    if (this.closed) return;
    this.closed = true;
    this.relay.leave(this);
    this.relay.clock.set(() => this.onclose?.({ code }), 0);
  }

  deliver(data: Uint8Array): void {
    if (!this.closed) this.onmessage?.({ data: data.slice().buffer });
  }

  notice(peer: boolean, exp: number): void {
    if (!this.closed) this.onmessage?.({ data: JSON.stringify({ t: 'state', peer, exp }) });
  }
}

interface MemRoom {
  readonly exp: number;
  readonly keys: Record<Side, string | null>;
  readonly seats: Record<Side, MemSocket | null>;
}

class MemRelay {
  readonly rooms = new Map<string, MemRoom>();
  /** Every socket's close by the relay, by side. */
  readonly ends: { side: Side; code: number }[] = [];
  /** The heartbeat's pings each side sent, and whether the relay answers them (the runtime's auto-response). */
  readonly pings: Record<Side, number> = { tv: 0, phone: 0 };
  answersPings = true;
  /** What the relay sees (step 78i): every frame each socket sent it, as it came, and each socket's address. */
  readonly wire: { side: Side; data: Uint8Array | string }[] = [];
  readonly urls: string[] = [];
  private count = 0;

  constructor(readonly clock: Clock) {}

  openRoom(): { room: string; exp: number } {
    const id = new Uint8Array(16).fill(++this.count);
    const room = toBase64Url(id);
    const exp = this.clock.now() + TTL_MS;
    this.rooms.set(room, { exp, keys: { tv: null, phone: null }, seats: { tv: null, phone: null } });
    return { room, exp };
  }

  socket(url: string): MemSocket {
    const match = /^ws:\/\/relay\.test\/v1\/rooms\/([^/]+)\/(tv|phone)\?key=(.+)$/.exec(url);
    if (match === null) throw new Error(`an unexpected socket ${url}`);
    this.urls.push(url);
    return new MemSocket(this, match[1]!, match[2] as Side, match[3]!);
  }

  join(s: MemSocket): void {
    if (s.closed) return;
    s.onopen?.({});
    const room = this.rooms.get(s.room);
    if (room === undefined) return this.refuse(s, RELAY_CLOSE.noRoom);
    const held = room.keys[s.side];
    if (held !== null && held !== s.key) return this.refuse(s, RELAY_CLOSE.seatTaken);
    room.keys[s.side] = s.key;
    const old = room.seats[s.side];
    room.seats[s.side] = s;
    if (old !== null) this.refuse(old, RELAY_CLOSE.replaced);
    const other = room.seats[s.side === 'tv' ? 'phone' : 'tv'];
    s.notice(other !== null, room.exp);
    other?.notice(true, room.exp);
  }

  forward(s: MemSocket, data: Uint8Array): void {
    const room = this.rooms.get(s.room);
    if (room === undefined || room.seats[s.side] !== s) return;
    const now = this.clock.now();
    s.tokens = Math.min(RELAY_SOCKET_FRAMES.capacity, s.tokens + ((now - s.last) / 1000) * RELAY_SOCKET_FRAMES.perSecond);
    s.last = now;
    if (s.tokens < 1) return this.refuse(s, RELAY_CLOSE.tooFast);
    s.tokens -= 1;
    room.seats[s.side === 'tv' ? 'phone' : 'tv']?.deliver(data);
  }

  /** A text frame: the runtime answers a ping outside the room (no bucket); any other text closes the socket (1003). */
  text(s: MemSocket, text: string): void {
    if (s.closed) return;
    if (text !== RELAY_PING) return this.refuse(s, RELAY_CLOSE.unsupported);
    this.pings[s.side] += 1;
    if (this.answersPings) s.onmessage?.({ data: RELAY_PONG });
  }

  leave(s: MemSocket): void {
    const room = this.rooms.get(s.room);
    if (room === undefined || room.seats[s.side] !== s) return;
    room.seats[s.side] = null;
    room.seats[s.side === 'tv' ? 'phone' : 'tv']?.notice(false, room.exp);
  }

  refuse(s: MemSocket, code: number): void {
    if (s.closed) return;
    this.ends.push({ side: s.side, code });
    s.end(code);
  }

  /** The network cuts a socket: 1006, the relay sees it go. */
  cut(side: Side, room: string): void {
    const s = this.rooms.get(room)!.seats[side]!;
    s.end(1006);
  }

  /** The room's time: both seats closed with 4000, the room gone. */
  endRoom(room: string): void {
    const r = this.rooms.get(room)!;
    this.rooms.delete(room);
    for (const s of [r.seats.tv, r.seats.phone]) if (s !== null) this.refuse(s, RELAY_CLOSE.ended);
  }
}

type TvEvent = { [K in keyof RelayEvents]: { name: K; value: RelayEvents[K] } }[keyof RelayEvents];
type PhoneEvent = { [K in keyof PhoneRelayEvents]: { name: K; value: PhoneRelayEvents[K] } }[keyof PhoneRelayEvents];

/**
 * A TV and a phone in one room on the in-memory relay, the TV's app answering each request at once
 * unless told not to. `typed` (step 78a2b): the TV registers a typed code first, and the phone joins
 * with the key our API gives for it, T2, as `/r`'s code field does.
 */
async function pair(options: { take?: boolean; typed?: boolean; answer?: (body: RelayPhoneBody) => RelayAnswer | undefined } = {}) {
  const clock = new Clock();
  const relay = new MemRelay(clock);
  const tvEvents: TvEvent[] = [];
  const phoneEvents: PhoneEvent[] = [];
  const api = fakeTransport((url) => ({ status: 201, body: JSON.stringify(url.endsWith('/v1/remote') ? { code: 'ABCD2345', exp: 1 } : relay.openRoom()) }));
  /** T2 as the TV registered it (the API's copy). */
  let registered = '';
  const transport: ByteTransport = {
    get: (url, request) => {
      if (url.endsWith('/v1/remote')) registered = (JSON.parse(request?.body ?? '{}') as { tvPk: string }).tvPk;
      return api.get(url, request);
    },
  };
  let autoAnswer = true;
  const tv: RelayService = new RelayService({
    transport,
    timers: clock,
    socket: (url) => relay.socket(url),
    emit: (name, value) => {
      tvEvents.push({ name, value } as TvEvent);
      if (name === 'request' && autoAnswer) {
        const { body } = value as RelayEvents['request'];
        const answer = options.answer?.(body);
        if (answer !== undefined) tv.answer(answer);
        else if (body.k === 'lineup') tv.answer({ k: 'lineup', re: body.n, total: 0, from: body.from, rows: [] });
        else if (body.k === 'search') tv.answer({ k: 'results', re: body.n, total: 0, from: body.from, rows: [] });
        else tv.answer({ k: 'ack', re: body.n });
      }
    },
  });
  const phone = new PhoneRelay({ timers: clock, socket: (url) => relay.socket(url), emit: (name, value) => phoneEvents.push({ name, value } as PhoneEvent) });
  const opened = await tv.open(BASE, 'en');
  if (!opened.ok) throw new Error('no room');
  if (options.typed === true && !(await tv.code('http://api.test')).ok) throw new Error('no code');
  clock.advance(0);
  const seat = newPhoneSeatKey();
  phone.join({ base: BASE, room: opened.room, key: options.typed === true ? registered : opened.key, seat, lang: 'ar' });
  clock.advance(0);
  const tvNamed = <K extends keyof RelayEvents>(name: K): RelayEvents[K][] => tvEvents.filter((e) => e.name === name).map((e) => e.value as RelayEvents[K]);
  const phoneNamed = <K extends keyof PhoneRelayEvents>(name: K): PhoneRelayEvents[K][] => phoneEvents.filter((e) => e.name === name).map((e) => e.value as PhoneRelayEvents[K]);
  if (options.take !== false) {
    expect(tv.take(1)).toBe(true);
    clock.advance(0);
  }
  /** Runs the clock until `promise` settles. */
  const settle = async <T>(promise: Promise<T>, stepMs = 50, limitMs = 60_000): Promise<T> => {
    let done = false;
    void promise.then(() => (done = true));
    for (let t = 0; t < limitMs && !done; t += stepMs) {
      clock.advance(stepMs);
      await Promise.resolve();
      await Promise.resolve();
    }
    return promise;
  };
  return {
    clock,
    relay,
    tv,
    phone,
    room: opened.room,
    key: opened.key,
    seat,
    tvNamed,
    phoneNamed,
    settle,
    manual: () => {
      autoAnswer = false;
    },
  };
}

describe("the phone's client beside the TV's", () => {
  it('mirrors the TV client: the same pacing, waits, connect limit and pending cap', () => {
    expect(PHONE_PACE_FRAMES).toEqual(RELAY_PACE_FRAMES);
    expect(PHONE_PACE_BYTES).toEqual(RELAY_PACE_BYTES);
    expect(PHONE_RETRY_MS).toEqual(RELAY_RETRY_MS);
    expect(PHONE_TOO_MANY_RETRY_MS).toBe(RELAY_TOO_MANY_RETRY_MS);
    expect(PHONE_CONNECT_TIMEOUT_MS).toBe(RELAY_CONNECT_TIMEOUT_MS);
    expect(PHONE_PENDING_MAX).toBe(RELAY_PENDING_MAX);
  });

  it('opens a session both see with the same six digits, each in the other side\'s language, and the TV takes it', async () => {
    const t = await pair({ take: false });
    const [tvHello] = t.tvNamed('hello');
    const [phoneHello] = t.phoneNamed('hello');
    expect(tvHello).toEqual({ session: 1, sas: phoneHello!.sas, lang: 'ar', via: 'qr' });
    expect(phoneHello!.lang).toBe('en');
    expect(phoneHello!.sas).toMatch(/^\d{6}$/);
    expect(t.phoneNamed('taken')).toEqual([]);
    expect(t.tv.take(1)).toBe(true);
    t.clock.advance(0);
    expect(t.phoneNamed('taken')).toEqual([{ sas: phoneHello!.sas }]);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: true });
    expect(t.phoneNamed('link').at(-1)).toEqual({ connected: true, tv: true });
  });

  it("a phone with the typed code's key T2 opens T2's accept and ignores T's: the TV hears `code`, the same digits, and takes it (step 78a2b)", async () => {
    const t = await pair({ take: false, typed: true });
    const [tvHello] = t.tvNamed('hello');
    const [phoneHello] = t.phoneNamed('hello');
    expect(tvHello).toEqual({ session: 1, sas: phoneHello!.sas, lang: 'ar', via: 'code' });
    expect(t.tv.take(1)).toBe(true);
    t.clock.advance(0);
    expect(t.phoneNamed('taken')).toEqual([{ sas: phoneHello!.sas }]);
    expect(await t.settle(t.phone.request({ k: 'key', key: 'OK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
  });

  it('a QR phone in a room with a typed code is still `qr`; a T2 phone refused ends as declined (step 78a2b)', async () => {
    const qr = await pair({ take: false });
    expect(qr.tvNamed('hello').map((h) => h.via)).toEqual(['qr']);
    const t = await pair({ take: false, typed: true });
    expect(t.tv.refuse(1)).toBe(true);
    t.clock.advance(0);
    expect(t.phoneNamed('ended')).toEqual([{ why: 'declined' }]);
  });

  it("keeps a typed code's session across the TV's reconnect and the phone's (step 78a2b)", async () => {
    const t = await pair({ typed: true });
    t.relay.cut('tv', t.room);
    t.clock.advance(0);
    t.clock.advance(RELAY_RETRY_MS[0]!);
    t.relay.cut('phone', t.room);
    t.clock.advance(0);
    t.clock.advance(PHONE_RETRY_MS[0]!);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: true });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'UP' }))).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
    // One handshake all along, under T2.
    expect(t.tvNamed('hello').map((h) => h.via)).toEqual(['code']);
    expect(t.tvNamed('left')).toEqual([]);
  });

  it("ends the phone's session as declined when the TV refuses it", async () => {
    const t = await pair({ take: false });
    expect(t.tv.refuse(1)).toBe(true);
    t.clock.advance(0);
    expect(t.phoneNamed('ended')).toEqual([{ why: 'declined' }]);
    expect(t.tvNamed('left')).toEqual([{ session: 1 }]);
  });

  it('carries a key, a text and a search to the TV and their answers back', async () => {
    const t = await pair();
    expect(await t.settle(t.phone.request({ k: 'key', key: 'OK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
    expect(await t.settle(t.phone.request({ k: 'text', f: 1, text: 'قناة', done: true }))).toEqual({ ok: true, answer: { k: 'ack', re: 3 } });
    expect(await t.settle(t.phone.request({ k: 'search', query: 'news', from: 0 }))).toEqual({ ok: true, answer: { k: 'results', re: 4, total: 0, from: 0, rows: [] } });
    expect(t.tvNamed('request').map((r) => r.body)).toEqual([
      { k: 'key', n: 2, key: 'OK' },
      { k: 'text', n: 3, f: 1, text: 'قناة', done: true },
      { k: 'search', n: 4, query: 'news', from: 0 },
    ]);
  });

  it("gets a page the TV cut to one body, then asks for the next from where it ended", async () => {
    const t = await pair();
    t.manual();
    const rows: RelayRow[] = Array.from({ length: 200 }, (_, i) => ({ t: 'item', key: `x:s1:live:${i}`, kind: 'live', name: 'ق'.repeat(256) }));
    const first = t.phone.request({ k: 'lineup', of: { t: 'group', src: 's1', name: 'ORB' }, from: 0 });
    t.clock.advance(0);
    expect(t.tv.answer({ k: 'lineup', re: 2, total: 200, from: 0, rows })).toBe(true);
    const page = (await t.settle(first)) as Extract<PhoneOutcome, { ok: true }>;
    expect(page.ok).toBe(true);
    const cut = (page.answer as { rows: RelayRow[] }).rows.length;
    expect(cut).toBeGreaterThan(50);
    expect(cut).toBeLessThan(200);
    const next = t.phone.request({ k: 'lineup', of: { t: 'group', src: 's1', name: 'ORB' }, from: cut });
    t.clock.advance(0);
    expect(t.tvNamed('request').at(-1)!.body).toEqual({ k: 'lineup', n: 3, of: { t: 'group', src: 's1', name: 'ORB' }, from: cut });
    t.tv.answer({ k: 'lineup', re: 3, total: 200, from: cut, rows: rows.slice(cut) });
    expect((await t.settle(next)).ok).toBe(true);
  });

  it('sends 150 keys past the relay\'s 100-frame bucket, paced, with no 4008', async () => {
    const t = await pair();
    const outcomes: PhoneOutcome[] = [];
    for (let i = 0; i < 150; i++) outcomes.push(await t.settle(t.phone.request({ k: 'key', key: i % 2 === 0 ? 'UP' : 'DOWN' }), 10));
    expect(outcomes.every((o) => o.ok)).toBe(true);
    expect(t.relay.ends).toEqual([]);
    expect(t.tvNamed('request')).toHaveLength(150);
  });

  it("reads the TV's 150 field frames in order: the TV's pacing holds under the relay's bucket", async () => {
    const t = await pair();
    for (let i = 0; i < 150; i++) expect(t.tv.field({ f: 1, input: 'text', label: '', value: String(i), max: 10 })).toBe(true);
    t.clock.advance(10_000);
    expect(t.relay.ends).toEqual([]);
    expect(t.phoneNamed('field').map((f) => f.value)).toEqual(Array.from({ length: 150 }, (_, i) => String(i)));
  });

  it("keeps the session across the TV's reconnect and across the phone's", async () => {
    const t = await pair();
    t.relay.cut('tv', t.room);
    t.clock.advance(0);
    expect(t.phoneNamed('link').at(-1)).toEqual({ connected: true, tv: false });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'OK' }))).toEqual({ ok: false, why: 'offline' });
    t.clock.advance(RELAY_RETRY_MS[0]!);
    expect(t.phoneNamed('link').at(-1)).toEqual({ connected: true, tv: true });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'OK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });

    t.relay.cut('phone', t.room);
    t.clock.advance(0);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: false });
    t.clock.advance(PHONE_RETRY_MS[0]!);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: true });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'BACK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 3 } });

    // One handshake all along.
    expect(t.tvNamed('hello')).toHaveLength(1);
    expect(t.phoneNamed('hello')).toHaveLength(1);
    expect(t.tvNamed('left')).toEqual([]);
  });

  it('both ping and the relay answers outside the buckets; when it stops answering, both drop, come back, and the session goes on (step 78b2)', async () => {
    const t = await pair();
    t.clock.advance(5 * RELAY_PING_MS);
    // A ping at each socket's open, then one 30 s after each pong.
    expect(t.relay.pings).toEqual({ tv: 6, phone: 6 });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'OK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });

    t.relay.answersPings = false;
    t.clock.advance(RELAY_PING_MS + RELAY_PONG_TIMEOUT_MS);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: false, peer: false });
    expect(t.phoneNamed('link').at(-1)).toEqual({ connected: false, tv: false });
    t.relay.answersPings = true;
    t.clock.advance(RELAY_RETRY_MS[0]!);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: true });
    expect(t.phoneNamed('link').at(-1)).toEqual({ connected: true, tv: true });
    expect(await t.settle(t.phone.request({ k: 'key', key: 'BACK' }))).toEqual({ ok: true, answer: { k: 'ack', re: 3 } });

    // One handshake all along, the relay closed nobody, and nothing ended.
    expect(t.tvNamed('hello')).toHaveLength(1);
    expect(t.phoneNamed('hello')).toHaveLength(1);
    expect(t.relay.ends).toEqual([]);
    expect(t.tvNamed('left')).toEqual([]);
    expect(t.tvNamed('ended')).toEqual([]);
    expect(t.phoneNamed('ended')).toEqual([]);
  });

  it("tells the TV the phone left with its bye", async () => {
    const t = await pair();
    t.phone.close();
    t.clock.advance(0);
    expect(t.tvNamed('left')).toEqual([{ session: 1 }]);
    expect(t.tvNamed('link').at(-1)).toEqual({ connected: true, peer: false });
  });

  it("ends the phone's session with the TV's bye", async () => {
    const t = await pair();
    t.tv.close();
    t.clock.advance(0);
    expect(t.phoneNamed('ended')).toEqual([{ why: 'bye' }]);
  });

  it("ends both at the room's time", async () => {
    const t = await pair();
    t.relay.endRoom(t.room);
    t.clock.advance(0);
    expect(t.phoneNamed('ended')).toEqual([{ why: 'time' }]);
    expect(t.tvNamed('ended')).toEqual([{ why: 'time' }]);
  });

  it('refuses another phone on the held seat, and ends the first when its own seat key connects again', async () => {
    const t = await pair();
    const join = (seat: string): PhoneEvent[] => {
      const events: PhoneEvent[] = [];
      new PhoneRelay({ timers: t.clock, socket: (url) => t.relay.socket(url), emit: (name, value) => events.push({ name, value } as PhoneEvent) }).join({
        base: BASE,
        room: t.room,
        key: t.key,
        seat,
        lang: 'en',
      });
      t.clock.advance(0);
      return events;
    };
    expect(join(newPhoneSeatKey())).toEqual([{ name: 'ended', value: { why: 'taken' } }]);
    expect(t.phoneNamed('ended')).toEqual([]);
    // The same seat key from another tab: the first page's socket is replaced.
    const second = join(t.seat);
    expect(t.phoneNamed('ended')).toEqual([{ why: 'replaced' }]);
    expect(second.filter((e) => e.name === 'ended')).toEqual([]);
  });
});

/** A session's secrets (RELAY step 78i): a source's link and login, the TV's words and the phone's. */
const SECRET = {
  source: 'Living room secret',
  link: 'http://198.51.100.7:8080/get.php?username=secret-login&password=secret-pass',
  label: 'رابط الخادم السري',
  typed: 'Hidden phone words',
  query: 'كلمات البحث',
  group: 'أخبار سرية',
  channel: 'Secret Channel One',
  list: 'قائمة المساء',
  renamed: 'قناة الهاتف السرية',
  newList: 'Phone secret list',
} as const;
const SECRET_NEEDLES: readonly string[] = [...Object.values(SECRET), '198.51.100.7:8080', 'secret-login', 'secret-pass'];
const SECRET_KEY = 'x:s1:live:101';

/** The TV app's answers, each carrying the TV's secrets. */
function secretAnswer(body: RelayPhoneBody): RelayAnswer | undefined {
  if (body.k === 'search') return { k: 'results', re: body.n, total: 1, from: 0, rows: [{ t: 'item', key: SECRET_KEY, kind: 'live', name: SECRET.channel, group: SECRET.group }] };
  if (body.k !== 'lineup') return undefined;
  const page = (rows: RelayRow[]): RelayAnswer => ({ k: 'lineup', re: body.n, total: rows.length, from: 0, rows });
  if (body.of.t === 'sources') return page([{ t: 'source', src: 's1', name: SECRET.source }]);
  if (body.of.t === 'lists') return page([{ t: 'list', id: 'l1', name: SECRET.list, count: 1 }]);
  if (body.of.t === 'groups') return page([{ t: 'group', src: 's1', name: SECRET.group, count: 1 }]);
  return page([{ t: 'item', key: SECRET_KEY, kind: 'live', name: SECRET.renamed, num: 7, edited: true }]);
}

/** A whole session's requests from the phone, each carrying the phone's secrets or asking for the TV's. */
const SECRET_ASKS: readonly PhoneRequest[] = [
  { k: 'key', key: 'DOWN' },
  { k: 'text', f: 1, text: SECRET.typed, done: true },
  { k: 'search', query: SECRET.query, from: 0 },
  { k: 'lineup', of: { t: 'sources' }, from: 0 },
  { k: 'lineup', of: { t: 'lists' }, from: 0 },
  { k: 'lineup', of: { t: 'groups', src: 's1' }, from: 0 },
  { k: 'lineup', of: { t: 'group', src: 's1', name: SECRET.group }, from: 0 },
  { k: 'edit', edit: { kind: 'channel', change: { op: 'rename', key: SECRET_KEY, name: SECRET.renamed } } },
  { k: 'edit', edit: { kind: 'favourite', change: { op: 'newList', id: 'l2', name: SECRET.newList, key: SECRET_KEY } } },
  { k: 'edit', edit: { kind: 'favourite', change: { op: 'rename', list: 'l1', name: SECRET.list } } },
  { k: 'play', key: SECRET_KEY },
];

describe('no plaintext through the relay (step 78i)', () => {
  for (const typed of [false, true]) {
    it(`a whole session's secrets cross both ways, and no frame the relay saw, nor a socket's address, holds one in the clear (${typed ? "the typed code's T2" : "the QR's T"})`, async () => {
      const t = await pair({ typed, answer: secretAnswer });
      // The TV's focused field: a source's link, under its label.
      expect(t.tv.field({ f: 1, input: 'url', label: SECRET.label, value: SECRET.link, max: 2048 })).toBe(true);
      t.clock.advance(0);
      const outcomes: PhoneOutcome[] = [];
      for (const ask of SECRET_ASKS) outcomes.push(await t.settle(t.phone.request(ask)));
      expect(outcomes.every((o) => o.ok)).toBe(true);
      t.phone.close();
      t.clock.advance(0);
      expect(t.tvNamed('left')).toEqual([{ session: 1 }]);

      // The control: each side read the other's secrets, so every one was in a body.
      const read = JSON.stringify([t.tvNamed('request').map((r) => r.body), outcomes, t.phoneNamed('field')]);
      expect(leaks(read, SECRET_NEEDLES)).toEqual(SECRET_NEEDLES);
      // The relay carried them: the open, the hello, each request and the bye one way; the accept(s), the hello's ack, the field and each answer the other.
      const frames = (side: 'tv' | 'phone'): number => t.relay.wire.filter((w) => w.side === side && typeof w.data !== 'string').length;
      expect(frames('phone')).toBe(SECRET_ASKS.length + 3);
      expect(frames('tv')).toBe(SECRET_ASKS.length + (typed ? 4 : 3));

      for (const { side, data } of t.relay.wire) expect(leaks(data, SECRET_NEEDLES), `a frame from the ${side}`).toEqual([]);
      for (const url of t.relay.urls) expect(leaks(url, SECRET_NEEDLES), url).toEqual([]);
    });
  }
});
