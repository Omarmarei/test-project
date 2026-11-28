import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterPaint } from './after-paint';

/** `afterPaint` (the config's first run, step 30b2; the extras worker's start, step 62b). */
describe('afterPaint', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('runs in a task queued from the next animation frame: after that frame has painted, never before the frame', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    const runs: string[] = [];
    afterPaint(() => runs.push('run'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    // No frame yet: nothing ran.
    expect(runs).toEqual([]);
    expect(frames).toHaveLength(1);
    frames[0]!(0);
    // The frame queued a task; it runs after the frame (its paint), not inside it.
    expect(runs).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runs).toEqual(['run']);
  });
});
