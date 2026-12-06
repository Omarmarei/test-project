import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings } from './settings-rows';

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
        await remote.expectFocus('player/actions/0');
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
}
