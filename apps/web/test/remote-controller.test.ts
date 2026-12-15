import type { BoxKeyPair, RelayTvSession } from '@lablo/crypto';
import { acceptRelaySession, boxKeyPairFromSecretKey, fromBase64Url, toBase64Url, utf8 } from '@lablo/crypto';
import { RELAY_CLOSE, RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import type { RelayPhoneBody } from '@lablo/protocol/relay-frames';
import { RELAY_HELPER_NAME_MAX, readPhoneBody } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { PhoneEndReason, PhoneSocket, PhoneTimers } from '../src/remote/phone-relay';
import type { FormValues } from '../src/phone/form';
import { EMPTY_VALUES } from '../src/phone/form';
import { PHONE_ADD_TIMEOUT_MS, PHONE_PENDING_MAX } from '../src/remote/phone-relay';
import type { HelperStore, HelperTv } from '../src/remote/helper-store';
import type { RelayKnock, RelayRoomOpen } from '../src/remote/relay-http';
import type { RemoteDeps } from '../src/remote/remote';
import { PHONE_KNOCK_WAIT_MS, startHelpers, startRemote } from '../src/remote/remote';
import type { SeatStorage } from '../src/remote/seats';
import { SEATS_KEY, Seats } from '../src/remote/seats';
import type { HelperEnd, LineupReread, RemoteEvent } from '../src/remote/state';

/**
 * The remote page's controller (RELAY step 77d2): the fragment, the seat key, the phone's client
 * joined with the page's socket, its events in the page's terms, and the seat key dropped at the
 * ends that leave it useless. A fake relay and a TV played by hand, as apps/web/test/phone-relay.test.ts.
 */

const BASE = 'http://127.0.0.1:8790';
const ROOM = 'R'.repeat(21) + 'A';
const T: BoxKeyPair = boxKeyPairFromSecretKey(new Uint8Array(32).fill(5));
const KEY = toBase64Url(T.publicKey);
const HASH = `#r=${ROOM}&k=${KEY}`;

class FakeSocket implements PhoneSocket {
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
  /** The socket opens and the relay says who's there. */
  held(tv: boolean): void {
    this.onopen?.({});
    this.onmessage?.({ data: JSON.stringify({ t: 'state', peer: tv, exp: 1_800_000_000_000 }) });
  }
  /** The relay's notice alone (the socket open already): whether the TV holds its seat. */
  notice(tv: boolean): void {
    this.onmessage?.({ data: JSON.stringify({ t: 'state', peer: tv, exp: 1_800_000_000_000 }) });
  }
  frame(bytes: Uint8Array): void {
    this.onmessage?.({ data: bytes.slice().buffer });
  }
  drop(code: number): void {
    this.onclose?.({ code });
  }
}

class Storage implements SeatStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  rooms(): string[] {
    return Object.keys(JSON.parse(this.items.get(SEATS_KEY) ?? '{}') as object);
  }
}

function setup(hash = HASH, rereads?: () => readonly LineupReread[], extra: Partial<RemoteDeps> = {}) {
  const sockets: FakeSocket[] = [];
  const events: RemoteEvent[] = [];
  const storage = new Storage();
  let lang = 'en';
  const remote = startRemote(hash, {
    ...extra,
    base: BASE,
    lang: () => lang,
    seats: new Seats(storage),
    socket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    dispatch: (event) => events.push(event),
    rereads,
    // Timers that never run: no connect limit, no retry (phone-relay.test.ts covers those). A test may hold them to run one.
    timers: extra.timers ?? { now: () => 1000, set: () => null, clear: () => undefined },
  });
  const socket = (): FakeSocket => sockets[sockets.length - 1]!;
  return { remote, sockets, socket, events, storage, setLang: (next: string) => (lang = next) };
}

/** The TV's side of one handshake on `socket`: accepts the phone's open, reads its hello. */
function accept(socket: FakeSocket, hello: object = { k: 'hello', v: 1, lang: 'en' }): RelayTvSession {
  const accepted = acceptRelaySession(T, socket.sent[socket.sent.length - 1]!, utf8(JSON.stringify(hello)));
  if (accepted === null) throw new Error('not an open');
  socket.frame(accepted.frame);
  return accepted.session;
}

function read(session: RelayTvSession, frame: Uint8Array): RelayPhoneBody | null {
  const body = session.open(frame);
  return body === null ? null : readPhoneBody(new TextDecoder().decode(body));
}

/** Up to the TV's take: the session, the TV's key. */
function taken(s: ReturnType<typeof setup>): RelayTvSession {
  s.socket().held(true);
  const session = accept(s.socket());
  const hello = read(session, s.socket().sent[s.socket().sent.length - 1]!);
  if (hello === null || hello.k !== 'hello') throw new Error('no hello');
  s.socket().frame(session.seal(utf8(JSON.stringify({ k: 'ack', re: hello.n }))));
  return session;
}

describe("the remote page's controller", () => {
  it.each([
    ['no fragment', ''],
    ['a bare #', '#'],
  ])('shows the typed code’s field for %s (RELAY step 78a2a), and opens nothing', (_, hash) => {
    const s = setup(hash);
    expect(s.events).toEqual([{ type: 'code' }]);
    expect(s.sockets).toEqual([]);
    s.remote.rejoin();
    s.remote.close();
    expect(s.sockets).toEqual([]);
    expect(s.events).toEqual([{ type: 'code' }]);
  });

  it.each([
    ['a link without its key', `#r=${ROOM}`],
    ['a malformed one', `#r=${ROOM}&k=short`],
    ['a key of low order (join refuses it)', `#r=${ROOM}&k=${'A'.repeat(43)}`],
    ['a key that is not canonical base64url (join refuses it)', `#r=${ROOM}&k=${KEY.slice(0, 42)}${KEY.endsWith('F') ? 'G' : 'F'}`],
  ])('says the link doesn’t work for %s, and opens nothing', (_, hash) => {
    const s = setup(hash);
    expect(s.events).toEqual([{ type: 'bad' }]);
    expect(s.sockets).toEqual([]);
    expect(s.storage.rooms()).toEqual([]);
    s.remote.rejoin();
    s.remote.close();
    expect(s.sockets).toEqual([]);
    expect(s.events).toEqual([{ type: 'bad' }]);
  });

  it("takes the phone seat with the room's stored seat key, and says it joined", () => {
    const s = setup();
    expect(s.events).toEqual([{ type: 'join' }]);
    expect(s.sockets).toHaveLength(1);
    expect(s.storage.rooms()).toEqual([ROOM]);
    const seat = (JSON.parse(s.storage.items.get(SEATS_KEY)!) as Record<string, { seat: string }>)[ROOM]!.seat;
    expect(s.socket().url).toBe(`ws://127.0.0.1:8790/v1/rooms/${ROOM}/phone?key=${seat}`);
  });

  it('passes the link, the six digits, the take and the TV’s field on, in the page’s terms', () => {
    const s = setup();
    s.socket().held(false);
    expect(s.events.slice(1)).toEqual([{ type: 'link', connected: true, tv: false }]);
    s.socket().onmessage?.({ data: JSON.stringify({ t: 'state', peer: true, exp: 1_800_000_000_000 }) });
    const session = accept(s.socket());
    const hello = read(session, s.socket().sent[s.socket().sent.length - 1]!);
    expect(hello).toMatchObject({ k: 'hello', v: 1, lang: 'en' });
    // The TV's six digits, from the reveal the phone committed to: the page shows the same.
    const sas = session.confirm(fromBase64Url((hello as { np: string }).np)!);
    expect(sas).toMatch(/^\d{6}$/);
    expect(s.events.slice(2)).toEqual([{ type: 'link', connected: true, tv: true }, { type: 'hello', sas, lang: 'en', sound: [] }]);
    s.socket().frame(session.seal(utf8(JSON.stringify({ k: 'ack', re: (hello as { n: number }).n }))));
    expect(s.events.at(-1)).toEqual({ type: 'taken', sas });
    s.socket().frame(session.seal(utf8(JSON.stringify({ k: 'field', f: 1, input: 'text', label: 'Search', value: 'ne', max: 64 }))));
    expect(s.events.at(-1)).toEqual({ type: 'field', field: { f: 1, input: 'text', label: 'Search', value: 'ne', max: 64 } });
    s.socket().drop(1006);
    expect(s.events.at(-1)).toEqual({ type: 'link', connected: false, tv: false });
  });

  it("sends a pad key on the taken session and passes the TV's answer on: taken, or refused (step 78b1)", async () => {
    const s = setup();
    const tv = taken(s);
    const count = s.events.length;
    s.remote.key('DOWN');
    const first = read(tv, s.socket().sent[s.socket().sent.length - 1]!);
    expect(first).toEqual({ k: 'key', n: 2, key: 'DOWN' });
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 2 }))));
    await Promise.resolve();
    s.remote.key('OK');
    const second = read(tv, s.socket().sent[s.socket().sent.length - 1]!);
    expect(second).toEqual({ k: 'key', n: 3, key: 'OK' });
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 3, why: 'refused' }))));
    await Promise.resolve();
    expect(s.events.slice(count)).toEqual([
      { type: 'keyAnswer', taken: true },
      { type: 'keyAnswer', taken: false },
    ]);
  });

  it("passes on the sound buttons the TV takes, sends each as its own request, and passes the answer on (step 96x)", async () => {
    const s = setup();
    s.socket().held(true);
    accept(s.socket(), { k: 'hello', v: 1, lang: 'en', sound: ['up', 'down', 'mute'] });
    expect(s.events.filter((e) => e.type === 'hello')).toMatchObject([{ sound: ['up', 'down', 'mute'] }]);
    const t = setup();
    const tv = taken(t);
    const count = t.events.length;
    const answered = t.remote.sound('mute');
    expect(read(tv, t.socket().sent[t.socket().sent.length - 1]!)).toEqual({ k: 'sound', n: 2, op: 'mute' });
    t.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 2 }))));
    await answered;
    void t.remote.sound('up');
    expect(read(tv, t.socket().sent[t.socket().sent.length - 1]!)).toEqual({ k: 'sound', n: 3, op: 'up' });
    t.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 3, why: 'refused' }))));
    await Promise.resolve();
    expect(t.events.slice(count)).toEqual([
      { type: 'soundAnswer', taken: true },
      { type: 'soundAnswer', taken: false },
    ]);
  });

  it("sends the box's text for the TV's field, one in flight, the newest when the answer comes (step 78c)", async () => {
    const s = setup();
    const tv = taken(s);
    const got: unknown[] = [];
    // Each frame opens once (the replay guard), so they are read as they come.
    const sent = (): unknown[] => {
      while (before + got.length < s.socket().sent.length) got.push(read(tv, s.socket().sent[before + got.length]!));
      return got;
    };
    const field = (body: object): void => s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'field', label: 'Search', value: '', max: 40, ...body }))));
    const answer = async (body: object): Promise<void> => {
      s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', ...body }))));
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    const before = s.socket().sent.length;
    s.remote.type('x');
    s.remote.submit();
    expect(sent()).toEqual([]);
    field({ f: 4, input: 'text' });
    s.remote.type('n');
    s.remote.type('ne');
    s.remote.type('new');
    expect(sent()).toEqual([{ k: 'text', n: 2, f: 4, text: 'n', done: false }]);
    const count = s.events.length;
    await answer({ re: 2 });
    expect(sent()[1]).toEqual({ k: 'text', n: 3, f: 4, text: 'new', done: false });
    s.remote.type('news');
    s.remote.submit();
    await answer({ re: 3, why: 'refused' });
    expect(sent()[2]).toEqual({ k: 'text', n: 4, f: 4, text: 'news', done: true });
    await answer({ re: 4, why: 'missing' });
    expect(sent()).toHaveLength(3);
    expect(s.events.slice(count)).toEqual([
      { type: 'textAnswer', taken: true },
      { type: 'textAnswer', taken: false },
    ]);
  });

  it('keeps a waiting Done when more is typed: the newest text goes with it', async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    const sent = (): unknown[] => s.socket().sent.slice(before).map((frame) => read(tv, frame));
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'field', f: 1, input: 'text', label: '', value: '', max: 40 }))));
    s.remote.type('n');
    s.remote.submit();
    s.remote.type('ne');
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 2 }))));
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(sent()).toEqual([
      { k: 'text', n: 2, f: 1, text: 'n', done: false },
      { k: 'text', n: 3, f: 1, text: 'ne', done: true },
    ]);
  });

  it("sends Enter on a box not typed in as null, drops a waiting text at a new field, and types nothing with none", async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    const got: unknown[] = [];
    const sent = (): unknown[] => {
      while (before + got.length < s.socket().sent.length) got.push(read(tv, s.socket().sent[before + got.length]!));
      return got;
    };
    const field = (body: object): void => s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'field', label: '', value: '', max: 64, ...body }))));
    field({ f: 1, input: 'password' });
    s.remote.submit();
    expect(sent()).toEqual([{ k: 'text', n: 2, f: 1, text: null, done: true }]);
    s.remote.type('secret');
    field({ f: 2, input: 'text', value: 'me' });
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 2 }))));
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(sent()).toHaveLength(1);
    s.remote.submit();
    expect(sent()[1]).toEqual({ k: 'text', n: 3, f: 2, text: null, done: true });
    field({ f: 3, input: 'none', max: 0 });
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: 3 }))));
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    s.remote.type('x');
    s.remote.submit();
    expect(sent()).toHaveLength(2);
  });

  it('searches each change, one page in flight and the newest next; a blank text drops what waits (step 78d)', async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    const got: unknown[] = [];
    const sent = (): unknown[] => {
      while (before + got.length < s.socket().sent.length) got.push(read(tv, s.socket().sent[before + got.length]!));
      return got;
    };
    const answer = async (body: object): Promise<void> => {
      s.socket().frame(tv.seal(utf8(JSON.stringify(body))));
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    const count = s.events.length;
    s.remote.search('   ');
    expect(sent()).toEqual([]);
    s.remote.search('n');
    s.remote.search('ne');
    s.remote.search('new');
    expect(sent()).toEqual([{ k: 'search', n: 2, query: 'n', from: 0 }]);
    // "Show more" waits for nothing: one page is on its way.
    s.remote.more('n', 50);
    await answer({ k: 'results', re: 2, total: 1, from: 0, rows: [{ t: 'item', key: 'x:s:live:1', kind: 'live', name: 'N', group: 'News' }] });
    expect(sent()[1]).toEqual({ k: 'search', n: 3, query: 'new', from: 0 });
    s.remote.search('new ');
    s.remote.search('');
    await answer({ k: 'ack', re: 3, why: 'locked' });
    expect(sent()).toHaveLength(2);
    s.remote.more('new', 50);
    expect(sent()[2]).toEqual({ k: 'search', n: 4, query: 'new', from: 50 });
    await answer({ k: 'ack', re: 4, why: 'busy' });
    // An answer with neither rows nor a reason: refused too.
    s.remote.search('news');
    expect(sent()[3]).toEqual({ k: 'search', n: 5, query: 'news', from: 0 });
    await answer({ k: 'ack', re: 5 });
    expect(s.events.slice(count)).toEqual([
      { type: 'searchAnswer', query: 'n', from: 0, total: 1, rows: [{ key: 'x:s:live:1', kind: 'live', name: 'N', group: 'News' }] },
      { type: 'searchNote', query: 'new', note: 'locked' },
      { type: 'searchNote', query: 'new', note: 'refused' },
      { type: 'searchNote', query: 'news', note: 'refused' },
    ]);
  });

  it("gives a row with no group as null, and a search with no answer as failed", async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    const count = s.events.length;
    s.remote.search('n');
    const asked = read(tv, s.socket().sent[before]!);
    expect(asked).toMatchObject({ k: 'search', query: 'n' });
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'results', re: (asked as { n: number }).n, total: 1, from: 0, rows: [{ t: 'item', key: 'x:s:movie:1', kind: 'movie', name: 'M' }] }))));
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    s.remote.search('ne');
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(s.events.slice(count).filter((e) => e.type === 'searchAnswer' || e.type === 'searchNote')).toEqual([
      { type: 'searchAnswer', query: 'n', from: 0, total: 1, rows: [{ key: 'x:s:movie:1', kind: 'movie', name: 'M', group: null }] },
      { type: 'searchNote', query: 'ne', note: 'failed' },
    ]);
  });

  it("sends a hit's tap as play, and says what the TV answered: opened, locked, missing, refused, or no answer", async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    const count = s.events.length;
    const answer = async (body: object): Promise<void> => {
      s.socket().frame(tv.seal(utf8(JSON.stringify(body))));
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    for (const why of [undefined, 'locked', 'missing', 'refused', 'bad'] as const) {
      s.remote.play('x:s:live:7', 'search');
      const asked = read(tv, s.socket().sent[s.socket().sent.length - 1]!) as { k: string; n: number; key: string };
      expect([asked.k, asked.key]).toEqual(['play', 'x:s:live:7']);
      await answer(why === undefined ? { k: 'ack', re: asked.n } : { k: 'ack', re: asked.n, why });
    }
    s.remote.play('x:s:live:9', 'lineup');
    const lined = read(tv, s.socket().sent[s.socket().sent.length - 1]!) as { n: number };
    await answer({ k: 'ack', re: lined.n, why: 'missing' });
    s.remote.play('x:s:live:8', 'search');
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(s.socket().sent.length - before).toBeGreaterThanOrEqual(7);
    expect(s.events.slice(count).filter((e) => e.type === 'played')).toEqual([
      { type: 'played', panel: 'search', note: null },
      { type: 'played', panel: 'search', note: 'locked' },
      { type: 'played', panel: 'search', note: 'missing' },
      { type: 'played', panel: 'search', note: 'refused' },
      { type: 'played', panel: 'search', note: 'refused' },
      // A channel's tap on the lineup's tab (step 78e2): its answer goes back there.
      { type: 'played', panel: 'lineup', note: 'missing' },
      { type: 'played', panel: 'search', note: 'failed' },
    ]);
  });

  /** A taken session with the TV's reader of what the page sent, and a sealed answer that settles. */
  function paging(s: ReturnType<typeof setup>) {
    const tv = taken(s);
    const before = s.socket().sent.length;
    const got: unknown[] = [];
    const sent = (): unknown[] => {
      while (before + got.length < s.socket().sent.length) got.push(read(tv, s.socket().sent[before + got.length]!));
      return got;
    };
    const answer = async (body: object): Promise<void> => {
      s.socket().frame(tv.seal(utf8(JSON.stringify(body))));
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    return { sent, answer, count: s.events.length };
  }

  const pages = (events: RemoteEvent[]): RemoteEvent[] => events.filter((e) => e.type.startsWith('lineup') || e.type.startsWith('search'));

  it("reads a view's scopes in turn, one page in flight shared with the search; a new view replaces the reads waiting (step 78e2)", async () => {
    const s = setup();
    const p = paging(s);
    const groups = { t: 'groups', src: 's' } as const;
    s.remote.lineup([{ t: 'lists' }, { t: 'sources' }]);
    expect(p.sent()).toEqual([{ k: 'lineup', n: 2, of: { t: 'lists' }, from: 0 }]);
    s.remote.search('n');
    // Home's sources still wait: a new view drops them, and its read goes after the search.
    s.remote.lineup([groups]);
    expect(p.sent()).toHaveLength(1);
    await p.answer({ k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    expect(p.sent()[1]).toEqual({ k: 'search', n: 3, query: 'n', from: 0 });
    s.remote.search('ne');
    await p.answer({ k: 'results', re: 3, total: 0, from: 0, rows: [] });
    expect(p.sent()[2]).toEqual({ k: 'lineup', n: 4, of: groups, from: 0 });
    const rows = [{ t: 'group', src: 's', name: 'News', count: 3, hidden: true }];
    await p.answer({ k: 'lineup', re: 4, total: 1, from: 0, rows });
    expect(p.sent()[3]).toEqual({ k: 'search', n: 5, query: 'ne', from: 0 });
    await p.answer({ k: 'ack', re: 5, why: 'refused' });
    expect(p.sent()).toHaveLength(4);
    expect(pages(s.events.slice(p.count))).toEqual([
      { type: 'lineupAnswer', of: { t: 'lists' }, from: 0, total: 0, rows: [] },
      { type: 'searchAnswer', query: 'n', from: 0, total: 0, rows: [] },
      { type: 'lineupAnswer', of: groups, from: 0, total: 1, rows },
      { type: 'searchNote', query: 'ne', note: 'refused' },
    ]);
  });

  it('pages a scope in its turn, never asking a scope or the search twice at once', async () => {
    const s = setup();
    const p = paging(s);
    const news = { t: 'group', src: 's', name: 'News' } as const;
    s.remote.search('n');
    s.remote.lineupMore(news, 100);
    s.remote.lineupMore(news, 100);
    // The search's own page is in flight: its "Show more" isn't asked.
    s.remote.more('n', 50);
    expect(p.sent()).toEqual([{ k: 'search', n: 2, query: 'n', from: 0 }]);
    await p.answer({ k: 'results', re: 2, total: 60, from: 0, rows: [] });
    expect(p.sent()[1]).toEqual({ k: 'lineup', n: 3, of: news, from: 100 });
    // Now it is: it waits for the lineup's page. Another group's page waits after it.
    s.remote.more('n', 50);
    s.remote.lineupMore({ t: 'group', src: 's', name: 'Kids' }, 100);
    s.remote.lineupMore(news, 200);
    const item = { t: 'item', key: 'x:s:live:101', kind: 'live', name: 'C 101', num: 101, fav: true };
    await p.answer({ k: 'lineup', re: 3, total: 150, from: 100, rows: [item] });
    expect(p.sent()[2]).toEqual({ k: 'search', n: 4, query: 'n', from: 50 });
    await p.answer({ k: 'results', re: 4, total: 60, from: 50, rows: [] });
    expect(p.sent()[3]).toEqual({ k: 'lineup', n: 5, of: { t: 'group', src: 's', name: 'Kids' }, from: 100 });
    await p.answer({ k: 'lineup', re: 5, total: 0, from: 100, rows: [] });
    expect(p.sent()).toHaveLength(4);
    expect(pages(s.events.slice(p.count))).toContainEqual({ type: 'lineupAnswer', of: news, from: 100, total: 150, rows: [item] });
  });

  it('notes a read the TV refused, one it said is missing, and one with no answer; a plain ack is refused', async () => {
    const s = setup();
    const p = paging(s);
    const list = { t: 'list', id: 'l1' } as const;
    s.remote.lineup([list]);
    await p.answer({ k: 'ack', re: 2, why: 'missing' });
    s.remote.lineup([list]);
    await p.answer({ k: 'ack', re: 3 });
    s.remote.lineup([list]);
    await p.answer({ k: 'ack', re: 4, why: 'refused' });
    s.remote.lineup([{ t: 'sources' }]);
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(p.sent()).toHaveLength(4);
    expect(pages(s.events.slice(p.count))).toEqual([
      { type: 'lineupNote', of: list, note: 'missing' },
      { type: 'lineupNote', of: list, note: 'refused' },
      { type: 'lineupNote', of: list, note: 'refused' },
      { type: 'lineupNote', of: { t: 'sources' }, note: 'failed' },
    ]);
  });

  const picked = (events: RemoteEvent[]): RemoteEvent[] => events.filter((e) => e.type === 'editLists');

  it("reads the picker's lists in the page queue, once while asked; a new view leaves the read, and the answer is no shelf's (step 78f2b)", async () => {
    const s = setup();
    const p = paging(s);
    const news = { t: 'group', src: 's', name: 'News' } as const;
    s.remote.lineup([news]);
    s.remote.lists();
    s.remote.lists();
    // The view's page is in flight: the lists wait their turn, asked once.
    expect(p.sent()).toEqual([{ k: 'lineup', n: 2, of: news, from: 0 }]);
    // A new view drops its own reads waiting, not the picker's.
    s.remote.lineup([news]);
    await p.answer({ k: 'lineup', re: 2, total: 0, from: 0, rows: [] });
    expect(p.sent()[1]).toEqual({ k: 'lineup', n: 3, of: { t: 'lists' }, from: 0 });
    // On its way: not asked again.
    s.remote.lists();
    const rows = [
      { t: 'list', id: 'l1', name: null, count: 2 },
      { t: 'list', id: 'l2', name: 'Weekend', count: 0 },
    ];
    await p.answer({ k: 'lineup', re: 3, total: 2, from: 0, rows });
    expect(p.sent()[2]).toEqual({ k: 'lineup', n: 4, of: news, from: 0 });
    await p.answer({ k: 'lineup', re: 4, total: 0, from: 0, rows: [] });
    expect(p.sent()).toHaveLength(3);
    expect(picked(s.events.slice(p.count))).toEqual([{ type: 'editLists', rows, note: null }]);
    expect(pages(s.events.slice(p.count))).toEqual([
      { type: 'lineupAnswer', of: news, from: 0, total: 0, rows: [] },
      { type: 'lineupAnswer', of: news, from: 0, total: 0, rows: [] },
    ]);
    // Answered: asked again, it goes.
    s.remote.lists();
    expect(p.sent()[3]).toEqual({ k: 'lineup', n: 5, of: { t: 'lists' }, from: 0 });
    // Home's own lists shelf isn't the picker's read: "Show more" there still asks.
    s.remote.lineupMore({ t: 'lists' }, 0);
    await p.answer({ k: 'lineup', re: 5, total: 2, from: 0, rows });
    expect(p.sent()[4]).toEqual({ k: 'lineup', n: 6, of: { t: 'lists' }, from: 0 });
  });

  it("notes the picker's lists the TV refused, said are missing, or didn't answer; a plain ack is refused", async () => {
    const s = setup();
    const p = paging(s);
    s.remote.lists();
    await p.answer({ k: 'ack', re: 2, why: 'missing' });
    s.remote.lists();
    await p.answer({ k: 'ack', re: 3 });
    s.remote.lists();
    await p.answer({ k: 'ack', re: 4, why: 'busy' });
    s.remote.lists();
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(p.sent()).toHaveLength(4);
    expect(picked(s.events.slice(p.count))).toEqual([
      { type: 'editLists', rows: null, note: 'missing' },
      { type: 'editLists', rows: null, note: 'refused' },
      { type: 'editLists', rows: null, note: 'refused' },
      { type: 'editLists', rows: null, note: 'failed' },
    ]);
    expect(pages(s.events.slice(p.count))).toEqual([]);
  });

  const NEWS = { t: 'group', src: 's', name: 'News' } as const;
  const HIDE = { kind: 'group', change: { op: 'hide', group: { src: 's', name: 'News' } } } as const;
  const RENAME = { kind: 'channel', change: { op: 'rename', key: 'x:s:live:1', name: 'One' } } as const;
  /** `count` channel rows from `from`. */
  const rowsOf = (from: number, count: number): object[] => Array.from({ length: count }, (_, i) => ({ t: 'item', key: `x:s:live:${from + i}`, kind: 'live', name: `C ${from + i}` }));
  const edits = (events: RemoteEvent[]): RemoteEvent[] => events.filter((e) => e.type === 'edited');

  it('sends edits outside the page queue, one in flight, the next when the answer comes; a saved one reads the view again (step 78f2a)', async () => {
    let planned = 0;
    const plan: LineupReread[] = [{ of: NEWS, upto: 150 }];
    const s = setup(HASH, () => {
      planned += 1;
      return plan;
    });
    const p = paging(s);
    s.remote.lineup([NEWS]);
    s.remote.edit(HIDE);
    s.remote.edit(RENAME);
    // The page in flight doesn't hold the edit; the second edit waits for the first's answer.
    expect(p.sent()).toEqual([
      { k: 'lineup', n: 2, of: NEWS, from: 0 },
      { k: 'edit', n: 3, edit: HIDE },
    ]);
    await p.answer({ k: 'ack', re: 3 });
    expect(edits(s.events.slice(p.count))).toEqual([{ type: 'edited', note: null, reread: plan }]);
    expect(planned).toBe(1);
    // The re-read waits behind the page in flight; the next edit goes at once.
    expect(p.sent()[2]).toEqual({ k: 'edit', n: 4, edit: RENAME });
    expect(p.sent()).toHaveLength(3);
    await p.answer({ k: 'lineup', re: 2, total: 250, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()[3]).toEqual({ k: 'lineup', n: 5, of: NEWS, from: 0 });
    // A refused edit reads nothing again.
    await p.answer({ k: 'ack', re: 4, why: 'refused' });
    expect(edits(s.events.slice(p.count))[1]).toEqual({ type: 'edited', note: 'refused', reread: [] });
    expect(planned).toBe(1);
    // The re-read goes on to the rows the view showed, a page at a time, then stops.
    await p.answer({ k: 'lineup', re: 5, total: 250, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()[4]).toEqual({ k: 'lineup', n: 6, of: NEWS, from: 100 });
    await p.answer({ k: 'lineup', re: 6, total: 250, from: 100, rows: rowsOf(100, 100) });
    expect(p.sent()).toHaveLength(5);
    expect(pages(s.events.slice(p.count)).filter((e) => e.type === 'lineupAnswer')).toEqual([
      { type: 'lineupAnswer', of: NEWS, from: 0, total: 250, rows: rowsOf(0, 100) },
      { type: 'lineupAnswer', of: NEWS, from: 0, total: 250, rows: rowsOf(0, 100) },
      { type: 'lineupAnswer', of: NEWS, from: 100, total: 250, rows: rowsOf(100, 100) },
    ]);
  });

  it("ends a re-read at an empty page and at the TV's total; a new view drops its later pages; no plan reads nothing", async () => {
    let plan: LineupReread[] = [{ of: NEWS, upto: 300 }];
    const s = setup(HASH, () => plan);
    const p = paging(s);
    s.remote.edit(HIDE);
    await p.answer({ k: 'ack', re: 2 });
    expect(p.sent()[1]).toEqual({ k: 'lineup', n: 3, of: NEWS, from: 0 });
    await p.answer({ k: 'lineup', re: 3, total: 250, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()[2]).toEqual({ k: 'lineup', n: 4, of: NEWS, from: 100 });
    await p.answer({ k: 'lineup', re: 4, total: 250, from: 100, rows: [] });
    expect(p.sent()).toHaveLength(3);
    // At the total.
    s.remote.edit(HIDE);
    await p.answer({ k: 'ack', re: 5 });
    await p.answer({ k: 'lineup', re: 6, total: 100, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()).toHaveLength(5);
    // A new view while the re-read's first page is on its way: its next page isn't asked.
    s.remote.edit(HIDE);
    await p.answer({ k: 'ack', re: 7 });
    expect(p.sent()[6]).toEqual({ k: 'lineup', n: 8, of: NEWS, from: 0 });
    s.remote.lineup([{ t: 'groups', src: 's' }]);
    await p.answer({ k: 'lineup', re: 8, total: 250, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()[7]).toEqual({ k: 'lineup', n: 9, of: { t: 'groups', src: 's' }, from: 0 });
    await p.answer({ k: 'lineup', re: 9, total: 0, from: 0, rows: [] });
    expect(p.sent()).toHaveLength(8);
    // "Show more" on a scope the re-read is reading isn't asked twice.
    s.remote.edit(HIDE);
    await p.answer({ k: 'ack', re: 10 });
    s.remote.lineupMore(NEWS, 100);
    await p.answer({ k: 'lineup', re: 11, total: 250, from: 0, rows: rowsOf(0, 100) });
    expect(p.sent()[10]).toEqual({ k: 'lineup', n: 12, of: NEWS, from: 100 });
    await p.answer({ k: 'lineup', re: 12, total: 250, from: 100, rows: rowsOf(100, 100) });
    expect(p.sent()[11]).toEqual({ k: 'lineup', n: 13, of: NEWS, from: 200 });
    await p.answer({ k: 'lineup', re: 13, total: 250, from: 200, rows: rowsOf(200, 50) });
    expect(p.sent()).toHaveLength(12);
    // Nothing planned: nothing read.
    plan = [];
    s.remote.edit(HIDE);
    await p.answer({ k: 'ack', re: 14 });
    expect(p.sent()).toHaveLength(13);
    // Without a planner, nothing either.
    const bare = setup();
    const q = paging(bare);
    bare.remote.edit(HIDE);
    await q.answer({ k: 'ack', re: 2 });
    expect(q.sent()).toHaveLength(1);
    expect(edits(bare.events.slice(q.count))).toEqual([{ type: 'edited', note: null, reread: [] }]);
  });

  it('notes an edit the TV refused, said is missing or locked, and one with no answer; the other reasons are refused', async () => {
    const s = setup(HASH, () => [{ of: NEWS, upto: 1 }]);
    const p = paging(s);
    for (const [re, why] of [
      [2, 'refused'],
      [3, 'missing'],
      [4, 'locked'],
      [5, 'busy'],
      [6, 'bad'],
    ] as const) {
      s.remote.edit(RENAME);
      await p.answer({ k: 'ack', re, why });
    }
    s.remote.edit(RENAME);
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(p.sent()).toHaveLength(6);
    expect(edits(s.events.slice(p.count)).map((e) => (e.type === 'edited' ? [e.note, e.reread] : null))).toEqual([
      ['refused', []],
      ['missing', []],
      ['locked', []],
      ['refused', []],
      ['refused', []],
      ['failed', []],
    ]);
  });

  const prefsEvents = (events: RemoteEvent[]): RemoteEvent[] => events.filter((e) => e.type.startsWith('prefs'));
  const PREFS = { lang: 'en', large: false, subs: null, size: 'm', bg: 'dark', color: 'white' } as const;

  it("reads and changes a helper's settings outside the page queue, one in flight; the changes made meanwhile go together, the newest of each (step 79d2)", async () => {
    const s = setup();
    const p = paging(s);
    s.remote.lineup([NEWS]);
    s.remote.prefs();
    s.remote.prefs({ large: true });
    // A read while one is on its way asks nothing more: its answer carries the six.
    s.remote.prefs();
    s.remote.prefs({ color: 'cyan', large: false });
    s.remote.prefs({ size: 'l' });
    expect(p.sent()).toEqual([
      { k: 'lineup', n: 2, of: NEWS, from: 0 },
      { k: 'prefs', n: 3 },
    ]);
    await p.answer({ k: 'prefs', re: 3, ...PREFS });
    expect(p.sent()[2]).toEqual({ k: 'prefs', n: 4, set: { large: false, color: 'cyan', size: 'l' } });
    await p.answer({ k: 'prefs', re: 4, ...PREFS, color: 'cyan', size: 'l' });
    expect(p.sent()).toHaveLength(3);
    // Each ask says what it changes, so the page shows it until the answer.
    expect(prefsEvents(s.events.slice(p.count))).toEqual([
      { type: 'prefsAsked' },
      { type: 'prefsAnswer', values: PREFS },
      { type: 'prefsAsked', set: { large: false, color: 'cyan', size: 'l' } },
      { type: 'prefsAnswer', values: { ...PREFS, color: 'cyan', size: 'l' } },
    ]);
    // Nothing on its way: a read goes at once.
    s.remote.prefs();
    expect(p.sent()[3]).toEqual({ k: 'prefs', n: 5 });
    // A read while it goes, with no change waiting, sends nothing after it.
    s.remote.prefs();
    await p.answer({ k: 'prefs', re: 5, ...PREFS });
    expect(p.sent()).toHaveLength(4);
  });

  it("notes a helper's settings the TV refused, for any reason, and one with no answer", async () => {
    const s = setup();
    const p = paging(s);
    s.remote.prefs({ large: true });
    await p.answer({ k: 'ack', re: 2, why: 'refused' });
    s.remote.prefs();
    await p.answer({ k: 'ack', re: 3, why: 'busy' });
    s.remote.prefs({ lang: 'ar' });
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(p.sent()).toHaveLength(3);
    expect(prefsEvents(s.events.slice(p.count)).filter((e) => e.type === 'prefsNote')).toEqual([
      { type: 'prefsNote', note: 'refused' },
      { type: 'prefsNote', note: 'refused' },
      { type: 'prefsNote', note: 'failed' },
    ]);
  });

  const addEvents = (events: RemoteEvent[]): RemoteEvent[] => events.filter((e) => e.type.startsWith('add'));
  const LINK: FormValues = { ...EMPTY_VALUES, playlist: ' Lists.example/tv.m3u ', name: ' Home ', epg: ['guide.example/a.xml'] };

  it("adds a helper's source (step 79d3): the pairing page's checks, then one `add` at a time, and how it ended", async () => {
    const s = setup();
    const p = paging(s);
    // The checks refuse: the problems, nothing sent.
    s.remote.add('xtream', { ...EMPTY_VALUES, server: 'panel.example' });
    expect(p.sent()).toEqual([]);
    s.remote.add('m3u', LINK);
    // One on its way: another asks nothing.
    s.remote.add('m3u', LINK);
    expect(p.sent()).toEqual([{ k: 'add', n: 2, payload: { v: 1, source: { type: 'm3u', url: 'http://lists.example/tv.m3u' }, name: 'Home', epg: ['http://guide.example/a.xml'] } }]);
    await p.answer({ k: 'added', re: 2, status: 'ok', pin: true });
    s.remote.add('xtream', { ...EMPTY_VALUES, server: 'http://panel.example', username: 'ali', password: 'nope' });
    expect(p.sent()[1]).toEqual({ k: 'add', n: 3, payload: { v: 1, source: { type: 'xtream', server: 'http://panel.example', username: 'ali', password: 'nope' } } });
    await p.answer({ k: 'added', re: 3, status: 'auth_failed' });
    s.remote.add('m3u', LINK);
    await p.answer({ k: 'added', re: 4, status: 'ok' });
    expect(addEvents(s.events.slice(p.count))).toEqual([
      { type: 'addProblems', problems: { username: 'required', password: 'required' } },
      { type: 'addSent' },
      { type: 'addEnd', end: 'pin' },
      { type: 'addSent' },
      { type: 'addEnd', end: 'auth_failed' },
      { type: 'addSent' },
      { type: 'addEnd', end: 'ok' },
    ]);
  });

  it("ends a helper's add the TV refused by its reason, one with no answer `failed`, and one past the long wait `long`", async () => {
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const s = setup(HASH, undefined, { timers: { now: () => 1000, set: (fn: () => void, ms: number) => timers.push({ fn, ms }), clear: () => undefined } });
    const p = paging(s);
    const ends: string[] = [];
    for (const why of ['busy', 'bad', 'refused', 'locked', undefined]) {
      s.remote.add('m3u', LINK);
      await p.answer(why === undefined ? { k: 'ack', re: p.sent().length + 1 } : { k: 'ack', re: p.sent().length + 1, why });
    }
    s.remote.add('m3u', LINK);
    timers.filter((t) => t.ms === PHONE_ADD_TIMEOUT_MS).pop()!.fn();
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    s.remote.add('m3u', LINK);
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    for (const event of addEvents(s.events.slice(p.count))) if (event.type === 'addEnd') ends.push(event.end);
    expect(ends).toEqual(['busy', 'bad', 'refused', 'refused', 'refused', 'long', 'failed']);
  });

  it("settles a key's promise on the TV's answer, or on its loss, so a held key's next waits for it (step 78h2)", async () => {
    const s = setup();
    const tv = taken(s);
    let answered = false;
    void s.remote.key('DOWN').then(() => {
      answered = true;
    });
    const sent = read(tv, s.socket().sent[s.socket().sent.length - 1]!) as { n: number };
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(answered).toBe(false);
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: sent.n }))));
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(answered).toBe(true);
    let lost = false;
    void s.remote.key('UP').then(() => {
      lost = true;
    });
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(lost).toBe(true);
    // No link at all: settled at once.
    await expect(setup('').remote.key('OK')).resolves.toBeUndefined();
  });

  it('says nothing of a key with no answer: before the take, or lost with the link', async () => {
    const s = setup();
    s.socket().held(true);
    const count = s.events.length;
    const sent = s.socket().sent.length;
    s.remote.key('UP');
    await Promise.resolve();
    expect(s.socket().sent).toHaveLength(sent);
    taken(s);
    const before = s.events.length;
    s.remote.key('UP');
    s.socket().drop(1006);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(s.events.slice(before)).toEqual([{ type: 'link', connected: false, tv: false }]);
    expect(s.events.slice(count).filter((e) => e.type === 'keyAnswer')).toEqual([]);
  });

  it('sends no key or text from a link that doesn’t work, nor from the typed code’s field', () => {
    for (const hash of ['', `#r=${ROOM}`]) {
      const s = setup(hash);
      s.remote.key('OK');
      void s.remote.sound('mute');
      s.remote.type('a');
      s.remote.submit();
      expect(s.sockets).toEqual([]);
    }
  });

  it("passes the TV's language from its hello on, for the TV's own words (step 78h1)", () => {
    const s = setup();
    s.socket().held(true);
    accept(s.socket(), { k: 'hello', v: 1, lang: 'ar' });
    expect(s.events.filter((e) => e.type === 'hello')).toEqual([{ type: 'hello', sas: expect.stringMatching(/^\d{6}$/) as unknown as string, lang: 'ar', sound: [] }]);
  });

  it('joins in the page’s language at the time', () => {
    const s = setup();
    s.socket().drop(RELAY_CLOSE.replaced);
    // The page switched to Arabic, then "Use it here".
    s.setLang('ar');
    s.remote.rejoin();
    s.socket().held(true);
    const session = accept(s.socket());
    expect(read(session, s.socket().sent[s.socket().sent.length - 1]!)).toMatchObject({ k: 'hello', lang: 'ar' });
  });

  const drops: [number, PhoneEndReason][] = [
    [RELAY_CLOSE.ended, 'time'],
    [RELAY_CLOSE.noRoom, 'gone'],
    [RELAY_CLOSE.seatTaken, 'taken'],
    [RELAY_CLOSE.badRequest, 'refused'],
  ];
  it.each(drops)('drops the seat key at a close with %i (%s): it can’t be used again', (code, why) => {
    const s = setup();
    s.socket().drop(code);
    expect(s.events.at(-1)).toEqual({ type: 'ended', why });
    expect(s.storage.rooms()).toEqual([]);
  });

  it('keeps the seat key when this seat key connected elsewhere (replaced), and rejoins with it', () => {
    const s = setup();
    const url = s.socket().url;
    s.socket().drop(RELAY_CLOSE.replaced);
    expect(s.events.at(-1)).toEqual({ type: 'ended', why: 'replaced' });
    expect(s.storage.rooms()).toEqual([ROOM]);
    s.remote.rejoin();
    expect(s.sockets).toHaveLength(2);
    expect(s.socket().url).toBe(url);
    expect(s.events.at(-1)).toEqual({ type: 'join' });
  });

  it('keeps the seat key when the TV declines, says bye, or speaks a newer version', () => {
    const declined = setup();
    declined.socket().held(true);
    const session = accept(declined.socket());
    const hello = read(session, declined.socket().sent[declined.socket().sent.length - 1]!) as { n: number };
    declined.socket().frame(session.seal(utf8(JSON.stringify({ k: 'ack', re: hello.n, why: 'refused' }))));
    expect(declined.events.at(-1)).toEqual({ type: 'ended', why: 'declined' });
    expect(declined.storage.rooms()).toEqual([ROOM]);

    const bye = setup();
    const tv = taken(bye);
    bye.socket().frame(tv.seal(utf8('{"k":"bye"}')));
    expect(bye.events.at(-1)).toEqual({ type: 'ended', why: 'bye' });
    expect(bye.storage.rooms()).toEqual([ROOM]);

    const version = setup();
    version.socket().held(true);
    accept(version.socket(), { k: 'hello', v: 2, lang: 'en' });
    expect(version.events.at(-1)).toEqual({ type: 'ended', why: 'version' });
    expect(version.storage.rooms()).toEqual([ROOM]);
  });

  it('closes: a bye once the hello went, then nothing more', () => {
    const s = setup();
    const tv = taken(s);
    const socket = s.socket();
    const count = s.events.length;
    s.remote.close();
    expect(read(tv, socket.sent[socket.sent.length - 1]!)).toEqual({ k: 'bye' });
    expect(socket.closes).toEqual([1000]);
    expect(s.events).toHaveLength(count);
    expect(s.storage.rooms()).toEqual([ROOM]);
  });

  it('closes before the handshake without a frame', () => {
    const s = setup();
    s.socket().held(false);
    s.remote.close();
    expect(s.socket().sent).toEqual([]);
    expect(s.socket().closes).toEqual([1000]);
  });

  it('rejoins after a close (the page back from the back-forward cache) with the same seat key and a new open', () => {
    const s = setup();
    taken(s);
    const url = s.socket().url;
    s.remote.close();
    s.remote.rejoin();
    expect(s.sockets).toHaveLength(2);
    expect(s.socket().url).toBe(url);
    s.socket().held(true);
    // A new open: 65 bytes, type 1.
    expect(s.socket().sent).toHaveLength(1);
    expect(s.socket().sent[0]![0]).toBe(1);
    expect(s.socket().sent[0]).toHaveLength(65);
  });

  it('takes a new seat key on a rejoin after one was dropped', () => {
    const s = setup();
    const url = s.socket().url;
    s.socket().drop(RELAY_CLOSE.seatTaken);
    s.remote.rejoin();
    expect(s.socket().url).not.toBe(url);
    expect(s.storage.rooms()).toEqual([ROOM]);
  });
});

describe('"Keep this phone as a helper" (step 79a3)', () => {
  /** The TV's helper key in a `trusted` answer. */
  const TV_KEY = toBase64Url(new Uint8Array(32).fill(9));
  /** The TV's door's name in a `trusted` answer (step 79b2a). */
  const DOOR = toBase64Url(new Uint8Array(16).fill(5));
  const PAIR: BoxKeyPair = boxKeyPairFromSecretKey(new Uint8Array(32).fill(3));
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  };

  /** A store that keeps what it is given (`keeps` false: refuses), opened and closed by count. */
  function fakeStore(keeps = true) {
    const kept: HelperTv[] = [];
    const counts = { opened: 0, closed: 0 };
    const store: HelperStore = {
      keep: (tv) => {
        if (!keeps) return Promise.resolve(false);
        kept.push(tv);
        return Promise.resolve(true);
      },
      list: () => Promise.resolve(kept.slice()),
      // Step 79c1's: the ask never renames or forgets.
      rename: () => Promise.reject(new Error('not on the ask')),
      forget: () => Promise.reject(new Error('not on the ask')),
      close: () => {
        counts.closed += 1;
      },
    };
    const open = (): Promise<HelperStore | null> => {
      counts.opened += 1;
      return Promise.resolve(store);
    };
    return { kept, counts, open };
  }

  function helping(open: () => Promise<HelperStore | null>) {
    let pairs = 0;
    const s = setup(HASH, undefined, {
      helpers: open,
      keyPair: () => {
        pairs += 1;
        return PAIR;
      },
      now: () => 7000,
    });
    const tv = taken(s);
    const before = s.socket().sent.length;
    /** What the page sent since the take (each frame opened once: the session refuses a replay). */
    const got: Array<RelayPhoneBody | null> = [];
    const sent = (): Array<RelayPhoneBody | null> => {
      while (before + got.length < s.socket().sent.length) got.push(read(tv, s.socket().sent[before + got.length]!));
      return got;
    };
    const answer = async (body: object): Promise<void> => {
      s.socket().frame(tv.seal(utf8(JSON.stringify(body))));
      await settle();
    };
    const answers = (): RemoteEvent[] => s.events.filter((e) => e.type === 'helperAnswer');
    return { s, sent, answer, answers, pairs: () => pairs };
  }

  it('opens the store first, then asks with a key of its own and the name; the TV’s `trusted` is kept as its record', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    h.s.remote.trust('Noor');
    await settle();
    expect(store.counts.opened).toBe(1);
    expect(h.sent()).toEqual([{ k: 'trust', n: 2, key: toBase64Url(PAIR.publicKey), name: 'Noor' }]);
    expect(h.answers()).toEqual([]);
    await h.answer({ k: 'trusted', re: 2, key: TV_KEY, tv: 'webos', door: DOOR });
    expect(store.kept).toEqual([{ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), sk: toBase64Url(PAIR.secretKey), pk: toBase64Url(PAIR.publicKey), tvKey: TV_KEY, tv: 'webos', door: DOOR, added: 7000 }]);
    expect(h.answers()).toEqual([{ type: 'helperAnswer', note: null }]);
    expect(store.counts.closed).toBe(1);
  });

  it('keeps one key pair for every ask on this page, and a new id for each record', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    h.s.remote.trust('Noor');
    await settle();
    await h.answer({ k: 'ack', re: 2, why: 'refused' });
    h.s.remote.trust('Noor 2');
    await settle();
    await h.answer({ k: 'trusted', re: 3, key: TV_KEY, tv: 'tizen', door: DOOR });
    h.s.remote.trust('Noor 3');
    await settle();
    await h.answer({ k: 'trusted', re: 4, key: TV_KEY, tv: 'tizen', door: DOOR });
    expect(h.pairs()).toBe(1);
    expect(h.sent().map((body) => (body as { key: string }).key)).toEqual(Array(3).fill(toBase64Url(PAIR.publicKey)));
    expect(store.kept).toHaveLength(2);
    expect(store.kept[0]!.id).not.toBe(store.kept[1]!.id);
    expect(store.counts).toEqual({ opened: 3, closed: 3 });
  });

  it('says what the TV answered: refused, full, busy and locked as they are; another reason or a plain ack is refused', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    const whys = ['refused', 'full', 'busy', 'locked', 'missing', 'bad', undefined] as const;
    for (const [i, why] of whys.entries()) {
      h.s.remote.trust('Noor');
      await settle();
      await h.answer(why === undefined ? { k: 'ack', re: i + 2 } : { k: 'ack', re: i + 2, why });
    }
    expect(h.answers().map((e) => (e.type === 'helperAnswer' ? e.note : null))).toEqual(['refused', 'full', 'busy', 'locked', 'refused', 'refused', 'refused']);
    expect(store.kept).toEqual([]);
    expect(store.counts).toEqual({ opened: 7, closed: 7 });
  });

  it('says failed when no answer came: the link lost, or nothing taken', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    h.s.remote.trust('Noor');
    await settle();
    h.s.socket().drop(1006);
    await settle();
    expect(h.answers()).toEqual([{ type: 'helperAnswer', note: 'failed' }]);
    // Before a take (the link down): nothing goes, and the page hears failed.
    h.s.remote.trust('Noor');
    await settle();
    expect(h.answers()).toEqual([
      { type: 'helperAnswer', note: 'failed' },
      { type: 'helperAnswer', note: 'failed' },
    ]);
    expect(h.sent()).toHaveLength(1);
    expect(store.counts.closed).toBe(2);
  });

  it('sends nothing where the browser keeps no store, and says storage; a record it can’t keep says storage too', async () => {
    const none = helping(() => Promise.resolve(null));
    none.s.remote.trust('Noor');
    await settle();
    const thrown = helping(() => Promise.reject(new Error('no')));
    thrown.s.remote.trust('Noor');
    await settle();
    for (const h of [none, thrown]) {
      expect(h.sent()).toEqual([]);
      expect(h.answers()).toEqual([{ type: 'helperAnswer', note: 'storage' }]);
    }
    const refusing = fakeStore(false);
    const h = helping(refusing.open);
    h.s.remote.trust('Noor');
    await settle();
    await h.answer({ k: 'trusted', re: 2, key: TV_KEY, tv: 'tizen', door: DOOR });
    expect(h.answers()).toEqual([{ type: 'helperAnswer', note: 'storage' }]);
    expect(refusing.counts.closed).toBe(1);
  });

  it('asks once at a time: another ask while one waits does nothing', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    h.s.remote.trust('Noor');
    h.s.remote.trust('Other');
    await settle();
    h.s.remote.trust('Other');
    await settle();
    expect(h.sent()).toHaveLength(1);
    await h.answer({ k: 'ack', re: 2, why: 'refused' });
    h.s.remote.trust('Next');
    await settle();
    expect(h.sent().map((body) => (body as { name: string }).name)).toEqual(['Noor', 'Next']);
  });

  it('says busy when the page has as many requests waiting as it may, and sends no trust', async () => {
    const store = fakeStore();
    const h = helping(store.open);
    for (let i = 0; i < PHONE_PENDING_MAX; i += 1) void h.s.remote.key('OK');
    h.s.remote.trust('Noor');
    await settle();
    expect(h.answers()).toEqual([{ type: 'helperAnswer', note: 'busy' }]);
    expect(h.sent().map((body) => body?.k)).toEqual(Array(PHONE_PENDING_MAX).fill('key'));
    expect(store.counts).toEqual({ opened: 1, closed: 1 });
  });

  it('keeps nothing without a store: nothing goes, and the page hears storage', async () => {
    const s = setup();
    const tv = taken(s);
    const before = s.socket().sent.length;
    s.remote.trust('Noor');
    await settle();
    expect(s.socket().sent.slice(before).map((frame) => read(tv, frame))).toEqual([]);
    expect(s.events.filter((e) => e.type === 'helperAnswer')).toEqual([{ type: 'helperAnswer', note: 'storage' }]);
  });

  it('asks nothing from a link that doesn’t work', async () => {
    const store = fakeStore();
    const s = setup('#nope', undefined, { helpers: store.open });
    s.remote.trust('Noor');
    await settle();
    expect(store.counts.opened).toBe(0);
    expect(s.events.filter((e) => e.type === 'helperAnswer')).toEqual([]);
  });
});

describe("the helper's page's controller (step 79c1)", () => {
  /** This phone's helper keys for the TV (79a3's record). */
  const H: BoxKeyPair = boxKeyPairFromSecretKey(new Uint8Array(32).fill(3));
  const DOOR = toBase64Url(new Uint8Array(16).fill(5));
  /** The room the phone opens for its connect. */
  const OWN = 'H'.repeat(21) + 'A';
  const LOUNGE: HelperTv = { id: 'lounge', sk: toBase64Url(H.secretKey), pk: toBase64Url(H.publicKey), tvKey: KEY, tv: 'tizen', door: DOOR, added: 5000, name: 'Lounge' };
  const DEN: HelperTv = { id: 'den', sk: toBase64Url(H.secretKey), pk: toBase64Url(H.publicKey), tvKey: KEY, tv: 'webos', door: DOOR, added: 4000 };
  const ROW_LOUNGE = { id: 'lounge', name: 'Lounge', tv: 'tizen', added: 5000 };
  const ROW_DEN = { id: 'den', name: null, tv: 'webos', added: 4000 };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  };

  /** Timers the test runs by hand: each one set, and whether it still waits. */
  class Clock implements PhoneTimers {
    readonly all: Array<{ readonly run: () => void; readonly ms: number; live: boolean }> = [];
    now(): number {
      return 1000;
    }
    set(run: () => void, ms: number): unknown {
      const timer = { run, ms, live: true };
      this.all.push(timer);
      return timer;
    }
    clear(handle: unknown): void {
      if (handle !== null && handle !== undefined) (handle as { live: boolean }).live = false;
    }
    /** How many timers of `ms` still wait. */
    waiting(ms: number): number {
      return this.all.filter((timer) => timer.live && timer.ms === ms).length;
    }
    /** Runs the timers of `ms` that still wait. */
    fire(ms: number): void {
      for (const timer of this.all.filter((t) => t.live && t.ms === ms)) {
        timer.live = false;
        timer.run();
      }
    }
    /** Runs the last timer set that still waits. */
    fireLast(): void {
      const timer = this.all.filter((t) => t.live).at(-1)!;
      timer.live = false;
      timer.run();
    }
  }

  interface Options {
    readonly records?: HelperTv[];
    /** The store won't open (null), or its open throws. */
    readonly store?: 'none' | 'throws';
    /** The store refuses every write. */
    readonly refuses?: boolean;
    /** Each forget waits here for its answer. */
    readonly hold?: Array<(written: boolean) => void>;
    readonly opened?: () => Promise<RelayRoomOpen>;
    readonly knocked?: () => Promise<RelayKnock>;
  }

  /** The helper's entry over a fake store, fake relay requests and the fake socket, after the list it starts on. */
  async function helpers(o: Options = {}) {
    const sockets: FakeSocket[] = [];
    const events: RemoteEvent[] = [];
    const clock = new Clock();
    const tvs = (o.records ?? [LOUNGE, DEN]).slice();
    const counts = { opened: 0, closed: 0 };
    const writes: string[] = [];
    const store: HelperStore = {
      keep: () => Promise.reject(new Error('not on the helper page')),
      list: () => Promise.resolve(tvs.slice()),
      rename: (id, name) => {
        writes.push(`rename ${id} ${name}`);
        const i = tvs.findIndex((tv) => tv.id === id);
        if (o.refuses === true || i < 0) return Promise.resolve(false);
        tvs[i] = { ...tvs[i]!, name };
        return Promise.resolve(true);
      },
      forget: (id) => {
        writes.push(`forget ${id}`);
        const hold = o.hold;
        if (hold !== undefined) return new Promise<boolean>((resolve) => hold.push(resolve));
        if (o.refuses === true) return Promise.resolve(false);
        tvs.splice(0, tvs.length, ...tvs.filter((tv) => tv.id !== id));
        return Promise.resolve(true);
      },
      close: () => {
        counts.closed += 1;
      },
    };
    const opens: string[] = [];
    const knocks: string[][] = [];
    const h = startHelpers({
      base: BASE,
      lang: () => 'ar',
      socket: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      dispatch: (event) => events.push(event),
      timers: clock,
      helpers: () => {
        counts.opened += 1;
        if (o.store === 'throws') return Promise.reject(new Error('no'));
        return Promise.resolve(o.store === 'none' ? null : store);
      },
      open: (base) => {
        opens.push(base);
        return o.opened?.() ?? Promise.resolve<RelayRoomOpen>({ ok: true, room: OWN });
      },
      knock: (base, door, room) => {
        knocks.push([base, door, room]);
        return o.knocked?.() ?? Promise.resolve<RelayKnock>('knocked');
      },
    });
    await settle();
    const socket = (): FakeSocket => sockets[sockets.length - 1]!;
    return { h, sockets, socket, events, clock, tvs, counts, writes, opens, knocks };
  }
  type Helping = Awaited<ReturnType<typeof helpers>>;

  /** "Connect" with the Lounge's TV, up to the seat held with no TV there and the knock answered. */
  async function knocked(s: Helping, id = LOUNGE.id): Promise<void> {
    s.h.connect(id);
    await settle();
    s.socket().held(false);
    await settle();
  }

  /** The phone's last frame as the TV reads it. */
  const last = (s: Helping, tv: RelayTvSession): RelayPhoneBody | null => read(tv, s.socket().sent[s.socket().sent.length - 1]!);

  /** On to the TV's take: its session, and the phone's hello as the TV read it. */
  async function take(s: Helping) {
    await knocked(s);
    s.socket().notice(true);
    const tv = accept(s.socket());
    const hello = last(s, tv) as Extract<RelayPhoneBody, { k: 'hello' }>;
    s.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'ack', re: hello.n }))));
    return { tv, hello };
  }

  const seatKey = (socket: FakeSocket): string | null => new URL(socket.url).searchParams.get('key');

  it('starts on the list: the TVs as the store gave them, with a name or none and never a key; the store closed', async () => {
    const s = await helpers();
    expect(s.events).toEqual([{ type: 'tvs', rows: [ROW_LOUNGE, ROW_DEN] }]);
    expect(s.counts).toEqual({ opened: 1, closed: 1 });
    expect(s.sockets).toEqual([]);
  });

  it('says a store that won’t open, or whose open throws', async () => {
    for (const store of ['none', 'throws'] as const) {
      const s = await helpers({ store });
      expect(s.events, store).toEqual([{ type: 'tvs', rows: null }]);
    }
  });

  it('connects: the TV’s row, a room of the phone’s own, joined with a new seat key; no knock before the seat is held', async () => {
    const s = await helpers();
    s.h.connect(LOUNGE.id);
    await settle();
    expect(s.events.slice(1)).toEqual([{ type: 'helperConnect', tv: ROW_LOUNGE }]);
    expect(s.opens).toEqual([BASE]);
    expect(s.sockets).toHaveLength(1);
    const url = new URL(s.socket().url);
    expect(url.origin + url.pathname).toBe(`ws://127.0.0.1:8790/v1/rooms/${OWN}/phone`);
    expect(seatKey(s.socket())).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(s.knocks).toEqual([]);
    expect(s.counts).toEqual({ opened: 2, closed: 2 });
  });

  it('knocks once, on the first link that holds the seat with no TV; another notice or a reconnect before the TV sits doesn’t knock again', async () => {
    const s = await helpers();
    await knocked(s);
    expect(s.knocks).toEqual([[BASE, DOOR, OWN]]);
    expect(PHONE_KNOCK_WAIT_MS).toBe(20_000);
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(1);
    s.socket().notice(false);
    s.socket().drop(1006);
    // The client's retry.
    s.clock.fireLast();
    expect(s.sockets).toHaveLength(2);
    s.socket().held(false);
    await settle();
    expect(s.knocks).toHaveLength(1);
    expect(s.events.some((e) => e.type === 'helperEnded')).toBe(false);
  });

  it('knocks on no door when the TV holds its seat already', async () => {
    const s = await helpers();
    s.h.connect(LOUNGE.id);
    await settle();
    s.socket().held(true);
    await settle();
    expect(s.knocks).toEqual([]);
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
  });

  it('takes the TV’s seat: the hello says the helper’s key with a proof over this session, in the page’s language; the take clears the wait', async () => {
    const s = await helpers();
    const { tv, hello } = await take(s);
    expect(hello.lang).toBe('ar');
    expect(hello.helper?.key).toBe(LOUNGE.pk);
    expect(tv.checkHelper(H.publicKey, fromBase64Url(hello.helper!.proof)!)).toBe(true);
    expect(s.events.slice(1).map((e) => e.type)).toEqual(['helperConnect', 'link', 'link', 'hello', 'taken']);
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    // The session's requests go as a QR's do.
    void s.h.key('DOWN');
    expect(last(s, tv)).toEqual({ k: 'key', n: 2, key: 'DOWN' });
  });

  it('ends the connect when the room’s open fails: limited, unreachable; no socket', async () => {
    for (const why of ['limited', 'unreachable'] as const) {
      const s = await helpers({ opened: () => Promise.resolve<RelayRoomOpen>({ ok: false, why }) });
      s.h.connect(LOUNGE.id);
      await settle();
      expect(s.events.slice(1)).toEqual([
        { type: 'helperConnect', tv: ROW_LOUNGE },
        { type: 'helperEnded', why },
      ]);
      expect(s.sockets).toEqual([]);
    }
  });

  it('ends the connect as unreachable, before any socket, for keys that won’t do', async () => {
    for (const bad of [{ ...LOUNGE, sk: toBase64Url(new Uint8Array(31)) }, { ...LOUNGE, tvKey: toBase64Url(new Uint8Array(31)) }]) {
      const s = await helpers({ records: [bad] });
      s.h.connect(LOUNGE.id);
      await settle();
      expect(s.events.slice(1)).toEqual([
        { type: 'helperConnect', tv: ROW_LOUNGE },
        { type: 'helperEnded', why: 'unreachable' },
      ]);
      expect(s.sockets).toEqual([]);
    }
  });

  it('ends the connect on the knock’s answers: closed, limited, unreachable; the socket closed and no wait', async () => {
    for (const why of ['closed', 'limited', 'unreachable'] as const) {
      const s = await helpers({ knocked: () => Promise.resolve<RelayKnock>(why) });
      await knocked(s);
      expect(s.events.at(-1)).toEqual({ type: 'helperEnded', why });
      expect(s.socket().closes).toHaveLength(1);
      expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    }
  });

  it('ends the connect as silent when the TV hasn’t taken it 20 s after the knock; the socket closed', async () => {
    const s = await helpers();
    await knocked(s);
    s.clock.fire(PHONE_KNOCK_WAIT_MS);
    expect(s.events.at(-1)).toEqual({ type: 'helperEnded', why: 'silent' });
    expect(s.socket().closes).toHaveLength(1);
  });

  it('starts the wait at the knock’s answer, and none when the TV took the session first', async () => {
    const answers: Array<(knock: RelayKnock) => void> = [];
    const s = await helpers({ knocked: () => new Promise<RelayKnock>((resolve) => answers.push(resolve)) });
    await knocked(s);
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    answers[0]!('knocked');
    await settle();
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(1);
    s.h.disconnect();
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    await settle();
    await take(s);
    answers[1]!('knocked');
    await settle();
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    expect(s.events.at(-1)).toEqual({ type: 'taken', sas: expect.stringMatching(/^\d{6}$/) });
  });

  const closes: Array<[number, HelperEnd]> = [
    [RELAY_CLOSE.ended, 'over'],
    [RELAY_CLOSE.noRoom, 'unreachable'],
    [RELAY_CLOSE.seatTaken, 'unreachable'],
    [RELAY_CLOSE.replaced, 'unreachable'],
    [RELAY_CLOSE.badRequest, 'unreachable'],
  ];
  it.each(closes)('ends on the relay’s close %i as %s, never as a QR’s end', async (code, why) => {
    const s = await helpers();
    await take(s);
    s.socket().drop(code);
    expect(s.events.at(-1)).toEqual({ type: 'helperEnded', why });
    expect(s.events.some((e) => e.type === 'ended')).toBe(false);
  });

  it('ends on the TV’s refusal as removed, its bye as over and a newer TV as version, with no wait left', async () => {
    const refused = await helpers();
    await knocked(refused);
    refused.socket().notice(true);
    const session = accept(refused.socket());
    const hello = last(refused, session) as Extract<RelayPhoneBody, { k: 'hello' }>;
    refused.socket().frame(session.seal(utf8(JSON.stringify({ k: 'ack', re: hello.n, why: 'refused' }))));
    expect(refused.events.at(-1)).toEqual({ type: 'helperEnded', why: 'removed' });
    const bye = await helpers();
    const { tv } = await take(bye);
    bye.socket().frame(tv.seal(utf8(JSON.stringify({ k: 'bye' }))));
    expect(bye.events.at(-1)).toEqual({ type: 'helperEnded', why: 'over' });
    const version = await helpers();
    await knocked(version);
    version.socket().notice(true);
    accept(version.socket(), { k: 'hello', v: 2, lang: 'en' });
    expect(version.events.at(-1)).toEqual({ type: 'helperEnded', why: 'version' });
    for (const s of [refused, bye, version]) {
      expect(s.events.some((e) => e.type === 'ended')).toBe(false);
      expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    }
  });

  it('connects again after an end with a new room and a new seat key, and knocks again', async () => {
    const answers: RelayKnock[] = ['closed', 'knocked'];
    const s = await helpers({ knocked: () => Promise.resolve(answers.shift()!) });
    await knocked(s);
    expect(s.events.at(-1)).toEqual({ type: 'helperEnded', why: 'closed' });
    await knocked(s);
    expect(s.opens).toHaveLength(2);
    expect(s.knocks).toHaveLength(2);
    expect(seatKey(s.sockets[1]!)).not.toBe(seatKey(s.sockets[0]!));
    expect(s.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(1);
  });

  it('drops a connect’s late answers after a disconnect or another connect: the room’s open, the knock', async () => {
    const opens: Array<(open: RelayRoomOpen) => void> = [];
    const s = await helpers({ opened: () => new Promise<RelayRoomOpen>((resolve) => opens.push(resolve)) });
    s.h.connect(LOUNGE.id);
    await settle();
    s.h.disconnect();
    await settle();
    opens[0]!({ ok: true, room: OWN });
    s.h.connect(DEN.id);
    await settle();
    opens[1]!({ ok: false, why: 'limited' });
    s.h.connect(LOUNGE.id);
    await settle();
    expect(s.sockets).toEqual([]);
    expect(s.events.slice(1).map((e) => e.type)).toEqual(['helperConnect', 'tvs', 'helperConnect', 'helperConnect']);

    const answers: Array<(knock: RelayKnock) => void> = [];
    const k = await helpers({ knocked: () => new Promise<RelayKnock>((resolve) => answers.push(resolve)) });
    await knocked(k);
    await knocked(k, DEN.id);
    await knocked(k);
    answers[0]!('closed');
    answers[1]!('knocked');
    await settle();
    expect(k.events.some((e) => e.type === 'helperEnded')).toBe(false);
    expect(k.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(0);
    expect(k.sockets[2]!.closes).toEqual([]);
    answers[2]!('knocked');
    await settle();
    expect(k.clock.waiting(PHONE_KNOCK_WAIT_MS)).toBe(1);
  });

  it('drops what an earlier list, connect or the page’s hide still had on its way; a connect closes the session before it at once', async () => {
    // The list's rows after a connect; the first of two connects.
    const s = await helpers();
    s.h.list();
    s.h.connect(LOUNGE.id);
    s.h.connect(DEN.id);
    await settle();
    expect(s.events.slice(1)).toEqual([{ type: 'helperConnect', tv: ROW_DEN }]);
    expect(s.opens).toHaveLength(1);
    // A connect on a taken session.
    const c = await helpers();
    await take(c);
    const old = c.socket();
    c.h.connect(DEN.id);
    expect(old.closes).toHaveLength(1);
    // The knock's answer after the page's hide.
    const answers: Array<(knock: RelayKnock) => void> = [];
    const hid = await helpers({ knocked: () => new Promise<RelayKnock>((resolve) => answers.push(resolve)) });
    await knocked(hid);
    hid.h.close();
    answers[0]!('closed');
    await settle();
    expect(hid.events.some((e) => e.type === 'helperEnded')).toBe(false);
  });

  it('disconnects with a bye once the hello went, then shows the list', async () => {
    const s = await helpers();
    const { tv } = await take(s);
    s.h.disconnect();
    expect(last(s, tv)).toEqual({ k: 'bye' });
    expect(s.socket().closes).toHaveLength(1);
    await settle();
    expect(s.events.at(-1)).toEqual({ type: 'tvs', rows: [ROW_LOUNGE, ROW_DEN] });
    expect(s.events.some((e) => e.type === 'helperEnded')).toBe(false);
  });

  it('closes on the page’s hide (a bye, nothing said) and shows the list on its show from the cache', async () => {
    const s = await helpers();
    const { tv } = await take(s);
    const count = s.events.length;
    s.h.close();
    expect(last(s, tv)).toEqual({ k: 'bye' });
    await settle();
    expect(s.events).toHaveLength(count);
    s.h.rejoin();
    await settle();
    expect(s.events.slice(count)).toEqual([{ type: 'tvs', rows: [ROW_LOUNGE, ROW_DEN] }]);
    expect(s.sockets).toHaveLength(1);
  });

  it('shows the list again for a TV the store no longer has, and opens nothing', async () => {
    const s = await helpers();
    s.tvs.splice(0, 1);
    s.h.connect(LOUNGE.id);
    await settle();
    expect(s.events.slice(1)).toEqual([{ type: 'tvs', rows: [ROW_DEN] }]);
    expect(s.opens).toEqual([]);
  });

  it('renames: a blank or long name says so and writes nothing; else the name trimmed, then the list', async () => {
    const s = await helpers();
    s.h.rename(DEN.id, '   ');
    s.h.rename(DEN.id, 'x'.repeat(RELAY_HELPER_NAME_MAX + 1));
    await settle();
    expect(s.events.slice(1)).toEqual([{ type: 'tvsBad' }, { type: 'tvsBad' }]);
    expect(s.writes).toEqual([]);
    s.h.rename(DEN.id, '  Den  ');
    await settle();
    expect(s.writes).toEqual(['rename den Den']);
    expect(s.events.slice(3)).toEqual([{ type: 'tvsSaving' }, { type: 'tvs', rows: [ROW_LOUNGE, { ...ROW_DEN, name: 'Den' }] }]);
    expect(s.counts.closed).toBe(s.counts.opened);
  });

  it('forgets, then shows the list; a second write or a connect while one is on its way does nothing', async () => {
    const s = await helpers();
    s.h.forget(LOUNGE.id);
    s.h.forget(DEN.id);
    s.h.rename(DEN.id, 'Den');
    s.h.connect(DEN.id);
    await settle();
    expect(s.writes).toEqual(['forget lounge']);
    expect(s.events.slice(1)).toEqual([{ type: 'tvsSaving' }, { type: 'tvs', rows: [ROW_DEN] }]);
    expect(s.opens).toEqual([]);
    s.h.forget(DEN.id);
    await settle();
    expect(s.events.at(-1)).toEqual({ type: 'tvs', rows: [] });
    expect(s.counts.closed).toBe(s.counts.opened);
  });

  it('connects to nothing while a write is on its way, however long it takes', async () => {
    const hold: Array<(written: boolean) => void> = [];
    const s = await helpers({ hold });
    s.h.forget(LOUNGE.id);
    s.h.connect(DEN.id);
    await settle();
    expect(s.opens).toEqual([]);
    expect(s.events.slice(1)).toEqual([{ type: 'tvsSaving' }]);
    hold[0]!(false);
    await settle();
    expect(s.events.slice(1)).toEqual([{ type: 'tvsSaving' }, { type: 'tvsFailed' }]);
    expect(s.opens).toEqual([]);
  });

  it('says a write the store refused, or a store that won’t open, and shows no list', async () => {
    const refused = await helpers({ refuses: true });
    refused.h.rename(DEN.id, 'Den');
    await settle();
    refused.h.forget(DEN.id);
    await settle();
    expect(refused.events.slice(1)).toEqual([{ type: 'tvsSaving' }, { type: 'tvsFailed' }, { type: 'tvsSaving' }, { type: 'tvsFailed' }]);
    for (const store of ['none', 'throws'] as const) {
      const s = await helpers({ store });
      s.h.forget(DEN.id);
      await settle();
      expect(s.events.slice(1), store).toEqual([{ type: 'tvsSaving' }, { type: 'tvsFailed' }]);
    }
  });
});
