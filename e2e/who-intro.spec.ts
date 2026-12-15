import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { shownAlert, tipsShown } from './alerts';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import type { Consent } from './onboard';
import { fillXtream, settled, toStartButton, trackErrors } from './onboard';
import { catalog, ordered } from './live-rows';
import { playOnce, profileField, startAfterPlay } from './play-steps';
import { appIdle, pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

/**
 * "Who's watching?" introduced once, as setup ends (RELAY step 96w, ux-pass F5), on the mock's
 * panel with `?intro=on` (the dev server shows it only when asked; the store build always).
 *
 * - **English and Arabic:** "Start watching" on the done screen opens the intro: its title and line,
 *   "Me" and "+ Add", the focus on its own "Start watching", every word in its box; the mark stored.
 *   "Me" renamed ("Sami"); "+ Add" makes it the usual picker, with no "Start watching", and OK
 *   starts as the new one. A setup after that asks nothing: the mark is kept. With the mark gone and
 *   "Larger text" on, it shows again, and Back goes on as the main viewer.
 * - **French and Spanish:** every word of it and of its "Rename" in its box, and with "Larger text".
 * - **The start's one tip:** no welcome tour in the intro's own start, and the tour at the next.
 * - **A lock:** "Not now" to the TV's ID where the config locks TVs meets the lock card with no
 *   intro and no mark; "Allow" there (a trial) has the intro.
 * - **What the new one starts with:** nothing of the main viewer's, though main read the main
 *   viewer's channels and places before setup; the header's picture of who watches shows at once.
 * - **Two profiles at setup's end, the mark, or startup.js not loaded:** no intro, the live screen.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const LAST = ordered[2]!;
const MOVIE = catalog.movies[0]!;

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace('http://', '');
  config = await startConfigServer('');
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});

const names = async (page: Page): Promise<string[]> => (await page.locator('[data-testid=who] .who__name').allTextContents()).map(stripIsolates);

/** The stored profile's viewers by name (`null`: none of its own); no list yet is the main viewer alone. */
async function storedNames(page: Page): Promise<(string | null)[]> {
  const viewers = await profileField(page, 'viewers');
  return Array.isArray(viewers) ? viewers.map((v: { name?: string | null }) => v.name ?? null) : [null];
}

/** Setup by keys to the done screen's "Start watching", and OK on it. */
async function finishSetup(remote: RemoteDriver, query: string, consent: Consent = 'allow'): Promise<void> {
  const onboarding = await fillXtream(remote, { host, username: U, password: P }, query, consent);
  await remote.press('OK');
  await expect(onboarding).toHaveAttribute('data-screen', 'done', { timeout: 20_000 });
  await toStartButton(remote, onboarding);
  await remote.press('OK');
}

/** The live screen's list, its requests answered. */
async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await remote.expectFocus('live/channels/0', 20_000);
  await settled(page.getByTestId('live'));
}

/** Home by the live header's fourth button, from the channels' first row: its shelves, once read. */
async function shelvesOnHome(page: Page, remote: RemoteDriver): Promise<string | null> {
  const home = page.getByTestId('home-screen');
  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 3; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.press('OK');
  await expect(home).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  await settled(home);
  return home.getAttribute('data-shelves');
}

/** On the name form: `name` typed, then Save. */
async function typeName(page: Page, remote: RemoteDriver, name: string): Promise<void> {
  const field = page.getByTestId('viewer-name-field');
  await remote.press('OK');
  await expect(field).toHaveAttribute('data-editing', 'true');
  await page.keyboard.type(name);
  await remote.press('OK');
  await expect(field).toHaveAttribute('data-editing', 'false');
  await remote.expectFocus('viewer-name/actions/0');
  await remote.press('OK');
}

for (const { locale, tag, words, forward } of [
  { locale: 'en-US', tag: 'en', words: ENGLISH, forward: 'RIGHT' },
  { locale: 'ar-SA', tag: 'ar', words: AR, forward: 'LEFT' },
] as const) {
  test(`setup ends with "Who's watching?" introduced, once (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `locale=${locale}&intro=on`;
    const shoot = (name: string) => page.screenshot({ path: path.join(SHOTS, `${name}-${tag}.png`), animations: 'disabled' });

    /** The intro as drawn, whatever its tile's name. */
    async function expectIntro(me: string): Promise<void> {
      await expect(page.getByTestId('who-title')).toHaveText(words['viewers.introTitle']);
      await expect(page.getByTestId('who-line')).toHaveText(words['viewers.intro']);
      await expect(page.getByTestId('who-start')).toContainText(words['viewers.introStart']);
      await expect(page.getByTestId('who-forgot')).toHaveCount(0);
      expect(await names(page)).toEqual([me, words['viewers.addTile']]);
      expect(await misfits(page)).toEqual([]);
    }

    await test.step('"Start watching": the one profile, "Me", the focus on "Start watching" again; marked as shown', async () => {
      await finishSetup(remote, query);
      await remote.expectFocus('who/start/0', 20_000);
      await expectIntro(words['viewers.me']);
      await expect(page.getByTestId('live')).toHaveCount(0);
      await expect.poll(() => tipsShown(page)).toEqual(['who-intro']);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await shoot('who-intro');
    });

    await test.step('OK on "Me": its name, "Rename" over it; Back changes nothing; "Sami" is kept', async () => {
      await remote.go('UP', 'who/viewers/0');
      await shoot('who-intro-me');
      await remote.go('OK', 'viewer-name/field/0');
      await expect(page.getByTestId('viewer-name').locator('.z-dialog__title')).toHaveText(words['viewers.rename']);
      expect(stripIsolates((await page.getByTestId('viewer-name').textContent()) ?? '')).toContain(words['viewers.nameHint'].replace('{name}', words['viewers.me']));
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', 'who/viewers/0');
      expect(await names(page)).toEqual([words['viewers.me'], words['viewers.addTile']]);
      await remote.go('OK', 'viewer-name/field/0');
      await typeName(page, remote, 'Sami');
      await remote.expectFocus('who/viewers/0');
      await expect.poll(() => names(page)).toEqual(['Sami', words['viewers.addTile']]);
      await expectIntro('Sami');
      expect(await storedNames(page)).toEqual(['Sami']);
    });

    await test.step('"+ Add": the usual picker, the focus on the new one, no "Start watching"; OK starts as them', async () => {
      await remote.go(forward, 'who/viewers/1');
      await remote.go('OK', 'viewer-name/field/0');
      await expect(page.getByTestId('viewer-name').locator('.z-dialog__title')).toHaveText(words['viewers.add']);
      await typeName(page, remote, 'Nora');
      await expect.poll(() => names(page)).toEqual(['Sami', 'Nora', words['viewers.addTile']]);
      await remote.expectFocus('who/viewers/1');
      await expect(page.getByTestId('who-title')).toHaveText(words['viewers.pickTitle']);
      await expect(page.getByTestId('who-line')).toHaveCount(0);
      await expect(page.getByTestId('who-start')).toHaveCount(0);
      expect(await misfits(page)).toEqual([]);
      await shoot('who-intro-added');
      await remote.press('DOWN');
      await remote.expectFocus('who/viewers/1');
      await remote.press('OK');
      await onLive(page, remote);
      expect(await storedNames(page)).toEqual(['Sami', 'Nora']);
      // The header's picture of who watches: the live screen knows there are two.
      await expect(page.getByTestId('live-who')).toHaveCount(1);
      await page.goto(`/?${query}`);
      await remote.expectFocus('who/viewers/1', 20_000);
      await expect(page.getByTestId('who-start')).toHaveCount(0);
      await remote.press('OK');
      await onLive(page, remote);
    });

    await test.step('setup again with the mark, one profile: the live screen at once', async () => {
      await restartWith(page, { sources: [], viewers: [{ id: 'main', name: null, colour: 0, kind: 'adult' }] }, '/?screen=gallery');
      await finishSetup(remote, query);
      await onLive(page, remote);
      expect(await tipsShown(page)).toEqual(['who-intro']);
    });

    await test.step('with the mark gone and "Larger text" on: the intro, every word in its box; Back goes on', async () => {
      await restartWith(page, { sources: [], tipsShown: [], player: { options: { largeText: 'on' } } }, '/?screen=gallery');
      await finishSetup(remote, query);
      await remote.expectFocus('who/start/0', 20_000);
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await expectIntro(words['viewers.me']);
      await shoot('who-intro-large');
      await remote.press('BACK');
      await onLive(page, remote);
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await expect(page.getByTestId('live-who')).toHaveCount(0);
      expect(await storedNames(page)).toEqual([null]);
    });

    expect(errors).toEqual([]);
  });
}

for (const { locale, tag, words } of [
  { locale: 'fr-CA', tag: 'fr', words: FR },
  { locale: 'es-US', tag: 'es', words: ES },
] as const) {
  test(`the intro's words fit, with "Larger text" too (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `locale=${locale}&intro=on`;
    for (const large of [false, true]) {
      if (large) await restartWith(page, { sources: [], tipsShown: [], player: { options: { largeText: 'on' } } }, '/?screen=gallery');
      await finishSetup(remote, query);
      await remote.expectFocus('who/start/0', 20_000);
      expect(await page.locator('html').getAttribute('data-large-text')).toBe(large ? 'on' : null);
      await expect(page.getByTestId('who-title')).toHaveText(words['viewers.introTitle']);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await misfits(page)).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `who-intro-${tag}${large ? '-large' : ''}.png`), animations: 'disabled' });
      await remote.go('UP', 'who/viewers/0');
      await remote.go('OK', 'viewer-name/field/0');
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', 'who/viewers/0');
      await remote.press('BACK');
      await onLive(page, remote);
    }
    expect(errors).toEqual([]);
  });
}

test("the intro is its start's one tip: no welcome tour after the first play, the tour at the next start", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=en-US&country=US&intro=on&tour=on';
  await finishSetup(remote, query);
  await remote.expectFocus('who/start/0', 20_000);
  await remote.press('OK');
  await onLive(page, remote);
  await playOnce(page, remote);
  await page.waitForTimeout(2_500);
  expect((await shownAlert(page)).id).toBe('');
  expect(await tipsShown(page)).toEqual(['who-intro']);
  await appIdle(page);
  await startAfterPlay(page, remote, `/?${query}`);
  await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 20_000 }).toBe('tip-welcome');
  expect(errors).toEqual([]);
});

for (const consent of ['not-now', 'allow'] as const) {
  test(`where the config locks TVs, ${consent === 'allow' ? '"Allow" (a trial) has the intro' : '"Not now" meets the lock with no intro and no mark'}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // The lock on for every TV since yesterday, a 12-day trial; the licence check fails (503).
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
    const query = `locale=en-US&intro=on&api=${encodeURIComponent(config.origin)}`;
    await finishSetup(remote, query, consent);
    if (consent === 'allow') {
      await remote.expectFocus('who/start/0', 20_000);
      await remote.press('OK');
      await onLive(page, remote);
      expect(await tipsShown(page)).toEqual(['who-intro']);
    } else {
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('who')).toHaveCount(0);
      expect((await tipsShown(page)) ?? []).toEqual([]);
      // Setup again, with "Allow": the lock is still on, so it is met at once, again with no intro.
      await restartWith(page, { sources: [] }, '/?screen=gallery');
      await finishSetup(remote, query);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('who')).toHaveCount(0);
      expect((await tipsShown(page)) ?? []).toEqual([]);
    }
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}

test('two profiles as setup ends: no intro; the picker at the next start', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=en-US&intro=on';
  await finishSetup(remote, query);
  await remote.expectFocus('who/start/0', 20_000);
  await remote.press('OK');
  await onLive(page, remote);
  const viewers = [
    { id: 'main', name: null, colour: 0, kind: 'adult' },
    { id: 'kid', name: 'Lulu', colour: 1, kind: 'kids' },
  ];
  await restartWith(page, { sources: [], tipsShown: [], viewers, parental: { ...pinFields('2468'), adults: false } }, '/?screen=gallery');
  await finishSetup(remote, query);
  await onLive(page, remote);
  expect((await tipsShown(page)) ?? []).toEqual([]);
  await appIdle(page);
  await page.goto(`/?${query}`);
  await remote.expectFocus('who/viewers/0', 20_000);
  expect(await names(page)).toEqual([ENGLISH['viewers.me'], 'Lulu', ENGLISH['viewers.addTile']]);
  expect(errors).toEqual([]);
});

test('the profile added in the intro starts with nothing of the main one\'s; "Me" has it all', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = 'locale=en-US&intro=on';
  await finishSetup(remote, query);
  await remote.expectFocus('who/start/0', 20_000);
  await remote.press('OK');
  await onLive(page, remote);
  // A main viewer with a channel played last and a movie left part way, at setup again (whose source is the TV's second, `s2`).
  await restartWith(
    page,
    {
      sources: [],
      tipsShown: [],
      channels: [{ item: { key: `x:s2:live:${LAST.id}`, src: 's2', kind: 'live', name: LAST.name, url: '' }, number: 3, category: null, index: 2, started: 1 }],
      progress: { [`x:s2:movie:${MOVIE.id}`]: { positionMs: 40_000, lengthMs: 600_000, updated: Date.now() } },
    },
    '/?screen=gallery',
  );
  await finishSetup(remote, query);
  await remote.expectFocus('who/start/0', 20_000);
  expect(await profileField(page, 'sources')).toMatchObject([{ id: 's2' }]);
  await remote.go('UP', 'who/viewers/0');
  await remote.go('RIGHT', 'who/viewers/1');
  await remote.go('OK', 'viewer-name/field/0');
  await typeName(page, remote, 'Nora');
  // (Its tile first: until it is there, "+ Add" is the one at that place, and an OK on it is lost.)
  await expect.poll(() => names(page)).toEqual([ENGLISH['viewers.me'], 'Nora', ENGLISH['viewers.addTile']]);
  await remote.expectFocus('who/viewers/1');
  await remote.press('OK');
  await onLive(page, remote);
  expect(await shelvesOnHome(page, remote)).toBe('movies series more');
  await appIdle(page);
  await page.goto(`/?${query}`);
  await remote.expectFocus('who/viewers/1', 20_000);
  await remote.go('LEFT', 'who/viewers/0');
  await remote.press('OK');
  await onLive(page, remote);
  expect(await shelvesOnHome(page, remote)).toBe('continue channels movies series more');
  expect(errors).toEqual([]);
});

test('startup.js not loaded as setup ends: the live screen, no mark', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  let asked = 0;
  await page.route(/\/src\/startup\/startup\.ts(\?.*)?$/, (route) => {
    asked += 1;
    return route.abort();
  });
  await finishSetup(remote, 'locale=en-US&intro=on');
  await onLive(page, remote);
  expect(asked).toBe(1);
  await expect(page.getByTestId('who')).toHaveCount(0);
  expect((await tipsShown(page)) ?? []).toEqual([]);
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});
