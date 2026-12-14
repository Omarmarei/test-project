import { describe, expect, it } from 'vitest';
import { isTipId } from '@lablo/data/client';
import { EN_TIPS } from '../i18n/en-tips';
import type { WhatsNewEntry } from './whats-new';
import { WHATS_NEW, WHATS_NEW_LINES, whatsNewEntry, whatsNewId } from './whats-new';

/** A test entry list (WHATS_NEW ships empty): a version with lines, one with none ("nothing new"). */
const ENTRIES: readonly WhatsNewEntry[] = [
  { version: '1.3.0', lines: ['tips.follow.body', 'tips.kids.body'], show: 'follows' },
  { version: '1.2.1', lines: [] },
  { version: '1.2.0', lines: ['tips.sleep.body'] },
];

describe('"What\'s new" (step 96i5, ux-pass L8)', () => {
  it("marks a version with a tip id: `new-<version>` among the TV's tips shown", () => {
    expect(whatsNewId('1.2.0')).toBe('new-1.2.0');
    expect(isTipId(whatsNewId('1.2.0'))).toBe(true);
    expect(isTipId(whatsNewId('10.20.300'))).toBe(true);
  });

  it('has a card for a version with an entry and lines; none for "nothing new" or a version with no entry', () => {
    expect(whatsNewEntry(ENTRIES, '1.3.0')).toBe(ENTRIES[0]);
    expect(whatsNewEntry(ENTRIES, '1.2.0')).toBe(ENTRIES[2]);
    expect(whatsNewEntry(ENTRIES, '1.2.1')).toBeNull();
    expect(whatsNewEntry(ENTRIES, '1.1.0')).toBeNull();
    expect(whatsNewEntry(ENTRIES, '1.3')).toBeNull();
    expect(whatsNewEntry([], '1.3.0')).toBeNull();
  });

  it("keeps WHATS_NEW's entries well formed: one per version, newest first, up to three lines of its own `whatsNew.<version>.` keys", () => {
    const versions = WHATS_NEW.map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const entry of WHATS_NEW) {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(isTipId(whatsNewId(entry.version))).toBe(true);
      expect(entry.lines.length).toBeLessThanOrEqual(WHATS_NEW_LINES);
      for (const key of entry.lines) {
        expect(key.startsWith(`whatsNew.${entry.version}.`), key).toBe(true);
        expect(EN_TIPS[key]).toBeTruthy();
      }
    }
    const numbers = (version: string): number[] => version.split('.').map(Number);
    const newestFirst = versions.slice().sort((a, b) => {
      const [x, y] = [numbers(a), numbers(b)];
      for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return y[i]! - x[i]!;
      return 0;
    });
    expect(versions).toEqual(newestFirst);
    expect(WHATS_NEW_LINES).toBe(3);
  });
});
