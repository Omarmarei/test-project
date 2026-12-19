import { describe, expect, it } from 'vitest';
import { boxRect, leavePlayer, touchPlayerShown } from './touch-player';

describe('the portrait player (RELAY step 103c1)', () => {
  it('draws for touch over the player\'s own screen in a window taller than wide only', () => {
    expect(touchPlayerShown('player', 360, 800)).toBe(true);
    expect(touchPlayerShown('player', 800, 1280)).toBe(true);
    // Sideways, square, or another screen over the player: the TV's drawing.
    expect(touchPlayerShown('player', 800, 360)).toBe(false);
    expect(touchPlayerShown('player', 600, 600)).toBe(false);
    expect(touchPlayerShown('tracks', 360, 800)).toBe(false);
    expect(touchPlayerShown('live', 360, 800)).toBe(false);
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
