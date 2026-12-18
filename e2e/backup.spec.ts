import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { devSignedAnswer } from '../tools/engines/src/config';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addM3uAndWatch, agree, answerQuestions, lookForBackup, trackErrors, welcomeBack } from './onboard';
import { RemoteDriver } from './remote-driver';
import { fromSettingsRow, goSettingsRow, openSettings, toSettingsRow } from './settings-rows';
import { answersOnTv } from './tv-answers';

/**
 * The backup's look-up and upload in the app (RELAY step 32c2), against the stand-in API on the
 * test's config server (`?api=`), with a test device ID (`?device=`, the browser platform's):
 * - "New here" looks for nothing: no request, whatever the TV's ID; a source added, an upload sends
 *   the profile (`PUT`, after the first send's `GET`);
 * - the TV wiped (the `lablo` database deleted from the gallery page, which starts no data
 *   worker), "I used Lablo on this TV before" shows "Looking for your backup" (its `GET` held), then
 *   the app starts again: "Welcome back" in the profile's language, "Your choices", the live screen.
 *   The backup brings no answer of this TV's: nothing is sent before they are given;
 * - "Continue" with the backup left off deletes the server's copy, as the screen says;
 * - a copy whose lists hold entries that don't read (step 98f2): the ones that do come back, and
 *   Settings › Sources and › Guides list them; the next upload sends the lists as they are now;
 * - "Skip" ends the look-up, and so does none found: the two rows again, nothing kept;
 * - without `?device=` there is nothing to look under: the rows say so, and nothing is asked.
 * Screenshots in English and Arabic go to artifacts/screenshots.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DEVICE = 'e2e-tv-32c2';
const PLAYLIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n#EXTINF:-1 tvg-id="films" group-title="Films",Film Night\nhttp://127.0.0.1:9/live/2.ts\n';

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function withServer(run: (server: ConfigServer) => Promise<void>): Promise<void> {
  const server = await startConfigServer(devSignedAnswer(doc()));
  server.file('/list.m3u', PLAYLIST, 'audio/x-mpegurl');
  try {
    await run(server);
  } finally {
    await server.close();
  }
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

/** No config run and no backup worker in the database. */
async function appIdle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false))).toBe(true);
}

/** The TV's app data wiped: the database deleted from a page that opens none. */
async function wipe(page: Page): Promise<void> {
  await appIdle(page);
  await page.goto('/?screen=gallery');
  const result = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const request = indexedDB.deleteDatabase('lablo');
        request.onsuccess = () => resolve('ok');
        request.onerror = () => resolve('error');
        request.onblocked = () => resolve('blocked');
      }),
  );
  expect(result).toBe('ok');
}

/** The profile's sources (their names), read from IndexedDB once the app has opened it. */
function storedNames(page: Page): Promise<string[] | null> {
  return page.evaluate(
    () =>
      new Promise<string[] | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('profile')) {
            db.close();
            resolve(null);
            return;
          }
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const record = req.result as { doc: { sources?: { name: string }[] } } | undefined;
            resolve(record === undefined ? null : (record.doc.sources ?? []).map((s) => s.name));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** Puts `broken` around the profile's sources and guides, as a copy from elsewhere may hold them. */
function breakLists(page: Page, broken: unknown[]): Promise<void> {
  return page.evaluate(
    (odd) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('profile', 'readwrite');
          const store = tx.objectStore('profile');
          const req = store.get('current');
          req.onsuccess = () => {
            const record = req.result as { doc: { sources: unknown[]; guides: unknown[] } };
            record.doc.sources = odd.concat(record.doc.sources, odd);
            record.doc.guides = odd.concat({ id: 'g9', url: 'http://127.0.0.1:9/guide.xml' }, odd);
            store.put(record);
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    broken,
  );
}

const SAYS = {
  en: { looking: 'Looking for your backup', welcome: 'Welcome back', locale: 'en-US' },
  ar: { looking: 'جارٍ البحث عن نسختك الاحتياطية', welcome: 'مرحبًا بعودتك', locale: 'ar-SA' },
} as const;

// The backup's language, and the TV's at the restore: an English TV restoring an Arabic backup
// loads ar.js before "Welcome back" (RELAY step 84a2).
for (const [language, tv, keeps] of [
  ['en', 'en', true],
  ['ar', 'ar', false],
  ['ar', 'en', true],
] as const) {
  const name = tv === language ? language : `${language}-on-${tv}`;
  test(`"I used Lablo on this TV before" brings the profile back after a wipe, "Welcome back" in its language; the backup ${keeps ? 'kept' : 'deleted'} as answered (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await withServer(async (server) => {
      const query = `device=${DEVICE}&api=${server.origin}&locale=${SAYS[language].locale}`;
      const link = `${server.origin.replace(/^http:\/\//, '')}/list.m3u`;

      // "New here": nothing is looked for, though the TV has an ID to give.
      await addM3uAndWatch(remote, link, query);
      expect(server.backup.requests).toEqual([]);

      // An upload now (the schedule's would come 60 s on): the first send asks GET, then PUT.
      expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');
      expect(server.backup.requests.map((r) => `${r.method} ${r.status} ${r.token}`)).toEqual(['GET 404 false', 'PUT 200 true']);
      const lookupId = server.backup.requests[0]!.lookupId;
      expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('same');
      expect(server.backup.requests).toHaveLength(2);

      await wipe(page);
      const release = server.backup.holdGets();
      await lookForBackup(remote, `device=${DEVICE}&api=${server.origin}&locale=${SAYS[tv].locale}`);
      // Looking, in the language just picked: the TV's.
      const onboarding = page.getByTestId('onboarding');
      await expect(onboarding).toHaveAttribute('data-language', tv);
      await expect(page.getByTestId('onboarding-title')).toHaveText(SAYS[tv].looking);
      // scrypt done, the GET held: the screen waits. It asks under the ID the upload used.
      await expect.poll(() => server.backup.held()).toBe(1);
      expect(await page.evaluate(() => window.__LABLO_TEST__!.backupIdle())).toBe(false);
      await shoot(page, `backup-looking-${name}`);
      release();

      const start = page.getByTestId('backup-start');
      await expect(start).toHaveAttribute('data-screen', 'welcome');
      await expect(start).toHaveAttribute('data-language', language);
      await expect(start).toHaveAttribute('data-sources', '1');
      await expect(page.getByTestId('backup-title')).toHaveText(SAYS[language].welcome);
      await expect(page.locator('html')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
      await shoot(page, `backup-welcome-${name}`);

      // What this TV answers is in no backup: "Your choices" comes next, by itself after 5 s, and nothing is sent before it.
      await answerQuestions(remote, language === 'ar', keeps ? 'allow' : 'not-now', async (screen) => {
        expect(screen).toBe('choices');
        await expect(onboarding).toHaveAttribute('data-language', language);
        await expect(page.getByTestId('step-dots')).toHaveCount(0);
        await shoot(page, `backup-choices-${name}`);
        expect(await answersOnTv(page)).toEqual({});
        expect(server.backup.requests.slice(2).map((r) => `${r.method} ${r.status} ${r.lookupId === lookupId}`)).toEqual(['GET 200 true']);
      });
      const live = page.getByTestId('live');
      await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await expect(live).toContainText('Family News');
      await remote.expectFocus('live/channels/0');
      // The restored last channel doesn't play by itself. (The focused channel's preview may play in its box: it starts
      // once the focus rests, step 67b.)
      await expect(page.getByTestId('player')).toHaveCount(0);
      expect(await storedNames(page)).toEqual(['127.0.0.1']);
      await shoot(page, `backup-restored-live-${name}`);
      await appIdle(page);
      expect(await answersOnTv(page)).toEqual({ backup: keeps, reports: false });
      if (keeps) {
        // The next upload sends nothing new (the send record came with the restore).
        expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toMatch(/^(same|sent)$/);
        expect(server.backup.blobs.has(lookupId)).toBe(true);
      } else {
        expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('off');
        expect(server.backup.requests.slice(3).map((r) => `${r.method} ${r.status}`)).toEqual(['DELETE 200']);
        expect(server.backup.blobs.has(lookupId)).toBe(false);
      }
    });
    expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1)).toEqual([]);
  });
}

test('a copy whose lists hold entries that don’t read comes back with the ones that do, listed in Settings (step 98f2)', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withServer(async (server) => {
    const query = `device=${DEVICE}&api=${server.origin}&locale=en-US`;
    await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query);
    await appIdle(page);
    await breakLists(page, [null, {}, { id: 's8', type: 'm3u', name: 'Odd', url: 5, added: 1 }, { id: 's9', type: 'xtream', name: 'Odd', added: 1 }]);
    expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');

    await wipe(page);
    await lookForBackup(remote, query);
    await expect(page.getByTestId('backup-start')).toHaveAttribute('data-sources', '1', { timeout: 20_000 });
    await welcomeBack(remote, false);
    const live = page.getByTestId('live');
    await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    await expect(live).toContainText('Family News');

    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'sources');
    await remote.press('OK');
    const sources = page.getByTestId('sources');
    await expect(sources).toHaveAttribute('data-status', 'ready');
    await expect(sources).toHaveAttribute('data-count', '1');
    await remote.expectFocus('sources/sources/0');
    await goSettingsRow(remote, 'BACK', 'sources');
    await fromSettingsRow(remote, 'sources', 'guides');
    await remote.press('OK');
    const guides = page.getByTestId('guides');
    await expect(guides).toHaveAttribute('data-status', 'ready');
    await expect(guides).toHaveAttribute('data-count', '1');
    await expect(page.getByTestId('guide-0-link')).toContainText('127.0.0.1:9/guide.xml');

    await appIdle(page);
    expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');
    expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('same');
  });
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1)).toEqual([]);
});

test('"Skip", and a look-up that finds nothing, go back to the two rows: nothing kept, and the next try looks again', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withServer(async (server) => {
    const release = server.backup.holdGets();
    await lookForBackup(remote, `device=${DEVICE}&api=${server.origin}&locale=en-US`);
    await expect.poll(() => server.backup.held()).toBe(1);
    await remote.go('OK', 'used/rows/1');
    await expect(page.getByTestId('used-notice')).toHaveCount(0);
    release();
    await appIdle(page);
    // Again: none on the server.
    await remote.press('OK');
    await expect(page.getByTestId('used-notice')).toHaveAttribute('data-notice', 'none', { timeout: 20_000 });
    await expect(page.getByTestId('used-notice')).toContainText('No backup was found for this TV.');
    await remote.expectFocus('used/rows/0');
    await shoot(page, 'backup-used-none-en');
    await appIdle(page);
    // Onboarding's language, and no source.
    expect(await storedNames(page)).toEqual([]);
    expect(await answersOnTv(page)).toEqual({});
  });
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1 && !/status of 404/.test(e))).toEqual([]);
});

test('startup.js not loaded (step 81c1): no "Welcome back", but the questions all the same, then the live screen', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withServer(async (server) => {
    const query = `device=${DEVICE}&api=${server.origin}&locale=en-US`;
    await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query);
    await appIdle(page);
    expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');
    await wipe(page);
    let asked = 0;
    await page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (route) => {
      asked += 1;
      return route.abort();
    });
    await lookForBackup(remote, query);
    await answerQuestions(remote, false, 'allow', undefined, 30_000);
    await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
    expect(asked).toBe(1);
  });
  // (The aborted file's own console line.)
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1 && !/Failed to load resource/.test(e))).toEqual([]);
});

test('a TV that gives no ID: the rows say so, and nothing is asked of the server', async ({ page }) => {
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await withServer(async (server) => {
    await page.goto(`/?api=${server.origin}&locale=en-US`);
    await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
    await remote.press('OK');
    await agree(remote, false);
    await remote.expectFocus('used/rows/0');
    await remote.go('DOWN', 'used/rows/1');
    await remote.press('OK');
    await expect(page.getByTestId('used-notice')).toHaveAttribute('data-notice', 'no-id');
    await remote.expectFocus('used/rows/0');
    await appIdle(page);
    expect(server.backup.requests).toEqual([]);
  });
  expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1)).toEqual([]);
});
