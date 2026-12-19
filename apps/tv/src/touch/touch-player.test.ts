import { describe, expect, it } from 'vitest';
import type { PlayerAction } from '../player/player-state';
import { PICTURE_VARS, boxRect, leavePlayer, onAirShare, pickChannel, playerWide, pressButton, seekElapsed, seekSpan, seekTimeAt, setPictureVars, touchPlayerButtons, touchPlayerShown } from './touch-player';

describe("the picture's box for the TV's spinner and subtitles (RELAY step 103d3b)", () => {
  it("sets the box's four custom properties in px, and removes them all", () => {
    const props = new Map<string, string>();
    const style = {
      setProperty: (name: string, value: string | null) => void props.set(name, value ?? ''),
      removeProperty: (name: string) => {
        props.delete(name);
        return '';
      },
    };
    setPictureVars(style, { x: 0, y: 24, width: 360, height: 202.5 });
    expect(Object.fromEntries(props)).toEqual({ '--tk-picture-x': '0px', '--tk-picture-y': '24px', '--tk-picture-w': '360px', '--tk-picture-h': '202.5px' });
    setPictureVars(style, null);
    expect(props.size).toBe(0);
    expect(PICTURE_VARS).toHaveLength(4);
  });
});

describe("the portrait player's seek bar (RELAY step 103d3a)", () => {
  const MIN = 60_000;

  it("spans a catch-up's programme on the wall clock, a movie's media time, and nothing live", () => {
    expect(seekSpan({ start: 1110, end: 1170 }, null)).toEqual({ start: 1110 * MIN, length: 60 * MIN });
    // A catch-up wins over a movie (none plays both); a programme ending before its start: no length.
    expect(seekSpan({ start: 1110, end: 1100 }, { lengthMs: 5 })).toEqual({ start: 1110 * MIN, length: 0 });
    expect(seekSpan(null, { lengthMs: 5_400_000 })).toEqual({ start: 0, length: 5_400_000 });
    expect(seekSpan(null, { lengthMs: null })).toEqual({ start: 0, length: null });
    expect(seekSpan(null, null)).toBeNull();
  });

  it('counts the time gone by within the span', () => {
    const span = { start: 1000, length: 600 };
    expect(seekElapsed(span, 1150)).toBe(150);
    expect(seekElapsed(span, 900)).toBe(0);
    expect(seekElapsed(span, 1900)).toBe(600);
    // A movie's length not known yet: the time from its start, unbounded.
    expect(seekElapsed({ start: 0, length: null }, 7000)).toBe(7000);
  });

  it('turns a finger on the track into a time, held to the ends, left to right', () => {
    const span = { start: 1000, length: 600 };
    // A track from x 50, 200 wide: a quarter along.
    expect(seekTimeAt(span, 100, 50, 200)).toBe(1150);
    expect(seekTimeAt(span, 250, 50, 200)).toBe(1600);
    expect(seekTimeAt(span, 10, 50, 200)).toBe(1000);
    expect(seekTimeAt(span, 400, 50, 200)).toBe(1600);
    // Nothing to seek in: a movie's unknown length, no length, a track not laid out.
    expect(seekTimeAt({ start: 0, length: null }, 100, 50, 200)).toBeNull();
    expect(seekTimeAt({ start: 0, length: 0 }, 100, 50, 200)).toBeNull();
    expect(seekTimeAt(span, 100, 50, 0)).toBeNull();
  });
});

describe("the portrait player's lines and buttons (RELAY step 103c2a)", () => {
  const MIN = 60_000;

  it("measures how much of the programme on air has gone by, held to 0–1", () => {
    // 18:30 to 19:30 (minutes since the epoch), at 18:45: a quarter.
    const programme = { start: 1110, end: 1170 };
    expect(onAirShare(programme, 1125 * MIN)).toBe(0.25);
    expect(onAirShare(programme, 1170 * MIN)).toBe(1);
    // A clock before its start or after its end (the guide a minute out): held at the bar's ends.
    expect(onAirShare(programme, 1100 * MIN)).toBe(0);
    expect(onAirShare(programme, 1200 * MIN)).toBe(1);
    // A programme with no length: an empty bar, not NaN or Infinity.
    expect(onAirShare({ start: 1110, end: 1110 }, 1125 * MIN)).toBe(0);
  });

  const CHANNEL: readonly PlayerAction[] = ['previous', 'tracks', 'picture', 'favourite', 'edit'];

  it("draws Audio and Subtitles always, then the bar's own Start over or Go live and the star where it has them", () => {
    expect(touchPlayerButtons(CHANNEL)).toEqual([
      { id: 'audio', action: null },
      { id: 'subtitles', action: null },
      { id: 'favourite', action: 3 },
    ]);
    expect(touchPlayerButtons([...CHANNEL, 'startOver'])).toEqual([
      { id: 'audio', action: null },
      { id: 'subtitles', action: null },
      { id: 'startOver', action: 5 },
      { id: 'favourite', action: 3 },
    ]);
    expect(touchPlayerButtons([...CHANNEL, 'goLive']).map((button) => button.id)).toEqual(['audio', 'subtitles', 'goLive', 'favourite']);
    // A movie's bar (no star, no start over): the track menu's two only.
    expect(touchPlayerButtons(['tracks', 'stats', 'picture', 'sleep']).map((button) => button.id)).toEqual(['audio', 'subtitles']);
  });

  it("opens the track menu at the button's section, and presses the bar's action as a tap on it", () => {
    const opened: string[] = [];
    const clicks: Array<[string, number]> = [];
    const screen = { click: (zone: string, index: number) => (clicks.push([zone, index]), true) };
    const player = { openMenu: (section: string) => void opened.push(section), screen: { value: screen } };
    pressButton(player as never, { id: 'audio', action: null });
    pressButton(player as never, { id: 'subtitles', action: null });
    expect(opened).toEqual(['audio', 'text']);
    pressButton(player as never, { id: 'startOver', action: 5 });
    pressButton(player as never, { id: 'favourite', action: 3 });
    expect(clicks).toEqual([
      ['actions', 5],
      ['actions', 3],
    ]);
    // The player closed under the tap: nothing to press.
    expect(() => pressButton({ openMenu: () => undefined, screen: { value: null } } as never, { id: 'favourite', action: 3 })).not.toThrow();
  });
});

describe('the portrait player (RELAY step 103c1)', () => {
  it("draws for touch over the player's own screen only", () => {
    expect(touchPlayerShown('player')).toBe(true);
    // Another screen over the player (its track menu): the TV's drawing.
    expect(touchPlayerShown('tracks')).toBe(false);
    expect(touchPlayerShown('live')).toBe(false);
  });

  it('is wide (held sideways, step 103d1) in a window wider than tall only', () => {
    expect(playerWide(800, 360)).toBe(true);
    expect(playerWide(1280, 800)).toBe(true);
    expect(playerWide(360, 800)).toBe(false);
    expect(playerWide(600, 600)).toBe(false);
  });

  it("hands the player the box's place in the page's CSS pixels", () => {
    expect(boxRect({ left: 0, top: 24, width: 360, height: 202.5 })).toEqual({ x: 0, y: 24, width: 360, height: 202.5 });
  });

  it("presses Back until the player's screen leaves the top: the bar's own Back first, never past the player", () => {
    const stack = ['live', 'player'];
    let bar = true;
    const presses: string[] = [];
    const nav = {
      get top() {
        return { id: stack[stack.length - 1]! };
      },
      handle(intent: string) {
        presses.push(intent);
        // The first Back hides the bar over the picture (step 96n1), the next closes the player.
        if (bar) bar = false;
        else stack.pop();
        return true;
      },
    };
    leavePlayer(nav as never);
    expect(presses).toEqual(['BACK', 'BACK']);
    expect(stack).toEqual(['live']);
    // Already off the player: no Back.
    leavePlayer(nav as never);
    expect(presses).toHaveLength(2);
  });

  it('gives up after three Backs that leave the player on top', () => {
    let presses = 0;
    leavePlayer({ top: { id: 'player' }, handle: () => void (presses += 1) } as never);
    expect(presses).toBe(3);
  });
});

describe("the portrait player's channels (RELAY step 103c2b)", () => {
  it('zaps from the channel on show to the tapped row, either way, and not to itself', () => {
    const zaps: number[] = [];
    const player = { target: { value: 5 }, zap: (delta: number) => void zaps.push(delta) };
    pickChannel(player as never, 9);
    pickChannel(player as never, 2);
    pickChannel(player as never, 5);
    expect(zaps).toEqual([4, -3]);
  });
});
