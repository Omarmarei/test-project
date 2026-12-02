import { RELAY_KEYS } from '@lablo/protocol/relay-frames';
import { describe, expect, it } from 'vitest';
import { AR, EN } from '../src/phone/catalog';
import { PAD_ARROWS, PAD_CHANNELS, PAD_COLOURS, PAD_DIGITS, PAD_LABELS, PAD_TOP, padDigit } from '../src/remote/pad';

/** The remote page's pad (RELAY step 78b1): the keys it sends and their names. */

const ALL = [...PAD_TOP, ...PAD_ARROWS, ...PAD_CHANNELS, ...PAD_COLOURS, ...PAD_DIGITS];

describe("the remote page's pad", () => {
  it('sends the arrows, OK, Back, the channel keys, the digits, the colour keys and play/pause, each once', () => {
    expect(PAD_TOP).toEqual(['BACK', 'PLAY_PAUSE']);
    expect(PAD_ARROWS).toEqual(['UP', 'LEFT', 'OK', 'RIGHT', 'DOWN']);
    expect(PAD_CHANNELS).toEqual(['CH_DOWN', 'CH_UP']);
    expect(PAD_COLOURS).toEqual(['RED', 'GREEN', 'YELLOW', 'BLUE']);
    expect(PAD_DIGITS.map(padDigit)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
    expect(new Set(ALL).size).toBe(ALL.length);
    expect(ALL).toHaveLength(23);
  });

  it("sends only the relay's keys, and no Home (the TV's system key)", () => {
    for (const key of ALL) expect(RELAY_KEYS).toContain(key);
    expect(ALL).not.toContain('HOME');
  });

  it('names every key but the digits in both languages', () => {
    expect(Object.keys(PAD_LABELS).sort()).toEqual([...PAD_TOP, ...PAD_ARROWS, ...PAD_CHANNELS, ...PAD_COLOURS].sort());
    for (const [key, label] of Object.entries(PAD_LABELS)) {
      expect(label).toBe(`remote.key.${key}`);
      expect(EN[label]).not.toBe('');
      expect(AR[label]).not.toBe(EN[label]);
    }
  });
});
