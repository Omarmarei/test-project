import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * RELAY step 69f2: the Hijri date beside the clock and its adjust, in English and Arabic, with the
 * TV's zone Riyadh's. Ramadan 1448 runs from 8 February to 8 March 2027 (Umm al-Qura's table). The
 * page's clock is pinned, time flowing:
 * - 22 February 2027 (15 Ramadan) with no city: Settings › "Prayer times" has the city's row and
 *   the Hijri date's two; "Hijri date" On; the adjust a day ahead, then a day behind (the date on
 *   the row's line follows); the profile keeps `hijri`. Back on the live list the header shows
 *   "14 Ramadan 1448" in the meta line's place (no countdown without a city), and a channel's info
 *   bar before the clock;
 * - 8 February 2027 (the table's 1 Ramadan) with Makkah and the adjust a day behind: the viewer's
 *   30 Sha'ban, so no countdown, the date in the header, and Isha 90 minutes after Maghrib on the
 *   page; the adjust back to Umm al-Qura: Isha 120 minutes after, and "Iftar in …" in the header;
 *   a channel's info bar with the countdown and the date fits at Larger text;
 * - 9 December 2026 (29 Jumada al-Akhirah 1448, the longest month's name in both languages): the
 *   header and a channel's info bar fit at both text sizes (`misfits`).
 * Screenshots: artifacts/screenshots/hijri-*.png.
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
/** 14:00 in Riyadh on 8 February 2027 (the table's 1 Ramadan 1448). */
const FIRST = Date.UTC(2027, 1, 8, 14 - RIYADH_HOURS);
/** 14:00 in Riyadh on 9 December 2026 (29 Jumada al-Akhirah 1448). */
const LONGEST = Date.UTC(2026, 11, 9, 14 - RIYADH_HOURS);
/** The prayer page's rows: Isha's, the Hijri date's and its adjust's. */
const ISHA_ROW = 10;
const HIJRI_ROW = 11;
const ADJUST_ROW = 12;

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

/** Makkah's Maghrib and Isha on 8 February 2027, rounded to the minute as the page shows them, out of Ramadan or in it. */
function firstDay(ramadan: boolean): { maghrib: number; isha: number } {
  const times = prayerTimes({ year: 2027, month: 2, day: 8 }, MAKKAH.city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan });
  if (times === null) throw new Error('no times for Makkah');
  return { maghrib: Math.round(times.maghrib / MINUTE) * MINUTE, isha: Math.round(times.isha / MINUTE) * MINUTE };
}

/** The focus path. */
function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

/** The stored Hijri settings, read from IndexedDB (`null`: no field). */
function storedHijri(page: Page): Promise<Record<string, unknown> | null> {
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
            const record = req.result as { doc: { hijri?: Record<string, unknown> } } | undefined;
            resolve(record?.doc.hijri ?? null);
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
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  const back = tag === 'ar' ? 'RIGHT' : 'LEFT';

  /** A Hijri date in the page's words: the month's key with the day and the year (Western digits, ADR-011). */
  const dateText = (month: number, day: number, year = 1448): string =>
    words[`hijri.m${month}` as keyof typeof words].replace('{day}', String(day)).replace('{year}', String(year));
  const hijriHint = (date: string): string => words['prayer.hijriHint'].replace('{date}', date);

  test(`the Hijri date: its rows with no city, beside the clock in the header and on the info bar, the adjust moving Ramadan, both text sizes (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    const root = page.getByTestId('prayer-times');
    // The movie's stream reaches the mock and is never answered: the player stays "Connecting…" under its info bar.
    await page.route(`**/movie/${U}/${P}/**`, async (route) => {
      await route.fetch().catch(() => undefined);
    });

    const moved = async (key: 'OK' | 'BACK' | 'UP' | 'DOWN', prefix: RegExp): Promise<void> => {
      await remote.press(key);
      await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(prefix);
    };
    let installed = false;
    /** The profile's `fields` and the player's `options`, then a start with the page's clock at `time`. */
    const startAt = async (time: number, fields: Record<string, unknown>, options: Record<string, string>): Promise<void> => {
      await appIdle(page);
      await page.goto('/?screen=gallery');
      await writeProfile(page, { ...fields, player: { options } });
      if (installed) await page.clock.setSystemTime(time);
      else await page.clock.install({ time });
      installed = true;
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\/channels\//);
      await settled(live, 20_000);
    };
    const quiet = { preview: 'off' };
    /** Settings › "Prayer times", on its first row. */
    const openPrayer = async (): Promise<void> => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'prayer');
      await remote.go('OK', 'prayer-times/rows/1');
    };
    /** Back from the prayer page to the live list's channels. */
    const toLive = async (): Promise<void> => {
      await moved('BACK', /^settings\//);
      await moved('BACK', /^live\/header\//);
      await moved('DOWN', /^live\/channels\//);
    };

    await test.step('15 Ramadan with no city: the page\'s four rows; "Hijri date" on; the adjust both ways; the profile', async () => {
      await startAt(FAST, {}, quiet);
      await openPrayer();
      await expect(root).toHaveAttribute('data-count', '4');
      const date = page.getByTestId('prayer-hijri');
      await expect(date).toHaveAttribute('data-value', 'off');
      expect(await textOf(date)).toBe(`${words['prayer.hijri']}${words['prayer.hijri.off']}${hijriHint(dateText(9, 15))}`);
      expect(await textOf(page.getByTestId('prayer-hijriAdjust'))).toBe(`${words['prayer.hijriAdjust']}${words['prayer.method.ummAlQura']}${words['prayer.hijriAdjustHint']}`);
      await remote.go('DOWN', `prayer-times/rows/2`);
      await remote.press('OK');
      await expect(date).toHaveAttribute('data-value', 'on');
      expect(await textOf(page.getByTestId('prayer-hijri-value'))).toBe(words['prayer.hijri.on']);
      await remote.go('DOWN', `prayer-times/rows/3`);
      const adjust = page.getByTestId('prayer-hijriAdjust');
      await remote.press(next);
      await expect(adjust).toHaveAttribute('data-value', '1');
      expect(await textOf(page.getByTestId('prayer-hijriAdjust-value'))).toBe(words['prayer.hijriAdjust.ahead']);
      expect(stripIsolates((await date.locator('.settings__hint').textContent()) ?? '')).toBe(hijriHint(dateText(9, 16)));
      await remote.press(back, back);
      await expect(adjust).toHaveAttribute('data-value', '-1');
      expect(await textOf(page.getByTestId('prayer-hijriAdjust-value'))).toBe(words['prayer.hijriAdjust.behind']);
      expect(stripIsolates((await date.locator('.settings__hint').textContent()) ?? '')).toBe(hijriHint(dateText(9, 14)));
      expect(await misfits(page)).toEqual([]);
      await shot(page, `hijri-page-${locale}`);
      await expect.poll(() => storedHijri(page)).toEqual({ show: true, adjust: -1 });
    });

    await test.step('the header shows the date in the meta line\'s place (no countdown without a city), and a channel\'s info bar before the clock', async () => {
      await toLive();
      const header = page.getByTestId('live-hijri');
      await expect(header).toHaveAttribute('data-date', '1448-9-14');
      expect(await textOf(header)).toBe(dateText(9, 14));
      await expect(page.getByTestId('live-meta')).toHaveCount(0);
      await expect(page.getByTestId('live-countdown')).toHaveCount(0);
      expect(await misfits(page, '.live__header')).toEqual([]);
      await shot(page, `hijri-header-${locale}`);
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      const bar = page.getByTestId('player-hijri');
      await expect(bar).toHaveAttribute('data-date', '1448-9-14');
      expect(await textOf(bar)).toBe(dateText(9, 14));
      // Before the clock, after the name: the head's last two parts.
      expect(await page.locator('.player__head > *').evaluateAll((parts) => parts.slice(-2).map((p) => p.className))).toEqual(['player__hijri', 'player__clock']);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
      await shot(page, `hijri-bar-${locale}`);
      await moved('BACK', /^live\/channels\//);
    });

    await test.step("Makkah and a day behind on the table's 1 Ramadan: the viewer's 30 Sha'ban, Isha 90 minutes after Maghrib; Umm al-Qura again: 120, and Iftar's countdown", async () => {
      await startAt(FIRST, { prayer: MAKKAH, hijri: { show: true, adjust: -1 } }, quiet);
      const header = page.getByTestId('live-hijri');
      await expect(header).toHaveAttribute('data-date', '1448-8-30');
      expect(await textOf(header)).toBe(dateText(8, 30));
      await expect(page.getByTestId('live-countdown')).toHaveCount(0);
      await openPrayer();
      await expect(root).toHaveAttribute('data-count', '15');
      for (let i = 2; i <= ISHA_ROW; i += 1) await remote.go('DOWN', `prayer-times/rows/${i}`);
      const out = firstDay(false);
      const fast = firstDay(true);
      expect(fast.isha - out.isha).toBe(30 * MINUTE);
      await expect(page.getByTestId('prayer-maghrib')).toHaveAttribute('data-time', String(out.maghrib));
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-time', String(out.isha));
      await remote.go('DOWN', `prayer-times/rows/${HIJRI_ROW}`);
      await remote.go('DOWN', `prayer-times/rows/${ADJUST_ROW}`);
      await remote.press(next);
      await expect(page.getByTestId('prayer-hijriAdjust')).toHaveAttribute('data-value', '0');
      expect(stripIsolates((await page.getByTestId('prayer-hijri').locator('.settings__hint').textContent()) ?? '')).toBe(hijriHint(dateText(9, 1)));
      await expect.poll(() => storedHijri(page)).toEqual({ show: true });
      // Isha's row is out of view at the page's end: up to it again.
      for (let i = ADJUST_ROW - 1; i >= ISHA_ROW; i -= 1) await remote.go('UP', `prayer-times/rows/${i}`);
      await expect(page.getByTestId('prayer-isha')).toHaveAttribute('data-time', String(fast.isha));
      await toLive();
      const countdown = page.getByTestId('live-countdown');
      await expect(countdown).toHaveAttribute('data-kind', 'iftar');
      await expect(countdown).toHaveAttribute('data-due', String(fast.maghrib));
      await expect(header).toHaveCount(0);
      await expect(page.getByTestId('live-meta')).toHaveCount(0);
    });

    await test.step('Larger text in Ramadan: a channel\'s info bar with the countdown and the date fits', async () => {
      await startAt(FIRST, { prayer: MAKKAH, hijri: { show: true } }, { ...quiet, largeText: 'on' });
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await expect(page.getByTestId('live-countdown')).toBeVisible();
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expect(page.getByTestId('player-countdown')).toBeVisible();
      expect(await textOf(page.getByTestId('player-hijri'))).toBe(dateText(9, 1));
      expect(await page.locator('.player__head > *').evaluateAll((parts) => parts.slice(-3).map((p) => p.className))).toEqual(['player__countdown', 'player__hijri', 'player__clock']);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
      await shot(page, `hijri-bar-ramadan-large-${locale}`);
      // The sleep timer at its longest too (step 96n3, W5): "Edit" (the bar's fifth), "Sleep timer" stepped to 120 minutes;
      // the head's widest, its chip before the countdown.
      const edit = Number((await remote.focusPath())!.split('/')[2]);
      for (let i = edit + 1; i <= 4; i += 1) await remote.go(next, `player/actions/${i}`);
      await remote.go('OK', 'channel-edit/actions/0');
      await expect(page.getByTestId('channel-edit')).toHaveAttribute('data-pending', '0');
      await remote.go('DOWN', 'channel-edit/actions/1');
      await remote.press('OK', 'OK', 'OK', 'OK');
      await expect(page.getByTestId('channel-edit-sleep')).toHaveAttribute('data-minutes', '120');
      await remote.go('BACK', 'player/actions/4');
      await expect(page.getByTestId('player-sleep')).toBeVisible();
      expect(await page.locator('.player__head > *').evaluateAll((parts) => parts.slice(-4).map((p) => p.className))).toEqual(['player__sleep', 'player__countdown', 'player__hijri', 'player__clock']);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
      await shot(page, `hijri-bar-ramadan-sleep-large-${locale}`);
    });

    for (const large of [false, true]) {
      await test.step(`29 Jumada al-Akhirah (the longest month's name)${large ? ', Larger text' : ''}: the header and a channel's info bar fit`, async () => {
        // (Makkah is still set: no countdown outside Ramadan.)
        await startAt(LONGEST, { hijri: { show: true } }, large ? { ...quiet, largeText: 'on' } : quiet);
        const header = page.getByTestId('live-hijri');
        await expect(header).toHaveAttribute('data-date', '1448-6-29');
        expect(await textOf(header)).toBe(dateText(6, 29));
        expect(await misfits(page, '.live__header')).toEqual([]);
        await shot(page, `hijri-longest${large ? '-large' : ''}-${locale}`);
        await moved('OK', /^player\//);
        await expect(page.getByTestId('player-bar')).toBeVisible();
        expect(await textOf(page.getByTestId('player-hijri'))).toBe(dateText(6, 29));
        expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
        if (large) return;
        // A movie's info bar: Movies (the header's second button) › the first film › Play; its stream never answers.
        await moved('BACK', /^live\/channels\//);
        await moved('UP', /^live\/header\//);
        for (let i = Number((await focus(page)).split('/')[2]); i < 1; i += 1) await remote.go(next, `live/header/${i + 1}`);
        await moved('OK', /^movies\//);
        await expect(page.getByTestId('movies-screen')).toHaveAttribute('data-status', 'ready');
        await settled(page.getByTestId('movies-screen'));
        await moved('OK', /^movie\//);
        await moved('OK', /^player\//);
        await expect(page.getByTestId('player')).not.toHaveAttribute('data-movie', '');
        expect(await textOf(page.getByTestId('player-hijri'))).toBe(dateText(6, 29));
        expect(await page.locator('.player__head > *').evaluateAll((parts) => parts.slice(-2).map((p) => p.className))).toEqual(['player__hijri', 'player__clock']);
        expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
        await shot(page, `hijri-movie-${locale}`);
      });
    }

    expect(errors).toEqual([]);
  });
}
