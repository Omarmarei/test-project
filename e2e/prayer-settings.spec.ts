import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import type { Prayer } from '../packages/core/src/prayer-times';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 69e1: Settings › "Prayer times" on the desktop, in English and Arabic, with the
 * clock pinned at 09:00 on 30 November 2026 and the TV's zone Riyadh's:
 * - with no city, the page is the city's row alone ("Choose your city");
 * - OK opens the picker (cities.js loads first); "mecca" and OK on Makkah's row: back on the page,
 *   now ten rows, the city's row as the picker showed it, its country's method (Umm al-Qura);
 * - the profile holds the city (id, labels, coordinates) and the method;
 * - today's six times are core's for those coordinates on that date, rounded to the minute, in the
 *   TV's zone and the page's words (`h:mm AM` / `h:mm ص`);
 * - Isha's page: its intro gives today's time and the computed one; three steps towards the
 *   reading end move it three minutes later; Back: its row shows the moved time and says so;
 * - the method moves to the Muslim World League on the method's row; Back closes the page;
 * - a new start reads them from the profile (main's store): the page opens on the city.
 * Each look fits its boxes (both sizes in text-fit.spec.ts).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;
/** 09:00 in Riyadh (UTC+3, no daylight saving) on 30 November 2026. */
const PINNED = Date.UTC(2026, 10, 30, 6, 0);
const DAY = { year: 2026, month: 11, day: 30 };
const RIYADH_HOURS = 3;
const MAKKAH = 104515;
const LABEL = { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' };
const PRAYERS: readonly Prayer[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

test.use({ timezoneId: 'Asia/Riyadh' });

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

/** A time as the app shows it in Riyadh: rounded to the minute, `h:mm` and the day's half in the page's words. */
function shown(ms: number, tag: 'en' | 'ar'): string {
  const at = new Date(Math.round(ms / MINUTE) * MINUTE + RIYADH_HOURS * 3_600_000);
  const hours = at.getUTCHours();
  const half = hours < 12 ? (tag === 'ar' ? 'ص' : 'AM') : tag === 'ar' ? 'م' : 'PM';
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${half}`;
}

/** The stored prayer settings, read from IndexedDB. */
function storedPrayer(page: Page): Promise<Record<string, unknown> | null> {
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
            const record = req.result as { doc: { prayer?: Record<string, unknown> } } | undefined;
            resolve(record?.doc.prayer ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

const textOf = async (locator: Locator): Promise<string> => stripIsolates((await locator.textContent()) ?? '');

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const forward = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Settings › "Prayer times": a city by the picker, its country's method, today's times, a prayer moved (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    // The clock pinned, then the app started again on it.
    await page.clock.install({ time: PINNED });
    await page.goto(`/?locale=${locale}`);
    await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
    await settled(live);
    const root = page.getByTestId('prayer-times');

    await test.step('no city yet: the switch (step 69h), the city\'s row, which asks for one, and the Hijri date\'s two (step 69f2)', async () => {
      await openSettings(remote, forward);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
      await expect(root).toHaveAttribute('data-count', '4');
      expect(await textOf(page.getByTestId('prayer-city'))).toBe(`${words['cities.title']}${words['prayer.chooseHint']}`);
      expect(await misfits(page)).toEqual([]);
    });

    await test.step('OK: the picker; Makkah picked: fifteen rows, the city as the picker showed it, its country\'s method', async () => {
      await remote.press('OK');
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toBe('city-picker/field/0');
      const picker = page.getByTestId('city-picker');
      await remote.press('OK');
      await expect(picker).toHaveAttribute('data-editing', 'city-field');
      await page.keyboard.type('mecca');
      await expect(picker).toHaveAttribute('data-count', '1');
      await remote.press('OK');
      await remote.expectFocus('city-picker/results/0');
      await remote.go('OK', 'prayer-times/rows/1');
      await expect(root).toHaveAttribute('data-count', '15');
      await expect(page.getByTestId('prayer-city')).toHaveAttribute('data-value', String(MAKKAH));
      expect(await textOf(page.getByTestId('prayer-city'))).toBe(`${LABEL[tag]}${words['prayer.cityHint']}`);
      await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', 'ummAlQura');
      expect(await textOf(page.getByTestId('prayer-method-value'))).toBe(words['prayer.method.ummAlQura']);
      await expect(page.getByTestId('prayer-school')).toHaveAttribute('data-value', 'shafii');
      await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'middle');
      await expect.poll(() => storedPrayer(page)).toMatchObject({ city: { id: MAKKAH, label: LABEL, country: 'SA' }, method: 'ummAlQura' });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-top`);
    });

    await test.step("today's six times: core's for Makkah on 30 November, in Riyadh's time", async () => {
      const city = (await storedPrayer(page))!['city'] as { latitude: number; longitude: number };
      const expected = prayerTimes(DAY, city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false })!;
      for (let i = 2; i <= 10; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      for (const name of PRAYERS) {
        const row = page.getByTestId(`prayer-${name}`);
        await expect(row).toHaveAttribute('data-time', String(Math.round(expected[name] / MINUTE) * MINUTE));
        expect(await textOf(page.getByTestId(`prayer-${name}-value`))).toBe(shown(expected[name], tag));
        expect(await textOf(row)).toContain(words['prayer.asComputed']);
      }
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-times`);
    });

    await test.step("Isha's page: today's time and the computed one; three minutes later; its row says so", async () => {
      const isha = Number(await page.getByTestId('prayer-isha').getAttribute('data-time'));
      await remote.go('OK', 'prayer-time/rows/0');
      await expect(page.getByTestId('prayer-time')).toHaveAttribute('data-prayer', 'isha');
      const intro = page.getByTestId('prayer-time-intro');
      expect(await textOf(intro)).toContain(shown(isha, tag));
      expect(await textOf(page.getByTestId('prayer-move-value'))).toBe(words['prayer.moveNone']);
      for (let i = 0; i < 3; i += 1) await remote.press(forward);
      await expect(page.getByTestId('prayer-move')).toHaveAttribute('data-value', '3');
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-isha`);
      await remote.go('BACK', 'prayer-times/rows/10');
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-time', String(isha + 3 * MINUTE));
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-value', '3');
      await expect.poll(() => storedPrayer(page)).toMatchObject({ adjust: { isha: 3 } });
    });

    await test.step('the method moved on its row; Back closes the page onto its Settings row', async () => {
      for (let i = 9; i >= 2; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
      await remote.press(forward);
      await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', 'mwl');
      expect(await textOf(page.getByTestId('prayer-method-value'))).toBe(words['prayer.method.mwl']);
      await expect.poll(() => storedPrayer(page)).toMatchObject({ method: 'mwl', adjust: { isha: 3 } });
      await remote.go('BACK', settingsRow('prayer'));
    });

    await test.step('a new start reads them from the profile: the page opens on the city and its times', async () => {
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await settled(live);
      await openSettings(remote, forward);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
      await expect(root).toHaveAttribute('data-count', '15');
      await expect(page.getByTestId('prayer-city')).toHaveAttribute('data-value', String(MAKKAH));
      await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', 'mwl');
    });

    expect(errors).toEqual([]);
  });
}
