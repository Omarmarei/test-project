import type { CatalogItem, SearchHit } from '@lablo/core';
import { encodeQr } from '@lablo/core';
import type { RelayAnswer, RelayCodeResult, RelayKey, RelayOpenResult, RelayRequest, RelayTrustResult } from '@lablo/data/client';
import { REMOTE_CODE_TTL_MS } from '@lablo/protocol/relay';
import type { RelayTvPlatform } from '@lablo/protocol/relay-frames';
import { RELAY_TRUST_ASK_MS } from '@lablo/protocol/relay-frames';
import type { LifecycleEvent } from '@lablo/platform-api';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RelayField } from '@lablo/data/client';
import type { AlertSpec } from '../alerts/alert-host';
import type { RelaySession, RelaySessionEvents } from '../data/engine';
import type { CompanionOptions, RemoteView } from './companion';
import {
  PHONE_TYPE_MS,
  REMOTE_ACTIONS,
  REMOTE_CODE_RENEW_MS,
  REMOTE_CODE_RETRY_MS,
  REMOTE_SCREEN,
  REMOTE_TRUST_ALERT,
  REMOTE_TRUST_MS,
  createCompanion,
  groupedSas,
  remoteActions,
  remoteAddress,
  remoteLink,
} from './companion';
import { remoteLang } from '../lazy/helper-link';

/**
 * The phone remote's companion (RELAY step 78a1) over a fake relay session and a real navigator:
 * the room's opening and its failures, the QR's link, the link and the phone's seat in each view,
 * the hello taken at once, the room's end, and what each button and Back keep or close. Step
 * 78a2b: the typed code beside the QR and its renewal, and the question ("Allow" / "Don't allow")
 * for a phone that came with it. Step 78b1: a taken phone's keys go where the remote's would and
 * are acked, or refused. Step 78c: a taken phone hears the TV's focused field and types into it.
 * Step 78d: its search is answered a page at a time and its pick opens. Step 78e1: its lineup too,
 * and a pick the search doesn't hold plays from the lineup. Step 78f1: its edits are written and
 * acked, and one that went through makes the lineup read its scope afresh. Step 79a2: a phone's
 * `trust` is the TV's question on the alert host: "Allow" (behind the PIN) has the worker keep it,
 * the other ends refuse it, its requests are refused while it waits, and its leaving drops it.
 */

const RELAY = 'http://relay.test:8790';
const API = 'http://api.test:3100';
const PAGE = `${API}/r`;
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

/** The companion's timers: set ones wait until the test fires them. */
class FakeTimers {
  private seq = 0;
  private due: Array<{ id: number; ms: number; run: () => void }> = [];
  set = (run: () => void, ms: number): number => {
    const id = ++this.seq;
    this.due.push({ id, ms, run });
    return id;
  };
  clear = (handle: unknown): void => {
    this.due = this.due.filter((d) => d.id !== handle);
  };
  /** The waits of the timers set now. */
  waits(): number[] {
    return this.due.map((d) => d.ms);
  }
  /** Runs every timer set now. */
  fire(): void {
    const now = this.due;
    this.due = [];
    for (const d of now) d.run();
  }
}

/** One companion worker's session: calls held or recorded, events sent by the test. */
class FakeSession implements RelaySession {
  readonly opens: Array<{ base: string; lang: string; sound: readonly string[] | undefined; answer: Held<RelayOpenResult> }> = [];
  readonly codes: Array<{ api: string; answer: Held<RelayCodeResult> }> = [];
  readonly takes: Array<{ session: number; answer: Held<boolean> }> = [];
  readonly refuses: number[] = [];
  readonly answers: RelayAnswer[] = [];
  readonly fields: RelayField[] = [];
  readonly listeners = new Map<string, Listener[]>();
  closed = 0;

  open(base: string, lang: string, sound?: readonly string[]): Promise<RelayOpenResult> {
    const answer = held<RelayOpenResult>();
    this.opens.push({ base, lang, sound, answer });
    return answer.promise;
  }
  code(api: string): Promise<RelayCodeResult> {
    const answer = held<RelayCodeResult>();
    this.codes.push({ api, answer });
    return answer.promise;
  }
  take(session: number): Promise<boolean> {
    const answer = held<boolean>();
    this.takes.push({ session, answer });
    return answer.promise;
  }
  refuse(session: number): Promise<boolean> {
    this.refuses.push(session);
    return Promise.resolve(true);
  }
  answer(body: RelayAnswer): Promise<boolean> {
    this.answers.push(body);
    return Promise.resolve(true);
  }
  field(field: RelayField): Promise<boolean> {
    this.fields.push(field);
    return Promise.resolve(true);
  }
  /** "Allow"s sent (step 79a1). */
  readonly trusts: { n: number; tv: string }[] = [];
  /** What the worker's `trust` answers. */
  trustResult: RelayTrustResult = 'trusted';
  trust(n: number, tv: RelayTvPlatform): Promise<RelayTrustResult> {
    this.trusts.push({ n, tv });
    return Promise.resolve(this.trustResult);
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
  /** A QR phone's hello taken (or not) by the worker. */
  async hello(id: number, took = true): Promise<void> {
    this.emit('hello', { session: id, sas: '123456', lang: 'en', via: 'qr' });
    this.takes[this.takes.length - 1]!.answer.resolve(took);
    await flush();
  }
  /** A phone's hello the companion may ask about (step 78a2b). */
  async ask(id: number, via: RelayKey, sas = '123456'): Promise<void> {
    this.emit('hello', { session: id, sas, lang: 'en', via });
    await flush();
  }
  /** Answers the last typed code asked for. */
  async coded(result: RelayCodeResult): Promise<void> {
    this.codes[this.codes.length - 1]!.answer.resolve(result);
    await flush();
  }
}

/** The page's document as phone-text.ts reads it: one text field with the focus, or none (step 78c). */
class FakeDocument {
  focused: { value: string; type: string; maxLength: number; events: number; dispatchEvent(): boolean; blur(): void } | null = null;
  readonly activeElement = null;
  listeners = 0;
  querySelector(selector: string): unknown {
    const input = this.focused;
    if (selector !== '.z-field.is-focused' || input === null) return null;
    return { textContent: null, querySelector: (inner: string) => (inner === '.z-field__input' ? input : inner === '.z-field__label' ? { textContent: 'Search' } : null) };
  }
  addEventListener(): void {
    this.listeners += 1;
  }
  removeEventListener(): void {
    this.listeners -= 1;
  }
  /** Focuses a text field holding `value`. */
  field(value: string): NonNullable<FakeDocument['focused']> {
    const input = {
      value,
      type: 'text',
      maxLength: 40,
      events: 0,
      dispatchEvent: () => {
        input.events += 1;
        return true;
      },
      blur: () => undefined,
    };
    this.focused = input;
    return input;
  }
}

function setup(options: Partial<CompanionOptions> = {}) {
  const sessions: FakeSession[] = [];
  const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 3 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  let lang = 'en';
  const timers = new FakeTimers();
  /** Main's side of a phone's keys: the gate, an alert, the TV's keyboard (step 78b1). */
  const gate = { on: false, throws: false };
  /** The TV's keyboard: open or not, and how often it was closed. */
  const keyboard = { isOpen: false, dismissed: 0 };
  /** Main's search for a phone's (step 78d): one channel found per query, its item read; `opened` what OK opened. */
  const found = { finds: 0, opened: [] as string[], locked: false, throws: false };
  const hit = { src: 's1', kind: 'live', gen: 1, index: 0, catIdx: 0, chunk: 0, slot: 0, match: 0, favourite: false } as unknown as SearchHit;
  const item = { key: 'x:s1:live:1', src: 's1', kind: 'live', name: 'One', group: 'News' } as CatalogItem;
  /** Main's lineup for a phone's (step 78e1): one source with one group of one channel; `played` what it played. */
  const lined = { played: [] as string[], throws: false };
  const channel = { key: 'x:s1:live:2', src: 's1', kind: 'live', name: 'Two', group: 'News', chno: null } as CatalogItem;
  /** Main's edits for a phone's (step 78f1): what the worker answers, what was written, the live screen's reads after. */
  const edited = { write: true as boolean | 'throw', edits: [] as unknown[], changed: [] as boolean[] };
  let activity = 0;
  const doc = new FakeDocument();
  /** Main's alert host (step 79a2): the alerts shown, each answered by the test, and how often each was closed. */
  const alerted: Array<{ spec: AlertSpec; answer: (id: string) => void; closed: number }> = [];
  /** The parental PIN (step 79a2): set or not, a read that fails, a pad already open (none comes), the pads asked for (`right` closes one, then runs its `done`). */
  const pin = { set: false, fails: false, open: false, pads: [] as Array<{ right(): void }> };
  const clock = { now: 5_000 };
  const companion = createCompanion({
    nav,
    session: () => {
      const made = new FakeSession();
      sessions.push(made);
      return made;
    },
    relay: RELAY,
    api: API,
    lang: () => lang,
    timers,
    keys: {
      gated: () => {
        if (gate.throws) throw new Error('no gate');
        return gate.on;
      },
      alert: () => null,
      typing: () => false,
      keyboard: () => ({
        isOpen: keyboard.isOpen,
        dismiss: () => {
          keyboard.isOpen = false;
          keyboard.dismissed += 1;
        },
      }),
      activity: () => {
        activity += 1;
      },
      lifecycle: () => () => undefined,
    },
    sound: { player: () => null, volume: undefined },
    search: {
      find: (query) => {
        found.finds += 1;
        return Promise.resolve({ query, hits: [hit], total: 1 });
      },
      items: () => Promise.resolve([item]),
      locked: () => {
        if (found.throws) throw new Error('no lock');
        return found.locked;
      },
      open: (opened) => {
        found.opened.push(opened.key);
      },
    },
    lineup: {
      engine: {
        profile: () => {
          if (lined.throws) return Promise.reject(new Error('no worker'));
          return Promise.resolve({ doc: { sources: [{ id: 's1', name: 'One TV' }] } } as never);
        },
        categories: () => Promise.resolve([{ catIdx: 0, name: 'News', count: 1, chunks: [1] }]),
        sourceStatus: () => Promise.resolve([{ src: 's1', gen: 1 }]),
        items: () => Promise.resolve([channel]),
        itemsByKey: () => Promise.resolve([]),
      },
      locked: () => found.locked,
      locate: (key) => Promise.resolve(key === channel.key ? ({ src: 's1', kind: 'live', gen: 1, catIdx: 0, chunk: 0, slot: 0, item: channel } as never) : null),
      open: (located) => {
        lined.played.push(located.item.key);
      },
    },
    edits: {
      engine: {
        profile: () => Promise.resolve({ doc: { sources: [{ id: 's1', name: 'One TV' }] } } as never),
        categories: () => Promise.resolve([{ catIdx: 0, name: 'News', count: 1, chunks: [1] }]),
        itemsByKey: (req) => Promise.resolve(req.keys.indexOf(channel.key) === -1 ? [] : [channel]),
        editProfile: (edit) => {
          edited.edits.push(edit);
          return edited.write === 'throw' ? Promise.reject(new Error('no worker')) : Promise.resolve(edited.write);
        },
      },
      changed: (lists) => {
        edited.changed.push(lists);
      },
    },
    doc: () => doc as never,
    alerts: {
      show: (spec) => {
        let resolve: (answer: string) => void = () => undefined;
        const answer = new Promise<string>((res) => {
          resolve = res;
        });
        const entry = { spec, answer: (id: string) => resolve(id), closed: 0 };
        alerted.push(entry);
        return {
          answer,
          close: () => {
            entry.closed += 1;
            resolve('closed');
          },
        };
      },
    },
    pin: {
      has: () => (pin.fails ? Promise.reject(new Error('no worker')) : Promise.resolve(pin.set)),
      ask: (done) => {
        if (pin.open) return;
        const pad = nav.push({ id: 'pin', zones: [{ kind: 'grid', id: 'pad', columns: 3, count: 12 }] });
        // As parental.ts's `goOn`: the pad closes, then `done` runs.
        pin.pads.push({
          right: () => {
            if (nav.top === pad) nav.pop();
            done();
          },
        });
      },
    },
    tv: 'webos',
    now: () => clock.now,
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
  /** Answers the last alert shown (step 79a2) with a button's id or the host's own answer. */
  const answerAlert = async (id: string): Promise<void> => {
    alerted[alerted.length - 1]!.answer(id);
    await flush();
  };
  return { nav, companion, sessions, last, view, press, timers, gate, keyboard, doc, found, lined, edited, alerted, answerAlert, pin, clock, activity: () => activity, setLang: (next: string) => (lang = next) };
}

/** A companion showing the QR of an opened room. */
async function withCode(options: Partial<CompanionOptions> = {}) {
  const t = setup(options);
  t.companion.open();
  await t.last().gives();
  return t;
}

/** A companion whose room has a taken phone in its seat. */
async function withPhone(options: Partial<CompanionOptions> = {}) {
  const t = await withCode(options);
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
    expect(remoteActions('allow')).toEqual(['allow', 'refuse']);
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
    expect(t.view()).toEqual({ kind: 'code', link, qr: encodeQr(link), up: false, phone: false, typed: null });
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
    const t = await withCode({ api: 'http://' + 'a'.repeat(2000) + '.test' });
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
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: true, phone: false, typed: null });
    t.last().emit('link', { connected: true, peer: true });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: true, phone: true, typed: null });
    t.last().emit('link', { connected: false, peer: false });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: false, phone: true, typed: null });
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

  it('tells main each phone taken, by its QR or by "Allow" on its typed code; not one the worker let go (step 96i3)', async () => {
    let taken = 0;
    const t = await withCode({ connected: () => taken++ });
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(1, false);
    expect(taken).toBe(0);
    await t.last().hello(2);
    expect(taken).toBe(1);
    await t.last().ask(3, 'code', '654321');
    expect(taken).toBe(1);
    await t.press('allow');
    t.last().takes[t.last().takes.length - 1]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
    expect(taken).toBe(2);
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
  it("gives a key to the screen on show, as the remote's, and acks it (step 78b1)", async () => {
    const t = await withPhone();
    t.nav.top.focus(REMOTE_ACTIONS, 0);
    const right: RelayRequest = { k: 'key', n: 4, key: 'RIGHT' };
    t.last().emit('request', { session: 1, body: right });
    expect(t.last().answers).toEqual([{ k: 'ack', re: 4 }]);
    expect(t.nav.snapshot()).toMatchObject({ screen: REMOTE_SCREEN, zone: REMOTE_ACTIONS, index: 1 });
    expect(t.activity()).toBe(1);
  });

  it("closes the remote's screen with the phone's Back and keeps the phone, then moves the screen under it", async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'key', n: 2, key: 'BACK' } });
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(0);
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
    t.last().emit('request', { session: 1, body: { k: 'key', n: 3, key: 'DOWN' } });
    expect(t.nav.snapshot()).toMatchObject({ screen: 'live', zone: 'rows', index: 1 });
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 2 },
      { k: 'ack', re: 3 },
    ]);
  });

  it("refuses the QR's phone a helper's settings (step 79d2) and a helper's add (step 79d3): nothing moves", async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'prefs', n: 5 } });
    t.last().emit('request', { session: 1, body: { k: 'prefs', n: 6, set: { large: true } } });
    t.last().emit('request', { session: 1, body: { k: 'add', n: 7, payload: { v: 1, source: { type: 'm3u', url: 'https://lists.example/tv.m3u' } } } });
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 5, why: 'refused' },
      { k: 'ack', re: 6, why: 'refused' },
      { k: 'ack', re: 7, why: 'refused' },
    ]);
    expect([t.nav.top.id, t.activity()]).toEqual([REMOTE_SCREEN, 0]);
  });

  it('refuses a key nothing may take now (here the gate): nothing moves', async () => {
    const t = await withPhone();
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'key', n: 7, key: 'BACK' } });
    expect(t.last().answers).toEqual([{ k: 'ack', re: 7, why: 'refused' }]);
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(t.activity()).toBe(0);
  });

  /** The player's mute for a phone's sound buttons (step 96x). */
  function playing(): CompanionOptions['sound'] & { readonly control: { muted: boolean } } {
    const control = {
      muted: false,
      mutes: 0,
      muteKind: 'stream' as const,
      setMuted(on: boolean): void {
        control.muted = on;
        control.mutes += 1;
      },
    };
    return { control, player: () => control, volume: undefined };
  }
  const MUTE = { k: 'sound', op: 'mute' } as const;

  it("offers the room the sound buttons the TV takes (step 96x): Mute, and the volume's where the TV has it", async () => {
    expect((await withCode()).last().opens.map((open) => open.sound)).toEqual([['mute']]);
    const volume = { up: () => true, down: () => true, muted: () => false, unmute: () => true };
    const t = await withCode({ sound: { player: () => null, volume } });
    expect(t.last().opens.map((open) => open.sound)).toEqual([['up', 'down', 'mute']]);
  });

  it('turns the sound off and on by the phone (step 96x), with nothing on screen moved and no activity; refused before anything played', async () => {
    const sound = playing();
    const t = await withPhone({ sound });
    expect(t.companion.muted.value).toBe(false);
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 4 } });
    expect([sound.control.muted, t.companion.muted.value]).toEqual([true, true]);
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 5 } });
    expect([sound.control.muted, t.companion.muted.value]).toEqual([false, false]);
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 4 },
      { k: 'ack', re: 5 },
    ]);
    expect([t.nav.top.id, t.activity()]).toEqual([REMOTE_SCREEN, 0]);
    const none = await withPhone();
    none.last().emit('request', { session: 1, body: { ...MUTE, n: 4 } });
    expect(none.last().answers).toEqual([{ k: 'ack', re: 4, why: 'refused' }]);
  });

  it("takes a sound button while the TV asks about the phone, as the TV's own keys; refuses it under the gate and while Lablo is hidden", async () => {
    const sound = playing();
    let lifecycle: (event: LifecycleEvent) => void = () => undefined;
    let gated = false;
    const keys = {
      gated: () => gated,
      alert: () => null,
      typing: () => false,
      keyboard: () => ({ isOpen: false, dismiss: () => undefined }),
      activity: () => undefined,
      lifecycle: (listener: (event: LifecycleEvent) => void) => {
        lifecycle = listener;
        return () => undefined;
      },
    };
    const t = await withPhone({ sound, keys });
    t.last().emit('request', { session: 1, body: { k: 'trust', n: 4, name: 'Huda’s phone' } });
    await flush();
    expect(t.alerted).toHaveLength(1);
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 5 } });
    expect([t.last().answers, sound.control.muted]).toEqual([[{ k: 'ack', re: 5 }], true]);
    gated = true;
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 6 } });
    gated = false;
    lifecycle('hidden');
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 7 } });
    expect([t.last().answers.slice(1), sound.control.muted]).toEqual([
      [
        { k: 'ack', re: 6, why: 'refused' },
        { k: 'ack', re: 7, why: 'refused' },
      ],
      true,
    ]);
    lifecycle('visible');
    t.last().emit('request', { session: 1, body: { ...MUTE, n: 8 } });
    expect([t.last().answers.at(-1), sound.control.muted]).toEqual([{ k: 'ack', re: 8 }, false]);
  });

  it("gives the sound back when the phone goes (step 96x): its bye, the TV's Disconnect, another phone's code, the room's end; not for a lost link", async () => {
    const muted = async () => {
      const sound = playing();
      const t = await withPhone({ sound });
      t.last().emit('request', { session: 1, body: { ...MUTE, n: 4 } });
      expect([sound.control.muted, t.companion.muted.value]).toEqual([true, true]);
      return { ...t, sound };
    };
    type Muted = Awaited<ReturnType<typeof muted>>;
    const ends: Record<string, (t: Muted) => unknown> = {
      bye: (t) => t.last().emit('left', { session: 1 }),
      disconnect: (t) => t.press('disconnect'),
      'new code': (t) => t.press('new-code'),
      'another phone': (t) => t.last().ask(2, 'code'),
      end: (t) => t.last().emit('ended', { why: 'time' }),
    };
    for (const [name, end] of Object.entries(ends)) {
      const t = await muted();
      await end(t);
      expect([name, t.sound.control.muted, t.companion.muted.value]).toEqual([name, false, false]);
    }
    const away = await muted();
    away.last().emit('link', { connected: false, peer: false });
    expect([away.sound.control.muted, away.companion.muted.value]).toEqual([true, true]);
  });

  it('answers an edit once written (step 78f1): acked when it went through, its reason when not; main reads again only after one that went through', async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 9, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:2' } } } });
    await flush();
    expect(t.last().answers).toEqual([{ k: 'ack', re: 9 }]);
    expect(t.edited.edits).toMatchObject([{ kind: 'channel', change: { op: 'hide', item: { key: 'x:s1:live:2', src: 's1', kind: 'live' } } }]);
    expect(t.edited.changed).toEqual([false]);
    // A key the catalog doesn't have; a write that changes nothing; one that throws.
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 10, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:3' } } } });
    await flush();
    t.edited.write = false;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 11, edit: { kind: 'favourite', change: { op: 'newList', id: 'p1', name: 'Mine' } } } });
    await flush();
    t.edited.write = 'throw';
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 12, edit: { kind: 'favourite', change: { op: 'newList', id: 'p1', name: 'Mine' } } } });
    await flush();
    expect(t.last().answers.slice(1)).toEqual([
      { k: 'ack', re: 10, why: 'missing' },
      { k: 'ack', re: 11, why: 'refused' },
      { k: 'ack', re: 12, why: 'refused' },
    ]);
    expect(t.edited.changed).toEqual([false]);
    expect([t.nav.top.id, t.activity()]).toEqual([REMOTE_SCREEN, 0]);
  });

  it('makes the lineup read its scope afresh after an edit that went through, not after a refused one (step 78f1)', async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 5, of: { t: 'group', src: 's1', name: 'News' }, from: 0 } });
    await flush();
    // From here a read of the lineup fails, so only a page past the held rows answers.
    t.lined.throws = true;
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 6, of: { t: 'group', src: 's1', name: 'News' }, from: 100 } });
    await flush();
    expect(t.last().answers[1]).toEqual({ k: 'lineup', re: 6, total: 1, from: 100, rows: [] });
    t.edited.write = false;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 7, edit: { kind: 'favourite', change: { op: 'newList', id: 'p1', name: 'Mine' } } } });
    await flush();
    // Still held after a refused edit.
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 8, of: { t: 'group', src: 's1', name: 'News' }, from: 100 } });
    await flush();
    expect(t.last().answers.slice(2)).toEqual([
      { k: 'ack', re: 7, why: 'refused' },
      { k: 'lineup', re: 8, total: 1, from: 100, rows: [] },
    ]);
    t.edited.write = true;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 9, edit: { kind: 'favourite', change: { op: 'newList', id: 'p1', name: 'Mine' } } } });
    await flush();
    // Dropped: the same page reads the scope again (and here that read fails).
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 10, of: { t: 'group', src: 's1', name: 'News' }, from: 100 } });
    await flush();
    expect(t.last().answers.slice(4)).toEqual([
      { k: 'ack', re: 9 },
      { k: 'ack', re: 10, why: 'refused' },
    ]);
  });

  it("refuses an edit under the gate, as a key, and one whose router throws before it runs; writes one under the licence's lock (step 78f1)", async () => {
    const t = await withPhone();
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 5, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:2' } } } });
    await flush();
    t.gate.on = false;
    t.gate.throws = true;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 6, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:2' } } } });
    await flush();
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 5, why: 'refused' },
      { k: 'ack', re: 6, why: 'refused' },
    ]);
    expect(t.edited.edits).toEqual([]);
    t.gate.throws = false;
    t.found.locked = true;
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 7, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:2' } } } });
    await flush();
    expect(t.last().answers[2]).toEqual({ k: 'ack', re: 7 });
    expect(t.edited.edits).toHaveLength(1);
  });

  it("answers the lineup with its page of rows, and a pick of its channel the search doesn't hold plays it (step 78e1)", async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 5, of: { t: 'sources' }, from: 0 } });
    await flush();
    expect(t.last().answers).toEqual([{ k: 'lineup', re: 5, total: 1, from: 0, rows: [{ t: 'source', src: 's1', name: 'One TV' }] }]);
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 6, of: { t: 'group', src: 's1', name: 'News' }, from: 0 } });
    await flush();
    expect(t.last().answers[1]).toEqual({ k: 'lineup', re: 6, total: 1, from: 0, rows: [{ t: 'item', key: 'x:s1:live:2', kind: 'live', name: 'Two', num: 1 }] });
    // The search holds none: the lineup plays it.
    t.keyboard.isOpen = true;
    t.last().emit('request', { session: 1, body: { k: 'play', n: 7, key: 'x:s1:live:2' } });
    await flush();
    expect(t.last().answers[2]).toEqual({ k: 'ack', re: 7 });
    expect([t.lined.played, t.found.opened, t.keyboard.dismissed, t.activity()]).toEqual([['x:s1:live:2'], [], 1, 1]);
    // The search's hit still opens from the search.
    t.last().emit('request', { session: 1, body: { k: 'search', n: 8, query: 'one', from: 0 } });
    await flush();
    t.last().emit('request', { session: 1, body: { k: 'play', n: 9, key: 'x:s1:live:1' } });
    await flush();
    expect(t.last().answers[4]).toEqual({ k: 'ack', re: 9 });
    expect([t.lined.played, t.found.opened]).toEqual([['x:s1:live:2'], ['x:s1:live:1']]);
    // Held by neither: missing.
    t.last().emit('request', { session: 1, body: { k: 'play', n: 10, key: 'x:s1:live:3' } });
    await flush();
    expect(t.last().answers[5]).toEqual({ k: 'ack', re: 10, why: 'missing' });
  });

  it('refuses a lineup page and a pick that throw before reading, so the phone never waits (step 78e1)', async () => {
    const t = await withPhone();
    t.gate.throws = true;
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 5, of: { t: 'sources' }, from: 0 } });
    t.last().emit('request', { session: 1, body: { k: 'play', n: 6, key: 'x:s1:live:2' } });
    await flush();
    expect(t.last().answers.sort((a, b) => a.re - b.re)).toEqual([
      { k: 'ack', re: 5, why: 'refused' },
      { k: 'ack', re: 6, why: 'refused' },
    ]);
  });

  it("refuses the lineup under the gate, as a key, and when its read throws; reads it under the licence's lock, but a pick there is locked (step 78e1)", async () => {
    const t = await withPhone();
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 5, of: { t: 'sources' }, from: 0 } });
    await flush();
    t.gate.on = false;
    t.lined.throws = true;
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 6, of: { t: 'sources' }, from: 0 } });
    await flush();
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 5, why: 'refused' },
      { k: 'ack', re: 6, why: 'refused' },
    ]);
    t.lined.throws = false;
    t.found.locked = true;
    t.last().emit('request', { session: 1, body: { k: 'lineup', n: 7, of: { t: 'group', src: 's1', name: 'News' }, from: 0 } });
    await flush();
    expect(t.last().answers[2]).toMatchObject({ k: 'lineup', re: 7, total: 1 });
    t.last().emit('request', { session: 1, body: { k: 'play', n: 8, key: 'x:s1:live:2' } });
    await flush();
    expect(t.last().answers[3]).toEqual({ k: 'ack', re: 8, why: 'locked' });
    expect(t.lined.played).toEqual([]);
  });

  it("answers a search with its page of rows, and a pick with its ack once it opened (step 78d)", async () => {
    const t = await withPhone();
    t.last().emit('request', { session: 1, body: { k: 'search', n: 5, query: 'one', from: 0 } });
    await flush();
    expect(t.last().answers).toEqual([{ k: 'results', re: 5, total: 1, from: 0, rows: [{ t: 'item', key: 'x:s1:live:1', kind: 'live', name: 'One', group: 'News' }] }]);
    t.last().emit('request', { session: 1, body: { k: 'play', n: 6, key: 'x:s1:live:1' } });
    await flush();
    expect(t.last().answers[1]).toEqual({ k: 'ack', re: 6 });
    expect(t.found.opened).toEqual(['x:s1:live:1']);
    expect(t.activity()).toBe(1);
    // Under the licence's lock: said, nothing opened.
    t.found.locked = true;
    t.last().emit('request', { session: 1, body: { k: 'play', n: 7, key: 'x:s1:live:1' } });
    t.last().emit('request', { session: 1, body: { k: 'search', n: 8, query: 'one', from: 0 } });
    await flush();
    // (Each answer names its request: a pick, asked of the search and then the lineup, may answer after a later search.)
    expect(t.last().answers.slice(2).sort((a, b) => a.re - b.re)).toEqual([
      { k: 'ack', re: 7, why: 'locked' },
      { k: 'ack', re: 8, why: 'locked' },
    ]);
    expect(t.found.opened).toHaveLength(1);
  });

  it("refuses a search and a pick under the gate, as a key; a pick closes the TV's keyboard first (step 78d)", async () => {
    const t = await withPhone();
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'search', n: 5, query: 'one', from: 0 } });
    await flush();
    expect(t.last().answers).toEqual([{ k: 'ack', re: 5, why: 'refused' }]);
    expect(t.found.finds).toBe(0);
    t.gate.on = false;
    t.last().emit('request', { session: 1, body: { k: 'search', n: 6, query: 'one', from: 0 } });
    await flush();
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'play', n: 7, key: 'x:s1:live:1' } });
    await flush();
    expect(t.last().answers[2]).toEqual({ k: 'ack', re: 7, why: 'refused' });
    expect(t.found.opened).toEqual([]);
    // Free again, with the TV's keyboard open: it closes, then the channel plays.
    t.gate.on = false;
    t.keyboard.isOpen = true;
    t.last().emit('request', { session: 1, body: { k: 'play', n: 8, key: 'x:s1:live:1' } });
    await flush();
    expect(t.last().answers[3]).toEqual({ k: 'ack', re: 8 });
    expect([t.keyboard.isOpen, t.keyboard.dismissed, t.found.opened]).toEqual([false, 1, ['x:s1:live:1']]);
  });

  it('refuses a search or a pick that throws, so the phone never waits', async () => {
    const t = await withPhone();
    t.found.throws = true;
    t.last().emit('request', { session: 1, body: { k: 'search', n: 5, query: 'one', from: 0 } });
    t.last().emit('request', { session: 1, body: { k: 'play', n: 6, key: 'x:s1:live:1' } });
    await flush();
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 5, why: 'refused' },
      { k: 'ack', re: 6, why: 'refused' },
    ]);
  });

  it("forgets a phone's search and lineup when it leaves, or a typed code's phone replaces it: its pick is then missing", async () => {
    for (const leaving of ['left', 'asked'] as const) {
      const t = await withPhone();
      t.last().emit('request', { session: 1, body: { k: 'search', n: 5, query: 'one', from: 0 } });
      await flush();
      t.last().emit('request', { session: 1, body: { k: 'lineup', n: 4, of: { t: 'group', src: 's1', name: 'News' }, from: 0 } });
      await flush();
      if (leaving === 'left') t.last().emit('left', { session: 1 });
      else {
        await t.last().ask(2, 'code');
        await t.press('allow');
        t.last().takes[t.last().takes.length - 1]!.answer.resolve(true);
        await flush();
      }
      // The same phone back (a new open), or the allowed one.
      if (leaving === 'left') await t.last().hello(3);
      t.last().emit('request', { session: leaving === 'left' ? 3 : 2, body: { k: 'play', n: 6, key: 'x:s1:live:1' } });
      t.last().emit('request', { session: leaving === 'left' ? 3 : 2, body: { k: 'play', n: 7, key: 'x:s1:live:2' } });
      await flush();
      expect(t.last().answers.slice(2), leaving).toEqual([
        { k: 'ack', re: 6, why: 'missing' },
        { k: 'ack', re: 7, why: 'missing' },
      ]);
      expect([t.found.opened, t.lined.played], leaving).toEqual([[], []]);
    }
  });

  it('the keyboard\'s "Phone" key with a phone here: no screen, "Type on your phone" until it types (step 96x)', async () => {
    const t = await withCode();
    t.doc.field('ne');
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(1);
    await t.press('done');
    expect([t.nav.snapshot().screen, t.companion.typing.value]).toEqual(['live', false]);
    t.companion.type();
    expect([t.nav.snapshot().screen, t.companion.typing.value]).toEqual(['live', true]);
    expect(t.timers.waits()).toContain(PHONE_TYPE_MS);
    const { f } = t.last().fields[t.last().fields.length - 1]!;
    // A text that went nowhere is no typing.
    t.last().emit('request', { session: 1, body: { k: 'text', n: 6, f: f + 9, text: 'news', done: false } });
    expect(t.companion.typing.value).toBe(true);
    t.last().emit('request', { session: 1, body: { k: 'text', n: 7, f, text: 'news', done: false } });
    expect(t.companion.typing.value).toBe(false);
    expect(t.timers.waits()).not.toContain(PHONE_TYPE_MS);
    // Nothing typed: the wait ends it. A phone that leaves ends it too.
    t.companion.type();
    t.timers.fire();
    expect(t.companion.typing.value).toBe(false);
    t.companion.type();
    t.last().emit('left', { session: 1 });
    expect(t.companion.typing.value).toBe(false);
  });

  it('the "Phone" key with no phone: the screen, closed by the phone taken, before main hears of it (step 96x)', async () => {
    const tops: string[] = [];
    const t = setup({ connected: () => tops.push(t.nav.snapshot().screen) });
    t.companion.type();
    await t.last().gives();
    expect([t.nav.snapshot().screen, t.companion.typing.value]).toEqual([REMOTE_SCREEN, false]);
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(1);
    expect([t.nav.snapshot().screen, t.companion.typing.value, tops]).toEqual(['live', true, ['live']]);
    // The phone away, then back: the key waits on the screen, and the phone's return closes it.
    t.last().emit('link', { connected: true, peer: false });
    t.companion.type();
    expect(t.nav.snapshot().screen).toBe(REMOTE_SCREEN);
    t.last().emit('link', { connected: true, peer: true });
    expect([t.nav.snapshot().screen, t.companion.typing.value]).toEqual(['live', true]);
  });

  it('a screen opened from Settings, or left with Back after the "Phone" key, stays the phone remote\'s own (step 96x)', async () => {
    const opened = await withPhone();
    expect([opened.nav.snapshot().screen, opened.companion.typing.value]).toEqual([REMOTE_SCREEN, false]);
    const left = setup();
    left.companion.type();
    await left.last().gives();
    left.nav.handle('BACK');
    left.companion.open();
    await left.last().gives();
    left.last().emit('link', { connected: true, peer: true });
    await left.last().hello(1);
    expect([left.nav.snapshot().screen, left.companion.typing.value]).toEqual([REMOTE_SCREEN, false]);
  });

  it('tells the taken phone the focused field from its take, and types its text there (step 78c)', async () => {
    const t = await withCode();
    const input = t.doc.field('ne');
    t.last().emit('link', { connected: true, peer: true });
    expect(t.last().fields).toEqual([]);
    await t.last().hello(1);
    expect(t.last().fields).toEqual([{ f: 1, input: 'text', label: 'Search', value: 'ne', max: 40 }]);
    expect(t.doc.listeners).toBe(1);
    t.last().emit('request', { session: 1, body: { k: 'text', n: 6, f: 1, text: 'news', done: false } });
    expect(t.last().answers).toEqual([{ k: 'ack', re: 6 }]);
    expect([input.value, input.events, t.activity()]).toEqual(['news', 1, 1]);
    t.last().emit('request', { session: 1, body: { k: 'text', n: 7, f: 9, text: 'x', done: false } });
    expect(t.last().answers[1]).toEqual({ k: 'ack', re: 7, why: 'missing' });
    t.gate.on = true;
    t.last().emit('request', { session: 1, body: { k: 'text', n: 8, f: 1, text: 'x', done: false } });
    expect(t.last().answers[2]).toEqual({ k: 'ack', re: 8, why: 'refused' });
  });

  it("moves the TV's focus down with a text's done, as the keyboard's Done does", async () => {
    const t = await withCode();
    const input = t.doc.field('ne');
    t.last().emit('link', { connected: true, peer: true });
    await t.last().hello(1);
    t.last().emit('request', { session: 1, body: { k: 'key', n: 2, key: 'BACK' } });
    expect(t.nav.snapshot()).toMatchObject({ screen: 'live', zone: 'rows', index: 0 });
    t.last().emit('request', { session: 1, body: { k: 'text', n: 3, f: 1, text: 'news', done: false } });
    expect(t.nav.snapshot()).toMatchObject({ screen: 'live', zone: 'rows', index: 0 });
    t.last().emit('request', { session: 1, body: { k: 'text', n: 4, f: 1, text: 'news', done: true } });
    expect(t.nav.snapshot()).toMatchObject({ screen: 'live', zone: 'rows', index: 1 });
    expect(input.value).toBe('news');
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 2 },
      { k: 'ack', re: 3 },
      { k: 'ack', re: 4 },
    ]);
  });

  it('tells the field again when the phone is back in its seat, not while the TV only reconnects without it', async () => {
    const t = await withPhone();
    t.doc.field('a');
    expect(t.last().fields.map((f) => f.f)).toEqual([1]);
    t.last().emit('link', { connected: true, peer: true });
    expect(t.last().fields).toHaveLength(1);
    t.last().emit('link', { connected: true, peer: false });
    t.last().emit('link', { connected: false, peer: false });
    t.last().emit('link', { connected: true, peer: false });
    expect(t.last().fields).toHaveLength(1);
    t.last().emit('link', { connected: true, peer: true });
    expect(t.last().fields.map((f) => [f.f, f.value])).toEqual([
      [1, ''],
      [2, 'a'],
    ]);
  });

  it("stops telling the field after the phone's bye, a new code, or a typed code's phone asked about", async () => {
    const bye = await withPhone();
    bye.last().emit('left', { session: 1 });
    expect(bye.doc.listeners).toBe(0);
    bye.last().emit('link', { connected: true, peer: true });
    expect(bye.last().fields).toHaveLength(1);
    expect(bye.view()).toEqual({ kind: 'paired', up: true, phone: 'left' });
    const renewed = await withPhone();
    await renewed.press('new-code');
    expect(renewed.doc.listeners).toBe(0);
    const asked = await withPhone();
    await asked.last().ask(2, 'code');
    expect(asked.doc.listeners).toBe(0);
    asked.last().emit('request', { session: 2, body: { k: 'text', n: 3, f: 1, text: 'x', done: false } });
    expect(asked.last().answers).toEqual([{ k: 'ack', re: 3, why: 'refused' }]);
  });

  it('tells an allowed phone the field from its take', async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().ask(2, 'code');
    await t.press('allow');
    t.last().takes[0]!.answer.resolve(true);
    await flush();
    expect(t.last().fields).toEqual([{ f: 1, input: 'none', label: '', value: '', max: 0 }]);
  });

  it("hears no request of a room it closed: an old session's key moves nothing", async () => {
    const t = await withPhone();
    const old = t.last();
    await t.press('new-code');
    old.emit('request', { session: 1, body: { k: 'key', n: 9, key: 'BACK' } });
    expect(old.answers).toEqual([]);
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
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
    first.emit('hello', { session: 1, sas: '123456', lang: 'en', via: 'qr' });
    await t.press('done');
    first.takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view().kind).toBe('code');
  });
});

describe('the typed code (step 78a2b)', () => {
  const CODE = 'ABCD2345';
  const ADDRESS = 'api.test:3100/r';
  const shown = (t: Awaited<ReturnType<typeof withCode>>) => t.view() as Extract<RemoteView, { kind: 'code' }>;

  it('renews 9 minutes into a code of 10, and tries again after a minute by default', () => {
    expect(REMOTE_CODE_RENEW_MS).toBe(REMOTE_CODE_TTL_MS - 60_000);
    expect(REMOTE_CODE_RETRY_MS).toBe(60_000);
  });

  it("shows the API's address for the phone page without its scheme", () => {
    expect(remoteAddress('http://api.test:3100')).toBe(ADDRESS);
    expect(remoteAddress('https://api.lablo.example')).toBe('api.lablo.example/r');
  });

  it('asks the worker for a typed code at our API once the QR shows, and shows it with the address', async () => {
    const t = await withCode();
    expect(t.last().codes.map((c) => c.api)).toEqual([API]);
    expect(shown(t).typed).toBeNull();
    await t.last().coded({ ok: true, code: CODE, exp: 1 });
    expect(shown(t).typed).toEqual({ code: CODE, address: ADDRESS });
    expect(t.timers.waits()).toEqual([REMOTE_CODE_RENEW_MS]);
  });

  it('asks for a new code 9 minutes after each while the QR shows; the new one replaces it', async () => {
    const t = await withCode();
    await t.last().coded({ ok: true, code: CODE, exp: 1 });
    t.timers.fire();
    expect(t.last().codes).toHaveLength(2);
    // The code before stays on show until the new one comes.
    expect(shown(t).typed).toEqual({ code: CODE, address: ADDRESS });
    await t.last().coded({ ok: true, code: 'WXYZ6789', exp: 2 });
    expect(shown(t).typed).toEqual({ code: 'WXYZ6789', address: ADDRESS });
    expect(t.timers.waits()).toEqual([REMOTE_CODE_RENEW_MS]);
  });

  it("keeps the QR's link, the TV's seat and the phone as they were when a code comes", async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    const before = shown(t);
    await t.last().coded({ ok: true, code: CODE, exp: 1 });
    expect(t.view()).toEqual({ ...before, typed: { code: CODE, address: ADDRESS } });
    t.last().emit('link', { connected: true, peer: false });
    expect(t.view()).toEqual({ ...before, phone: false, typed: { code: CODE, address: ADDRESS } });
  });

  it('a failed code hides the line and tries again after the wait it was given, or a minute', async () => {
    const t = await withCode();
    await t.last().coded({ ok: true, code: CODE, exp: 1 });
    t.timers.fire();
    await t.last().coded({ ok: false, failure: 'rate', retryMs: 90_000 });
    expect(shown(t).typed).toBeNull();
    expect(t.timers.waits()).toEqual([90_000]);
    t.timers.fire();
    expect(t.last().codes).toHaveLength(3);
    await t.last().coded({ ok: false, failure: 'network', retryMs: null });
    expect(t.timers.waits()).toEqual([REMOTE_CODE_RETRY_MS]);
    t.timers.fire();
    await t.last().coded({ ok: true, code: CODE, exp: 3 });
    expect(shown(t).typed).toEqual({ code: CODE, address: ADDRESS });
  });

  it('a `closed` answer or a worker that rejects changes nothing and asks no more', async () => {
    const t = await withCode();
    await t.last().coded({ ok: false, failure: 'closed', retryMs: null });
    expect(shown(t).typed).toBeNull();
    expect(t.timers.waits()).toEqual([]);
    const u = await withCode();
    u.last().codes[0]!.answer.reject(new Error('worker gone'));
    await flush();
    expect(u.view().kind).toBe('code');
    expect(u.timers.waits()).toEqual([]);
  });

  it("stops asking when the QR goes: a phone taken, the screen closed, the room's end", async () => {
    const taken = await withCode();
    await taken.last().coded({ ok: true, code: CODE, exp: 1 });
    await taken.last().hello(1);
    expect(taken.view().kind).toBe('paired');
    expect(taken.timers.waits()).toEqual([]);
    const done = await withCode();
    await done.last().coded({ ok: true, code: CODE, exp: 1 });
    await done.press('done');
    expect(done.timers.waits()).toEqual([]);
    const ended = await withCode();
    await ended.last().coded({ ok: true, code: CODE, exp: 1 });
    ended.last().emit('ended', { why: 'time' });
    expect(ended.timers.waits()).toEqual([]);
  });

  it("drops a code that comes after the QR went, or after a newer ask", async () => {
    const t = await withCode();
    const first = t.last();
    await first.ask(5, 'code');
    first.emit('left', { session: 5 });
    // Back on the QR: a new ask; the first answer is old now.
    expect(first.codes).toHaveLength(2);
    first.codes[0]!.answer.resolve({ ok: true, code: 'OLDC0DE1', exp: 1 });
    await flush();
    expect(shown(t).typed).toBeNull();
    expect(t.timers.waits()).toEqual([]);
    await first.coded({ ok: true, code: CODE, exp: 2 });
    expect(shown(t).typed).toEqual({ code: CODE, address: ADDRESS });
  });

  it('a typed code\'s hello asks: the six digits, "Allow" first and focused; "Allow" takes it', async () => {
    expect(remoteActions('allow')).toEqual(['allow', 'refuse']);
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().coded({ ok: true, code: CODE, exp: 1 });
    await t.last().ask(3, 'code', '654321');
    expect(t.view()).toEqual({ kind: 'allow', sas: '654321' });
    expect(t.last().takes).toEqual([]);
    expect(t.timers.waits()).toEqual([]);
    expect(t.nav.snapshot()).toMatchObject({ screen: REMOTE_SCREEN, zone: REMOTE_ACTIONS, index: 0 });
    await t.press('allow');
    expect(t.last().takes.map((take) => take.session)).toEqual([3]);
    t.last().takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it('stays asking when the worker no longer waits on that hello', async () => {
    const t = await withCode();
    await t.last().ask(3, 'code');
    await t.press('allow');
    t.last().takes[0]!.answer.resolve(false);
    await flush();
    expect(t.view().kind).toBe('allow');
  });

  it('"Don\'t allow" refuses the phone and opens a new room: the refused phone holds the old one\'s seat', async () => {
    const t = await withCode();
    const first = t.last();
    await first.ask(3, 'code');
    await t.press('refuse');
    expect(first.refuses).toEqual([3]);
    expect(first.closed).toBe(1);
    expect(t.sessions).toHaveLength(2);
    expect(t.view()).toEqual({ kind: 'opening' });
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    await t.last().gives();
    expect(t.last().codes).toHaveLength(1);
  });

  it('Back on the question refuses the phone and closes the room and the screen', async () => {
    const t = await withCode();
    await t.last().ask(3, 'code');
    t.nav.handle('BACK');
    await flush();
    expect(t.last().refuses).toEqual([3]);
    expect(t.last().closed).toBe(1);
    expect(t.nav.top.id).toBe('live');
  });

  it("asks again on a room already paired; with the screen closed the question waits for the next opening", async () => {
    const t = await withPhone();
    await t.press('done');
    // The typed-code phone's page reloaded: a new open replaces its session, then its hello.
    t.last().emit('left', { session: 1 });
    await t.last().ask(2, 'code', '111222');
    expect(t.view()).toEqual({ kind: 'allow', sas: '111222' });
    expect(t.nav.top.id).toBe('live');
    expect(t.last().closed).toBe(0);
    t.companion.open();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(t.sessions).toHaveLength(1);
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 0 });
    await t.press('allow');
    t.last().takes[1]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it('the asked phone leaving: back to the QR with a new code, or "left" on a room that had a phone', async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    const { link, qr } = shown(t);
    await t.last().ask(3, 'code');
    t.last().emit('left', { session: 3 });
    expect(t.view()).toEqual({ kind: 'code', link, qr, up: true, phone: true, typed: null });
    expect(t.last().codes).toHaveLength(2);
    expect(t.nav.snapshot()).toMatchObject({ zone: REMOTE_ACTIONS, index: 0 });
    const u = await withPhone();
    u.last().emit('left', { session: 1 });
    await u.last().ask(2, 'code');
    u.last().emit('left', { session: 2 });
    expect(u.view()).toEqual({ kind: 'paired', up: true, phone: 'left' });
  });

  it("ignores another session's `left` while asking", async () => {
    const t = await withCode();
    await t.last().ask(3, 'code');
    t.last().emit('left', { session: 9 });
    expect(t.view().kind).toBe('allow');
  });

  it("takes a QR's hello at once while a typed code's waits", async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().ask(3, 'code');
    // The worker replaced the asked session: its `left`, then the QR phone's hello.
    t.last().emit('left', { session: 3 });
    await t.last().hello(4);
    expect(t.last().takes.map((take) => take.session)).toEqual([4]);
    expect(t.view()).toEqual({ kind: 'paired', up: true, phone: 'here' });
  });

  it("drops Allow's late take after the room closed", async () => {
    const t = await withCode();
    const first = t.last();
    await first.ask(3, 'code');
    await t.press('allow');
    t.companion.dispose();
    first.takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view().kind).toBe('allow');
  });

  it("Allow's late take counts only for its own question: not for a newer phone's, nor in a new room", async () => {
    const t = await withCode();
    const first = t.last();
    await first.ask(3, 'code');
    await t.press('allow');
    // A newer open replaced the asked phone, and its hello asks again.
    first.emit('left', { session: 3 });
    await first.ask(4, 'code', '444555');
    first.takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'allow', sas: '444555' });
    // The room ends while Allow waits; the next room asks about a session with the same number.
    await t.press('allow');
    first.emit('ended', { why: 'time' });
    await t.press('new-code');
    await t.last().gives();
    await t.last().ask(4, 'code', '777888');
    first.takes[1]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'allow', sas: '777888' });
    expect(t.last().takes).toEqual([]);
  });

  it("Allow shows the TV's own link as the room's worker last said: down after a drop, and down in a new room until it says", async () => {
    const t = await withCode();
    t.last().emit('link', { connected: true, peer: true });
    await t.last().ask(3, 'code');
    t.last().emit('link', { connected: false, peer: false });
    expect(t.view().kind).toBe('allow');
    await t.press('allow');
    t.last().takes[0]!.answer.resolve(true);
    await flush();
    expect(t.view()).toEqual({ kind: 'paired', up: false, phone: 'here' });
    const u = await withCode();
    u.last().emit('link', { connected: true, peer: true });
    await u.last().ask(3, 'code');
    await u.press('refuse');
    await u.last().gives();
    await u.last().ask(1, 'code');
    await u.press('allow');
    u.last().takes[0]!.answer.resolve(true);
    await flush();
    expect(u.view()).toEqual({ kind: 'paired', up: false, phone: 'here' });
  });

  it('forgets the question when its phone leaves or the room ends: closing the screen later refuses nobody', async () => {
    const t = await withCode();
    await t.last().ask(3, 'code');
    t.last().emit('left', { session: 3 });
    t.nav.handle('BACK');
    await flush();
    expect(t.last().refuses).toEqual([]);
    expect(t.last().closed).toBe(1);
    const u = await withCode();
    await u.last().ask(3, 'code');
    u.last().emit('ended', { why: 'time' });
    await u.press('new-code');
    await u.last().gives();
    u.nav.handle('BACK');
    await flush();
    expect(u.sessions).toHaveLength(2);
    expect(u.last().refuses).toEqual([]);
    expect(u.last().closed).toBe(1);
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

/** The words an alert gives, with a stand-in `t` that shows each key and its arguments. */
function words(spec: AlertSpec): { title: string; message: string; labels: readonly string[] } {
  const t = (key: string, args?: Record<string, unknown>): string => (args === undefined ? key : `${key} ${JSON.stringify(args)}`);
  return spec.text({ t } as never);
}

describe("the helper's question (step 79a2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A taken phone's `trust` request. */
  const trust = async (t: Awaited<ReturnType<typeof withPhone>>, n: number, session = 1): Promise<void> => {
    t.last().emit('request', { session, body: { k: 'trust', n, name: 'Huda’s phone' } });
    await flush();
  };

  it("asks on the alert host with the phone's name and the session's six digits; Allow on a TV with no PIN has the worker keep it, naming the TV's platform", async () => {
    const t = await withPhone();
    await trust(t, 6);
    expect(t.alerted).toHaveLength(1);
    const { spec } = t.alerted[0]!;
    expect([spec.id, spec.actions, spec.until, spec.priority]).toEqual([REMOTE_TRUST_ALERT, ['allow', 'refuse'], 5_000 + REMOTE_TRUST_MS, undefined]);
    // Two minutes to answer: protocol's, which the phone waits for, plus a margin (step 79a3).
    expect(REMOTE_TRUST_MS).toBe(120_000);
    expect(REMOTE_TRUST_MS).toBe(RELAY_TRUST_ASK_MS);
    expect(words(spec)).toEqual({
      title: 'remote.trustTitle {"name":"Huda’s phone"}',
      message: 'remote.trustBody {"sas":"123 456"}',
      labels: ['remote.allow', 'remote.refuse'],
    });
    // Nothing answered or kept until the TV's remote answers; the remote screen stays as it was.
    expect([t.last().answers, t.last().trusts, t.nav.top.id]).toEqual([[], [], REMOTE_SCREEN]);
    await t.answerAlert('allow');
    // The worker answers the phone itself (`trusted`, `full` or `refused`): main sends nothing.
    expect(t.last().trusts).toEqual([{ n: 6, tv: 'webos' }]);
    expect(t.last().answers).toEqual([]);
    expect(t.alerted[0]!.closed).toBe(0);
    // The question is over: the phone's keys go again.
    t.last().emit('request', { session: 1, body: { k: 'key', n: 7, key: 'DOWN' } });
    expect(t.last().answers).toEqual([{ k: 'ack', re: 7 }]);
  });

  it('tells main a phone was kept (step 79b3a): only when the worker answers `trusted`', async () => {
    let kept = 0;
    const t = await withPhone({ trusted: () => kept++ });
    await trust(t, 6);
    await t.answerAlert('allow');
    await flush();
    expect(kept).toBe(1);
    for (const result of ['full', 'failed', 'gone'] as const) {
      t.last().trustResult = result;
      await trust(t, 7);
      await t.answerAlert('allow');
      await flush();
    }
    expect(t.last().trusts).toHaveLength(4);
    expect(kept).toBe(1);
    // "Don't allow" keeps nothing.
    t.last().trustResult = 'trusted';
    await trust(t, 8);
    await t.answerAlert('refuse');
    await flush();
    expect(kept).toBe(1);
  });

  it('shows the digits of the hello of the session that asks', async () => {
    const t = await withCode();
    t.last().emit('hello', { session: 4, sas: '908172', lang: 'en', via: 'qr' });
    t.last().takes[0]!.answer.resolve(true);
    await flush();
    await trust(t, 2, 4);
    expect(words(t.alerted[0]!.spec).message).toBe('remote.trustBody {"sas":"908 172"}');
    expect(groupedSas('908172')).toBe('908 172');
  });

  it("refuses the phone on \"Don't allow\" (Back answers it too), on the question's end, and on any answer but a close", async () => {
    const t = await withPhone();
    await trust(t, 6);
    await t.answerAlert('refuse');
    await trust(t, 7);
    await t.answerAlert('timeout');
    await trust(t, 8);
    await t.answerAlert('replaced');
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 6, why: 'refused' },
      { k: 'ack', re: 7, why: 'refused' },
      { k: 'ack', re: 8, why: 'refused' },
    ]);
    expect(t.last().trusts).toEqual([]);
    expect(t.alerted).toHaveLength(3);
  });

  it("asks the parental PIN first on a TV with one: the right PIN keeps the phone, the pad's Back refuses it", async () => {
    const t = await withPhone();
    t.pin.set = true;
    await trust(t, 6);
    await t.answerAlert('allow');
    expect(t.nav.top.id).toBe('pin');
    expect([t.last().trusts, t.last().answers]).toEqual([[], []]);
    // A key on the pad moves its focus (the navigator tells its listeners): the pad is still open, so nothing is refused.
    t.nav.handle('RIGHT');
    await flush();
    expect([t.nav.top.id, t.nav.snapshot().index]).toEqual(['pin', 1]);
    expect([t.last().trusts, t.last().answers]).toEqual([[], []]);
    t.pin.pads[0]!.right();
    await flush();
    expect(t.last().trusts).toEqual([{ n: 6, tv: 'webos' }]);
    expect([t.last().answers, t.nav.top.id]).toEqual([[], REMOTE_SCREEN]);

    await trust(t, 7);
    await t.answerAlert('allow');
    expect(t.nav.top.id).toBe('pin');
    t.nav.handle('BACK');
    await flush();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    expect(t.last().answers).toEqual([{ k: 'ack', re: 7, why: 'refused' }]);
    // The pad's `done` never came: nothing kept, and a later one does nothing.
    t.pin.pads[1]!.right();
    await flush();
    expect(t.last().trusts).toEqual([{ n: 6, tv: 'webos' }]);
    expect(t.last().answers).toHaveLength(1);
  });

  it("refuses the phone when the PIN can't be read (with a warning), and when no pad came (one was already open)", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await withPhone();
    t.pin.fails = true;
    await trust(t, 6);
    await t.answerAlert('allow');
    expect(t.last().answers).toEqual([{ k: 'ack', re: 6, why: 'refused' }]);
    expect(warn).toHaveBeenCalledWith('The parental PIN could not be read', expect.any(Error));

    t.pin.fails = false;
    t.pin.set = true;
    t.pin.open = true;
    await trust(t, 7);
    await t.answerAlert('allow');
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 6, why: 'refused' },
      { k: 'ack', re: 7, why: 'refused' },
    ]);
    expect([t.last().trusts, t.nav.top.id]).toEqual([[], REMOTE_SCREEN]);
  });

  it("refuses the phone's own requests while the question waits, the PIN's pad too: only the TV's remote answers it", async () => {
    const t = await withPhone();
    t.pin.set = true;
    await trust(t, 6);
    // OK on the remote screen would press its "Done": refused, so nothing moves.
    t.last().emit('request', { session: 1, body: { k: 'key', n: 7, key: 'OK' } });
    t.last().emit('request', { session: 1, body: { k: 'search', n: 8, query: 'one', from: 0 } });
    t.last().emit('request', { session: 1, body: { k: 'edit', n: 9, edit: { kind: 'channel', change: { op: 'hide', key: 'x:s1:live:2' } } } });
    await flush();
    expect(t.nav.top.id).toBe(REMOTE_SCREEN);
    await t.answerAlert('allow');
    // Behind the pad: a phone's key there could type the PIN.
    t.last().emit('request', { session: 1, body: { k: 'key', n: 10, key: 'OK' } });
    t.last().emit('request', { session: 1, body: { k: 'text', n: 11, f: 1, text: '1234', done: false } });
    await flush();
    expect(t.nav.top.id).toBe('pin');
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 7, why: 'refused' },
      { k: 'ack', re: 8, why: 'refused' },
      { k: 'ack', re: 9, why: 'refused' },
      { k: 'ack', re: 10, why: 'refused' },
      { k: 'ack', re: 11, why: 'refused' },
    ]);
    expect([t.found.finds, t.edited.edits]).toEqual([0, []]);
    t.pin.pads[0]!.right();
    await flush();
    t.last().emit('request', { session: 1, body: { k: 'key', n: 12, key: 'DOWN' } });
    expect(t.last().answers.at(-1)).toEqual({ k: 'ack', re: 12 });
  });

  it("says busy to a second question while one waits, to one while something is in the phone's way, and to one whose hello the TV didn't hear", async () => {
    const t = await withPhone();
    await trust(t, 6);
    await trust(t, 7);
    expect(t.last().answers).toEqual([{ k: 'ack', re: 7, why: 'busy' }]);
    expect(t.alerted).toHaveLength(1);
    await t.answerAlert('refuse');
    t.gate.on = true;
    await trust(t, 8);
    t.gate.on = false;
    await trust(t, 9, 2);
    expect(t.last().answers).toEqual([
      { k: 'ack', re: 7, why: 'busy' },
      { k: 'ack', re: 6, why: 'refused' },
      { k: 'ack', re: 8, why: 'busy' },
      { k: 'ack', re: 9, why: 'busy' },
    ]);
    expect(t.alerted).toHaveLength(1);
  });

  it("takes the question away unanswered when its phone goes: its bye, a new phone's hello, the room's end, the disconnect", async () => {
    const t = await withPhone();
    await trust(t, 6);
    t.last().emit('left', { session: 1 });
    await flush();
    expect(t.alerted[0]!.closed).toBe(1);

    // A phone back by the QR asks; a typed code's phone then replaces it.
    await t.last().hello(2);
    await trust(t, 3, 2);
    await t.last().ask(3, 'code');
    expect(t.alerted[1]!.closed).toBe(1);

    const u = await withPhone();
    await trust(u, 6);
    u.last().emit('ended', { why: 'time' });
    await flush();
    expect(u.alerted[0]!.closed).toBe(1);

    const v = await withPhone();
    await trust(v, 6);
    await v.press('disconnect');
    expect(v.alerted[0]!.closed).toBe(1);
    for (const s of [t.last(), u.last(), v.last()]) expect([s.answers, s.trusts]).toEqual([[], []]);
  });

  it('keeps nothing when the PIN comes after the phone went', async () => {
    const t = await withPhone();
    t.pin.set = true;
    await trust(t, 6);
    await t.answerAlert('allow');
    t.last().emit('left', { session: 1 });
    t.pin.pads[0]!.right();
    await flush();
    expect([t.last().trusts, t.last().answers]).toEqual([[], []]);
  });
});
