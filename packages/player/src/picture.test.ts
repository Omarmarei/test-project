import { describe, expect, it } from 'vitest';
import { FOUR_THREE, PICTURE_MODES, asPictureMode, nextPicture, pictureLayout, pictureModes, placeIn } from './picture';

describe('the picture modes (RELAY step 20c2b)', () => {
  it('puts each mode in a rect with a fit', () => {
    expect(PICTURE_MODES.map((mode) => pictureLayout(mode))).toEqual([
      { rect: 'full', fit: 'contain' },
      { rect: 'full', fit: 'cover' },
      { rect: 'full', fit: 'fill' },
      { rect: FOUR_THREE, fit: 'fill' },
    ]);
    // 4:3 in the middle of the 1920×1080 screen, its full height.
    expect(FOUR_THREE.width / FOUR_THREE.height).toBe(4 / 3);
    expect(FOUR_THREE.x * 2 + FOUR_THREE.width).toBe(1920);
    expect([FOUR_THREE.y, FOUR_THREE.height]).toEqual([0, 1080]);
  });

  it('offers the modes whose fit the engine has, fit always', () => {
    expect(pictureModes(['contain', 'fill', 'cover'])).toEqual(['fit', 'zoom', 'stretch', '4:3']);
    expect(pictureModes(['contain', 'fill'])).toEqual(['fit', 'stretch', '4:3']);
    expect(pictureModes(['contain', 'cover'])).toEqual(['fit', 'zoom']);
    expect(pictureModes(['contain'])).toEqual(['fit']);
    expect(pictureModes([])).toEqual(['fit']);
  });

  it('goes round the modes offered, and back to fit from one that is not', () => {
    const all = pictureModes(['contain', 'fill', 'cover']);
    expect([nextPicture('fit', all), nextPicture('zoom', all), nextPicture('stretch', all), nextPicture('4:3', all)]).toEqual(['zoom', 'stretch', '4:3', 'fit']);
    const avplay = pictureModes(['contain', 'fill']);
    expect([nextPicture('fit', avplay), nextPicture('stretch', avplay), nextPicture('4:3', avplay)]).toEqual(['stretch', '4:3', 'fit']);
    expect(nextPicture('zoom', avplay)).toBe('fit');
    expect(nextPicture('fit', ['fit'])).toBe('fit');
  });

  it('reads a stored mode', () => {
    expect(PICTURE_MODES.map((mode) => asPictureMode(mode))).toEqual(PICTURE_MODES);
    for (const bad of ['', 'Fit', '16:9', 'cover', null, undefined, 3, {}]) expect(asPictureMode(bad)).toBeNull();
  });
});

describe('a layout drawn into a preview box (RELAY step 67a)', () => {
  /** The live screen's box: 640×360 somewhere on the screen. */
  const BOX = { x: 1184, y: 214, width: 640, height: 360 };

  it('puts the whole screen in the box', () => {
    expect(placeIn('full', BOX)).toEqual(BOX);
  });

  it("puts the 4:3 window at the same share of the box, the box's whole height", () => {
    expect(placeIn(FOUR_THREE, BOX)).toEqual({ x: 1264, y: 214, width: 480, height: 360 });
  });

  it('rounds the edges to whole pixels, not the sizes, so a window in the middle stays there', () => {
    // 240/1920 of 701 is 87.625 and 1680/1920 of it 613.375: the edges 188.625 and 714.375 round
    // to 189 and 714 (rounding the width, 525.75, would give 526 and a window off the middle).
    expect(placeIn(FOUR_THREE, { x: 101, y: 50, width: 701, height: 394 })).toEqual({ x: 189, y: 50, width: 525, height: 394 });
    // In a box half the screen's size each edge lands on a whole pixel or a half: halves round up.
    const half = { x: 0, y: 0, width: 960, height: 540 };
    expect(placeIn({ x: 100, y: 101, width: 301, height: 301 }, half)).toEqual({ x: 50, y: 51, width: 151, height: 150 });
    expect(placeIn({ x: 0, y: 100, width: 1920, height: 301 }, half)).toEqual({ x: 0, y: 50, width: 960, height: 151 });
  });

  it('scales across and down each by its own share', () => {
    // A quarter of the screen at its bottom right, in a box half the screen's size.
    expect(placeIn({ x: 960, y: 540, width: 960, height: 540 }, { x: 0, y: 0, width: 960, height: 540 })).toEqual({ x: 480, y: 270, width: 480, height: 270 });
    // A box as wide as the screen and half as tall: only the heights halve.
    expect(placeIn({ x: 0, y: 270, width: 1920, height: 540 }, { x: 10, y: 20, width: 1920, height: 540 })).toEqual({ x: 10, y: 155, width: 1920, height: 270 });
  });
});
