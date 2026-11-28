/**
 * Runs `run` once the next frame has painted: an animation frame comes before its paint, and a
 * task queued from it runs after the paint. The config's first run (step 30b2) and the extras
 * worker's start (step 62b) wait for it, so the start's screen shows first.
 */
export function afterPaint(run: () => void): void {
  requestAnimationFrame(() => {
    setTimeout(run, 0);
  });
}
