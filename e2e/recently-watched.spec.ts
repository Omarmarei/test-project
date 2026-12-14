import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { catalog, ordered, rows } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The live rail's "Recently watched" (RELAY step 92b), by keys: three channels played from "All
 * channels" come first on the rail, newest first, once the list is back on top after the player
 * ("All channels" stays on show meanwhile); a fourth goes on top; one played from the entry itself
 * moves first, the list's focus with it. A relaunch keeps the entry (the profile's channels).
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

/** The rail's chips as `label count`. */
async function chips(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^=chip-]')).map(
      (chip) => `${chip.querySelector('.z-chip__label')?.textContent ?? ''} ${chip.querySelector('.z-chip__count')?.textContent ?? ''}`,
    ),
  );
}

/** The list's channel names as drawn. */
/**
 * OK on a row: the player, its bar on "Previous channel" while it has a channel to go back to, else
 * on the next button, never on the dim one (step 96b). Each play here moves "Recently watched", and
 * a list change may drop PRE-CH's channel, so the button's own state says which. True: it was dim.
 */
async function play(page: Page, remote: RemoteDriver): Promise<boolean> {
  await remote.press('OK');
  await expect.poll(() => remote.focusPath()).toMatch(/^player\/actions\/[01]$/);
  const dim = (await page.getByTestId('player-previous').getAttribute('aria-disabled')) === 'true';
  await remote.expectFocus(`player/actions/${dim ? 1 : 0}`);
  return dim;
}

async function names(page: Page): Promise<string[]> {
  return (await rows(page)).map((r) => stripIsolates(r.name));
}

for (const [locale, words] of [
  ['en-US', ENGLISH],
  ['ar-SA', AR],
] as const) {
  test(`"Recently watched": three channels newest first, a fourth on top, one played from it moves first (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const ar = locale === 'ar-SA';
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const name = page.getByTestId('player-name');
    const label = words['live.recent'];
    const all = (await chips(page))[0]!;
    // Nothing played yet: no entry, "All channels" first.
    expect(stripIsolates(all)).toContain(words['category.all']);
    await expect(live).toHaveAttribute('data-category', '0');

    // Three channels of "All channels", one after the other.
    for (let i = 0; i < 3; i += 1) {
      await remote.expectFocus(`live/channels/${i}`);
      const dim = await play(page, remote);
      // (The first play has nothing to go back to.)
      if (i === 0) expect(dim).toBe(true);
      await expect(name).toHaveText(ordered[i]!.name);
      await remote.go('BACK', `live/channels/${i}`);
      // Back on top: the entry comes first, "All channels" stays on show.
      await expect(page.getByTestId('chip-0').locator('.z-chip__label')).toHaveText(label);
      await expect(page.getByTestId('chip-0').locator('.z-chip__count')).toHaveText(String(i + 1));
      await expect(live).toHaveAttribute('data-category', '1');
      if (i === 0) {
        // The rail's remembered place moved with "All channels": the arrow to the rail finds it, not the new entry.
        await remote.go(ar ? 'RIGHT' : 'LEFT', 'live/rail/1');
        await remote.go(ar ? 'LEFT' : 'RIGHT', 'live/channels/0');
      }
      if (i < 2) await remote.go('DOWN', `live/channels/${i + 1}`);
    }
    await remote.go('BACK', 'live/rail/1');
    await remote.go('UP', 'live/rail/0');
    await remote.go('OK', 'live/channels/0');
    await expect(live).toHaveAttribute('data-category', '0');
    await expect.poll(() => names(page)).toEqual([ordered[2]!.name, ordered[1]!.name, ordered[0]!.name]);
    await page.screenshot({ path: path.join(SHOTS, `recently-watched-${locale}.png`), animations: 'disabled' });

    // A fourth from "All channels": on top.
    await remote.go('BACK', 'live/rail/0');
    await remote.go('DOWN', 'live/rail/1');
    await remote.go('OK', 'live/channels/0');
    for (let i = 1; i <= 3; i += 1) await remote.go('DOWN', `live/channels/${i}`);
    await play(page, remote);
    await expect(name).toHaveText(ordered[3]!.name);
    await remote.go('BACK', 'live/channels/3');
    await expect(page.getByTestId('chip-0').locator('.z-chip__count')).toHaveText('4');
    await remote.go('BACK', 'live/rail/1');
    await remote.go('UP', 'live/rail/0');
    await remote.go('OK', 'live/channels/0');
    await expect.poll(() => names(page)).toEqual([ordered[3]!.name, ordered[2]!.name, ordered[1]!.name, ordered[0]!.name]);

    // One played from "Recently watched" itself moves first, the focus with it.
    await remote.go('DOWN', 'live/channels/1');
    await remote.go('DOWN', 'live/channels/2');
    await play(page, remote);
    await expect(name).toHaveText(ordered[1]!.name);
    // (Back lands on row 2, and the re-read moves the focus to row 0 within milliseconds.)
    await remote.press('BACK');
    await expect.poll(() => names(page)).toEqual([ordered[1]!.name, ordered[3]!.name, ordered[2]!.name, ordered[0]!.name]);
    await remote.expectFocus('live/channels/0');
    await expect(live).toHaveAttribute('data-category', '0');

    // A relaunch plays the last channel from its own group (after "Recently watched" and "All
    // channels" on the rail), on its row there; the entry is still there, first.
    const last = ordered[1]!;
    const groups = catalog.liveCategories.filter((c) => ordered.some((ch) => ch.categoryId === c.id));
    const group = groups.findIndex((c) => c.id === last.categoryId);
    const row = ordered.filter((ch) => ch.categoryId === last.categoryId).indexOf(last);
    await page.reload();
    await remote.expectFocus('player/actions/1');
    await expect(name).toHaveText(last.name);
    await remote.go('BACK', `live/channels/${row}`);
    await settled(live);
    await expect(page.getByTestId('chip-0').locator('.z-chip__label')).toHaveText(label);
    await expect(page.getByTestId('chip-0').locator('.z-chip__count')).toHaveText('4');
    await expect(live).toHaveAttribute('data-category', String(group + 2));
    // (The mock's streams never play.)
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });
}
