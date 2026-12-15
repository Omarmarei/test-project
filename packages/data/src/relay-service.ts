/**
 * The TV's relay client (ADR-017 "The TV's client", RELAY step 77c1): it opens a room on
 * `apps/relay`, holds the room's tv seat over a WebSocket, accepts a phone's sealed session, and
 * passes the phone's requests to the app and the app's answers back. The companion worker serves
 * it (`relayHandlers`, step 77c2) for as long as the phone remote is open, so the socket, the
 * keys, `tweetnacl`, the bodies' schemas and `JSON.stringify` stay out of the main bundle. Main
 * and the worker trade plain objects.
 *
 * - `open(base, lang)`: `POST <base>/v1/rooms` (the pairing client's time limit, a small answer
 *   cap), then a new room key pair T and a 16-byte seat key, both in memory only, then the tv seat:
 *   `ws(s)://…/v1/rooms/<room>/tv?key=<seat key>`. Answers the room, its end and T's public key
 *   (step 78a's QR). A second `open` ends the room before it.
 * - `code(api)` (step 78a2b, the typed code): the room's second key pair T2, made at the room's first
 *   call and kept beside T, its public key registered with our API (`POST <api>/v1/remote`, the
 *   room and T2 as a text body) for a short code the phone types on `/r`. Answers the code and its
 *   end; each call asks for a new code (the server has no renewal). T2's secret never leaves here.
 * - **A phone's session:** each `open` frame is accepted at once with T (`acceptRelaySession`,
 *   the TV's hello inside), then with T2 once the room has one (a second accept with its own E), and
 *   replaces the session before it. A phone opens only the accept under the key it holds. Its first
 *   sealed frame opens under one of the two, which decides the key (`via`: `qr` for T, `code` for
 *   T2), and the other is dropped. That frame must be a hello whose reveal the open committed to,
 *   else an `ack` with `refused` and the session is dropped. A confirmed hello goes to the app
 *   (`hello`, with the six digits and `via`) and waits for `take` (its ack) or `refuse`: the app
 *   takes a QR's phone at once and asks about a typed code's (step 78a2b).
 * - **Requests:** on a taken session each readable request goes to the app once (`request`), and
 *   `answer` sends its one answer. The worker answers some itself: `bad` (unreadable, with a
 *   number), `refused` (a second hello; anything before `take`), `busy` (a second page request in
 *   flight, or `RELAY_PENDING_MAX` unanswered). A repeated number still unanswered is dropped.
 *   A `results` or `lineup` answer is cut to the rows that fit one body.
 * - **Pacing:** frames leave under a mirror of the relay's buckets (`RELAY_PACE_*`, a margin under
 *   `RELAY_SOCKET_*`), waiting in order instead of earning a 4008. A new socket starts full.
 * - **Reconnecting:** the same room and seat key after `RELAY_RETRY_MS` (from the first again once
 *   the relay's notice comes; `RELAY_TOO_MANY_RETRY_MS` after a 4429; a socket that hasn't opened
 *   in `RELAY_CONNECT_TIMEOUT_MS` is dropped). The session and its counters survive; frames still
 *   waiting are dropped, as the relay drops frames to an empty seat. The relay's refusals end the
 *   room (`ended`). An old socket's handlers come off before it is closed: local workerd delivers
 *   the close event of a socket the room closed only at its next hibernation, so nothing waits on it.
 * - **The heartbeat** (step 78b2): `RELAY_PING` as each socket opens, then `RELAY_PING_MS` after each
 *   pong, past the pacing queue (the relay counts no ping). No pong within `RELAY_PONG_TIMEOUT_MS`
 *   drops the socket and reconnects as for a drop; a pong wait whose timer ran that long late (the
 *   worker slept) pings again instead.
 * - `close()`: a sealed `bye` on a taken session, the socket closed with 1000, every key forgotten.
 * - **A helper's room** (step 79b2b, `join`, for `helper-listener.ts`): a room a helper's phone
 *   opened and knocked with. No `POST`: its `tv` seat with T = the TV's helper key pair and a new
 *   seat key. A hello must carry a helper key and a proof that checks (crypto's `checkHelper`),
 *   then the listener's `check` must find the key on a fresh read of the record: the session is
 *   taken at once (`helper`). Requests go to the app as above; a `trust` is refused. A refused
 *   hello or the phone's bye ends the room (`ended`, `over`): the TV leaves it.
 * - **The door** (step 79b2b, `sit`): the TV's socket at `/v1/doors/<name>?key=<door key>`, with
 *   the same retries, connect limit and heartbeat. `{t: 'door'}` starts the retries over; each
 *   knock goes to the app (`knock`). A 4001 (this door's owner sat again elsewhere) ends it as
 *   `taken`, a 4400 as `refused`.
 *
 * Results, events and errors never hold a key or a frame. Plain ES2017 with arrays (no `Set`), so
 * the worker stays small on Chromium 68.
 */
import type { BoxKeyPair, RelayTvSession } from '@lablo/crypto';
import { acceptRelaySession, fromBase64Url, newBoxKeyPair, randomBytes, relayDoorKey, relayDoorName, relayFrameType, toBase64Url, utf8 } from '@lablo/crypto';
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
  relayDoorNoticeSchema,
  relayId,
  relayNoticeSchema,
  relayOpenResponseSchema,
  remoteCodeResponseSchema,
} from '@lablo/protocol/relay';
import type { RelayAckReason, RelayPhoneBody, RelayRow, RelaySoundOp, RelayTvBody, RelayTvPlatform } from '@lablo/protocol/relay-frames';
import { RELAY_BODY_VERSION, RELAY_PAGE_ROWS_MAX, readPhoneBody, relayPageRows, relayRequestNumber, relayUtf8Bytes } from '@lablo/protocol/relay-frames';
import type { ByteResponse, ByteTransport } from './bytes';
import { decodeUtf8, tapBytes } from './bytes';
import type { HelperListItem, HelperMakers, HelperRecord } from './helper-record';
import { HELPERS_KEY, addHelper, helperList, helpersFull, readHelpers, removeHelper } from './helper-record';
import { getValue, transact } from './idb';
import { PAIR_RETRY_MS, PAIR_TIMEOUT_MS } from './pair-constants';
import { STORE } from './schema';

/** A margin under one of the relay's buckets: 80% of its burst, 90% of its rate (arrivals bunch up on the way). */
function paced(rate: RelayRate): RelayRate {
  return { capacity: Math.floor(rate.capacity * 0.8), perSecond: Math.floor(rate.perSecond * 0.9) };
}
/** The frames the client sends at once, then each second: 80, then 18. */
export const RELAY_PACE_FRAMES: RelayRate = paced(RELAY_SOCKET_FRAMES);
/** The bytes likewise: about 800 KiB at once, then about 230 KiB a second. */
export const RELAY_PACE_BYTES: RelayRate = paced(RELAY_SOCKET_BYTES);
/** The waits before each reconnect; the last repeats. */
export const RELAY_RETRY_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];
/** The wait after the relay refused too many connections from this address (its limit is per minute). */
export const RELAY_TOO_MANY_RETRY_MS = 60000;
/** A socket that hasn't opened by then is dropped and tried again. */
export const RELAY_CONNECT_TIMEOUT_MS = 10000;
/** The most requests of one session waiting for the app's answer; past it, `busy`. */
export const RELAY_PENDING_MAX = 16;
/** A helper phone's id on this TV: 8 random bytes (step 79a1). */
const HELPER_ID_BYTES = 8;
/** The largest `POST /v1/rooms` or `POST /v1/remote` answer read (`{room, exp}` is about 60 bytes, `{code, exp}` about 40). */
export const RELAY_ANSWER_MAX_BYTES = 1024;

const SEAT_KEY_BYTES = 16;
const NORMAL_CLOSE = 1000;
const ORIGIN = /^(https?):\/\/[^/?#\s]+$/i;
const LANG = /^[a-z]{2}$/;
/** A `Retry-After` in whole seconds (regex `exec`, not `test`: `test` brings a core-js module). */
const SECONDS = /^\d{1,6}$/;

/** What the client uses of a WebSocket: the worker's own, or a test's fake. */
export interface RelaySocket {
  binaryType: BinaryType;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  /** A sealed frame, or the heartbeat's ping. */
  send(data: Uint8Array | string): void;
  close(code?: number, reason?: string): void;
}

/** Timers the tests can drive. */
export interface RelayTimers {
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const REAL_RELAY_TIMERS: RelayTimers = {
  now: () => Date.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Why the room couldn't be opened: the pairing client's reasons, or `closed` (closed meanwhile). */
export type RelayFailure = 'network' | 'timeout' | 'status' | 'rate' | 'malformed' | 'too-large' | 'closed';

export type RelayOpenResult =
  /** `key`: T's public key in base64url, for the QR. `exp` is on the relay's clock. */
  | { readonly ok: true; readonly room: string; readonly exp: number; readonly key: string }
  | { readonly ok: false; readonly failure: RelayFailure; readonly retryMs: number | null };

export type RelayCodeResult =
  /** The code to show (8 Crockford characters, upper case) and its end on our server's clock. */
  | { readonly ok: true; readonly code: string; readonly exp: number }
  /** `closed`: no room, or the room closed or changed while it asked. */
  | { readonly ok: false; readonly failure: RelayFailure; readonly retryMs: number | null };

/** The room key a phone's session opened under: T from the QR, or T2 from a typed code (step 78a2b). */
export type RelayKey = 'qr' | 'code';

/**
 * Why the room ended: its time (4000, or a reconnect refused with 4404 soon after the seat was held:
 * `lost`), it is gone (4404), another socket holds the seat (4001, 4409), the relay refused us
 * (our bug), or a helper's room the TV left (`over`: its phone said bye, or its hello was refused).
 */
export type RelayEndReason = 'time' | 'gone' | 'taken' | 'refused' | 'over';

/** A helper phone the record keeps (step 79b2b): its id and name on this TV. */
export type RelayHelperPhone = { readonly id: string; readonly name: string };
/** The phone with this helper key (base64url) on a fresh read of the record, or null. */
export type RelayHelperCheck = (key: string) => Promise<RelayHelperPhone | null>;

/** A phone's `trust` as the app hears it (step 79a1): its name. The key stays here. */
export type RelayTrustRequest = { readonly k: 'trust'; readonly n: number; readonly name: string };
/** A phone's request the app answers. */
export type RelayRequest = Exclude<RelayPhoneBody, { k: 'hello' } | { k: 'bye' } | { k: 'trust' }> | RelayTrustRequest;
/** The app's answer to one request: never `trusted`, which only `trust` sends. */
export type RelayAnswer = Exclude<Extract<RelayTvBody, { re: number }>, { k: 'trusted' }>;
/** What became of "Allow" (step 79a1): kept and answered, the cap reached meanwhile, the write failed (`refused` sent), or no such question any more. */
export type RelayTrustResult = 'trusted' | 'full' | 'failed' | 'gone';
/** The focused field (step 78c). */
export type RelayField = Omit<Extract<RelayTvBody, { k: 'field' }>, 'k'>;

/** What the client tells the app, unasked (a type, not an interface: `RpcClient`'s events are a record). */
export type RelayEvents = {
  /** The tv seat is held (from the relay's notice) or not, and whether a phone holds its seat. */
  link: { readonly connected: boolean; readonly peer: boolean };
  /** A phone's hello whose reveal checked: `take` or `refuse` it. `sas`: the six digits it shows; `via`: the key it holds. */
  hello: { readonly session: number; readonly sas: string; readonly lang: string; readonly via: RelayKey };
  /** A request of a taken session: `answer` it once. */
  request: { readonly session: number; readonly body: RelayRequest };
  /** A session the app saw ended: a bye, `refuse`, a new open, or the room's end. */
  left: { readonly session: number };
  /** The room is over: open another for a new QR. */
  ended: { readonly why: RelayEndReason };
  /** A helper's hello taken (step 79b2b): its proof checked and the record keeps its key. `id` and `name`: the phone's on this TV. */
  helper: { readonly session: number; readonly id: string; readonly name: string; readonly lang: string };
  /** A knock at the door (step 79b2b): a helper's phone waits in `room`. */
  knock: { readonly room: string };
};

export type RelayEmit = <K extends keyof RelayEvents>(name: K, value: RelayEvents[K]) => void;

export interface RelayServiceOptions {
  readonly transport: ByteTransport;
  readonly socket: (url: string) => RelaySocket;
  readonly emit: RelayEmit;
  readonly timers?: RelayTimers;
  /** T for each room (default `newBoxKeyPair`; the tests pass a known one). */
  readonly keyPair?: () => BoxKeyPair;
  /** T2 for each room that registers a typed code (default `newBoxKeyPair`). */
  readonly codeKeyPair?: () => BoxKeyPair;
  /** The seat key's bytes and a new helper phone's id (default `randomBytes`). */
  readonly random?: (length: number) => Uint8Array;
  /** The app's database, for the helpers record in `kv` (step 79a1). Without it a `trust` is refused and the list rejects. */
  readonly openDb?: () => Promise<IDBDatabase>;
  /** The TV's helper key pair, made with the first phone allowed (default `newBoxKeyPair`). */
  readonly helperKeyPair?: () => BoxKeyPair;
  /** The TV's clock for a phone's date (default `Date.now`). */
  readonly now?: () => number;
}

/** A phone's `trust` waiting for the app's answer: its request number, key and name. */
interface Trust {
  readonly n: number;
  readonly key: string;
  readonly name: string;
}

interface Room {
  readonly id: string;
  readonly url: string;
  /** T; null at a door, which carries no session. */
  readonly keys: BoxKeyPair | null;
  readonly lang: string;
  /** The sound buttons the hello offers (step 96x); none on a helper's room. */
  readonly sound: readonly RelaySoundOp[];
  /** T2, from the room's first `code` call. */
  code: BoxKeyPair | null;
  /** A helper's room (step 79b2b): how its hello's key is checked against the record. Null otherwise. */
  readonly helper: RelayHelperCheck | null;
}

interface Bucket {
  level: number;
  at: number;
}

/** One socket: its frames waiting to leave and its buckets. */
interface Link {
  readonly ws: RelaySocket;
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

interface Session {
  readonly id: number;
  /** The session under T, until a first sealed frame opens under T2's instead. */
  tv: RelayTvSession;
  /** The session under T2 until the first sealed frame opened (null without T2, and after it). */
  alt: RelayTvSession | null;
  via: RelayKey;
  /** `hello`: waiting for the phone's hello; `asked`: shown to the app; `proving`: a helper's key being checked against the record; `taken`. */
  phase: 'hello' | 'asked' | 'proving' | 'taken';
  /** The hello's request number (its ack goes with `take` or `refuse`). */
  hello: number;
  /** Request numbers the app hasn't answered yet. */
  readonly pending: number[];
  /** The page request in flight (`search`, `lineup`), or null. */
  page: number | null;
  /** The `trust` the app is asked about, or null: one at a time (step 79a1). */
  trust: Trust | null;
}

type Answer = { readonly failure: null; readonly status: number; readonly retryAfter: string | null; readonly text: string } | { readonly failure: 'network' | 'timeout' | 'too-large' };

/** Throws for a base that isn't an http(s) origin. */
export function checkRelayBase(base: string): void {
  if (ORIGIN.exec(base) === null) throw new Error('The relay base must be an http(s) origin');
}

/** Throws for a language that isn't two letters. */
export function checkRelayLang(lang: string): void {
  if (LANG.exec(lang) === null) throw new Error('The language must be two letters');
}

/** Whether the app heard of the session: its hello was shown, or taken. */
function shown(session: Session): boolean {
  return session.phase === 'asked' || session.phase === 'taken';
}

function retryAfterMs(value: string | null): number {
  if (value === null || SECONDS.exec(value) === null) return PAIR_RETRY_MS;
  return Math.max(1, Number(value)) * 1000;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The end a close code means, or null: try again. */
function endOf(code: number): RelayEndReason | null {
  if (code === RELAY_CLOSE.ended) return 'time';
  if (code === RELAY_CLOSE.noRoom) return 'gone';
  if (code === RELAY_CLOSE.replaced || code === RELAY_CLOSE.seatTaken) return 'taken';
  if (code === RELAY_CLOSE.badRequest || code === RELAY_CLOSE.unsupported || code === RELAY_CLOSE.tooBig) return 'refused';
  return null;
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

/** A page's body cut to the rows that fit one body. */
function fitPage<B extends { readonly rows: readonly RelayRow[] }>(body: B): B {
  const rows = body.rows.slice(0, RELAY_PAGE_ROWS_MAX);
  const head = relayUtf8Bytes(JSON.stringify({ ...body, rows: [] }));
  const fit = relayPageRows(
    rows.map((row) => relayUtf8Bytes(JSON.stringify(row))),
    head,
  );
  return fit === body.rows.length ? body : { ...body, rows: rows.slice(0, fit) };
}

export class RelayService {
  private readonly timers: RelayTimers;
  private readonly keyPair: () => BoxKeyPair;
  private readonly codeKeyPair: () => BoxKeyPair;
  private readonly random: (length: number) => Uint8Array;
  /** What a new helper phone's record takes (step 79a1). */
  private readonly makers: HelperMakers;
  private readonly decoder = new TextDecoder('utf-8', { fatal: true });
  private room: Room | null = null;
  private link: Link | null = null;
  private session: Session | null = null;
  /** Bumps on every `close`: an `open` whose request began before it joins nothing. */
  private epoch = 0;
  private sessions = 0;
  private attempt = 0;
  private retry: unknown = null;
  /** The tv seat is held (the relay's notice came on this socket). */
  private connected = false;
  /** When this room's held seat was last lost (on the timers' clock), or null. */
  private heldAt: number | null = null;

  constructor(private readonly options: RelayServiceOptions) {
    this.timers = options.timers ?? REAL_RELAY_TIMERS;
    this.keyPair = options.keyPair ?? newBoxKeyPair;
    this.codeKeyPair = options.codeKeyPair ?? newBoxKeyPair;
    this.random = options.random ?? randomBytes;
    const helperKeyPair = options.helperKeyPair ?? newBoxKeyPair;
    this.makers = {
      now: options.now ?? Date.now,
      id: () => toBase64Url(this.random(HELPER_ID_BYTES)),
      tv: () => {
        const pair = helperKeyPair();
        return { pk: toBase64Url(pair.publicKey), sk: toBase64Url(pair.secretKey) };
      },
    };
  }

  /** A new room, ending the one before it; `sound`: the sound buttons its hello offers (step 96x). Throws for a base that isn't an http(s) origin or a language that isn't two letters. */
  async open(base: string, lang: string, sound: readonly RelaySoundOp[] = []): Promise<RelayOpenResult> {
    checkRelayBase(base);
    checkRelayLang(lang);
    this.close();
    const epoch = this.epoch;
    const answer = await this.post(base + '/v1/rooms');
    if (this.epoch !== epoch) return { ok: false, failure: 'closed', retryMs: null };
    if (answer.failure !== null) return { ok: false, failure: answer.failure, retryMs: null };
    if (answer.status === 429) return { ok: false, failure: 'rate', retryMs: retryAfterMs(answer.retryAfter) };
    if (answer.status !== 201) return { ok: false, failure: 'status', retryMs: null };
    const opened = relayOpenResponseSchema.safeParse(parseJson(answer.text));
    if (!opened.success) return { ok: false, failure: 'malformed', retryMs: null };
    const { room, exp } = opened.data;
    const keys = this.keyPair();
    const seat = toBase64Url(this.random(SEAT_KEY_BYTES));
    // http → ws, https → wss.
    this.room = { id: room, url: 'ws' + base.slice(4) + '/v1/rooms/' + room + '/tv?key=' + seat, keys, lang, sound, code: null, helper: null };
    this.attempt = 0;
    this.connect();
    return { ok: true, room, exp, key: toBase64Url(keys.publicKey) };
  }

  /**
   * A helper's room (step 79b2b): its `tv` seat with `keys` (the TV's helper key pair) as T and a
   * new seat key, with no `POST`: the phone opened the room. `check` looks the hello's helper key up
   * on the record. Ends the room before it. Throws as `open` does, and for a room that isn't a relay id.
   */
  join(base: string, room: string, keys: BoxKeyPair, lang: string, check: RelayHelperCheck): void {
    checkRelayBase(base);
    checkRelayLang(lang);
    if (!relayId.safeParse(room).success) throw new Error('The room must be a relay id');
    this.close();
    const seat = toBase64Url(this.random(SEAT_KEY_BYTES));
    this.room = { id: room, url: 'ws' + base.slice(4) + '/v1/rooms/' + room + '/tv?key=' + seat, keys, lang, sound: [], code: null, helper: check };
    this.attempt = 0;
    this.connect();
  }

  /** The TV's door (step 79b2b): sits at `relayDoorName(doorKey)` with the key. Ends the room before it. Throws for a base that isn't an http(s) origin. */
  sit(base: string, doorKey: Uint8Array): void {
    checkRelayBase(base);
    this.close();
    const url = 'ws' + base.slice(4) + '/v1/doors/' + toBase64Url(relayDoorName(doorKey)) + '?key=' + toBase64Url(doorKey);
    this.room = { id: '', url, keys: null, lang: '', sound: [], code: null, helper: null };
    this.attempt = 0;
    this.connect();
  }

  /**
   * A typed code for the room (step 78a2b): T2's public key and the room registered with our API at
   * `api`, an http(s) origin (throws otherwise). T2 is made at the room's first call and kept for the
   * room. A failure leaves the room as it was: its QR still works.
   */
  async code(api: string): Promise<RelayCodeResult> {
    if (ORIGIN.exec(api) === null) throw new Error('The API base must be an http(s) origin');
    const room = this.room;
    if (room === null) return { ok: false, failure: 'closed', retryMs: null };
    if (room.code === null) room.code = this.codeKeyPair();
    // Base64url both: nothing to escape.
    const answer = await this.post(api + '/v1/remote', '{"room":"' + room.id + '","tvPk":"' + toBase64Url(room.code.publicKey) + '"}');
    if (this.room !== room) return { ok: false, failure: 'closed', retryMs: null };
    if (answer.failure !== null) return { ok: false, failure: answer.failure, retryMs: null };
    if (answer.status === 429) return { ok: false, failure: 'rate', retryMs: retryAfterMs(answer.retryAfter) };
    if (answer.status !== 201) return { ok: false, failure: 'status', retryMs: null };
    const made = remoteCodeResponseSchema.safeParse(parseJson(answer.text));
    if (!made.success) return { ok: false, failure: 'malformed', retryMs: null };
    return { ok: true, code: made.data.code, exp: made.data.exp };
  }

  /** Takes the session whose hello the app saw: its ack goes. False when it isn't waiting. */
  take(id: number): boolean {
    const session = this.session;
    if (session === null || session.id !== id || session.phase !== 'asked') return false;
    session.phase = 'taken';
    this.ack(session, session.hello);
    return true;
  }

  /** Refuses the session whose hello the app saw: its hello is acked `refused` and it ends. */
  refuse(id: number): boolean {
    const session = this.session;
    if (session === null || session.id !== id || session.phase !== 'asked') return false;
    this.ack(session, session.hello, 'refused');
    this.leave();
    return true;
  }

  /** Sends the answer to an unanswered request of the current session, once. */
  answer(body: RelayAnswer): boolean {
    const session = this.session;
    // `trusted` carries the TV's helper key: only `trust` sends it (step 79a1).
    if (session === null || session.phase !== 'taken' || (body as { k: string }).k === 'trusted') return false;
    if (session.pending.indexOf(body.re) < 0) return false;
    this.unpend(session, body.re);
    // A page is cut to fit one body; an ack, a helper's settings (step 79d2) and an add's status (step 79d3) always fit.
    this.seal(session, body.k === 'results' || body.k === 'lineup' ? fitPage(body) : body);
    return true;
  }

  /**
   * "Allow" for the `trust` the app was asked about (step 79a1): the phone kept (`keepHelper`), then
   * `trusted` with the TV's helper public key, `tv` and the door's name (step 79b2a, from the helper
   * secret key's door key). `full` when the cap was reached meanwhile; a
   * write that fails answers `refused` (`failed`). `gone`: no such question (answered, or its
   * session ended), and nothing is written; a session that ends during the write gets no answer.
   */
  async trust(n: number, tv: RelayTvPlatform): Promise<RelayTrustResult> {
    const session = this.session;
    const trust = session === null ? null : session.trust;
    if (session === null || trust === null || trust.n !== n) return 'gone';
    // Answered once: a second call while this one writes finds nothing.
    this.unpend(session, n);
    let kept: HelperRecord | 'full' | null;
    try {
      kept = await this.keepHelper(trust);
    } catch {
      kept = null;
    }
    if (this.session !== session) return 'gone';
    if (kept === null) {
      this.ack(session, n, 'refused');
      return 'failed';
    }
    if (kept === 'full') {
      this.ack(session, n, 'full');
      return 'full';
    }
    // The door's name (step 79b2a), from the kept secret: a restored TV keeps its door.
    const door = toBase64Url(relayDoorName(relayDoorKey(fromBase64Url(kept.tv.sk)!)));
    this.seal(session, { k: 'trusted', re: n, key: kept.tv.pk, tv, door });
    return 'trusted';
  }

  /** The trusted phones (step 79a1): ids, names and dates, the last added first. Rejects when `kv` can't be read. */
  async helpers(): Promise<HelperListItem[]> {
    return helperList(readHelpers(await this.storedHelpers()));
  }

  /** Forgets the trusted phone `id` (Settings › Family helpers): false when there is none. Rejects when `kv` can't be written. */
  async forgetHelper(id: string): Promise<boolean> {
    const db = await this.openDb();
    try {
      return await transact<boolean>(db, STORE.kv, 'readwrite', (tx, done) => {
        const kv = tx.objectStore(STORE.kv);
        const request = kv.get(HELPERS_KEY);
        request.onsuccess = () => {
          const next = removeHelper(readHelpers(request.result), id);
          if (next !== null) kv.put(next, HELPERS_KEY);
          done(next !== null);
        };
      });
    } finally {
      db.close();
    }
  }

  /** Tells a taken session's phone the focused field. */
  field(field: RelayField): boolean {
    const session = this.session;
    if (session === null || session.phase !== 'taken') return false;
    this.seal(session, { k: 'field', f: field.f, input: field.input, label: field.label, value: field.value, max: field.max });
    return true;
  }

  /** Ends the room: a bye to a taken session, the socket closed, the keys forgotten. Says nothing more. */
  close(): void {
    this.epoch++;
    const session = this.session;
    const link = this.link;
    // The last frame: past the queue, which closing drops.
    if (session !== null && session.phase === 'taken' && link !== null && link.open) link.ws.send(session.tv.seal(utf8('{"k":"bye"}')));
    this.session = null;
    this.room = null;
    this.drop();
    if (this.retry !== null) this.timers.clear(this.retry);
    this.retry = null;
    this.connected = false;
    this.heldAt = null;
  }

  private connect(): void {
    const room = this.room!;
    const ws = this.options.socket(room.url);
    ws.binaryType = 'arraybuffer';
    const now = this.timers.now();
    const link: Link = {
      ws,
      open: false,
      queue: [],
      frames: { level: RELAY_PACE_FRAMES.capacity, at: now },
      bytes: { level: RELAY_PACE_BYTES.capacity, at: now },
      timer: null,
      beat: null,
      pingAt: null,
    };
    this.link = link;
    link.timer = this.timers.set(() => {
      link.timer = null;
      this.lost(link, null);
    }, RELAY_CONNECT_TIMEOUT_MS);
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

  /** The socket closed (`code`) or never opened (`null`): end the room on a refusal, else try again. */
  private lost(link: Link, code: number | null): void {
    if (this.link !== link) return;
    this.drop();
    const held = this.connected;
    if (held) {
      this.connected = false;
      this.heldAt = this.timers.now();
      this.options.emit('link', { connected: false, peer: false });
    }
    let end = code === null ? null : endOf(code);
    // Chromium 68 reports the room's end (4000) as 1006 when the relay doesn't close the connection
    // within 2 s of its close frame, as local workerd doesn't (step 77c2b): the retry finds no room.
    // The relay drops a room only at its time or after RELAY_ROOM_IDLE_MS with no socket, so a room
    // whose seat this TV held less than that ago ended by its time.
    if (end === 'gone' && !held && this.heldAt !== null && this.timers.now() - this.heldAt < RELAY_ROOM_IDLE_MS) end = 'time';
    if (end !== null) {
      const seen = this.session !== null && shown(this.session);
      const id = this.session === null ? 0 : this.session.id;
      this.session = null;
      this.room = null;
      if (seen) this.options.emit('left', { session: id });
      this.options.emit('ended', { why: end });
      return;
    }
    const wait = code === RELAY_CLOSE.tooMany ? RELAY_TOO_MANY_RETRY_MS : RELAY_RETRY_MS[Math.min(this.attempt, RELAY_RETRY_MS.length - 1)]!;
    this.attempt++;
    this.retry = this.timers.set(() => {
      this.retry = null;
      if (this.room !== null) this.connect();
    }, wait);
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

  /** No pong in time: a dead link, unless the timer itself ran that long late (the worker slept): then a new ping. */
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
    const keys = this.room!.keys;
    if (typeof data === 'string') {
      if (keys === null) {
        this.doorNotice(data);
        return;
      }
      const notice = relayNoticeSchema.safeParse(parseJson(data));
      if (!notice.success) return;
      this.seated(notice.data.peer);
      return;
    }
    // A door carries no session: its frames mean nothing.
    if (!(data instanceof ArrayBuffer) || keys === null) return;
    const frame = new Uint8Array(data);
    const type = relayFrameType(frame);
    if (type === 'open') this.accept(frame, keys);
    else if (type === 'sealed') this.sealed(frame);
  }

  /** The relay's notice that the seat (or the door) is ours: the retries start over. */
  private seated(peer: boolean): void {
    this.attempt = 0;
    this.connected = true;
    this.options.emit('link', { connected: true, peer });
  }

  /** A door's notice (step 79b2b): seated, or a knock for the app. */
  private doorNotice(data: string): void {
    const notice = relayDoorNoticeSchema.safeParse(parseJson(data));
    if (!notice.success) return;
    if (notice.data.t === 'knock') this.options.emit('knock', { room: notice.data.room });
    else this.seated(false);
  }

  /** A phone's open: a new session, replacing the one before it. Accepted under T, then under T2 when the room has it. */
  private accept(frame: Uint8Array, keys: BoxKeyPair): void {
    const room = this.room!;
    // (`undefined` leaves `sound` out: a TV with none says the hello it always did.)
    const hello = utf8(JSON.stringify({ k: 'hello', v: RELAY_BODY_VERSION, lang: room.lang, sound: room.sound.length === 0 ? undefined : room.sound }));
    const accepted = acceptRelaySession(keys, frame, hello);
    if (accepted === null) return;
    // The same open, so the same answer for a low-order key: never null here.
    const second = room.code === null ? null : acceptRelaySession(room.code, frame, hello);
    this.leave();
    this.session = { id: ++this.sessions, tv: accepted.session, alt: second === null ? null : second.session, via: 'qr', phase: 'hello', hello: 0, pending: [], page: null, trust: null };
    this.send(accepted.frame);
    if (second !== null) this.send(second.frame);
  }

  private sealed(frame: Uint8Array): void {
    const session = this.session;
    if (session === null) return;
    let bytes = session.tv.open(frame);
    if (bytes === null && session.alt !== null) {
      bytes = session.alt.open(frame);
      if (bytes !== null) {
        session.tv = session.alt;
        session.via = 'code';
      }
    }
    if (bytes === null) return;
    // The first frame that opened decided the key: the other session goes.
    session.alt = null;
    let text = '';
    try {
      text = this.decoder.decode(bytes);
    } catch {
      // Not UTF-8: as unreadable as any other text.
    }
    const body = readPhoneBody(text);
    if (session.phase === 'hello') {
      this.first(session, body, text);
      return;
    }
    if (body === null) {
      const n = relayRequestNumber(text);
      if (n !== null) this.ack(session, n, 'bad');
      return;
    }
    const helper = this.room!.helper !== null;
    if (body.k === 'bye') {
      this.leave();
      // A helper's phone is done with its room.
      if (helper) this.over();
      return;
    }
    // Nothing before the hello's ack; a second hello; a helper's `trust` (it is trusted already).
    if (session.phase !== 'taken' || body.k === 'hello' || (helper && body.k === 'trust')) {
      this.ack(session, body.n, 'refused');
      return;
    }
    if (session.pending.indexOf(body.n) >= 0) return;
    const paged = body.k === 'search' || body.k === 'lineup';
    if ((paged && session.page !== null) || (body.k === 'trust' && session.trust !== null) || session.pending.length >= RELAY_PENDING_MAX) {
      this.ack(session, body.n, 'busy');
      return;
    }
    session.pending.push(body.n);
    if (paged) session.page = body.n;
    if (body.k === 'trust') {
      const trust: Trust = { n: body.n, key: body.key, name: body.name };
      session.trust = trust;
      void this.askTrust(session, trust);
      return;
    }
    this.options.emit('request', { session: session.id, body });
  }

  /** The app hears a `trust` (its name, not its key), unless the TV already keeps as many other phones as it may: `full`, with no question. */
  private async askTrust(session: Session, trust: Trust): Promise<void> {
    let stored: unknown;
    try {
      stored = await this.storedHelpers();
    } catch {
      // Unread, it isn't full: "Allow" writes it or answers `refused`.
    }
    if (this.session !== session || session.trust !== trust) return;
    if (helpersFull(readHelpers(stored), trust.key)) {
      this.unpend(session, trust.n);
      this.ack(session, trust.n, 'full');
      return;
    }
    this.options.emit('request', { session: session.id, body: { k: 'trust', n: trust.n, name: trust.name } });
  }

  /** A request answered: no longer pending, nor the page or the question in flight. */
  private unpend(session: Session, re: number): void {
    const i = session.pending.indexOf(re);
    if (i >= 0) session.pending.splice(i, 1);
    if (session.page === re) session.page = null;
    if (session.trust !== null && session.trust.n === re) session.trust = null;
  }

  /** The helpers record as `kv` holds it (`undefined`: none). Rejects without a database. */
  private async storedHelpers(): Promise<unknown> {
    const db = await this.openDb();
    try {
      return await getValue<unknown>(db, STORE.kv, HELPERS_KEY);
    } finally {
      db.close();
    }
  }

  private openDb(): Promise<IDBDatabase> {
    const open = this.options.openDb;
    return open === undefined ? Promise.reject(new Error('This relay worker has no database')) : open();
  }

  /** The phone kept in one `kv` transaction (the TV's key pair made with the first): the record written, or `full`. */
  private async keepHelper(trust: Trust): Promise<HelperRecord | 'full'> {
    const db = await this.openDb();
    try {
      return await transact<HelperRecord | 'full'>(db, STORE.kv, 'readwrite', (tx, done) => {
        const kv = tx.objectStore(STORE.kv);
        const request = kv.get(HELPERS_KEY);
        request.onsuccess = () => {
          const next = addHelper(readHelpers(request.result), trust, this.makers);
          if (next === null) {
            done('full');
            return;
          }
          kv.put(next, HELPERS_KEY);
          done(next);
        };
      });
    } finally {
      db.close();
    }
  }

  /**
   * The session's first sealed frame: the hello revealing what its open committed to, or the session
   * ends. In a helper's room the hello must also carry a helper key whose proof checks (then the
   * record is asked, `admit`), and a refusal ends the room.
   */
  private first(session: Session, body: RelayPhoneBody | null, text: string): void {
    const check = this.room!.helper;
    if (body !== null && body.k === 'hello') {
      const reveal = fromBase64Url(body.np);
      const sas = reveal === null ? null : session.tv.confirm(reveal);
      if (sas !== null && check === null) {
        session.phase = 'asked';
        session.hello = body.n;
        this.options.emit('hello', { session: session.id, sas, lang: body.lang, via: session.via });
        return;
      }
      // The schema read both as 32 bytes.
      if (sas !== null && check !== null && body.helper !== undefined && session.tv.checkHelper(fromBase64Url(body.helper.key)!, fromBase64Url(body.helper.proof)!)) {
        session.phase = 'proving';
        session.hello = body.n;
        void this.admit(session, check, body.helper.key, body.lang);
        return;
      }
    }
    const n = body === null ? relayRequestNumber(text) : body.k === 'bye' ? null : body.n;
    if (n !== null) this.ack(session, n, 'refused');
    this.session = null;
    if (check !== null) this.over();
  }

  /** A helper's hello whose proof checked (step 79b2b): taken at once when the record keeps its key, else refused and the room left. */
  private async admit(session: Session, check: RelayHelperCheck, key: string, lang: string): Promise<void> {
    let phone: RelayHelperPhone | null = null;
    try {
      phone = await check(key);
    } catch {
      // An unread record keeps no one.
    }
    // Replaced or closed meanwhile.
    if (this.session !== session) return;
    if (phone === null) {
      this.ack(session, session.hello, 'refused');
      this.session = null;
      this.over();
      return;
    }
    session.phase = 'taken';
    this.ack(session, session.hello);
    this.options.emit('helper', { session: session.id, id: phone.id, name: phone.name, lang });
  }

  /** A helper's room the TV leaves (step 79b2b): closed, and `ended` with `over`. */
  private over(): void {
    this.close();
    this.options.emit('ended', { why: 'over' });
  }

  /** Ends the current session; the app hears of it when it saw its hello. */
  private leave(): void {
    const session = this.session;
    if (session === null) return;
    this.session = null;
    if (shown(session)) this.options.emit('left', { session: session.id });
  }

  private ack(session: Session, re: number, why?: RelayAckReason): void {
    this.seal(session, why === undefined ? { k: 'ack', re } : { k: 'ack', re, why });
  }

  private seal(session: Session, body: RelayTvBody): void {
    this.send(session.tv.seal(utf8(JSON.stringify(body))));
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
      refill(link.frames, RELAY_PACE_FRAMES, now);
      refill(link.bytes, RELAY_PACE_BYTES, now);
      const wait = Math.max(waitFor(link.frames, RELAY_PACE_FRAMES, 1), waitFor(link.bytes, RELAY_PACE_BYTES, frame.length));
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

  /** The answer's status and text within `PAIR_TIMEOUT_MS`, at most `RELAY_ANSWER_MAX_BYTES`. `body`: a text body (a simple request: no preflight). */
  private post(url: string, body?: string): Promise<Answer> {
    return new Promise<Answer>((resolve) => {
      let settled = false;
      let response: ByteResponse | null = null;
      const timer = this.timers.set(() => {
        if (settled) return;
        settled = true;
        if (response !== null) response.cancel();
        resolve({ failure: 'timeout' });
      }, PAIR_TIMEOUT_MS);
      void this.read(url, body, (r) => {
        response = r;
        if (settled) r.cancel();
      }).then((answer) => {
        if (settled) return;
        settled = true;
        this.timers.clear(timer);
        resolve(answer);
      });
    });
  }

  private async read(url: string, body: string | undefined, opened: (response: ByteResponse) => void): Promise<Answer> {
    let response: ByteResponse;
    try {
      response = await this.options.transport.get(url, body === undefined ? { method: 'POST', headers: {} } : { method: 'POST', headers: {}, body });
    } catch {
      return { failure: 'network' };
    }
    opened(response);
    let bytes = 0;
    let tooLarge = false;
    const text = decodeUtf8(
      tapBytes(response, (chunk) => {
        bytes += chunk.length;
        if (bytes > RELAY_ANSWER_MAX_BYTES) {
          tooLarge = true;
          throw new Error('The relay answer is too large');
        }
      }),
    );
    let out = '';
    try {
      for (;;) {
        const piece = await text.read();
        if (piece === null) return { failure: null, status: response.status, retryAfter: response.header('retry-after'), text: out };
        out += piece;
      }
    } catch {
      text.cancel();
      return { failure: tooLarge ? 'too-large' : 'network' };
    }
  }
}

/** The companion worker's RPC methods (step 77c2): one `RelayService` for the worker's life. */
export function relayHandlers(options: RelayServiceOptions) {
  const service = new RelayService(options);
  return {
    open: (req: { base: string; lang: string; sound?: readonly RelaySoundOp[] }): Promise<RelayOpenResult> => service.open(req.base, req.lang, req.sound),
    code: (req: { api: string }): Promise<RelayCodeResult> => service.code(req.api),
    take: (req: { session: number }): boolean => service.take(req.session),
    refuse: (req: { session: number }): boolean => service.refuse(req.session),
    answer: (req: { body: RelayAnswer }): boolean => service.answer(req.body),
    field: (req: RelayField): boolean => service.field(req),
    trust: (req: { n: number; tv: RelayTvPlatform }): Promise<RelayTrustResult> => service.trust(req.n, req.tv),
    helpers: (): Promise<HelperListItem[]> => service.helpers(),
    forgetHelper: (req: { id: string }): Promise<boolean> => service.forgetHelper(req.id),
    close: (): void => service.close(),
  };
}
