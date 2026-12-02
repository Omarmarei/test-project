/**
 * The TV's relay client (RELAY step 77c1, ADR-017 "The TV's client") against the relay under a
 * real `wrangler dev` (apps/relay/test/global-setup.relay.ts), with Node's WebSocket and fetch,
 * and a phone made from `@lablo/crypto`'s session on a socket of its own: the handshake, requests,
 * a page, pacing under the relay's real buckets, the TV's own reconnect, the bye, and the room's
 * end. Each socket pings as it opens and gets the runtime's pong (step 78b2), which makes the room's
 * end reach it at once. src/relay-service.test.ts covers the client in detail over fakes.
 *
 * Two opens (the address has 10 a minute): vitest.relay.config.ts runs this file before the one
 * whose last test uses the rest up.
 */
import type { RelayPhoneSession } from '@lablo/crypto';
import { fromBase64Url, startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import type { RelayEvents, RelaySocket } from '@lablo/data';
import { RelayService, fetchTransport } from '@lablo/data';
import { RELAY_SOCKET_FRAMES } from '@lablo/protocol/relay';
import type { RelayRow, RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { TEST_TTL_MS } from '../apps/relay/test/global-setup.relay';
import type { Beats } from './relay-heartbeat';
import { countBeats } from './relay-heartbeat';

const base = inject('relayUrl');

type Event = { [K in keyof RelayEvents]: { name: K; value: RelayEvents[K] } }[keyof RelayEvents];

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

/** A TV: the client with Node's fetch and WebSocket, its sockets and events kept. */
function tv() {
  const events: Event[] = [];
  const sockets: WebSocket[] = [];
  const beats: Beats[] = [];
  const service = new RelayService({
    transport: fetchTransport(),
    socket: (url) => {
      const ws = new WebSocket(url);
      sockets.push(ws);
      beats.push(countBeats(ws));
      return ws as unknown as RelaySocket;
    },
    emit: (name, value) => events.push({ name, value } as Event),
  });
  const named = <K extends keyof RelayEvents>(name: K): RelayEvents[K][] => events.filter((e) => e.name === name).map((e) => e.value as RelayEvents[K]);
  const last = <K extends keyof RelayEvents>(name: K): RelayEvents[K] | undefined => named(name).pop();
  return { service, events, sockets, beats, named, last };
}

/** A phone in the room's phone seat, with its own seat key and a session from the room's key. */
class Phone {
  readonly ws: WebSocket;
  readonly frames: Uint8Array[] = [];
  readonly notices: { peer: boolean }[] = [];
  readonly start: ReturnType<typeof startRelaySession>;
  session: RelayPhoneSession | null = null;
  closed = false;
  n = 0;
  private read = 0;

  constructor(room: string, tvKey: Uint8Array) {
    const key = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    this.ws = new WebSocket(`${base.replace(/^http/, 'ws')}/v1/rooms/${room}/phone?key=${key}`);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') this.notices.push(JSON.parse(event.data) as { peer: boolean });
      else this.frames.push(new Uint8Array(event.data as ArrayBuffer));
    };
    this.ws.onclose = () => (this.closed = true);
    this.start = startRelaySession(tvKey);
  }

  async seated(): Promise<void> {
    await until('the phone seated', () => this.notices.length > 0);
  }

  /** Sends the open; the TV's hello from its accept. */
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

  hello(): number {
    return this.send({ k: 'hello', v: 1, lang: 'ar', np: toBase64Url(this.session!.reveal) });
  }

  /** The TV's next body. */
  async next(timeoutMs = 5000): Promise<RelayTvBody | null> {
    await until('a TV frame', () => this.frames.length > this.read, timeoutMs);
    const body = this.session!.open(this.frames[this.read++]!);
    return body === null ? null : readTvBody(new TextDecoder().decode(body));
  }
}

const open: { close(): void }[] = [];

afterEach(() => {
  for (const one of open.splice(0)) one.close();
});

describe('the TV client against the relay under wrangler dev', () => {
  it('takes a phone, answers its requests and a page, paces a burst, keeps the session across its own reconnect, and says bye', async () => {
    const t = tv();
    open.push(t.service);
    const opened = await t.service.open(base, 'en');
    if (!opened.ok) throw new Error(`open failed: ${opened.failure}`);
    await until('the tv seat', () => t.last('link')?.connected === true);
    expect(t.last('link')).toEqual({ connected: true, peer: false });

    const phone = new Phone(opened.room, fromBase64Url(opened.key)!);
    open.push(phone.ws);
    await phone.seated();
    await until('the phone seen', () => t.last('link')?.peer === true);
    expect(await phone.join()).toEqual({ k: 'hello', v: 1, lang: 'en' });
    const hello = phone.hello();
    await until('the hello', () => t.named('hello').length === 1);
    expect(t.named('hello')).toEqual([{ session: 1, sas: phone.session!.sas, lang: 'ar', via: 'qr' }]);
    expect(t.service.take(1)).toBe(true);
    expect(await phone.next()).toEqual({ k: 'ack', re: hello });
    // The heartbeat: a ping as the socket opened, answered by the runtime.
    await until('the pong', () => t.beats[0]!.pongs === 1);
    expect(t.beats[0]).toEqual({ pings: 1, pongs: 1 });

    const key = phone.send({ k: 'key', key: 'OK' });
    await until('the key', () => t.named('request').length === 1);
    expect(t.last('request')).toEqual({ session: 1, body: { k: 'key', n: key, key: 'OK' } });
    expect(t.service.answer({ k: 'ack', re: key })).toBe(true);
    expect(await phone.next()).toEqual({ k: 'ack', re: key });

    // A page of long names, cut to one frame the relay forwards.
    const lineup = phone.send({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    await until('the lineup', () => t.named('request').length === 2);
    const rows: RelayRow[] = Array.from({ length: 200 }, (_, i) => ({ t: 'item', key: `x:s1:live:${i}`, kind: 'live', name: 'ق'.repeat(256) }));
    t.service.answer({ k: 'lineup', re: lineup, total: 200, from: 0, rows });
    const page = await phone.next();
    if (page?.k !== 'lineup') throw new Error('not a page');
    expect(page.rows.length).toBeGreaterThan(50);
    expect(page.rows.length).toBeLessThan(200);

    // Half again the relay's burst of frames: unpaced, the relay would close the TV with 4008.
    const burst = Math.round(RELAY_SOCKET_FRAMES.capacity * 1.5);
    for (let i = 0; i < burst; i++) t.service.field({ f: i + 1, input: 'text', label: '', value: String(i), max: 10 });
    const values: string[] = [];
    for (let i = 0; i < burst; i++) {
      const body = await phone.next();
      values.push(body?.k === 'field' ? body.value : '?');
    }
    expect(values).toEqual(Array.from({ length: burst }, (_, i) => String(i)));
    expect(t.sockets).toHaveLength(1);
    expect(t.named('link').some((l) => !l.connected)).toBe(false);

    // The TV's socket drops: it comes back to the same seat, and the session goes on.
    t.sockets[0]!.close();
    await until('the tv back', () => t.sockets.length === 2 && t.last('link')?.connected === true, 10000);
    expect(t.named('link').filter((l) => !l.connected)).toHaveLength(1);
    await until('the new socket\'s pong', () => t.beats[1]!.pongs === 1);
    const again = phone.send({ k: 'key', key: 'BACK' });
    await until('the key after the reconnect', () => t.named('request').length === 3);
    expect(t.last('request')).toEqual({ session: 1, body: { k: 'key', n: again, key: 'BACK' } });
    t.service.answer({ k: 'ack', re: again });
    expect(await phone.next()).toEqual({ k: 'ack', re: again });
    expect(t.named('left')).toEqual([]);

    t.service.close();
    expect(await phone.next()).toEqual({ k: 'bye' });
  }, 30000);

  it("ends with the room's time: the relay's 4000, no retry", async () => {
    const t = tv();
    open.push(t.service);
    const opened = await t.service.open(base, 'ar');
    if (!opened.ok) throw new Error(`open failed: ${opened.failure}`);
    await until('the tv seat', () => t.last('link')?.connected === true);
    // A socket that pinged gets the close event of the room's end at once, where local workerd would
    // otherwise deliver it at the room's next hibernation, about 10 s later (ADR-017, step 78b2).
    await until('the end', () => t.named('ended').length > 0, TEST_TTL_MS + 20000);
    expect(Date.now() - opened.exp).toBeLessThan(3000);
    expect(t.beats[0]!.pongs).toBeGreaterThanOrEqual(1);
    expect(t.named('ended')).toEqual([{ why: 'time' }]);
    expect(t.last('link')).toEqual({ connected: false, peer: false });
    await sleep(1500);
    expect(t.sockets).toHaveLength(1);
  }, TEST_TTL_MS + 30000);
});
