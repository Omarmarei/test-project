import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { stripIsolates } from '../packages/core/src/bidi';
import { expectShown, shownAlert } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 69e2a: a prayer's alert, in English and Arabic, with the TV's zone Riyadh's and the
 * clock pinned at 11:40 on 30 November 2026 (Dhuhr in Makkah comes about half an hour later):
 * - Makkah picked on Settings › "Prayer times"; Dhuhr's page has "Move the time" and "Alert" (Off);
 * - towards the reading end, "Alert" goes to Notice (no "For"), then Pause: "For" shows, 10
 *   minutes, and moves to 15; back to Notice, "For" goes; Back: Dhuhr's row's line ends " · Notice";
 * - the profile holds `alerts: { dhuhr: { kind: 'notice' } }`;
 * - the clock run on past Dhuhr's minute (the row's, rounded): the card over Settings, the prayer's
 *   name, its time and the city, one button (OK, focused); the keys stay with it; OK closes it and
 *   the focus is back on the Settings row;
 * - a new start within the alert's ten minutes: the card at once (late is now), and it closes by
 *   itself at the ten minutes' end;
 * - a new start past them: no card.
 * Each look fits its boxes (both sizes in text-fit.spec.ts).
 *
 * RELAY step 69e2b, a Pause with only the live list's preview on (en; the media's pause and mute are
 * prayer-media.spec.ts's): the preview ends under the card ("Paused until …"), and the list previews
 * its focused channel again once the alert's length ends.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;
/** 11:40 in Riyadh (UTC+3, no daylight saving) on 30 November 2026. */
const PINNED = Date.UTC(2026, 10, 30, 8, 40);
const DAY = { year: 2026, month: 11, day: 30 };
const RIYADH_HOURS = 3;
const MAKKAH = 104515;
const LABEL = { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' };
/** Dhuhr's row on the page: the switch, the city, every prayer's alert (step 96t), Fajr, Sunrise, then Dhuhr. */
const DHUHR_ROW = 5;
const ALERT_ID = 'prayer:dhuhr:2026-11-30';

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

/** A time as the app shows it in Riyadh: `h:mm` and the day's half in the page's words (`ms` on a minute). */
function shown(ms: number, tag: 'en' | 'ar'): string {
  const at = new Date(ms + RIYADH_HOURS * 3_600_000);
  const hours = at.getUTCHours();
  const half = hours < 12 ? (tag === 'ar' ? 'ص' : 'AM') : tag === 'ar' ? 'م' : 'PM';
  // The card's times never break: a no-break space before the day's half.
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(at.getUTCMinutes()).padStart(2, '0')}${String.fromCharCode(0xa0)}${half}`;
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
  const forward = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const backward = tag === 'ar' ? 'RIGHT' : 'LEFT';
  /** "10 minutes" / «10 دقائق», as the "For" row says a length (Arabic: 10 takes "few", 15 "many"). */
  const minutes = (n: 10 | 15): string => (tag === 'ar' ? (n === 10 ? '10 دقائق' : '15 دقيقةً') : `${n} minutes`);

  test(`a prayer's alert: Notice on Dhuhr's page, its card at Dhuhr's minute, OK, late within its length, none past it (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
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
    const alertRow = page.getByTestId('prayer-alert');
    const forRow = page.getByTestId('prayer-for');
    const timeRows = page.getByTestId('prayer-time').locator('.settings__items');
    let dhuhr = 0;

    await test.step('Makkah by the picker; Dhuhr\'s page: "Move the time" and "Alert", Off', async () => {
      await openSettings(remote, forward);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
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
      for (let i = 2; i <= DHUHR_ROW; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      // The clock's minute is the row's (rounded), core's for Makkah on that day.
      dhuhr = Number(await page.getByTestId('prayer-dhuhr').getAttribute('data-time'));
      const city = (await storedPrayer(page))!['city'] as { latitude: number; longitude: number };
      const expected = prayerTimes(DAY, city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false })!;
      expect(dhuhr).toBe(Math.round(expected.dhuhr / MINUTE) * MINUTE);
      expect(dhuhr - PINNED).toBeGreaterThan(5 * MINUTE);
      expect(dhuhr - PINNED).toBeLessThan(55 * MINUTE);
      expect(await textOf(page.getByTestId('prayer-dhuhr'))).not.toContain(words['prayer.alert.notice']);
      await remote.go('OK', 'prayer-time/rows/0');
      await expect(page.getByTestId('prayer-time')).toHaveAttribute('data-prayer', 'dhuhr');
      await expect(timeRows).toHaveAttribute('data-count', '2');
      await remote.go('DOWN', 'prayer-time/rows/1');
      await expect(alertRow).toHaveAttribute('data-value', 'off');
      expect(await textOf(page.getByTestId('prayer-alert-value'))).toBe(words['prayer.alert.off']);
      await expect(forRow).toHaveCount(0);
    });

    await test.step('Notice (no "For"), then Pause: "For" shows, 10 minutes, then 15; back to Notice', async () => {
      await remote.press(forward);
      await expect(alertRow).toHaveAttribute('data-value', 'notice');
      expect(await textOf(alertRow)).toBe(`${words['prayer.alert']}${words['prayer.alert.notice']}${words['prayer.alertHint.notice'].replace('{n}', '10')}`);
      await expect(forRow).toHaveCount(0);
      await expect(timeRows).toHaveAttribute('data-count', '2');
      await remote.press(forward);
      await expect(alertRow).toHaveAttribute('data-value', 'pause');
      await expect(timeRows).toHaveAttribute('data-count', '3');
      await expect(forRow).toHaveAttribute('data-value', '10');
      expect(await textOf(page.getByTestId('prayer-for-value'))).toBe(minutes(10));
      await expect.poll(() => storedPrayer(page)).toMatchObject({ alerts: { dhuhr: { kind: 'pause' } } });
      await remote.go('DOWN', 'prayer-time/rows/2');
      await remote.press(forward);
      await expect(forRow).toHaveAttribute('data-value', '15');
      expect(await textOf(page.getByTestId('prayer-for-value'))).toBe(minutes(15));
      await expect.poll(() => storedPrayer(page)).toMatchObject({ alerts: { dhuhr: { kind: 'pause', minutes: 15 } } });
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-alert-${tag}-pause`);
      await remote.go('UP', 'prayer-time/rows/1');
      await remote.press(backward);
      await expect(alertRow).toHaveAttribute('data-value', 'notice');
      await expect(forRow).toHaveCount(0);
      await expect(timeRows).toHaveAttribute('data-count', '2');
    });

    await test.step('Back: Dhuhr\'s row\'s line ends " · Notice"; the profile holds the notice alone', async () => {
      await remote.go('BACK', `prayer-times/rows/${DHUHR_ROW}`);
      expect(await textOf(page.getByTestId('prayer-dhuhr'))).toContain(`${words['prayer.asComputed']} · ${words['prayer.alert.notice']}`);
      await expect.poll(async () => (await storedPrayer(page))?.['alerts']).toEqual({ dhuhr: { kind: 'notice' } });
      expect(await misfits(page)).toEqual([]);
      await remote.go('BACK', settingsRow('prayer'));
    });

    const message = words['prayerAlert.notice'].replace('{time}', shown(dhuhr, tag)).replace('{city}', LABEL[tag]);

    await test.step("Dhuhr's minute: the card over Settings, the keys its own; OK closes it", async () => {
      await clockTo(page, dhuhr - 5_000);
      await expectShown(page, '');
      await clockTo(page, dhuhr + 1_000);
      await expectShown(page, ALERT_ID);
      const card = await shownAlert(page);
      expect(card.title).toBe(words['prayer.dhuhr']);
      expect(card.message).toBe(message);
      expect(card.labels).toEqual([words['prayerAlert.ok']]);
      expect(card.focused).toBe(0);
      expect(await misfits(page)).toEqual([]);
      await shot(page, `prayer-alert-${tag}-card`);
      // Settings under it don't move.
      await remote.press('DOWN');
      await expectShown(page, ALERT_ID);
      await remote.press('OK');
      await expectShown(page, '');
      await remote.expectFocus(settingsRow('prayer'));
    });

    await test.step('a new start within its ten minutes: the card at once, closing by itself at their end', async () => {
      await clockTo(page, dhuhr + 3 * MINUTE);
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await expectShown(page, ALERT_ID);
      expect((await shownAlert(page)).message).toBe(message);
      await clockTo(page, dhuhr + 10 * MINUTE - 5_000);
      await expectShown(page, ALERT_ID);
      await clockTo(page, dhuhr + 10 * MINUTE + 1_000);
      await expectShown(page, '');
      await expect.poll(() => remote.focusPath()).toMatch(/^live\//);
    });

    await test.step('a new start past them: no card', async () => {
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await settled(live);
      // The clock looks at its start: give it a moment, then no card.
      await page.waitForTimeout(1_500);
      await expectShown(page, '');
      await expect.poll(async () => (await storedPrayer(page))?.['alerts']).toEqual({ dhuhr: { kind: 'notice' } });
    });

    expect(errors).toEqual([]);
  });
}

test("a Pause with only the live list's preview on: it ends under the card, and the list previews again at the alert's end (step 69e2b, en-US)", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await settled(live);
  // Makkah with a 5-minute Pause on Dhuhr, written into the profile; the clock pinned at 11:40.
  const city = { id: MAKKAH, label: LABEL, country: 'SA', latitude: 21.42664, longitude: 39.82563 };
  const dhuhr = Math.round(prayerTimes(DAY, city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false })!.dhuhr / MINUTE) * MINUTE;
  await appIdle(page);
  await page.goto('/?screen=gallery');
  await writeProfile(page, { prayer: { city, method: 'ummAlQura', alerts: { dhuhr: { kind: 'pause', minutes: 5 } } } });
  await page.clock.install({ time: PINNED });
  await page.goto('/?locale=en-US');
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toBe('live/channels/0');
  await settled(live);
  const column = page.getByTestId('live-preview');
  const html = page.locator('html');
  await expect(column).toHaveAttribute('data-previews', '1', { timeout: 5_000 });

  // Ten seconds before Dhuhr (the first preview's synthetic stream has failed by then), a preview opens on the next row.
  await clockTo(page, dhuhr - 10_000);
  await remote.go('DOWN', 'live/channels/1');
  await expect(column).toHaveAttribute('data-previews', '2', { timeout: 5_000 });
  await expect(html).toHaveAttribute('data-preview', 'on');

  // Dhuhr: the preview ends under the card, which says until when.
  await clockTo(page, dhuhr + 1_000);
  await expectShown(page, ALERT_ID);
  const card = await shownAlert(page);
  expect(card.message).toBe(ENGLISH['prayerAlert.paused'].replace('{time}', shown(dhuhr, 'en')).replace('{city}', LABEL.en).replace('{until}', shown(dhuhr + 5 * MINUTE, 'en')));
  expect(card.labels).toEqual([ENGLISH['prayerAlert.resume']]);
  await expect(html).not.toHaveAttribute('data-preview', 'on');
  await expect(column).toHaveAttribute('data-previews', '2');

  // The length's end: the card goes, and the focused channel previews again after the list's rest.
  await clockTo(page, dhuhr + 5 * MINUTE + 1_000);
  await expectShown(page, '');
  await remote.expectFocus('live/channels/1');
  await expect(column).toHaveAttribute('data-previews', '3', { timeout: 5_000 });
  await expect(html).toHaveAttribute('data-preview', 'on');
  expect(errors.filter((e) => e.indexOf('status of 404') === -1)).toEqual([]);
});
