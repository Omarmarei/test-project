import type { ComponentChild, VNode } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { FocusBinding, ItemBinding } from '../focus/binding';
import { useZone } from '../focus/binding';
import type { Screen } from '../focus/navigator';
import { zoneCount } from '../focus/zones';
import type { ListWindow } from '../components/VirtualList';
import type { LongPress } from './long-press';
import { createLongPress } from './long-press';
import { TOUCH_TARGET } from './TouchButton';
import { fitRows, remPx, touchRoot } from './metrics';
import './TouchList.css';

/** Rows drawn above and below the zone's window, so a fling shows drawn rows before the engine moves it. */
export const TOUCH_OVERSCAN = 4;

/**
 * The rows a touch list draws: the zone's `visible` rows from `top`, and `overscan` more on each
 * side, inside `[0, count)`.
 */
export function touchWindow(top: number, count: number, visible: number, overscan = TOUCH_OVERSCAN): ListWindow {
  const n = Math.max(0, Math.floor(count));
  const first = Math.max(0, Math.floor(top));
  return { from: Math.min(n, Math.max(0, first - overscan)), to: Math.min(n, first + Math.max(0, Math.floor(visible)) + overscan) };
}

/**
 * The first row mostly in view after a scroll of `scrollTop` px, in rows of `rowHeight` px. A
 * box seldom holds whole rows: of the top row and the bottom one, the window counts the one
 * more in view, so at the end of the list it holds the last row (the overscan draws both).
 */
export function rowAt(scrollTop: number, rowHeight: number): number {
  if (!(rowHeight > 0) || !(scrollTop > 0)) return 0;
  return Math.round(scrollTop / rowHeight);
}

/** A row's pointer events, fed to the list's long presses. */
function longPressHandlers(presses: LongPress, index: number) {
  const end = (): void => {
    presses.cancel();
  };
  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.button === 0) presses.down(index, event.clientX, event.clientY);
    },
    onPointerMove: (event: PointerEvent) => {
      presses.move(event.clientX, event.clientY);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      presses.contextMenu(index);
    },
  };
}

export interface TouchListProps {
  readonly binding: FocusBinding;
  readonly screen: Screen;
  /** A vertical `list` zone of the screen: its `count` and `visible` rows. */
  readonly zone: string;
  /**
   * Each row's height in `rem` (step 102e3): it grows with the system's font size and "Larger
   * text" (`touchRoot`), and is never under `TOUCH_TARGET` px. The list sets its zone's `visible`
   * to the rows its box holds whole at that height, measured whenever the box or the text changes.
   */
  readonly rowRem: number;
  /** The list's name for screen readers (TalkBack). */
  readonly label: string;
  /**
   * A row's content, inside the row's button. The button's name is its text, so the content
   * says what the row is (a channel's number and name).
   */
  readonly renderRow: (index: number, item: ItemBinding) => ComponentChild;
  /**
   * A long press on a row (step 102e2: its menu, such as favourites). The row is neither
   * focused nor selected by it, and the tap its lift sends is swallowed. A scroll cancels it.
   */
  readonly onLongPress?: (index: number) => void;
  readonly class?: string;
  readonly testId?: string;
}

/**
 * A list of any length scrolled by the finger (RELAY step 102e1): the browser's own scrolling
 * over a box as tall as every row, with only the zone's window drawn (and `TOUCH_OVERSCAN` rows
 * around it). A scroll moves the zone's view by `Screen.scrollTo` (step 102d1): the screen's
 * windows (live's chunks, the guide's rows) load what is in view, and the focus stays where it
 * is, so nothing that waits for the focus starts (the live preview). A tap is `Screen.click`:
 * the row takes the focus and is selected. A view the engine moves (the focus from code, new
 * data) scrolls the box to it.
 *
 * Each row is a real `<button>` in a list item, so TalkBack reads it by its text and a
 * keyboard (or a TV remote on a tablet) can reach it. Rows are placed by `top`, which is the
 * same on both sides: right to left needs nothing.
 */
export function TouchList({ binding, screen, zone, rowRem, label, renderRow, onLongPress, class: extra, testId }: TouchListProps) {
  const view = useZone(binding, screen, zone);
  const spec = view.spec;
  if (spec.kind !== 'list' || spec.axis !== 'vertical') throw new Error(`TouchList: zone ${zone} is not a vertical list`);
  const count = zoneCount(spec);
  const visible = spec.visible ?? count;
  const top = view.position.top;
  const rowHeight = remPx(rowRem, touchRoot.value, TOUCH_TARGET);
  const box = useRef<HTMLDivElement>(null);
  /** The view the box shows: the last `top` drawn, or the one a scroll asked for. */
  const shown = useRef(0);
  /** The row height the box was last scrolled at. */
  const drawnRow = useRef(rowHeight);
  const [, setFitted] = useState(0);
  const frame = useRef(0);
  // The latest `onLongPress`, read when a press fires (the list may have drawn again since).
  const longPressed = useRef(onLongPress);
  longPressed.current = onLongPress;
  const press = useRef<LongPress | null>(null);
  if (press.current === null) press.current = createLongPress((index) => longPressed.current?.(index));
  const presses = press.current;

  // The engine moved the view (not this box's scroll), or the rows changed height: scroll the box to it.
  useLayoutEffect(() => {
    const el = box.current;
    const resized = drawnRow.current !== rowHeight;
    drawnRow.current = rowHeight;
    if (el !== null && (resized || (top !== shown.current && rowAt(el.scrollTop, rowHeight) !== top))) el.scrollTop = top * rowHeight;
    shown.current = top;
  });

  // The zone's `visible`: the rows the box holds whole, after every draw and whenever the box
  // changes size (the phone turned, the header grew with the text).
  const fit = (): void => {
    const el = box.current;
    if (el === null || !screen.open) return;
    const now = screen.zone(zone);
    const rows = fitRows(el.clientHeight, rowHeight);
    if (now.kind !== 'list' || now.visible === rows) return;
    screen.update({ ...now, visible: rows });
    // `update` tells the screen's watchers only when the view moves: draw the new window here.
    setFitted(rows);
  };
  const fitNow = useRef(fit);
  fitNow.current = fit;
  useLayoutEffect(fit);
  useEffect(() => {
    const el = box.current;
    if (el === null || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(() => {
      fitNow.current();
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
    };
  }, []);

  useEffect(
    () => () => {
      if (frame.current !== 0) cancelAnimationFrame(frame.current);
      presses.cancel();
    },
    [],
  );

  // One `scrollTo` a frame, however many scroll events the frame had. (A finger that scrolls is no
  // long press: the browser sends `pointercancel` as the scroll starts.)
  const onScroll = (): void => {
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = box.current;
      if (el === null || !screen.open) return;
      const row = rowAt(el.scrollTop, rowHeight);
      if (row === screen.position(zone).top) return;
      screen.scrollTo(zone, row);
      // The view the engine kept (clamped at the end): the box stays where the finger left it.
      shown.current = screen.position(zone).top;
    });
  };

  const { from, to } = touchWindow(top, count, visible);
  const rows: VNode[] = [];
  for (let i = from; i < to; i += 1) {
    const item = view.item(i);
    rows.push(
      <div key={i} class="tk-list__item" role="listitem" aria-setsize={count} aria-posinset={i + 1} style={{ top: `${i * rowHeight}px`, height: `${rowHeight}px` }}>
        <button
          type="button"
          class={`tk-list__row${item.state === 'idle' ? '' : ' is-current'}`}
          data-index={i}
          data-state={item.state}
          aria-current={item.state === 'idle' ? undefined : 'true'}
          onClick={() => {
            if (!presses.swallowClick()) item.onPress();
          }}
          {...(onLongPress === undefined ? {} : longPressHandlers(presses, i))}
        >
          {renderRow(i, item)}
        </button>
      </div>,
    );
  }
  return (
    <div
      ref={box}
      class={`tk-list${extra === undefined ? '' : ` ${extra}`}`}
      data-testid={testId}
      data-top={top}
      data-count={count}
      data-row={rowHeight}
      onScroll={onScroll}
    >
      <div class="tk-list__rows" role="list" aria-label={label} style={{ height: `${count * rowHeight}px` }}>
        {rows}
      </div>
    </div>
  );
}
