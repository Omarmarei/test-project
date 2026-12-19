import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '@lablo/core';
import type { LiveRow } from '../live/live-state';
import { MENU_FAVOURITE, MENU_PLAY, liveLayout, pickMenu, touchLiveShown } from './touch-live-tab';
import { tabsInset } from './touch-live';

const LIST = { kind: 'list', axis: 'vertical' } as const;

describe('the Live tab on a phone (step 103b2)', () => {
  it('draws for touch on the live screen with its list ready, as rows', () => {
    expect(touchLiveShown('live', 'ready', LIST)).toBe(true);
  });

  it("leaves every other screen, and the list's other states, to the TV's drawing", () => {
    for (const screen of ['player', 'favourites', 'exit', 'guide', 'home']) expect(touchLiveShown(screen, 'ready', LIST)).toBe(false);
    for (const status of ['loading', 'empty', 'failed']) expect(touchLiveShown('live', status, LIST)).toBe(false);
  });

  it('lays the groups out as a pane beside the channels on a tablet, as chips above them on a phone (step 103b3)', () => {
    expect(liveLayout('side')).toBe('panes');
    expect(liveLayout('bottom')).toBe('chips');
  });

  it('keeps the TV\'s drawing for the "Grid" channel view', () => {
    expect(touchLiveShown('live', 'ready', { kind: 'grid' })).toBe(false);
    expect(touchLiveShown('live', 'ready', { kind: 'list', axis: 'horizontal' })).toBe(false);
  });

  const item = { key: 'k7', name: 'Channel 7' } as unknown as CatalogItem;
  const hosts = () => {
    const click = vi.fn(() => true);
    const show = vi.fn();
    const row = (index: number): LiveRow | null => (index === 7 ? { item, number: 8 } : null);
    return { click, show, hosts: { screen: { click }, row, favourites: { show } } };
  };

  it("plays from the menu as a tap on the row: OK on the live screen's channels", () => {
    const { click, show, hosts: h } = hosts();
    pickMenu(MENU_PLAY, 7, h);
    expect(click).toHaveBeenCalledWith('channels', 7);
    expect(show).not.toHaveBeenCalled();
  });

  it("adds to favourites from the menu as the red key: the favourites panel for the row's channel", () => {
    const { click, show, hosts: h } = hosts();
    pickMenu(MENU_FAVOURITE, 7, h);
    expect(show).toHaveBeenCalledWith(item);
    expect(click).not.toHaveBeenCalled();
  });

  it('opens nothing for a row not read yet, or without a favourites panel', () => {
    const { click, show, hosts: h } = hosts();
    pickMenu(MENU_FAVOURITE, 3, h);
    pickMenu(MENU_FAVOURITE, 7, { ...h, favourites: null });
    pickMenu('other', 7, h);
    expect(show).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });

  it("gives the views the tab bar's height along the bottom, its width as a rail", () => {
    const box = { offsetHeight: 64, offsetWidth: 88 };
    expect(tabsInset(box, false)).toEqual({ bottom: 64, side: 0 });
    expect(tabsInset(box, true)).toEqual({ bottom: 0, side: 88 });
    expect(tabsInset(null, true)).toEqual({ bottom: 0, side: 0 });
  });
});
