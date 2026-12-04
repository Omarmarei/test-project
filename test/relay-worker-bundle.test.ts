// The companion worker as the TV runs it (RELAY step 77c2a): packages/data/src/relay.worker.ts
// bundled by the TV pipeline, checked against the worker budget, then started in a Chromium 68
// stand-in realm (test/relay-worker-realm.ts) with a fake relay: `fetch` opens the room, and the
// realm's `WebSocket` is a fake tv seat. A phone made from `@lablo/crypto`'s session joins through
// it, and the app's real client (`createRelayClient`) takes it, answers a request and a page whose
// rows the worker cuts to one body, sees a burst paced under the relay's buckets in the realm's
// timers, and closes with a bye. It pings the relay as its socket opens (step 78b2's heartbeat).
// test/relay-worker.relay.test.ts runs the same bundle against the
// relay under `wrangler dev`; src/relay-service.test.ts covers the client's logic in detail.
import type { RelayPhoneSession } from '@lablo/crypto';
import { startRelaySession, toBase64Url, fromBase64Url, utf8 } from '@lablo/crypto';
import type { RelayEvents } from '@lablo/data';
import { RELAY_PACE_FRAMES } from '@lablo/data';
import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import type { RelayRow, RelayTvBody } from '@lablo/protocol/relay-frames';
import { RELAY_BODY_MAX_BYTES, readTvBody } from '@lablo/protocol/relay-frames';
import { describe, expect, it, vi } from 'vitest';
import { checkBudget, formatBudget } from '../tools/build/src/budgets';
import type { RealmSocketFactory, RelayRealm } from './relay-worker-realm';
import { relayWorkerCode, startRelayRealm } from './relay-worker-realm';

const BASE = 'http://relay.test';
const ROOM = 'R'.repeat(21) + 'A';
const EXP = 1_900_000_000_000;

interface FakeSocket {
  readonly url: string;
  binaryType: string;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  readonly sent: Uint8Array[];
  /** The text frames sent: the heartbeat's pings, each answered at once as the relay's runtime does. */
  readonly texts: string[];
  readonly closes: (number | undefined)[];
}

/** The realm's `WebSocket`: a fake tv seat each, kept in `sockets`. */
function fakeSockets(sockets: FakeSocket[]): (buffer: RelayRealm['buffer']) => RealmSocketFactory {
  return () =>
    class implements FakeSocket {
      binaryType = 'blob';
      onopen: FakeSocket['onopen'] = null;
      onmessage: FakeSocket['onmessage'] = null;
      onclose: FakeSocket['onclose'] = null;
      onerror: FakeSocket['onerror'] = null;
      readonly sent: Uint8Array[] = [];
      readonly texts: string[] = [];
      readonly closes: (number | undefined)[] = [];
      constructor(readonly url: string) {
        sockets.push(this);
      }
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
    };
}

/** `POST /v1/rooms`, answered with a room as Chromium 68's `fetch` gives it. */
function relayFetch(posts: string[]) {
  return (url: string, init: { method: string; credentials?: string }) => {
    posts.push(`${init.method} ${url} ${init.credentials ?? ''}`);
    const body = new TextEncoder().encode(JSON.stringify({ room: ROOM, exp: EXP }));
    let read = false;
    return Promise.resolve({
      status: 201,
      headers: { get: () => null },
      body: {
        getReader: () => ({
          read: () => {
            if (read) return Promise.resolve({ done: true, value: undefined });
            read = true;
            return Promise.resolve({ done: false, value: body });
          },
          cancel: () => Promise.resolve(),
        }),
      },
    });
  };
}

/** A phone on the fake seat: its open, then sealed bodies. */
class Phone {
  private readonly start: ReturnType<typeof startRelaySession>;
  session: RelayPhoneSession | null = null;
  private read = 0;
  n = 0;
  constructor(
    private readonly socket: FakeSocket,
    private readonly realm: RelayRealm,
    tvKey: Uint8Array,
  ) {
    this.start = startRelaySession(tvKey);
  }
  private frame(bytes: Uint8Array): void {
    this.socket.onmessage!({ data: this.realm.buffer(bytes) });
  }
  join(): RelayTvBody | null {
    this.frame(this.start.frame);
    const accepted = this.start.accept(this.socket.sent[this.read++]!);
    if (accepted === null) return null;
    this.session = accepted.session;
    return readTvBody(new TextDecoder().decode(accepted.body));
  }
  send(body: Record<string, unknown>): number {
    const n = ++this.n;
    this.frame(this.session!.seal(utf8(JSON.stringify({ ...body, n }))));
    return n;
  }
  /** The TV's bodies since the last look, and each frame's size. */
  bodies(): { body: RelayTvBody | null; bytes: number }[] {
    const out: { body: RelayTvBody | null; bytes: number }[] = [];
    while (this.read < this.socket.sent.length) {
      const frame = this.socket.sent[this.read++]!;
      const plain = this.session!.open(frame);
      out.push({ body: plain === null ? null : readTvBody(new TextDecoder().decode(plain)), bytes: frame.length });
    }
    return out;
  }
}

type Heard = { [K in keyof RelayEvents]: [K, RelayEvents[K]] }[keyof RelayEvents];

describe('the bundled companion worker', () => {
  it('builds to gated Chromium 68 code within the worker budget, and runs a phone remote in a Chromium 68 realm over a fake relay', async () => {
    const code = await relayWorkerCode();
    const budget = checkBudget('relay.worker.js', 'worker', code);
    console.log(formatBudget(budget));
    expect(budget.ok).toBe(true);
    // Only the relay's schemas and the bodies': not the config's, the licence's or the telemetry's.
    for (const marker of ['blocklist', 'tvIdHash', 'telemetry']) expect([marker, code.includes(marker)]).toEqual([marker, false]);

    const posts: string[] = [];
    const sockets: FakeSocket[] = [];
    const realm = startRelayRealm(code, relayFetch(posts), fakeSockets(sockets));
    const { client } = realm;
    const heard: Heard[] = [];
    for (const name of ['link', 'hello', 'request', 'left', 'ended'] as const) client.on(name, (value) => heard.push([name, value] as Heard));

    const opened = await client.call('open', { base: BASE, lang: 'ar' });
    if (!opened.ok) throw new Error(`open failed: ${opened.failure}`);
    expect([opened.room, opened.exp]).toEqual([ROOM, EXP]);
    expect(posts).toEqual([`POST ${BASE}/v1/rooms omit`]);
    expect(sockets).toHaveLength(1);
    const socket = sockets[0]!;
    // A 16-byte seat key from the realm's random bytes.
    expect(socket.url).toMatch(new RegExp(`^ws://relay\\.test/v1/rooms/${ROOM}/tv\\?key=[A-Za-z0-9_-]{21}[AQgw]$`));
    expect(socket.binaryType).toBe('arraybuffer');
    expect(socket.texts).toEqual([]);
    socket.onopen!({});
    expect(socket.texts).toEqual([RELAY_PING]);
    socket.onmessage!({ data: JSON.stringify({ t: 'state', peer: true, exp: EXP }) });
    await vi.waitFor(() => expect(heard).toEqual([['link', { connected: true, peer: true }]]));

    // The phone joins with T from the open's answer: the TV's hello in Arabic, then its own hello.
    const phone = new Phone(socket, realm, fromBase64Url(opened.key)!);
    expect(phone.join()).toEqual({ k: 'hello', v: 1, lang: 'ar' });
    const hello = phone.send({ k: 'hello', v: 1, lang: 'en', np: toBase64Url(phone.session!.reveal) });
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    expect(heard[1]).toEqual(['hello', { session: 1, sas: phone.session!.sas, lang: 'en', via: 'qr' }]);
    expect(await client.call('take', { session: 1 })).toBe(true);
    expect(phone.bodies().map((b) => b.body)).toEqual([{ k: 'ack', re: hello }]);

    // A key, and a page of 200 long Arabic names: the worker cuts it to the rows one body holds.
    const key = phone.send({ k: 'key', key: 'OK' });
    await vi.waitFor(() => expect(heard).toHaveLength(3));
    expect(heard[2]).toEqual(['request', { session: 1, body: { k: 'key', n: key, key: 'OK' } }]);
    expect(await client.call('answer', { body: { k: 'ack', re: key } })).toBe(true);
    const lineup = phone.send({ k: 'lineup', of: { t: 'sources' }, from: 0 });
    await vi.waitFor(() => expect(heard).toHaveLength(4));
    const rows: RelayRow[] = Array.from({ length: 200 }, (_, i) => ({ t: 'item', key: `x:s1:live:${i}`, kind: 'live', name: 'ق'.repeat(256) }));
    expect(await client.call('answer', { body: { k: 'lineup', re: lineup, total: 200, from: 0, rows } })).toBe(true);
    const [ack, page] = phone.bodies();
    expect(ack!.body).toEqual({ k: 'ack', re: key });
    if (page?.body?.k !== 'lineup') throw new Error('not a page');
    expect(page.body.rows.length).toBeGreaterThan(50);
    expect(page.body.rows.length).toBeLessThan(200);
    expect(page.body.rows).toEqual(rows.slice(0, page.body.rows.length));
    expect(page.bytes).toBeLessThanOrEqual(RELAY_BODY_MAX_BYTES + 100);

    // A burst past the paced capacity: the first frames leave at once, the rest on the realm's timers.
    const burst = RELAY_PACE_FRAMES.capacity + 20;
    const fields = await Promise.all(Array.from({ length: burst }, (_, i) => client.call('field', { f: i + 1, input: 'text', label: '', value: String(i), max: 10 })));
    expect(fields.every((ok) => ok)).toBe(true);
    const sent = socket.sent.length;
    const immediate = phone.bodies().map((b) => (b.body?.k === 'field' ? b.body.value : '?'));
    expect(immediate.length).toBeLessThan(burst);
    await vi.waitFor(() => expect(socket.sent.length).toBe(sent + burst - immediate.length), { timeout: 5000 });
    const values = [...immediate, ...phone.bodies().map((b) => (b.body?.k === 'field' ? b.body.value : '?'))];
    expect(values).toEqual(Array.from({ length: burst }, (_, i) => String(i)));

    // Close: the bye, then the socket closed with 1000; nothing left waiting.
    await client.call('close');
    expect(phone.bodies().map((b) => b.body)).toEqual([{ k: 'bye' }]);
    expect(socket.closes).toEqual([1000]);
    expect(socket.texts).toEqual([RELAY_PING]);
    expect([socket.onopen, socket.onmessage, socket.onclose, socket.onerror]).toEqual([null, null, null, null]);
    expect(heard.map(([name]) => name)).toEqual(['link', 'hello', 'request', 'request']);

    // The same bundle serves the helper listener's calls (step 79b2b); this realm has no database: `failed`.
    const served = client as unknown as { call(method: string, req?: unknown): Promise<unknown> };
    expect(await served.call('listen', { base: BASE, lang: 'ar' })).toBe('failed');
    expect(await served.call('helpersChanged')).toBe(false);
    client.close();
  }, 120_000);
});
