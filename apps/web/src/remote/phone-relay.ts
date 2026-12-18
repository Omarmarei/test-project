/**
 * The phone's relay client (ADR-017 "The phone's client", RELAY step 77d1): the other end of the
 * TV's (`packages/data/src/relay-service.ts`). It takes the phone seat of the room the TV's QR
 * names, opens a sealed session with the TV's room key T, and carries the page's requests and the
 * TV's answers. The `/r` page (step 77d2) drives it; the socket comes in as a function, so this
 * file holds no `WebSocket` and runs the same in a browser, in Node and over fakes.
 *
 * - `join({base, room, key, seat, lang})`: the relay's origin, the room and T from the QR, the
 *   phone's seat key (the page keeps one per room), the page's language. The phone seat:
 *   `ws(s)://…/v1/rooms/<room>/phone?key=<seat key>`. A second `join` ends the one before.
 * - **The handshake** waits for the relay's notice that the TV holds its seat (a frame to an empty
 *   seat is dropped). The open goes; the TV's accept must open under it (another one is ignored);
 *   the TV's hello must speak a version this page knows. The phone's hello carries that version,
 *   the page's language and the reveal; `hello` gives the page the six digits. The TV's ack of it
 *   is `taken`; its refusal ends the session (`declined`).
 * - **Requests:** `request(body)` numbers and seals a body and resolves with the TV's one answer, or
 *   a local failure: `busy` (a second page request, or `PHONE_PENDING_MAX` unanswered: the TV's
 *   limits, so nothing is sent), `offline` (no taken session, or the link or the TV is away),
 *   `lost` (the link or the TV went away before the answer: never resent, a key could press
 *   twice), `timeout` (`PHONE_ANSWER_TIMEOUT_MS`; a `trust` waits `PHONE_TRUST_TIMEOUT_MS`, step
 *   79a3, an `add` `PHONE_ADD_TIMEOUT_MS`, 79d3), `ended`. An answer of the wrong kind, or to a number not waiting, is dropped.
 * - **Pacing:** the TV's margins under the relay's buckets; frames wait in order. A new socket
 *   starts full; frames still waiting when the link goes are dropped.
 * - **Reconnecting:** the TV's waits, the same room and seat key. A taken session goes on across
 *   either side's reconnect (the TV's client keeps its session too); a handshake not yet taken
 *   starts again with a new open. The relay's refusals end the room (`ended`); a retry refused with
 *   4404 soon after the seat was held means the room's time (an old browser reports the room's 4000
 *   as 1006, as Chromium 68 does: step 77c2b). An old socket's handlers come off before it closes.
 * - **The heartbeat** (step 78b2, the TV's): `RELAY_PING` as each socket opens, then `RELAY_PING_MS`
 *   after each pong, past the pacing queue. No pong within `RELAY_PONG_TIMEOUT_MS` drops the socket
 *   and reconnects as for a drop; a pong wait whose timer ran that long late (a page in the
 *   background, its timers held back) pings again instead.
 * - `close()`: a sealed `bye` once the phone's hello went, the socket closed with 1000, every key
 *   forgotten; says nothing more.
 *
 * Events and results never hold a key or a frame.
 */
import type { RelayPhoneSession, RelayPhoneStart } from '@lablo/crypto';
import { boxKeyPairFromSecretKey, fromBase64Url, randomBytes, relayFrameType, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import type { RelayRate } from '@lablo/protocol/relay';
import {
  RELAY_CLOSE,
  RELAY_PING,
  RELAY_PING_MS,
  RELAY_PONG,
  RELAY_PONG_TIMEOUT_MS,
  RELAY_ROOM_IDLE_MS,
  RELAY_SOCKET_BYTES,
  RELAY_SOCKET_FRAMES,
  relayId,
  relayNoticeSchema,
} from '@lablo/protocol/relay';
import type { RelayPhoneBody, RelaySoundOp, RelayTvBody } from '@lablo/protocol/relay-frames';
import { RELAY_ADD_ASK_MS, RELAY_BODY_VERSION, RELAY_SOUND_OPS, RELAY_TRUST_ASK_MS, readTvBody, relayPhoneBodySchema } from '@lablo/protocol/relay-frames';

/** A margin under one of the relay's buckets: 80% of its burst, 90% of its rate (as the TV's client). */
function paced(rate: RelayRate): RelayRate {
  return { capacity: Math.floor(rate.capacity * 0.8), perSecond: Math.floor(rate.perSecond * 0.9) };
}
/** The frames the phone sends at once, then each second: 80, then 18 (data's `RELAY_PACE_FRAMES`). */
export const PHONE_PACE_FRAMES: RelayRate = paced(RELAY_SOCKET_FRAMES);
/** The bytes likewise (data's `RELAY_PACE_BYTES`). */
export const PHONE_PACE_BYTES: RelayRate = paced(RELAY_SOCKET_BYTES);
/** The waits before each reconnect; the last repeats (data's `RELAY_RETRY_MS`). */
export const PHONE_RETRY_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];
/** The wait after the relay refused too many connections from this address. */
export const PHONE_TOO_MANY_RETRY_MS = 60000;
/** A socket that hasn't opened by then is dropped and tried again. */
export const PHONE_CONNECT_TIMEOUT_MS = 10000;
/** The most requests waiting for the TV's answer: the TV answers `busy` past its own 16. */
export const PHONE_PENDING_MAX = 16;
/** A request with no answer by then fails (`timeout`). */
export const PHONE_ANSWER_TIMEOUT_MS = 15000;
/** A `trust`'s wait (step 79a3): the TV's question's two minutes, then a minute for its PIN pad and its write. */
export const PHONE_TRUST_TIMEOUT_MS = RELAY_TRUST_ASK_MS + 60000;
/**
 * An `add`'s wait (step 79d3): its one answer comes once somebody at the TV said no (or nobody
 * answered in `RELAY_ADD_ASK_MS`), or said yes and the TV has loaded the source. The loader
 * bounds only a panel's login (data's `PANEL_LOGIN_MS`, 10 s), not the catalog's download, so this
 * is what a person waits at a phone: a large playlist on a slow TV in a few minutes, with a margin.
 * Past it the page says to look for the source on the TV later.
 */
export const PHONE_ADD_TIMEOUT_MS = RELAY_ADD_ASK_MS + 300000;

const SEAT_KEY_BYTES = 16;
const TV_KEY_BYTES = 32;
const NORMAL_CLOSE = 1000;
const ORIGIN = /^(https?):\/\/[^/?#\s]+$/i;
const LANG = /^[a-z]{2}$/;
const BYE = '{"k":"bye"}';

/** What the client uses of a WebSocket: the page's own, Node's, or a test's fake. */
export interface PhoneSocket {
  binaryType: BinaryType;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  /** A sealed frame, or the heartbeat's ping. */
  send(data: Uint8Array | string): void;
  close(code?: number): void;
}

/** Timers the tests can drive. */
export interface PhoneTimers {
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const REAL_PHONE_TIMERS: PhoneTimers = {
  now: () => Date.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The room to join: from the QR (`room`, `key` = T), the page (`seat`, `lang`) and the build (`base`). */
export interface PhoneJoin {
  /** The relay's http(s) origin. */
  readonly base: string;
  /** The room id, base64url. */
  readonly room: string;
  /** The TV's room key T, base64url (from the QR, never from a server on this path). */
  readonly key: string;
  /** The phone's seat key for this room, base64url (`newPhoneSeatKey`). */
  readonly seat: string;
  /** The page's language: two letters. */
  readonly lang: string;
  /**
   * A helper's join (step 79c1): this phone's helper key pair for the TV, base64url, from its store
   * (79a3's record). The hello then says the public key with its proof over the session (79b2a), and
   * the TV takes the session at once. A QR's or a typed code's join has none.
   */
  readonly helper?: { readonly secretKey: string; readonly publicKey: string };
}

type WithoutN<T> = T extends unknown ? Omit<T, 'n'> : never;
/** A request the page sends: a phone body but the hello and the bye, without its number. */
export type PhoneRequest = WithoutN<Exclude<RelayPhoneBody, { k: 'hello' } | { k: 'bye' }>>;
/** The TV's answer to one request. */
export type PhoneAnswer = Extract<RelayTvBody, { re: number }>;
/** Why a request has no answer. */
export type PhoneFailure = 'busy' | 'offline' | 'lost' | 'timeout' | 'ended';
export type PhoneOutcome = { readonly ok: true; readonly answer: PhoneAnswer } | { readonly ok: false; readonly why: PhoneFailure };
/** The TV's focused field (step 78c). */
export type PhoneField = Omit<Extract<RelayTvBody, { k: 'field' }>, 'k'>;

/**
 * Why the session is over: the room's time (4000, or the 4404 rule), the room is gone (4404: an old
 * QR), another phone holds the seat (4409), this seat key connected elsewhere (4001), the relay
 * refused us (our bug), the TV said no, the TV said bye, or the TV speaks a newer version.
 */
export type PhoneEndReason = 'time' | 'gone' | 'taken' | 'replaced' | 'refused' | 'declined' | 'bye' | 'version';

/** What the client tells the page, unasked. */
export type PhoneRelayEvents = {
  /** This seat is held (from the relay's notice) or not, and whether the TV holds its seat. */
  link: { readonly connected: boolean; readonly tv: boolean };
  /** The TV's accept opened: the six digits to compare, the TV's language, and the sound buttons it takes (step 96x; none from an older TV). */
  hello: { readonly sas: string; readonly lang: string; readonly sound: readonly RelaySoundOp[] };
  /** The TV took the session: requests may go. */
  taken: { readonly sas: string };
  /** The TV's focused field. */
  field: PhoneField;
  /** The session is over: join again (a new QR, or the same one) for another. */
  ended: { readonly why: PhoneEndReason };
};

export type PhoneRelayEmit = <K extends keyof PhoneRelayEvents>(name: K, value: PhoneRelayEvents[K]) => void;

export interface PhoneRelayOptions {
  readonly socket: (url: string) => PhoneSocket;
  readonly emit: PhoneRelayEmit;
  readonly timers?: PhoneTimers;
}

/** A new seat key: 16 random bytes, base64url. */
export function newPhoneSeatKey(random: (length: number) => Uint8Array = randomBytes): string {
  return toBase64Url(random(SEAT_KEY_BYTES));
}

interface Target {
  readonly url: string;
  readonly tvKey: Uint8Array;
  readonly lang: string;
  /** A helper's secret key and its public key's text (step 79c1), or null. */
  readonly helper: { readonly secretKey: Uint8Array; readonly key: string } | null;
}

/** A helper's keys as the hello needs them: each 32 bytes and one pair, else a RangeError. */
function helperOf(helper: PhoneJoin['helper']): Target['helper'] {
  if (helper === undefined) return null;
  const secretKey = fromBase64Url(helper.secretKey);
  if (secretKey === null || secretKey.length !== TV_KEY_BYTES) throw new RangeError("A helper's secret key is 32 bytes, base64url");
  // A record whose halves don't match would only be refused by the TV: say so here. The public
  // key's text must be the pair's own, so one of any other length or spelling is refused too.
  if (toBase64Url(boxKeyPairFromSecretKey(secretKey).publicKey) !== helper.publicKey) throw new RangeError("The helper's keys aren't one pair");
  return { secretKey, key: helper.publicKey };
}

interface Bucket {
  level: number;
  at: number;
}

/** One socket: its frames waiting to leave and its buckets. */
interface Link {
  readonly ws: PhoneSocket;
  open: boolean;
  readonly queue: Uint8Array[];
  readonly frames: Bucket;
  readonly bytes: Bucket;
  /** The connect time limit, or the wait for tokens. */
  timer: unknown;
  /** The heartbeat's timer: the next ping, or the wait for the pong. */
  beat: unknown;
  /** When the unanswered ping went (on the timers' clock), or null. */
  pingAt: number | null;
}

/** A request waiting for its answer. */
interface Waiting {
  readonly n: number;
  readonly k: PhoneRequest['k'];
  readonly resolve: (outcome: PhoneOutcome) => void;
  readonly timer: unknown;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The end a close code means, or null: try again. */
function endOf(code: number): PhoneEndReason | null {
  if (code === RELAY_CLOSE.ended) return 'time';
  if (code === RELAY_CLOSE.noRoom) return 'gone';
  if (code === RELAY_CLOSE.seatTaken) return 'taken';
  if (code === RELAY_CLOSE.replaced) return 'replaced';
  if (code === RELAY_CLOSE.badRequest || code === RELAY_CLOSE.unsupported || code === RELAY_CLOSE.tooBig) return 'refused';
  return null;
}

/** A search's or a lineup's request: one in flight. */
function isPage(k: PhoneRequest['k']): boolean {
  return k === 'search' || k === 'lineup';
}

/** Whether `answer` is the kind of answer request `k` gets: `results` for a search, `trusted` for a trust (step 79a1), `added` for an add (79d3), `lineup` and `prefs` (step 79d2) for their own, `ack` for any. */
function answers(answer: PhoneAnswer, k: PhoneRequest['k']): boolean {
  if (answer.k === 'ack') return true;
  if (answer.k === 'trusted') return k === 'trust';
  if (answer.k === 'added') return k === 'add';
  return answer.k === 'results' ? k === 'search' : answer.k === k;
}

function refill(bucket: Bucket, rate: RelayRate, now: number): void {
  if (now > bucket.at) {
    bucket.level = Math.min(rate.capacity, bucket.level + ((now - bucket.at) * rate.perSecond) / 1000);
    bucket.at = now;
  }
}

/** Milliseconds until `bucket` holds `amount`. */
function waitFor(bucket: Bucket, rate: RelayRate, amount: number): number {
  return bucket.level >= amount ? 0 : ((amount - bucket.level) * 1000) / rate.perSecond;
}

export class PhoneRelay {
  private readonly timers: PhoneTimers;
  private readonly decoder = new TextDecoder('utf-8', { fatal: true });
  private target: Target | null = null;
  private link: Link | null = null;
  /** `idle`: no open out; `opening`: the open sent; `hello`: the phone's hello sent; `taken`. */
  private phase: 'idle' | 'opening' | 'hello' | 'taken' = 'idle';
  /** The open in flight, whose accept the phone waits for. */
  private start: RelayPhoneStart | null = null;
  /** The first open's start, made by `join` (so a key of low order throws there). */
  private first: RelayPhoneStart | null = null;
  private session: RelayPhoneSession | null = null;
  private sas = '';
  /** The phone hello's request number. */
  private hello = 0;
  /** The last request number. */
  private n = 0;
  private waiting: Waiting[] = [];
  private attempt = 0;
  private retry: unknown = null;
  /** This seat is held (the relay's notice came on this socket). */
  private connected = false;
  /** The TV holds its seat (the last notice's `peer`). */
  private tv = false;
  /** When this room's held seat was last lost (on the timers' clock), or null. */
  private heldAt: number | null = null;

  constructor(private readonly options: PhoneRelayOptions) {
    this.timers = options.timers ?? REAL_PHONE_TIMERS;
  }

  /** Takes the phone seat of a room, ending the one before. Throws a RangeError for anything malformed, or a key of low order. */
  join(join: PhoneJoin): void {
    if (ORIGIN.exec(join.base) === null) throw new RangeError('The relay base must be an http(s) origin');
    if (!relayId.safeParse(join.room).success) throw new RangeError('A room id is 16 bytes, base64url');
    if (!relayId.safeParse(join.seat).success) throw new RangeError('A seat key is 16 bytes, base64url');
    // fromBase64Url reads only the canonical text (no padding, no unused bits set).
    const tvKey = fromBase64Url(join.key);
    if (tvKey === null || tvKey.length !== TV_KEY_BYTES) throw new RangeError("The TV's key is 32 bytes, base64url");
    if (LANG.exec(join.lang) === null) throw new RangeError('The language must be two letters');
    const helper = helperOf(join.helper);
    const first = startRelaySession(tvKey);
    this.close();
    this.first = first;
    // http → ws, https → wss.
    this.target = { url: 'ws' + join.base.slice(4) + '/v1/rooms/' + join.room + '/phone?key=' + join.seat, tvKey, lang: join.lang, helper };
    this.attempt = 0;
    this.connect();
  }

  /** Sends a request on the taken session; resolves with its answer or why there is none. Throws a RangeError for a body that isn't a request. */
  request(body: PhoneRequest): Promise<PhoneOutcome> {
    if (body.k === ('hello' as string) || body.k === ('bye' as string)) throw new RangeError('Not a request');
    const n = this.n + 1;
    const full = { ...body, n };
    if (!relayPhoneBodySchema.safeParse(full).success) throw new RangeError('Not a phone request');
    const session = this.session;
    // The TV's seat is held only on a held seat of this phone's (`lost` clears both).
    if (this.phase !== 'taken' || session === null || !this.tv) return Promise.resolve({ ok: false, why: 'offline' });
    if (this.waiting.length >= PHONE_PENDING_MAX || (isPage(body.k) && this.waiting.some((w) => isPage(w.k)))) return Promise.resolve({ ok: false, why: 'busy' });
    this.n = n;
    return new Promise<PhoneOutcome>((resolve) => {
      const wait = body.k === 'trust' ? PHONE_TRUST_TIMEOUT_MS : body.k === 'add' ? PHONE_ADD_TIMEOUT_MS : PHONE_ANSWER_TIMEOUT_MS;
      const timer = this.timers.set(() => this.settle(n, { ok: false, why: 'timeout' }), wait);
      this.waiting.push({ n, k: body.k, resolve, timer });
      this.send(session.seal(utf8(JSON.stringify(full))));
    });
  }

  /** Ends the session: a bye once the phone's hello went, the socket closed, the keys forgotten. Says nothing more. */
  close(): void {
    const session = this.session;
    const link = this.link;
    // The last frame: past the queue, which closing drops. A session exists once the phone's hello went.
    if (session !== null && link !== null && link.open) link.ws.send(session.seal(utf8(BYE)));
    this.finish();
  }

  private connect(): void {
    const target = this.target!;
    const ws = this.options.socket(target.url);
    ws.binaryType = 'arraybuffer';
    const now = this.timers.now();
    const link: Link = {
      ws,
      open: false,
      queue: [],
      frames: { level: PHONE_PACE_FRAMES.capacity, at: now },
      bytes: { level: PHONE_PACE_BYTES.capacity, at: now },
      timer: null,
      beat: null,
      pingAt: null,
    };
    this.link = link;
    link.timer = this.timers.set(() => {
      link.timer = null;
      this.lost(link, null);
    }, PHONE_CONNECT_TIMEOUT_MS);
    ws.onopen = () => {
      if (this.link !== link) return;
      this.timers.clear(link.timer);
      link.timer = null;
      link.open = true;
      this.ping(link);
    };
    ws.onmessage = (event) => {
      if (this.link === link) this.receive(event.data);
    };
    ws.onclose = (event) => {
      if (this.link === link) this.lost(link, event.code);
    };
    ws.onerror = () => undefined;
  }

  /** Takes the socket's handlers off and closes it, without waiting for its close event. */
  private drop(): void {
    const link = this.link;
    if (link === null) return;
    this.link = null;
    if (link.timer !== null) this.timers.clear(link.timer);
    link.timer = null;
    if (link.beat !== null) this.timers.clear(link.beat);
    link.beat = null;
    link.queue.length = 0;
    const ws = link.ws;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    try {
      ws.close(NORMAL_CLOSE);
    } catch {
      // Closed already.
    }
  }

  /** The socket closed (`code`) or never opened (`null`): end on a refusal, else try again. */
  private lost(link: Link, code: number | null): void {
    if (this.link !== link) return;
    this.drop();
    const held = this.connected;
    if (held) {
      this.connected = false;
      this.tv = false;
      this.heldAt = this.timers.now();
      this.options.emit('link', { connected: false, tv: false });
    }
    let end = code === null ? null : endOf(code);
    // An old browser reports the room's end (4000) as 1006 when the relay doesn't close the
    // connection within 2 s of its close frame (Chromium 68 against local workerd, step 77c2b): the
    // retry finds no room. The relay drops a room only at its time or after RELAY_ROOM_IDLE_MS with
    // no socket, so a room whose seat this phone held less than that ago ended by its time.
    if (end === 'gone' && !held && this.heldAt !== null && this.timers.now() - this.heldAt < RELAY_ROOM_IDLE_MS) end = 'time';
    if (end !== null) {
      this.end(end);
      return;
    }
    this.away();
    const wait = code === RELAY_CLOSE.tooMany ? PHONE_TOO_MANY_RETRY_MS : PHONE_RETRY_MS[Math.min(this.attempt, PHONE_RETRY_MS.length - 1)]!;
    this.attempt++;
    this.retry = this.timers.set(() => {
      this.retry = null;
      if (this.target !== null) this.connect();
    }, wait);
  }

  /** The link or the TV went away: the waiting requests are lost, and a handshake not yet taken starts again. */
  private away(): void {
    if (this.link !== null) this.link.queue.length = 0;
    this.fail('lost');
    if (this.phase !== 'taken') {
      this.phase = 'idle';
      this.start = null;
      this.session = null;
    }
  }

  /** The heartbeat's ping, past the queue; the pong's wait is set first, so a pong at once counts. */
  private ping(link: Link): void {
    link.pingAt = this.timers.now();
    link.beat = this.timers.set(() => {
      link.beat = null;
      if (this.link === link) this.unanswered(link);
    }, RELAY_PONG_TIMEOUT_MS);
    link.ws.send(RELAY_PING);
  }

  /** No pong in time: a dead link, unless the timer itself ran that long late (the page slept): then a new ping. */
  private unanswered(link: Link): void {
    if (this.timers.now() - link.pingAt! >= 2 * RELAY_PONG_TIMEOUT_MS) this.ping(link);
    else this.lost(link, null);
  }

  /** The pong: the next ping in `RELAY_PING_MS`. One with no ping out changes nothing. */
  private pong(link: Link): void {
    if (link.pingAt === null) return;
    link.pingAt = null;
    this.timers.clear(link.beat);
    link.beat = this.timers.set(() => {
      link.beat = null;
      if (this.link === link) this.ping(link);
    }, RELAY_PING_MS);
  }

  private receive(data: unknown): void {
    if (data === RELAY_PONG) {
      this.pong(this.link!);
      return;
    }
    if (typeof data === 'string') {
      const notice = relayNoticeSchema.safeParse(parseJson(data));
      if (!notice.success) return;
      this.attempt = 0;
      this.connected = true;
      this.tv = notice.data.peer;
      this.options.emit('link', { connected: true, tv: this.tv });
      if (!this.tv) this.away();
      else if (this.phase !== 'taken') this.open();
      return;
    }
    if (!(data instanceof ArrayBuffer)) return;
    const frame = new Uint8Array(data);
    const type = relayFrameType(frame);
    if (type === 'accept') this.accepted(frame);
    else if (type === 'sealed') this.sealed(frame);
  }

  /** A new open, replacing any handshake before it. */
  private open(): void {
    const start = this.first ?? startRelaySession(this.target!.tvKey);
    this.first = null;
    this.phase = 'opening';
    this.start = start;
    this.session = null;
    this.send(start.frame);
  }

  /** The TV's accept of the open in flight: its hello, then the phone's. */
  private accepted(frame: Uint8Array): void {
    // Only while opening: the open in flight is dropped as the phase leaves it.
    const start = this.start;
    if (start === null) return;
    const accepted = start.accept(frame);
    if (accepted === null) return;
    const hello = readTvBody(this.text(accepted.body));
    if (hello === null || hello.k !== 'hello' || hello.v > RELAY_BODY_VERSION) {
      this.end('version');
      return;
    }
    const session = accepted.session;
    this.start = null;
    this.session = session;
    this.phase = 'hello';
    this.sas = session.sas;
    this.hello = ++this.n;
    const target = this.target!;
    // A helper's proof (step 79c1) is over this session's handshake, so it can't be replayed into another.
    const helper = target.helper === null ? {} : { helper: { key: target.helper.key, proof: toBase64Url(session.helperProof(target.helper.secretKey)) } };
    this.send(session.seal(utf8(JSON.stringify({ k: 'hello', n: this.hello, v: hello.v, lang: target.lang, np: toBase64Url(session.reveal), ...helper }))));
    const offered = hello.sound ?? [];
    // A later TV's own buttons are left out: this page has none for them.
    this.options.emit('hello', { sas: session.sas, lang: hello.lang, sound: RELAY_SOUND_OPS.filter((op) => offered.includes(op)) });
  }

  private sealed(frame: Uint8Array): void {
    const session = this.session;
    if (session === null) return;
    const bytes = session.open(frame);
    if (bytes === null) return;
    const body = readTvBody(this.text(bytes));
    if (body === null) return;
    if (body.k === 'bye') {
      this.end('bye');
      return;
    }
    if (this.phase === 'hello') {
      if (body.k !== 'ack' || body.re !== this.hello) return;
      if (body.why !== undefined) {
        this.end('declined');
        return;
      }
      this.phase = 'taken';
      this.options.emit('taken', { sas: this.sas });
      return;
    }
    if (body.k === 'field') this.options.emit('field', { f: body.f, input: body.input, label: body.label, value: body.value, max: body.max });
    else if (body.k !== 'hello') this.answer(body);
  }

  private answer(body: PhoneAnswer): void {
    const waiting = this.waiting.filter((w) => w.n === body.re)[0];
    if (waiting === undefined || !answers(body, waiting.k)) return;
    this.settle(body.re, { ok: true, answer: body });
  }

  /** Resolves the request numbered `n` if it still waits. */
  private settle(n: number, outcome: PhoneOutcome): void {
    const i = this.waiting.findIndex((w) => w.n === n);
    if (i < 0) return;
    const waiting = this.waiting[i]!;
    this.waiting.splice(i, 1);
    this.timers.clear(waiting.timer);
    waiting.resolve(outcome);
  }

  /** Every waiting request fails with `why`. */
  private fail(why: PhoneFailure): void {
    const waiting = this.waiting;
    this.waiting = [];
    for (const w of waiting) {
      this.timers.clear(w.timer);
      w.resolve({ ok: false, why });
    }
  }

  /** UTF-8 text, or '' when it isn't (as unreadable as any other text). */
  private text(bytes: Uint8Array): string {
    try {
      return this.decoder.decode(bytes);
    } catch {
      return '';
    }
  }

  private end(why: PhoneEndReason): void {
    this.finish();
    this.options.emit('ended', { why });
  }

  /** Forgets the room: the requests ended, the socket closed, no retry, every key dropped. */
  private finish(): void {
    this.fail('ended');
    this.drop();
    if (this.retry !== null) this.timers.clear(this.retry);
    this.retry = null;
    this.target = null;
    this.phase = 'idle';
    this.start = null;
    this.first = null;
    this.session = null;
    this.sas = '';
    this.connected = false;
    this.tv = false;
    this.heldAt = null;
  }

  /** Queues a frame on an open socket (dropped otherwise) and sends what the buckets allow. */
  private send(frame: Uint8Array): void {
    const link = this.link;
    if (link === null || !link.open) return;
    link.queue.push(frame);
    if (link.timer === null) this.pump(link);
  }

  private pump(link: Link): void {
    while (link.queue.length > 0) {
      const frame = link.queue[0]!;
      const now = this.timers.now();
      refill(link.frames, PHONE_PACE_FRAMES, now);
      refill(link.bytes, PHONE_PACE_BYTES, now);
      const wait = Math.max(waitFor(link.frames, PHONE_PACE_FRAMES, 1), waitFor(link.bytes, PHONE_PACE_BYTES, frame.length));
      if (wait > 0) {
        link.timer = this.timers.set(() => {
          link.timer = null;
          if (this.link === link) this.pump(link);
        }, Math.ceil(wait));
        return;
      }
      link.frames.level -= 1;
      link.bytes.level -= frame.length;
      link.queue.shift();
      link.ws.send(frame);
    }
  }
}
