import { h } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { all, byClass, expand, one } from '../components/vnode.test-helpers';
import { TOUCH_TARGET, TouchButton } from './TouchButton';
import { TOUCH_OVERSCAN, rowAt, touchWindow } from './TouchList';
import { SIDE_RAIL_FROM, TouchTabs, tabsPlacement } from './TouchTabs';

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
