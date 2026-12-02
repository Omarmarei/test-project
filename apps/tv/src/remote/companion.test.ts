import { encodeQr } from '@lablo/core';
import type { RelayAnswer, RelayOpenResult, RelayRequest } from '@lablo/data/client';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { RelaySession, RelaySessionEvents } from '../data/engine';
import type { CompanionOptions, RemoteView } from './companion';
import { REMOTE_ACTIONS, REMOTE_SCREEN, createCompanion, remoteActions, remoteLang, remoteLink } from './companion';

/**
 * The phone remote's companion (RELAY step 78a1) over a fake relay session and a real navigator:
 * the room's opening and its failures, the QR's link, the link and the phone's seat in each view,
 * the hello taken at once, requests refused until step 78b, the room's end, and what each button
 * and Back keep or close.
 */

const RELAY = 'http://relay.test:8790';
const PAGE = 'http://api.test:3100/r';
const ROOM = 'R'.repeat(21) + 'A';
const KEY = 'K'.repeat(42) + 'A';

interface Held<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function held<T>(): Held<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

type Listener = (value: never) => void;

/** One companion worker's session: calls held or recorded, events sent by the test. */
class FakeSession implements RelaySession {
  readonly opens: Array<{ base: string; lang: string; answer: Held<RelayOpenResult> }> = [];
  readonly takes: Array<{ session: number; answer: Held<boolean> }> = [];
  readonly answers: RelayAnswer[] = [];
  readonly listeners = new Map<string, Listener[]>();
  closed = 0;

  open(base: string, lang: string): Promise<RelayOpenResult> {
    const answer = held<RelayOpenResult>();
    this.opens.push({ base, lang, answer });
    return answer.promise;
  }
  take(session: number): Promise<boolean> {
    const answer = held<boolean>();
    this.takes.push({ session, answer });
    return answer.promise;
  }
  refuse(): Promise<boolean> {
    return Promise.resolve(false);
  }
  answer(body: RelayAnswer): Promise<boolean> {
    this.answers.push(body);
    return Promise.resolve(true);
  }
  field(): Promise<boolean> {
    return Promise.resolve(false);
  }
  on<K extends keyof RelaySessionEvents>(name: K, listener: (value: RelaySessionEvents[K]) => void): () => void {
    const list = this.listeners.get(name) ?? [];
    list.push(listener as Listener);
    this.listeners.set(name, list);
    return () => {
      const i = list.indexOf(listener as Listener);
      if (i >= 0) list.splice(i, 1);
    };
  }
  close(): void {
    this.closed += 1;
  }
  /** Sends an event to the listeners on now. */
  emit<K extends keyof RelaySessionEvents>(name: K, value: RelaySessionEvents[K]): void {
    for (const listener of (this.listeners.get(name) ?? []).slice()) (listener as (value: RelaySessionEvents[K]) => void)(value);
  }
  listening(): number {
    let n = 0;
    for (const list of this.listeners.values()) n += list.length;
    return n;
  }
  /** Answers the last room asked for. */
  async gives(result: RelayOpenResult = { ok: true, room: ROOM, exp: 1, key: KEY }): Promise<void> {
    this.opens[this.opens.length - 1]!.answer.resolve(result);
    await flush();
  }
  /** A phone's hello taken (or not) by the worker. */
  async hello(id: number, took = true): Promise<void> {
    this.emit('hello', { session: id, sas: '123456', lang: 'en' });
    this.takes[this.takes.length - 1]!.answer.resolve(took);
    await flush();
  }
}

function setup(options: Partial<CompanionOptions> = {}) {
  const sessions: FakeSession[] = [];
  const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 1 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  let lang = 'en';
  const companion = createCompanion({
    nav,
    session: () => {
      const made = new FakeSession();
      sessions.push(made);
      return made;
    },
    relay: RELAY,
    page: PAGE,
    lang: () => lang,
    ...options,
  });
  const last = (): FakeSession => sessions[sessions.length - 1]!;
  const view = (): RemoteView => companion.view.value;
  /** OK on the button `action` names (`remoteActions` of the view on show). */
  const press = async (action: string): Promise<void> => {
    const i = remoteActions(view().kind).indexOf(action as never);
    expect(i, `${action} on ${view().kind}`).toBeGreaterThanOrEqual(0);
    nav.top.focus(REMOTE_ACTIONS, i);
    nav.handle('OK');
    await flush();
  };
  return { nav, companion, sessions, last, view, press, setLang: (next: string) => (lang = next) };
}

/** A companion showing the QR of an opened room. */
async function withCode(options: Partial<CompanionOptions> = {}) {
  const t = setup(options);
  t.companion.open();
  await t.last().gives();
  return t;
}

/** A companion whose room has a taken phone in its seat. */
async function withPhone() {
  const t = await withCode();
  t.last().emit('link', { connected: true, peer: true });
  await t.last().hello(1);
  return t;
}

describe('remoteActions and remoteLink', () => {
  it('gives each view its buttons, in screen order', () => {
    expect(remoteActions('opening')).toEqual(['done']);
    expect(remoteActions('code')).toEqual(['done']);
    expect(remoteActions('unavailable')).toEqual(['retry', 'done']);
    expect(remoteActions('paired')).toEqual(['done', 'new-code', 'disconnect']);
    expect(remoteActions('ended')).toEqual(['new-code', 'done']);
  });

  it("gives the room the TV language's two letters, else English", () => {
    expect(remoteLang('ar-SA')).toBe('ar');
    expect(remoteLang('AR')).toBe('ar');
    expect(remoteLang('en-XA')).toBe('en');
    expect(remoteLang('fr')).toBe('fr');
    expect(remoteLang('')).toBe('en');
    expect(remoteLang('x')).toBe('en');
    expect(remoteLang('1a-b')).toBe('en');
  });

  it("makes the phone page's link: the room and the key in the fragment", () => {
    expect(remoteLink(PAGE, ROOM, KEY)).toBe(`${PAGE}#r=${ROOM}&k=${KEY}`);
  });
});

describe('opening a room', () => {
  it("pushes the screen and asks the relay for a room in the TV's language", () => {
    const t = setup();
    t.setLang('ar-SA');
    t.companion.open();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(t.view()).toEqual({ kind: 'opening' });
    expect(t.sessions).toHaveLength(1);
    expect(t.last().opens.map((o) => [o.base, o.lang])).toEqual([[RELAY, 'ar']]);
    expect(t.nav.snapshot()).toMatchObject({ screen: REMOTE_SCREEN, zone: REMOTE_ACTIONS, index: 0 });
  });

  it("shows the QR of the phone page's link, waiting for the TV's seat and a phone", async () => {
    const t = await withCode();
    const link = `${PAGE}#r=${ROOM}&k=${KEY}`;
    expect(t.view()).toEqual({ kind: 'code', link, qr: encodeQr(link), up: false, phone: false });
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
  });

  it('says why no room was given, and "Try again" asks again in a new worker', async () => {
    const t = setup();
    t.companion.open();
    await t.last().gives({ ok: false, failure: 'rate', retryMs: 60000 });
    expect(t.view()).toEqual({ kind: 'unavailable', failure: 'rate', retryMs: 60000 });
    expect(t.last().closed).toBe(1);
    expect(t.last().listening()).toBe(0);
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 0 });
    await t.press('retry');
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
    await t.last().gives();
    expect(t.view().kind).toBe('code');
  });

  it("ends as failed when the worker's open rejects (it died)", async () => {
    const t = setup();
    t.companion.open();
    t.last().opens[0]!.answer.reject(new Error('worker gone'));
    await flush();
    expect(t.view()).toEqual({ kind: 'ended', why: 'failed' });
    expect(t.last().closed).toBe(1);
  });

  it("is unavailable when the worker can't start", () => {
    const t = setup({
      session: () => {
        throw new Error('no worker');
      },
    });
    t.companion.open();
    expect(t.view()).toEqual({ kind: 'unavailable', failure: 'network', retryMs: null });
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
  });

  it("is unavailable when the link doesn't fit a QR code, and the room closes", async () => {
    const t = await withCode({ page: 'http://api.test/' + 'r'.repeat(2000) });
    expect(t.view()).toEqual({ kind: 'unavailable', failure: 'link', retryMs: null });
    expect(t.last().closed).toBe(1);
  });

  it('opens no second screen or room while the screen is on show', async () => {
    const t = await withCode();
    const depth = t.nav.snapshot().depth;
    expect(depth).toBe(2);
    t.companion.open();
    expect(t.nav.snapshot().depth).toBe(depth);
    expect(t.sessions).toHaveLength(1);
  });
});

describe('the QR on show', () => {
  it("follows the TV's seat and a phone in the room; the TV's link down keeps the phone as it was", async () => {
    const t = await withCode();
    const { link, qr } = t.view() as Extract<RemoteView, { kind: 'code' }>;
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: true, phone: false });
    t.last().emit('link', { connected: true, peer: true });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: true, phone: true });
    t.last().emit('link', { connected: false, peer: false });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: false, phone: true });
  });

  it("takes a phone's hello at once: the paired view, the phone here", async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(7);
    expect(t.last().takes.map((take) => take.session)).toEqual([7]);
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 0 });
  });

  it('keeps the TV link as it was when the phone is taken while it is down', async () => {
    const t = await withCode();
    await t.last().hello(1);
    expect(t.view()).toEqual({ kind: 'paired', up: false, phone: 'here' });
  });

  it('stays on the QR when the worker no longer waits on that hello', async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(1, false);
    expect(t.view().kind).toBe('code');
  });

  it('closes the room with "Done" or Back: a QR off the screen is no use', async () => {
    const t = await withCode();
    await t.press('done');
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(1);
    t.companion.open();
    expect(t.sessions).toHaveLength(2);
    await t.last().gives();
    t.nav.handle('BACK');
    await flush();
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(1);
  });

  it("drops a closed room's late answer and events", async () => {
    const t = setup();
    t.companion.open();
    const first = t.last();
    t.nav.handle('BACK');
    await flush();
    expect(first.closed).toBe(1);
    await first.gives();
    first.emit('ended', { why: 'time' });
    expect(t.view()).toEqual({ kind: 'opening' });
    expect(first.listening()).toBe(0);
  });

  it("drops a closed room's open that rejects late: the room after it stays", async () => {
    const t = setup();
    t.companion.open();
    const first = t.last();
    t.nav.handle('BACK');
    await flush();
    t.companion.open();
    const second = t.last();
    expect(second).not.toBe(first);
    first.opens[0]!.answer.reject(new Error('the worker died'));
    await flush();
    expect(t.view()).toEqual({ kind: 'opening' });
    expect(second.closed).toBe(0);
    await second.gives();
    expect(t.view().kind).toBe('code');
  });

  it('keeps the room when the screen closes and opens again in one batch; Back then closes it', async () => {
    const t = await withCode();
    const first = t.last();
    // The navigator's batch (a key's handling runs in one): its listeners hear once, at its end.
    const batched = t.nav as unknown as { batch(fn: () => void): void };
    batched.batch(() => {
      t.nav.pop();
      t.companion.open();
    });
    await flush();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(first.closed).toBe(0);
    expect(t.sessions).toHaveLength(1);
    expect(t.view().kind).toBe('code');
    t.nav.handle('BACK');
    await flush();
    expect(t.nav.top.id).toBe('live');
    expect(first.closed).toBe(1);
  });
});

describe('a phone taken', () => {
  it('answers every request "refused" until step 78b, each once', async () => {
    const t = await withPhone();
    const key: RelayRequest = { k: 'key', n: 4, key: 'OK' };
    t.last().emit('request', { session: 1, body: key });
    t.last().emit('request', { session: 1, body: { k: 'search', n: 5, query: 'news', from: 0 } });
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 4, why: 'refused' },
      { k: 'ack', re: 5, why: 'refused' },
    ]);
  });

  it("keeps the focus on its button while the view only changes what it says", async () => {
    const t = await withPhone();
    t.nav.top.focus(REMOTE_ACTIONS, 2);
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'away' });
    t.last().emit('link', { connected: false, peer: false });
    t.last().emit('left', { session: 1 });
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 2 });
  });

  it('shows the phone away while its seat is empty, here again when it comes back', async () => {
    const t = await withPhone();
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'away' });
    t.last().emit('link', { connected: true, peer: true });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it('shows the phone gone after its bye, until a hello takes it again', async () => {
    const t = await withPhone();
    t.last().emit('left', { session: 1 });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'left' });
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'left' });
    t.last().emit('link', { connected: true, peer: true });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'left' });
    await t.last().hello(2);
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it("keeps the phone as it was while the TV's own link is down", async () => {
    const t = await withPhone();
    t.last().emit('link', { connected: false, peer: false });
    expect(t.view()).toEqual({ kind: 'paired', up: false, phone: 'here' });
    t.last().emit('link', { connected: true, peer: true });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it('keeps the room when "Done" or Back closes the screen; opening it again shows the phone', async () => {
    const t = await withPhone();
    await t.press('done');
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(0);
    t.companion.open();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(t.sessions).toHaveLength(1);
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
    t.nav.handle('BACK');
    await flush();
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(0);
    // Events go on while the screen is closed.
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'away' });
  });

  it('closes the room and the screen with "Disconnect the phone"; the next opening makes a new room', async () => {
    const t = await withPhone();
    await t.press('disconnect');
    expect(t.last().closed).toBe(1);
    expect(t.nav.top.id).toBe('live');
    t.companion.open();
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
  });

  it('"New code" closes the room and opens another', async () => {
    const t = await withPhone();
    const first = t.last();
    await t.press('new-code');
    expect(first.closed).toBe(1);
    expect(first.listening()).toBe(0);
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
  });

  it('drops a hello taken after the room closed', async () => {
    const t = await withCode();
    const first = t.last();
    first.emit('hello', { session: 1, sas: '123456', lang: 'en' });
    await t.press('done');
    first.takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view().kind).toBe('code');
  });
});

describe("the room's end", () => {
  it('shows why with "New code"; its worker closes and nothing it says after is heard', async () => {
    const t = await withPhone();
    const first = t.last();
    // On "Disconnect the phone" when the room ends: the new view's first button.
    t.nav.top.focus(REMOTE_ACTIONS, 2);
    first.emit('ended', { why: 'time' });
    expect(t.view()).toEqual({ kind: 'ended', why: 'time' });
    expect(first.closed).toBe(1);
    expect(first.listening()).toBe(0);
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 0 });
    await t.press('new-code');
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
  });

  it('ends a room no phone took too, and "Done" closes the screen', async () => {
    const t = await withCode();
    t.last().emit('ended', { why: 'gone' });
    expect(t.view()).toEqual({ kind: 'ended', why: 'gone' });
    await t.press('done');
    expect(t.nav.top.id).toBe('live');
    expect(t.sessions).toHaveLength(1);
  });

  it('makes a new room at the next opening when the room ended while the screen was closed', async () => {
    const t = await withPhone();
    await t.press('done');
    t.last().emit('ended', { why: 'failed' });
    expect(t.view()).toEqual({ kind: 'ended', why: 'failed' });
    t.companion.open();
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
  });
});

describe('dispose', () => {
  it('closes the room and the screen', async () => {
    const t = await withPhone();
    t.companion.dispose();
    expect(t.last().closed).toBe(1);
    expect(t.nav.top.id).toBe('live');
  });

  it('closes the room but never a screen over its own', async () => {
    const t = await withPhone();
    t.nav.push({ id: 'over', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 1 }] });
    t.companion.dispose();
    expect(t.last().closed).toBe(1);
    expect(t.nav.top.id).toBe('over');
  });
});
