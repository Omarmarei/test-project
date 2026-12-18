import type { BoxKeyPair, RelayTvSession } from '@lablo/crypto';
import { acceptRelaySession, boxKeyPairFromSecretKey, newBoxKeyPair, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import { RELAY_CLOSE, RELAY_PING, RELAY_PING_MS, RELAY_PONG, RELAY_PONG_TIMEOUT_MS, RELAY_ROOM_IDLE_MS } from '@lablo/protocol/relay';
import type { RelayPhoneBody, RelayTvBody } from '@lablo/protocol/relay-frames';
import { RELAY_ADD_ASK_MS, RELAY_TRUST_ASK_MS, readPhoneBody } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { PhoneJoin, PhoneOutcome, PhoneRelayEvents, PhoneSocket, PhoneTimers } from '../src/remote/phone-relay';
import {
  PHONE_ADD_TIMEOUT_MS,
  PHONE_ANSWER_TIMEOUT_MS,
  PHONE_CONNECT_TIMEOUT_MS,
  PHONE_PACE_BYTES,
  PHONE_PACE_FRAMES,
  PHONE_PENDING_MAX,
  PHONE_RETRY_MS,
  PHONE_TOO_MANY_RETRY_MS,
  PHONE_TRUST_TIMEOUT_MS,
  PhoneRelay,
  newPhoneSeatKey,
} from '../src/remote/phone-relay';

/**
 * The phone's relay client (ADR-017 "The phone's client", RELAY step 77d1) over a fake relay: fake
 * sockets the test plays the relay's side of, fake timers, and a TV played by hand from
 * `@lablo/crypto`'s real session. test/phone-relay-tv.test.ts runs it beside the TV's real client, and
 * test/phone-relay.relay.test.ts against `wrangler dev`.
 */

const BASE = 'http://127.0.0.1:8790';
const ROOM = 'R'.repeat(21) + 'A';
const SEAT = 'S'.repeat(21) + 'A';
const EXP = 1_800_000_000_000;
const T: BoxKeyPair = boxKeyPairFromSecretKey(new Uint8Array(32).fill(5));
const KEY = toBase64Url(T.publicKey);
const JOIN: PhoneJoin = { base: BASE, room: ROOM, key: KEY, seat: SEAT, lang: 'ar' };
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

class FakeTimers implements PhoneTimers {
  private time = 1_000_000;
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
  /** How long until each timer set now runs. */
  waits(): number[] {
    return this.due.map((d) => d.at - this.time).sort((a, b) => a - b);
  }
  /** Moves the clock without running any timer (a page that slept); the next `advance` runs the overdue ones then. */
  jump(ms: number): void {
    this.time += ms;
  }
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

class FakeSocket implements PhoneSocket {
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: Uint8Array[] = [];
  /** The text frames sent (the heartbeat's pings), apart from `sent`. */
  readonly texts: string[] = [];
  readonly closes: (number | undefined)[] = [];
  /** `autoPong`: the relay's runtime answers each ping at once (step 78b2); without it the test answers with `pong()`. */
  constructor(
    readonly url: string,
    public autoPong = true,
  ) {}
  send(data: Uint8Array | string): void {
    if (typeof data === 'string') {
      this.texts.push(data);
      if (this.autoPong && data === RELAY_PING) this.pong();
      return;
    }
    this.sent.push(new Uint8Array(data));
  }
  close(code?: number): void {
    this.closes.push(code);
  }
  open(): void {
    this.onopen?.({});
  }
  notice(peer: boolean, exp = EXP): void {
    this.onmessage?.({ data: JSON.stringify({ t: 'state', peer, exp }) });
  }
  frame(bytes: Uint8Array): void {
    this.onmessage?.({ data: bytes.slice().buffer });
  }
  pong(): void {
    this.onmessage?.({ data: RELAY_PONG });
  }
  drop(code: number): void {
    this.onclose?.({ code });
  }
  get detached(): boolean {
    return this.onopen === null && this.onmessage === null && this.onclose === null && this.onerror === null;
  }
}

type Event = { [K in keyof PhoneRelayEvents]: { name: K; value: PhoneRelayEvents[K] } }[keyof PhoneRelayEvents];

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/** `autoPong`: the fake relay answers the pings. */
function setup(autoPong = true) {
  const timers = new FakeTimers();
  const sockets: FakeSocket[] = [];
  const events: Event[] = [];
  const phone = new PhoneRelay({
    timers,
    socket: (url) => {
      const socket = new FakeSocket(url, autoPong);
      sockets.push(socket);
      return socket;
    },
    emit: (name, value) => events.push({ name, value } as Event),
  });
  const socket = (): FakeSocket => sockets[sockets.length - 1]!;
  const named = <K extends keyof PhoneRelayEvents>(name: K): PhoneRelayEvents[K][] => events.filter((e) => e.name === name).map((e) => e.value as PhoneRelayEvents[K]);
  return { phone, timers, sockets, socket, events, named };
}

/** The TV, played by hand: its room key T, the session it accepts, and what it reads. */
class Tv {
  session: RelayTvSession | null = null;
  private readonly seen = new Map<FakeSocket, number>();

  constructor(private readonly keys: BoxKeyPair = T) {}

  /** Accepts the phone's last frame (its open) with `hello` inside; returns false when it isn't an open. */
  accept(socket: FakeSocket, hello: unknown = { k: 'hello', v: 1, lang: 'en' }): boolean {
    const open = socket.sent[socket.sent.length - 1];
    if (open === undefined) return false;
    const accepted = acceptRelaySession(this.keys, open, utf8(typeof hello === 'string' ? hello : JSON.stringify(hello)));
    if (accepted === null) return false;
    this.session = accepted.session;
    this.seen.set(socket, socket.sent.length);
    socket.frame(accepted.frame);
    return true;
  }

  /** The phone's bodies sent on `socket` since the last read. */
  read(socket: FakeSocket): (RelayPhoneBody | null)[] {
    const from = this.seen.get(socket) ?? 0;
    this.seen.set(socket, socket.sent.length);
    return socket.sent.slice(from).map((frame) => {
      const body = this.session!.open(frame);
      return body === null ? null : readPhoneBody(decode(body));
    });
  }

  send(socket: FakeSocket, body: unknown): void {
    socket.frame(this.session!.seal(utf8(typeof body === 'string' ? body : JSON.stringify(body))));
  }
}

/** Joined, seated with the TV there, the handshake done and taken: the phone, its socket and the TV. */
function taken(autoPong = true) {
  const s = setup(autoPong);
  s.phone.join(JOIN);
  s.socket().open();
  s.socket().notice(true);
  const tv = new Tv();
  expect(tv.accept(s.socket())).toBe(true);
  const [hello] = tv.read(s.socket());
  expect(hello?.k).toBe('hello');
  tv.send(s.socket(), { k: 'ack', re: (hello as { n: number }).n });
  expect(s.named('taken')).toHaveLength(1);
  return { ...s, tv };
}

/** Settles the microtasks a request's promise needs. */
async function settled<T>(promise: Promise<T>): Promise<T | 'waiting'> {
  return Promise.race([promise, new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 0))]);
}

describe('newPhoneSeatKey', () => {
  it('is 16 random bytes in base64url', () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 13);
    expect(newPhoneSeatKey(() => bytes)).toBe(toBase64Url(bytes));
    expect(newPhoneSeatKey()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newPhoneSeatKey()).not.toBe(newPhoneSeatKey());
  });
});

describe('PhoneRelay.join', () => {
  it('takes the phone seat of the room with its seat key: http to ws, https to wss', () => {
    const s = setup();
    s.phone.join(JOIN);
    expect(s.socket().url).toBe(`ws://127.0.0.1:8790/v1/rooms/${ROOM}/phone?key=${SEAT}`);
    expect(s.socket().binaryType).toBe('arraybuffer');
    s.phone.join({ ...JOIN, base: 'https://relay.example' });
    expect(s.socket().url).toBe(`wss://relay.example/v1/rooms/${ROOM}/phone?key=${SEAT}`);
  });

  it('refuses what a QR or a page could get wrong, before any socket', () => {
    const s = setup();
    const bad: Partial<PhoneJoin>[] = [
      { base: 'ftp://relay.example' },
      { base: 'xhttps://relay.example' },
      { base: 'https://relay.example/' },
      { base: 'https://relay.example/v1' },
      { base: 'relay.example' },
      { room: 'R'.repeat(21) },
      { room: `${'R'.repeat(21)}=` },
      { room: '' },
      { key: KEY.slice(1) },
      { key: `${KEY.slice(0, -1)}!` },
      { key: toBase64Url(new Uint8Array(16)) },
      // The same 32 bytes, its last character's unused bits set: not the TV's own text.
      { key: KEY.slice(0, -1) + B64[B64.indexOf(KEY.slice(-1)) | 1] },
      { seat: 'S'.repeat(21) },
      { seat: KEY },
      { lang: 'ara' },
      { lang: 'AR' },
      { lang: '' },
    ];
    for (const change of bad) expect(() => s.phone.join({ ...JOIN, ...change }), JSON.stringify(change)).toThrow(RangeError);
    expect(s.sockets).toHaveLength(0);
  });

  it("refuses a TV key of low order (the session can't start), leaving the room before it as it was", () => {
    const s = setup();
    expect(() => s.phone.join({ ...JOIN, key: toBase64Url(new Uint8Array(32)) })).toThrow(RangeError);
    expect(s.sockets).toHaveLength(0);
    s.phone.join(JOIN);
    s.socket().open();
    expect(() => s.phone.join({ ...JOIN, key: toBase64Url(new Uint8Array(32)) })).toThrow(RangeError);
    expect(s.sockets).toHaveLength(1);
    expect(s.socket().closes).toEqual([]);
    s.socket().notice(true);
    expect(s.socket().sent).toHaveLength(1);
  });

  it('ends the room before it: its socket closed with 1000 and its handlers off', () => {
    const s = setup();
    s.phone.join(JOIN);
    const first = s.socket();
    first.open();
    first.notice(true);
    s.phone.join({ ...JOIN, room: 'Q'.repeat(21) + 'A' });
    expect(first.closes).toEqual([1000]);
    expect(first.detached).toBe(true);
    expect(s.sockets).toHaveLength(2);
    expect(s.events).toEqual([{ name: 'link', value: { connected: true, tv: true } }]);
  });
});

describe('the handshake', () => {
  it('waits for the TV before its open: the relay would drop it', () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(false);
    expect(s.socket().sent).toHaveLength(0);
    expect(s.named('link')).toEqual([{ connected: true, tv: false }]);
    s.socket().notice(true);
    expect(s.named('link')).toEqual([
      { connected: true, tv: false },
      { connected: true, tv: true },
    ]);
    expect(s.socket().sent).toHaveLength(1);
    expect(s.socket().sent[0]!.length).toBe(65);
    expect(s.socket().sent[0]![0]).toBe(1);
  });

  it("opens the TV's accept, sends its hello with the TV's version and the page's language, and shows the six digits", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const tv = new Tv();
    expect(tv.accept(s.socket(), { k: 'hello', v: 1, lang: 'en' })).toBe(true);
    const bodies = tv.read(s.socket());
    expect(bodies).toHaveLength(1);
    const hello = bodies[0] as Extract<RelayPhoneBody, { k: 'hello' }>;
    expect(hello).toMatchObject({ k: 'hello', n: 1, v: 1, lang: 'ar' });
    const sas = tv.session!.confirm(Uint8Array.from(Buffer.from(hello.np, 'base64url')));
    expect(sas).toMatch(/^\d{6}$/);
    // An older TV's hello lists no sound buttons.
    expect(s.named('hello')).toEqual([{ sas, lang: 'en', sound: [] }]);
    expect(s.named('taken')).toEqual([]);
    tv.send(s.socket(), { k: 'ack', re: 1 });
    expect(s.named('taken')).toEqual([{ sas }]);
  });

  it("says the sound buttons the TV takes, in this page's order, and leaves out the ones it doesn't know (step 96x)", () => {
    for (const [offered, sound] of [
      [['mute'], ['mute']],
      [['mute', 'down', 'up'], ['up', 'down', 'mute']],
      [['mute', 'surround'], ['mute']],
      [['surround'], []],
    ] as const) {
      const s = setup();
      s.phone.join(JOIN);
      s.socket().open();
      s.socket().notice(true);
      expect(new Tv().accept(s.socket(), { k: 'hello', v: 1, lang: 'en', sound: offered })).toBe(true);
      expect(s.named('hello').map((hello) => hello.sound)).toEqual([sound]);
    }
  });

  it("ignores an accept that doesn't open under its open (another key's), and takes the TV's after it", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    expect(new Tv(newBoxKeyPair()).accept(s.socket())).toBe(true);
    expect(s.socket().sent).toHaveLength(1);
    expect(s.named('hello')).toEqual([]);
    const tv = new Tv();
    expect(tv.accept(s.socket())).toBe(true);
    expect(tv.read(s.socket())[0]?.k).toBe('hello');
    expect(s.named('hello')).toHaveLength(1);
  });

  it("ignores a second accept once the first opened, and sealed frames before any session", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const stray = startRelaySession(T.publicKey);
    const strayTv = acceptRelaySession(T, stray.frame, utf8('{"k":"hello","v":1,"lang":"en"}'))!;
    s.socket().frame(strayTv.session.seal(utf8('{"k":"ack","re":1}')));
    expect(s.socket().sent).toHaveLength(1);
    const open = s.socket().sent[0]!;
    const tv = new Tv();
    expect(tv.accept(s.socket())).toBe(true);
    const sent = s.socket().sent.length;
    s.socket().frame(acceptRelaySession(T, open, utf8('{"k":"hello","v":1,"lang":"en"}'))!.frame);
    expect(s.socket().sent).toHaveLength(sent);
    expect(s.named('hello')).toHaveLength(1);
  });

  it.each([
    ['a newer version', { k: 'hello', v: 2, lang: 'en' }],
    ['no hello', { k: 'ack', re: 1 }],
    ['a hello without a language', { k: 'hello', v: 1 }],
    ['not JSON', 'hello'],
  ])("ends as 'version' when the TV's hello is %s, closing its socket", (_, hello) => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const tv = new Tv();
    expect(tv.accept(s.socket(), hello)).toBe(true);
    expect(s.socket().sent).toHaveLength(1);
    expect(s.named('ended')).toEqual([{ why: 'version' }]);
    expect(s.socket().closes).toEqual([1000]);
    expect(s.socket().detached).toBe(true);
    expect(s.timers.waits()).toEqual([]);
  });

  it("ends as 'declined' when the TV refuses its hello", async () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const tv = new Tv();
    tv.accept(s.socket());
    tv.read(s.socket());
    tv.send(s.socket(), { k: 'ack', re: 1, why: 'refused' });
    expect(s.named('taken')).toEqual([]);
    expect(s.named('ended')).toEqual([{ why: 'declined' }]);
    expect(s.socket().closes).toEqual([1000]);
    expect(await s.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
  });

  it('ignores the ack of another number, and anything but the ack before it', () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const tv = new Tv();
    tv.accept(s.socket());
    tv.read(s.socket());
    tv.send(s.socket(), { k: 'ack', re: 2 });
    tv.send(s.socket(), { k: 'field', f: 1, input: 'text', label: '', value: 'x', max: 10 });
    tv.send(s.socket(), { k: 'results', re: 1, total: 0, from: 0, rows: [] });
    expect(s.named('taken')).toEqual([]);
    expect(s.named('field')).toEqual([]);
    tv.send(s.socket(), { k: 'ack', re: 1 });
    expect(s.named('taken')).toHaveLength(1);
  });

  it("starts again with a new open when the link goes before it's taken", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    const firstOpen = s.socket().sent[0]!;
    // The TV left before its accept: an accept still on its way is ignored, and the TV back means a new open.
    s.socket().notice(false);
    s.socket().frame(acceptRelaySession(T, firstOpen, utf8('{"k":"hello","v":1,"lang":"en"}'))!.frame);
    expect(s.socket().sent).toHaveLength(1);
    expect(s.named('hello')).toEqual([]);
    s.socket().notice(true);
    const secondOpen = s.socket().sent[1]!;
    expect(secondOpen[0]).toBe(1);
    expect(secondOpen).not.toEqual(firstOpen);
    // An accept of the old open no longer opens.
    const old = acceptRelaySession(T, firstOpen, utf8('{"k":"hello","v":1,"lang":"en"}'))!;
    s.socket().frame(old.frame);
    expect(s.named('hello')).toEqual([]);
    // Its hello went, then its own socket dropped: a new open on the next socket.
    const tv = new Tv();
    tv.accept(s.socket());
    expect(s.named('hello')).toHaveLength(1);
    s.socket().drop(1006);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    s.socket().open();
    s.socket().notice(true);
    expect(s.socket().sent).toHaveLength(1);
    expect(s.socket().sent[0]![0]).toBe(1);
    // A second notice that the TV is there (it connected again) while opening: one more open.
    s.socket().notice(true);
    expect(s.socket().sent).toHaveLength(2);
    expect(s.socket().sent[1]![0]).toBe(1);
  });
});

describe('requests', () => {
  it("are 'offline' before the session is taken, sending nothing", async () => {
    const s = setup();
    expect(await s.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    expect(await s.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
    new Tv().accept(s.socket());
    expect(await s.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
    expect(s.socket().sent).toHaveLength(2);
  });

  it('go numbered, and resolve with their one answer', async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    const text = t.phone.request({ k: 'text', f: 1, text: 'سلام', done: false });
    expect(t.tv.read(t.socket())).toEqual([
      { k: 'key', n: 2, key: 'OK' },
      { k: 'text', n: 3, f: 1, text: 'سلام', done: false },
    ]);
    t.tv.send(t.socket(), { k: 'ack', re: 3, why: 'locked' });
    t.tv.send(t.socket(), { k: 'ack', re: 2 });
    expect(await key).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
    expect(await text).toEqual({ ok: true, answer: { k: 'ack', re: 3, why: 'locked' } });
  });

  it('take a page for a search and a lineup, an ack for either, and drop a mismatched answer', async () => {
    const t = taken();
    const search = t.phone.request({ k: 'search', query: 'news', from: 0 });
    t.tv.read(t.socket());
    t.tv.send(t.socket(), { k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    expect(await settled(search)).toBe('waiting');
    const results: RelayTvBody = { k: 'results', re: 2, total: 1, from: 0, rows: [{ t: 'item', key: 'x:s1:live:1', kind: 'live', name: 'ORB' }] };
    t.tv.send(t.socket(), results);
    expect(await search).toEqual({ ok: true, answer: results });

    const lineup = t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    t.tv.send(t.socket(), { k: 'results', re: 3, total: 0, from: 0, rows: [] });
    expect(await settled(lineup)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'ack', re: 3, why: 'busy' });
    expect(await lineup).toEqual({ ok: true, answer: { k: 'ack', re: 3, why: 'busy' } });

    const key = t.phone.request({ k: 'key', key: 'UP' });
    t.tv.send(t.socket(), { k: 'results', re: 4, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'lineup', re: 4, total: 0, from: 0, rows: [] });
    expect(await settled(key)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'ack', re: 4 });
    expect(await key).toEqual({ ok: true, answer: { k: 'ack', re: 4 } });
  });

  it('take `trusted` only for a trust (step 79a1), and nothing but `trusted` or an ack for one', async () => {
    const t = taken();
    const tvKey = 'A'.repeat(42) + 'E';
    const trusted: RelayTvBody = { k: 'trusted', re: 2, key: tvKey, tv: 'webos', door: 'D'.repeat(21) + 'w' };
    const lineup = t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    t.tv.send(t.socket(), trusted);
    expect(await settled(lineup)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    await lineup;

    const trust = t.phone.request({ k: 'trust', key: tvKey, name: 'iPhone' });
    t.tv.send(t.socket(), { k: 'lineup', re: 3, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'results', re: 3, total: 0, from: 0, rows: [] });
    expect(await settled(trust)).toBe('waiting');
    t.tv.send(t.socket(), { ...trusted, re: 3 });
    expect(await trust).toEqual({ ok: true, answer: { ...trusted, re: 3 } });

    const full = t.phone.request({ k: 'trust', key: tvKey, name: 'iPhone' });
    t.tv.send(t.socket(), { k: 'ack', re: 4, why: 'full' });
    expect(await full).toEqual({ ok: true, answer: { k: 'ack', re: 4, why: 'full' } });
  });

  it("take `prefs` only for a helper's prefs (step 79d2), and nothing but `prefs` or an ack for one; prefs isn't a page", async () => {
    const t = taken();
    const prefs: RelayTvBody = { k: 'prefs', re: 3, lang: 'ar', large: true, subs: null, size: 'm', bg: 'dark', color: 'white' };
    const lineup = t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    // Not a page: it goes while the lineup's page waits.
    const asked = t.phone.request({ k: 'prefs', set: { large: true } });
    expect(t.tv.read(t.socket()).map((body) => body?.k)).toEqual(['lineup', 'prefs']);
    t.tv.send(t.socket(), { ...prefs, re: 2 });
    expect(await settled(lineup)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'lineup', re: 3, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'results', re: 3, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'trusted', re: 3, key: 'A'.repeat(42) + 'E', tv: 'webos', door: 'D'.repeat(21) + 'w' });
    expect(await settled(asked)).toBe('waiting');
    t.tv.send(t.socket(), prefs);
    expect(await asked).toEqual({ ok: true, answer: prefs });
    t.tv.send(t.socket(), { k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    expect(await lineup).toEqual({ ok: true, answer: { k: 'lineup', re: 2, total: 0, from: 0, rows: [] } });

    const refused = t.phone.request({ k: 'prefs' });
    t.tv.send(t.socket(), { k: 'ack', re: 4, why: 'refused' });
    expect(await refused).toEqual({ ok: true, answer: { k: 'ack', re: 4, why: 'refused' } });
  });

  it('match each answer to its own request among several waiting', async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    const search = t.phone.request({ k: 'search', query: 'news', from: 0 });
    const results: RelayTvBody = { k: 'results', re: 3, total: 0, from: 0, rows: [] };
    t.tv.send(t.socket(), results);
    expect(await settled(search)).toEqual({ ok: true, answer: results });
    expect(await settled(key)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'ack', re: 2 });
    expect(await key).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
  });

  it('drop an answer to a number not waiting, and a second answer', async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.tv.send(t.socket(), { k: 'ack', re: 9 });
    expect(await settled(key)).toBe('waiting');
    t.tv.send(t.socket(), { k: 'ack', re: 2 });
    t.tv.send(t.socket(), { k: 'ack', re: 2, why: 'bad' });
    expect(await key).toEqual({ ok: true, answer: { k: 'ack', re: 2 } });
    const next = t.phone.request({ k: 'key', key: 'OK' });
    t.tv.send(t.socket(), { k: 'ack', re: 3 });
    expect(await next).toEqual({ ok: true, answer: { k: 'ack', re: 3 } });
  });

  it("keep one page request in flight: a second is 'busy', sending nothing; keys still go", async () => {
    const t = taken();
    const lineup = t.phone.request({ k: 'lineup', of: { t: 'lists' }, from: 0 });
    expect(await t.phone.request({ k: 'search', query: 'a', from: 0 })).toEqual({ ok: false, why: 'busy' });
    expect(await t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 })).toEqual({ ok: false, why: 'busy' });
    const key = t.phone.request({ k: 'key', key: 'OK' });
    expect(t.tv.read(t.socket()).map((b) => b?.k)).toEqual(['lineup', 'key']);
    t.tv.send(t.socket(), { k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'ack', re: 3 });
    expect((await lineup).ok).toBe(true);
    expect((await key).ok).toBe(true);
    const search = t.phone.request({ k: 'search', query: 'a', from: 0 });
    expect(t.tv.read(t.socket()).map((b) => b?.k)).toEqual(['search']);
    t.tv.send(t.socket(), { k: 'results', re: 4, total: 0, from: 0, rows: [] });
    expect((await search).ok).toBe(true);
  });

  it(`are 'busy' past ${PHONE_PENDING_MAX} unanswered, sending nothing`, async () => {
    const t = taken();
    const waiting: Promise<PhoneOutcome>[] = [];
    for (let i = 0; i < PHONE_PENDING_MAX; i++) waiting.push(t.phone.request({ k: 'key', key: 'OK' }));
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'busy' });
    expect(t.tv.read(t.socket())).toHaveLength(PHONE_PENDING_MAX);
    t.tv.send(t.socket(), { k: 'ack', re: 2 });
    expect((await waiting[0]!).ok).toBe(true);
    const more = t.phone.request({ k: 'key', key: 'OK' });
    expect(t.tv.read(t.socket())).toEqual([{ k: 'key', n: 2 + PHONE_PENDING_MAX, key: 'OK' }]);
    expect(await settled(more)).toBe('waiting');
  });

  it(`time out after ${PHONE_ANSWER_TIMEOUT_MS} ms, and a late answer is dropped`, async () => {
    expect(PHONE_ANSWER_TIMEOUT_MS).toBe(15000);
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.timers.advance(PHONE_ANSWER_TIMEOUT_MS - 1);
    expect(await settled(key)).toBe('waiting');
    t.timers.advance(1);
    expect(await key).toEqual({ ok: false, why: 'timeout' });
    t.tv.send(t.socket(), { k: 'ack', re: 2 });
    // Its slot is free again.
    const page = t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    expect(t.tv.read(t.socket()).map((b) => b?.k)).toEqual(['key', 'lineup']);
    expect(await settled(page)).toBe('waiting');
  });

  it(`give a trust ${PHONE_TRUST_TIMEOUT_MS} ms (step 79a3): the TV's question waits ${RELAY_TRUST_ASK_MS} ms, then its PIN pad and its write`, async () => {
    expect([RELAY_TRUST_ASK_MS, PHONE_TRUST_TIMEOUT_MS]).toEqual([120_000, 180_000]);
    const t = taken();
    const tvKey = 'A'.repeat(42) + 'E';
    const trust = t.phone.request({ k: 'trust', key: tvKey, name: 'iPhone' });
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.timers.advance(PHONE_ANSWER_TIMEOUT_MS);
    // The other requests keep their own wait.
    expect(await key).toEqual({ ok: false, why: 'timeout' });
    t.timers.advance(PHONE_TRUST_TIMEOUT_MS - PHONE_ANSWER_TIMEOUT_MS - 1);
    expect(await settled(trust)).toBe('waiting');
    t.timers.advance(1);
    expect(await trust).toEqual({ ok: false, why: 'timeout' });
    // A trust answered in time.
    const again = t.phone.request({ k: 'trust', key: tvKey, name: 'iPhone' });
    t.timers.advance(PHONE_TRUST_TIMEOUT_MS - 1);
    t.tv.send(t.socket(), { k: 'trusted', re: 4, key: tvKey, tv: 'tizen', door: 'E'.repeat(21) + 'A' });
    expect(await again).toEqual({ ok: true, answer: { k: 'trusted', re: 4, key: tvKey, tv: 'tizen', door: 'E'.repeat(21) + 'A' } });
  });

  it(`give an add ${PHONE_ADD_TIMEOUT_MS} ms (step 79d3): its one answer comes once somebody at the TV answered and the source is loaded; \`added\` answers only an add`, async () => {
    // The TV's question's five minutes, then the load's.
    expect([RELAY_ADD_ASK_MS, PHONE_ADD_TIMEOUT_MS]).toEqual([300_000, 600_000]);
    const t = taken();
    const payload = { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' } } as const;
    const add = t.phone.request({ k: 'add', payload });
    const key = t.phone.request({ k: 'key', key: 'OK' });
    // Not a page: a lineup goes beside it.
    const page = t.phone.request({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    expect(t.tv.read(t.socket()).map((b) => b?.k)).toEqual(['add', 'key', 'lineup']);
    // An `added` for another kind of request is dropped.
    t.tv.send(t.socket(), { k: 'added', re: 3, status: 'ok' });
    t.timers.advance(PHONE_ANSWER_TIMEOUT_MS);
    expect([await key, await page]).toEqual([
      { ok: false, why: 'timeout' },
      { ok: false, why: 'timeout' },
    ]);
    t.timers.advance(PHONE_ADD_TIMEOUT_MS - PHONE_ANSWER_TIMEOUT_MS - 1);
    expect(await settled(add)).toBe('waiting');
    t.timers.advance(1);
    expect(await add).toEqual({ ok: false, why: 'timeout' });
    // One answered in time; a lineup's answer is no answer to it.
    const again = t.phone.request({ k: 'add', payload });
    t.timers.advance(PHONE_ADD_TIMEOUT_MS - 1);
    t.tv.send(t.socket(), { k: 'lineup', re: 5, total: 0, from: 0, rows: [] });
    t.tv.send(t.socket(), { k: 'added', re: 5, status: 'auth_failed' });
    expect(await again).toEqual({ ok: true, answer: { k: 'added', re: 5, status: 'auth_failed' } });
  });

  it("refuse a body that isn't a phone request", () => {
    const t = taken();
    expect(() => t.phone.request({ k: 'key', key: 'NOPE' } as never)).toThrow(RangeError);
    expect(() => t.phone.request({ k: 'search', query: 'x'.repeat(101), from: 0 })).toThrow(RangeError);
    expect(() => t.phone.request({ k: 'hello', v: 1, lang: 'en', np: KEY } as never)).toThrow(RangeError);
    expect(() => t.phone.request({ k: 'bye' } as never)).toThrow(RangeError);
    expect(t.tv.read(t.socket())).toEqual([]);
  });
});

describe("the TV's unasked bodies", () => {
  it('pass the focused field on', () => {
    const t = taken();
    t.tv.send(t.socket(), { k: 'field', f: 7, input: 'password', label: 'Password', value: '', max: 64 });
    expect(t.named('field')).toEqual([{ f: 7, input: 'password', label: 'Password', value: '', max: 64 }]);
  });

  it("end on the TV's bye: waiting requests ended, the socket closed, the keys forgotten", async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.tv.send(t.socket(), { k: 'bye' });
    expect(await key).toEqual({ ok: false, why: 'ended' });
    expect(t.named('ended')).toEqual([{ why: 'bye' }]);
    expect(t.socket().closes).toEqual([1000]);
    expect(t.socket().detached).toBe(true);
    expect(t.timers.waits()).toEqual([]);
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
  });

  it('ignore what is unreadable or sealed for another session', () => {
    const t = taken();
    t.tv.send(t.socket(), 'not json');
    t.tv.send(t.socket(), { k: 'field', f: 1, input: 'nope', label: '', value: '', max: 1 });
    const other = new Tv();
    const start = startRelaySession(T.publicKey);
    other.session = acceptRelaySession(T, start.frame, utf8('{}'))!.session;
    other.send(t.socket(), { k: 'bye' });
    t.socket().onmessage?.({ data: new Uint8Array([3, 1, 2]) });
    t.socket().onmessage?.({ data: 'not a notice' });
    // A body that isn't UTF-8 (a byte that can't start a character, inside a string).
    const notUtf8 = Uint8Array.from([...utf8('{"k":"field","f":1,"input":"text","label":"","value":"'), 0xff, ...utf8('","max":10}')]);
    t.socket().frame(t.tv.session!.seal(notUtf8));
    expect(t.named('ended')).toEqual([]);
    expect(t.named('field')).toEqual([]);
  });
});

describe('pacing', () => {
  it(`sends ${PHONE_PACE_FRAMES.capacity} frames at once, then ${PHONE_PACE_FRAMES.perSecond} a second, in order`, async () => {
    const t = taken();
    // The open and the hello were two of them.
    const before = t.socket().sent.length;
    expect(before).toBe(2);
    const queued = 5;
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity - before + queued; i++) {
      void t.phone.request({ k: 'key', key: 'OK' });
      for (const body of t.tv.read(t.socket())) t.tv.send(t.socket(), { k: 'ack', re: (body as { n: number }).n });
    }
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
    expect(t.timers.waits()).toContain(Math.ceil(1000 / PHONE_PACE_FRAMES.perSecond));
    t.timers.advance(Math.ceil(1000 / PHONE_PACE_FRAMES.perSecond) - 1);
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
    t.timers.advance(1);
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity + 1);
    t.timers.advance(1000);
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity + queued);
    // The hello was 1, the keys from 2.
    const first = PHONE_PACE_FRAMES.capacity - before + 2;
    expect(t.tv.read(t.socket()).map((b) => (b as { n: number }).n)).toEqual(Array.from({ length: queued }, (_, i) => first + i));
  });

  it(`sends ${PHONE_PACE_BYTES.capacity} bytes at once, then ${PHONE_PACE_BYTES.perSecond} a second`, async () => {
    const t = taken();
    // A text of 2,048 control characters: each is 6 bytes of JSON, so the bytes run out before the frames.
    const text = String.fromCharCode(1).repeat(2048);
    const total = (): number => t.socket().sent.reduce((sum, frame) => sum + frame.length, 0);
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity - 2; i++) {
      void t.phone.request({ k: 'text', f: 1, text, done: false });
      for (const body of t.tv.read(t.socket())) t.tv.send(t.socket(), { k: 'ack', re: (body as { n: number }).n });
    }
    const sent = t.socket().sent.length;
    expect(sent).toBeLessThan(PHONE_PACE_FRAMES.capacity - 10);
    const last = t.socket().sent[sent - 1]!.length;
    expect(last).toBeGreaterThan(12288);
    const left = PHONE_PACE_BYTES.capacity - total();
    expect(left).toBeGreaterThanOrEqual(0);
    // The next frame (as long as the last: its number has as many digits) doesn't fit.
    expect(left).toBeLessThan(last);
    const wait = Math.ceil(((last - left) * 1000) / PHONE_PACE_BYTES.perSecond);
    expect(t.timers.waits()).toContain(wait);
    t.timers.advance(wait - 1);
    expect(t.socket().sent).toHaveLength(sent);
    t.timers.advance(1);
    expect(t.socket().sent).toHaveLength(sent + 1);
  });

  it('drops the frames still waiting when the link goes: their requests are lost', async () => {
    const t = taken();
    const answers: Promise<PhoneOutcome>[] = [];
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity + 3; i++) {
      answers.push(t.phone.request({ k: 'key', key: 'OK' }));
      for (const body of t.tv.read(t.socket())) t.tv.send(t.socket(), { k: 'ack', re: (body as { n: number }).n });
    }
    const old = t.socket();
    expect(old.sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
    old.drop(1006);
    expect(await answers[answers.length - 1]!).toEqual({ ok: false, why: 'lost' });
    t.timers.advance(PHONE_RETRY_MS[0]!);
    t.socket().open();
    t.socket().notice(true);
    t.timers.advance(10000);
    expect(t.socket().sent).toEqual([]);
    expect(old.sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
  });

  it('drops the frames still waiting when the TV goes: their requests are lost', async () => {
    const t = taken();
    const answers: Promise<PhoneOutcome>[] = [];
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity + 3; i++) {
      answers.push(t.phone.request({ k: 'key', key: 'OK' }));
      for (const body of t.tv.read(t.socket())) t.tv.send(t.socket(), { k: 'ack', re: (body as { n: number }).n });
    }
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
    t.socket().notice(false);
    expect(await answers[answers.length - 1]!).toEqual({ ok: false, why: 'lost' });
    t.timers.advance(10000);
    expect(t.socket().sent).toHaveLength(PHONE_PACE_FRAMES.capacity);
  });
});

describe('the link', () => {
  it("keeps a taken session across its own reconnect: waiting requests lost, the next ones sealed on, no new open", async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.tv.read(t.socket());
    t.socket().drop(1006);
    expect(await key).toEqual({ ok: false, why: 'lost' });
    expect(t.named('link')).toEqual([
      { connected: true, tv: true },
      { connected: false, tv: false },
    ]);
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
    expect(t.timers.waits()).toEqual([PHONE_RETRY_MS[0]]);
    t.timers.advance(PHONE_RETRY_MS[0]!);
    expect(t.sockets).toHaveLength(2);
    expect(t.socket().url).toBe(t.sockets[0]!.url);
    t.socket().open();
    t.socket().notice(true);
    expect(t.socket().sent).toEqual([]);
    const next = t.phone.request({ k: 'key', key: 'DOWN' });
    expect(t.tv.read(t.socket())).toEqual([{ k: 'key', n: 3, key: 'DOWN' }]);
    t.tv.send(t.socket(), { k: 'ack', re: 3 });
    expect(await next).toEqual({ ok: true, answer: { k: 'ack', re: 3 } });
    expect(t.named('hello')).toHaveLength(1);
  });

  it("keeps a taken session while the TV is away: requests lost, then 'offline' until it's back", async () => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.socket().notice(false);
    expect(await key).toEqual({ ok: false, why: 'lost' });
    expect(t.named('link').at(-1)).toEqual({ connected: true, tv: false });
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
    t.socket().notice(true);
    const next = t.phone.request({ k: 'key', key: 'LEFT' });
    expect(t.tv.read(t.socket()).map((b) => b?.k)).toEqual(['key', 'key']);
    t.tv.send(t.socket(), { k: 'ack', re: 3 });
    expect((await next).ok).toBe(true);
    expect(t.named('hello')).toHaveLength(1);
  });

  it('waits 1, 2, 4, 8, 16, then 30 s between tries, from 1 s again once seated, and 60 s after 4429', () => {
    const s = setup();
    s.phone.join(JOIN);
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      s.socket().drop(i === 7 ? RELAY_CLOSE.tooMany : 1006);
      waits.push(s.timers.waits()[0]!);
      s.timers.advance(s.timers.waits()[0]!);
    }
    expect(waits).toEqual([...PHONE_RETRY_MS, PHONE_RETRY_MS[PHONE_RETRY_MS.length - 1], PHONE_TOO_MANY_RETRY_MS]);
    expect(PHONE_RETRY_MS).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
    expect(PHONE_TOO_MANY_RETRY_MS).toBe(60000);
    s.socket().open();
    s.socket().notice(true);
    s.socket().drop(1006);
    expect(s.timers.waits()).toEqual([PHONE_RETRY_MS[0]]);
  });

  it(`drops a socket that hasn't opened in ${PHONE_CONNECT_TIMEOUT_MS} ms, and tries again`, () => {
    const s = setup();
    s.phone.join(JOIN);
    expect(PHONE_CONNECT_TIMEOUT_MS).toBe(10000);
    s.timers.advance(PHONE_CONNECT_TIMEOUT_MS - 1);
    expect(s.socket().closes).toEqual([]);
    s.timers.advance(1);
    expect(s.sockets[0]!.closes).toEqual([1000]);
    expect(s.sockets[0]!.detached).toBe(true);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    expect(s.sockets).toHaveLength(2);
    // An opened socket's timer is off.
    s.socket().open();
    s.timers.advance(PHONE_CONNECT_TIMEOUT_MS);
    expect(s.sockets).toHaveLength(2);
    expect(s.socket().closes).toEqual([]);
  });

  it('tries again after a 4008, and after any code that ends nothing', () => {
    for (const code of [RELAY_CLOSE.tooFast, 1000, 1001, 1006, 1011]) {
      const s = setup();
      s.phone.join(JOIN);
      s.socket().open();
      s.socket().drop(code);
      expect(s.named('ended'), String(code)).toEqual([]);
      expect(s.timers.waits(), String(code)).toEqual([PHONE_RETRY_MS[0]]);
    }
  });

  it.each([
    [RELAY_CLOSE.ended, 'time'],
    [RELAY_CLOSE.noRoom, 'gone'],
    [RELAY_CLOSE.seatTaken, 'taken'],
    [RELAY_CLOSE.replaced, 'replaced'],
    [RELAY_CLOSE.badRequest, 'refused'],
    [RELAY_CLOSE.unsupported, 'refused'],
    [RELAY_CLOSE.tooBig, 'refused'],
  ])('ends on %i as %s: no retry, the requests ended', async (code, why) => {
    const t = taken();
    const key = t.phone.request({ k: 'key', key: 'OK' });
    t.socket().drop(code);
    expect(t.named('ended')).toEqual([{ why }]);
    expect(await key).toEqual({ ok: false, why: 'ended' });
    expect(t.timers.waits()).toEqual([]);
    expect(t.socket().detached).toBe(true);
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
  });

  it("reads a retry refused with 4404 soon after it held the seat as the room's time (an old browser's 1006 for 4000)", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    s.timers.advance(5000);
    s.socket().drop(1006);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });

  it(`reads it as gone ${RELAY_ROOM_IDLE_MS} ms after, on a held socket, and on the first try`, () => {
    /** Held, lost with 1006, then the retry's socket opens (the relay accepts the upgrade) and is refused `afterMs` after the loss. */
    const refusedAfter = (afterMs: number) => {
      const s = setup();
      s.phone.join(JOIN);
      s.socket().open();
      s.socket().notice(true);
      s.socket().drop(1006);
      s.timers.advance(PHONE_RETRY_MS[0]!);
      s.socket().open();
      s.timers.advance(afterMs - PHONE_RETRY_MS[0]!);
      s.socket().drop(RELAY_CLOSE.noRoom);
      return s.named('ended');
    };
    expect(refusedAfter(RELAY_ROOM_IDLE_MS - 1)).toEqual([{ why: 'time' }]);
    expect(refusedAfter(RELAY_ROOM_IDLE_MS)).toEqual([{ why: 'gone' }]);

    const held = setup();
    held.phone.join(JOIN);
    held.socket().open();
    held.socket().notice(true);
    held.socket().drop(RELAY_CLOSE.noRoom);
    expect(held.named('ended')).toEqual([{ why: 'gone' }]);

    const first = setup();
    first.phone.join(JOIN);
    first.socket().drop(RELAY_CLOSE.noRoom);
    expect(first.named('ended')).toEqual([{ why: 'gone' }]);
  });

  it('counts from the last time it held the seat', () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    s.socket().drop(1006);
    const firstLoss = s.timers.now();
    s.timers.advance(PHONE_RETRY_MS[0]!);
    s.socket().open();
    s.socket().notice(true);
    s.timers.advance(RELAY_ROOM_IDLE_MS / 2);
    s.socket().drop(1006);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    s.socket().open();
    s.timers.advance(firstLoss + RELAY_ROOM_IDLE_MS - s.timers.now());
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });

  it("reads only a 4404 that way: a retry's other codes keep their meaning", () => {
    const lostThen = (code: number) => {
      const s = setup();
      s.phone.join(JOIN);
      s.socket().open();
      s.socket().notice(true);
      s.socket().drop(1006);
      s.timers.advance(PHONE_RETRY_MS[0]!);
      s.socket().drop(code);
      return s;
    };
    const retried = lostThen(1006);
    expect(retried.named('ended')).toEqual([]);
    expect(retried.timers.waits()).toEqual([PHONE_RETRY_MS[1]]);
    expect(lostThen(RELAY_CLOSE.seatTaken).named('ended')).toEqual([{ why: 'taken' }]);
  });

  it('starts afresh with a new join: the held time forgotten, the waits from 1 s again', () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    s.socket().drop(1006);
    s.phone.join(JOIN);
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'gone' }]);

    const w = setup();
    w.phone.join(JOIN);
    for (let i = 0; i < 3; i++) {
      w.socket().drop(1006);
      w.timers.advance(w.timers.waits()[0]!);
    }
    w.phone.join(JOIN);
    w.socket().drop(1006);
    expect(w.timers.waits()).toEqual([PHONE_RETRY_MS[0]]);
  });

  it("takes an old socket's handlers off: its events change nothing", () => {
    const s = setup();
    s.phone.join(JOIN);
    const first = s.socket();
    first.open();
    first.drop(1006);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    expect(first.detached).toBe(true);
    first.notice(true);
    expect(s.named('link')).toEqual([]);
  });
});

describe('the heartbeat (step 78b2)', () => {
  it('pings as its socket opens, not before and not on the notice; the next ping goes 30 s after the pong', () => {
    const s = setup(false);
    s.phone.join(JOIN);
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

  it('keeps pinging while the relay answers: one ping every 30 s, the link never dropped', () => {
    const t = taken();
    t.timers.advance(10 * RELAY_PING_MS);
    expect(t.socket().texts).toHaveLength(11);
    expect(t.sockets).toHaveLength(1);
    expect(t.named('link')).toEqual([{ connected: true, tv: true }]);
  });

  it('ignores a pong with no ping out: the next ping keeps its time', () => {
    const s = setup(false);
    s.phone.join(JOIN);
    const ws = s.socket();
    ws.open();
    ws.pong();
    s.timers.advance(10000);
    ws.pong();
    s.timers.advance(RELAY_PING_MS - 10000);
    expect(ws.texts).toHaveLength(2);
  });

  it('drops the socket when a pong is 10 s late and reconnects as for a drop: the session goes on, nothing ends', async () => {
    const t = taken(false);
    const ws = t.socket();
    const waiting = t.phone.request({ k: 'key', key: 'OK' });
    t.timers.advance(RELAY_PONG_TIMEOUT_MS - 1);
    expect(ws.closes).toEqual([]);
    t.timers.advance(1);
    expect(ws.closes).toEqual([1000]);
    expect(ws.detached).toBe(true);
    expect(await settled(waiting)).toEqual({ ok: false, why: 'lost' });
    expect(t.events.slice(-1)).toEqual([{ name: 'link', value: { connected: false, tv: false } }]);
    expect(t.timers.waits()).toEqual([PHONE_RETRY_MS[0]]);
    t.timers.advance(PHONE_RETRY_MS[0]!);
    expect(t.sockets).toHaveLength(2);
    const again = t.socket();
    expect(again.url).toBe(ws.url);
    again.autoPong = true;
    again.open();
    again.notice(true);
    expect(again.texts).toEqual([RELAY_PING]);
    // No new open: the taken session goes on, sealed on with its counters.
    const next = t.phone.request({ k: 'key', key: 'UP' });
    const bodies = t.tv.read(again);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ k: 'key', key: 'UP' });
    t.tv.send(again, { k: 'ack', re: (bodies[0] as { n: number }).n });
    expect(await settled(next)).toMatchObject({ ok: true });
    expect(t.named('ended')).toEqual([]);
  });

  it('drops a socket whose later ping goes unanswered too', () => {
    const t = taken(false);
    const ws = t.socket();
    ws.pong();
    t.timers.advance(RELAY_PING_MS);
    expect(ws.texts).toHaveLength(2);
    t.timers.advance(RELAY_PONG_TIMEOUT_MS);
    expect(ws.closes).toEqual([1000]);
    expect(t.named('link').slice(-1)).toEqual([{ connected: false, tv: false }]);
  });

  it('pings again, not drops, when its pong wait ran 10 s or more late (a page in the background)', () => {
    const t = taken(false);
    const ws = t.socket();
    t.timers.jump(2 * RELAY_PONG_TIMEOUT_MS);
    t.timers.advance(0);
    expect(ws.texts).toEqual([RELAY_PING, RELAY_PING]);
    expect(ws.closes).toEqual([]);
    expect(t.timers.waits()).toEqual([RELAY_PONG_TIMEOUT_MS]);
    ws.pong();
    expect(t.timers.waits()).toEqual([RELAY_PING_MS]);
    expect(t.named('link')).toEqual([{ connected: true, tv: true }]);
  });

  it('drops when its pong wait ran less than 10 s late: the link was quiet, not the page', () => {
    const t = taken(false);
    const ws = t.socket();
    t.timers.jump(2 * RELAY_PONG_TIMEOUT_MS - 1);
    t.timers.advance(0);
    expect(ws.texts).toEqual([RELAY_PING]);
    expect(ws.closes).toEqual([1000]);
  });

  it('sends its ping past frames waiting for the buckets: the relay counts no ping', () => {
    const t = taken();
    const ws = t.socket();
    // Just before the next ping, a burst past the frame bucket (each key answered, as in pacing's test): 5 wait.
    t.timers.advance(RELAY_PING_MS - 100);
    const before = ws.sent.length;
    const queued = 5;
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity + queued; i++) {
      void t.phone.request({ k: 'key', key: 'OK' });
      for (const body of t.tv.read(ws)) t.tv.send(ws, { k: 'ack', re: (body as { n: number }).n });
    }
    expect(ws.sent.length - before).toBe(PHONE_PACE_FRAMES.capacity);
    t.timers.advance(100);
    expect(ws.texts).toEqual([RELAY_PING, RELAY_PING]);
    expect(ws.sent.length - before).toBeLessThan(PHONE_PACE_FRAMES.capacity + queued);
  });

  it('stops with its socket: no ping after a drop, a close, or on the socket a new join replaced', () => {
    const s = setup();
    s.phone.join(JOIN);
    const first = s.socket();
    first.open();
    first.drop(1006);
    expect(s.timers.waits()).toEqual([PHONE_RETRY_MS[0]]);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    const second = s.socket();
    second.open();
    s.phone.join(JOIN);
    const third = s.socket();
    third.open();
    s.phone.close();
    expect(s.timers.waits()).toEqual([]);
    s.timers.advance(5 * RELAY_PING_MS);
    expect([first.texts, second.texts, third.texts]).toEqual([[RELAY_PING], [RELAY_PING], [RELAY_PING]]);
  });

  it("a missed pong is a drop of a held seat: a retry's 4404 soon after reads as the room's time", () => {
    const s = setup(false);
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(false);
    s.timers.advance(RELAY_PONG_TIMEOUT_MS);
    s.timers.advance(PHONE_RETRY_MS[0]!);
    s.socket().open();
    s.socket().drop(RELAY_CLOSE.noRoom);
    expect(s.named('ended')).toEqual([{ why: 'time' }]);
  });
});

describe('close', () => {
  it('says bye on a taken session past the waiting frames, closes with 1000, ends the requests, and says nothing more', async () => {
    const t = taken();
    const answers: Promise<PhoneOutcome>[] = [];
    for (let i = 0; i < PHONE_PACE_FRAMES.capacity + 2; i++) {
      answers.push(t.phone.request({ k: 'key', key: 'OK' }));
      for (const body of t.tv.read(t.socket())) t.tv.send(t.socket(), { k: 'ack', re: (body as { n: number }).n });
    }
    const events = t.events.length;
    t.phone.close();
    expect(t.tv.read(t.socket())).toEqual([{ k: 'bye' }]);
    expect(t.socket().closes).toEqual([1000]);
    expect(t.socket().detached).toBe(true);
    expect(await answers[answers.length - 1]!).toEqual({ ok: false, why: 'ended' });
    expect(t.events.length).toBe(events);
    expect(t.timers.waits()).toEqual([]);
    expect(await t.phone.request({ k: 'key', key: 'OK' })).toEqual({ ok: false, why: 'offline' });
  });

  it("says bye once its hello went, and not before; nothing on a socket that isn't open", () => {
    const s = setup();
    s.phone.join(JOIN);
    s.socket().open();
    s.socket().notice(true);
    s.phone.close();
    expect(s.socket().sent).toHaveLength(1);
    expect(s.socket().closes).toEqual([1000]);

    const h = setup();
    h.phone.join(JOIN);
    h.socket().open();
    h.socket().notice(true);
    const tv = new Tv();
    tv.accept(h.socket());
    tv.read(h.socket());
    h.phone.close();
    expect(tv.read(h.socket())).toEqual([{ k: 'bye' }]);

    const t = taken();
    t.socket().drop(1006);
    const sockets = t.sockets.length;
    t.phone.close();
    expect(t.timers.waits()).toEqual([]);
    t.timers.advance(60000);
    expect(t.sockets).toHaveLength(sockets);

    const r = taken();
    r.socket().drop(1006);
    r.timers.advance(PHONE_RETRY_MS[0]!);
    expect(r.sockets).toHaveLength(2);
    r.phone.close();
    expect(r.socket().sent).toEqual([]);
    expect(r.socket().closes).toEqual([1000]);
  });

  it('says no bye for a handshake the TV left, or one started again', () => {
    const away = setup();
    away.phone.join(JOIN);
    away.socket().open();
    away.socket().notice(true);
    const tv = new Tv();
    tv.accept(away.socket());
    tv.read(away.socket());
    away.socket().notice(false);
    away.phone.close();
    expect(away.socket().sent).toHaveLength(2);

    const again = setup();
    again.phone.join(JOIN);
    again.socket().open();
    again.socket().notice(true);
    const tv2 = new Tv();
    tv2.accept(again.socket());
    tv2.read(again.socket());
    // A second notice with the TV there: the handshake starts again with a new open.
    again.socket().notice(true);
    expect(again.socket().sent).toHaveLength(3);
    again.phone.close();
    expect(again.socket().sent).toHaveLength(3);
  });

  it('forgets the session: a new join of the same room shakes hands again, deaf to the old one', () => {
    const t = taken();
    t.phone.close();
    t.phone.join(JOIN);
    t.socket().open();
    t.tv.send(t.socket(), { k: 'field', f: 1, input: 'text', label: '', value: 'x', max: 10 });
    expect(t.named('field')).toEqual([]);
    t.socket().notice(true);
    expect(t.socket().sent).toHaveLength(1);
    expect(t.socket().sent[0]![0]).toBe(1);
  });

  it('closes a socket still connecting, and a second close does nothing', () => {
    const s = setup();
    s.phone.join(JOIN);
    s.phone.close();
    s.phone.close();
    expect(s.socket().closes).toEqual([1000]);
    expect(s.timers.waits()).toEqual([]);
  });
});

describe("a helper's join (step 79c1)", () => {
  /** The phone's helper key pair for this TV, as its store keeps it (79a3's record). */
  const H: BoxKeyPair = boxKeyPairFromSecretKey(new Uint8Array(32).fill(9));
  const HELPER = { secretKey: toBase64Url(H.secretKey), publicKey: toBase64Url(H.publicKey) };

  /** Joined as a helper, seated with the TV there: the phone's hello as the TV reads it. */
  function helloOf(join: PhoneJoin) {
    const s = setup();
    s.phone.join(join);
    s.socket().open();
    s.socket().notice(true);
    const tv = new Tv();
    expect(tv.accept(s.socket())).toBe(true);
    const [hello] = tv.read(s.socket());
    return { ...s, tv, hello: hello as Extract<RelayPhoneBody, { k: 'hello' }> };
  }

  it("says its helper key in the hello, with a proof the TV checks against T over this session's handshake", () => {
    const { tv, hello } = helloOf({ ...JOIN, helper: HELPER });
    expect(hello).toMatchObject({ k: 'hello', n: 1, v: 1, lang: 'ar' });
    expect(hello.helper?.key).toBe(HELPER.publicKey);
    const proof = Uint8Array.from(Buffer.from(hello.helper!.proof, 'base64url'));
    expect(tv.session!.checkHelper(H.publicKey, proof)).toBe(true);
    // Not another phone's key, and not another session's proof.
    expect(tv.session!.checkHelper(newBoxKeyPair().publicKey, proof)).toBe(false);
    const again = helloOf({ ...JOIN, helper: HELPER });
    expect(again.hello.helper!.proof).not.toBe(hello.helper!.proof);
    expect(again.tv.session!.checkHelper(H.publicKey, proof)).toBe(false);
  });

  it('proves it again on each new handshake (the TV went and came back before the take)', () => {
    const s = helloOf({ ...JOIN, helper: HELPER });
    s.socket().notice(false);
    s.socket().notice(true);
    const tv = new Tv();
    expect(tv.accept(s.socket())).toBe(true);
    const [hello] = tv.read(s.socket()) as Extract<RelayPhoneBody, { k: 'hello' }>[];
    expect(hello!.helper?.key).toBe(HELPER.publicKey);
    expect(tv.session!.checkHelper(H.publicKey, Uint8Array.from(Buffer.from(hello!.helper!.proof, 'base64url')))).toBe(true);
  });

  it("says no helper on a QR's join", () => {
    const { hello } = helloOf(JOIN);
    expect('helper' in hello).toBe(false);
  });

  it("refuses a helper whose keys aren't 32 bytes each or aren't one pair, before any socket", () => {
    const s = setup();
    const other = newBoxKeyPair();
    for (const helper of [
      { ...HELPER, secretKey: HELPER.secretKey.slice(1) },
      { ...HELPER, publicKey: HELPER.publicKey.slice(1) },
      { ...HELPER, secretKey: toBase64Url(new Uint8Array(16)) },
      { ...HELPER, publicKey: `${HELPER.publicKey.slice(0, -1)}!` },
      { ...HELPER, publicKey: toBase64Url(other.publicKey) },
      { secretKey: toBase64Url(other.secretKey), publicKey: HELPER.publicKey },
    ]) {
      expect(() => s.phone.join({ ...JOIN, helper }), JSON.stringify(helper)).toThrow(RangeError);
    }
    expect(s.sockets).toHaveLength(0);
  });
});
