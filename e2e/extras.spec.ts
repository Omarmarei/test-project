import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The extras worker (RELAY step 62b) in the dev app: started by itself after the start's first
 * paint, it scans the guide the mock's Xtream login brought, in Chromium's own IndexedDB, and
 * finds what the page counts in the store itself. No screen uses it yet: the test hook's
 * `scanGuides` asks it.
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

/** The page's own count of the guides' current generations: buckets, programmes, and titles holding `word` (lower case). */
function storeCount(page: Page, word: string): Promise<{ guides: number; buckets: number; programmes: number; matched: number }> {
  return page.evaluate(
    (w) =>
      new Promise<{ guides: number; buckets: number; programmes: number; matched: number }>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['epg_meta', 'epg_buckets'], 'readonly');
          const count = { guides: 0, buckets: 0, programmes: 0, matched: 0 };
          const metas = tx.objectStore('epg_meta').getAll();
          metas.onsuccess = () => {
            for (const meta of metas.result as { epgSrc: string; gen: number }[]) {
              if (meta.gen === 0) continue;
              count.guides++;
              const buckets = tx.objectStore('epg_buckets').getAll(IDBKeyRange.bound([meta.epgSrc, meta.gen], [meta.epgSrc, meta.gen, []]));
              buckets.onsuccess = () => {
                for (const b of buckets.result as { title: string[] }[]) {
                  count.buckets++;
                  count.programmes += b.title.length;
                  for (const title of b.title) if (title.toLowerCase().indexOf(w) !== -1) count.matched++;
                }
              };
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve(count);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    word,
  );
}

test('starts after the first paint by itself, and scans the stored guide as the page counts it', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  // The mock's guide is stored once its refresh has committed.
  await expect.poll(async () => (await storeCount(page, 'clock')).programmes, { timeout: 30_000 }).toBeGreaterThan(0);
  // Started by itself (the dev server serves each worker from its own module URL).
  expect(page.workers().some((w) => w.url().indexOf('extras.worker') !== -1)).toBe(true);

  const stored = await storeCount(page, 'clock');
  expect(stored.matched).toBeGreaterThan(0);
  expect(stored.matched).toBeLessThan(stored.programmes);
  const scan = await page.evaluate(() => window.__LABLO_TEST__!.scanGuides('Clock'));
  expect(scan).toEqual({ guides: stored.guides, buckets: stored.buckets, programmes: stored.programmes, matched: stored.matched, restarts: 0 });
  // Every word, any order: "Clock and Tone".
  expect((await page.evaluate(() => window.__LABLO_TEST__!.scanGuides('tone CLOCK')))!.matched).toBe(stored.matched);
  expect((await page.evaluate(() => window.__LABLO_TEST__!.scanGuides('zzzz')))!.matched).toBe(0);
  // Still one extras worker: the scans used the one already running.
  expect(page.workers().filter((w) => w.url().indexOf('extras.worker') !== -1)).toHaveLength(1);
  expect(errors).toEqual([]);
});
