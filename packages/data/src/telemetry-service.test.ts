import type { TelemetryEvent } from '@lablo/protocol';
import { readTelemetryEvents, telemetryBatchSchema, telemetryEraseRequestSchema } from '@lablo/protocol';
import { TELEMETRY_BODY_MAX_BYTES, TELEMETRY_ID_DAYS } from '@lablo/protocol/telemetry-buckets';
import { afterEach, describe, expect, it } from 'vitest';
import type { ByteRequest, ByteResponse, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import { getValue, openDatabase, transact } from './idb';
import { LICENCE_EPOCH_MS } from './licence-state';
import { emptyProfile, saveProfile } from './profile';
import type { RpcPort } from './rpc';
import { RpcClient, serveRpc } from './rpc';
import { STORE } from './schema';
import type { TelemetrySendRequest, TelemetrySendResult } from './telemetry-service';
import {
  FUNNEL_RETURN_MS,
  TELEMETRY_CAPABILITY_KEY,
  TELEMETRY_FUNNEL_KEY,
  TELEMETRY_ID_AT_KEY,
  TELEMETRY_ID_BYTES,
  TELEMETRY_ID_KEY,
  TELEMETRY_QUEUE_KEY,
  TELEMETRY_QUEUE_MAX,
  TELEMETRY_TIMEOUT_MS,
  batchBody,
  capabilityKey,
  knownStrings,
  samplePoint,
  sampled,
  scrubbedCrash,
  telemetryHandlers,
  utf8Length,
} from './telemetry-service';
import type { Clock } from './throttle';
import { freshFactory, giveAnswers, giveAnswersOnce } from './test-support';
import { VIEWER_KEY, mainViewer } from './viewers';

const opened: IDBDatabase[] = [];
const ports: MessagePort[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
  for (const port of ports.splice(0)) port.close();
});

const BASE = 'http://api.test';

const start = (at: number): TelemetryEvent => ({ kind: 'app_start', at, tier: 'full', coldStartMs: 1200 + at, catalog: '1k+' });
const capability = (at: number, firmware = '05.30.40'): TelemetryEvent => ({ kind: 'capability', at, model: '43UK6300PLB', firmware, chromium: 68, probes: { mse: true, year: 2018 } });
const crash = (at: number, stack: string): TelemetryEvent => ({ kind: 'crash', at, where: 'main', stack });
const funnel = (step: 'install' | 'first_source' | 'first_play' | 'return_d7', at: number): TelemetryEvent => ({ kind: 'funnel', at, step });
const DAY = 86_400_000;

function request(events: TelemetryEvent[], fields: Partial<TelemetrySendRequest> = {}): TelemetrySendRequest {
  return { events, base: BASE, platform: 'webos', appVersion: '1.2.3', sampling: null, ...fields };
}

/** One post the transport saw. */
interface Posted {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: string;
}

/** How the transport answers the next post: a status, a network failure, or never. */
type Answer = number | 'network' | 'hang';

/** A transport that records each post and answers from `answers` (200 once they run out). */
function apiTransport(answers: Answer[] = []) {
  const posts: Posted[] = [];
  let cancelled = 0;
  const transport: ByteTransport = {
    get(url: string, req: ByteRequest = {}): Promise<ByteResponse> {
      posts.push({ url, method: req.method, headers: { ...(req.headers ?? {}) }, body: req.body ?? '' });
      const answer = answers.shift() ?? 200;
      if (answer === 'network') return Promise.reject(new NetworkError());
      if (answer === 'hang') return new Promise<ByteResponse>(() => undefined);
      return Promise.resolve({
        status: answer,
        header: () => null,
        read: () => Promise.reject(new Error('The body is never read')),
        cancel: () => {
          cancelled++;
        },
      });
    },
  };
  return { transport, posts, cancelled: () => cancelled };
}

/** A clock whose time limit never comes, or comes at once (`now`); it reads `time()` (default 0). */
function testClock(limit: 'never' | 'now' = 'never', time: () => number = () => 0): Clock & { slept: number[] } {
  const slept: number[] = [];
  return {
    slept,
    now: time,
    sleep: (ms) => {
      slept.push(ms);
      return limit === 'now' ? Promise.resolve() : new Promise<void>(() => undefined);
    },
  };
}

/** The 16 bytes `random` gives on its n-th call: no two alike, in no symmetric order. */
const idBytes = (n: number): Uint8Array => Uint8Array.from({ length: 16 }, (_, i) => (n * 41 + i * i * 3 + 7) & 255);

function setup(options: { answers?: Answer[]; limit?: 'never' | 'now'; factory?: IDBFactory; now?: () => number } = {}) {
  const factory = options.factory ?? freshFactory();
  // (Awaited before each opening: a TV that said yes to the reports, unless the test says otherwise.)
  const said = giveAnswersOnce(factory, { reports: true });
  const api = apiTransport(options.answers);
  const clock = testClock(options.limit, options.now);
  const randoms: number[] = [];
  let opens = 0;
  let closes = 0;
  const handlers = telemetryHandlers({
    openDb: async () => {
      await said;
      opens++;
      const db = await openDatabase(factory);
      opened.push(db);
      const close = db.close.bind(db);
      db.close = () => {
        closes++;
        close();
      };
      return db;
    },
    transport: api.transport,
    clock,
    random: (length) => {
      randoms.push(length);
      return idBytes(randoms.length - 1);
    },
  });
  return { factory, api, clock, randoms, send: (req: TelemetrySendRequest) => handlers.send(req), erase: (base: string) => handlers.erase({ base }), counts: () => ({ opens, closes }) };
}

async function kv(factory: IDBFactory, key: string): Promise<unknown> {
  const db = await openDatabase(factory);
  opened.push(db);
  return getValue(db, STORE.kv, key);
}

async function putKv(factory: IDBFactory, key: string, value: unknown): Promise<void> {
  const db = await openDatabase(factory);
  opened.push(db);
  await transact(db, STORE.kv, 'readwrite', (tx) => {
    tx.objectStore(STORE.kv).put(value, key);
  });
}

async function putProfile(factory: IDBFactory, fields: Record<string, unknown>): Promise<void> {
  const db = await openDatabase(factory);
  opened.push(db);
  await saveProfile(db, { ...emptyProfile(), ...fields });
}

interface Batch {
  installId: string;
  platform: string;
  appVersion: string;
  events: TelemetryEvent[];
}

const batchOf = (posted: Posted): Batch => JSON.parse(posted.body) as Batch;

/** The base64url of `idBytes(n)`, as the worker writes it. */
const idText = (n: number): string => Buffer.from(idBytes(n)).toString('base64url');

describe("telemetry's records in kv", () => {
  it('keep their keys and limits (pinned: a TV that changed them would lose its queue or make a new ID)', () => {
    expect(TELEMETRY_ID_KEY).toBe('telemetry.id');
    expect(TELEMETRY_ID_AT_KEY).toBe('telemetry.idAt');
    expect(TELEMETRY_QUEUE_KEY).toBe('telemetry.queue');
    expect(TELEMETRY_CAPABILITY_KEY).toBe('telemetry.capability');
    expect(TELEMETRY_FUNNEL_KEY).toBe('telemetry.funnel');
    expect(FUNNEL_RETURN_MS).toBe(7 * 24 * 3_600_000);
    expect(TELEMETRY_QUEUE_MAX).toBe(200);
    expect(TELEMETRY_TIMEOUT_MS).toBe(20_000);
    expect(TELEMETRY_ID_BYTES).toBe(16);
    expect(TELEMETRY_ID_DAYS).toBe(30);
  });
});

describe('sampling', () => {
  it('places each install and kind at a fixed point in [0, 1): FNV-1a of `id:kind` over 2^32', () => {
    const id = idText(0);
    // FNV-1a by hand, byte by byte.
    let h = 0x811c9dc5;
    for (const byte of Buffer.from(`${id}:app_start`, 'utf8')) h = Math.imul(h ^ byte, 0x01000193);
    expect(samplePoint(id, 'app_start')).toBe((h >>> 0) / 2 ** 32);
    expect(samplePoint(id, 'app_start')).toBe(samplePoint(id, 'app_start'));
    expect(samplePoint(id, 'crash')).not.toBe(samplePoint(id, 'app_start'));
    expect(samplePoint(idText(1), 'app_start')).not.toBe(samplePoint(id, 'app_start'));
    for (let n = 0; n < 50; n++) {
      const point = samplePoint(idText(n), 'stall');
      expect(point).toBeGreaterThanOrEqual(0);
      expect(point).toBeLessThan(1);
    }
  });

  it('keeps a kind with no rate, never one at 0, always one at 1, and one in between when its point is under the rate', () => {
    const id = idText(3);
    expect(sampled(id, 'stall', null)).toBe(true);
    expect(sampled(id, 'stall', {})).toBe(true);
    expect(sampled(id, 'stall', { crash: 0 })).toBe(true);
    expect(sampled(id, 'stall', { stall: 0 })).toBe(false);
    expect(sampled(id, 'stall', { stall: 1 })).toBe(true);
    const point = samplePoint(id, 'stall');
    expect(sampled(id, 'stall', { stall: point })).toBe(false);
    expect(sampled(id, 'stall', { stall: point + 1e-9 })).toBe(true);
    // A name every object has is no rate of its own.
    expect(sampled(id, 'constructor', {})).toBe(true);
    // Across many installs, a rate keeps about its share.
    let kept = 0;
    for (let n = 0; n < 2000; n++) if (sampled(idText(n), 'play_result', { play_result: 0.25 })) kept++;
    expect(kept).toBeGreaterThan(400);
    expect(kept).toBeLessThan(600);
  });
});

describe('capabilityKey', () => {
  it('is the same for a repeat at another time, and differs with the app version, the firmware or a probe', () => {
    const key = capabilityKey(capability(1), '1.2.3');
    expect(capabilityKey(capability(2), '1.2.3')).toBe(key);
    expect(capabilityKey(capability(1), '1.2.4')).not.toBe(key);
    expect(capabilityKey(capability(1, '05.30.41'), '1.2.3')).not.toBe(key);
    expect(capabilityKey({ ...capability(1), probes: { mse: false, year: 2018 } } as TelemetryEvent, '1.2.3')).not.toBe(key);
    expect(capabilityKey({ ...capability(1), chromium: null } as TelemetryEvent, '1.2.3')).not.toBe(key);
    expect(capabilityKey({ ...capability(1), model: 'X' } as TelemetryEvent, '1.2.3')).not.toBe(key);
    expect(capabilityKey(start(1), '1.2.3')).toBe('');
  });
});

describe('utf8Length', () => {
  it("counts each character's UTF-8 bytes, at each boundary, a surrogate pair as its 4", () => {
    const samples = ['', 'a', '\u007f', '\u0080', '\u07ff', '\u0800', '\uffff', '\ud800\udc00', '\udbff\udfff', '\ud83d\ude00', 'b\u00e9\u0628\u20ac\ud83d\ude00z'];
    for (const text of samples) expect([text, utf8Length(text)]).toEqual([text, Buffer.byteLength(text, 'utf8')]);
    expect(utf8Length('\u007f\u0080\u07ff\u0800\uffff\ud800\udc00\udbff\udfff')).toBe(1 + 2 + 2 + 3 + 3 + 4 + 4);
  });
});

describe('batchBody', () => {
  it('is the envelope with the oldest events that fit in the body, at least one', () => {
    const events = [start(1), capability(2)];
    const { body, count } = batchBody('id', 'webos', '1.2.3', events);
    expect(count).toBe(2);
    expect(JSON.parse(body)).toEqual({ installId: 'id', platform: 'webos', appVersion: '1.2.3', events });

    // Crashes of 4,000 three-byte characters (the euro sign): 12 KB each, so five fit in 64 KB and the sixth doesn't.
    const big = Array.from({ length: 8 }, (_, i) => crash(i, '€'.repeat(4000)));
    const split = batchBody('id', 'webos', '1.2.3', big);
    expect(split.count).toBe(5);
    expect(Buffer.byteLength(split.body, 'utf8')).toBeLessThanOrEqual(TELEMETRY_BODY_MAX_BYTES);
    expect((JSON.parse(split.body) as Batch).events).toEqual(big.slice(0, 5));

    // Filled to the byte: an event that would end exactly at the limit goes in, one byte more doesn't.
    const head = batchBody('id', 'webos', '1.2.3', [crash(0, '')]).body;
    const room = TELEMETRY_BODY_MAX_BYTES - Buffer.byteLength(head, 'utf8') - 1;
    const exact = [crash(0, ''), crash(0, 'x'.repeat(room - JSON.stringify(crash(0, '')).length))];
    expect(Buffer.byteLength(batchBody('id', 'webos', '1.2.3', exact).body, 'utf8')).toBe(TELEMETRY_BODY_MAX_BYTES);
    expect(batchBody('id', 'webos', '1.2.3', exact).count).toBe(2);
    const over = [crash(0, ''), crash(0, 'x'.repeat(room - JSON.stringify(crash(0, '')).length + 1))];
    expect(batchBody('id', 'webos', '1.2.3', over).count).toBe(1);

    // A surrogate pair counts as its 4 bytes.
    const emoji = [crash(0, ''), crash(0, '😀'.repeat(Math.floor((room - JSON.stringify(crash(0, '')).length) / 4)) + 'x'.repeat((room - JSON.stringify(crash(0, '')).length) % 4))];
    expect(Buffer.byteLength(batchBody('id', 'webos', '1.2.3', emoji).body, 'utf8')).toBe(TELEMETRY_BODY_MAX_BYTES);
    expect(batchBody('id', 'webos', '1.2.3', emoji).count).toBe(2);

    // One event alone over the limit still goes (the API refuses it, and so it is dropped).
    const huge = batchBody('id', 'webos', '1.2.3', [crash(0, 'x'.repeat(TELEMETRY_BODY_MAX_BYTES)), start(1)]);
    expect(huge.count).toBe(1);
    // At most the batch's 200.
    expect(batchBody('id', 'webos', '1.2.3', Array.from({ length: 250 }, (_, i) => start(i))).count).toBe(200);
  });
});

describe('knownStrings', () => {
  it("gives each source's and guide's link, server, origin and login, and each link's user, password, host and query logins", () => {
    const doc = {
      v: 9,
      sources: [
        { id: 's1', type: 'xtream', name: 'Panel', account: { base: 'http://Panel.Example.tv:8080/sub', username: 'omar.k', password: 'p@ss99' }, added: 1 },
        { id: 's2', type: 'm3u', name: 'List', url: 'https://cdn.list-host.xyz/get.php?username=listuser&password=list%2Fpass&type=m3u_plus', added: 2 },
        { id: 's3', type: 'm3u-file', name: 'Phone file', added: 3 },
        { id: 's4', type: 'xtream', name: 'Restored', account: null, base: 'http://restored.example.iptv:25461', added: 4 },
        { id: 's5', type: 'm3u', name: 'Restored list', url: null, origin: 'http://origin.example.net', added: 5 },
        { id: 's6', type: 'm3u', name: 'Inline', url: 'http://u%40ser:pa%3Ass@1.2.3.4:8000/list.m3u', added: 6 },
      ],
      guides: [
        { id: 'g1', url: 'http://epg.example.org/guide.xml?token=tok123&KEY=k%E0%A4%A' },
        { id: 'g2', url: null, origin: 'http://[2001:db8::1]:8080' },
      ],
    };
    expect(knownStrings(doc)).toEqual([
      'http://Panel.Example.tv:8080/sub',
      'Panel.Example.tv',
      'panel.example.tv',
      'omar.k',
      'p@ss99',
      'https://cdn.list-host.xyz/get.php?username=listuser&password=list%2Fpass&type=m3u_plus',
      'cdn.list-host.xyz',
      'listuser',
      'list%2Fpass',
      'list/pass',
      'http://restored.example.iptv:25461',
      'restored.example.iptv',
      'http://origin.example.net',
      'origin.example.net',
      'http://u%40ser:pa%3Ass@1.2.3.4:8000/list.m3u',
      'u%40ser',
      'u@ser',
      'pa%3Ass',
      'pa:ss',
      '1.2.3.4',
      'http://epg.example.org/guide.xml?token=tok123&KEY=k%E0%A4%A',
      'epg.example.org',
      'tok123',
      // A value that doesn't decode is kept as it is.
      'k%E0%A4%A',
      'http://[2001:db8::1]:8080',
      '[2001:db8::1]',
    ]);
  });

  it("reads a version 2 or 3 profile's guide links from its sources (`epgUrl`)", () => {
    const doc = { v: 3, sources: [{ id: 's1', type: 'm3u', name: 'Old', url: 'http://old.example.tv/l.m3u', epgUrl: 'http://old-epg.example.tv/e.xml', added: 1 }] };
    expect(knownStrings(doc)).toEqual(['http://old.example.tv/l.m3u', 'old.example.tv', 'http://old-epg.example.tv/e.xml', 'old-epg.example.tv']);
  });

  it('gives nothing for a profile without sources or guides, or with entries that are not records', () => {
    for (const doc of [
      undefined,
      null,
      'doc',
      42,
      {},
      { sources: 'none', guides: {} },
      // A list-like record is not a list.
      { sources: { length: 1, 0: { url: 'http://x.example.com' } } },
      { sources: [null, undefined, 5, 'x', { account: 'text' }, { url: 42, account: { username: '' } }] },
    ]) {
      expect(knownStrings(doc)).toEqual([]);
    }
    // A link with no host, and a server that isn't a link: the text alone.
    expect(knownStrings({ guides: [{ url: 'file:///guide.xml' }], sources: [{ account: { base: 'panel-without-scheme' } }] })).toEqual(['panel-without-scheme', 'file:///guide.xml']);
    // An empty user and an empty query login: nothing for them.
    expect(knownStrings({ guides: [{ url: 'http://@empty.example.net/x?password=' }] })).toEqual(['http://@empty.example.net/x?password=', 'empty.example.net']);
  });
});

describe('scrubbedCrash', () => {
  it("scrubs the stack with the known strings and the scrubber's rules, and keeps only the schema's fields", () => {
    const known = knownStrings({ sources: [{ account: { base: 'http://Panel.Example.tv:8080/sub', username: 'omar.k', password: 'p@ss99' } }] });
    const raw = 'Uncaught Error: login omar.k refused by Panel.Example.tv at http://Panel.Example.tv:8080/sub/player_api.php?username=omar.k\n    at query.worker.js:1:2';
    const event = { kind: 'crash', at: 5, where: 'worker', stack: raw, extra: 'Panel.Example.tv' } as TelemetryEvent & { kind: 'crash' };
    expect(scrubbedCrash(event, known)).toEqual({ kind: 'crash', at: 5, where: 'worker', stack: 'Uncaught Error: login [login] refused by [login] at [url]\n    at query.worker.js:1:2' });
    // Without them, the rules still take the URL and the host.
    expect(scrubbedCrash(event, []).stack).toBe('Uncaught Error: login omar.k refused by [host] at [url]\n    at query.worker.js:1:2');
    // A stack that isn't text (an older or broken caller) is stored empty.
    expect(scrubbedCrash({ ...event, stack: 42 as unknown as string }, known)).toEqual({ kind: 'crash', at: 5, where: 'worker', stack: '' });
  });
});

describe('the telemetry worker: send', () => {
  it("scrubs each crash's stack with the stored profile's logins, links and hosts before it is queued, and posts it scrubbed", async () => {
    const t = setup({ answers: [500] });
    await putProfile(t.factory, {
      sources: [{ id: 's1', type: 'xtream', name: 'Panel', account: { base: 'http://Panel.Example.tv:8080/sub', username: 'omar.k', password: 'p@ss99' }, added: 1 }],
      guides: [{ id: 'g1', url: 'http://cdn.list-host.xyz/epg?username=listuser' }],
    });
    const raw =
      'Uncaught (in promise) Error: The panel said no to omar.k with p@ss99 at http://Panel.Example.tv:8080/sub/player_api.php?username=omar.k&password=p@ss99\n' +
      '    at f (file:///media/developer/apps/usr/palm/applications/com.lablo.iptv/main.js:1:2345)\n' +
      '    at listhost cdn.list-host.xyz listuser';
    const scrubbed = 'Uncaught (in promise) Error: The panel said no to [login] with [login] at [url]\n    at f (main.js:1:2345)\n    at listhost [login] [login]';
    expect(await t.send(request([start(1), crash(2, raw)]))).toEqual({ state: 'failed', failure: 'status', status: 500, queued: 2 });
    // Stored scrubbed: the raw stack is never written.
    const queued = await kv(t.factory, TELEMETRY_QUEUE_KEY);
    expect(queued).toEqual([start(1), { kind: 'crash', at: 2, where: 'main', stack: scrubbed }]);
    for (const body of [JSON.stringify(queued), t.api.posts[0]!.body]) {
      for (const secret of ['omar.k', 'p@ss99', 'Panel.Example', 'panel.example', 'list-host', 'listuser', 'http', '8080', '/media/']) expect(body).not.toContain(secret);
    }
    expect(readTelemetryEvents(batchOf(t.api.posts[0]!).events)).toEqual({ events: [start(1), { kind: 'crash', at: 2, where: 'main', stack: scrubbed }], dropped: 0 });
    // Sent as stored.
    expect(await t.send(request([]))).toEqual({ state: 'sent', sent: 2, queued: 0 });
    expect(t.api.posts[1]!.body).toBe(t.api.posts[0]!.body);
  });

  it('scrubs a crash with the generic rules when there is no profile, and cuts it to the schema', async () => {
    const t = setup();
    const long = 'Uncaught Error: panel.example.tv 10.0.0.1:8080 ' + 'x'.repeat(5000);
    expect(await t.send(request([crash(1, long)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    const stack = (batchOf(t.api.posts[0]!).events[0] as { stack: string }).stack;
    expect(stack.slice(0, 30)).toBe('Uncaught Error: [host] [ip] xx');
    expect(stack).toHaveLength(4000);
  });

  it('makes the install ID once, queues the events and posts them to the API, which the server reads whole', async () => {
    const t = setup();
    const answer = await t.send(request([start(1), capability(2)]));
    expect(answer).toEqual({ state: 'sent', sent: 2, queued: 0 });
    expect(t.randoms).toEqual([16]);
    expect(await kv(t.factory, TELEMETRY_ID_KEY)).toBe(idText(0));
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toBeUndefined();
    expect(t.api.posts).toHaveLength(1);
    const posted = t.api.posts[0]!;
    expect(posted.url).toBe(`${BASE}/v1/telemetry`);
    expect(posted.method).toBe('POST');
    expect(posted.headers).toEqual({ 'content-type': 'application/json' });
    const batch = batchOf(posted);
    expect(batch).toEqual({ installId: idText(0), platform: 'webos', appVersion: '1.2.3', events: [start(1), capability(2)] });
    expect(telemetryBatchSchema.safeParse(batch).success).toBe(true);
    expect(readTelemetryEvents(batch.events)).toEqual({ events: [start(1), capability(2)], dropped: 0 });
    // The answer's body is never read; the connection is let go.
    expect(t.api.cancelled()).toBe(1);
    expect(t.clock.slept).toEqual([TELEMETRY_TIMEOUT_MS]);
    expect(t.counts()).toEqual({ opens: 1, closes: 1 });

    // The next send keeps the ID.
    expect(await t.send(request([start(3)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(t.randoms).toEqual([16]);
    expect(batchOf(t.api.posts[1]!).installId).toBe(idText(0));
  });

  it('makes a new ID for one that is not an ID', async () => {
    for (const broken of [42, 'short', idText(5) + 'A', idText(5).slice(0, 21) + 'B', { id: idText(5) }]) {
      const t = setup();
      await putKv(t.factory, TELEMETRY_ID_KEY, broken);
      await t.send(request([start(1)]));
      expect(await kv(t.factory, TELEMETRY_ID_KEY)).toBe(idText(0));
      expect(batchOf(t.api.posts[0]!).installId).toBe(idText(0));
    }
    // A good one is kept.
    const t = setup();
    await putKv(t.factory, TELEMETRY_ID_KEY, idText(7));
    await putKv(t.factory, TELEMETRY_ID_AT_KEY, 0);
    await t.send(request([start(1)]));
    expect(t.randoms).toEqual([]);
    expect(batchOf(t.api.posts[0]!).installId).toBe(idText(7));
  });

  it('with the switch off, deletes the queue, the ID, the last capability and the funnel, and posts nothing', async () => {
    const t = setup({ answers: [500] });
    await t.send(request([start(1), capability(2), funnel('install', 1)]));
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toHaveLength(3);
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 1 });
    await giveAnswers(t.factory, { reports: false });
    expect(await t.send(request([start(3)]))).toEqual({ state: 'off' });
    expect(t.api.posts).toHaveLength(1);
    for (const key of [TELEMETRY_QUEUE_KEY, TELEMETRY_ID_KEY, TELEMETRY_ID_AT_KEY, TELEMETRY_CAPABILITY_KEY, TELEMETRY_FUNNEL_KEY]) expect(await kv(t.factory, key)).toBeUndefined();
    expect(t.counts()).toEqual({ opens: 2, closes: 2 });

    // On again: a new ID, and the same capability is queued again.
    await giveAnswers(t.factory, { reports: true });
    expect(await t.send(request([capability(4)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[1]!)).toMatchObject({ installId: idText(1), events: [capability(4)] });
    // The new ID's funnel starts again: its install is sent.
    expect(await t.send(request([funnel('install', 5)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[2]!)).toEqual(expect.objectContaining({ installId: idText(1), events: [funnel('install', 5)] }));
  });

  it("posts after this TV's yes, whatever an older app's profile says", async () => {
    for (const fields of [{}, { telemetry: false }]) {
      const t = setup();
      await putProfile(t.factory, fields);
      expect(await t.send(request([start(1)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    }
  });

  it('samples per kind: a kind this install does not send is never queued, and nothing left posts nothing', async () => {
    const t = setup();
    expect(await t.send(request([start(1), capability(2)], { sampling: { app_start: 0, capability: 0 } }))).toEqual({ state: 'empty' });
    expect(t.api.posts).toEqual([]);
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toBeUndefined();
    // The ID is made for the decision, and kept.
    expect(await kv(t.factory, TELEMETRY_ID_KEY)).toBe(idText(0));
    // A sampled-out capability isn't kept as sent: it is queued when its kind is sent again.
    expect(await kv(t.factory, TELEMETRY_CAPABILITY_KEY)).toBeUndefined();

    const point = samplePoint(idText(0), 'app_start');
    expect(await t.send(request([start(3), start(4), capability(5)], { sampling: { app_start: point + 1e-9, capability: 1 } }))).toEqual({ state: 'sent', sent: 3, queued: 0 });
    expect(await t.send(request([start(6), capability(7, 'new')], { sampling: { app_start: point, capability: 1 } }))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[1]!).events).toEqual([capability(7, 'new')]);
  });

  it("queues a capability only when it changed since the last one queued", async () => {
    const t = setup();
    await t.send(request([capability(1), capability(2)]));
    expect(batchOf(t.api.posts[0]!).events).toEqual([capability(1)]);
    expect(await kv(t.factory, TELEMETRY_CAPABILITY_KEY)).toBe(capabilityKey(capability(1), '1.2.3'));
    expect(await t.send(request([capability(3)]))).toEqual({ state: 'empty' });
    // A firmware update, then an app update.
    await t.send(request([capability(4, '05.30.41')]));
    await t.send(request([capability(5, '05.30.41')], { appVersion: '1.2.4' }));
    expect(t.api.posts.map((p) => batchOf(p).events)).toEqual([[capability(1)], [capability(4, '05.30.41')], [capability(5, '05.30.41')]]);
  });

  it('sends each funnel step once per install: kept in kv with its time, in the same transaction as the queue', async () => {
    const t = setup({ answers: [500] });
    // A failed post keeps the steps queued; the record already holds them, so a repeat is not queued twice.
    expect(await t.send(request([start(1), funnel('install', 1), funnel('first_source', 2), funnel('install', 3)]))).toMatchObject({ state: 'failed', queued: 3 });
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 1, first_source: 2 });
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toEqual([start(1), funnel('install', 1), funnel('first_source', 2)]);
    expect(await t.send(request([funnel('install', 4), funnel('first_source', 5), funnel('first_play', 6)]))).toEqual({ state: 'sent', sent: 4, queued: 0 });
    expect(batchOf(t.api.posts[1]!).events).toEqual([start(1), funnel('install', 1), funnel('first_source', 2), funnel('first_play', 6)]);
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 1, first_source: 2, first_play: 6 });
    // Every step seen: a later start's steps post nothing.
    expect(await t.send(request([funnel('install', 7), funnel('first_play', 8)]))).toEqual({ state: 'empty' });
    expect(t.api.posts).toHaveLength(2);
  });

  it('adds the day-7 return to a send whose clock reads 7 days or more after the recorded install, once', async () => {
    let now = 1000;
    const t = setup({ now: () => now });
    await t.send(request([funnel('install', 1000)]));
    // A week short by a millisecond: nothing.
    now = 1000 + FUNNEL_RETURN_MS - 1;
    expect(await t.send(request([start(now)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[1]!).events).toEqual([start(now)]);
    // The week: after the send's own events.
    now = 1000 + FUNNEL_RETURN_MS;
    expect(await t.send(request([start(now)]))).toEqual({ state: 'sent', sent: 2, queued: 0 });
    expect(batchOf(t.api.posts[2]!).events).toEqual([start(now), funnel('return_d7', now)]);
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 1000, return_d7: now });
    // Once: a month on, nothing more; a send with no events of its own posts nothing.
    now += 30 * DAY;
    expect(await t.send(request([start(now)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(await t.send(request([]))).toEqual({ state: 'empty' });
  });

  it('adds no day-7 return without a recorded install, nor while the clock reads before it', async () => {
    let now = 8 * DAY;
    const t = setup({ now: () => now });
    // A first send a week into a clock: no install recorded, nothing to measure from.
    expect(await t.send(request([start(now)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toBeUndefined();
    // An install recorded later than the clock reads (a clock set back): nothing yet.
    await t.send(request([funnel('install', 20 * DAY)]));
    expect(await t.send(request([start(now)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    now = 27 * DAY;
    expect(await t.send(request([]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[3]!).events).toEqual([funnel('return_d7', 27 * DAY)]);
  });

  it('samples the funnel per install like any kind: sampled out, nothing is queued, recorded or added', async () => {
    const t = setup({ now: () => 9 * DAY });
    await putKv(t.factory, TELEMETRY_ID_KEY, idText(3));
    await putKv(t.factory, TELEMETRY_ID_AT_KEY, 0);
    await putKv(t.factory, TELEMETRY_FUNNEL_KEY, { install: DAY });
    expect(await t.send(request([funnel('first_play', 2)], { sampling: { funnel: 0 } }))).toEqual({ state: 'empty' });
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: DAY });
    // At its rate: kept, and the week's return added.
    expect(await t.send(request([funnel('first_play', 3)], { sampling: { funnel: samplePoint(idText(3), 'funnel') + 1e-9 } }))).toEqual({ state: 'sent', sent: 2, queued: 0 });
    expect(batchOf(t.api.posts[0]!).events).toEqual([funnel('first_play', 3), funnel('return_d7', 9 * DAY)]);
  });

  it('reads a stored funnel that is not a record as none, and only its entries that are times', async () => {
    for (const broken of ['x', 7, null, [1, 2], { install: 'soon' }]) {
      const t = setup();
      await putKv(t.factory, TELEMETRY_FUNNEL_KEY, broken);
      expect(await t.send(request([funnel('install', 5)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
      expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 5 });
    }
    // A kept record's steps stand; an entry that is not a time is dropped.
    const t = setup({ now: () => 0 });
    await putKv(t.factory, TELEMETRY_ID_KEY, idText(3));
    await putKv(t.factory, TELEMETRY_ID_AT_KEY, 0);
    await putKv(t.factory, TELEMETRY_FUNNEL_KEY, { install: 1, first_play: 2, purchased: 'later' });
    expect(await t.send(request([funnel('install', 3), funnel('first_source', 4)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toEqual({ install: 1, first_play: 2, first_source: 4 });
  });

  describe('the install number changes every 30 days', () => {
    const MONTH = TELEMETRY_ID_DAYS * DAY;

    it('a number 30 days old is replaced: what waited under it is dropped, the steps are kept, and no return is measured across the change', async () => {
      let now = 1000;
      const t = setup({ now: () => now, answers: [500, 500] });
      await t.send(request([start(1), capability(2), funnel('install', 1000)]));
      expect(await kv(t.factory, TELEMETRY_ID_AT_KEY)).toBe(1000);
      // A millisecond short: the same number, and its queue still waits.
      now = 1000 + MONTH - 1;
      // (The week's return was due long ago: this TV was off. It counts under the number that saw the install.)
      expect(await t.send(request([start(3)]))).toMatchObject({ state: 'failed', queued: 5 });
      expect(await kv(t.factory, TELEMETRY_ID_KEY)).toBe(idText(0));
      // 30 days: a new number, sent with this send's own events only, the capability with it.
      now = 1000 + MONTH;
      expect(await t.send(request([start(4), capability(5), funnel('install', 6), funnel('first_play', 7)]))).toEqual({ state: 'sent', sent: 3, queued: 0 });
      expect(batchOf(t.api.posts[2]!)).toMatchObject({ installId: idText(1), events: [start(4), capability(5), funnel('first_play', 7)] });
      expect(await kv(t.factory, TELEMETRY_ID_KEY)).toBe(idText(1));
      expect(await kv(t.factory, TELEMETRY_ID_AT_KEY)).toBe(now);
      expect(await kv(t.factory, TELEMETRY_FUNNEL_KEY)).toMatchObject({ install: 1000, first_play: 7 });
      // And again 30 days after that change, not before.
      now += MONTH - 1;
      await t.send(request([start(8)]));
      expect(batchOf(t.api.posts[3]!).installId).toBe(idText(1));
      now += 1;
      await t.send(request([start(9)]));
      expect(batchOf(t.api.posts[4]!).installId).toBe(idText(2));
    });

    it('sends no day-7 return once the number changed since the install', async () => {
      let now = 25 * DAY;
      const t = setup({ now: () => now });
      await putKv(t.factory, TELEMETRY_ID_KEY, idText(5));
      await putKv(t.factory, TELEMETRY_ID_AT_KEY, 0);
      await t.send(request([funnel('install', now)]));
      now = 30 * DAY;
      await t.send(request([start(now)]));
      expect(batchOf(t.api.posts[1]!)).toMatchObject({ installId: idText(0), events: [start(now)] });
      now = 40 * DAY;
      await t.send(request([start(now)]));
      expect(batchOf(t.api.posts[2]!)).toMatchObject({ installId: idText(0), events: [start(now)] });
    });

    it('a number kept with no day, or with one that is not a time, is replaced at once', async () => {
      for (const at of [undefined, null, 'soon', NaN, Infinity]) {
        const t = setup({ now: () => 5000 });
        await putKv(t.factory, TELEMETRY_ID_KEY, idText(7));
        await putKv(t.factory, TELEMETRY_QUEUE_KEY, [start(1)]);
        if (at !== undefined) await putKv(t.factory, TELEMETRY_ID_AT_KEY, at);
        expect(await t.send(request([start(2)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
        expect(batchOf(t.api.posts[0]!)).toMatchObject({ installId: idText(0), events: [start(2)] });
        expect(await kv(t.factory, TELEMETRY_ID_AT_KEY)).toBe(5000);
      }
    });

    it('a clock that went back keeps the number; one set right moves its day back with it', async () => {
      const ahead = LICENCE_EPOCH_MS + 900 * DAY;
      let now = ahead;
      const t = setup({ now: () => now });
      await t.send(request([start(1)]));
      // A clock not set yet (a TV just plugged in) says nothing about the day.
      now = DAY;
      await t.send(request([start(2)]));
      expect(batchOf(t.api.posts[1]!).installId).toBe(idText(0));
      expect(await kv(t.factory, TELEMETRY_ID_AT_KEY)).toBe(ahead);
      // Set right, years before: the same number, for 30 days from now.
      now = LICENCE_EPOCH_MS + DAY;
      await t.send(request([start(3)]));
      expect(batchOf(t.api.posts[2]!).installId).toBe(idText(0));
      expect(await kv(t.factory, TELEMETRY_ID_AT_KEY)).toBe(now);
      now += MONTH;
      await t.send(request([start(4)]));
      expect(batchOf(t.api.posts[3]!).installId).toBe(idText(1));
    });
  });

  describe('a kids profile in use', () => {
    const kids = { viewers: [mainViewer(), { id: 'kid', name: 'Kid', colour: 2, kind: 'kids', data: {}, kids: { lists: [], groups: [] } }, { id: 'v2', name: 'Two', colour: 3, kind: 'adult', data: {} }] };

    it('nothing is kept and nothing is posted; what waited is sent once a grown-up is back', async () => {
      const t = setup({ answers: [500] });
      await putProfile(t.factory, kids);
      await t.send(request([start(1), funnel('install', 1)]));
      const before = await Promise.all([TELEMETRY_QUEUE_KEY, TELEMETRY_ID_KEY, TELEMETRY_ID_AT_KEY, TELEMETRY_FUNNEL_KEY].map((key) => kv(t.factory, key)));
      expect(before[0]).toEqual([start(1), funnel('install', 1)]);
      await putKv(t.factory, VIEWER_KEY, 'kid');
      expect(await t.send(request([start(2), crash(3, 'Error: x'), funnel('first_play', 4)]))).toEqual({ state: 'kids' });
      expect(t.api.posts).toHaveLength(1);
      expect(await Promise.all([TELEMETRY_QUEUE_KEY, TELEMETRY_ID_KEY, TELEMETRY_ID_AT_KEY, TELEMETRY_FUNNEL_KEY].map((key) => kv(t.factory, key)))).toEqual(before);
      // Another grown-up's profile: the queue from before, and nothing of the child's.
      await putKv(t.factory, VIEWER_KEY, 'v2');
      expect(await t.send(request([start(5)]))).toEqual({ state: 'sent', sent: 3, queued: 0 });
      expect(batchOf(t.api.posts[1]!).events).toEqual([start(1), funnel('install', 1), start(5)]);
      expect(t.counts()).toEqual({ opens: 3, closes: 3 });
    });

    it('a viewer that is gone is the main one; the reports turned off still delete what waited', async () => {
      const t = setup({ answers: [500] });
      await putProfile(t.factory, kids);
      await putKv(t.factory, VIEWER_KEY, 'gone');
      expect(await t.send(request([start(1)]))).toMatchObject({ state: 'failed', queued: 1 });
      await putKv(t.factory, VIEWER_KEY, 'kid');
      await giveAnswers(t.factory, { reports: false });
      expect(await t.send(request([]))).toEqual({ state: 'off' });
      expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toBeUndefined();
    });
  });

  it('counts a stored queue that is not a list as none', async () => {
    for (const broken of ['x', 7, { 0: 'a' }, null]) {
      const t = setup();
      await putKv(t.factory, TELEMETRY_QUEUE_KEY, broken);
      expect(await t.send(request([start(1)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
      expect(batchOf(t.api.posts[0]!).events).toEqual([start(1)]);
    }
  });

  it('keeps the newest 200 events, oldest first, while the API is away', async () => {
    const t = setup({ answers: [500, 500] });
    await t.send(request(Array.from({ length: 150 }, (_, i) => start(i))));
    const answer = await t.send(request(Array.from({ length: 100 }, (_, i) => start(150 + i))));
    expect(answer).toEqual({ state: 'failed', failure: 'status', status: 500, queued: 200 });
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toEqual(Array.from({ length: 200 }, (_, i) => start(50 + i)));
    expect(batchOf(t.api.posts[1]!).events).toEqual(Array.from({ length: 200 }, (_, i) => start(50 + i)));
    // Then it comes back: the queue goes, with nothing new.
    expect(await t.send(request([]))).toEqual({ state: 'sent', sent: 200, queued: 0 });
    expect(await t.send(request([]))).toEqual({ state: 'empty' });
    expect(t.api.posts).toHaveLength(3);
  });

  it('posts a long queue in parts that fit the body, the rest kept for the next send', async () => {
    const t = setup();
    const big = Array.from({ length: 8 }, (_, i) => crash(i, '€'.repeat(4000)));
    expect(await t.send(request(big))).toEqual({ state: 'sent', sent: 5, queued: 3 });
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toEqual(big.slice(5));
    expect(await t.send(request([start(9)]))).toEqual({ state: 'sent', sent: 4, queued: 0 });
    expect(batchOf(t.api.posts[1]!).events).toEqual([...big.slice(5), start(9)]);
    for (const posted of t.api.posts) expect(Buffer.byteLength(posted.body, 'utf8')).toBeLessThanOrEqual(TELEMETRY_BODY_MAX_BYTES);
  });

  it('drops what the API refuses for good (400, 413), and keeps the events for anything else', async () => {
    for (const status of [400, 413]) {
      const t = setup({ answers: [status] });
      expect(await t.send(request([start(1), start(2)]))).toEqual({ state: 'refused', status, dropped: 2, queued: 0 });
      expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toBeUndefined();
    }
    for (const status of [201, 204, 301, 401, 404, 429, 500, 503]) {
      const t = setup({ answers: [status] });
      expect(await t.send(request([start(1), start(2)]))).toEqual({ state: 'failed', failure: 'status', status, queued: 2 });
      expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toEqual([start(1), start(2)]);
    }
    // A refusal takes only what was posted.
    const t = setup({ answers: [413] });
    const big = Array.from({ length: 6 }, (_, i) => crash(i, '€'.repeat(4000)));
    expect(await t.send(request(big))).toEqual({ state: 'refused', status: 413, dropped: 5, queued: 1 });
    expect(await kv(t.factory, TELEMETRY_QUEUE_KEY)).toEqual(big.slice(5));
  });

  it('keeps the events after a network failure or the time limit, and lets a late answer go', async () => {
    const network = setup({ answers: ['network'] });
    expect(await network.send(request([start(1)]))).toEqual({ state: 'failed', failure: 'network', status: null, queued: 1 });
    expect(await kv(network.factory, TELEMETRY_QUEUE_KEY)).toEqual([start(1)]);

    const late = setup({ answers: ['hang'], limit: 'now' });
    expect(await late.send(request([start(1)]))).toEqual({ state: 'failed', failure: 'timeout', status: null, queued: 1 });
    expect(late.clock.slept).toEqual([TELEMETRY_TIMEOUT_MS]);
    expect(await kv(late.factory, TELEMETRY_QUEUE_KEY)).toEqual([start(1)]);
    expect(late.counts()).toEqual({ opens: 1, closes: 1 });
  });

  it('never puts a URL, the base or the ID in an answer', async () => {
    const answers: TelemetrySendResult[] = [];
    for (const answer of [200, 400, 500, 'network'] as Answer[]) {
      const t = setup({ answers: [answer] });
      answers.push(await t.send(request([start(1)], { base: 'http://user:pass@api.test:8080' })));
    }
    const text = JSON.stringify(answers);
    for (const secret of ['http', 'api.test', 'user', 'pass', '8080', idText(0)]) expect(text).not.toContain(secret);
  });

  it('answers over RPC as the worker serves it', async () => {
    const factory = freshFactory();
    await giveAnswers(factory, { reports: true });
    const api = apiTransport();
    const channel = new MessageChannel();
    ports.push(channel.port1, channel.port2);
    serveRpc(channel.port1 as unknown as RpcPort, telemetryHandlers({ openDb: () => openDatabase(factory), transport: api.transport, clock: testClock(), random: () => idBytes(2) }));
    const client = new RpcClient<ReturnType<typeof telemetryHandlers>>(channel.port2 as unknown as RpcPort);
    expect(await client.call('send', request([start(1)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(api.posts[0]!).installId).toBe(idText(2));
    client.close();
  });
});

describe('the telemetry worker: erase ("Your data", legal run, Task 11)', () => {
  it('posts the install number alone to `/v1/telemetry/erase`; on 204 the number, the queue and the funnel go, and the next send starts a new number', async () => {
    const t = setup({ answers: [200, 204] });
    expect(await t.send(request([start(1)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    await putKv(t.factory, TELEMETRY_QUEUE_KEY, [start(2)]);
    expect(await t.erase(BASE)).toEqual({ state: 'erased' });
    expect(t.api.posts.map((p) => [p.url, p.method, p.headers])).toEqual([
      [BASE + '/v1/telemetry', 'POST', { 'content-type': 'application/json' }],
      [BASE + '/v1/telemetry/erase', 'POST', { 'content-type': 'application/json' }],
    ]);
    const body = JSON.parse(t.api.posts[1]!.body) as Record<string, unknown>;
    expect(body).toEqual({ installId: idText(0) });
    expect(telemetryEraseRequestSchema.safeParse(body).success).toBe(true);
    for (const key of [TELEMETRY_ID_KEY, TELEMETRY_ID_AT_KEY, TELEMETRY_QUEUE_KEY, TELEMETRY_CAPABILITY_KEY, TELEMETRY_FUNNEL_KEY]) expect(await kv(t.factory, key), key).toBeUndefined();
    expect(await t.send(request([start(3)]))).toEqual({ state: 'sent', sent: 1, queued: 0 });
    expect(batchOf(t.api.posts[2]!).installId).toBe(idText(1));
    expect(t.counts().opens).toBe(t.counts().closes);
  });

  it('no number kept: nothing sent, erased; a failure keeps the number and the queue', async () => {
    const none = setup();
    expect(await none.erase(BASE)).toEqual({ state: 'erased' });
    expect(none.api.posts).toEqual([]);
    for (const [answer, result] of [
      ['network', { state: 'failed', failure: 'network', status: null }],
      [200, { state: 'failed', failure: 'status', status: 200 }],
      [429, { state: 'failed', failure: 'status', status: 429 }],
    ] as const) {
      const t = setup({ answers: [200, answer] });
      await t.send(request([start(1)]));
      await putKv(t.factory, TELEMETRY_QUEUE_KEY, [start(2)]);
      expect(await t.erase(BASE), String(answer)).toEqual(result);
      expect(await kv(t.factory, TELEMETRY_ID_KEY), String(answer)).toBe(idText(0));
      expect(await kv(t.factory, TELEMETRY_QUEUE_KEY), String(answer)).toEqual([start(2)]);
    }
    const late = setup({ answers: ['hang'], limit: 'now' });
    await putKv(late.factory, TELEMETRY_ID_KEY, idText(5));
    expect(await late.erase(BASE)).toEqual({ state: 'failed', failure: 'timeout', status: null });
    expect(await kv(late.factory, TELEMETRY_ID_KEY)).toBe(idText(5));
    // A number that isn't one is sent nowhere, and forgotten.
    const odd = setup();
    await putKv(odd.factory, TELEMETRY_ID_KEY, 'x"}');
    expect(await odd.erase(BASE)).toEqual({ state: 'erased' });
    expect(odd.api.posts).toEqual([]);
    expect(await kv(odd.factory, TELEMETRY_ID_KEY)).toBeUndefined();
    await expect(none.erase('http://api.test/v1')).rejects.toThrow(TypeError);
  });
});
