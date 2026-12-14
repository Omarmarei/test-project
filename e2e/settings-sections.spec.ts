import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_FIRST, SETTINGS_SHOWN, fromSettingsRow, openSettings, settingsRow, shownSettingsRows } from './settings-rows';

/**
 * Settings in sections (RELAY step 96d, G1), in English and Arabic: the list opens under the
 * heading "Channels"; four rows down, the heading "Watching" shows over "Player"; "Language" is six
 * presses from the top (twelve before); a triangle at the list's end edge says more rows lie below,
 * and one at the top once the list has scrolled; Arabic mirrors its place. The focus paths stay
 * `settings/items/<n>` (headings are not rows), and the list says its order in `data-items`.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** A heading's words, without the bidi isolates. */
async function heading(page: Page, section: string): Promise<string> {
  return stripIsolates((await page.getByTestId(`settings-section-${section}`).textContent()) ?? '');
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Settings: six sections with headings, Language six presses down, the "more" triangles (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const menu = page.locator('[data-testid=settings] .settings__items');
    const down = page.getByTestId('settings-more-down');
    const up = page.getByTestId('settings-more-up');

    await test.step('the list opens on "Channels": its heading above the first row, more rows below', async () => {
      await openSettings(remote, next);
      await remote.expectFocus(SETTINGS_FIRST);
      expect(await shownSettingsRows(remote)).toEqual(SETTINGS_SHOWN);
      expect(await heading(page, 'channels')).toBe(words['settings.section.channels']);
      // Six rows in view: "Channels"' four, then "Watching"'s first two under its heading; "Family" is below.
      await expect(page.locator('[data-testid=settings] .settings__row')).toHaveCount(6);
      await expect(page.locator('[data-testid=settings] .settings__section')).toHaveCount(2);
      await expect(page.getByTestId('settings-section-family')).toHaveCount(0);
      await expect(down).toHaveCount(1);
      await expect(up).toHaveCount(0);
      // Headings are not rows: the focus engine counts the rows alone.
      await expect(menu).toHaveAttribute('data-count', String(SETTINGS_SHOWN.length));
      await page.screenshot({ path: path.join(SHOTS, `settings-sections-${tag}-top.png`), animations: 'disabled' });
    });

    await test.step('four rows down: "Watching" over "Player"', async () => {
      for (let i = 1; i <= 4; i += 1) await remote.go('DOWN', `settings/items/${i}`);
      expect(settingsRow('player')).toBe('settings/items/4');
      await expect(page.getByTestId('settings-player')).toHaveAttribute('data-state', 'focused');
      expect(await heading(page, 'watching')).toBe(words['settings.section.watching']);
      // "Watching" sits right above "Player" in the list's own order.
      const order = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid=settings] .settings__items > *')).map((e) => e.getAttribute('data-testid') ?? ''),
      );
      expect(order[order.indexOf('settings-player') - 1]).toBe('settings-section-watching');
    });

    await test.step('"Language" is six presses from the top', async () => {
      await remote.go('DOWN', 'settings/items/5');
      await remote.go('DOWN', 'settings/items/6');
      expect(settingsRow('language')).toBe('settings/items/6');
      await expect(page.getByTestId('settings-language')).toHaveAttribute('data-state', 'focused');
      // The window's first row keeps its section's heading, so the rows in view say where they are.
      const first = await page.evaluate(() => document.querySelector('[data-testid=settings] .settings__items > *')?.getAttribute('data-testid') ?? '');
      expect(first).toMatch(/^settings-section-/);
    });

    await test.step('the last row: "This TV", the triangle at the top, none at the bottom; Arabic mirrors its place', async () => {
      await fromSettingsRow(remote, 'language', SETTINGS_SHOWN[SETTINGS_SHOWN.length - 1]!);
      expect(await heading(page, 'tv')).toBe(words['settings.section.tv']);
      await expect(up).toHaveCount(1);
      await expect(down).toHaveCount(0);
      // At the list's end edge: `left: 1224px` in English, `right: 1224px` once rtlcss mirrors it.
      const place = await up.evaluate((e) => ({ left: getComputedStyle(e).left, right: getComputedStyle(e).right }));
      if (tag === 'ar') expect(place.right).toBe('1224px');
      else expect(place.left).toBe('1224px');
      const box = await up.boundingBox();
      const list = await menu.boundingBox();
      expect(box).not.toBeNull();
      expect(list).not.toBeNull();
      // English: past the rows' middle towards the right; Arabic: towards the left.
      const middle = list!.x + list!.width / 2;
      if (tag === 'ar') expect(box!.x + box!.width).toBeLessThan(middle);
      else expect(box!.x).toBeGreaterThan(middle);
      await page.screenshot({ path: path.join(SHOTS, `settings-sections-${tag}-bottom.png`), animations: 'disabled' });
    });

    expect(errors).toEqual([]);
  });
}
