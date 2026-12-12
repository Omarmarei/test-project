import { describe, expect, it } from 'vitest';
import type { Timers } from '../live/live-state';
import { NETWORK_HOLD_MS, networkReturns } from './network-return';

/** Timers moved by hand: `advance(ms)` runs what falls due, in order. */
function manualTimers() {
  let now = 0;
  let seq = 0;
  const queue: { id: number; at: number; run: () => void }[] = [];
  const timers: Timers = {
    set: (run, ms) => {
      seq += 1;
      queue.push({ id: seq, at: now + ms, run });
      return seq;
    },
    clear: (handle) => {
      const i = queue.findIndex((t) => t.id === handle);
      if (i !== -1) queue.splice(i, 1);
    },
  };
  return {
    timers,
    pending: () => queue.length,
    advance(ms: number): void {
      const end = now + ms;
      for (;;) {
        queue.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = queue[0];
        if (next === undefined || next.at > end) break;
        queue.shift();
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
}

function setup() {
  const window = new EventTarget();
  let onLine = false;
  const clock = manualTimers();
  const subscribe = networkReturns(window, () => onLine, clock.timers);
  let returns = 0;
  const stop = subscribe(() => {
    returns += 1;
  });
  const fire = (type: 'online' | 'offline'): void => {
    onLine = type === 'online';
    window.dispatchEvent(new Event(type));
  };
  /** An event alone, `navigator.onLine` left as it was (a TV whose flag lags behind its events). */
  const dispatch = (type: 'online' | 'offline'): void => {
    window.dispatchEvent(new Event(type));
  };
  return { clock, fire, dispatch, stop, returns: () => returns, setOnLine: (value: boolean) => (onLine = value) };
}

describe("the network's return (RELAY step 42a)", () => {
  it('calls once when `online` has held for the hold, not before', () => {
    const t = setup();
    t.fire('offline');
    t.fire('online');
    t.clock.advance(NETWORK_HOLD_MS - 1);
    expect(t.returns()).toBe(0);
    t.clock.advance(1);
    expect(t.returns()).toBe(1);
    // Nothing more while it stays online.
    t.clock.advance(60_000);
    expect(t.returns()).toBe(1);
    expect(t.clock.pending()).toBe(0);
  });

  it("calls nothing for a flap at the cut (offline, online, offline in one second, as on Tizen 6.5)", () => {
    const t = setup();
    t.fire('offline');
    t.clock.advance(200);
    t.fire('online');
    t.clock.advance(300);
    t.fire('offline');
    t.clock.advance(60_000);
    expect(t.returns()).toBe(0);
    expect(t.clock.pending()).toBe(0);
  });

  it('counts an `offline` event even when `navigator.onLine` lags behind it', () => {
    const t = setup();
    t.fire('online');
    t.clock.advance(500);
    t.dispatch('offline');
    t.clock.advance(60_000);
    expect(t.returns()).toBe(0);
    expect(t.clock.pending()).toBe(0);
  });

  it('calls again for a second return, and once for two `online`s in one hold', () => {
    const t = setup();
    t.fire('online');
    t.clock.advance(NETWORK_HOLD_MS);
    expect(t.returns()).toBe(1);
    t.fire('offline');
    t.clock.advance(5_000);
    t.fire('online');
    t.clock.advance(700);
    // A second `online` within the hold starts it again: one call, a hold after the last.
    t.fire('online');
    t.clock.advance(NETWORK_HOLD_MS - 1);
    expect(t.returns()).toBe(1);
    t.clock.advance(1);
    expect(t.returns()).toBe(2);
  });

  it("calls nothing when the TV says it is offline again at the hold's end without an `offline` event", () => {
    const t = setup();
    t.fire('online');
    t.setOnLine(false);
    t.clock.advance(NETWORK_HOLD_MS);
    expect(t.returns()).toBe(0);
  });

  it('stops listening, and drops a hold under way, when unsubscribed', () => {
    const t = setup();
    t.fire('online');
    t.stop();
    expect(t.clock.pending()).toBe(0);
    t.clock.advance(NETWORK_HOLD_MS);
    t.fire('offline');
    t.fire('online');
    t.clock.advance(NETWORK_HOLD_MS);
    expect(t.returns()).toBe(0);
  });
});
