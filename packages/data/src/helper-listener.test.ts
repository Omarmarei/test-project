import { createHash, hkdfSync } from 'node:crypto';
import type { BoxKeyPair, RelayPhoneSession, RelayPhoneStart } from '@lablo/crypto';
import { newBoxKeyPair, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import { RELAY_CLOSE } from '@lablo/protocol/relay';
import type { RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import type { HelperRecord } from './helper-record';
import { HELPERS_KEY } from './helper-record';
import type { HelperListenerEvents, HelperListenerOptions } from './helper-listener';
import { HelperListener, RELAY_HELPER_HELLO_MS, RELAY_HELPER_SESSIONS_MAX, helperListenerHandlers } from './helper-listener';
import { openDatabase, transact } from './idb';
import { FakeSocket, FakeTimers } from './relay-test-support';
import { RpcClient, serveRpc } from './rpc';
import { STORE } from './schema';
import { fakeTransport, freshFactory } from './test-support';

/**
 * The TV's helper listener (RELAY step 79b2b) over a fake relay: the door's socket and each
 * helper room's are fakes the test plays the relay's side of; the helpers record lives in
 * fake-indexeddb; each helper phone is a real session from `@lablo/crypto` with its proof.
 * `test/helper-listener.relay.test.ts` runs it against a real `wrangler dev`.
 */

const BASE = 'http://127.0.0.1:8790';
/** Rooms: 22 base64url characters, the last one of the four a 16-byte id ends with. */
const room = (c: string): string => c.repeat(21) + 'A';

type Event = { [K in keyof HelperListenerEvents]: { name: K; value: HelperListenerEvents[K] } }[keyof HelperListenerEvents];

/** Lets fake-indexeddb's answers and the callbacks after them run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** The door's name and key for the TV's helper secret key, made with Node's HKDF and SHA-256, never through the module. */
function doorOf(sk: Uint8Array): { readonly name: string; readonly key: string } {
  const key = Buffer.from(hkdfSync('sha256', sk, new Uint8Array(0), Buffer.from('lablo.helper.door'), 16));
  return { name: createHash('sha256').update('lablo.relay.door').update(key).digest().subarray(0, 16).toString('base64url'), key: key.toString('base64url') };
}

/** A trusted phone: its helper key pair for this TV and its place on the record. */
interface Trusted {
  readonly keys: BoxKeyPair;
  readonly id: string;
  readonly name: string;
}

function trusted(id: string, name: string): Trusted {
  return { keys: newBoxKeyPair(), id, name };
}

function recordOf(tv: BoxKeyPair, phones: readonly Trusted[]): HelperRecord {
  return {
    tv: { pk: toBase64Url(tv.publicKey), sk: toBase64Url(tv.secretKey) },
    phones: phones.map((p, i) => ({ id: p.id, key: toBase64Url(p.keys.publicKey), name: p.name, added: 1000 + i })),
  };
}

/** A helper phone in its room: the relay's notice that the TV took its seat, its open, its hello with the proof. */
class HelperPhone {
  readonly start: RelayPhoneStart;
  session: RelayPhoneSession | null = null;
  n = 0;
  private seen = 0;

  constructor(
    tvKey: Uint8Array,
    readonly socket: FakeSocket,
    readonly phone: Trusted,
  ) {
    this.start = startRelaySession(tvKey);
  }

  /** The TV's socket opens and seats; the phone's open goes; the TV's accept is read. */
  join(): void {
    this.socket.open();
    this.socket.notice(true);
    const before = this.socket.sent.length;
    this.socket.frame(this.start.frame);
    for (const frame of this.socket.sent.slice(before)) {
      const accepted = this.start.accept(frame);
      if (accepted !== null) this.session = accepted.session;
    }
    this.seen = this.socket.sent.length;
    expect(this.session, "the TV's accept").not.toBeNull();
  }

  send(body: unknown): void {
    this.socket.frame(this.session!.seal(utf8(JSON.stringify(body))));
  }

  hello(): number {
    const n = ++this.n;
    const proof = this.session!.helperProof(this.phone.keys.secretKey);
    this.send({ k: 'hello', n, v: 1, lang: 'ar', np: toBase64Url(this.session!.reveal), helper: { key: toBase64Url(this.phone.keys.publicKey), proof: toBase64Url(proof) } });
    return n;
  }

  request(body: Record<string, unknown>): number {
    const n = ++this.n;
    this.send({ ...body, n });
    return n;
  }

  /** The TV's bodies since the last read. */
  read(): RelayTvBody[] {
    const frames = this.socket.sent.slice(this.seen);
    this.seen = this.socket.sent.length;
    return frames.map((frame) => {
      const body = this.session!.open(frame);
      expect(body, 'a TV frame the phone can open').not.toBeNull();
      return readTvBody(new TextDecoder().decode(body!))!;
    });
  }
}

async function keep(factory: IDBFactory, record: HelperRecord): Promise<void> {
  const db = await openDatabase(factory);
  try {
    await transact(db, STORE.kv, 'readwrite', (tx) => {
      tx.objectStore(STORE.kv).put(record, HELPERS_KEY);
    });
  } finally {
    db.close();
  }
}

const MUM = trusted('phone-mum-0', 'Mum');
const DAD = trusted('phone-dad-0', 'Dad');

/** Wraps the database's opening (a test that fails or holds it). */
type WrapDb = (open: () => Promise<IDBDatabase>) => () => Promise<IDBDatabase>;

/** A listener over a fake relay and a record of `phones` (none kept for `null`). */
async function setup(phones: readonly Trusted[] | null = [MUM, DAD], extra: Partial<HelperListenerOptions> = {}, wrap: WrapDb = (open) => open) {
  const factory = freshFactory();
  const tv = newBoxKeyPair();
  if (phones !== null) await keep(factory, recordOf(tv, phones));
  const timers = new FakeTimers();
  const sockets: FakeSocket[] = [];
  const events: Event[] = [];
  const listener = new HelperListener({
    transport: fakeTransport(() => ({ status: 500 })),
    timers,
    socket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    emit: (name, value) => events.push({ name, value } as Event),
    openDb: wrap(() => openDatabase(factory)),
    ...extra,
  });
  const doors = (): FakeSocket[] => sockets.filter((s) => s.url.indexOf('/v1/doors/') >= 0);
  const rooms = (): FakeSocket[] => sockets.filter((s) => s.url.indexOf('/v1/rooms/') >= 0);
  const named = <K extends keyof HelperListenerEvents>(name: K): HelperListenerEvents[K][] => events.filter((e) => e.name === name).map((e) => e.value as HelperListenerEvents[K]);
  /** A knock for `id`'s room, and that helper phone in it with its hello sent and taken. */
  const helper = async (id: string, phone: Trusted): Promise<HelperPhone> => {
    doors()[doors().length - 1]!.knock(id);
    const at = rooms()[rooms().length - 1]!;
    expect(at.url).toContain('/v1/rooms/' + id + '/tv?key=');
    const p = new HelperPhone(tv.publicKey, at, phone);
    p.join();
    p.hello();
    await settle();
    return p;
  };
  return { listener, factory, tv, timers, sockets, events, doors, rooms, named, helper, keep: (record: HelperRecord) => keep(factory, record) };
}

/** Listening, the door's socket open and seated. */
async function listening(phones: readonly Trusted[] = [MUM, DAD], extra: Partial<HelperListenerOptions> = {}, wrap?: WrapDb) {
  const s = await setup(phones, extra, wrap);
  expect(await s.listener.listen(BASE, 'en')).toBe('listening');
  s.doors()[0]!.open();
  s.doors()[0]!.seated();
  return s;
}

describe('listening (step 79b2b)', () => {
  it("sits at the door named by the record's secret, with its key", async () => {
    const s = await setup();
    expect(await s.listener.listen(BASE, 'en')).toBe('listening');
    const door = doorOf(s.tv.secretKey);
    expect(s.sockets.map((w) => w.url)).toEqual([`ws://127.0.0.1:8790/v1/doors/${door.name}?key=${door.key}`]);
    expect(s.events).toEqual([]);
  });

  it.each<[string, readonly Trusted[] | null]>([
    ['no record', null],
    ['a record whose last phone was removed', []],
  ])('answers `none` for %s, and sits nowhere', async (_, phones) => {
    const s = await setup(phones);
    expect(await s.listener.listen(BASE, 'en')).toBe('none');
    expect(s.sockets).toEqual([]);
  });

  it("answers `failed` when the record can't be read, or there is no database", async () => {
    const broken = await setup(undefined, { openDb: () => Promise.reject(new Error('blocked')) });
    expect(await broken.listener.listen(BASE, 'en')).toBe('failed');
    const none = await setup(undefined, { openDb: undefined });
    expect(await none.listener.listen(BASE, 'en')).toBe('failed');
    expect(broken.sockets.length + none.sockets.length).toBe(0);
  });

  it('throws for a base that isn\'t an origin or a language that isn\'t two letters, before reading', async () => {
    const s = await setup();
    await expect(s.listener.listen('ftp://127.0.0.1', 'en')).rejects.toThrow('origin');
    await expect(s.listener.listen(BASE, 'eng')).rejects.toThrow('two letters');
    expect(s.sockets).toEqual([]);
  });

  it('a second listen starts over; a stop while the record is read sits nowhere (`closed`)', async () => {
    const s = await listening();
    const first = s.doors()[0]!;
    expect(await s.listener.listen(BASE, 'ar')).toBe('listening');
    expect(first.closes).toEqual([1000]);
    expect(s.doors()).toHaveLength(2);
    const reading = s.listener.listen(BASE, 'en');
    s.listener.stop();
    expect(await reading).toBe('closed');
    expect(s.doors()).toHaveLength(2);
  });
});

describe('a helper knocking (step 79b2b)', () => {
  it("joins the knocking room's tv seat with the TV's helper key; a proof that checks and a key on the record: `helper`, taken at once", async () => {
    const s = await listening();
    s.doors()[0]!.knock(room('B'));
    expect(s.rooms().map((w) => w.url.split('?')[0])).toEqual([`ws://127.0.0.1:8790/v1/rooms/${room('B')}/tv`]);
    const phone = new HelperPhone(s.tv.publicKey, s.rooms()[0]!, DAD);
    phone.join();
    const n = phone.hello();
    await settle();
    expect(phone.read()).toEqual([{ k: 'ack', re: n }]);
    expect(s.events).toEqual([{ name: 'helper', value: { id: 1, phone: 'phone-dad-0', name: 'Dad', lang: 'ar' } }]);
  });

  it("refuses a phone the record doesn't keep and leaves its room, freeing its place", async () => {
    const s = await listening([MUM]);
    const stranger = await s.helper(room('B'), DAD);
    expect(stranger.read()).toEqual([{ k: 'ack', re: 1, why: 'refused' }]);
    expect(s.rooms()[0]!.closes).toEqual([1000]);
    expect(s.events).toEqual([]);
    for (const c of ['C', 'D']) await s.helper(room(c), MUM);
    await s.helper(room('E'), MUM);
    expect(s.rooms()).toHaveLength(4);
    expect(s.named('helper').map((h) => h.id)).toEqual([1, 2, 3]);
  });

  it(`joins at most ${RELAY_HELPER_SESSIONS_MAX} rooms at once; a knock past that, or for a room joined already, is ignored`, async () => {
    const s = await listening();
    const door = s.doors()[0]!;
    door.knock(room('B'));
    door.knock(room('B'));
    door.knock(room('C'));
    door.knock(room('D'));
    door.knock(room('E'));
    expect(s.rooms().map((w) => w.url.split('/')[5])).toEqual([room('B'), room('C'), room('D')]);
  });

  it('leaves a knocked room with no helper taken in it after 20 s, and frees its place (step 98d3)', async () => {
    expect(RELAY_HELPER_HELLO_MS).toBe(20_000);
    const s = await listening();
    const door = s.doors()[0]!;
    for (const c of ['B', 'C', 'D']) door.knock(room(c));
    for (const w of s.rooms()) {
      w.open();
      w.notice(true);
    }
    s.timers.advance(RELAY_HELPER_HELLO_MS - 1);
    door.knock(room('E'));
    expect(s.rooms()).toHaveLength(3);
    s.timers.advance(1);
    expect(s.rooms().map((w) => w.closes)).toEqual([[1000], [1000], [1000]]);
    expect(s.events).toEqual([]);
    await s.helper(room('E'), MUM);
    expect(s.named('helper').map((h) => h.id)).toEqual([1]);
  });

  it('keeps a taken helper however long it stays quiet, and gives a new open in its room the same 20 s (step 98d3)', async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    s.timers.advance(10 * RELAY_HELPER_HELLO_MS);
    expect(mum.socket.closes).toEqual([]);
    expect(s.named('helperLeft')).toEqual([]);
    mum.socket.frame(new HelperPhone(s.tv.publicKey, mum.socket, MUM).start.frame);
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    s.timers.advance(RELAY_HELPER_HELLO_MS - 1);
    expect(mum.socket.closes).toEqual([]);
    s.timers.advance(1);
    expect(mum.socket.closes).toEqual([1000]);
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
  });

  it('leaves no timer behind when a room ends before its hello, or when it stops', async () => {
    const s = await listening();
    const before = s.timers.waits();
    s.doors()[0]!.knock(room('D'));
    expect(s.timers.waits()).not.toEqual(before);
    s.rooms()[0]!.drop(RELAY_CLOSE.ended);
    expect(s.timers.waits()).toEqual(before);
    for (const c of ['B', 'C']) s.doors()[0]!.knock(room(c));
    s.listener.stop();
    expect(s.timers.waits()).toEqual([]);
  });

  it('passes a helper\'s requests to main and answers once; its trust is refused', async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    const dad = await s.helper(room('C'), DAD);
    mum.read();
    dad.read();
    const k = dad.request({ k: 'key', key: 'OK' });
    expect(s.named('helperRequest')).toEqual([{ id: 2, body: { k: 'key', n: k, key: 'OK' } }]);
    const t = dad.request({ k: 'trust', key: toBase64Url(DAD.keys.publicKey), name: 'Dad' });
    expect(dad.read()).toEqual([{ k: 'ack', re: t, why: 'refused' }]);
    expect(s.listener.answer(1, { k: 'ack', re: k })).toBe(false);
    expect(s.listener.answer(3, { k: 'ack', re: k })).toBe(false);
    expect(s.listener.answer(2, { k: 'ack', re: k })).toBe(true);
    expect(s.listener.answer(2, { k: 'ack', re: k })).toBe(false);
    expect(dad.read()).toEqual([{ k: 'ack', re: k }]);
    expect(mum.read()).toEqual([]);
  });

  it("a helper's bye: `helperLeft`, its room left and its place freed", async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    await s.helper(room('C'), MUM);
    await s.helper(room('D'), DAD);
    mum.send({ k: 'bye' });
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    expect(s.rooms()[0]!.closes).toEqual([1000]);
    expect(s.listener.answer(1, { k: 'ack', re: 1 })).toBe(false);
    await s.helper(room('E'), DAD);
    expect(s.named('helper').map((h) => h.id)).toEqual([1, 2, 3, 4]);
  });

  it("a room's own end: `helperLeft`, its place freed", async () => {
    const s = await listening();
    await s.helper(room('B'), MUM);
    s.rooms()[0]!.drop(RELAY_CLOSE.ended);
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    s.doors()[0]!.knock(room('B'));
    expect(s.rooms()).toHaveLength(2);
  });

  it('a new open in a taken room: `helperLeft`, then the new hello checked as a new session', async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    const again = new HelperPhone(s.tv.publicKey, mum.socket, MUM);
    const before = mum.socket.sent.length;
    mum.socket.frame(again.start.frame);
    again.session = again.start.accept(mum.socket.sent[before]!)!.session;
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    again.hello();
    await settle();
    expect(s.named('helper').map((h) => h.id)).toEqual([1, 2]);
    expect(s.listener.answer(1, { k: 'ack', re: 1 })).toBe(false);
  });
});

describe("the record's changes (step 79b2b)", () => {
  it("ends a removed phone's session with a bye and leaves its room; the others stay", async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    const dad = await s.helper(room('C'), DAD);
    mum.read();
    dad.read();
    await s.keep(recordOf(s.tv, [DAD]));
    expect(await s.listener.helpersChanged()).toBe(true);
    expect(mum.read()).toEqual([{ k: 'bye' }]);
    expect(s.rooms()[0]!.closes).toEqual([1000]);
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    expect(dad.read()).toEqual([]);
    expect(s.rooms()[1]!.closes).toEqual([]);
    expect(s.doors()[0]!.closes).toEqual([]);
  });

  it('with no phone left, ends every session and closes the door', async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    mum.read();
    await s.keep(recordOf(s.tv, []));
    expect(await s.listener.helpersChanged()).toBe(false);
    expect(mum.read()).toEqual([{ k: 'bye' }]);
    expect(s.named('helperLeft')).toEqual([{ id: 1 }]);
    expect(s.doors()[0]!.closes).toEqual([1000]);
    expect(s.named('stopped')).toEqual([]);
    s.timers.advance(120000);
    expect(s.sockets).toHaveLength(2);
  });

  it("keeps everything when the record can't be read, and answers false when not listening", async () => {
    const db = { broken: false };
    const s = await listening(undefined, {}, (open) => () => (db.broken ? Promise.reject(new Error('blocked')) : open()));
    const mum = await s.helper(room('B'), MUM);
    mum.read();
    db.broken = true;
    expect(await s.listener.helpersChanged()).toBe(true);
    expect(mum.read()).toEqual([]);
    s.listener.stop();
    expect(await s.listener.helpersChanged()).toBe(false);
  });

  it('a hello checked while the record changes is checked against the new record', async () => {
    const stale = freshFactory();
    const held: { open: (() => void) | null; opens: number } = { open: null, opens: 0 };
    const s = await listening(undefined, {}, (open) => () => {
      held.opens++;
      // The hello's read is held, and then reads the record as it was before the change.
      if (held.opens === 2) return new Promise<void>((resolve) => (held.open = resolve)).then(() => openDatabase(stale));
      return open();
    });
    s.doors()[0]!.knock(room('B'));
    const mum = new HelperPhone(s.tv.publicKey, s.rooms()[0]!, MUM);
    mum.join();
    const n = mum.hello();
    await settle();
    expect(held.open).not.toBeNull();
    await keep(stale, recordOf(s.tv, [MUM, DAD]));
    await s.keep(recordOf(s.tv, [DAD]));
    expect(await s.listener.helpersChanged()).toBe(true);
    held.open!();
    await settle();
    expect(mum.read()).toEqual([{ k: 'ack', re: n, why: 'refused' }]);
    expect(s.named('helper')).toEqual([]);
    expect(held.opens).toBe(4);
  });
});

describe("the door's end and stopping (step 79b2b)", () => {
  it.each([
    [RELAY_CLOSE.replaced, 'taken'],
    [RELAY_CLOSE.badRequest, 'refused'],
  ])('a %i at the door stops listening (`stopped`, %s): every helper gets a bye, every room is left', async (code, why) => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    mum.read();
    s.doors()[0]!.drop(code);
    expect(mum.read()).toEqual([{ k: 'bye' }]);
    expect(s.rooms()[0]!.closes).toEqual([1000]);
    expect(s.named('stopped')).toEqual([{ why }]);
    expect(s.named('helperLeft')).toEqual([]);
    s.timers.advance(120000);
    expect(s.sockets).toHaveLength(2);
    expect(await s.listener.helpersChanged()).toBe(false);
  });

  it('a dropped door reconnects and keeps its helpers', async () => {
    const s = await listening();
    await s.helper(room('B'), MUM);
    s.doors()[0]!.drop(1006);
    s.timers.advance(1000);
    expect(s.doors()).toHaveLength(2);
    expect(s.doors()[1]!.url).toBe(s.doors()[0]!.url);
    expect(s.rooms()[0]!.closes).toEqual([]);
    expect(s.named('stopped')).toEqual([]);
  });

  it('stop(): a bye to every helper, every socket closed, and nothing said', async () => {
    const s = await listening();
    const mum = await s.helper(room('B'), MUM);
    mum.read();
    s.doors()[0]!.knock(room('C'));
    const count = s.events.length;
    s.listener.stop();
    expect(mum.read()).toEqual([{ k: 'bye' }]);
    expect(s.sockets.map((w) => w.closes)).toEqual([[1000], [1000], [1000]]);
    expect(s.events).toHaveLength(count);
    expect(s.listener.answer(1, { k: 'ack', re: 1 })).toBe(false);
    s.timers.advance(120000);
    expect(s.sockets).toHaveLength(3);
  });
});

describe('helperListenerHandlers over RPC', () => {
  it('answers in plain objects and pushes its events as the worker would', async () => {
    const channel = new MessageChannel();
    const factory = freshFactory();
    const tv = newBoxKeyPair();
    await keep(factory, recordOf(tv, [MUM]));
    const sockets: FakeSocket[] = [];
    // eslint-disable-next-line prefer-const
    let server: ReturnType<typeof serveRpc>;
    const handlers = helperListenerHandlers({
      transport: fakeTransport(() => ({ status: 500 })),
      timers: new FakeTimers(),
      socket: (url) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      emit: (name, value) => server.emit(name, value),
      openDb: () => openDatabase(factory),
    });
    server = serveRpc(channel.port1, handlers);
    const client = new RpcClient<typeof handlers, HelperListenerEvents & Record<string, unknown>>(channel.port2);
    const seen: unknown[] = [];
    client.on('helper', (value) => seen.push(value));
    client.on('helperRequest', (value) => seen.push(value));
    expect(await client.call('listen', { base: BASE, lang: 'en' })).toBe('listening');
    sockets[0]!.open();
    sockets[0]!.seated();
    sockets[0]!.knock(room('B'));
    const phone = new HelperPhone(tv.publicKey, sockets[1]!, MUM);
    phone.join();
    phone.hello();
    await settle();
    const k = phone.request({ k: 'key', key: 'OK' });
    await settle();
    expect(seen).toEqual([
      { id: 1, phone: 'phone-mum-0', name: 'Mum', lang: 'ar' },
      { id: 1, body: { k: 'key', n: k, key: 'OK' } },
    ]);
    expect(await client.call('answerHelper', { id: 1, body: { k: 'ack', re: k } })).toBe(true);
    expect(await client.call('helpersChanged')).toBe(true);
    await client.call('stopListening');
    expect(sockets.map((w) => w.closes)).toEqual([[1000], [1000]]);
    client.close();
    server.close();
    channel.port1.close();
    channel.port2.close();
  });
});
