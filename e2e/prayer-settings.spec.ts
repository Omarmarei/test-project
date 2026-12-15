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
 *   now fourteen rows, the city's row as the picker showed it, its country's method (Umm al-Qura) on
 *   "Calculation"'s line and its page, which has no far-north rule for Makkah (step 96t);
 * - the profile holds the city (id, labels, coordinates) and the method;
 * - today's six times are core's for those coordinates on that date, rounded to the minute, in the
 *   TV's zone and the page's words (`h:mm AM` / `h:mm ص`); each prayer's line ends with its alert;
 * - Isha's page: its intro gives today's time and the computed one; three steps towards the
 *   reading end move it three minutes later; Back: its row shows the moved time and says so;
 * - "Alert for all prayers" on Notice: the five lines end with it, Sunrise's doesn't; one prayer put
 *   on Pause on its page: "Mixed", and RIGHT from there is Notice for all five again (step 96t);
 * - the method moves to the Muslim World League on "Calculation"'s page, whose line of times follows;
 *   Back, and Back closes the page;
 * - a new start reads them from the profile (main's store): the page opens on the city.
 * Each look fits its boxes (both sizes in text-fit.spec.ts).
 *
 * Step 96t: on a Saudi TV (`?country=SA`) the picker lists eight Saudi cities before anything is
 * typed; DOWN and OK pick one. A city far north has the far-north rule on "Calculation"'s page.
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
/** The prayers that take an alert. */
const ALERTED = PRAYERS.filter((name) => name !== 'sunrise');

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

    /** "Calculation"'s line of times: the five prayers' in the page's words, as their rows hold them. */
    const timesLine = (of: Record<string, number>): string => ALERTED.map((name) => `${words[`prayer.${name}`]} ${shown(of[name]!, tag)}`).join(' · ');

    await test.step('OK: the picker; Makkah picked: fourteen rows, the city as the picker showed it', async () => {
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
      await expect(root).toHaveAttribute('data-count', '14');
      await expect(page.getByTestId('prayer-city')).toHaveAttribute('data-value', String(MAKKAH));
      expect(await textOf(page.getByTestId('prayer-city'))).toBe(`${LABEL[tag]}${words['prayer.cityHint']}`);
      expect(await textOf(page.getByTestId('prayer-alertAll-value'))).toBe(words['prayer.alert.off']);
      await expect.poll(() => storedPrayer(page)).toMatchObject({ city: { id: MAKKAH, label: LABEL, country: 'SA' }, method: 'ummAlQura' });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-top`);
    });

    await test.step("today's six times: core's for Makkah on 30 November, in Riyadh's time", async () => {
      const city = (await storedPrayer(page))!['city'] as { latitude: number; longitude: number };
      const expected = prayerTimes(DAY, city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false })!;
      for (let i = 2; i <= 8; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      for (const name of PRAYERS) {
        const row = page.getByTestId(`prayer-${name}`);
        await expect(row).toHaveAttribute('data-time', String(Math.round(expected[name] / MINUTE) * MINUTE));
        expect(await textOf(page.getByTestId(`prayer-${name}-value`))).toBe(shown(expected[name], tag));
        // (Its name, its time, its line: no alert is said as such, and Sunrise takes none.)
        expect((await textOf(row)).endsWith(`${words['prayer.asComputed']}${name === 'sunrise' ? '' : ` · ${words['prayer.alertOff']}`}`), name).toBe(true);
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
      await remote.go('BACK', 'prayer-times/rows/8');
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-time', String(isha + 3 * MINUTE));
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-value', '3');
      await expect.poll(() => storedPrayer(page)).toMatchObject({ adjust: { isha: 3 } });
    });

    await test.step('"Alert for all prayers" on Notice: the five lines end with it; one on Pause: "Mixed"; RIGHT: Notice for all again (step 96t)', async () => {
      const NOTICE = { kind: 'notice' };
      const FIVE = { fajr: NOTICE, dhuhr: NOTICE, asr: NOTICE, maghrib: NOTICE, isha: NOTICE };
      const all = page.getByTestId('prayer-alertAll');
      const lines = async (): Promise<Record<string, string>> => {
        const out: Record<string, string> = {};
        for (const name of PRAYERS) out[name] = await textOf(page.getByTestId(`prayer-${name}`).locator('.settings__hint'));
        return out;
      };
      const computed = words['prayer.asComputed'];
      const notice = ` · ${words['prayer.alert.notice']}`;
      const later = stripIsolates((await page.getByTestId('prayer-isha').locator('.settings__hint').textContent()) ?? '').split(' · ')[0]!;
      for (let i = 7; i >= 2; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
      await remote.press(forward);
      await expect(all).toHaveAttribute('data-value', 'notice');
      await expect.poll(async () => (await storedPrayer(page))!['alerts']).toEqual(FIVE);
      // (The page shows seven rows: Isha's is drawn one DOWN the page.)
      for (let i = 3; i <= 8; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      expect(await lines()).toEqual({
        fajr: `${computed}${notice}`,
        sunrise: computed,
        dhuhr: `${computed}${notice}`,
        asr: `${computed}${notice}`,
        maghrib: `${computed}${notice}`,
        isha: `${later}${notice}`,
      });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-notices`);
      // Isha alone on Pause, on its own page.
      await remote.go('OK', 'prayer-time/rows/0');
      await remote.go('DOWN', 'prayer-time/rows/1');
      await remote.press(forward);
      await expect(page.getByTestId('prayer-alert')).toHaveAttribute('data-value', 'pause');
      await remote.go('BACK', 'prayer-times/rows/8');
      expect((await lines())['isha']).not.toContain(words['prayer.alert.notice']);
      for (let i = 7; i >= 2; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
      await expect(all).toHaveAttribute('data-value', 'mixed');
      expect(await textOf(page.getByTestId('prayer-alertAll-value'))).toBe(words['prayer.alert.mixed']);
      await expect.poll(async () => (await storedPrayer(page))!['alerts']).toEqual({ ...FIVE, isha: { kind: 'pause' } });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-mixed`);
      await remote.press(forward);
      await expect(all).toHaveAttribute('data-value', 'notice');
      await expect.poll(async () => (await storedPrayer(page))!['alerts']).toEqual(FIVE);
    });

    await test.step('"Calculation" (step 96t): the method and Asr on its line; its page has no far-north rule for Makkah, and its times follow the method', async () => {
      for (let i = 3; i <= 9; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      const calc = page.getByTestId('prayer-calc');
      const line = (method: string): string => `${words['prayer.calc']}${words['prayer.calcHint'].replace('{method}', method).replace('{school}', words['prayer.school.shafii'])}`;
      expect(await textOf(calc)).toBe(line(words['prayer.method.ummAlQura']));
      await remote.go('OK', 'prayer-calc/rows/0');
      const its = page.getByTestId('prayer-calc-page');
      await expect(its).toHaveAttribute('data-count', '2');
      await expect(page.getByTestId('prayer-far')).toHaveCount(0);
      await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', 'ummAlQura');
      expect(await textOf(page.getByTestId('prayer-method-value'))).toBe(words['prayer.method.ummAlQura']);
      await expect(page.getByTestId('prayer-school')).toHaveAttribute('data-value', 'shafii');
      const city = (await storedPrayer(page))!['city'] as { latitude: number; longitude: number };
      const of = (method: 'ummAlQura' | 'mwl'): Record<string, number> => {
        const times = prayerTimes(DAY, city, { method, asr: 'shafii', highLatitude: 'middle', ramadan: false })!;
        return { ...times, isha: times.isha + 3 * MINUTE };
      };
      const times = page.getByTestId('prayer-calc-times');
      expect(await textOf(times)).toBe(timesLine(of('ummAlQura')));
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-calc`);
      await remote.press(forward);
      await expect(page.getByTestId('prayer-method')).toHaveAttribute('data-value', 'mwl');
      expect(await textOf(page.getByTestId('prayer-method-value'))).toBe(words['prayer.method.mwl']);
      expect(timesLine(of('mwl'))).not.toBe(timesLine(of('ummAlQura')));
      expect(await textOf(times)).toBe(timesLine(of('mwl')));
      await expect.poll(() => storedPrayer(page)).toMatchObject({ method: 'mwl', adjust: { isha: 3 } });
      await remote.go('BACK', 'prayer-times/rows/9');
      expect(await textOf(calc)).toBe(line(words['prayer.method.mwl']));
      await remote.go('BACK', settingsRow('prayer'));
    });

    await test.step('a new start reads them from the profile: the page opens on the city and its times', async () => {
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await settled(live);
      await openSettings(remote, forward);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
      await expect(root).toHaveAttribute('data-count', '14');
      await expect(page.getByTestId('prayer-city')).toHaveAttribute('data-value', String(MAKKAH));
      await expect(page.getByTestId('prayer-alertAll')).toHaveAttribute('data-value', 'notice');
      expect(await storedPrayer(page)).toMatchObject({ method: 'mwl', adjust: { isha: 3 } });
    });

    expect(errors).toEqual([]);
  });

  test(`Settings › "Prayer times" on a Saudi TV: a suggested city picked with nothing typed; a far-north city's rule (step 96t, ${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `locale=${locale}&country=SA`;
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
    const root = page.getByTestId('prayer-times');
    const picker = page.getByTestId('city-picker');

    await test.step('OK on the city\'s row: eight Saudi cities, the most people first, under an empty field', async () => {
      await openSettings(remote, forward);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
      await remote.press('OK');
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toBe('city-picker/field/0');
      await expect(picker).toHaveAttribute('data-query', '');
      await expect(picker).toHaveAttribute('data-count', '8');
      const rows = await picker.locator('.city-picker__row').allTextContents();
      expect(rows.length).toBe(8);
      expect(rows.filter((text) => !stripIsolates(text).endsWith(tag === 'ar' ? 'السعودية' : 'Saudi Arabia'))).toEqual([]);
      expect(rows.map(stripIsolates)).toContain(tag === 'ar' ? 'الرياض، السعودية' : 'Riyadh, Saudi Arabia');
      expect(await misfits(page)).toEqual([]);
      await shot(page, `city-picker-${tag}-suggested`);
    });

    await test.step('DOWN and OK: the first of them is the page\'s city', async () => {
      await remote.go('DOWN', 'city-picker/results/0');
      const first = stripIsolates((await picker.locator('.city-picker__row').first().textContent()) ?? '');
      await remote.go('OK', 'prayer-times/rows/1');
      await expect(root).toHaveAttribute('data-count', '14');
      expect(await textOf(page.getByTestId('prayer-city').locator('.settings__name'))).toBe(first);
      await expect.poll(() => storedPrayer(page)).toMatchObject({ city: { country: 'SA' }, method: 'ummAlQura' });
    });

    await test.step('Oslo: "Calculation" has the far-north rule; a rule chosen there stays on show for a city to the south', async () => {
      const choose = async (text: string): Promise<void> => {
        await remote.go('OK', 'city-picker/field/0');
        await remote.press('OK');
        await expect(picker).toHaveAttribute('data-editing', 'city-field');
        await page.keyboard.type(text);
        await expect(picker).toHaveAttribute('data-query', text);
        await expect(picker).not.toHaveAttribute('data-count', '0');
        await remote.press('OK');
        await remote.expectFocus('city-picker/results/0');
        await remote.go('OK', 'prayer-times/rows/1');
      };
      const toCalc = async (): Promise<void> => {
        for (let i = 2; i <= 9; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
        await remote.go('OK', 'prayer-calc/rows/0');
      };
      await choose('oslo');
      await toCalc();
      await expect(page.getByTestId('prayer-calc-page')).toHaveAttribute('data-count', '3');
      await remote.go('DOWN', 'prayer-calc/rows/1');
      await remote.go('DOWN', 'prayer-calc/rows/2');
      await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'middle');
      await remote.press(forward);
      await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'seventh');
      await expect.poll(() => storedPrayer(page)).toMatchObject({ highLatitude: 'seventh' });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-${tag}-calc-far`);
      await remote.go('BACK', 'prayer-times/rows/9');
      for (let i = 8; i >= 1; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
      await choose('mecca');
      await expect(page.getByTestId('prayer-city')).toHaveAttribute('data-value', String(MAKKAH));
      await toCalc();
      await expect(page.getByTestId('prayer-far')).toHaveAttribute('data-value', 'seventh');
    });

    expect(errors).toEqual([]);
  });
}
