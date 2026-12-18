import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { fromLanguage, toSourceRow } from './onboard';
import { RemoteDriver } from './remote-driver';
import { THROTTLE, baseBusyMs, busyMs, throttle } from './throttle';

/**
 * Start-up with everything in (RELAY step 86b): the store webOS build from file://, a source and
 * its last channel stored, then cold starts (a new page each) under the CPU throttle, timed by the
 * start's User Timing marks (marks.ts) from the page's navigation start:
 * - `lablo:start-paint`: the start's first frame;
 * - `lablo:resume`: the last channel's stream opened (the placeholder streams never play on the
 *   desktop, so the first frame is the TVs', step 41).
 *
 * Two profiles, started in turn: "bare" (the source and the last channel) and "everything" (phase
 * 2's settings on top: prayer times with every alert, the Hijri date, reminders, a followed text
 * with "Remind me of all", a favourites list, a theme). Each start records, on the page's clock,
 * every worker the page makes with the first calls it gets (which worker it is), and every
 * request: nothing new may run before the start's first frame.
 */
const DIST = path.resolve(import.meta.dirname, '../dist/tv/webos');
const DEV_DIST = path.resolve(import.meta.dirname, '../dist/tv-dev/webos');
const REPORT = path.resolve(import.meta.dirname, '../artifacts/perf');
/** Cold starts per profile. */
const RUNS = 5;
/** How long a start is watched after its resume: what starts after the first frame shows in the log too. */
const WATCH_MS = 3_000;

let app: MockServer;
let base: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  base = await listen(app);
  mkdirSync(REPORT, { recursive: true });
});
test.afterAll(async () => {
  await app.close();
});

interface WorkerEntry {
  readonly at: number;
  readonly methods: string[];
}
interface StartLog {
  readonly origin: number;
  readonly workers: WorkerEntry[];
  readonly marks: Record<string, number>;
  readonly domContentLoaded: number;
  readonly theme: string | null;
}
interface Run extends StartLog {
  readonly profile: 'bare' | 'everything';
  readonly requests: { readonly at: number; readonly url: string }[];
}

/** The init script: every worker the page makes, when, and the RPC methods it is first called with. */
function recordWorkers(): void {
  const w = window as unknown as { __labloWorkers: { at: number; methods: string[] }[]; Worker: typeof Worker };
  const made: { at: number; methods: string[] }[] = [];
  w.__labloWorkers = made;
  const Base = w.Worker;
  const Recorded = function (this: unknown, url: string | URL, options?: WorkerOptions): Worker {
    const worker = new Base(url, options);
    const entry = { at: performance.now(), methods: [] as string[] };
    made.push(entry);
    const post = worker.postMessage.bind(worker) as (message: unknown, transfer?: Transferable[]) => void;
    worker.postMessage = ((message: { zr?: number; t?: string; m?: string }, transfer?: Transferable[]) => {
      if (message !== null && typeof message === 'object' && message.t === 'call' && typeof message.m === 'string' && entry.methods.length < 4 && entry.methods.indexOf(message.m) === -1) entry.methods.push(message.m);
      if (transfer === undefined) post(message);
      else post(message, transfer);
    }) as Worker['postMessage'];
    return worker;
  } as unknown as typeof Worker;
  Recorded.prototype = Base.prototype;
  w.Worker = Recorded;
}

function readLog(page: Page): Promise<StartLog> {
  return page.evaluate(() => {
    const marks: Record<string, number> = {};
    for (const entry of performance.getEntriesByType('mark')) if (entry.name.indexOf('lablo:') === 0) marks[entry.name] = Math.round(entry.startTime);
    const t = performance.timing;
    return {
      origin: performance.timeOrigin,
      workers: (window as unknown as { __labloWorkers: { at: number; methods: string[] }[] }).__labloWorkers.map((w) => ({ at: Math.round(w.at), methods: w.methods })),
      marks,
      domContentLoaded: t.domContentLoadedEventStart - t.navigationStart,
      theme: document.documentElement.getAttribute('data-theme'),
    };
  });
}

/** The profile's last channel's key as stored (`null`: none yet). */
function storedLastKey(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction('profile', 'readonly').objectStore('profile').get('current');
          get.onerror = () => {
            db.close();
            resolve(null);
          };
          get.onsuccess = () => {
            db.close();
            const doc = (get.result as { doc?: { player?: { last?: { item: { key: string } } | null } } } | undefined)?.doc;
            resolve(doc?.player?.last?.item.key ?? null);
          };
        };
      }),
  );
}

/** Sets the stored profile's top-level `fields` and merges `options` into its player options (from a page with no worker holding it). */
function editProfile(page: Page, fields: Record<string, unknown>, options: Record<string, string>): Promise<void> {
  return page.evaluate(
    ({ fields, options }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('profile', 'readwrite');
          const store = tx.objectStore('profile');
          const req = store.get('current');
          req.onsuccess = () => {
            const record = req.result as { doc: Record<string, unknown> & { player: { options?: Record<string, string> } } };
            for (const name of Object.keys(fields)) {
              if (fields[name] === null) delete record.doc[name];
              else record.doc[name] = fields[name];
            }
            record.doc.player.options = { ...(record.doc.player.options ?? {}), ...options };
            store.put(record);
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { fields, options },
  );
}

/** Onboarding by the remote's keys in the store build with the mock's M3U link, then a channel played: the profile's last channel. */
async function onboardAndPlay(page: Page): Promise<string> {
  const remote = new RemoteDriver(page);
  await page.goto(pathToFileURL(path.join(DIST, 'index.html')).href);
  const root = page.getByTestId('onboarding');
  await expect(root).toHaveAttribute('data-screen', 'language');
  // English, setup's questions (a store build with no config asks about its own trial), M3U link: the form; OK opens the app's own keyboard.
  await remote.expectFocus('language/languages/0');
  await fromLanguage(remote, false);
  await toSourceRow(remote, 'm3u');
  for (const key of ['Enter', 'Enter']) await page.keyboard.press(key);
  await expect(page.locator('.z-kbd')).toBeVisible();
  await page.keyboard.type(`${base.replace(/^http:\/\//, '')}/get.php?username=${U}&password=${P}&type=m3u_plus`);
  await page.locator('.z-kbd__row:last-child .z-kbd__key').last().click();
  await expect(page.locator('.z-kbd')).toHaveCount(0);
  for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
  await expect(root).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  // "Start watching", first (step 96g1; "Set a PIN now" second), the one viewer's intro's (step 96w), then the live screen.
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('who')).toHaveAttribute('data-zone', 'start', { timeout: 10_000 });
  await page.keyboard.press('Enter');
  const live = page.getByTestId('live');
  await expect(live).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await remote.expectFocus('live/channels/0');
  await remote.press('OK');
  await expect(page.getByTestId('player')).toHaveAttribute('data-playing', '0');
  await expect.poll(() => storedLastKey(page)).not.toBeNull();
  const key = (await storedLastKey(page))!;
  // The player's memory is written at the play: nothing more to wait for.
  return key;
}

/** Phase 2's settings on the stored profile, around the last channel `key` (written from the test copy's gallery). */
function everything(key: string): Record<string, unknown> {
  const minute = Math.floor(Date.now() / 60_000);
  return {
    prayer: {
      city: { id: 104515, label: 'Makkah', country: 'SA', latitude: 21.42664, longitude: 39.82563 },
      method: 'ummAlQura',
      alerts: { fajr: { kind: 'notice' }, dhuhr: { kind: 'notice' }, asr: { kind: 'notice' }, maghrib: { kind: 'notice' }, isha: { kind: 'notice' } },
    },
    hijri: { show: true },
    reminders: [1, 2, 3, 4, 5].map((n) => ({ key, start: minute + 60 * n, end: minute + 60 * n + 30, title: `Programme ${n}` })),
    follows: [{ text: 'news', remind: true }, { text: 'test' }],
    favouriteLists: [{ id: 'e2e-list', name: 'Mine', keys: [key] }],
  };
}
const BARE: Record<string, unknown> = { prayer: null, hijri: null, reminders: null, follows: null, favouriteLists: null };

async function setProfile(context: BrowserContext, fields: Record<string, unknown>, options: Record<string, string>): Promise<void> {
  const page = await context.newPage();
  await page.goto(`${pathToFileURL(path.join(DEV_DIST, 'index.html')).href}?screen=gallery`);
  await expect(page.getByTestId('gallery')).toBeVisible();
  await editProfile(page, fields, options);
  await page.close();
}

/** One cold start: a new page, throttled before it navigates, watched until `WATCH_MS` after its resume. */
async function coldStart(context: BrowserContext, profile: Run['profile']): Promise<Run> {
  const page = await context.newPage();
  await page.addInitScript(recordWorkers);
  const requests: { at: number; url: string }[] = [];
  const onRequest = (request: { url(): string }): void => {
    const url = request.url();
    if (url.indexOf('file:') !== 0) requests.push({ at: Date.now(), url });
  };
  context.on('request', onRequest);
  const unthrottle = await throttle(page, THROTTLE);
  await page.goto(pathToFileURL(path.join(DIST, 'index.html')).href);
  await page.waitForFunction(() => performance.getEntriesByName('lablo:resume').length > 0 && performance.getEntriesByName('lablo:live-ready').length > 0, null, { timeout: 30_000 });
  await page.waitForTimeout(WATCH_MS);
  const log = await readLog(page);
  await unthrottle();
  context.off('request', onRequest);
  await page.close();
  return { ...log, profile, requests: requests.map((r) => ({ at: Math.round(r.at - log.origin), url: r.url })) };
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

test('a cold start to the last channel with everything in: nothing new before the first frame, and the times against the bare profile (step 86b)', async ({ context, page }) => {
  test.setTimeout(240_000);
  expect(existsSync(path.join(DIST, 'index.html')), `${DIST} is missing: run pnpm build:tv before pnpm e2e`).toBe(true);
  const key = await onboardAndPlay(page);
  // The throttle works on this machine: a fixed piece of work runs slower under it.
  const unthrottled = await baseBusyMs(page);
  const stop = await throttle(page, THROTTLE);
  const slowed = await busyMs(page);
  await stop();
  await page.close();

  const runs: Run[] = [];
  for (let i = 0; i < RUNS; i++) {
    await setProfile(context, BARE, { theme: 'dark' });
    runs.push(await coldStart(context, 'bare'));
    await setProfile(context, everything(key), { theme: 'contrast' });
    runs.push(await coldStart(context, 'everything'));
  }
  writeFileSync(path.join(REPORT, 'start-throttled.json'), JSON.stringify({ throttle: THROTTLE, slowdown: slowed / unthrottled, runs }, null, 2));
  const summary = (profile: Run['profile']) => {
    const mine = runs.filter((run) => run.profile === profile);
    return {
      dcl: median(mine.map((run) => run.domContentLoaded)),
      paint: median(mine.map((run) => run.marks['lablo:start-paint'] ?? NaN)),
      resume: median(mine.map((run) => run.marks['lablo:resume'] ?? NaN)),
      liveReady: median(mine.map((run) => run.marks['lablo:live-ready'] ?? NaN)),
      resumes: mine.map((run) => run.marks['lablo:resume'] ?? NaN),
    };
  };
  const bare = summary('bare');
  const all = summary('everything');
  // The numbers before the checks, so a failed run still shows them.
  console.log(`start-throttled at ${THROTTLE}x (measured ${(slowed / unthrottled).toFixed(1)}x): bare ${JSON.stringify(bare)}; everything ${JSON.stringify(all)}`);
  for (const run of runs.slice(0, 2)) console.log(JSON.stringify({ profile: run.profile, marks: run.marks, workers: run.workers, requests: run.requests.filter((r) => r.url.indexOf('blob:') !== 0) }));

  expect(slowed / unthrottled).toBeGreaterThan(2);
  // The profile's settings reached the start: the theme is the profile's (dark, the default, sets no attribute).
  expect(runs.map((run) => run.theme)).toEqual(runs.map((run) => (run.profile === 'bare' ? null : 'contrast')));
  for (const run of runs) {
    const paint = run.marks['lablo:start-paint'];
    expect(paint, `${run.profile}: the start's first frame`).toBeDefined();
    expect(run.marks['lablo:resume'], `${run.profile}: the last channel's stream`).toBeDefined();
    // Before the start's first frame, only the query worker (the profile, then the last channel's check).
    expect(run.workers[0]?.methods.slice(0, 2), `${run.profile}: the first worker`).toEqual(['profile', 'itemsByKey']);
    expect(run.workers[0]!.at).toBeLessThan(paint!);
    const early = run.workers.slice(1).filter((worker) => worker.at < paint!);
    expect(early, `${run.profile}: workers made before the start's first frame at ${paint} ms`).toEqual([]);
    // The rest started after it: the config's and the licence's (`run`), the extras worker (with "Remind me of all"'s scan
    // when a followed text has it), the helpers' listener (step 79b3a).
    expect(run.workers.length, `${run.profile}: ${JSON.stringify(run.workers)}`).toBeGreaterThanOrEqual(5);
    // No request to the API (config, licence, backup, telemetry, sync) or the relay before it either.
    const calls = run.requests.filter((r) => /^https?:\/\/127\.0\.0\.1:(3100|8790)\//.test(r.url));
    expect(calls.filter((r) => r.at < paint!), `${run.profile}: API and relay requests before the start's first frame`).toEqual([]);
  }
  // Everything in costs the start no more than the run-to-run noise: the medians of runs taken in turn
  // (the PC's medians apart by up to 50 ms; 300 ms more on the start path fails, at 6x as on a TV about 2 s).
  expect(all.paint).toBeLessThan(bare.paint * 1.25 + 50);
  expect(all.resume).toBeLessThan(bare.resume * 1.25 + 50);
});
