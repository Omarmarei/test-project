import { describe, expect, it } from 'vitest';
import { libraryColumns, rowWindow, touchLibraryShown, tvRowOf } from './touch-library';

describe('the touch Library (step 103f2)', () => {
  it('draws over the movies and series screens only, while they are open', () => {
    expect(touchLibraryShown('movies', true)).toBe(true);
    expect(touchLibraryShown('series', true)).toBe(true);
    expect(touchLibraryShown('movies', false)).toBe(false);
    // A movie's details and a show's are their own screens (103f3, 103f4).
    expect(touchLibraryShown('movie', true)).toBe(false);
    expect(touchLibraryShown('show', true)).toBe(false);
  });

  it('puts 2 posters a row on a phone and more on a tablet', () => {
    expect(libraryColumns(0)).toBe(2);
    expect(libraryColumns(328)).toBe(2);
    expect(libraryColumns(455)).toBe(2);
    expect(libraryColumns(456)).toBe(3);
    expect(libraryColumns(672)).toBe(4);
    expect(libraryColumns(1200)).toBe(7);
  });

  it('draws the rows in view and two each side, inside the grid', () => {
    expect(rowWindow(0, 3, 50)).toEqual({ from: 0, to: 5 });
    expect(rowWindow(10, 3, 50)).toEqual({ from: 8, to: 15 });
    expect(rowWindow(48, 3, 50)).toEqual({ from: 46, to: 50 });
    expect(rowWindow(0, 3, 0)).toEqual({ from: 0, to: 0 });
    // Before the rows are measured: one row and its overscan.
    expect(rowWindow(0, 0, 50)).toEqual({ from: 0, to: 3 });
  });

  it("moves the TV grid's view to the row holding the first poster in view", () => {
    // 2 a row on the phone, 6 on the TV: touch row 3 starts at poster 6, the TV's row 1.
    expect(tvRowOf(0, 2, 6)).toBe(0);
    expect(tvRowOf(2, 2, 6)).toBe(0);
    expect(tvRowOf(3, 2, 6)).toBe(1);
    expect(tvRowOf(10, 2, 6)).toBe(3);
    // A narrow TV grid (one column): the same poster's row.
    expect(tvRowOf(4, 3, 1)).toBe(12);
    expect(tvRowOf(-1, 2, 6)).toBe(0);
  });
});
