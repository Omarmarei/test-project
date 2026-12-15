import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { expectShown } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 69h (Omar, 2026-11-30): the prayer feature can be turned off, the city removed, and
 * the Ramadan countdown switched off, in English and Arabic, with the TV's zone Riyadh's. The page's
 * clock is pinned on 22 February 2027, 14:00 (15 Ramadan 1448), time flowing; the profile holds
 * Makkah, a Notice at Asr and "Hijri date" on:
 * - the header shows "Iftar in …" (the countdown wins the meta line's place);
 * - Settings › "Prayer times" opens on the city's row, the switch above it; the switch Off: the
 *   page's one row, the profile's `prayerOff`; on the live list no countdown, no date, the meta
 *   line back; Asr's minute passes with no card;
 * - the switch On again (the page opens on it while off): the countdown back;
 * - "Ramadan countdown" Off: no countdown, the Hijri date in its place;
 * - "Remove the city": "Cancel" keeps it; "Remove" leaves four rows, the focus on the city's row,
 *   the profile without `prayer` and with `hijri`; the header shows the date.
 * Screenshots: artifacts/screenshots/prayer-off-*.png.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;
const RIYADH_HOURS = 3;
const MAKKAH = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
} as const;
/** 14:00 in Riyadh on 22 February 2027 (15 Ramadan 1448). */
const FAST = Date.UTC(2027, 1, 22, 14 - RIYADH_HOURS);
/** The prayer page's rows (step 69h): the switch, the city's, the countdown's and the removal's. */
const SWITCH_ROW = 0;
const CITY_ROW = 1;
const COUNTDOWN_ROW = 12;
const REMOVE_ROW = 13;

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

/** Makkah's Asr on 22 February 2027, rounded to the minute as the page shows it. */
function asr(): number {
  const times = prayerTimes({ year: 2027, month: 2, day: 22 }, MAKKAH.city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: true });
  if (times === null) throw new Error('no times for Makkah');
  return Math.round(times.asr / MINUTE) * MINUTE;
}

/** The focus path. */
function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

/** The stored profile document, read from IndexedDB. */
function storedDoc(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const record = req.result as { doc: Record<string, unknown> } | undefined;
            resolve(record?.doc ?? {});
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** Moves the page's clock on to `target` (ms), firing the timers due on the way. */
async function clockTo(page: Page, target: number): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  expect(target).toBeGreaterThan(now);
  await page.clock.fastForward(target - now);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  test(`the prayer feature off and on, the countdown off, the city removed (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const root = page.getByTestId('prayer-times');
    const countdown = page.getByTestId('live-countdown');
    const date = page.getByTestId('live-hijri');
    const meta = page.getByTestId('live-meta');

    const moved = async (key: 'OK' | 'BACK' | 'UP' | 'DOWN', prefix: RegExp): Promise<void> => {
      await remote.press(key);
      await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(prefix);
    };
    /** Settings › "Prayer times": the page on `row` (the city's while on, the switch while off). */
    const openPrayer = async (row: number): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', `prayer-times/rows/${row}`);
    };
    /** Back from the prayer page to the live list's channels. */
    const toLive = async (): Promise<void> => {
      await remote.go('BACK', settingsRow('prayer'));
      await moved('BACK', /^live\/header\//);
      await moved('DOWN', /^live\/channels\//);
    };
    /** Down the page from the city's row to `row`. */
    const down = async (row: number): Promise<void> => {
      for (let i = CITY_ROW + 1; i <= row; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
    };

    await test.step('the start: Makkah, a Notice at Asr, the date on; the header says Iftar in …', async () => {
      await appIdle(page);
      await page.goto('/?screen=gallery');
      await writeProfile(page, { prayer: { ...MAKKAH, alerts: { asr: { kind: 'notice' } } }, hijri: { show: true }, player: { options: { preview: 'off' } } });
      await page.clock.install({ time: FAST });
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\/channels\//);
      await settled(live, 20_000);
      await expect(countdown).toHaveAttribute('data-kind', 'iftar');
      await expect(date).toHaveCount(0);
      await expect(meta).toHaveCount(0);
    });

    await test.step('the switch above the city: Off leaves it alone on the page, and the profile says so', async () => {
      await openPrayer(CITY_ROW);
      await expect(root).toHaveAttribute('data-count', '14');
      const enabled = page.getByTestId('prayer-enabled');
      await expect(enabled).toHaveAttribute('data-value', 'on');
      await remote.go('UP', `prayer-times/rows/${SWITCH_ROW}`);
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-count', '1');
      await expect(enabled).toHaveAttribute('data-value', 'off');
      await expect(page.getByTestId('prayer-enabled-value')).toHaveText(words['prayer.enabled.off']);
      await remote.expectFocus(`prayer-times/rows/${SWITCH_ROW}`);
      await expect.poll(async () => (await storedDoc(page))['prayerOff']).toBe(true);
      // Off keeps every setting.
      await expect.poll(async () => (await storedDoc(page))['prayer']).toMatchObject({ alerts: { asr: { kind: 'notice' } } });
      expect((await storedDoc(page))['hijri']).toEqual({ show: true });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-off-${tag}-page`);
    });

    await test.step('off on the live list: no countdown, no date, the meta line back; Asr passes with no card', async () => {
      await toLive();
      await expect(countdown).toHaveCount(0);
      await expect(date).toHaveCount(0);
      await expect(meta).toContainText(words['category.all']);
      await shot(page, `prayer-off-${tag}-live`);
      const at = asr();
      await clockTo(page, at + 1_000);
      await expectShown(page, '');
      await clockTo(page, at + 11 * MINUTE);
      await expectShown(page, '');
    });

    await test.step('on again: the page opens on the switch while off; the countdown is back', async () => {
      await openPrayer(SWITCH_ROW);
      await expect(root).toHaveAttribute('data-count', '1');
      await remote.press('OK');
      await expect(root).toHaveAttribute('data-count', '14');
      await expect.poll(async () => 'prayerOff' in (await storedDoc(page))).toBe(false);
      await toLive();
      await expect(countdown).toHaveAttribute('data-kind', 'iftar');
      await expect(meta).toHaveCount(0);
    });

    await test.step('"Ramadan countdown" off: no countdown, the Hijri date in its place', async () => {
      await openPrayer(CITY_ROW);
      await down(COUNTDOWN_ROW);
      const row = page.getByTestId('prayer-countdown');
      await expect(row).toHaveAttribute('data-value', 'on');
      await remote.press('OK');
      await expect(row).toHaveAttribute('data-value', 'off');
      await expect(page.getByTestId('prayer-countdown-value')).toHaveText(words['prayer.countdown.off']);
      await expect.poll(async () => (await storedDoc(page))['prayer']).toMatchObject({ countdown: false });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-off-${tag}-countdown`);
      await toLive();
      await expect(countdown).toHaveCount(0);
      await expect(date).toHaveCount(1);
    });

    await test.step('"Remove the city": Cancel keeps it; Remove leaves four rows on the city\'s, the date kept', async () => {
      await openPrayer(CITY_ROW);
      await down(REMOVE_ROW);
      await expect(page.getByTestId('prayer-remove')).toContainText(words['prayer.remove']);
      await remote.go('OK', 'prayer-remove/actions/1');
      const ask = page.getByTestId('prayer-remove-ask');
      await expect(ask).toContainText(words['prayer.removeTitle']);
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-off-${tag}-remove`);
      await remote.go('OK', `prayer-times/rows/${REMOVE_ROW}`);
      await expect(ask).toHaveCount(0);
      expect((await storedDoc(page))['prayer']).toBeTruthy();
      await remote.go('OK', 'prayer-remove/actions/1');
      await remote.go(back, 'prayer-remove/actions/0');
      await remote.go('OK', `prayer-times/rows/${CITY_ROW}`);
      await expect(root).toHaveAttribute('data-count', '4');
      await expect(page.getByTestId('prayer-city')).toContainText(words['cities.title']);
      await expect.poll(async () => 'prayer' in (await storedDoc(page))).toBe(false);
      expect((await storedDoc(page))['hijri']).toEqual({ show: true });
      expect(await misfits(page)).toEqual([]);
      await toLive();
      await expect(countdown).toHaveCount(0);
      await expect(date).toHaveCount(1);
    });

    expect(errors).toEqual([]);
  });
}
