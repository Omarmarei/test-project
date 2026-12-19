/** How long a finger stays down for a long press, in ms (Android's own long press). */
export const LONG_PRESS_MS = 500;
/** How far the finger may move, in CSS px each way, and still be a press rather than a scroll. */
export const LONG_PRESS_SLOP = 10;

/** One list's long presses: its rows' pointer events in, `fire(index)` out. */
export interface LongPress {
  /** A finger (or the mouse's main button) down on row `index`. */
  down(index: number, x: number, y: number): void;
  /** It moved: past `LONG_PRESS_SLOP` it is a scroll, and no press. */
  move(x: number, y: number): void;
  /** It lifted or left, the list scrolled, or the list is gone: no press. */
  cancel(): void;
  /**
   * The browser's context menu on row `index` (Android's WebView sends one for its own long
   * press; a mouse's other button): it is the long press, unless the timer fired it already.
   */
  contextMenu(index: number): void;
  /** A click: true when it ends a long press, so the tap must not also select the row. */
  swallowClick(): boolean;
}

/**
 * Long presses for a touch list (RELAY step 102e2): `fire` once the finger has stayed down
 * `LONG_PRESS_MS` within `LONG_PRESS_SLOP` px. The click the lift then sends is swallowed.
 */
export function createLongPress(fire: (index: number) => void, delay = LONG_PRESS_MS): LongPress {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start = { x: 0, y: 0 };
  let fired = false;
  const stop = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const go = (index: number): void => {
    stop();
    fired = true;
    fire(index);
  };
  return {
    down(index, x, y) {
      stop();
      fired = false;
      start = { x, y };
      timer = setTimeout(() => {
        timer = undefined;
        go(index);
      }, delay);
    },
    move(x, y) {
      if (timer !== undefined && (Math.abs(x - start.x) > LONG_PRESS_SLOP || Math.abs(y - start.y) > LONG_PRESS_SLOP)) stop();
    },
    cancel: stop,
    contextMenu(index) {
      if (!fired) go(index);
    },
    swallowClick() {
      const was = fired;
      fired = false;
      return was;
    },
  };
}
