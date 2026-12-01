import type { Page } from '@playwright/test';

/**
 * The TV's clock in an e2e (RELAY step 72d). On a TV, main and its workers read one clock; in a
 * test, Playwright's `page.clock` moves main's alone (a worker keeps the real `Date`). So the TV's
 * clock here is both:
 * - **main's:** `page.clock`, installed before the app loads, its time flowing. `setSystemTime`
 *   moves `Date` but not `performance.now()`, so main's running-time count runs on as on a TV, and
 *   both carry across a reload.
 * - **the licence worker's:** the page's `Worker` is wrapped so the licence worker (Vite's
 *   `licence.worker.ts?worker_file`) starts from a small module that moves its `Date` by the same
 *   amount, then imports the real script. The app starts a licence worker for each run, so each
 *   run reads the clock as it was last set (kept in `sessionStorage`, so a reload keeps it).
 *   (Serving the worker's script through `page.route` instead fails every request the worker then
 *   makes, `net::ERR_FAILED`, leg 227's probe.)
 * Every other worker keeps the real clock: only the licence decides by the TV's.
 *
 * `served()` counts the licence workers started with the clock moved, so a test can show that the
 * move reached the worker.
 */
export interface TvClock {
  /** The TV's time now (ms). */
  now(): number;
  /** The TV's clock reads `time` from now on: main's at once, the licence worker's from its next run. */
  set(time: number): Promise<void>;
  /** How many licence workers started with the clock moved, in this page load. */
  served(): Promise<number>;
}

/** `sessionStorage`'s key for the licence worker's offset from the real clock (ms). */
const OFFSET_KEY = 'lablo.e2e.tvClock';

/** Installs the TV's clock on `page`, at the real time: call it before the app loads. */
export async function installTvClock(page: Page): Promise<TvClock> {
  let offset = 0;
  await page.clock.install();
  await page.addInitScript((key: string) => {
    const Real = window.Worker;
    const counter = window as unknown as { __labloTvClockWorkers: number };
    counter.__labloTvClockWorkers = 0;
    // The worker's `Date`, `offset` ms from the real one: `Date.now()` and `new Date()` moved, a date made from a value as it is,
    // `Date()` as a call as it is; the real prototype, so `instanceof` holds.
    const moved = (offset: number): string =>
      `const real = Date; const offset = ${String(offset)};` +
      'function TvDate(...args) { if (!new.target) return real(); return args.length === 0 ? new real(real.now() + offset) : new real(...args); }' +
      'TvDate.prototype = real.prototype; TvDate.now = () => real.now() + offset; TvDate.UTC = real.UTC; TvDate.parse = real.parse;' +
      'globalThis.Date = TvDate;\n';
    const blob = (text: string): string => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    function TvWorker(url: string | URL, options?: WorkerOptions): Worker {
      const href = new URL(String(url), location.href);
      if (!href.pathname.endsWith('/licence.worker.ts') || !href.searchParams.has('worker_file')) return new Real(url, options);
      let offset = 0;
      try {
        offset = Number(sessionStorage.getItem(key) ?? '0') || 0;
      } catch {
        // No storage: the real clock.
      }
      counter.__labloTvClockWorkers += 1;
      // Static imports run in order: the clock first, then the worker's own module (no top-level await, so no message is missed).
      return new Real(blob(`import ${JSON.stringify(blob(moved(offset)))};\nimport ${JSON.stringify(href.href)};\n`), { ...options, type: 'module' });
    }
    TvWorker.prototype = Real.prototype;
    (window as unknown as { Worker: unknown }).Worker = TvWorker;
  }, OFFSET_KEY);
  return {
    now: () => Date.now() + offset,
    async set(time) {
      offset = time - Date.now();
      await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [OFFSET_KEY, String(offset)] as const);
      await page.clock.setSystemTime(time);
    },
    served: () => page.evaluate(() => (window as unknown as { __labloTvClockWorkers?: number }).__labloTvClockWorkers ?? 0),
  };
}

/** The app hidden or shown, as the platform hears it (`document.hidden` and `visibilitychange`). */
export function setHidden(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}
