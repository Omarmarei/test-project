import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { deriveHouseholdKey, newHouseholdCode, toBase64Url } from '@lablo/crypto';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { settled, startWatching, toSourceRow, toSourceTypes, trackErrors, typeInto } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { fromSettingsRow, goSettingsRow, openSettings } from './settings-rows';
import { misfits, misfitsSaying } from './text-fit';
import { answerOnTv, answerShare, answersOnTv } from './tv-answers';
import { moveTo, openTvs, text, tvOn } from './two-tvs';

/**
 * A TV in a country where Lablo isn't offered: the config's `offer` lists the open countries, and
 * `?store-country=` is the country the TV's own store names.
 *
 * - **Setup stops after the language**, before the terms (en, ar, fr, es, and with Larger text): why, the language's
 *   button and "Exit", and our servers are asked for nothing but the config. The same TV goes on
 *   once its country is on the list.
 * - **The list comes late**, while a playlist's link is being typed: setup goes back to that screen.
 * - **A TV set up before**, which said yes to the backup, the reports and the sync: in two minutes
 *   and once the app is hidden nothing of the three goes out, the three rows say why, getting
 *   on a Lablo code doesn't ask about sharing, and turning the backup off still deletes our copy. The same
 *   walk in an open country sends all three and asks, so the silence is the country's.
 * Screenshots: artifacts/screenshots/not-offered-*.png.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const PLAYLIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n#EXTINF:-1 tvg-id="films" group-title="Films",Film Night\nhttp://127.0.0.1:9/live/2.ts\n';
const SENDS = ['backup', 'telemetry', 'sync'] as const;
type Sent = Record<(typeof SENDS)[number], number>;
const NOTHING: Sent = { backup: 0, telemetry: 0, sync: 0 };

let server: ConfigServer;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});
test.beforeEach(async () => {
  server = await startConfigServer('');
  server.file('/list.m3u', PLAYLIST, 'audio/x-mpegurl');
  openIn(['EG', 'US']);
});
test.afterEach(() => server.close());

/** The config every TV's trial counts under, Lablo offered in `countries`. */
function openIn(countries: readonly string[]): void {
  server.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY), offer: { countries } })));
}

/** Every request for the backup, the reports and the sync from now on, the page's and its workers'. */
function countSends(page: Page): Sent {
  const sent: Sent = { ...NOTHING };
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    for (const send of SENDS) if (pathname === `/v1/${send}` || pathname.startsWith(`/v1/${send}/`)) sent[send] += 1;
  });
  return sent;
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(SHOTS, `not-offered-${name}.png`), animations: 'disabled' });
}

/** The start's config run has ended (the app took its answer). */
async function configTaken(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.config()?.status ?? null)).toBe('fresh');
}

const idle = (page: Page): Promise<boolean> => page.evaluate(() => (window.__LABLO_TEST__?.configIdle() ?? false) && (window.__LABLO_TEST__?.backupIdle() ?? false));
const title = async (page: Page): Promise<string> => stripIsolates((await page.getByTestId('onboarding-title').textContent()) ?? '');

for (const { locale, tag, words, at } of [
  { locale: 'en-US', tag: 'en', words: ENGLISH, at: 0 },
  { locale: 'ar-SA', tag: 'ar', words: AR, at: 1 },
  { locale: 'fr-CA', tag: 'fr', words: FR, at: 2 },
  { locale: 'es-US', tag: 'es', words: ES, at: 3 },
] as const) {
  test(`setup stops after the language where Lablo isn't offered, and goes on once it is (${locale})`, async ({ page }) => {
    const errors = trackErrors(page);
    const sent = countSends(page);
    const exits: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('exitApp()')) exits.push(message.text());
    });
    const remote = new RemoteDriver(page);
    const url = `/?device=e2e-not-offered&api=${encodeURIComponent(server.origin)}&locale=${locale}&store-country=SA`;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

    await test.step('the language picked: why setup stops, its two buttons, every text in its box', async () => {
      await page.goto(url);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      await configTaken(page);
      await remote.expectFocus(`language/languages/${at}`);
      await remote.go('OK', 'closed/actions/0');
      expect(await title(page)).toBe(words['onboarding.closedTitle']);
      expect(await text(page, 'closed-body')).toBe(words['onboarding.closedBody']);
      expect([await text(page, 'action-0'), await text(page, 'action-1')]).toEqual([words['onboarding.closedLanguage'], words['exit.confirm']]);
      expect(await misfits(page)).toEqual([]);
      await shoot(page, `setup-${tag}`);
      await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
      expect(await misfits(page)).toEqual([]);
      await shoot(page, `setup-${tag}-large`);
      await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
    });

    await test.step('"Language" and Back both return to the language; "Exit" leaves', async () => {
      await remote.go('OK', `language/languages/${at}`);
      await remote.go('OK', 'closed/actions/0');
      await remote.go('BACK', `language/languages/${at}`);
      await remote.go('OK', 'closed/actions/0');
      await remote.go(next, 'closed/actions/1');
      expect(exits).toEqual([]);
      await remote.press('OK');
      await expect.poll(() => exits.length).toBe(1);
    });

    // Nothing asked of our servers but the config: no look-up, no licence check, no trial.
    await expect.poll(() => idle(page)).toBe(true);
    expect(sent).toEqual(NOTHING);
    expect(server.licence.requests).toEqual([]);
    expect(server.requests()).toBeGreaterThan(0);

    await test.step('the next start, its country on the list now: setup goes on', async () => {
      openIn(['EG', 'SA']);
      await page.goto(url);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      await configTaken(page);
      await remote.expectFocus(`language/languages/${at}`);
      await remote.go('OK', 'agree/points/0');
    });
    expect(errors).toEqual([]);
  });
}

test('the list comes while a playlist is being typed: setup goes back to why it stops, and nothing is sent', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  const sent = countSends(page);
  const remote = new RemoteDriver(page);
  // Our server out of reach at the start, so setup goes on with no list.
  let reachable = false;
  await page.route('**/v1/config', (route) => (reachable ? route.continue() : route.abort()));
  const onboarding = await toSourceTypes(remote, `device=e2e-not-offered&api=${server.origin}&locale=en-US&store-country=SA`, 'allow');
  expect(server.requests()).toBe(0);
  await toSourceRow(remote, 'm3u');
  await remote.go('OK', 'form/fields/0');
  await remote.press('OK');
  await expect(onboarding).toHaveAttribute('data-editing', 'onboarding-playlist');
  await page.keyboard.type('127.0.0.1/li');

  reachable = true;
  // The schedule's next run, brought forward.
  expect((await page.evaluate(() => window.__LABLO_TEST__!.refreshConfig()))?.status).toBe('fresh');
  await remote.expectFocus('closed/actions/0', 15_000);
  await expect(onboarding).toHaveAttribute('data-editing', '');
  expect(await text(page, 'closed-body')).toBe(ENGLISH['onboarding.closedBody']);
  // Back is the language, not the form.
  await remote.go('BACK', 'language/languages/0');
  await remote.go('OK', 'closed/actions/0');
  await expect.poll(() => idle(page)).toBe(true);
  expect(sent).toEqual(NOTHING);
  expect(errors.filter((e) => !/net::ERR_FAILED/.test(e))).toEqual([]);
});

/** The TV holds a Lablo code (`kv`'s `licence.household`), as after it was removed from Your TVs. */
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

/** The page hidden, as a TV hides the app, or shown again (the browser platform reads `document.hidden`). */
function hide(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

for (const { country, offered, locale, large } of [
  { country: 'SA', offered: false, locale: 'en-US', large: false },
  { country: 'SA', offered: false, locale: 'en-US', large: true },
  { country: 'SA', offered: false, locale: 'ar-SA', large: false },
  { country: 'SA', offered: false, locale: 'ar-SA', large: true },
  { country: 'US', offered: true, locale: 'en-US', large: false },
] as const) {
  test(offered ? 'the same TV in an open country: all three are sent, and a Lablo code asks about sharing' : `a TV set up before, which said yes to everything: nothing is sent, the rows say why, a "no" still deletes the backup (${locale}, ${large ? 'Larger text' : 'normal text'})`, async ({ page }) => {
    test.setTimeout(180_000);
    const tv = tvOn('the TV', page, locale);
    const { remote, words, next, errors } = tv;
    const tag = large ? `${tv.tag}-large` : tv.tag;
    /** The words of the screen's own direction: Arabic's, or the other three languages'. */
    const said = (key: string): string[] => (tv.tag === 'ar' ? [AR] : [ENGLISH, FR, ES]).map((catalog: Readonly<Record<string, string>>) => catalog[key]!);
    await page.clock.install();
    const query = `device=e2e-not-offered&api=${server.origin}&locale=${locale}`;

    await test.step('set up while no country is known: every question a yes, a Lablo code kept, the sync a yes', async () => {
      const onboarding = await toSourceTypes(remote, query, 'all');
      const code = newHouseholdCode();
      await keepHousehold(page, { code, key: toBase64Url(await deriveHouseholdKey(code)) });
      await answerOnTv(page, ['sync'], true);
      await toSourceRow(remote, 'm3u');
      await remote.go('OK', 'form/fields/0');
      await typeInto(remote, onboarding, 'playlist', `${server.origin.replace(/^http:\/\//, '')}/list.m3u`);
      await remote.go('DOWN', 'form/fields/2');
      await remote.go('DOWN', 'form/actions/0');
      await settled(await startWatching(remote, onboarding, 20_000));
      // A copy on our server, to see it deleted later.
      expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toMatch(/^(sent|same)$/);
      expect(server.backup.blobs.size).toBe(1);
    });

    // The next start is in `country`, with a change to back up.
    await restartWith(page, { parental: { adult: false }, player: { options: { largeText: large ? 'on' : 'off' } } }, `/?${query}&store-country=${country}`);
    await settled(page.getByTestId('live'), 20_000);
    await configTaken(page);
    const sent = countSends(page);

    await test.step('two minutes of the app, then hidden', async () => {
      for (let i = 0; i < 12; i += 1) {
        await page.clock.fastForward(10_000);
        await expect.poll(() => idle(page), { timeout: 20_000 }).toBe(true);
      }
      await hide(page, true);
      await expect.poll(() => idle(page), { timeout: 20_000 }).toBe(true);
      await hide(page, false);
      expect(await answersOnTv(page)).toEqual({ trialId: true, backup: true, reports: true, sync: true });
      if (offered) for (const send of SENDS) expect(sent[send], send).toBeGreaterThan(0);
      else expect(sent).toEqual(NOTHING);
    });

    await test.step(offered ? 'this TV added to its Lablo code: whether to share is asked' : 'this TV added to its Lablo code: no question about sharing; Your TVs says why the sync is quiet', async () => {
      server.licence.household = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
      await openSettings(remote, next);
      await remote.go('OK', 'licence/actions/0');
      await remote.go(next, 'licence/actions/1');
      expect(await text(page, 'licence-add')).toBe(words['licence.add']);
      await remote.press('OK');
      if (offered) await answerShare(remote, true, next);
      await remote.expectFocus('licence-code/actions/0', 60_000);
      await remote.go('OK', 'licence/actions/1');
      await expect(page.getByTestId('licence-share')).toHaveCount(0);
      if (offered) return;
      await openTvs(tv, 1);
      await moveTo(remote, 'licence-tvs/sync/0');
      await expect(page.getByTestId('licence-sync')).toHaveAttribute('data-line', 'not-offered');
      expect(await text(page, 'licence-sync-line')).toBe(words['licence.syncNotOffered']);
      expect(await misfitsSaying(page, 'licence-sync-line', said('licence.syncNotOffered'))).toEqual([]);
      await shoot(page, `sync-${tag}`);
      await remote.press('BACK');
      await expect.poll(() => remote.focusPath()).toMatch(/^licence\/actions\//);
    });

    if (!offered) {
      await test.step("the reports' row says why, and turned off says nothing is sent", async () => {
        await goSettingsRow(remote, 'BACK', 'licence');
        await fromSettingsRow(remote, 'licence', 'telemetry');
        expect([await text(page, 'settings-telemetry-value'), await text(page, 'settings-telemetry-hint')]).toEqual([words['settings.telemetryOn'], words['settings.notOffered']]);
        expect(await misfitsSaying(page, 'settings-telemetry-hint', said('settings.notOffered'))).toEqual([]);
        await shoot(page, `reports-${tag}`);
        await remote.press('OK');
        await expect.poll(() => text(page, 'settings-telemetry-value')).toBe(words['settings.telemetryOff']);
        expect(await text(page, 'settings-telemetry-hint')).toBe(words['settings.telemetryOffHint']);
      });

      await test.step('the backup\'s page says why; turned off, our copy is deleted and nothing else is asked', async () => {
        await fromSettingsRow(remote, 'telemetry', 'backup');
        await remote.go('OK', 'backup/switch/0');
        await expect(page.getByTestId('backup')).toHaveAttribute('data-status', 'ready');
        expect(await text(page, 'backup-line')).toBe(words['settings.notOffered']);
        expect(await misfitsSaying(page, 'backup-line', said('settings.notOffered'))).toEqual([]);
        await shoot(page, `backup-${tag}`);
        expect(sent).toEqual(NOTHING);
        const before = server.backup.requests.length;
        await remote.press('OK');
        await remote.expectFocus('backup-confirm/actions/1');
        await remote.go(next === 'RIGHT' ? 'LEFT' : 'RIGHT', 'backup-confirm/actions/0');
        await remote.go('OK', 'backup/switch/0');
        await expect(page.getByTestId('backup')).toHaveAttribute('data-on', 'false');
        await expect(page.getByTestId('backup')).toHaveAttribute('data-busy', '');
        expect(server.backup.requests.slice(before).map((r) => `${r.method} ${r.status}`)).toEqual(['DELETE 200']);
        expect(server.backup.blobs.size).toBe(0);
        expect(await text(page, 'backup-line')).toBe(words['backup.offNothing']);
      });
      await expect.poll(() => idle(page)).toBe(true);
      expect([sent.telemetry, sent.sync]).toEqual([0, 0]);
      expect(await answersOnTv(page)).toEqual({ trialId: true, backup: false, reports: false, sync: true });
    }
    // (The licence checks answer 503 and the stand-in has no sync; the streams' port 9 is refused by the browser.)
    expect(errors.filter((e) => !/status of (503|404)|net::ERR_UNSAFE_PORT/.test(e))).toEqual([]);
  });
}
