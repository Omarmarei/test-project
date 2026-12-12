/**
 * The companion worker on a real engine (RELAY step 77c2b): the vectors page's fourth run, when its
 * address carries `?relay=<base>` (vectors-main.ts). The TV is `DataEngine.relay()` itself: the
 * worker as the TV build inlines it, and the engine's own `close` with its grace. The page plays the
 * phone with @lablo/crypto's session, protocol's `readTvBody` and the engine's own `WebSocket`.
 *
 * Two rooms on the relay: B, opened first and left alone, whose end (its time-to-live) must reach its
 * worker; and A, where the phone joins and the session runs: the handshake, a key, a page cut to one
 * body, a burst past the relay's bucket (only the worker's pacing keeps it from a 4008), then the
 * engine's close, whose bye and socket close must both reach the relay before the worker ends.
 *
 * `pnpm verify:engines` serves the relay (`wrangler dev`, tools/engines/src/relay-server.ts) and reads
 * the checks under `RELAY_CHECKS` (tools/engines/src/vectors.ts; test/vectors-relay.test.ts pins the
 * two lists). relay-check.test.ts runs them over an in-memory relay.
 */
import type { RelayPhoneSession } from '@lablo/crypto';
import { RELAY_FRAME_LIMIT_BYTES, fromBase64Url, randomBytes, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import type { VectorResult } from '@lablo/crypto/check-vectors';
import type { RelayRow, RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';
import type { RelaySession, RelaySessionEvents } from '../data/engine';
import { RELAY_CLOSE_GRACE_MS } from '../data/engine';

/** The checks, in their order. */
export const RELAY_CHECK_NAMES = [
  'relay.open',
  'relay.link',
  'relay.join',
  'relay.accept',
  'relay.hello',
  'relay.take',
  'relay.key',
  'relay.page',
  'relay.burst',
  'relay.bye',
  'relay.left',
  'relay.end',
] as const;

export type RelayCheckName = (typeof RELAY_CHECK_NAMES)[number];

/** The burst's frames: past the relay's 100 a socket, so an unpaced burst would earn a 4008. */
export const RELAY_CHECK_BURST = 150;
/**
 * The longest room B's end may come after its `exp`. The TV's socket has pinged (step 78b2), so local
 * workerd closes it at once and Chromium 68 reads the room's 4000 (59 ms after the exp in leg 258).
 * Without the ping it reads 1006 after 2 s and the retry's 4404 a second later (3.0 s in leg 250), so
 * this bound holds the heartbeat's effect.
 */
export const RELAY_CHECK_END_MS = 2500;
/** Each wait's limit. */
export const RELAY_CHECK_STEP_MS = 10000;
/** How early room B's end may come by the page's clock (the relay's `exp` is on its own clock). */
export const RELAY_CHECK_SKEW_MS = 2000;
/** The page's rows: 200 of 256 Arabic letters, about 110 KB: the worker cuts it to the rows one body holds. */
export const RELAY_CHECK_PAGE_ROWS = 200;
/** The fewest rows the cut page must hold (one body holds about 115 of these). */
export const RELAY_CHECK_PAGE_MIN = 50;

const POLL_MS = 10;
const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
const SEAT_KEY_BYTES = 16;
const TV_KEY_BYTES = 32;
const LONG_NAME = 'ق'.repeat(256);

/** The phone's socket: the page's `WebSocket` (relay-check.test.ts gives a fake). */
export interface PhoneSocket {
  binaryType: string;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: Uint8Array): void;
  close(code?: number): void;
}

export interface RelayCheckOptions {
  /** The relay, `http://host:port`. */
  readonly base: string;
  /** A new session in a companion worker of its own: `DataEngine.relay()`. */
  readonly session: () => RelaySession;
  /** The phone's socket to `url`. */
  readonly socket: (url: string) => PhoneSocket;
  /** The companion workers' uncaught errors so far (the engine's `onWorkerError`). */
  readonly workerErrors: () => readonly string[];
  readonly now?: () => number;
  /** Default `RELAY_CHECK_BURST`. */
  readonly burst?: number;
  /** Default `RELAY_CHECK_END_MS`. */
  readonly endMs?: number;
  /** Default `RELAY_CHECK_STEP_MS`. */
  readonly stepMs?: number;
}

class CheckFailure extends Error {}

function fail(why: string): never {
  throw new CheckFailure(why);
}

/** JSON with each object's keys sorted: bodies compare whatever order their fields came in. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(',')}}`;
  }
  return value === undefined ? 'undefined' : JSON.stringify(value);
}

function same(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

/** The relay's notice's `peer`, or null for any other text. */
function noticePeer(text: string): boolean | null {
  try {
    const notice = JSON.parse(text) as { t?: unknown; peer?: unknown } | null;
    return notice !== null && notice.t === 'state' && typeof notice.peer === 'boolean' ? notice.peer : null;
  } catch {
    return null;
  }
}

interface Heard<T> {
  readonly value: T;
  /** When it came, by the page's clock. */
  readonly at: number;
}

interface TvFrame {
  readonly body: RelayTvBody | null;
  readonly bytes: number;
  readonly at: number;
}

type Wait = (what: string, done: () => boolean, limitMs?: number) => Promise<void>;

/** The phone in room A's phone seat: its open, then frames sealed to the TV's session. */
class Phone {
  readonly frames: Heard<Uint8Array>[] = [];
  /** The relay's notices: whether the tv seat is held. */
  readonly notices: Heard<boolean>[] = [];
  session: RelayPhoneSession | null = null;
  private readonly start: ReturnType<typeof startRelaySession>;
  private read = 0;
  private n = 0;

  constructor(
    readonly socket: PhoneSocket,
    tvKey: Uint8Array,
    now: () => number,
  ) {
    socket.binaryType = 'arraybuffer';
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') {
        const peer = noticePeer(event.data);
        if (peer !== null) this.notices.push({ value: peer, at: now() });
      } else if (event.data instanceof ArrayBuffer) {
        this.frames.push({ value: new Uint8Array(event.data), at: now() });
      }
    };
    this.start = startRelaySession(tvKey);
  }

  /** The open sent, the TV's accept opened: the TV's hello. */
  async join(wait: Wait): Promise<RelayTvBody | null> {
    this.socket.send(this.start.frame);
    await wait("the TV's accept", () => this.ready());
    const accepted = this.start.accept(this.frames[this.read++]!.value);
    if (accepted === null) fail("the TV's first frame is not an accept of the phone's open");
    this.session = accepted.session;
    return readTvBody(new TextDecoder().decode(accepted.body));
  }

  /** Seals `body` with the next request number, which it returns. */
  send(body: Record<string, unknown>): number {
    const n = ++this.n;
    const sealed = this.sealer().seal(utf8(JSON.stringify(Object.assign({}, body, { n }))));
    this.socket.send(sealed);
    return n;
  }

  ready(): boolean {
    return this.frames.length > this.read;
  }

  /** The next frame from the TV, opened. */
  take(): TvFrame {
    const frame = this.frames[this.read++]!;
    const plain = this.sealer().open(frame.value);
    return { body: plain === null ? null : readTvBody(new TextDecoder().decode(plain)), bytes: frame.value.length, at: frame.at };
  }

  async next(wait: Wait, limitMs?: number): Promise<TvFrame> {
    await wait('a frame from the TV', () => this.ready(), limitMs);
    return this.take();
  }

  sealer(): RelayPhoneSession {
    return this.session ?? fail('the phone has no session');
  }
}

/**
 * Runs every check against the relay at `options.base`, in `RELAY_CHECK_NAMES`' order. Each result's
 * `ms` is its time; for `relay.accept` the handshake's, for `relay.burst` the whole burst's, for
 * `relay.bye` and `relay.left` the time since the close, for `relay.end` the time after room B's
 * `exp`. After the first failure the rest are "not run". Both sessions are closed at the end.
 */
export async function checkRelay(options: RelayCheckOptions): Promise<VectorResult[]> {
  const now = options.now ?? ((): number => Date.now());
  const burst = options.burst ?? RELAY_CHECK_BURST;
  const endMs = options.endMs ?? RELAY_CHECK_END_MS;
  const stepMs = options.stepMs ?? RELAY_CHECK_STEP_MS;

  // Room B first: its end is checked last.
  const ender = options.session();
  const ends: Heard<string>[] = [];
  ender.on('ended', (value) => ends.push({ value: value.why, at: now() }));
  const tv = options.session();
  const links: RelaySessionEvents['link'][] = [];
  const hellos: RelaySessionEvents['hello'][] = [];
  const requests: RelaySessionEvents['request'][] = [];
  const tvEnds: string[] = [];
  tv.on('link', (value) => links.push(value));
  tv.on('hello', (value) => hellos.push(value));
  tv.on('request', (value) => requests.push(value));
  tv.on('ended', (value) => tvEnds.push(value.why));

  /** What ends every wait at once: a dead worker, or room A's end. */
  const trouble = (): string | null => {
    const errors = options.workerErrors();
    if (errors.length > 0) return `a companion worker failed: ${errors[0]}`;
    if (tvEnds.length > 0) return `room A ended: ${tvEnds[0]}`;
    return null;
  };
  const wait: Wait = (what, done, limitMs = stepMs) =>
    new Promise((resolve, reject) => {
      const until = now() + limitMs;
      const look = (): void => {
        const problem = trouble();
        if (problem !== null) reject(new CheckFailure(problem));
        else if (done()) resolve();
        else if (now() >= until) reject(new CheckFailure(`waited ${limitMs} ms for ${what}`));
        else setTimeout(look, POLL_MS);
      };
      look();
    });

  const results: VectorResult[] = [];
  let failed = false;
  const step = async (name: RelayCheckName, run: () => Promise<number | void>): Promise<void> => {
    if (failed) {
      results.push({ name, ok: false, detail: 'not run: an earlier check failed', ms: 0 });
      return;
    }
    const started = now();
    try {
      const ms = await run();
      results.push({ name, ok: true, detail: '', ms: typeof ms === 'number' ? ms : now() - started });
    } catch (error) {
      failed = true;
      // A dead worker or room A's end explains what the step saw after it: under load the room's
      // end can land between a wait and the step's next call (`take` then answers false).
      const detail = trouble() ?? (error instanceof Error ? error.message : String(error));
      results.push({ name, ok: false, detail, ms: now() - started });
    }
  };

  const held: { phone: Phone | null; room: string; tvKey: Uint8Array | null; endExp: number; closedAt: number; hello: number } = {
    phone: null,
    room: '',
    tvKey: null,
    endExp: 0,
    closedAt: 0,
    hello: 0,
  };
  const phone = (): Phone => held.phone ?? fail('no phone joined');
  /** The phone's next frame must be `body`. */
  const expectBody = async (body: RelayTvBody): Promise<void> => {
    const frame = await phone().next(wait);
    if (!same(frame.body, body)) fail(`the phone read ${canonical(frame.body)}, not ${canonical(body)}`);
  };

  try {
    await step('relay.open', async () => {
      const b = await ender.open(options.base, 'en');
      if (!b.ok) fail(`room B: ${b.failure}`);
      held.endExp = b.exp;
      const a = await tv.open(options.base, 'ar');
      if (!a.ok) fail(`room A: ${a.failure}`);
      if (!ROOM_ID.test(a.room) || !ROOM_ID.test(b.room) || a.room === b.room) fail(`rooms ${a.room} and ${b.room}`);
      const key = fromBase64Url(a.key);
      if (key === null || key.length !== TV_KEY_BYTES) fail(`room A's key ${a.key}`);
      held.room = a.room;
      held.tvKey = key;
    });

    await step('relay.link', async () => {
      await wait("the tv seat's link", () => links.length > 0);
      if (!same(links[0], { connected: true, peer: false })) fail(`the first link is ${canonical(links[0])}`);
    });

    await step('relay.join', async () => {
      const seat = toBase64Url(randomBytes(SEAT_KEY_BYTES));
      const url = `${options.base.replace(/^http/, 'ws')}/v1/rooms/${held.room}/phone?key=${seat}`;
      const joined = new Phone(options.socket(url), held.tvKey ?? fail('no room key'), now);
      held.phone = joined;
      await wait("the relay's notice to the phone", () => joined.notices.length > 0);
      if (!joined.notices[0]!.value) fail('the relay told the phone the tv seat is empty');
      await wait('the phone at the TV', () => links.some((link) => link.connected && link.peer));
    });

    await step('relay.accept', async () => {
      const started = now();
      const hello = await phone().join(wait);
      if (!same(hello, { k: 'hello', v: 1, lang: 'ar' })) fail(`the TV's hello is ${canonical(hello)}`);
      return now() - started;
    });

    await step('relay.hello', async () => {
      const session = phone().sealer();
      held.hello = phone().send({ k: 'hello', v: 1, lang: 'en', np: toBase64Url(session.reveal) });
      await wait('the hello at the app', () => hellos.length > 0);
      if (!same(hellos[0], { session: 1, sas: session.sas, lang: 'en', via: 'qr' })) fail(`the app heard ${canonical(hellos[0])}`);
    });

    await step('relay.take', async () => {
      if (!(await tv.take(1))) fail('take answered false');
      await expectBody({ k: 'ack', re: held.hello });
    });

    await step('relay.key', async () => {
      const n = phone().send({ k: 'key', key: 'OK' });
      await wait('the key at the app', () => requests.length > 0);
      if (!same(requests[0], { session: 1, body: { k: 'key', n, key: 'OK' } })) fail(`the app heard ${canonical(requests[0])}`);
      if (!(await tv.answer({ k: 'ack', re: n }))) fail('answer answered false');
      await expectBody({ k: 'ack', re: n });
    });

    await step('relay.page', async () => {
      const n = phone().send({ k: 'lineup', of: { t: 'sources' }, from: 0 });
      await wait('the page request at the app', () => requests.length > 1);
      if (!same(requests[1], { session: 1, body: { k: 'lineup', n, of: { t: 'sources' }, from: 0 } })) fail(`the app heard ${canonical(requests[1])}`);
      const rows: RelayRow[] = [];
      for (let i = 0; i < RELAY_CHECK_PAGE_ROWS; i++) rows.push({ t: 'item', key: `x:s1:live:${i}`, kind: 'live', name: LONG_NAME });
      if (!(await tv.answer({ k: 'lineup', re: n, total: RELAY_CHECK_PAGE_ROWS, from: 0, rows }))) fail('answer answered false');
      const page = await phone().next(wait);
      const body = page.body;
      if (body === null || body.k !== 'lineup') fail(`the phone read ${canonical(body)}, not a page`);
      const cut = body.rows.length;
      if (cut < RELAY_CHECK_PAGE_MIN || cut >= RELAY_CHECK_PAGE_ROWS) fail(`a page of ${cut} rows`);
      if (!same(body, { k: 'lineup', re: n, total: RELAY_CHECK_PAGE_ROWS, from: 0, rows: rows.slice(0, cut) })) fail(`the page's ${cut} rows are not the first ${cut}`);
      if (page.bytes > RELAY_FRAME_LIMIT_BYTES) fail(`a frame of ${page.bytes} bytes`);
    });

    await step('relay.burst', async () => {
      const joined = phone();
      const linksBefore = links.length;
      const noticesBefore = joined.notices.length;
      const started = now();
      const calls: Promise<boolean>[] = [];
      for (let i = 0; i < burst; i++) calls.push(tv.field({ f: i + 1, input: 'text', label: '', value: String(i), max: 10 }));
      const sent = await Promise.all(calls);
      if (sent.some((ok) => !ok)) fail('a field call answered false');
      for (let i = 0; i < burst; i++) {
        await wait('the burst', () => joined.ready() || links.length !== linksBefore || joined.notices.length !== noticesBefore);
        if (links.length !== linksBefore) fail(`the TV's socket dropped after ${i} of ${burst} frames: ${canonical(links.slice(linksBefore))}`);
        if (joined.notices.length !== noticesBefore) fail(`the relay told the phone the TV left after ${i} of ${burst} frames`);
        const frame = joined.take();
        if (!same(frame.body, { k: 'field', f: i + 1, input: 'text', label: '', value: String(i), max: 10 })) fail(`frame ${i} of the burst is ${canonical(frame.body)}`);
      }
      return now() - started;
    });

    await step('relay.bye', async () => {
      held.closedAt = now();
      tv.close();
      const frame = await phone().next(wait, 2 * RELAY_CLOSE_GRACE_MS);
      if (!same(frame.body, { k: 'bye' })) fail(`the TV's last frame is ${canonical(frame.body)}`);
      const ms = frame.at - held.closedAt;
      if (ms >= RELAY_CLOSE_GRACE_MS) fail(`the bye came ${ms} ms after the close: the worker ends at ${RELAY_CLOSE_GRACE_MS} ms`);
      return ms;
    });

    await step('relay.left', async () => {
      const joined = phone();
      await wait("the relay's word that the TV left", () => joined.notices.some((notice) => !notice.value), 2 * RELAY_CLOSE_GRACE_MS);
      const left = joined.notices.filter((notice) => !notice.value)[0]!;
      const ms = left.at - held.closedAt;
      if (ms >= RELAY_CLOSE_GRACE_MS) fail(`the TV left ${ms} ms after the close: its socket ended with the worker (${RELAY_CLOSE_GRACE_MS} ms), not by its own close`);
      return ms;
    });

    await step('relay.end', async () => {
      await wait("room B's end", () => ends.length > 0, Math.max(0, held.endExp + endMs - now()));
      const end = ends[0]!;
      if (end.value !== 'time') fail(`room B ended: ${end.value}`);
      const late = end.at - held.endExp;
      if (late < -RELAY_CHECK_SKEW_MS) fail(`room B ended ${-late} ms before its exp`);
      if (late > endMs) fail(`room B ended ${late} ms after its exp`);
      return late;
    });
  } finally {
    tv.close();
    ender.close();
    held.phone?.socket.close(1000);
  }
  return results;
}
