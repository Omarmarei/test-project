import { describe, expect, it } from 'vitest';
import type { ZoneSpec } from '@lablo/ui';
import { HOME_DETAILS, HOME_SCREEN } from '../home/home-state';
import { firstInView, shelfCount, touchHomeShown } from './touch-home';

describe('touchHomeShown', () => {
  it('draws while Home is open with it or its programme details on top', () => {
    expect(touchHomeShown(HOME_SCREEN, true)).toBe(true);
    expect(touchHomeShown(HOME_DETAILS, true)).toBe(true);
  });

  it('draws nothing over another screen, or with Home closed', () => {
    expect(touchHomeShown('live', true)).toBe(false);
    expect(touchHomeShown('movie', true)).toBe(false);
    expect(touchHomeShown(HOME_SCREEN, false)).toBe(false);
  });
});

describe('firstInView', () => {
  const tiles = (width: number, count: number, from = 0) => Array.from({ length: count }, (_, i) => ({ start: from + i * width, end: from + (i + 1) * width }));

  it('is the first box more than half inside the view', () => {
    const boxes = tiles(100, 6);
    expect(firstInView(boxes, { start: 0, end: 300 })).toBe(0);
    expect(firstInView(boxes, { start: 40, end: 340 })).toBe(0);
    expect(firstInView(boxes, { start: 60, end: 360 })).toBe(1);
    expect(firstInView(boxes, { start: 200, end: 500 })).toBe(2);
  });

  it('counts exactly half inside as out', () => {
    expect(firstInView(tiles(100, 4), { start: 50, end: 350 })).toBe(1);
  });

  it('finds a right-to-left row\'s first, its rightmost box, by screen spans', () => {
    // Box 0 at the right end, scrolled so that it is mostly out on the right.
    const boxes = [
      { start: 280, end: 380 },
      { start: 180, end: 280 },
      { start: 80, end: 180 },
    ];
    expect(firstInView(boxes, { start: 0, end: 300 })).toBe(1);
    expect(firstInView(boxes, { start: 0, end: 360 })).toBe(0);
  });

  it('takes a box wider than the view that reaches into it, and 0 when none does', () => {
    expect(firstInView([{ start: 0, end: 50 }, { start: 50, end: 1000 }], { start: 100, end: 300 })).toBe(1);
    expect(firstInView([{ start: 0, end: 50 }], { start: 100, end: 300 })).toBe(0);
    expect(firstInView([], { start: 0, end: 300 })).toBe(0);
  });
});

describe('shelfCount', () => {
  const screen = (zone: Partial<ZoneSpec>) => ({ zone: () => zone as ZoneSpec });

  it('is the shelf zone\'s count, 0 without one', () => {
    expect(shelfCount(screen({ kind: 'list', count: 7 }), 'movies')).toBe(7);
    expect(shelfCount(screen({ kind: 'list' }), 'movies')).toBe(0);
  });
});
