import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { agree, answerQuestions, lookForBackup, settled, startWatching, toSourceRow, trackErrors, typeInto, welcomeBack } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';
import { answersOnTv } from './tv-answers';

/**
 * Setup's questions by keys, in the app's four languages, on a TV that the config locks (so the free
 * trial is at stake) and that has an ID to give:
 * - a new TV: the terms (agreement.spec.ts walks them), "New here", the trial, "Your choices" with both rows off; Back from each
 *   returns to the one before, and until the last answer the TV asks our servers for nothing but the
 *   config;
 * - the next start asks nothing again;
 * - the same TV wiped, its viewer with Larger text: "I used Lablo on this TV before", "Welcome back",
 *   then the two questions once more, in the words for a TV that had Lablo, every text inside its box;
 *   then the live screen, with the answers just given.
 * Screenshots: artifacts/screenshots/setup-*.png.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const PLAYLIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n#EXTINF:-1 tvg-id="films" group-title="Films",Film Night\nhttp://127.0.0.1:9/live/2.ts\n';

let server: ConfigServer;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});
test.beforeEach(async () => {
  server = await startConfigServer('');
  // The lock on for every TV since yesterday, 42 days of trial. (The licence check fails: the TV counts its own.)
  server.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY) })));
  server.file('/list.m3u', PLAYLIST, 'audio/x-mpegurl');
});
test.afterEach(() => server.close());

const title = async (page: Page): Promise<string> => stripIsolates((await page.getByTestId('onboarding-title').textContent()) ?? '');

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(SHOTS, `setup-${name}.png`), animations: 'disabled' });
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

for (const { locale, tag, words, at, trial } of [
  { locale: 'en-US', tag: 'en', words: ENGLISH, at: 0, trial: 'Start your 6-week free trial?' },
  { locale: 'ar-SA', tag: 'ar', words: AR, at: 1, trial: 'هل تبدأ فترتك التجريبية المجانية لمدة 6 أسابيع؟' },
  { locale: 'fr-CA', tag: 'fr', words: FR, at: 2, trial: 'Démarrer votre essai gratuit de 6 semaines?' },
  { locale: 'es-US', tag: 'es', words: ES, at: 3, trial: '¿Iniciar su prueba gratuita de 6 semanas?' },
] as const) {
  const rtl = tag === 'ar';

  test(`setup asks about each thing on its own, and again after a wipe, in the words for a TV that had Lablo, with Larger text (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `device=e2e-setup-${tag}&api=${encodeURIComponent(server.origin)}&locale=${locale}`;
    /** What the TV asked our servers for, the config aside. */
    const asked = (): number => server.backup.requests.length + server.licence.requests.length;

    await test.step('a new TV: each question, and Back from it', async () => {
      await page.goto(`/?${query}`);
      const onboarding = page.getByTestId('onboarding');
      await expect(onboarding).toHaveAttribute('data-ready', 'true');
      await remote.expectFocus(`language/languages/${at}`);
      await remote.press('OK');
      await agree(remote, rtl);
      await remote.expectFocus('used/rows/0');
      expect(await title(page)).toBe(words['used.title']);
      await shoot(page, `used-${tag}`);
      await remote.press('OK');
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toBe('trial/actions/0');
      expect(await title(page)).toBe(trial);
      await shoot(page, `trial-${tag}`);
      // Nothing is answered by looking: on to "Your choices" with "Not now", and Back through every screen.
      await remote.go(rtl ? 'LEFT' : 'RIGHT', 'trial/actions/1');
      await remote.go('OK', 'choices/actions/0');
      for (const row of ['choice-backup', 'choice-reports']) await expect(page.getByTestId(row)).toHaveAttribute('data-on', 'false');
      await remote.go('BACK', 'trial/actions/1');
      await remote.go('BACK', 'used/rows/0');
      await remote.go('BACK', 'agree/actions/0');
      await remote.go('BACK', `language/languages/${at}`);
      await remote.press('OK');
      await agree(remote, rtl);
      await remote.expectFocus('used/rows/0');
      await remote.press('OK');
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^trial\/actions\/[01]$/);
      if ((await remote.focusPath()) === 'trial/actions/1') await remote.go(rtl ? 'RIGHT' : 'LEFT', 'trial/actions/0');
      // The trial, and the backup; the reports stay off.
      await answerQuestions(remote, rtl);
      await remote.expectFocus('source/types/0');
      expect(asked()).toBe(0);
      await toSourceRow(remote, 'm3u');
      await remote.go('OK', 'form/fields/0');
      await typeInto(remote, onboarding, 'playlist', `${server.origin.replace(/^http:\/\//, '')}/list.m3u`);
      await remote.go('DOWN', 'form/fields/2');
      await remote.go('DOWN', 'form/actions/0');
      await settled(await startWatching(remote, onboarding, 20_000));
      expect(await answersOnTv(page)).toEqual({ trialId: true, backup: true, reports: false });
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '42');
    });

    await test.step('the next start asks nothing; Larger text is in the backup', async () => {
      await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?${query}`);
      await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await expect(page.getByTestId('onboarding')).toHaveCount(0);
      await remote.expectFocus('live/channels/0');
      await appIdle(page);
      expect(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup())).toBe('sent');
      expect(server.backup.blobs.size).toBe(1);
    });

    await test.step('wiped: the look-up, then both questions in the words for a TV that had Lablo', async () => {
      await wipe(page);
      const before = server.licence.requests.length;
      await lookForBackup(remote, query);
      const seen: string[] = [];
      await welcomeBack(remote, rtl, 'allow', async (screen) => {
        seen.push(screen);
        await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
        if (screen === 'trial') {
          expect(await title(page)).toBe(words['trial.beforeTitle']);
          await expect(page.getByTestId('action-0')).toHaveText(words['trial.beforeYes']);
        } else {
          expect(await title(page)).toBe(words['choices.title']);
          await expect(page.getByTestId('choice-backup')).toContainText(words['choices.backupBefore']);
        }
        // (Past the focus ring's and the rows' short transitions.)
        await page.waitForTimeout(300);
        expect(await misfits(page), screen).toEqual([]);
        await shoot(page, `before-${screen}-${tag}`);
        expect(await answersOnTv(page)).toEqual(screen === 'trial' ? {} : { trialId: true });
        expect(server.licence.requests.length).toBe(before);
      });
      expect(seen).toEqual(['trial', 'choices']);
      const live = page.getByTestId('live');
      await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
      await remote.expectFocus('live/channels/0');
      await expect(live).toContainText('Family News');
      expect(await answersOnTv(page)).toEqual({ trialId: true, backup: true, reports: false });
      // The answers stayed on the way: the copy is kept, and the trial counts.
      expect(server.backup.blobs.size).toBe(1);
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', /^4[12]$/);
    });

    // (The stand-in's licence check answers 503, and the playlist's streams go to a closed port.)
    expect(errors.filter((e) => !/Failed to load resource|ERR_UNSAFE_PORT/.test(e))).toEqual([]);
  });
}
