import { h } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { all, byClass, expand, one } from '../components/vnode.test-helpers';
import { TOUCH_TARGET, TouchButton } from './TouchButton';
import { TOUCH_OVERSCAN, rowAt, touchWindow } from './TouchList';
import { SIDE_RAIL_FROM, TouchTabs, tabsPlacement } from './TouchTabs';
import { TouchField, fieldId } from './TouchField';
import { LONG_PRESS_MS, LONG_PRESS_SLOP, createLongPress } from './long-press';
import { FONT_SCALE_MAX, FONT_SCALE_MIN, NO_INSETS, TOUCH_ROOT_PX, applyTouchMetrics, fitRows, remPx, touchRoot, touchRootPx, touchRootStyle } from './metrics';

describe('long presses on a touch list (step 102e2)', () => {
  it('fire after the finger stays down, and swallow the click its lift sends', () => {
    vi.useFakeTimers();
    try {
      expect(LONG_PRESS_MS).toBe(500);
      const fire = vi.fn();
      const press = createLongPress(fire);
      press.down(3, 100, 200);
      vi.advanceTimersByTime(LONG_PRESS_MS - 1);
      expect(fire).not.toHaveBeenCalled();
      // A wobble within the slop is still a press.
      press.move(100 + LONG_PRESS_SLOP, 200 - LONG_PRESS_SLOP);
      vi.advanceTimersByTime(1);
      expect(fire).toHaveBeenCalledWith(3);
      // Android's own long press then sends a context menu: not a second press.
      press.contextMenu(3);
      expect(fire).toHaveBeenCalledTimes(1);
      expect(press.swallowClick()).toBe(true);
      // Only that one click.
      expect(press.swallowClick()).toBe(false);
      // A plain tap: no press, its click selects.
      press.down(4, 0, 0);
      press.cancel();
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
      expect(fire).toHaveBeenCalledTimes(1);
      expect(press.swallowClick()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('are no press once the finger moves past the slop (a scroll), and a context menu alone is one', () => {
    vi.useFakeTimers();
    try {
      const fire = vi.fn();
      const press = createLongPress(fire);
      press.down(1, 50, 50);
      press.move(50, 50 + LONG_PRESS_SLOP + 1);
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(fire).not.toHaveBeenCalled();
      press.down(2, 50, 50);
      press.move(50 - LONG_PRESS_SLOP - 1, 50);
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(fire).not.toHaveBeenCalled();
      // A mouse's other button (or a WebView that sends only the context menu).
      press.contextMenu(7);
      expect(fire).toHaveBeenCalledWith(7);
      // Its timer, had one run, is stopped: one press.
      press.down(8, 0, 0);
      press.contextMenu(8);
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(fire).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the touch form field (step 102e2)', () => {
  it('is an input named by its label, with its hint read with it', () => {
    const id = fieldId();
    expect(fieldId()).not.toBe(id);
    const input = vi.fn();
    const el = expand(TouchField({ id, label: 'Name', value: 'A', onInput: input, hint: 'Optional', enterKey: 'done' }));
    expect(one(el, 'tk-field__label').props.for).toBe(id);
    const box = all(el).find((e) => e.tag === 'input')!;
    expect(box.props.id).toBe(id);
    expect(box.props.type).toBe('text');
    expect(box.props.dir).toBe('auto');
    expect(box.props.enterKeyHint).toBe('done');
    expect(box.props['aria-describedby']).toBe(`${id}-line`);
    expect(box.props['aria-invalid']).toBeUndefined();
    expect(one(el, 'tk-field__line').props.id).toBe(`${id}-line`);
    (box.props.onInput as (e: unknown) => void)({ currentTarget: { value: 'AB' } });
    expect(input).toHaveBeenCalledWith('AB');
  });

  it('runs addresses and passwords left to right, uncorrected, and marks an error', () => {
    const url = all(expand(TouchField({ id: 'u', label: 'Server', value: '', onInput: () => undefined, kind: 'url' }))).find((e) => e.tag === 'input')!;
    expect([url.props.type, url.props.dir, url.props.inputMode, url.props.autoCapitalize, url.props.spellcheck]).toEqual(['url', 'ltr', 'url', 'off', false]);
    const field = expand(TouchField({ id: 'p', label: 'Password', value: '', onInput: () => undefined, kind: 'password', hint: 'h', error: 'Wrong' }));
    const pass = all(field).find((e) => e.tag === 'input')!;
    expect([pass.props.type, pass.props.dir, pass.props['aria-invalid']]).toEqual(['password', 'ltr', 'true']);
    expect(field.props.class).toBe('tk-field is-invalid');
    expect(one(field, 'tk-field__line').children).toEqual(['Wrong']);
    expect(one(field, 'tk-field__line').props.role).toBe('alert');
    const number = all(expand(TouchField({ id: 'n', label: 'Port', value: '', onInput: () => undefined, kind: 'number' }))).find((e) => e.tag === 'input')!;
    expect([number.props.type, number.props.inputMode]).toEqual(['text', 'numeric']);
  });
});

describe('the touch list window (step 102e1)', () => {
  it('draws the zone window and the overscan on each side, inside the list', () => {
    expect(TOUCH_OVERSCAN).toBe(4);
    expect(touchWindow(0, 5000, 14)).toEqual({ from: 0, to: 18 });
    expect(touchWindow(100, 5000, 14)).toEqual({ from: 96, to: 118 });
    expect(touchWindow(4986, 5000, 14)).toEqual({ from: 4982, to: 5000 });
    expect(touchWindow(2, 5, 14)).toEqual({ from: 0, to: 5 });
    expect(touchWindow(0, 0, 14)).toEqual({ from: 0, to: 0 });
    expect(touchWindow(3.7, 100, 10, 0)).toEqual({ from: 3, to: 13 });
  });

  it('reads the row mostly in view from the scroll', () => {
    expect(rowAt(0, 56)).toBe(0);
    expect(rowAt(27, 56)).toBe(0);
    expect(rowAt(29, 56)).toBe(1);
    expect(rowAt(5600, 56)).toBe(100);
    // The end of 5,000 rows in a 794 px box: the window holds the last row.
    expect(rowAt(5000 * 56 - 794, 56)).toBe(4986);
    expect(rowAt(-40, 56)).toBe(0);
    expect(rowAt(100, 0)).toBe(0);
    expect(rowAt(Number.NaN, 56)).toBe(0);
  });
});

describe('the touch button (step 102e1)', () => {
  it('is a real button with its label, and an icon-only one has it as its name', () => {
    expect(TOUCH_TARGET).toBe(48);
    const press = vi.fn();
    const plain = expand(TouchButton({ label: 'Play', variant: 'primary', onPress: press, testId: 'play' }));
    expect(plain.tag).toBe('button');
    expect(plain.props.type).toBe('button');
    expect(plain.props.class).toBe('tk-button tk-button--primary');
    expect(plain.props['aria-label']).toBeUndefined();
    expect(one(plain, 'tk-button__label').children).toEqual(['Play']);
    (plain.props.onClick as () => void)();
    expect(press).toHaveBeenCalledTimes(1);

    const icon = expand(TouchButton({ label: 'Search', icon: h('svg', {}), iconOnly: true }));
    expect(icon.props.class).toBe('tk-button tk-button--secondary tk-button--icon');
    expect(icon.props['aria-label']).toBe('Search');
    expect(byClass(icon, 'tk-button__label')).toEqual([]);
    expect(one(icon, 'tk-button__icon').props['aria-hidden']).toBe('true');
  });

  it('a disabled one is the platform disabled button and takes no press', () => {
    const off = expand(TouchButton({ label: 'Play', disabled: true, onPress: () => undefined }));
    expect(off.props.disabled).toBe(true);
    expect(off.props.onClick).toBeUndefined();
  });
});

describe('the touch tabs (step 102e1, look A)', () => {
  it('sit along the bottom below 800 px wide and down the side from it', () => {
    expect(SIDE_RAIL_FROM).toBe(800);
    expect(tabsPlacement(360)).toBe('bottom');
    expect(tabsPlacement(799)).toBe('bottom');
    expect(tabsPlacement(800)).toBe('side');
    expect(tabsPlacement(1280)).toBe('side');
  });

  it('are a tab list of buttons, the current one selected, a tap picks its id', () => {
    const pick = vi.fn();
    const tabs = [
      { id: 'home', label: 'Home', icon: h('svg', {}) },
      { id: 'live', label: 'Live TV', icon: h('svg', {}) },
    ];
    const el = expand(TouchTabs({ tabs, current: 'live', onPick: pick, placement: 'side', label: 'Tabs' }));
    expect(el.tag).toBe('nav');
    expect(el.props['aria-label']).toBe('Tabs');
    expect(el.props['data-placement']).toBe('side');
    expect(one(el, 'tk-tabs__list').props['aria-orientation']).toBe('vertical');
    const buttons = all(el).filter((e) => e.tag === 'button');
    expect(buttons.map((b) => [b.props.role, b.props['aria-selected'], b.props['data-tab']])).toEqual([
      ['tab', 'false', 'home'],
      ['tab', 'true', 'live'],
    ]);
    expect(buttons[1]?.props.class).toBe('tk-tabs__tab is-current');
    (buttons[0]?.props.onClick as () => void)();
    expect(pick).toHaveBeenCalledWith('home');
    const bottom = expand(TouchTabs({ tabs, current: 'home', onPick: pick, placement: 'bottom' }));
    expect(one(bottom, 'tk-tabs__list').props['aria-orientation']).toBe('horizontal');
  });
});

describe('touch text sizes and safe areas (step 102e3)', () => {
  it('scale the root text by the system font size, kept in Android range, and by Larger text', () => {
    expect(TOUCH_ROOT_PX).toBe(16);
    expect(touchRootPx(1, false)).toBe(16);
    expect(touchRootPx(1.3, false)).toBe(20.8);
    expect(touchRootPx(1, true)).toBe(20);
    expect(touchRootPx(1.3, true)).toBe(26);
    // Android's range: 0.85 to 2.
    expect(touchRootPx(0.5, false)).toBe(16 * FONT_SCALE_MIN);
    expect(touchRootPx(3, false)).toBe(16 * FONT_SCALE_MAX);
    expect(touchRootPx(3, true)).toBe(40);
    // A scale the shell couldn't read is the default.
    for (const bad of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) expect(touchRootPx(bad, false)).toBe(16);
  });

  it('set the root text size and the four safe-area variables, whole px and never negative', () => {
    const set = vi.fn();
    const before = touchRoot.value;
    try {
      applyTouchMetrics({ style: { setProperty: set } }, { fontScale: 1.15, largeText: true, insets: { top: 24.4, right: 0, bottom: 47.6, left: -3 } });
      expect(set.mock.calls).toEqual([
        ['font-size', '23px'],
        ['--tk-safe-top', '24px'],
        ['--tk-safe-right', '0px'],
        ['--tk-safe-bottom', '48px'],
        ['--tk-safe-left', '0px'],
      ]);
      expect(touchRoot.value).toBe(23);
      expect(touchRootStyle({ fontScale: 1, largeText: false, insets: NO_INSETS })).toEqual([
        ['font-size', '16px'],
        ['--tk-safe-top', '0px'],
        ['--tk-safe-right', '0px'],
        ['--tk-safe-bottom', '0px'],
        ['--tk-safe-left', '0px'],
      ]);
      expect(touchRootStyle({ fontScale: 1, largeText: false, insets: { ...NO_INSETS, top: Number.NaN } })[1]).toEqual(['--tk-safe-top', '0px']);
    } finally {
      touchRoot.value = before;
    }
  });

  it('size rows from rem, never under the touch target, and fit whole rows to a box', () => {
    expect(remPx(3.5, 16, TOUCH_TARGET)).toBe(56);
    expect(remPx(3.5, 26, TOUCH_TARGET)).toBe(91);
    expect(remPx(2.5, 16, TOUCH_TARGET)).toBe(TOUCH_TARGET);
    expect(remPx(1.5, 17)).toBe(26);
    expect(fitRows(560, 56)).toBe(10);
    expect(fitRows(559, 56)).toBe(9);
    expect(fitRows(30, 56)).toBe(1);
    expect(fitRows(0, 56)).toBe(1);
    expect(fitRows(560, 0)).toBe(1);
  });
});
