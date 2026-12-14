import { signal } from '@preact/signals';
import type { LicenceResult, LicenceSeatsResult, PairCode, PairOpenResult, PairPollResult, PairStatusResult } from '@lablo/data/client';
import { PAIR_POLL_MS } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { PairPurpose, PairStatus } from '@lablo/protocol';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import type { PairFileFeedResult, PairSession } from '../../data/engine';
import { PAIR_CODES, STATUS_TRIES } from '../../pairing/pair-state';
import type { LicenceAsk, LicenceView } from '../licence-schedule';
import type { HouseholdHost } from './household';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import type { LinkView } from './link';
import { LICENCE_LINK_SCREEN, createLink, linkActions, linkStatus } from './link';
import { LICENCE_JOIN_SCREEN, LICENCE_TVS_SCREEN } from './seats';

/**
 * The link screen's state (RELAY step 73b2a) over a fake pair worker, a fake licence schedule,
 * held timers and a real navigator: the code and its poll, renewal, the join of the code that
 * came, the status each outcome sends, and when the worker ends.
 */

const BASE = 'http://api.test:3100';
const LABLO = '0123456789ABCDEFGHJKMNPQRS';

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

function code(text: string): PairCode {
  return { code: text, exp: 1, link: `${BASE}/p#c=${text}&k=KEY&p=link`, typed: 'api.test:3100/p', qr: { size: 21, version: 1, level: 'M', mask: 0, rows: ['1'.repeat(21)] } };
}

/** One pair worker: each call held until the test answers it. */
class FakeSession implements PairSession {
  readonly opens: Array<{ base: string; purpose: PairPurpose | undefined; answer: Held<PairOpenResult> }> = [];
  readonly polls: Array<Held<PairPollResult>> = [];
  readonly statuses: Array<{ status: PairStatus; answer: Held<PairStatusResult> }> = [];
  closed = 0;

  open(base: string, purpose?: PairPurpose): Promise<PairOpenResult> {
    const answer = held<PairOpenResult>();
    this.opens.push({ base, purpose, answer });
    return answer.promise;
  }
  poll(): Promise<PairPollResult> {
    const answer = held<PairPollResult>();
    this.polls.push(answer);
    return answer.promise;
  }
  file(): Promise<PairFileFeedResult> {
    return Promise.reject(new Error('a link has no file'));
  }
  status(status: PairStatus): Promise<PairStatusResult> {
    const answer = held<PairStatusResult>();
    this.statuses.push({ status, answer });
    return answer.promise;
  }
  close(): void {
    this.closed += 1;
  }
  async gives(text: string): Promise<void> {
    this.opens[this.opens.length - 1]!.answer.resolve({ ok: true, code: code(text) });
    await flush();
  }
  async polled(result: PairPollResult): Promise<void> {
    this.polls[this.polls.length - 1]!.resolve(result);
    await flush();
  }
  async statusAnswer(result: PairStatusResult, index = this.statuses.length - 1): Promise<void> {
    this.statuses[index]!.answer.resolve(result);
    await flush();
  }
}

interface Timer {
  readonly run: () => void;
  readonly ms: number;
  cleared: boolean;
}

function view(seats: number): LicenceView {
  return { state: 'trial', ends: null, reason: null, seats, household: false, ahead: 0 };
}

function result(failure: LicenceResult['failure']): LicenceResult {
  return { failure, household: failure === null } as LicenceResult;
}

function setup(options: { failSession?: boolean; seats?: number } = {}) {
  const sessions: FakeSession[] = [];
  const timers: Timer[] = [];
  const runs: Array<{ create: LicenceAsk | undefined; answer: Held<LicenceResult | null> }> = [];
  const typed = vi.fn();
  const seen: string[] = [];
  const joined = vi.fn();
  let lifecycle: ((event: LifecycleEvent) => void) | null = null;
  let unsubscribed = 0;
  const nav = createNavigator({ root: { id: 'home', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 1 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  const licenceView = signal<LicenceView | null>(view(options.seats ?? 0));
  const link = createLink({
    nav,
    licence: {
      view: licenceView,
      checkNow: (create) => {
        const answer = held<LicenceResult | null>();
        runs.push({ create, answer });
        return answer.promise;
      },
    },
    host: {
      info: () => Promise.resolve({ platform: 'tizen', model: 'UA32T5300AUXEG' }),
      base: BASE,
      pairing: () => {
        if (options.failSession === true) throw new Error('no worker');
        const session = new FakeSession();
        sessions.push(session);
        return session;
      },
    },
    lifecycle: (listener) => {
      lifecycle = listener;
      return () => {
        unsubscribed += 1;
        lifecycle = null;
      };
    },
    timers: {
      set: (run, ms) => {
        const timer: Timer = { run, ms, cleared: false };
        timers.push(timer);
        return timer;
      },
      clear: (handle) => {
        (handle as Timer).cleared = true;
      },
    },
    type: typed,
    see: (one) => seen.push(one),
    joined,
  });
  const live = () => timers.filter((t) => !t.cleared);
  return {
    link,
    nav,
    sessions,
    timers,
    runs,
    typed,
    seen,
    joined,
    licenceView,
    unsubscribed: () => unsubscribed,
    lifecycle: (event: LifecycleEvent) => lifecycle?.(event),
    hasLifecycle: () => lifecycle !== null,
    kind: () => link.view.value.kind,
    /** The one timer waiting (the poll's), run and taken. */
    async tick(ms = PAIR_POLL_MS): Promise<void> {
      const waiting = live();
      expect(waiting.map((t) => t.ms)).toEqual([ms]);
      waiting[0]!.cleared = true;
      waiting[0]!.run();
      await flush();
    },
    /** Opens the screen and answers its first code. */
    async opened(text = 'AAAA1111'): Promise<FakeSession> {
      link.open();
      await flush();
      const session = sessions[sessions.length - 1]!;
      await session.gives(text);
      return session;
    },
    /** Up to the join: a code shown, polled, the Lablo code come. */
    async came(): Promise<FakeSession> {
      const session = await this.opened();
      await this.tick();
      await session.polled({ state: 'code', code: LABLO });
      return session;
    },
    /** Answers the join's run. */
    async joinAnswer(answer: LicenceResult | null): Promise<void> {
      runs[runs.length - 1]!.answer.resolve(answer);
      await flush();
    },
    live,
    /** OK on the `index`th button. */
    select(index: number) {
      nav.top.focus('actions', index);
      nav.handle('OK');
    },
  };
}

describe('the link screen’s buttons and statuses', () => {
  it('gives each view its buttons', () => {
    const c: LinkView = { kind: 'code', code: code('AAAA1111'), trouble: false, note: null };
    expect(linkActions({ kind: 'opening', note: null })).toEqual(['type', 'close']);
    expect(linkActions(c)).toEqual(['type', 'close']);
    // T11: a plain "Close" last on every view.
    expect(linkActions({ kind: 'unavailable', failure: 'rate' })).toEqual(['retry', 'type', 'close']);
    expect(linkActions({ kind: 'ended' })).toEqual(['new-code', 'type', 'close']);
    expect(linkActions({ kind: 'joining' })).toEqual(['close']);
    expect(linkActions({ kind: 'failed', notice: 'full' })).toEqual(['see', 'new-code', 'close']);
    for (const notice of ['unknown', 'elsewhere', 'failed'] as const) expect(linkActions({ kind: 'failed', notice })).toEqual(['new-code', 'type', 'close']);
  });

  it('"Close" on an ended code leaves as Back does: no timer, the worker and listeners end (T11)', async () => {
    const t = setup();
    const s = await t.opened();
    for (let i = 1; i < PAIR_CODES; i += 1) {
      await t.tick();
      await s.polled({ state: 'ended' });
      await s.gives(`BBBB000${i}`);
    }
    await t.tick();
    await s.polled({ state: 'ended' });
    expect([t.kind(), t.nav.top.zone('actions')]).toMatchObject(['ended', { count: 3 }]);
    t.select(2);
    await flush();
    expect([t.nav.top.id, s.closed, t.unsubscribed(), t.live()]).toEqual(['home', 1, 1, []]);
    t.lifecycle('visible');
    await flush();
    expect([t.live(), s.opens.length]).toEqual([[], PAIR_CODES]);
    expect(t.typed).not.toHaveBeenCalled();
  });

  it('"Close" after a failed join leaves; the worker ends after its status (T11)', async () => {
    const t = setup();
    const s = await t.came();
    await t.joinAnswer(result('conflict'));
    expect([t.link.view.value, t.nav.top.zone('actions')]).toMatchObject([{ kind: 'failed', notice: 'full' }, { count: 3 }]);
    t.select(2);
    await flush();
    expect([t.nav.top.id, s.closed, t.seen]).toEqual(['home', 0, []]);
    await s.statusAnswer({ ok: true });
    expect(s.closed).toBe(1);
  });

  it('sends a status for each join’s answer', () => {
    expect([null, 'unknown', 'full', 'elsewhere', 'failed'].map((notice) => linkStatus(notice as never))).toEqual(['joined', 'unknown_code', 'full', 'elsewhere', 'join_failed']);
  });
});

describe('the link screen’s code', () => {
  it('pushes its screen and asks a link’s code on the API’s base, then polls every PAIR_POLL_MS', async () => {
    const t = setup();
    t.link.open();
    expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
    expect(t.kind()).toBe('opening');
    await flush();
    const s = t.sessions[0]!;
    expect(s.opens.map((o) => [o.base, o.purpose])).toEqual([[BASE, 'link']]);
    await s.gives('AAAA1111');
    expect(t.link.view.value).toEqual({ kind: 'code', code: code('AAAA1111'), trouble: false, note: null });
    await t.tick();
    expect(s.polls).toHaveLength(1);
    await s.polled({ state: 'waiting' });
    await t.tick();
    expect(s.polls).toHaveLength(2);
  });

  it('says "still trying" after a failed poll until one answers, and waits as Retry-After says', async () => {
    const t = setup();
    const s = await t.opened();
    await t.tick();
    await s.polled({ state: 'failed', failure: 'network' });
    expect(t.link.view.value).toMatchObject({ kind: 'code', trouble: true });
    await t.tick();
    await s.polled({ state: 'wait', retryMs: 7000 });
    expect(t.link.view.value).toMatchObject({ kind: 'code', trouble: true });
    await t.tick(7000);
    await s.polled({ state: 'waiting' });
    expect(t.link.view.value).toMatchObject({ kind: 'code', trouble: false });
  });

  it('renews an ended code until PAIR_CODES ended unused, then waits for "Show a new code"', async () => {
    const t = setup();
    const s = await t.opened();
    for (let i = 1; i < PAIR_CODES; i += 1) {
      await t.tick();
      await s.polled({ state: 'ended' });
      expect(t.kind()).toBe('opening');
      await s.gives(`BBBB000${i}`);
    }
    await t.tick();
    await s.polled({ state: 'ended' });
    expect(t.kind()).toBe('ended');
    expect(t.live()).toEqual([]);
    t.select(0);
    await flush();
    expect(s.opens).toHaveLength(PAIR_CODES + 1);
    await s.gives('CCCC0000');
    expect(t.link.view.value).toMatchObject({ kind: 'code', note: null });
    // "Show a new code" counts again from none: the next code that ends is renewed.
    await t.tick();
    await s.polled({ state: 'ended' });
    expect(t.kind()).toBe('opening');
  });

  it('a payload resets the count of codes that ended unused', async () => {
    const t = setup();
    const s = await t.opened();
    for (let i = 1; i < PAIR_CODES; i += 1) {
      await t.tick();
      await s.polled({ state: 'ended' });
      await s.gives(`BBBB000${i}`);
    }
    await t.tick();
    await s.polled({ state: 'unreadable' });
    await s.gives('CCCC0000');
    await t.tick();
    await s.polled({ state: 'ended' });
    expect(t.kind()).toBe('opening');
  });

  it('each opening counts its own codes', async () => {
    const t = setup();
    const s = await t.opened();
    for (let i = 1; i <= PAIR_CODES; i += 1) {
      await t.tick();
      await s.polled({ state: 'ended' });
      if (i < PAIR_CODES) await s.gives(`BBBB000${i}`);
    }
    expect(t.kind()).toBe('ended');
    t.nav.handle('BACK');
    await flush();
    expect(s.closed).toBe(1);
    const again = await t.opened('CCCC0000');
    await t.tick();
    await again.polled({ state: 'ended' });
    expect(t.kind()).toBe('opening');
  });

  it('gives a new code with a note for a payload that is no Lablo code (and for a source), and sends no status', async () => {
    for (const answer of [{ state: 'unreadable' }, { state: 'ready', payload: { v: 1, source: { type: 'm3u', url: 'http://a.test/a.m3u' } } }] as PairPollResult[]) {
      const t = setup();
      const s = await t.opened();
      await t.tick();
      await s.polled(answer);
      expect(t.link.view.value).toEqual({ kind: 'opening', note: 'unreadable' });
      await s.gives('DDDD2222');
      expect(t.link.view.value).toMatchObject({ kind: 'code', note: 'unreadable' });
      expect(s.statuses).toEqual([]);
      expect(t.runs).toEqual([]);
    }
  });

  it('shows "no code" when the server refuses, asks again on "Try again", and opens 73b1’s screen on "Type the Lablo code instead"', async () => {
    const t = setup();
    t.link.open();
    await flush();
    const s = t.sessions[0]!;
    s.opens[0]!.answer.resolve({ ok: false, failure: 'rate', retryMs: 30_000 });
    await flush();
    expect(t.link.view.value).toEqual({ kind: 'unavailable', failure: 'rate' });
    expect(t.live()).toEqual([]);
    t.select(0);
    await flush();
    expect(s.opens).toHaveLength(2);
    expect(t.kind()).toBe('opening');
    s.opens[1]!.answer.resolve({ ok: false, failure: 'network', retryMs: null });
    await flush();
    t.select(1);
    await flush();
    expect(t.nav.top.id).toBe('home');
    expect(t.typed).toHaveBeenCalledTimes(1);
    expect(s.closed).toBe(1);
  });

  it('a worker that won’t start or whose calls reject gives "no code"; the next code starts another', async () => {
    const none = setup({ failSession: true });
    none.link.open();
    await flush();
    expect(none.link.view.value).toEqual({ kind: 'unavailable', failure: 'network' });
    const t = setup();
    t.link.open();
    await flush();
    t.sessions[0]!.opens[0]!.answer.reject(new Error('worker died'));
    await flush();
    expect(t.link.view.value).toEqual({ kind: 'unavailable', failure: 'network' });
    expect(t.sessions[0]!.closed).toBe(1);
    t.select(0);
    await flush();
    expect(t.sessions).toHaveLength(2);
    await t.sessions[1]!.gives('EEEE3333');
    await t.tick();
    t.sessions[1]!.polls[0]!.reject(new Error('worker died'));
    await flush();
    expect(t.link.view.value).toEqual({ kind: 'unavailable', failure: 'network' });
    expect(t.sessions[1]!.closed).toBe(1);
  });

  it('stops the poll while hidden and asks at once when shown; Close ends the worker and the listeners', async () => {
    const t = setup();
    const s = await t.opened();
    expect(t.hasLifecycle()).toBe(true);
    t.lifecycle('hidden');
    expect(t.live()).toEqual([]);
    t.lifecycle('visible');
    await flush();
    expect(s.polls).toHaveLength(1);
    await s.polled({ state: 'waiting' });
    expect(t.live().map((x) => x.ms)).toEqual([PAIR_POLL_MS]);
    t.select(1);
    await flush();
    expect(t.nav.top.id).toBe('home');
    expect(s.closed).toBe(1);
    expect(t.unsubscribed()).toBe(1);
    expect(t.live()).toEqual([]);
    expect(t.typed).not.toHaveBeenCalled();
  });

  it('hidden while a poll runs: its answer sets no timer; shown again while one runs, no second poll', async () => {
    const t = setup();
    const s = await t.opened();
    await t.tick();
    t.lifecycle('hidden');
    await s.polled({ state: 'waiting' });
    expect(t.live()).toEqual([]);
    t.lifecycle('visible');
    await flush();
    expect(s.polls).toHaveLength(2);
    t.lifecycle('hidden');
    t.lifecycle('visible');
    await flush();
    expect(s.polls).toHaveLength(2);
    await s.polled({ state: 'waiting' });
    expect(t.live().map((x) => x.ms)).toEqual([PAIR_POLL_MS]);
  });

  it('drops a poll’s answer that comes after Close: no join, no status', async () => {
    const t = setup();
    const s = await t.opened();
    await t.tick();
    t.select(1);
    await flush();
    expect(t.nav.top.id).toBe('home');
    await s.polled({ state: 'code', code: LABLO });
    expect(t.runs).toEqual([]);
    expect(s.statuses).toEqual([]);
    expect(t.kind()).toBe('code');
  });

  it('opened again over itself (the lock card over the screen): the first worker and listener end, a new one starts', async () => {
    const t = setup();
    const first = await t.opened();
    t.nav.push({ id: 'card', zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 4 }] });
    t.link.open();
    await flush();
    expect(first.closed).toBe(1);
    expect(t.unsubscribed()).toBe(1);
    expect(t.hasLifecycle()).toBe(true);
    expect(t.sessions).toHaveLength(2);
    expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
  });
});

describe('the link screen’s join', () => {
  it('joins the code that came as a TV’s seat; it works: the status `joined`, the page’s line, the screen closes, the worker after the status', async () => {
    const t = setup();
    const s = await t.came();
    expect(t.kind()).toBe('joining');
    expect(linkActions(t.link.view.value)).toEqual(['close']);
    // The zone follows: one button, so RIGHT stays on it.
    t.nav.handle('RIGHT');
    expect(t.nav.snapshot()).toMatchObject({ zone: 'actions', index: 0 });
    expect(t.runs.map((r) => r.create)).toEqual([{ label: 'Samsung UA32T5300AUXEG', code: LABLO }]);
    expect(t.live()).toEqual([]);
    await t.joinAnswer(result(null));
    expect(s.statuses.map((x) => x.status)).toEqual(['joined']);
    expect(t.link.sent.value).toBe('joined');
    expect(t.joined).toHaveBeenCalledTimes(1);
    expect(t.nav.top.id).toBe('home');
    expect(s.closed).toBe(0);
    await s.statusAnswer({ ok: true });
    expect(s.closed).toBe(1);
    // Opened again: no status yet for its payload.
    t.link.open();
    expect(t.link.sent.value).toBeNull();
  });

  it('a join that works pops only its own screen', async () => {
    const t = setup();
    await t.came();
    t.nav.push({ id: 'over', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 1 }] });
    await t.joinAnswer(result(null));
    expect(t.joined).toHaveBeenCalledTimes(1);
    expect(t.nav.top.id).toBe('over');
  });

  it('Back from a failed join: the worker ends after its status, not before', async () => {
    const t = setup();
    const s = await t.came();
    await t.joinAnswer(result('unknown'));
    expect(t.kind()).toBe('failed');
    t.nav.handle('BACK');
    await flush();
    expect(t.nav.top.id).toBe('home');
    expect(s.closed).toBe(0);
    await s.statusAnswer({ ok: true });
    expect(s.closed).toBe(1);
  });

  it('tries a status up to STATUS_TRIES times, 2 s then 4 s apart, then ends the worker', async () => {
    const t = setup();
    const s = await t.came();
    await t.joinAnswer(result(null));
    for (let i = 1; i < STATUS_TRIES; i += 1) {
      await s.statusAnswer({ ok: false, failure: 'network' });
      expect(s.closed).toBe(0);
      await t.tick(PAIR_POLL_MS * i);
      expect(s.statuses).toHaveLength(i + 1);
    }
    await s.statusAnswer({ ok: false, failure: 'network' });
    expect(s.statuses.map((x) => x.status)).toEqual(Array(STATUS_TRIES).fill('joined'));
    expect(s.closed).toBe(1);
    expect(t.live()).toEqual([]);
  });

  it.each<[string, LicenceResult | null, number, string, PairStatus]>([
    ['no TVs use the code', result('unknown'), 0, 'unknown', 'unknown_code'],
    ['this TV is on another code', result('conflict'), 2, 'elsewhere', 'elsewhere'],
    ['the run gave no answer', null, 0, 'failed', 'join_failed'],
    ['the network', result('network'), 0, 'failed', 'join_failed'],
  ])('%s: the notice, its status, and "Show a new code" or "Type the Lablo code instead"', async (_, answer, seats, notice, status) => {
    const t = setup({ seats });
    const s = await t.came();
    await t.joinAnswer(answer);
    expect(t.link.view.value).toEqual({ kind: 'failed', notice });
    expect(s.statuses.map((x) => x.status)).toEqual([status]);
    expect(t.joined).not.toHaveBeenCalled();
    expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
    expect(t.nav.snapshot()).toMatchObject({ zone: 'actions', index: 0 });
    // The status went on the worker the screen keeps: a new code reuses it.
    t.select(0);
    await flush();
    expect(s.opens).toHaveLength(2);
    expect(s.opens[1]!.purpose).toBe('link');
    expect(t.kind()).toBe('opening');
  });

  it('a full code: "See the TVs" opens the code’s TVs, then "Show a new code"', async () => {
    const t = setup();
    const s = await t.came();
    await t.joinAnswer(result('conflict'));
    expect(t.link.view.value).toEqual({ kind: 'failed', notice: 'full' });
    expect(s.statuses.map((x) => x.status)).toEqual(['full']);
    t.select(0);
    expect(t.seen).toEqual([LABLO]);
    t.select(1);
    await flush();
    expect(s.opens).toHaveLength(2);
    // The focus moves to the new view's first button.
    expect(t.nav.snapshot()).toMatchObject({ zone: 'actions', index: 0 });
    // A new code forgets the one that came.
    await s.gives('FFFF4444');
    expect(linkActions(t.link.view.value)).toEqual(['type', 'close']);
  });

  it('a run that rejects is `join_failed`', async () => {
    const t = setup();
    const s = await t.came();
    t.runs[0]!.answer.reject(new Error('worker died'));
    await flush();
    expect(t.link.view.value).toEqual({ kind: 'failed', notice: 'failed' });
    expect(s.statuses.map((x) => x.status)).toEqual(['join_failed']);
  });

  it('closed while joining: the join goes on; its status still goes, and the worker ends after it', async () => {
    const t = setup();
    const s = await t.came();
    t.select(0);
    await flush();
    expect(t.nav.top.id).toBe('home');
    expect(s.closed).toBe(0);
    await t.joinAnswer(result(null));
    expect(t.joined).toHaveBeenCalledTimes(1);
    expect(s.statuses.map((x) => x.status)).toEqual(['joined']);
    expect(t.nav.top.id).toBe('home');
    expect(s.closed).toBe(0);
    await s.statusAnswer({ ok: true });
    expect(s.closed).toBe(1);
  });

  it('closed while joining and the join fails: the status goes, no view, the worker ends after it', async () => {
    const t = setup();
    const s = await t.came();
    t.nav.handle('BACK');
    await flush();
    await t.joinAnswer(result('unknown'));
    expect(s.statuses.map((x) => x.status)).toEqual(['unknown_code']);
    expect(t.kind()).toBe('joining');
    await s.statusAnswer({ ok: true });
    expect(s.closed).toBe(1);
  });

  it('opened again while a join runs: a new worker for the new screen; the first ends after its status', async () => {
    const t = setup();
    const first = await t.came();
    t.nav.handle('BACK');
    await flush();
    t.link.open();
    await flush();
    expect(t.sessions).toHaveLength(2);
    const second = t.sessions[1]!;
    await second.gives('GGGG5555');
    await t.joinAnswer(result(null));
    expect(first.statuses.map((x) => x.status)).toEqual(['joined']);
    // The new screen stays: its code shows.
    expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
    expect(t.link.view.value).toMatchObject({ kind: 'code' });
    await first.statusAnswer({ ok: true });
    expect(first.closed).toBe(1);
    expect(second.closed).toBe(0);
  });
});

describe('the link screen from the Licence page', () => {
  function pageSetup(pairs: boolean) {
    const nav = createNavigator({ root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const sessions: FakeSession[] = [];
    const runs: Array<Held<LicenceResult | null>> = [];
    const lists: Array<string | null> = [];
    const asked: Array<() => void> = [];
    const host: HouseholdHost = {
      code: () => Promise.resolve(null),
      info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
      // A parental PIN set: a code sent from a phone opens its list without it (step 78y1).
      hasPin: () => Promise.resolve(true),
      ask: (done) => {
        asked.push(done);
      },
      seats: (named) => {
        lists.push(named);
        return new Promise<LicenceSeatsResult>(() => undefined);
      },
      remove: () => new Promise<LicenceSeatsResult>(() => undefined),
      ...(pairs
        ? {
            base: BASE,
            pairing: () => {
              const session = new FakeSession();
              sessions.push(session);
              return session;
            },
          }
        : {}),
    };
    const licence = {
      view: signal<LicenceView | null>(view(0)),
      checkNow: () => {
        const answer = held<LicenceResult | null>();
        runs.push(answer);
        return answer.promise;
      },
    };
    const page = createLicencePage({ nav, licence, household: host, editor: { open: () => true } });
    page.open();
    // The page's buttons with no seat and no code: make, join, check, close (step 96k2).
    nav.top.focus('actions', licenceActions(licence.view.peek(), true, page.buy !== null).indexOf('join'));
    nav.handle('OK');
    return { nav, page, sessions, runs, lists, asked };
  }

  it('"I have a Lablo code" opens it on the API’s base; "Type the Lablo code instead" closes it for 73b1’s screen', async () => {
    const t = pageSetup(true);
    expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
    expect(t.page.link).not.toBeNull();
    await flush();
    expect(t.sessions[0]!.opens.map((o) => [o.base, o.purpose])).toEqual([[BASE, 'link']]);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_JOIN_SCREEN);
    expect(t.sessions[0]!.closed).toBe(1);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('a full code’s "See the TVs" lists that code’s TVs; a join that works closes it and sets the page’s line', async () => {
    vi.useFakeTimers();
    try {
      const t = pageSetup(true);
      await flush();
      const s = t.sessions[0]!;
      await s.gives('HHHH6666');
      vi.advanceTimersByTime(PAIR_POLL_MS);
      await s.polled({ state: 'code', code: LABLO });
      t.runs[0]!.resolve(result('conflict'));
      await flush();
      expect(t.page.link!.view.value).toEqual({ kind: 'failed', notice: 'full' });
      t.nav.top.focus('actions', 0);
      t.nav.handle('OK');
      // At once, with the PIN set: the code that came brings its own right (step 78y1).
      expect([t.nav.top.id, t.asked.length]).toEqual([LICENCE_TVS_SCREEN, 0]);
      expect(t.lists).toEqual([LABLO]);
      t.nav.handle('BACK');
      expect(t.nav.top.id).toBe(LICENCE_LINK_SCREEN);
      t.nav.top.focus('actions', 1);
      t.nav.handle('OK');
      await flush();
      await s.gives('JJJJ7777');
      vi.advanceTimersByTime(PAIR_POLL_MS);
      await s.polled({ state: 'code', code: LABLO });
      t.runs[1]!.resolve(result(null));
      await flush();
      expect(t.nav.top.id).toBe(LICENCE_SCREEN);
      expect(t.page.making.value).toBe('joined');
    } finally {
      vi.useRealTimers();
    }
  });

  it('without a host that pairs, "I have a Lablo code" opens 73b1’s screen', () => {
    const t = pageSetup(false);
    expect(t.page.link).toBeNull();
    expect(t.nav.top.id).toBe(LICENCE_JOIN_SCREEN);
  });
});
