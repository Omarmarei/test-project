import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The extras worker (RELAY steps 62b and 68c) in the dev app: started by itself after the start's
 * first paint, it scans the guide the mock's Xtream login brought, in Chromium's own IndexedDB,
 * and finds what the page finds in the store itself; the engine then puts the matches on the
 * live channels the guide's channels feed (the mock's `lablo.test1` feeds two). No screen uses it
 * yet: the test hook's `scanGuides` and `guideMatches` ask it.
 */

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** Minutes before now that a programme may have ended and still be scanned (`SCAN_SHIFT_MARGIN`). */
const MARGIN = 36 * 60;

interface Stored {
  guides: number;
  buckets: number;
  programmes: number;
  /** The programmes whose titles hold every word (lower case), with the live channels their guide channel feeds. */
  found: { start: number; end: number; title: string; keys: string[] }[];
}

interface Asked {
  scan: LabloGuideScan | null;
  matches: LabloGuideMatches | null;
  /** The page's clock before and after the two calls (ms). */
  before: number;
  after: number;
  stored: Stored;
}

/**
 * Asks the hook for `text`'s scan and live matches, then reads the store as the page sees it: the
 * guides' current generations, their buckets, and their match tables.
 */
function ask(page: Page, text: string, words: string[]): Promise<Asked> {
  return page.evaluate(
    async ({ text, words }) => {
      const before = Date.now();
      const scan = await window.__LABLO_TEST__!.scanGuides(text);
      const matches = await window.__LABLO_TEST__!.guideMatches(text);
      const after = Date.now();
      const stored = await new Promise<Stored>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['epg_meta', 'epg_buckets', 'epg_channels'], 'readonly');
          const out: Stored = { guides: 0, buckets: 0, programmes: 0, found: [] };
          const metas = tx.objectStore('epg_meta').getAll();
          metas.onsuccess = () => {
            for (const meta of metas.result as { epgSrc: string; gen: number }[]) {
              if (meta.gen === 0) continue;
              out.guides++;
              const feeds: Record<string, string[]> = {};
              const table = tx.objectStore('epg_channels').get([meta.epgSrc, meta.gen]);
              table.onsuccess = () => {
                for (const m of (table.result as { matches: { key: string; channel: string }[] }).matches) (feeds[m.channel] ??= []).push(m.key);
                const buckets = tx.objectStore('epg_buckets').openCursor(IDBKeyRange.bound([meta.epgSrc, meta.gen], [meta.epgSrc, meta.gen, []]));
                buckets.onsuccess = () => {
                  const cursor = buckets.result;
                  if (cursor === null) return;
                  // Keys `[epgSrc, gen, channel, day]`; the 'declared' list sits beside them.
                  const channel = (cursor.key as unknown[])[2];
                  const b = cursor.value as { title?: string[]; start?: Int32Array; end?: Int32Array };
                  if (typeof channel === 'string' && Array.isArray(b.title) && b.start !== undefined && b.end !== undefined) {
                    out.buckets++;
                    out.programmes += b.title.length;
                    b.title.forEach((title, i) => {
                      if (words.every((w) => title.toLowerCase().indexOf(w) !== -1)) out.found.push({ start: b.start![i]!, end: b.end![i]!, title, keys: feeds[channel] ?? [] });
                    });
                  }
                  cursor.continue();
                };
              };
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
          tx.onerror = () => reject(tx.error);
        };
      });
      return { scan, matches, before, after, stored };
    },
    { text, words },
  );
}

/** The scan's counts the store gives at minute `now`. */
function countsAt(stored: Stored, now: number): { guides: number; buckets: number; programmes: number; matched: number } {
  return { guides: stored.guides, buckets: stored.buckets, programmes: stored.programmes, matched: stored.found.filter((p) => p.end > now - MARGIN).length };
}

/** The live matches the store gives at minute `now`: each programme on every channel its guide channel feeds (the mock has no shift), by start then key. */
function liveAt(stored: Stored, now: number): { key: string; start: number; end: number; title: string }[] {
  const out: { key: string; start: number; end: number; title: string }[] = [];
  for (const p of stored.found) if (p.end > now) for (const key of p.keys) out.push({ key, start: p.start, end: p.end, title: p.title });
  return out.sort((a, b) => a.start - b.start || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Checks one text's scan and live matches against the store, at the minute before the calls or after (a programme may end between). */
function check(asked: Asked, cached: boolean): void {
  const minutes = [Math.floor(asked.before / 60_000), Math.floor(asked.after / 60_000)];
  const scan = asked.scan!;
  expect(scan.restarts).toBe(0);
  if (cached) expect({ buckets: scan.buckets, programmes: scan.programmes, cached: scan.cached }).toEqual({ buckets: 0, programmes: 0, cached: asked.stored.guides });
  else expect({ buckets: scan.buckets, programmes: scan.programmes, cached: scan.cached }).toEqual({ buckets: asked.stored.buckets, programmes: asked.stored.programmes, cached: 0 });
  expect(minutes.map((m) => countsAt(asked.stored, m).matched)).toContain(scan.matched);
  expect(scan.guides).toBe(asked.stored.guides);
  const matches = asked.matches!;
  expect(matches.capped).toBe(false);
  expect(minutes.map((m) => JSON.stringify(liveAt(asked.stored, m)))).toContain(JSON.stringify(matches.matches));
}

test('starts after the first paint by itself, scans the stored guide as the page reads it, and puts the matches on live channels', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  // The mock's guide is stored once its refresh has committed.
  await expect.poll(async () => (await ask(page, 'zzzz', ['zzzz'])).stored.programmes, { timeout: 30_000 }).toBeGreaterThan(0);
  // Started by itself (the dev server serves each worker from its own module URL).
  expect(page.workers().some((w) => w.url().indexOf('extras.worker') !== -1)).toBe(true);

  const clock = await ask(page, 'Clock', ['clock']);
  check(clock, false);
  // Some, not all, and on both channels `lablo.test1` feeds.
  expect(clock.scan!.matched).toBeGreaterThan(0);
  expect(clock.scan!.matched).toBeLessThan(clock.stored.programmes);
  expect(clock.stored.found.some((p) => p.keys.length === 2)).toBe(true);
  expect(new Set(clock.matches!.matches.map((m) => m.key)).size).toBeGreaterThan(1);
  // Asked again: the cache answers, nothing read.
  check(await ask(page, 'clock', ['clock']), true);
  // Every word, any order ("Clock and Tone"), and the same words cached under one text.
  const both = await ask(page, 'tone CLOCK', ['clock', 'tone']);
  check(both, false);
  expect(both.scan!.matched).toBe(clock.scan!.matched);
  check(await ask(page, 'Clock Tone', ['clock', 'tone']), true);
  // Arabic: "نشرة الاختبار المسائية".
  const arabic = await ask(page, 'نشرة', ['نشرة']);
  check(arabic, false);
  expect(arabic.scan!.matched).toBeGreaterThan(0);
  // Nothing.
  const none = await ask(page, 'zzzz', ['zzzz']);
  expect(none.scan!.matched).toBe(0);
  expect(none.matches).toEqual({ matches: [], capped: false });
  // Still one extras worker: the scans used the one already running.
  expect(page.workers().filter((w) => w.url().indexOf('extras.worker') !== -1)).toHaveLength(1);
  expect(errors).toEqual([]);
});
