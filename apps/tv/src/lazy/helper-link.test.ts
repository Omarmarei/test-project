import { signal } from '@preact/signals';
import type { HelperListenResult, RelayAnswer } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { HelperListenerSession, HelperListenerSessionEvents } from '../data/engine';
import type { HelperServe } from './helper-link';
import { createHelperLink, linkedHelpers, remoteLang } from './helper-link';

/**
 * Main's helper link (RELAY step 79b3a) over stand-in listeners: each `listen` and
 * `helpersChanged` waits until the test answers it, and the events come by hand.
 */

interface Deferred<T> {
  resolve(value: T): void;
  reject(error: Error): void;
}

interface FakeListener extends HelperListenerSession {
  readonly calls: unknown[];
  readonly listens: Deferred<HelperListenResult>[];
  readonly changes: Deferred<boolean>[];
  readonly answers: [number, RelayAnswer][];
  closed: number;
  emit<K extends keyof HelperListenerSessionEvents>(name: K, value: HelperListenerSessionEvents[K]): void;
}

function fakeListener(): FakeListener {
  const listeners = new Map<string, ((value: unknown) => void)[]>();
  const waiting = <T>(into: Deferred<T>[]): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      into.push({ resolve, reject });
    });
  const fake: FakeListener = {
    calls: [],
    listens: [],
    changes: [],
    answers: [],
    closed: 0,
    listen: (base, lang) => {
      fake.calls.push(['listen', base, lang]);
      return waiting(fake.listens);
    },
    helpersChanged: () => {
      fake.calls.push(['helpersChanged']);
      return waiting(fake.changes);
    },
    answer: (id, body) => {
      fake.answers.push([id, body]);
      return Promise.resolve(true);
    },
    on: (name, listener) => {
      const list = listeners.get(name) ?? [];
      list.push(listener as (value: unknown) => void);
      listeners.set(name, list);
      return () => undefined;
    },
    close: () => {
      fake.closed++;
    },
    emit: (name, value) => {
      for (const listener of listeners.get(name) ?? []) listener(value);
    },
  };
  return fake;
}

const RELAY = 'https://relay.test';
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup(relay = RELAY, serve?: HelperServe) {
  const made: FakeListener[] = [];
  let lang = 'en';
  const link = createHelperLink({
    listener: () => {
      const fake = fakeListener();
      made.push(fake);
      return fake;
    },
    relay,
    lang: () => lang,
    serve,
  });
  return {
    link,
    made,
    setLang: (next: string) => {
      lang = next;
    },
  };
}

describe('the helper link (step 79b3a)', () => {
  it('says the TV\'s language as two letters, as the remote\'s room does (`remoteLang`)', () => {
    expect(remoteLang('ar-SA')).toBe('ar');
    expect(remoteLang('AR')).toBe('ar');
    expect(remoteLang('en-XA')).toBe('en');
    expect(remoteLang('fr')).toBe('fr');
    expect(remoteLang('')).toBe('en');
    expect(remoteLang('x')).toBe('en');
    expect(remoteLang('1a-b')).toBe('en');
  });

  it('listens at start with the relay and the TV\'s language (an `en-US` page says `en`); `none` and `failed` end that listener', async () => {
    const t = setup();
    t.setLang('en-US');
    t.link.start();
    expect(t.made[0]!.calls).toEqual([['listen', RELAY, 'en']]);
    t.made[0]!.listens[0]!.resolve('none');
    await flush();
    t.made.length = 0;
    t.setLang('ar-SA');
    t.link.start();
    expect(t.made).toHaveLength(1);
    expect(t.made[0]!.calls).toEqual([['listen', RELAY, 'ar']]);
    t.made[0]!.listens[0]!.resolve('none');
    await flush();
    expect(t.made[0]!.closed).toBe(1);

    // The next start makes a new listener.
    t.link.start();
    expect(t.made).toHaveLength(2);
    t.made[1]!.listens[0]!.resolve('failed');
    await flush();
    expect(t.made[1]!.closed).toBe(1);

    // A rejected listen (the worker died) ends it too.
    t.link.start();
    t.made[2]!.listens[0]!.reject(new Error('Relay worker failed'));
    await flush();
    expect(t.made[2]!.closed).toBe(1);
  });

  it('keeps a listener that sits at the door; a start then reads the record again instead of a second listener', async () => {
    const t = setup();
    t.link.start();
    t.made[0]!.listens[0]!.resolve('listening');
    await flush();
    expect(t.made[0]!.closed).toBe(0);
    t.link.start();
    expect(t.made).toHaveLength(1);
    expect(t.made[0]!.calls).toEqual([['listen', RELAY, 'en'], ['helpersChanged']]);
    t.made[0]!.changes[0]!.resolve(true);
    await flush();
    expect(t.made[0]!.closed).toBe(0);
  });

  it('ends the listener when a removal leaves no phone (or the call fails); a removal with phones left keeps it', async () => {
    const t = setup();
    t.link.start();
    t.made[0]!.listens[0]!.resolve('listening');
    await flush();
    t.link.changed();
    t.made[0]!.changes[0]!.resolve(true);
    await flush();
    expect(t.made[0]!.closed).toBe(0);
    t.link.changed();
    t.made[0]!.changes[1]!.resolve(false);
    await flush();
    expect(t.made[0]!.closed).toBe(1);
    // Nothing listens now: a change does nothing, and the next listener doesn't hear it.
    t.link.changed();
    expect(t.made[0]!.calls.filter((call) => (call as string[])[0] === 'helpersChanged')).toHaveLength(2);
    t.link.start();
    t.made[1]!.listens[0]!.resolve('none');
    await flush();
    expect(t.made[1]!.calls).toEqual([['listen', RELAY, 'en']]);
    expect(t.made[1]!.closed).toBe(1);

    t.link.start();
    t.made[2]!.listens[0]!.resolve('listening');
    await flush();
    t.link.changed();
    t.made[2]!.changes[0]!.reject(new Error('Relay worker failed'));
    await flush();
    expect(t.made[2]!.closed).toBe(1);
  });

  it("starts each listener afresh: nothing of an ended one's state (sitting, a held change, a late answer) reaches the next", async () => {
    // One that sat at the door, then the door ended: the next one's removal waits for its listen.
    const t = setup();
    t.link.start();
    t.made[0]!.listens[0]!.resolve('listening');
    await flush();
    t.made[0]!.emit('stopped', { why: 'taken' });
    t.link.start();
    t.link.changed();
    expect(t.made[1]!.calls).toEqual([['listen', RELAY, 'en']]);
    // That one's door ends while its listen answers: the late `listening` changes nothing.
    t.made[1]!.emit('stopped', { why: 'failed' });
    expect(t.made[1]!.closed).toBe(1);
    t.made[1]!.listens[0]!.resolve('listening');
    await flush();
    expect(t.made[1]!.calls).toEqual([['listen', RELAY, 'en']]);
    expect(t.made[1]!.closed).toBe(1);
    t.link.start();
    t.link.changed();
    expect(t.made[2]!.calls).toEqual([['listen', RELAY, 'en']]);

    // A change held when the door ended isn't the next listener's: its `none` ends it.
    const u = setup();
    u.link.start();
    u.link.changed();
    u.made[0]!.emit('stopped', { why: 'failed' });
    u.made[0]!.listens[0]!.resolve('none');
    await flush();
    u.link.start();
    u.made[1]!.listens[0]!.resolve('none');
    await flush();
    expect(u.made[1]!.calls).toEqual([['listen', RELAY, 'en']]);
    expect(u.made[1]!.closed).toBe(1);
  });

  it('holds a start or a removal that comes while `listen` answers: then reads again (sitting) or listens again (not)', async () => {
    const t = setup();
    // An "Allow" while the start's listen still reads: the record had no phone then.
    t.link.start();
    t.link.start();
    expect(t.made).toHaveLength(1);
    expect(t.made[0]!.calls).toEqual([['listen', RELAY, 'en']]);
    t.made[0]!.listens[0]!.resolve('none');
    await flush();
    expect(t.made[0]!.closed).toBe(0);
    expect(t.made[0]!.calls).toEqual([['listen', RELAY, 'en'], ['listen', RELAY, 'en']]);
    t.made[0]!.listens[1]!.resolve('listening');
    await flush();
    expect(t.made[0]!.calls).toHaveLength(2);
    expect(t.made[0]!.closed).toBe(0);

    // A removal while a new listener's listen reads: the record is read again once it sits.
    const u = setup();
    u.link.start();
    u.link.changed();
    u.made[0]!.listens[0]!.resolve('listening');
    await flush();
    expect(u.made[0]!.calls).toEqual([['listen', RELAY, 'en'], ['helpersChanged']]);
    u.made[0]!.changes[0]!.resolve(false);
    await flush();
    expect(u.made[0]!.closed).toBe(1);
  });

  it('lists the connected helpers from the events, and clears them when the door ends', async () => {
    const t = setup();
    t.link.start();
    const fake = t.made[0]!;
    fake.listens[0]!.resolve('listening');
    await flush();
    expect(t.link.connected.value).toEqual([]);
    fake.emit('helper', { id: 1, phone: 'p1', name: 'Sara', lang: 'en' });
    fake.emit('helper', { id: 2, phone: 'p2', name: 'Omar', lang: 'ar' });
    expect(t.link.connected.value).toEqual([
      { id: 1, phone: 'p1', name: 'Sara' },
      { id: 2, phone: 'p2', name: 'Omar' },
    ]);
    fake.emit('helperLeft', { id: 1 });
    expect(t.link.connected.value).toEqual([{ id: 2, phone: 'p2', name: 'Omar' }]);
    fake.emit('stopped', { why: 'taken' });
    expect(t.link.connected.value).toEqual([]);
    expect(fake.closed).toBe(1);
    // A second end (the worker's own) closes nothing twice; the next start listens anew.
    fake.emit('stopped', { why: 'failed' });
    expect(fake.closed).toBe(1);
    t.link.start();
    expect(t.made).toHaveLength(2);
  });

  it("hands a helper's requests to `serve` (step 79d1), each answered once on its own session; ends go there too", async () => {
    const asked: unknown[] = [];
    const pending: Array<(body: RelayAnswer) => void> = [];
    const serve: HelperServe = {
      request: (id, body, answer) => {
        asked.push(['request', id, body]);
        pending.push(answer);
      },
      left: (id) => asked.push(['left', id]),
    };
    const t = setup(RELAY, serve);
    t.link.start();
    const fake = t.made[0]!;
    fake.listens[0]!.resolve('listening');
    await flush();
    fake.emit('helper', { id: 1, phone: 'p1', name: 'Sara', lang: 'en' });
    fake.emit('helper', { id: 2, phone: 'p2', name: 'Omar', lang: 'ar' });
    const lineup = { k: 'lineup', n: 4, of: { t: 'sources' }, from: 0 } as const;
    fake.emit('helperRequest', { id: 2, body: lineup });
    expect(asked).toEqual([['request', 2, lineup]]);
    expect(fake.answers).toEqual([]);
    pending[0]!({ k: 'ack', re: 4, why: 'missing' });
    expect(fake.answers).toEqual([[2, { k: 'ack', re: 4, why: 'missing' }]]);
    fake.emit('helperLeft', { id: 2 });
    expect(asked).toEqual([['request', 2, lineup], ['left', 2]]);
    // The door's end ends every helper's session: each connected one is told, once.
    fake.emit('stopped', { why: 'taken' });
    expect(asked).toEqual([['request', 2, lineup], ['left', 2], ['left', 1]]);
    fake.emit('stopped', { why: 'failed' });
    expect(asked).toHaveLength(3);
  });

  it("tells `serve` of every connected helper when a removal ends the listener", async () => {
    const left: number[] = [];
    const t = setup(RELAY, { request: () => undefined, left: (id) => left.push(id) });
    t.link.start();
    const fake = t.made[0]!;
    fake.listens[0]!.resolve('listening');
    await flush();
    fake.emit('helper', { id: 3, phone: 'p1', name: 'Sara', lang: 'en' });
    t.link.changed();
    fake.changes[0]!.resolve(false);
    await flush();
    expect(left).toEqual([3]);
    expect(t.link.connected.value).toEqual([]);
  });

  it("acks a helper's every request `refused` with no `serve` (as before step 79d)", async () => {
    const t = setup();
    t.link.start();
    const fake = t.made[0]!;
    fake.emit('helperRequest', { id: 3, body: { k: 'key', n: 7, key: 'OK' } });
    fake.emit('helperRequest', { id: 1, body: { k: 'search', n: 2, q: 'news' } } as never);
    expect(fake.answers).toEqual([
      [3, { k: 'ack', re: 7, why: 'refused' }],
      [1, { k: 'ack', re: 2, why: 'refused' }],
    ]);
  });

  it("tells the link and the backup of Settings' removals that removed a phone (`linkedHelpers`), and passes the list through", async () => {
    let changes = 0;
    let removed = 0;
    const forgotten: string[] = [];
    const engine = {
      helpers: () => Promise.resolve([{ id: 'p1', name: 'Sara', added: 1 }]),
      forgetHelper: (id: string) => {
        forgotten.push(id);
        return id === 'bad' ? Promise.reject(new Error('no')) : Promise.resolve(id === 'p1');
      },
    };
    const helpers = linkedHelpers(engine, { changed: () => changes++, connected: signal([]) }, () => removed++);
    expect(await helpers.helpers()).toEqual([{ id: 'p1', name: 'Sara', added: 1 }]);
    expect(await helpers.forgetHelper('p1')).toBe(true);
    expect([changes, removed]).toEqual([1, 1]);
    expect(await helpers.forgetHelper('p9')).toBe(false);
    await expect(helpers.forgetHelper('bad')).rejects.toThrow('no');
    expect([changes, removed]).toEqual([1, 1]);
    expect(forgotten).toEqual(['p1', 'p9', 'bad']);
  });

  it("gives Settings the connected phones' ids (step 79b3b), as the link's helpers come and go", async () => {
    const t = setup();
    const engine = { helpers: () => Promise.resolve([]), forgetHelper: () => Promise.resolve(false) };
    const helpers = linkedHelpers(engine, t.link, () => undefined);
    expect(helpers.connected.value).toEqual([]);
    t.link.start();
    const fake = t.made[0]!;
    fake.listens[0]!.resolve('listening');
    await flush();
    fake.emit('helper', { id: 1, phone: 'p1', name: 'Sara', lang: 'en' });
    fake.emit('helper', { id: 2, phone: 'p2', name: 'Omar', lang: 'ar' });
    expect(helpers.connected.value).toEqual(['p1', 'p2']);
    fake.emit('helperLeft', { id: 1 });
    expect(helpers.connected.value).toEqual(['p2']);
    fake.emit('stopped', { why: 'failed' });
    expect(helpers.connected.value).toEqual([]);
  });

  it('starts nothing without a relay', () => {
    const t = setup('');
    t.link.start();
    t.link.changed();
    expect(t.made).toEqual([]);
  });
});
