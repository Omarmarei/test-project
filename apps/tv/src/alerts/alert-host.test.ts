import { signal } from '@preact/signals';
import type { Intent, KeyLike } from '@lablo/platform-api';
import { describe, expect, it, vi } from 'vitest';
import type { AlertSpec } from './alert-host';
import { ALERT_PRIORITY, ALERT_ZONE, MAX_ACTIONS, RESERVED_ANSWERS, createAlertHost } from './alert-host';

/**
 * The alert host (RELAY step 62a): a card over any screen, with a queue by priority. It takes
 * every key while one shows, OK answers the focused button and BACK the last one, the gate goes
 * first, and an alert can end by its time, by its feature, or by a newer one with its id.
 */

interface Listener {
  readonly type: string;
  readonly fn: (event: Event) => void;
  readonly capture: boolean;
  readonly passive: boolean | undefined;
}

/** The window's listeners as added, with their options. */
class FakeTarget {
  readonly listeners: Listener[] = [];
  addEventListener(type: string, fn: (event: Event) => void, options?: AddEventListenerOptions | boolean): void {
    const opts = typeof options === 'object' ? options : { capture: options === true };
    this.listeners.push({ type, fn, capture: opts.capture === true, passive: opts.passive });
  }
  removeEventListener(type: string, fn: (event: Event) => void, options?: EventListenerOptions | boolean): void {
    const capture = typeof options === 'object' ? options.capture === true : options === true;
    const at = this.listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
    if (at !== -1) this.listeners.splice(at, 1);
  }
  of(type: string): Listener[] {
    return this.listeners.filter((l) => l.type === type);
  }
  fire(type: string, event: object): void {
    for (const l of this.of(type)) l.fn(event as Event);
  }
}

/** Timers on a clock the test moves. */
class FakeTimers {
  now = 1_000_000;
  private next = 1;
  private readonly pending = new Map<number, { at: number; run: () => void }>();
  set = (run: () => void, ms: number): unknown => {
    const id = this.next++;
    this.pending.set(id, { at: this.now + ms, run });
    return id;
  };
  clear = (handle: unknown): void => {
    this.pending.delete(handle as number);
  };
  get count(): number {
    return this.pending.size;
  }
  advance(ms: number): void {
    const end = this.now + ms;
    for (let runs = 0; ; runs++) {
      // A timer that sets itself again for now forever is a bug: fail rather than hang.
      if (runs > 1_000) throw new Error('A timer keeps running at the same time');
      let first: [number, { at: number; run: () => void }] | null = null;
      for (const entry of this.pending) if (entry[1].at <= end && (first === null || entry[1].at < first[1].at)) first = entry;
      if (first === null) break;
      this.pending.delete(first[0]);
      this.now = first[1].at;
      first[1].run();
    }
    this.now = end;
  }
}

interface FakeEvent {
  readonly intent: Intent | null;
  readonly stopImmediatePropagation: ReturnType<typeof vi.fn>;
  readonly preventDefault: ReturnType<typeof vi.fn>;
}

function key(intent: Intent | null): FakeEvent {
  return { intent, stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() };
}

const WORDS = { title: 'Title', message: 'Message', labels: ['One', 'Two', 'Three'] };

/** An alert with `actions` (default: Watch, Dismiss) and words that don't matter here. */
function alert(id: string, fields: Partial<AlertSpec> = {}): AlertSpec {
  return { id, actions: ['watch', 'dismiss'], text: () => WORDS, ...fields };
}

function setup(options: { release?: boolean; activity?: boolean } = {}) {
  const target = new FakeTarget();
  const timers = new FakeTimers();
  const blocked = signal(false);
  const pointers: ((visible: boolean) => void)[] = [];
  const unsubscribed = vi.fn();
  const platform = {
    keyToIntent: (event: KeyLike) => (event as { readonly intent?: Intent | null }).intent ?? null,
    onPointer: vi.fn((listener: (visible: boolean) => void) => {
      pointers.push(listener);
      return () => {
        unsubscribed();
        const at = pointers.indexOf(listener);
        if (at !== -1) pointers.splice(at, 1);
      };
    }),
  };
  const released = vi.fn();
  const activity = vi.fn();
  const host = createAlertHost({
    platform,
    target: target as unknown as EventTarget,
    blocked,
    timers,
    clock: () => timers.now,
    ...(options.release === false ? {} : { release: released }),
    ...(options.activity === false ? {} : { activity }),
  });
  const press = (intent: Intent | null): FakeEvent => {
    const event = key(intent);
    target.fire('keydown', event);
    return event;
  };
  /** The answers so far, by alert id. */
  const answers: Record<string, string> = {};
  const show = (spec: AlertSpec) => {
    const handle = host.show(spec);
    void handle.answer.then((answer) => {
      answers[spec.id] = answer;
    });
    return handle;
  };
  return { target, timers, blocked, pointers, unsubscribed, platform, released, activity, host, press, show, answers };
}

/** Lets the answers' promises settle. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const shownId = (host: ReturnType<typeof setup>['host']): string | null => host.shown.value?.id ?? null;

describe('createAlertHost', () => {
  it('shows nothing and takes no key before it starts; then the head of the queue shows', () => {
    const { host, target, show, released } = setup();
    show(alert('a'));
    expect(host.shown.value).toBeNull();
    expect(target.listeners).toEqual([]);
    expect(released).not.toHaveBeenCalled();
    host.start();
    expect(shownId(host)).toBe('a');
    expect(target.of('keydown')).toHaveLength(1);
    expect(released).toHaveBeenCalledTimes(1);
    // Only the first start counts.
    host.start();
    expect(target.of('keydown')).toHaveLength(1);
  });

  it('takes every key while an alert shows: the first button focused, the pointer on its buttons', () => {
    const { host, target, pointers, press, show, activity, answers } = setup();
    host.start();
    show(alert('a'));
    // A capture listener on the window: the app's own (bubbling) remote listener hears nothing.
    expect(target.of('keydown').map((l) => l.capture)).toEqual([true]);
    expect(target.of('wheel').map((l) => [l.capture, l.passive])).toEqual([[true, false]]);
    expect(pointers).toHaveLength(1);
    expect(host.binding.nav.snapshot()).toMatchObject({ screen: 'alert', zone: ALERT_ZONE, index: 0 });

    // A key the remote maps goes no further and counts as the viewer's; one it doesn't map is only stopped.
    const down = press('DOWN');
    expect(down.stopImmediatePropagation).toHaveBeenCalledTimes(1);
    expect(down.preventDefault).toHaveBeenCalledTimes(1);
    expect(activity).toHaveBeenCalledTimes(1);
    const other = press(null);
    expect(other.stopImmediatePropagation).toHaveBeenCalledTimes(1);
    expect(other.preventDefault).not.toHaveBeenCalled();
    expect(activity).toHaveBeenCalledTimes(1);
    const wheel = key(null);
    target.fire('wheel', wheel);
    expect(wheel.stopImmediatePropagation).toHaveBeenCalledTimes(1);
    expect(wheel.preventDefault).toHaveBeenCalledTimes(1);

    // Up, down, the channel keys, the colour and media keys move nothing and answer nothing.
    for (const intent of ['UP', 'DOWN', 'CH_UP', 'CH_DOWN', 'INFO', 'RED', 'PLAY_PAUSE', 'GUIDE', 'PREV_CH'] as Intent[]) press(intent);
    expect(host.binding.nav.snapshot()).toMatchObject({ screen: 'alert', index: 0 });
    expect(shownId(host)).toBe('a');
    expect(answers).toEqual({});

    // The pointer: the system's events, and a move on the page.
    pointers[0]!(true);
    expect(host.binding.nav.snapshot().pointer).toBe(true);
    pointers[0]!(false);
    expect(host.binding.nav.snapshot().pointer).toBe(false);
    target.fire('mousemove', { screenX: 10, screenY: 20 });
    expect(host.binding.nav.snapshot().pointer).toBe(true);
  });

  it('moves between its buttons; OK answers the focused one and the keys go back', async () => {
    const { host, target, pointers, unsubscribed, press, show, answers } = setup();
    host.start();
    show(alert('a', { actions: ['watch', 'later', 'dismiss'] }));
    press('RIGHT');
    expect(host.binding.nav.snapshot().index).toBe(1);
    press('RIGHT');
    press('RIGHT');
    expect(host.binding.nav.snapshot().index).toBe(2);
    press('LEFT');
    expect(host.binding.nav.snapshot().index).toBe(1);
    press('OK');
    expect(host.shown.value).toBeNull();
    await settle();
    expect(answers).toEqual({ a: 'later' });
    expect(target.listeners).toEqual([]);
    expect(pointers).toHaveLength(0);
    expect(unsubscribed).toHaveBeenCalledTimes(1);
    expect(host.binding.nav.snapshot().screen).toBe('none');
    // A key now is the app's.
    expect(press('OK').stopImmediatePropagation).not.toHaveBeenCalled();
  });

  it('mirrors the arrows in Arabic: LEFT goes to the next button', () => {
    const { host, press, show } = setup();
    host.start();
    show(alert('a'));
    host.binding.nav.setDir('rtl');
    press('LEFT');
    expect(host.binding.nav.snapshot().index).toBe(1);
    press('RIGHT');
    expect(host.binding.nav.snapshot().index).toBe(0);
  });

  it('answers the last button on BACK, from any button; a lone button is its own way out', async () => {
    const { host, press, show, answers } = setup();
    host.start();
    show(alert('a', { actions: ['watch', 'later', 'dismiss'] }));
    show(alert('b', { actions: ['ok'] }));
    press('BACK');
    expect(shownId(host)).toBe('b');
    press('BACK');
    await settle();
    expect(answers).toEqual({ a: 'dismiss', b: 'ok' });
  });

  it('answers a pointer click on a button', async () => {
    const { host, show, answers, pointers } = setup();
    host.start();
    show(alert('a'));
    pointers[0]!(true);
    expect(host.binding.nav.top.click(ALERT_ZONE, 1)).toBe(true);
    await settle();
    expect(answers).toEqual({ a: 'dismiss' });
  });

  it('shows the highest priority first, then the oldest; a higher one takes the screen at once', async () => {
    const { host, press, show, answers } = setup();
    host.start();
    show(alert('normal-1'));
    show(alert('low', { priority: ALERT_PRIORITY.low }));
    show(alert('normal-2', { priority: ALERT_PRIORITY.normal }));
    expect(shownId(host)).toBe('normal-1');
    press('RIGHT');
    expect(host.binding.nav.snapshot().index).toBe(1);
    // A higher one: on show at once, its first button focused; the one it covered waits, unanswered.
    show(alert('high', { priority: ALERT_PRIORITY.high }));
    expect(shownId(host)).toBe('high');
    expect(host.binding.nav.snapshot().index).toBe(0);
    expect(host.queued.value.map((spec) => spec.id)).toEqual(['high', 'normal-1', 'normal-2', 'low']);
    press('OK');
    // The covered one again, from its first button.
    expect(shownId(host)).toBe('normal-1');
    expect(host.binding.nav.snapshot().index).toBe(0);
    press('OK');
    expect(shownId(host)).toBe('normal-2');
    press('BACK');
    expect(shownId(host)).toBe('low');
    press('OK');
    await settle();
    expect(answers).toEqual({ high: 'watch', 'normal-1': 'watch', 'normal-2': 'dismiss', low: 'watch' });
  });

  it('puts an alert with the id of one queued in its place, and ends the old one as replaced', async () => {
    const { host, show, answers, press } = setup();
    host.start();
    show(alert('a'));
    show(alert('b'));
    show(alert('c'));
    press('RIGHT');
    // The one waiting: replaced in its place (second), with its new words and buttons.
    show(alert('b', { actions: ['ok'] }));
    await settle();
    expect(answers).toEqual({ b: 'replaced' });
    expect(host.queued.value.map((spec) => spec.id)).toEqual(['a', 'b', 'c']);
    expect(host.queued.value[1]!.actions).toEqual(['ok']);
    // The one shown: replaced on the screen, its first button focused.
    expect(host.binding.nav.snapshot().index).toBe(1);
    show(alert('a', { actions: ['yes', 'no'] }));
    expect(shownId(host)).toBe('a');
    expect(host.shown.value!.actions).toEqual(['yes', 'no']);
    expect(host.binding.nav.snapshot().index).toBe(0);
    await settle();
    expect(answers['a']).toBe('replaced');
    press('BACK');
    await settle();
    // The new one's answer goes to the new handle.
    expect(answers['a']).toBe('no');
    // A replacement with a higher priority moves up.
    show(alert('c', { priority: ALERT_PRIORITY.high }));
    expect(shownId(host)).toBe('c');
  });

  it('ends an alert at its time: one waiting without showing, the one shown, and one already past', async () => {
    const { host, timers, show, answers } = setup();
    host.start();
    show(alert('first', { until: timers.now + 60_000 }));
    show(alert('waiting', { until: timers.now + 10_000 }));
    show(alert('last'));
    timers.advance(9_999);
    expect(host.queued.value.map((spec) => spec.id)).toEqual(['first', 'waiting', 'last']);
    timers.advance(1);
    expect(host.queued.value.map((spec) => spec.id)).toEqual(['first', 'last']);
    expect(shownId(host)).toBe('first');
    timers.advance(50_000);
    expect(shownId(host)).toBe('last');
    await settle();
    expect(answers).toEqual({ waiting: 'timeout', first: 'timeout' });
    // No time: no timer.
    expect(timers.count).toBe(0);
    // An alert whose time has passed never shows.
    show(alert('late', { until: timers.now }));
    expect(shownId(host)).toBe('last');
    await settle();
    expect(answers['late']).toBe('timeout');
  });

  it('never takes the keys, even for a moment, for an alert already past its time, nor drops one with its id', async () => {
    const { host, timers, show, target, released, answers } = setup();
    host.start();
    show(alert('late', { until: timers.now }));
    expect(host.shown.value).toBeNull();
    expect(target.listeners).toEqual([]);
    expect(released).not.toHaveBeenCalled();
    await settle();
    expect(answers).toEqual({ late: 'timeout' });
    show(alert('kept'));
    show(alert('kept', { until: timers.now - 1 }));
    await settle();
    expect(shownId(host)).toBe('kept');
    expect(answers['kept']).toBe('timeout');
  });

  it('keeps one timer, for the earliest time, and moves it as alerts come and go', () => {
    const { host, timers, show, press } = setup();
    host.start();
    show(alert('a', { until: timers.now + 30_000 }));
    show(alert('b', { until: timers.now + 10_000 }));
    expect(timers.count).toBe(1);
    const late = show(alert('c', { until: timers.now + 20_000 }));
    expect(timers.count).toBe(1);
    timers.advance(10_000);
    expect(host.queued.value.map((spec) => spec.id)).toEqual(['a', 'c']);
    late.close();
    expect(timers.count).toBe(1);
    press('OK');
    expect(host.queued.value).toEqual([]);
    expect(timers.count).toBe(0);
  });

  it('shows nothing while the gate shows, and gives an alert back its place when it closes', async () => {
    const { host, target, blocked, released, press, show, answers } = setup();
    host.start();
    blocked.value = true;
    show(alert('a'));
    expect(host.shown.value).toBeNull();
    expect(target.listeners).toEqual([]);
    expect(released).not.toHaveBeenCalled();
    blocked.value = false;
    expect(shownId(host)).toBe('a');
    expect(target.of('keydown')).toHaveLength(1);
    expect(released).toHaveBeenCalledTimes(1);
    // The gate opens over an alert: the alert goes back, unanswered, and its keys go.
    press('RIGHT');
    blocked.value = true;
    expect(host.shown.value).toBeNull();
    expect(target.listeners).toEqual([]);
    expect(press('OK').stopImmediatePropagation).not.toHaveBeenCalled();
    await settle();
    expect(answers).toEqual({});
    blocked.value = false;
    expect(shownId(host)).toBe('a');
    expect(host.binding.nav.snapshot().index).toBe(0);
    expect(released).toHaveBeenCalledTimes(2);
  });

  it('ends an alert when its feature closes it, once', async () => {
    const { host, show, answers, press } = setup();
    host.start();
    const a = show(alert('a'));
    const b = show(alert('b'));
    b.close();
    await settle();
    expect(answers).toEqual({ b: 'closed' });
    a.close();
    expect(host.shown.value).toBeNull();
    a.close();
    await settle();
    expect(answers).toEqual({ b: 'closed', a: 'closed' });
    // After its answer, a close changes nothing.
    const c = show(alert('c'));
    press('OK');
    c.close();
    await settle();
    expect(answers['c']).toBe('watch');
    // An old handle never closes a newer alert with its id.
    const d1 = show(alert('d'));
    show(alert('d'));
    d1.close();
    expect(shownId(host)).toBe('d');
  });

  it('refuses an alert with no button, too many, two with one id, or an id kept for an end', () => {
    const { host } = setup();
    expect(() => host.show(alert('a', { actions: [] }))).toThrow();
    expect(() => host.show(alert('a', { actions: ['1', '2', '3', '4'].slice(0, MAX_ACTIONS + 1) }))).toThrow();
    expect(() => host.show(alert('a', { actions: ['ok', 'ok'] }))).toThrow();
    for (const reserved of RESERVED_ANSWERS) expect(() => host.show(alert('a', { actions: ['ok', reserved] }))).toThrow();
    expect(host.queued.value).toEqual([]);
    expect(MAX_ACTIONS).toBe(3);
    expect([...RESERVED_ANSWERS].sort()).toEqual(['closed', 'replaced', 'timeout']);
  });

  it('gives the keys back and ends every alert when disposed', async () => {
    const { host, target, timers, show, answers, blocked } = setup();
    host.start();
    show(alert('a', { until: timers.now + 5_000 }));
    show(alert('b'));
    host.dispose();
    expect(target.listeners).toEqual([]);
    expect(timers.count).toBe(0);
    await settle();
    expect(answers).toEqual({ a: 'closed', b: 'closed' });
    // It follows the gate no more.
    blocked.value = true;
    blocked.value = false;
    expect(target.listeners).toEqual([]);
  });

  it('works without an activity callback', () => {
    const { host, press, show } = setup({ activity: false });
    host.start();
    show(alert('a'));
    expect(() => press('RIGHT')).not.toThrow();
    expect(host.binding.nav.snapshot().index).toBe(1);
  });

  it("blurs the page's focused element by default (a native text field's edit ends)", () => {
    // No document in Node: nothing to do.
    const bare = setup({ release: false });
    bare.host.start();
    expect(() => bare.show(alert('a'))).not.toThrow();
    expect(shownId(bare.host)).toBe('a');
    const blur = vi.fn();
    vi.stubGlobal('document', { activeElement: { blur } });
    try {
      const { host, show, press } = setup({ release: false });
      host.start();
      show(alert('a'));
      expect(blur).toHaveBeenCalledTimes(1);
      // Only when the first one shows: not for the next.
      show(alert('b'));
      press('OK');
      expect(blur).toHaveBeenCalledTimes(1);
      vi.stubGlobal('document', { activeElement: {} });
      const plain = setup({ release: false });
      plain.host.start();
      expect(() => plain.show(alert('a'))).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
