import { LARGE_TEXT_ROWS, setRowScale } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { settingsOrder } from './settings-items';
import { SETTINGS_HEADING, SETTINGS_ROW, SETTINGS_VISIBLE, settingsVisible, settingsWindow } from './settings-window';

/** A settings page's rows as drawn (RELAY step 58a): 7 of 120 px; with larger text 5 of 171 px, in the same 888 px. */
describe('settingsWindow', () => {
  afterEach(() => setRowScale(1));

  it('draws the layout rows from the focus engine top at the normal size', () => {
    expect([SETTINGS_VISIBLE, SETTINGS_ROW.height]).toEqual([7, 120]);
    expect(settingsWindow(0, 13)).toEqual({ from: 0, to: 7, height: 120 });
    expect(settingsWindow(6, 13, 12)).toEqual({ from: 6, to: 13, height: 120 });
    expect(settingsWindow(0, 3)).toEqual({ from: 0, to: 3, height: 120 });
  });

  it('with larger text, fewer and taller rows, kept on the focused row', () => {
    setRowScale(LARGE_TEXT_ROWS);
    expect(settingsWindow(0, 13)).toEqual({ from: 0, to: 5, height: 171 });
    // Player's "Accessibility" (row 8) focused under a window kept from the normal size (top 2).
    expect(settingsWindow(2, 9, 8)).toEqual({ from: 4, to: 9, height: 171 });
    expect(5 * 171 + 4 * SETTINGS_ROW.gap).toBeLessThanOrEqual(7 * 120 + 6 * SETTINGS_ROW.gap);
  });
});

/** The settings list in sections (RELAY step 96d, G1): a 40 px heading takes room from the rows. */
describe('settingsVisible', () => {
  afterEach(() => setRowScale(1));
  const box = SETTINGS_VISIBLE * (SETTINGS_ROW.height + SETTINGS_ROW.gap) - SETTINGS_ROW.gap;

  it("fits six rows and their headings in the seven rows' box, whatever rows show", () => {
    expect(SETTINGS_HEADING).toBe(40);
    const plain = settingsOrder((item) => item !== 'licence' && item !== 'viewers', false);
    expect(settingsVisible(plain)).toBe(6);
    expect(settingsVisible(settingsOrder(() => true, true))).toBe(6);
    expect(settingsVisible(settingsOrder(() => true, false))).toBe(6);
    // Three headings at most in six rows: 6 × 120 + 5 × 8 + 3 × 40 = 880.
    expect(6 * SETTINGS_ROW.height + 5 * SETTINGS_ROW.gap + 3 * SETTINGS_HEADING).toBeLessThanOrEqual(box);
  });

  it('shows fewer rows when short sections bring more headings', () => {
    // One row per section: every row has a heading, so 6 rows (6 headings) don't fit, 5 do.
    expect(settingsVisible(['sources', 'player', 'viewerList', 'reminders', 'help', 'about'])).toBe(5);
    expect(5 * SETTINGS_ROW.height + 4 * SETTINGS_ROW.gap + 5 * SETTINGS_HEADING).toBeLessThanOrEqual(box);
    // Four headings in six rows don't fit either (6 × 120 + 5 × 8 + 4 × 40 = 920); each five-row window holds four (792).
    expect(settingsVisible(['sources', 'guides', 'player', 'viewerList', 'reminders', 'follows'])).toBe(5);
    expect(6 * SETTINGS_ROW.height + 5 * SETTINGS_ROW.gap + 4 * SETTINGS_HEADING).toBeGreaterThan(box);
  });

  it('draws the window of that many rows, fewer and taller with larger text', () => {
    expect(settingsWindow(0, 20, 0, 6)).toEqual({ from: 0, to: 6, height: 120 });
    expect(settingsWindow(0, 20, 6, 6)).toEqual({ from: 1, to: 7, height: 120 });
    setRowScale(LARGE_TEXT_ROWS);
    // 4 rows of 184 px: 4 × 184 + 3 × 8 + 3 × 40 = 880.
    expect(settingsWindow(0, 20, 0, 6)).toEqual({ from: 0, to: 4, height: 184 });
  });
});
