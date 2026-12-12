import type { Timers } from '../live/live-state';

/**
 * How long the TV's `online` must hold before it counts as the network's return (RELAY step 42a).
 * At a Wi-Fi cut Tizen 6.5 fired `offline`, `online`, `offline` within one second (the 55" Samsung,
 * 2026-12-12), so a return is an `online` that no `offline` follows for this long.
 */
export const NETWORK_HOLD_MS = 1500;

/** The window, as far as the network's events go (tests give an `EventTarget`). */
export type NetworkEvents = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * The network's returns (RELAY step 42a): `listener` is called once each time the window's
 * `online` event has held for `holdMs` with `online()` still true at its end (the app gives
 * `navigator.onLine`). An `offline` within the hold cancels it, and a second `online` within it
 * starts it again, so a flap at the cut calls nothing and one return calls once. Returns the
 * unsubscribe, which drops a hold under way.
 */
const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function networkReturns(
  target: NetworkEvents,
  online: () => boolean,
  timers: Timers = defaultTimers,
  holdMs: number = NETWORK_HOLD_MS,
): (listener: () => void) => () => void {
  return (listener) => {
    let held: unknown = null;
    const drop = (): void => {
      if (held === null) return;
      timers.clear(held);
      held = null;
    };
    const onOnline = (): void => {
      drop();
      held = timers.set(() => {
        held = null;
        if (online()) listener();
      }, holdMs);
    };
    target.addEventListener('online', onOnline);
    target.addEventListener('offline', drop);
    return () => {
      drop();
      target.removeEventListener('online', onOnline);
      target.removeEventListener('offline', drop);
    };
  };
}
