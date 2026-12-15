import { RELAY_KEYS, RELAY_SOUND_OPS } from '@lablo/protocol/relay-frames';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AR, EN } from '../src/phone/catalog';
import { ES } from '../src/phone/catalog-es';
import { FR } from '../src/phone/catalog-fr';
import type { PadPress } from '../src/remote/pad';
import { createKeyRepeat, isPadSound, PAD_ARROWS, PAD_CHANNELS, PAD_COLOURS, PAD_DIGITS, PAD_LABELS, PAD_REPEATS, PAD_SOUND, PAD_TOP, padDigit, REPEAT_DELAY_MS, REPEAT_EVERY_MS, SOUND_OPS } from '../src/remote/pad';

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

  it('has the sound buttons apart from the keys, each its own request (step 96x)', () => {
    expect(PAD_SOUND).toEqual(['VOL_DOWN', 'MUTE', 'VOL_UP']);
    expect(SOUND_OPS).toEqual({ VOL_DOWN: 'down', MUTE: 'mute', VOL_UP: 'up' });
    expect(PAD_SOUND.map((key) => SOUND_OPS[key]).sort()).toEqual([...RELAY_SOUND_OPS].sort());
    for (const key of PAD_SOUND) {
      expect([key, isPadSound(key)]).toEqual([key, true]);
      expect(RELAY_KEYS).not.toContain(key);
    }
    for (const key of ALL) expect([key, isPadSound(key)]).toEqual([key, false]);
  });

  it('names every key but the digits in four languages', () => {
    expect(Object.keys(PAD_LABELS).sort()).toEqual([...PAD_TOP, ...PAD_ARROWS, ...PAD_CHANNELS, ...PAD_SOUND, ...PAD_COLOURS].sort());
    for (const [key, label] of Object.entries(PAD_LABELS)) {
      expect(label).toBe(`remote.key.${key}`);
      expect(EN[label]).not.toBe('');
      expect(AR[label]).not.toBe(EN[label]);
      // OK is OK in French and Spanish too.
      if (key !== 'OK') for (const words of [FR, ES]) expect([key, words[label]]).not.toEqual([key, EN[label]]);
    }
  });
});

/**
 * A held key (RELAY step 78h2): the arrows, the channel keys and the volume repeat as on the remotes, after
 * 400 ms held, then every 150 ms, each after the last one's answer. A tap is one key on the click.
 */
describe("the pad's held keys", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A repeat over fake timers, its keys sent and their answers: at once, or held until `answer()`. */
  function setup(answers: 'at once' | 'held' | 'fail' = 'at once') {
    const sent: PadPress[] = [];
    const waiting: Array<() => void> = [];
    const repeat = createKeyRepeat(
      (key) => {
        sent.push(key);
        if (answers === 'at once') return Promise.resolve();
        if (answers === 'fail') return Promise.reject(new Error('lost'));
        return new Promise<void>((resolve) => waiting.push(resolve));
      },
      { set: (run, ms) => setTimeout(run, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) },
    );
    const answer = async (): Promise<void> => {
      waiting.shift()!();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { sent, repeat, answer, waiting };
  }
  const wait = (ms: number): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);

  it('repeats the arrows, the channel keys and the volume only, after 400 ms held, then every 150 ms', () => {
    expect(PAD_REPEATS).toEqual(['UP', 'DOWN', 'LEFT', 'RIGHT', 'CH_UP', 'CH_DOWN', 'VOL_UP', 'VOL_DOWN']);
    expect(REPEAT_DELAY_MS).toBe(400);
    expect(REPEAT_EVERY_MS).toBe(150);
  });

  it("sends a tap's key once, on the click, and nothing after", async () => {
    const s = setup();
    s.repeat.down('DOWN');
    await wait(REPEAT_DELAY_MS - 1);
    s.repeat.stop();
    expect(s.sent).toEqual([]);
    s.repeat.click('DOWN', true);
    expect(s.sent).toEqual(['DOWN']);
    await wait(2_000);
    expect(s.sent).toEqual(['DOWN']);
  });

  it('sends a held key at 400 ms, then every 150 ms while held; the click that ends it sends nothing', async () => {
    const s = setup();
    s.repeat.down('DOWN');
    await wait(REPEAT_DELAY_MS - 1);
    expect(s.sent).toEqual([]);
    await wait(1);
    expect(s.sent).toEqual(['DOWN']);
    await wait(REPEAT_EVERY_MS - 1);
    expect(s.sent).toEqual(['DOWN']);
    await wait(1);
    expect(s.sent).toEqual(['DOWN', 'DOWN']);
    await wait(REPEAT_EVERY_MS);
    expect(s.sent).toEqual(['DOWN', 'DOWN', 'DOWN']);
    await wait(60);
    s.repeat.stop();
    await wait(2_000);
    expect(s.sent).toHaveLength(3);
    s.repeat.click('DOWN', true);
    expect(s.sent).toHaveLength(3);
    // The next tap is a tap again.
    s.repeat.down('DOWN');
    s.repeat.stop();
    s.repeat.click('DOWN', true);
    expect(s.sent).toHaveLength(4);
  });

  it("waits for each key's answer before the next: a slow TV gets no backlog", async () => {
    const s = setup('held');
    s.repeat.down('CH_UP');
    await wait(REPEAT_DELAY_MS);
    expect(s.sent).toEqual(['CH_UP']);
    await wait(1_000);
    expect(s.sent).toEqual(['CH_UP']);
    await s.answer();
    expect(s.sent).toEqual(['CH_UP', 'CH_UP']);
    // An answer inside the 150 ms waits for them.
    await wait(50);
    await s.answer();
    expect(s.sent).toHaveLength(2);
    await wait(REPEAT_EVERY_MS - 51);
    expect(s.sent).toHaveLength(2);
    await wait(1);
    expect(s.sent).toHaveLength(3);
    // Released while a key waits, its 150 ms gone by: its answer sends nothing more.
    await wait(REPEAT_EVERY_MS + 50);
    s.repeat.stop();
    await s.answer();
    await wait(2_000);
    expect(s.sent).toHaveLength(3);
  });

  it('goes on after a key with no answer (it failed)', async () => {
    const s = setup('fail');
    s.repeat.down('LEFT');
    await wait(REPEAT_DELAY_MS + 2 * REPEAT_EVERY_MS);
    expect(s.sent).toEqual(['LEFT', 'LEFT', 'LEFT']);
    s.repeat.stop();
  });

  it('never repeats OK, Back, Play/Pause, Mute, the colours or the digits: one key on the click', async () => {
    for (const key of ['OK', 'BACK', 'PLAY_PAUSE', 'MUTE', 'RED', 'BLUE', 'DIGIT_5', 'DIGIT_0'] as const) {
      const s = setup();
      s.repeat.down(key);
      await wait(2_000);
      expect(s.sent).toEqual([]);
      s.repeat.stop();
      s.repeat.click(key, true);
      expect(s.sent).toEqual([key]);
    }
    for (const key of PAD_REPEATS) {
      const s = setup();
      s.repeat.down(key);
      await wait(REPEAT_DELAY_MS);
      s.repeat.stop();
      expect(s.sent).toEqual([key]);
    }
  });

  it("keeps the click after a hold quiet through a second stop (a touch's leave after its up)", async () => {
    const s = setup();
    s.repeat.down('UP');
    await wait(REPEAT_DELAY_MS);
    s.repeat.stop();
    s.repeat.stop();
    s.repeat.click('UP', true);
    expect(s.sent).toEqual(['UP']);
  });

  it("sends a keyboard's click after a hold that ended with no click, and a new press's tap", async () => {
    const s = setup();
    s.repeat.down('UP');
    await wait(REPEAT_DELAY_MS);
    // The pointer left the key: no click comes.
    s.repeat.stop();
    s.repeat.click('UP', false);
    expect(s.sent).toEqual(['UP', 'UP']);
    s.repeat.down('RIGHT');
    await wait(REPEAT_DELAY_MS);
    s.repeat.stop();
    s.repeat.down('UP');
    s.repeat.stop();
    s.repeat.click('UP', true);
    expect(s.sent).toEqual(['UP', 'UP', 'RIGHT', 'UP']);
    // A key that never repeats, tapped after a hold that ended with no click.
    s.repeat.down('LEFT');
    await wait(REPEAT_DELAY_MS);
    s.repeat.stop();
    s.repeat.down('OK');
    s.repeat.stop();
    s.repeat.click('OK', true);
    expect(s.sent).toEqual(['UP', 'UP', 'RIGHT', 'UP', 'LEFT', 'OK']);
  });

  it('stops a hold when another key goes down, or on a click before the up', async () => {
    const s = setup();
    s.repeat.down('UP');
    await wait(100);
    s.repeat.down('OK');
    await wait(2_000);
    expect(s.sent).toEqual([]);
    s.repeat.down('DOWN');
    await wait(100);
    s.repeat.click('DOWN', true);
    await wait(2_000);
    expect(s.sent).toEqual(['DOWN']);
  });
});
