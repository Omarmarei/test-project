import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { xtreamKey } from '@lablo/core';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { REMINDER, answerTip, expectAnswer, expectShown, pushAlert } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { chips, toLastEntry } from './parental-steps';
import { pinFields, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';

/**
 * The themes (RELAY step 82a2), on the mock's panel, in en-US and ar-SA.
 *
 * Checked, for each theme kept in `player.options.theme` (none for dark): at the start, `<html
 * data-theme>` and the page's drawn colours (the body's background and text, and the surface
 * token) are the theme's (tokens.css); in the player they are the dark theme's, as for anything
 * over it (an alert, the PIN pad: they sit in the same page); back on the live screen, the theme's
 * again. The palettes' contrast is unit-tested (test/ui-tokens.test.ts). The preview is off, so
 * the page paints its own background on the live screen.
 *
 * Screenshots of the live screen, Settings and the player in each theme, for checking by eye
 * (step 82a3): artifacts/screenshots/themes/.
 *
 * Settings › "Appearance" (step 82b), in both languages: its row after "Player", the theme changed
 * there shown at once (`data-theme`, the colours) and kept in the profile, "Larger text" on the
 * same page, and a restart on the kept theme.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots/themes');

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace('http://', '');
});

test.afterAll(async () => {
  await app.close();
});

const THEMES = ['dark', 'light', 'contrast', 'black'] as const;
type Theme = (typeof THEMES)[number];

interface Colours {
  readonly bg: string;
  readonly text: string;
  readonly surface: string;
}

/** Each theme's page background, text and `--color-surface` (tokens.css). */
const COLOURS: Record<Theme, Colours> = {
  dark: { bg: 'rgb(11, 15, 20)', text: 'rgb(232, 238, 245)', surface: '#141b24' },
  light: { bg: 'rgb(233, 237, 242)', text: 'rgb(14, 22, 32)', surface: '#f7f9fb' },
  contrast: { bg: 'rgb(0, 0, 0)', text: 'rgb(255, 255, 255)', surface: '#0d0d0d' },
  black: { bg: 'rgb(0, 0, 0)', text: 'rgb(232, 238, 245)', surface: '#0a0d10' },
};

/** While the player shows: the page is clear over the picture, and the colours are dark's. */
const IN_PLAYER: Colours = { ...COLOURS.dark, bg: 'rgba(0, 0, 0, 0)' };

/** The page's drawn background and text, and the surface token the cascade gives the body. */
function colours(page: Page): Promise<Colours> {
  return page.evaluate(() => {
    const body = getComputedStyle(document.body);
    return { bg: body.backgroundColor, text: body.color, surface: body.getPropertyValue('--color-surface').trim() };
  });
}

/** A text as drawn, its isolates taken out. */
async function text(page: Page, selector: string): Promise<string> {
  return stripIsolates((await page.locator(selector).first().textContent()) ?? '');
}

/** The profile's `player.options` (absent: `null`), read from IndexedDB. */
function storedOptions(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const player = (req.result as { doc?: { player?: { options?: Record<string, unknown> } } } | undefined)?.doc?.player;
            resolve(player?.options ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** No channel played last (the start stays on the live screen), and no preview. */
function player(theme: Theme): Record<string, unknown> {
  const options: Record<string, string> = { preview: 'off' };
  if (theme !== 'dark') options['theme'] = theme;
  return { last: null, containers: {}, redirects: {}, tracks: {}, options };
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`each theme colours the app, and the player stays dark (${locale}, step 82a2)`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const html = page.locator('html');
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    for (const theme of THEMES) {
      await test.step(`${theme}: the live screen and Settings in its colours`, async () => {
        await restartWith(page, { player: player(theme) }, `/?locale=${locale}`);
        await remote.expectFocus('live/channels/0', 20_000);
        await settled(page.getByTestId('live'));
        // An Arabic TV's first start after a play (the first theme's): the prayer offer (step 96j3); "Not now".
        if (tag === 'ar' && THEMES.indexOf(theme) === 1) await answerTip(page, 'prayer-offer', () => remote.press('BACK'));
        if (theme === 'dark') await expect(html).not.toHaveAttribute('data-theme');
        else await expect(html).toHaveAttribute('data-theme', theme);
        expect(await colours(page)).toEqual(COLOURS[theme]);
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${theme}-live.png`), animations: 'disabled' });
        await openSettings(remote, next);
        await settled(page.getByTestId('settings-screen'));
        expect(await colours(page)).toEqual(COLOURS[theme]);
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${theme}-settings.png`), animations: 'disabled' });
        await remote.go('BACK', 'live/header/5');
        await remote.go('DOWN', 'live/channels/0');
      });

      await test.step(`${theme}: the player in the dark colours, then the theme's again`, async () => {
        await remote.press('OK');
        await remote.expectFocus('player/actions/1');
        await expect(html).toHaveAttribute('data-player', 'on');
        expect(await colours(page)).toEqual(IN_PLAYER);
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${theme}-player.png`), animations: 'disabled' });
        await remote.press('BACK');
        await expect(html).toHaveAttribute('data-player', 'off');
        await expect.poll(() => remote.focusPath()).toMatch(/^live\//);
        expect(await colours(page)).toEqual(COLOURS[theme]);
      });
    }

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test(`Settings › "Appearance" changes the theme at once and keeps it (${locale}, step 82b)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const html = page.locator('html');
    const words = tag === 'ar' ? AR : ENGLISH;
    const theme = page.getByTestId('player-settings-theme');
    /** The theme row's value: kept on the row, in its words, on `<html>`, in the page's colours and in the profile (none for dark). */
    const shows = async (value: Theme): Promise<void> => {
      await expect(theme).toHaveAttribute('data-value', value);
      expect(await text(page, '[data-testid=player-settings-theme-value]')).toBe(words[`appearance.theme.${value}`]);
      if (value === 'dark') await expect(html).not.toHaveAttribute('data-theme');
      else await expect(html).toHaveAttribute('data-theme', value);
      expect(await colours(page)).toEqual(COLOURS[value]);
      await expect.poll(async () => (await storedOptions(page))?.['theme'] ?? null).toBe(value === 'dark' ? null : value);
    };
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    await restartWith(page, { player: player('dark') }, `/?locale=${locale}`);
    await remote.expectFocus('live/channels/0', 20_000);
    await settled(page.getByTestId('live'));

    await test.step('the row after "Player", its page on Dark', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      expect(await text(page, '[data-testid=settings-appearance] .settings__name')).toBe(words['settings.appearance']);
      expect(await text(page, '[data-testid=settings-appearance] .settings__hint')).toBe(words['settings.appearanceHint']);
      await remote.go('UP', settingsRow('player'));
      await remote.go('DOWN', settingsRow('appearance'));
      await remote.go('OK', 'appearance/rows/0');
      expect(await text(page, '[data-testid=appearance] .settings__title')).toBe(words['settings.appearance']);
      expect(await text(page, '[data-testid=player-settings-theme] .settings__hint')).toBe(words['appearance.themeHint']);
      await expect(page.locator('[data-testid=appearance] [role=menu]')).toHaveAttribute('data-count', '6');
      await shows('dark');
    });

    await test.step('each theme at once, the reading end key or OK stepping it; the end key stops at Black', async () => {
      await remote.press(next);
      await shows('light');
      await page.screenshot({ path: path.join(SHOTS, `${tag}-appearance-light.png`), animations: 'disabled' });
      await remote.press('OK');
      await shows('contrast');
      await page.screenshot({ path: path.join(SHOTS, `${tag}-appearance-contrast.png`), animations: 'disabled' });
      await remote.press('OK');
      await shows('black');
      await remote.press(next);
      await shows('black');
      await remote.expectFocus('appearance/rows/0');
    });

    await test.step('"Larger text" on this page too, kept beside the theme', async () => {
      const large = page.getByTestId('player-settings-largeText');
      await remote.go('DOWN', 'appearance/rows/1');
      await expect(large).toHaveAttribute('data-value', 'off');
      await remote.press('OK');
      await expect(large).toHaveAttribute('data-value', 'on');
      await expect(html).toHaveAttribute('data-large-text', 'on');
      await expect.poll(() => storedOptions(page)).toEqual({ preview: 'off', theme: 'black', largeText: 'on' });
      await remote.press('OK');
      await expect(html).not.toHaveAttribute('data-large-text', 'on');
      await remote.go('BACK', settingsRow('appearance'));
    });

    await test.step('a restart keeps the theme; Dark again keeps none', async () => {
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await settled(page.getByTestId('live'));
      await expect(html).toHaveAttribute('data-theme', 'black');
      expect(await colours(page)).toEqual(COLOURS.black);
      await openSettings(remote, next);
      await toSettingsRow(remote, 'appearance');
      await remote.go('OK', 'appearance/rows/0');
      await shows('black');
      // Round from the last: Dark, the default, kept as no word at all.
      await remote.press('OK');
      await shows('dark');
      await page.goto(`/?locale=${locale}`);
      await remote.expectFocus('live/channels/0', 20_000);
      await expect(html).not.toHaveAttribute('data-theme');
      expect(await colours(page)).toEqual(COLOURS.dark);
    });

    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}

/** A PIN kept in the profile, so "Locked groups" opens the pad on it. */
const PIN = '2580';

/** Two viewers: every start opens on "Who's watching?" (step 81c). */
const TWO_VIEWERS = [
  { id: 'main', name: null, colour: 0, kind: 'adult' },
  { id: 'two', name: 'Sam', colour: 4, kind: 'adult', data: { favourites: [], progress: {}, shows: {}, channels: [] } },
];

/** One viewer, as after onboarding: the start opens on the live screen. */
const ONE_VIEWER = [TWO_VIEWERS[0]];

/**
 * A channel's logo drawn for a dark background, as many providers' are: white art on a clear
 * ground. The mock's own logos are 1x1 PNGs, which show nothing to look at.
 */
const WHITE_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
  '<rect x="40" y="40" width="240" height="100" rx="18" fill="none" stroke="#fff" stroke-width="10"/>' +
  '<text x="160" y="110" font-size="52" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fff">TV 1</text></svg>';

/** A picture's plate (`--color-plate`, step 82a3) and the text on it (`--color-on-scrim`), as drawn. */
const PLATE: Record<'light' | 'contrast' | 'black', { background: string; color: string }> = {
  light: { background: 'rgb(29, 39, 51)', color: 'rgb(232, 238, 245)' },
  contrast: { background: 'rgb(26, 26, 26)', color: 'rgb(232, 238, 245)' },
  black: { background: 'rgb(21, 27, 34)', color: 'rgb(232, 238, 245)' },
};

/** The background and text colour drawn for `selector`'s first match. */
function ground(page: Page, selector: string): Promise<{ background: string; color: string }> {
  return page.locator(selector).first().evaluate((box) => {
    const style = getComputedStyle(box);
    return { background: style.backgroundColor, color: style.color };
  });
}

/** Two programmes to come (home's "Coming up for you"): one on a channel with a logo, one without (108: its name). */
function reminders(): unknown[] {
  const now = Date.now();
  const at = (ms: number): number => Math.floor(ms / 60_000);
  return [
    { key: xtreamKey('s1', 'live', 101), start: at(now + 90 * 60_000), end: at(now + 150 * 60_000), title: 'Clock and Tone' },
    { key: xtreamKey('s1', 'live', 108), start: at(now + 26 * 3_600_000), end: at(now + 27 * 3_600_000), title: 'Evening test card' },
  ];
}

/**
 * Every other screen in the light, contrast and black themes, for checking by eye (step 82a3): an
 * alert over the live screen, the guide and its menu, a programme's details, movies and a film,
 * series and a show, home (its logos white art, as a provider's), search with results, the app's
 * own keyboard, the PIN pad, two Settings pages, "Who's watching?" and the Viewers page. In English
 * only: a theme's colours are the same in both directions, and the walk above checks Arabic. Dark's
 * screens are the text-fit spec's (artifacts/screenshots/text-fit/). Onboarding is always dark (a
 * first start has no profile). Screenshots: artifacts/screenshots/themes/en-<theme>-<screen>.png.
 */
test('every screen in each theme, for checking by eye (en-US, step 82a3)', async ({ page }) => {
  test.setTimeout(600_000);
  const locale = 'en-US';
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await page.route(/\/images\/channel-\d+\.png$/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: WHITE_LOGO }));
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
  await settled(live);

  const focus = (): Promise<string> => page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
  const moved = async (key: Parameters<RemoteDriver['press']>[0], prefix: RegExp): Promise<void> => {
    await remote.press(key);
    await expect.poll(focus, { timeout: 10_000 }).toMatch(prefix);
  };
  /** A start on the live screen (`query` added): the theme is the profile's. */
  const fresh = async (query = ''): Promise<void> => {
    await page.goto(`/?locale=${locale}${query}`);
    await expect.poll(focus, { timeout: 20_000 }).toMatch(/^live\//);
    await settled(page.getByTestId('live'));
  };
  /** From the live list to the header's button `index`. */
  const header = async (index: number): Promise<void> => {
    await moved('UP', /^live\/header\//);
    for (let i = Number((await focus()).split('/')[2]); i < index; i += 1) await remote.go('RIGHT', `live/header/${i + 1}`);
    for (let i = Number((await focus()).split('/')[2]); i > index; i -= 1) await remote.go('LEFT', `live/header/${i - 1}`);
  };

  for (const theme of ['light', 'contrast', 'black'] as const) {
    const look = async (screen: string): Promise<void> => {
      // Past the focus ring's and the rows' short transitions.
      await page.waitForTimeout(300);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.screenshot({ path: path.join(SHOTS, `en-${theme}-${screen}.png`), animations: 'disabled' });
    };

    await test.step(`${theme}: an alert, the guide and a programme's details`, async () => {
      await restartWith(page, { player: player(theme), parental: pinFields(PIN), reminders: reminders(), viewers: ONE_VIEWER }, `/?locale=${locale}`);
      await expect.poll(focus, { timeout: 20_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      await pushAlert(page, REMINDER);
      await expectShown(page, 'reminder');
      await look('alert');
      await remote.press('OK');
      await expectAnswer(page, 'reminder', 'watch');
      await header(0);
      await moved('OK', /^guide\//);
      await look('guide');
      await moved('OK', /^guide-now\//);
      await look('guide-menu');
      await moved('BACK', /^guide\//);
      await remote.press('RIGHT');
      await moved('OK', /^programme\//);
      await expect(page.getByTestId('programme-body')).toHaveAttribute('data-status', 'read', { timeout: 10_000 });
      await look('programme');
    });

    await test.step(`${theme}: movies and a film, series and a show, home`, async () => {
      await fresh();
      await header(1);
      await moved('OK', /^movies\//);
      await look('movies');
      expect(await ground(page, '.z-tile')).toEqual(PLATE[theme]);
      await moved('OK', /^movie\//);
      await look('movie');
      expect(await ground(page, '.movie__poster')).toEqual(PLATE[theme]);
      await fresh();
      await header(2);
      await moved('OK', /^series\//);
      await look('series');
      await moved('OK', /^show\//);
      await look('show');
      expect(await ground(page, '.show__poster')).toEqual(PLATE[theme]);
      await fresh();
      await header(3);
      await moved('OK', /^home\//);
      await settled(page.getByTestId('home-screen'));
      // The logo on its tile (step 82a3's plate), not the channel's name.
      await expect(page.getByTestId('home-coming-0').locator('img')).toBeVisible({ timeout: 10_000 });
      await look('home');
      expect(await ground(page, '[data-testid=home-coming-0]')).toEqual(PLATE[theme]);
      // The name of a channel with no logo, on the plate too.
      expect(await ground(page, '[data-testid=home-coming-1] .home__programme-channel')).toEqual({ ...PLATE[theme], background: 'rgba(0, 0, 0, 0)' });
      // "Get more from Lablo" last (step 96q1).
      for (let i = 0; i < 6 && !/^home\/more\//.test(await focus()); i += 1) await remote.press('DOWN');
      await remote.expectFocus('home/more/0');
      await look('home-more');
    });

    await test.step(`${theme}: search, the own keyboard and the PIN pad`, async () => {
      await fresh();
      await header(4);
      await moved('OK', /^search\//);
      const root = page.getByTestId('search-screen');
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-editing', 'search-field');
      await page.keyboard.type('test');
      await expect(root).toHaveAttribute('data-answered', /.+/);
      await settled(root);
      await remote.press('OK');
      await look('search');
      await fresh('&keyboard=own');
      await header(4);
      await moved('OK', /^search\//);
      await remote.press('OK');
      await expect(page.locator('.z-kbd')).toBeVisible();
      await look('keyboard');
      await fresh();
      await toLastEntry(remote, false, (await chips(page)).length);
      await remote.go('OK', 'pin/pad/0');
      await look('pin-pad');
    });

    await test.step(`${theme}: Settings › Sources and Player`, async () => {
      await fresh();
      await openSettings(remote, 'RIGHT');
      await moved('OK', /^sources\//);
      await expect(page.getByTestId('sources')).toHaveAttribute('data-status', 'ready');
      await look('sources');
      await fresh();
      await openSettings(remote, 'RIGHT');
      await toSettingsRow(remote, 'player');
      await remote.go('OK', 'player-settings/rows/0');
      await look('player-settings');
    });

    await test.step(`${theme}: "Who's watching?" and the Viewers page`, async () => {
      await restartWith(page, { viewers: TWO_VIEWERS }, `/?locale=${locale}`);
      await remote.expectFocus('who/viewers/0', 20_000);
      await look('who');
      await remote.press('OK');
      await expect.poll(focus, { timeout: 20_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      await openSettings(remote, 'RIGHT');
      await toSettingsRow(remote, 'viewerList');
      await remote.go('OK', 'viewer-list/rows/0');
      await look('viewers');
    });
  }

  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});
