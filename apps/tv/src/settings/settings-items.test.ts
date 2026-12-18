import { describe, expect, it } from 'vitest';
import type { SettingsItem } from './settings-items';
import { SETTINGS_ITEMS, SETTINGS_SECTIONS, settingsHeading, settingsOrder, settingsSection } from './settings-items';

/** Settings in sections (RELAY step 96d: G1, G6, T3's Settings row). */
describe('the settings sections', () => {
  const all = (): boolean => true;
  // Every e2e start but a locking config's or a viewers spec's: no "Licence", one viewer.
  const plain = (item: SettingsItem): boolean => item !== 'licence' && item !== 'viewers';

  it('orders the rows in six sections, Channels first and This TV last', () => {
    expect(SETTINGS_SECTIONS.map((section) => section.id)).toEqual(['channels', 'watching', 'family', 'extras', 'help', 'tv']);
    const joined: SettingsItem[] = [];
    for (const section of SETTINGS_SECTIONS) joined.push(...section.items);
    expect(SETTINGS_ITEMS).toEqual(joined);
    expect(SETTINGS_ITEMS).toHaveLength(23);
    expect(new Set(SETTINGS_ITEMS).size).toBe(23);
  });

  it('puts "Who\'s watching?" under the profiles and Language on the first screen of Watching', () => {
    const order = settingsOrder(all, false);
    expect(order.indexOf('viewers')).toBe(order.indexOf('viewerList') + 1);
    expect(settingsOrder(plain, false).indexOf('language')).toBe(6);
    expect(settingsOrder(plain, false).slice(4, 7)).toEqual(['player', 'appearance', 'language']);
    expect(settingsOrder(plain, false)).toHaveLength(21);
  });

  it('shows "Licence" on top in the trial or the lock, and in This TV otherwise (T3)', () => {
    const top = settingsOrder(all, true);
    expect(top[0]).toBe('licence');
    expect(top.slice(1)).toEqual(SETTINGS_ITEMS.filter((item) => item !== 'licence'));
    const bought = settingsOrder(all, false);
    // "Your data" (legal run, Task 11) between "Licence" and "About".
    expect(bought.slice(-4)).toEqual(['telemetry', 'licence', 'yourData', 'about']);
    // Not shown: nothing moves up.
    expect(settingsOrder(plain, true)).toEqual(settingsOrder(plain, false));
  });

  it('names each row its section; "Licence" on top has none', () => {
    const top = settingsOrder(all, true);
    expect(settingsSection(top, 0)).toBeNull();
    expect(settingsSection(top, 1)).toBe('channels');
    const bought = settingsOrder(all, false);
    expect(settingsSection(bought, bought.indexOf('licence'))).toBe('tv');
    expect(settingsSection(bought, bought.indexOf('viewers'))).toBe('family');
    expect(settingsSection(bought, 99)).toBeNull();
  });

  it("draws a heading at each section's first row and at the window's first row", () => {
    const list = settingsOrder(plain, false);
    const headings = (from: number, to: number): Array<string | null> => {
      const out: Array<string | null> = [];
      for (let i = from; i < to; i += 1) out.push(settingsHeading(list, i, from));
      return out;
    };
    expect(headings(0, 6)).toEqual(['channels', null, null, null, 'watching', null]);
    // A window from mid-section keeps its section's name in sight.
    expect(headings(5, 11)).toEqual(['watching', null, 'family', null, 'extras', null]);
    const top = settingsOrder(all, true);
    expect(settingsHeading(top, 0, 0)).toBeNull();
    expect(settingsHeading(top, 1, 0)).toBe('channels');
  });
});
