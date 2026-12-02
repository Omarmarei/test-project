/**
 * The bundled companion worker (RELAY step 77c2a) against the relay under a real `wrangler dev`
 * (apps/relay/test/global-setup.relay.ts): packages/data/src/relay.worker.ts as the TV build bundles
 * it, in a Chromium 68 stand-in realm (test/relay-worker-realm.ts) whose `fetch` and `WebSocket` are
 * Node's, with the app's real client on the other end. A phone made from `@lablo/crypto`'s session
 * joins on a socket of its own: the handshake, a key and its answer, the focused field, and the
 * close (the bye, then the relay tells the phone the TV left). test/relay-worker-bundle.test.ts runs
 * the same bundle over a fake relay; test/relay-client.relay.test.ts runs the client unbundled.
 *
 * One open (the address has 10 a minute: 2 + 1 + 1 + 6 before the relay file's last test, which
 * vitest.relay.config.ts runs last).
 */
import type { RelayPhoneSession } from '@lablo/crypto';
import { fromBase64Url, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import type { RelayEvents } from '@lablo/data';
import type { RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';
import { afterEach, describe, expect, inject, it } from 'vitest';
import type { RealmSocketFactory, RelayRealm } from './relay-worker-realm';
import { relayWorkerCode, startRelayRealm } from './relay-worker-realm';
import type { Beats } from './relay-heartbeat';
import { countBeats } from './relay-heartbeat';

const base = inject('relayUrl');

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

/** The realm's `WebSocket`: Node's, its binary messages handed over as the realm's own buffers; text (the heartbeat's) as it is. */
function nodeSockets(sockets: WebSocket[], beats: Beats[] = []): (buffer: RelayRealm['buffer']) => RealmSocketFactory {
  return (buffer) =>
    class {
      onopen: ((event: unknown) => void) | null = null;
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onclose: ((event: { code: number }) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      private readonly ws: WebSocket;
      constructor(url: string) {
        this.ws = new WebSocket(url);
        sockets.push(this.ws);
        beats.push(countBeats(this.ws));
        this.ws.onopen = (event) => this.onopen?.(event);
        this.ws.onmessage = (event: MessageEvent) => this.onmessage?.({ data: typeof event.data === 'string' ? event.data : buffer(new Uint8Array(event.data as ArrayBuffer)) });
        this.ws.onclose = (event) => this.onclose?.({ code: event.code });
        this.ws.onerror = (event) => this.onerror?.(event);
      }
      get binaryType(): BinaryType {
        return this.ws.binaryType;
      }
      set binaryType(type: BinaryType) {
        this.ws.binaryType = type;
      }
      send(data: Uint8Array | string): void {
        this.ws.send(typeof data === 'string' ? data : new Uint8Array(data));
      }
      close(code?: number, reason?: string): void {
        this.ws.close(code, reason);
      }
    };
}

/** A phone in the room's phone seat, with its own seat key and a session from the room's key. */
class Phone {
  readonly ws: WebSocket;
  readonly frames: Uint8Array[] = [];
  readonly notices: { peer: boolean }[] = [];
  private readonly start: ReturnType<typeof startRelaySession>;
  session: RelayPhoneSession | null = null;
  private n = 0;
  private read = 0;

  constructor(room: string, tvKey: Uint8Array) {
    const key = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    this.ws = new WebSocket(`${base.replace(/^http/, 'ws')}/v1/rooms/${room}/phone?key=${key}`);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') this.notices.push(JSON.parse(event.data) as { peer: boolean });
      else this.frames.push(new Uint8Array(event.data as ArrayBuffer));
    };
    this.start = startRelaySession(tvKey);
  }

  async join(): Promise<RelayTvBody | null> {
    this.ws.send(this.start.frame);
    await until('the accept', () => this.frames.length > this.read);
    const accepted = this.start.accept(this.frames[this.read++]!);
    if (accepted === null) return null;
    this.session = accepted.session;
    return readTvBody(new TextDecoder().decode(accepted.body));
  }

  send(body: Record<string, unknown>): number {
    const n = ++this.n;
    this.ws.send(this.session!.seal(utf8(JSON.stringify({ ...body, n }))));
    return n;
  }

  async next(): Promise<RelayTvBody | null> {
    await until('a TV frame', () => this.frames.length > this.read);
    const body = this.session!.open(this.frames[this.read++]!);
    return body === null ? null : readTvBody(new TextDecoder().decode(body));
  }
}

type Heard = { [K in keyof RelayEvents]: [K, RelayEvents[K]] }[keyof RelayEvents];

const open: { close(): void }[] = [];
afterEach(() => {
  for (const one of open.splice(0)) one.close();
});

describe('the bundled companion worker against the relay under wrangler dev', () => {
  it('opens a room, takes a phone, answers it, tells it the focused field, and closes with a bye the phone reads', async () => {
    const sockets: WebSocket[] = [];
    const beats: Beats[] = [];
    const { client } = startRelayRealm(await relayWorkerCode(), fetch, nodeSockets(sockets, beats));
    open.push({ close: () => void client.call('close').finally(() => client.close()) });
    const heard: Heard[] = [];
    for (const name of ['link', 'hello', 'request', 'left', 'ended'] as const) client.on(name, (value) => heard.push([name, value] as Heard));
    const named = <K extends keyof RelayEvents>(name: K): RelayEvents[K][] => heard.filter(([n]) => n === name).map(([, v]) => v as RelayEvents[K]);

    const opened = await client.call('open', { base, lang: 'ar' });
    if (!opened.ok) throw new Error(`open failed: ${opened.failure}`);
    await until('the tv seat', () => named('link').some((l) => l.connected));
    expect(named('link')).toEqual([{ connected: true, peer: false }]);

    const phone = new Phone(opened.room, fromBase64Url(opened.key)!);
    open.push(phone.ws);
    await until('the phone seen', () => named('link').some((l) => l.peer));
    expect(await phone.join()).toEqual({ k: 'hello', v: 1, lang: 'ar' });
    const hello = phone.send({ k: 'hello', v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) });
    await until('the hello', () => named('hello').length === 1);
    expect(named('hello')).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'en', via: 'qr' }]);
    expect(await client.call('take', { session: 1 })).toBe(true);
    expect(await phone.next()).toEqual({ k: 'ack', re: hello });
    // The bundled worker's heartbeat: a ping as its socket opened, the runtime's pong.
    await until('the pong', () => beats[0]!.pongs === 1);
    expect(beats).toEqual([{ pings: 1, pongs: 1 }]);

    const key = phone.send({ k: 'key', key: 'OK' });
    await until('the key', () => named('request').length === 1);
    expect(named('request')).toEqual([{ session: 1, body: { k: 'key', n: key, key: 'OK' } }]);
    expect(await client.call('answer', { body: { k: 'ack', re: key } })).toBe(true);
    expect(await phone.next()).toEqual({ k: 'ack', re: key });
    expect(await client.call('field', { f: 1, input: 'url', label: '', value: 'http://', max: 2048 })).toBe(true);
    expect(await phone.next()).toEqual({ k: 'field', f: 1, input: 'url', label: '', value: 'http://', max: 2048 });

    // Close: the bye, then the tv seat's close reaches the relay, which tells the phone.
    await client.call('close');
    expect(await phone.next()).toEqual({ k: 'bye' });
    await until('the TV gone', () => phone.notices.some((n) => !n.peer));
    expect(sockets).toHaveLength(1);
    expect(named('ended')).toEqual([]);
  }, 30_000);
});
