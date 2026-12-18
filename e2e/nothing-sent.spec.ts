import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, newHouseholdCode, toBase64Url } from '@lablo/crypto';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { doc, startConfigServer } from './config-server';
import { settled, startWatching, toSourceRow, toSourceTypes, trackErrors, typeInto } from './onboard';
import { RemoteDriver } from './remote-driver';
import { answerOnTv, answersOnTv } from './tv-answers';

/**
 * A TV sends nothing of its own accord until it says yes: "Not now" in setup, a playlist added, the
 * live screen, two minutes of the app's clock, then the app hidden (which sends at once what is
 * pending): no request for the backup, the usage reports or the sync. The TV holds a Lablo code, so
 * the sync has somewhere to go.
 *
 * The same walk on a TV that said yes to each sees all three, so the first one's silence is the
 * answers' and not the walk's. Every request the page and its workers make is counted, by path.
 */

const PLAYLIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n#EXTINF:-1 tvg-id="films" group-title="Films",Film Night\nhttp://127.0.0.1:9/live/2.ts\n';
const DAY = 86_400_000;
const SENDS = ['backup', 'telemetry', 'sync'] as const;
type Send = (typeof SENDS)[number];

/** The TV holds a Lablo code (`kv`'s `licence.household`), as after "Make a Lablo code". */
function keepHousehold(page: Page, household: { code: string; key: string }): Promise<void> {
  return page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, 'licence.household');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    household,
  );
}

/** The page hidden, as a TV hides the app (the browser platform reads `document.hidden`). */
function hide(page: Page): Promise<void> {
  return page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/** No worker of the app's in the database: every run it started has ended. */
function idle(page: Page): Promise<boolean> {
  return page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false));
}

for (const yes of [false, true]) {
  test(yes ? 'the same walk on a TV that said yes: the backup, the reports and the sync are all sent' : '"Not now", a playlist, two minutes, the app hidden: no backup, no report, no sync leaves the TV', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // A licence rule of 60 days on: every TV is free today and checks its licence, which makes the TV's key the sync needs.
    const server = await startConfigServer(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() + 60 * DAY) })));
    server.file('/list.m3u', PLAYLIST, 'audio/x-mpegurl');
    try {
      const sent: Record<Send, number> = { backup: 0, telemetry: 0, sync: 0 };
      let licenceChecks = 0;
      page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        for (const send of SENDS) if (pathname === `/v1/${send}` || pathname.startsWith(`/v1/${send}/`)) sent[send] += 1;
        if (pathname === '/v1/licence/check') licenceChecks += 1;
      });
      await page.clock.install();
      // (With an ID to give: nothing may look under it, or send a number made from it, before a yes.)
      const query = `device=e2e-nothing-sent&api=${server.origin}&locale=en-US`;

      // A first start up to the questions, so the TV has a database: its Lablo code, and what this TV answers.
      await toSourceTypes(remote, query, yes ? 'all' : 'not-now');
      const code = newHouseholdCode();
      await keepHousehold(page, { code, key: toBase64Url(await deriveHouseholdKey(code)) });
      if (yes) await answerOnTv(page, ['sync'], true);

      // The walk: the same answers again, a playlist, the live screen.
      const onboarding = await toSourceTypes(remote, query, yes ? 'all' : 'not-now');
      await toSourceRow(remote, 'm3u');
      await remote.go('OK', 'form/fields/0');
      await typeInto(remote, onboarding, 'playlist', `${server.origin.replace(/^http:\/\//, '')}/list.m3u`);
      await remote.go('DOWN', 'form/fields/2');
      await remote.go('DOWN', 'form/actions/0');
      await settled(await startWatching(remote, onboarding, 20_000));

      // Two minutes of the app's clock, 10 seconds at a time: a timer set by an answer gets its turn too.
      for (let i = 0; i < 12; i += 1) {
        await page.clock.fastForward(10_000);
        await expect.poll(() => idle(page), { timeout: 20_000 }).toBe(true);
      }
      await hide(page);
      await expect.poll(() => idle(page), { timeout: 20_000 }).toBe(true);

      // The app was at work meanwhile: its licence check went out.
      expect(licenceChecks).toBeGreaterThan(0);
      if (yes) {
        for (const send of SENDS) expect(sent[send], send).toBeGreaterThan(0);
        expect(await answersOnTv(page)).toEqual({ trialId: true, backup: true, reports: true, sync: true });
      } else {
        expect(sent).toEqual({ backup: 0, telemetry: 0, sync: 0 });
        // The three that setup asks were answered; the sync never was, which is a no.
        expect(await answersOnTv(page)).toEqual({ trialId: false, backup: false, reports: false });
      }
    } finally {
      await server.close();
    }
    // (The stand-in has no sync: the yes walk's is refused with a 404. The streams' port 9 is refused by the browser.)
    expect(errors.filter((e) => e.indexOf('net::ERR_UNSAFE_PORT') === -1 && !(yes && /status of 404/.test(e)))).toEqual([]);
  });
}
