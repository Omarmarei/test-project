import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_KEY } from './config-constants';
import { openDatabase, transact } from './idb';
import type { LicenceFailure } from './licence-service';
import { storedProfileDoc } from './profile';
import { STORE } from './schema';
import { OTHER_HOSTS_MAX, OTHER_HOST_TIMEOUT_MS, askRoot, isPublicHost, otherHost, otherHosts, reachOf, unanswered } from './server-reach';
import { freshFactory } from './test-support';

// What a failed licence check says of the TV's connection: only a TV with no internet may lock a licence past its days.

describe('reachOf', () => {
  it('a token came: answered, as is an answer about what was asked', () => {
    for (const failure of [null, 'conflict', 'unknown', 'used', 'country', 'expired', 'blocked', 'not-offered'] as const) expect(reachOf(failure, null), String(failure)).toBe('answered');
  });

  it('an answer that is no token (an error, too many requests, a refusal, a bad signature, a long text): our server is down, the internet works', () => {
    for (const failure of ['status', 'rate', 'refused', 'bad-token', 'too-large'] as const) {
      for (const other of [null, true, false]) expect(reachOf(failure, other), `${failure} ${String(other)}`).toBe('us-down');
      expect(unanswered(failure), failure).toBe(false);
    }
  });

  it('no answer at all: another server decides; with none asked it is not known', () => {
    for (const failure of ['network', 'timeout'] as const) {
      expect(unanswered(failure), failure).toBe(true);
      expect(reachOf(failure, true), failure).toBe('us-down');
      expect(reachOf(failure, false), failure).toBe('no-internet');
      expect(reachOf(failure, null), failure).toBe('checking');
    }
  });

  it("the TV's own storage failed: nothing was sent, so nothing is known", () => {
    for (const other of [null, true, false]) expect(reachOf('storage', other)).toBe('checking');
  });

  it('never says there is no internet without another server asked', () => {
    const all: (LicenceFailure | null)[] = [null, 'network', 'timeout', 'status', 'rate', 'refused', 'conflict', 'unknown', 'used', 'country', 'expired', 'blocked', 'not-offered', 'too-large', 'bad-token', 'storage'];
    for (const failure of all) expect(reachOf(failure, null), String(failure)).not.toBe('no-internet');
  });
});

describe('isPublicHost', () => {
  it('a name or an address on the internet', () => {
    const outer = [[172, 15, 0, 1], [172, 32, 0, 1], [100, 63, 0, 1], [100, 128, 0, 1], [11, 0, 0, 1]].map((parts) => parts.join('.'));
    for (const host of [...outer, 'tv.example.com', '192.0.2.10', '198.51.100.7', '[2001:db8::1]', 'arpa.example', 'my.local.example']) expect(isPublicHost(host), host).toBe(true);
  });

  it("not the TV itself, nor a home network's or a carrier's inner address, nor a name without a dot", () => {
    const inner = [[10, 0, 0, 1], [192, 168, 1, 5], [172, 16, 0, 1], [172, 31, 9, 9], [169, 254, 1, 1], [100, 64, 0, 1], [100, 127, 0, 1]].map((parts) => parts.join('.'));
    for (const host of [...inner, '127.0.0.1', '0.0.0.0', 'localhost', 'nas', 'nas.local', 'box.lan', 'router.home', 'x.home.arpa', '[::1]', '[::]', '[fe80::1]', '[fd00::1]', '[fc00::1]', '']) expect(isPublicHost(host), host).toBe(false);
  });
});

const BASE = 'https://api.example.com';
const opened: IDBDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
  vi.unstubAllGlobals();
});

const xtream = (base: string) => ({ id: base, type: 'xtream', name: 'x', account: { base, username: 'u', password: 'p' }, added: 1 });
const list = (url: string) => ({ id: url, type: 'm3u', name: 'm', url, added: 1 });

/** The signer's hash of a blocked host: base64url of SHA-256(salt + host). */
const hostHash = (salt: string, host: string): string => createHash('sha256').update(salt + host, 'utf8').digest('base64url');

/** A database with a cached config (its speed test file, its blocked hosts) and a profile's sources. */
async function stored(options: { speed?: string; blocked?: readonly string[]; sources?: readonly unknown[] } = {}): Promise<IDBDatabase> {
  const db = await openDatabase(freshFactory());
  opened.push(db);
  const salt = 'salt';
  const doc: Record<string, unknown> = { blocklist: { salt, hashes: (options.blocked ?? []).map((host) => hostHash(salt, host)) } };
  if (options.speed !== undefined) doc.speedTest = { url: options.speed, bytes: 10 };
  await transact(db, [STORE.kv, STORE.profile], 'readwrite', (tx) => {
    tx.objectStore(STORE.kv).put({ doc: JSON.stringify(doc), sig: 's', country: null, fetchedAt: 1 }, CONFIG_KEY);
    if (options.sources !== undefined) tx.objectStore(STORE.profile).put({ id: 'current', doc: { sources: options.sources } });
  });
  return db;
}

describe('otherHosts', () => {
  it("the speed test file's server, then the sources', each once and by its root alone: no login, no path", async () => {
    const db = await stored({
      speed: 'https://speed.example.net/files/a.bin',
      sources: [xtream('http://tv.example.org:8080/panel'), list('http://user:pass@list.example.org/get.php?username=u&password=p'), list('http://tv.example.org:8080/other.m3u'), { id: 'f', type: 'm3u-file', name: 'f', added: 1 }, { id: 'l', type: 'xtream', name: 'l', account: null, base: 'http://lost.example.org', added: 1 }, { id: 'n', type: 'm3u', name: 'n', url: null, origin: 'https://lost.example.net', added: 1 }],
    });
    // The record read is the app's own current profile.
    expect(await storedProfileDoc(db)).toHaveProperty('sources');
    expect(await otherHosts(db, BASE)).toEqual(['https://speed.example.net/', 'http://tv.example.org:8080/', 'http://list.example.org/', 'http://lost.example.org/', 'https://lost.example.net/']);
  });

  it('never our own server, a home network, a blocked host or a link that is not http', async () => {
    const home = [192, 168, 1, 5].join('.');
    const db = await stored({
      speed: BASE + '/speed.bin',
      blocked: ['bad.example.org'],
      sources: [list(BASE + '/l.m3u'), list(`http://${home}/l.m3u`), list('http://nas.local/l.m3u'), xtream('http://tv.bad.example.org'), list('ftp://files.example.org/l.m3u'), list('not a link'), null, 7, list('http://good.example.org/l.m3u')],
    });
    expect(await otherHosts(db, BASE)).toEqual(['http://good.example.org/']);
  });

  it('reads each link by its host and port alone: a login with an @, capitals, an IPv6 address, no path; none from a broken one', async () => {
    const db = await stored({ sources: [list('HTTP://me@home:p@ss@TV.Example.org:8080?x=1'), list('https://[2001:DB8::1]:8443/l.m3u'), list('http://bare.example.org'), list('http://:80/l.m3u')] });
    expect(await otherHosts(db, BASE)).toEqual(['http://tv.example.org:8080/', 'https://[2001:db8::1]:8443/', 'http://bare.example.org/']);
    const more = await stored({ sources: [list('http:///l.m3u'), list('http://bad.example.org:port/l.m3u'), list('http://user@/l.m3u'), list('//no.example.org/l.m3u')] });
    expect(await otherHosts(more, BASE)).toEqual([]);
  });

  it('at most five, and none on a TV with no profile and no config', async () => {
    expect(OTHER_HOSTS_MAX).toBe(5);
    const db = await stored({ sources: Array.from({ length: 9 }, (_, i) => xtream(`http://s${i}.example.org`)) });
    expect(await otherHosts(db, BASE)).toHaveLength(5);
    const empty = await openDatabase(freshFactory());
    opened.push(empty);
    expect(await otherHosts(empty, BASE)).toEqual([]);
  });
});

describe('otherHost', () => {
  const never = { now: () => 0, sleep: () => new Promise<void>(() => undefined) };
  const two = () => stored({ sources: [xtream('http://one.example.org'), xtream('http://two.example.org')] });

  it('the TV says it is offline: no internet, with no request', async () => {
    const ask = vi.fn(() => Promise.resolve());
    expect(await otherHost(await two(), BASE, { online: () => false, ask, clock: never })).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('one answer is the internet, whatever the others do; none is not', async () => {
    const answers = (good: string | null) => (root: string) => (root === good ? Promise.resolve() : Promise.reject(new TypeError('Failed to fetch')));
    expect(await otherHost(await two(), BASE, { online: () => true, ask: answers('http://two.example.org/'), clock: never })).toBe(true);
    expect(await otherHost(await two(), BASE, { online: () => true, ask: answers(null), clock: never })).toBe(false);
    // One that never answers doesn't hold back the other's answer.
    expect(await otherHost(await two(), BASE, { online: () => true, ask: (root) => (root === 'http://one.example.org/' ? new Promise(() => undefined) : Promise.resolve()), clock: never })).toBe(true);
  });

  it('no answer within ten seconds is none', async () => {
    const waits: number[] = [];
    const clock = {
      now: () => 0,
      sleep: (ms: number) => {
        waits.push(ms);
        return Promise.resolve();
      },
    };
    expect(await otherHost(await two(), BASE, { online: () => true, ask: () => new Promise(() => undefined), clock })).toBe(false);
    expect(waits).toEqual([OTHER_HOST_TIMEOUT_MS]);
    expect(OTHER_HOST_TIMEOUT_MS).toBe(10_000);
  });

  it('not known with none to ask, or with storage that fails', async () => {
    const ask = vi.fn(() => Promise.resolve());
    expect(await otherHost(await stored({ sources: [list('http://nas.local/l.m3u')] }), BASE, { online: () => true, ask, clock: never })).toBeNull();
    const closed = await two();
    closed.close();
    expect(await otherHost(closed, BASE, { online: () => true, ask, clock: never })).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks by HEAD, with no cookie, and needs no CORS header to count an answer', async () => {
    const fetched = vi.fn(() => Promise.resolve(new Response(null)));
    vi.stubGlobal('fetch', fetched);
    await askRoot('http://one.example.org/');
    expect(fetched.mock.calls).toEqual([['http://one.example.org/', { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit' }]]);
  });

  it("asks through Android's route there, where the route's own failure is no answer and any server's is one (step 101d)", async () => {
    const route = 'https://appassets.androidplatform.net/net/?u=';
    vi.stubGlobal('__NET_ROUTE__', route);
    vi.resetModules();
    try {
      const android = await import('./server-reach');
      const bytes = await import('./bytes');
      const asked: string[] = [];
      const failed = await android
        .askRoot('http://one.example.org/', async (url) => {
          asked.push(url);
          return new Response('net-error: UnknownHostException', { status: 502, headers: { 'X-Lablo-Error': 'net' } });
        })
        .catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(bytes.NetworkError);
      expect(asked).toEqual([route + encodeURIComponent('http://one.example.org/')]);
      // A server's own 502 (the route passes it on with its status) is still an answer.
      const answered = await android.askRoot('http://one.example.org/', async () => new Response('', { status: 502, headers: { 'X-Lablo-Status': '502' } }));
      expect((answered as Response).status).toBe(502);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
