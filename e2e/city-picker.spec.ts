import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';

/**
 * The city picker for prayer times (RELAY step 69c2) by keys, in English and Arabic, opened by
 * `__LABLO_TEST__.openCityPicker()` over the live screen (Settings › "Prayer times" opens it from
 * step 69e). cities.js loads on the first open. OK on the field opens the keyboard, and each
 * change of the text lists the cities whose names start with its words, the most people first:
 * - "springfield": five US cities, each with its state where the name repeats in that language
 *   (GeoNames' Arabic spells Illinois' Springfield its own way, so its row has no state);
 * - «مكة» and "mecca": Makkah, in the page's language;
 * - «القدس» and "jerusalem": Jerusalem, under Palestine (step 78y2: a hand-list addition);
 * - "zzzz": no row, and the field's line says so;
 * - "riyadh": OK on the row closes the picker and answers Riyadh's id; the live screen is back
 *   where it was. Back on the field answers null.
 * Every box is inside the title-safe area, no text is cut, and a row reads in the page's direction
 * (the name at its start). Then the app's own keyboard (`?keyboard=own`) types a city.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };
const RIYADH = 108410;

const ROWS = {
  springfield: {
    en: ['Springfield, MO, United States', 'Springfield, MA, United States', 'Springfield, IL, United States', 'Springfield, OR, United States', 'Springfield, OH, United States'],
    ar: ['سبرينغفيلد، MO، الولايات المتحدة', 'سبرينغفيلد، MA، الولايات المتحدة', 'سبرينج فيلد، الولايات المتحدة', 'سبرينغفيلد، OR، الولايات المتحدة', 'سبرينغفيلد، OH، الولايات المتحدة'],
  },
  makkah: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' },
  jerusalem: { en: 'Jerusalem, Palestine', ar: 'القدس، فلسطين' },
  riyadh: { en: 'Riyadh, Saudi Arabia', ar: 'الرياض، السعودية' },
} as const;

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

interface Drawn {
  readonly rows: string[];
  readonly hint: string;
  readonly outside: string[];
  readonly cut: string[];
  /** Whether each row's name is at the row's start (left in English, right in Arabic). */
  readonly nameFirst: boolean[];
}

/** The picker as drawn, read in one go. */
function readPicker(page: Page): Promise<Drawn> {
  return page.evaluate((safe) => {
    const root = document.querySelector('[data-testid=city-picker]')!;
    const rtl = document.documentElement.getAttribute('dir') === 'rtl';
    const outside: string[] = [];
    root.querySelectorAll('.city-picker__header, .city-picker__title, .city-picker__field, .z-field__box, .city-picker__row').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.left < safe.left - 0.5 || r.top < safe.top - 0.5 || r.right > safe.right + 0.5 || r.bottom > safe.bottom + 0.5) outside.push(`${el.className}: ${(el.textContent ?? '').slice(0, 30)}`);
    });
    const cut = Array.from(root.querySelectorAll('.city-picker__title, .z-field__label, .z-field__note, .city-picker__name, .city-picker__where'))
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.className}: ${(el.textContent ?? '').slice(0, 30)}`);
    const rows = Array.from(root.querySelectorAll('.city-picker__row'));
    return {
      rows: rows.map((el) => el.textContent ?? ''),
      hint: root.querySelector('.z-field__note')?.textContent ?? '',
      outside,
      cut,
      nameFirst: rows.map((el) => {
        const name = el.querySelector('.city-picker__name')!.getBoundingClientRect();
        const where = el.querySelector('.city-picker__where')!.getBoundingClientRect();
        return rtl ? name.right > where.right && name.left >= where.right - 1 : name.left < where.left && name.right <= where.left + 1;
      }),
    };
  }, SAFE);
}

/** Opens the picker through the test hook; its answer lands on `window.__picked` (`'waiting'` until then). */
async function openPicker(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __picked: number | null | 'waiting' };
    w.__picked = 'waiting';
    void window.__LABLO_TEST__!.openCityPicker().then((id) => {
      w.__picked = id;
    });
  });
}

const picked = (page: Page): Promise<number | null | 'waiting'> => page.evaluate(() => (window as unknown as { __picked: number | null | 'waiting' }).__picked);

/** OK on the field, its text replaced by `text` on the desktop keyboard; then OK (the keyboard's done: down to the first row, if any). */
async function typeCity(remote: RemoteDriver, root: Locator, text: string, rows: number): Promise<void> {
  await remote.go('OK', 'city-picker/field/0');
  await expect(root).toHaveAttribute('data-editing', 'city-field');
  await remote.page.keyboard.press('Control+A');
  await remote.page.keyboard.press('Backspace');
  await remote.page.keyboard.type(text);
  await expect(root).toHaveAttribute('data-query', text);
  await expect(root).toHaveAttribute('data-count', String(rows));
  await remote.press('OK');
  await expect(root).toHaveAttribute('data-editing', '');
  await remote.expectFocus(rows > 0 ? 'city-picker/results/0' : 'city-picker/field/0');
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : EN;

  test(`the city picker by keys: the field, the rows, a pick and Back (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const before = (await remote.focusPath())!;
    const root = page.getByTestId('city-picker');

    await test.step("cities.js's own loading screen on a slow first load, then the picker", async () => {
      // The dev server serves cities.js's entry as a module: held for 2 s, the loading screen's spinner shows (after 300 ms).
      await page.route(/\/src\/cities\/cities\.ts/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        await route.continue();
      });
      await openPicker(page);
      const loading = page.getByTestId('lazy-loading');
      await expect(loading).toHaveAttribute('data-phase', 'spinner');
      await expect(loading).toHaveAttribute('data-screen', 'cities-loading');
      await remote.expectFocus('city-picker/field/0', 10_000);
      await page.unroute(/\/src\/cities\/cities\.ts/);
    });

    // (The address says no country, so nothing is suggested, step 96t: prayer-settings.spec.ts has a Saudi TV's.)
    await test.step('opens over the live screen on the field: the title, the label and the hint, no rows', async () => {
      await expect(root).toHaveAttribute('data-language', tag);
      await expect(page.locator('.city-picker__title')).toHaveText(words['cities.title']);
      await expect(page.locator('[data-testid=city-picker] .z-field__label')).toHaveText(words['cities.field']);
      const drawn = await readPicker(page);
      expect(drawn.hint).toBe(words['cities.hint']);
      expect(drawn.rows).toEqual([]);
      expect(drawn.outside).toEqual([]);
      expect(drawn.cut).toEqual([]);
      expect(await picked(page)).toBe('waiting');
      await shot(page, `city-picker-${tag}-empty`);
    });

    await test.step('"springfield": five rows, each with its state where the name repeats', async () => {
      await typeCity(remote, root, 'springfield', 5);
      const drawn = await readPicker(page);
      expect(drawn.rows).toEqual(ROWS.springfield[tag]);
      expect(drawn.nameFirst).toEqual([true, true, true, true, true]);
      expect(drawn.outside).toEqual([]);
      expect(drawn.cut).toEqual([]);
      await shot(page, `city-picker-${tag}-springfield`);
      await remote.go('DOWN', 'city-picker/results/1');
      await remote.go('BACK', 'city-picker/field/0');
    });

    await test.step('«مكة» and "mecca": Makkah first, in the page\'s language', async () => {
      await typeCity(remote, root, 'مكة', 1);
      expect((await readPicker(page)).rows).toEqual([ROWS.makkah[tag]]);
      await remote.go('BACK', 'city-picker/field/0');
      await typeCity(remote, root, 'mecca', 1);
      expect((await readPicker(page)).rows).toEqual([ROWS.makkah[tag]]);
      await remote.go('BACK', 'city-picker/field/0');
    });

    await test.step('«القدس» and "jerusalem": Jerusalem, under Palestine (step 78y2)', async () => {
      await typeCity(remote, root, 'القدس', 1);
      const drawn = await readPicker(page);
      expect(drawn.rows).toEqual([ROWS.jerusalem[tag]]);
      expect(drawn.nameFirst).toEqual([true]);
      expect(drawn.cut).toEqual([]);
      await shot(page, `city-picker-${tag}-jerusalem`);
      await remote.go('BACK', 'city-picker/field/0');
      await typeCity(remote, root, 'jerusalem', 1);
      expect((await readPicker(page)).rows).toEqual([ROWS.jerusalem[tag]]);
      await remote.go('BACK', 'city-picker/field/0');
    });

    await test.step('"zzzz": no row, and the field says so', async () => {
      await typeCity(remote, root, 'zzzz', 0);
      const drawn = await readPicker(page);
      expect(drawn.rows).toEqual([]);
      expect(drawn.hint).toBe(words['cities.none']);
      expect(drawn.cut).toEqual([]);
    });

    await test.step('"riyadh": OK on the row answers its id and closes onto the live screen where it was', async () => {
      await typeCity(remote, root, 'riyadh', 1);
      expect((await readPicker(page)).rows).toEqual([ROWS.riyadh[tag]]);
      await remote.go('OK', before);
      await expect.poll(() => picked(page)).toBe(RIYADH);
      await expect(root).toHaveCount(0);
    });

    await test.step('opens again with nothing typed; Back on the field answers null', async () => {
      await openPicker(page);
      await remote.expectFocus('city-picker/field/0');
      await expect(root).toHaveAttribute('data-query', '');
      await expect(root).toHaveAttribute('data-count', '0');
      await remote.go('BACK', before);
      await expect.poll(() => picked(page)).toBeNull();
    });

    expect(errors).toEqual([]);
  });

  test(`the city picker types with the app's own keyboard (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    // (Onboarding types on the desktop's own input: the app's keyboard from the relaunch, which goes straight to the live screen.)
    await page.goto(`/?locale=${locale}&keyboard=own`);
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
    await settled(page.getByTestId('live'));
    const before = (await remote.focusPath())!;
    const root = page.getByTestId('city-picker');
    const keyboard = page.locator('.z-kbd');
    await openPicker(page);
    await remote.expectFocus('city-picker/field/0', 10_000);
    await remote.press('OK');
    await expect(keyboard).toBeVisible();
    await expect(root).toHaveAttribute('data-editing', 'city-field');
    // The keyboard opens on the page's script. English is typed on the desktop's keys; Arabic letters reach a page only as
    // inserted text, which the app's keyboard doesn't take, so «رياض» is typed by its keys (it finds «الرياض»).
    const text = tag === 'ar' ? 'رياض' : 'riyadh';
    if (tag === 'ar') {
      for (const letter of text) await keyboard.locator('.z-kbd__key', { hasText: new RegExp(`^${letter}$`) }).click();
    } else {
      await page.keyboard.type(text);
    }
    await expect(root).toHaveAttribute('data-query', text);
    // («رياض» also starts other Saudi names: Riyadh, the largest, is first.)
    await expect(root).toHaveAttribute('data-count', tag === 'ar' ? '3' : '1');
    await shot(page, `city-picker-${tag}-keyboard`);
    // Done (the last key of the last row) ends the edit and moves to the row.
    await page.locator('.z-kbd__row:last-child .z-kbd__key').last().click();
    await expect(keyboard).toHaveCount(0);
    await remote.expectFocus('city-picker/results/0');
    expect((await readPicker(page)).rows[0]).toBe(ROWS.riyadh[tag]);
    await remote.go('OK', before);
    await expect.poll(() => picked(page)).toBe(RIYADH);
    expect(errors).toEqual([]);
  });
}
