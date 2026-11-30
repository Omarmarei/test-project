import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { stripIsolates } from '../packages/core/src/bidi';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

/**
 * RELAY step 69f1: Ramadan's Iftar and Suhoor countdowns, in English and Arabic, with the TV's zone
 * Riyadh's and Makkah written into the profile (no alerts; "Preview while browsing" off, so the list
 * plays nothing). Ramadan 1448 runs from 8 February to 8 March 2027 (Umm al-Qura's table). The
 * page's clock is pinned, time flowing:
 * - 7 February (30 Sha'ban) at 20:00, after Maghrib: the header counts down to 8 February's Fajr
 *   ("Suhoor ends in …"), in the meta line's place (the group and its count are gone);
 * - 8 March (the last fast) at 20:00, Eid's eve: no countdown, the meta line back;
 * - 22 February (15 Ramadan) at 14:00: "Iftar in …" to that day's Maghrib in the header, and on the
 *   info bar of a channel; the clock run on past Maghrib: "Suhoor ends in …" to 23 February's Fajr in
 *   the header, on a channel's info bar and on a movie's (its stream never answers);
 * - the same with Larger text on (the profile's player options).
 * The longer line (Suhoor's, two-digit hours) fits the header and the info bar at both text sizes
 * (`misfits`): the text-fit walk runs on the real clock, so it never reaches Ramadan. The day's
 * edges (before Fajr, the minutes, the rounding, polar days) are unit-tested (ramadan.test.ts).
 * Screenshots: artifacts/screenshots/ramadan-*.png.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;
const RIYADH_HOURS = 3;
const MAKKAH = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
} as const;
/** 20:00 in Riyadh on 7 February 2027 (30 Sha'ban 1448): after Maghrib, the eve of 1 Ramadan. */
const EVE = Date.UTC(2027, 1, 7, 20 - RIYADH_HOURS);
/** 20:00 in Riyadh on 8 March 2027 (29 Ramadan, the last fast): Eid's eve. */
const EID_EVE = Date.UTC(2027, 2, 8, 20 - RIYADH_HOURS);
/** 14:00 in Riyadh on 22 February 2027 (15 Ramadan). */
const FAST = Date.UTC(2027, 1, 22, 14 - RIYADH_HOURS);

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

/** Makkah's Fajr or Maghrib on a day of February or March 2027, rounded to the minute as the app shows it. */
function makkah(name: 'fajr' | 'maghrib', month: number, day: number): number {
  const times = prayerTimes({ year: 2027, month, day }, MAKKAH.city, { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: true });
  if (times === null) throw new Error('no times for Makkah');
  return Math.round(times[name] / MINUTE) * MINUTE;
}

/** The focus path. */
function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: 'disabled' });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : EN;
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  /** The line for `kind` at `at` with the page's clock at `now`: the minutes left from the minute begun. */
  const line = (kind: 'iftar' | 'suhoor', at: number, now: number): string => {
    const left = (at - Math.floor(now / MINUTE) * MINUTE) / MINUTE;
    const h = Math.floor(left / 60);
    const m = left % 60;
    const time = h > 0 ? words['movie.hours'].replace('{h}', String(h)).replace('{m}', String(m)) : words['movie.minutes'].replace('{m}', String(m));
    return words[kind === 'iftar' ? 'ramadan.iftar' : 'ramadan.suhoor'].replace('{time}', time);
  };

  /** `testId` counts down to `kind` at `at`, in the page's words, against the page's own clock ('' when it does). */
  const expectCountdown = async (page: Page, testId: string, kind: 'iftar' | 'suhoor', at: number): Promise<void> => {
    const shown = page.getByTestId(testId);
    await expect(shown).toBeVisible();
    await expect
      .poll(async () => {
        const [text, k, a, now] = await Promise.all([shown.textContent(), shown.getAttribute('data-kind'), shown.getAttribute('data-due'), page.evaluate(() => Date.now())]);
        const want = line(kind, at, now);
        const got = stripIsolates(text ?? '');
        return k === kind && Number(a) === at && got === want ? '' : `${k} ${a} "${got}", wanted ${kind} ${at} "${want}"`;
      })
      .toBe('');
  };

  test(`Ramadan's countdowns: the eve of 1 Ramadan, Eid's eve, a fast day's Iftar and Suhoor in the header and the info bar, both text sizes (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);
    // The movie's stream reaches the mock and is never answered: the player stays "Connecting…" under its info bar.
    await page.route(`**/movie/${U}/${P}/**`, async (route) => {
      await route.fetch().catch(() => undefined);
    });

    const moved = async (key: 'OK' | 'BACK' | 'UP' | 'LEFT' | 'RIGHT', prefix: RegExp): Promise<void> => {
      await remote.press(key);
      await expect.poll(() => focus(page), { timeout: 10_000 }).toMatch(prefix);
    };
    let installed = false;
    /** The profile with Makkah and the player's `options`, then a start with the page's clock at `time`. */
    const startAt = async (time: number, options: Record<string, string>): Promise<void> => {
      await appIdle(page);
      await page.goto('/?screen=gallery');
      await writeProfile(page, { prayer: MAKKAH, player: { options } });
      if (installed) await page.clock.setSystemTime(time);
      else await page.clock.install({ time });
      installed = true;
      await page.goto(`/?locale=${locale}`);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\/channels\//);
      await settled(live, 20_000);
    };
    const quiet = { preview: 'off' };

    await test.step("the eve of 1 Ramadan after Maghrib: Suhoor's end, 8 February's Fajr", async () => {
      await startAt(EVE, quiet);
      await expectCountdown(page, 'live-countdown', 'suhoor', makkah('fajr', 2, 8));
      await expect(page.getByTestId('live-meta')).toHaveCount(0);
    });

    await test.step("Eid's eve after Maghrib: none", async () => {
      await startAt(EID_EVE, quiet);
      await expect(page.getByTestId('live-clock')).toBeVisible();
      await page.waitForTimeout(1000);
      await expect(page.getByTestId('live-countdown')).toHaveCount(0);
      await expect(page.getByTestId('live-meta')).toContainText(words['category.all']);
      await expect(page.getByTestId('live')).toHaveAttribute('data-ready', 'true');
    });

    const maghrib = makkah('maghrib', 2, 22);
    const fajr = makkah('fajr', 2, 23);
    await test.step("15 Ramadan at 14:00: Iftar's countdown in the header and on a channel's info bar", async () => {
      await startAt(FAST, quiet);
      await expectCountdown(page, 'live-countdown', 'iftar', maghrib);
      await shot(page, `ramadan-iftar-${locale}`);
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expectCountdown(page, 'player-countdown', 'iftar', maghrib);
      await moved('BACK', /^live\/channels\//);
    });

    await test.step("past Maghrib: Suhoor's end in the header, on a channel's info bar and on a movie's; each fits", async () => {
      const now = await page.evaluate(() => Date.now());
      await page.clock.fastForward(maghrib + 30_000 - now);
      await expectCountdown(page, 'live-countdown', 'suhoor', fajr);
      expect(await misfits(page, '.live__header')).toEqual([]);
      await shot(page, `ramadan-suhoor-${locale}`);
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expectCountdown(page, 'player-countdown', 'suhoor', fajr);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
      await shot(page, `ramadan-bar-${locale}`);
      // A movie's info bar: Movies (the header's second button) › the first film › Play.
      await moved('BACK', /^live\/channels\//);
      await moved('UP', /^live\/header\//);
      for (let i = Number((await focus(page)).split('/')[2]); i < 1; i += 1) await remote.go(next, `live/header/${i + 1}`);
      await moved('OK', /^movies\//);
      await expect(page.getByTestId('movies-screen')).toHaveAttribute('data-status', 'ready');
      await settled(page.getByTestId('movies-screen'));
      await moved('OK', /^movie\//);
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player')).not.toHaveAttribute('data-movie', '');
      await expectCountdown(page, 'player-countdown', 'suhoor', fajr);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
    });

    await test.step('Larger text: the header and the info bar still fit', async () => {
      await startAt(maghrib + 30_000, { ...quiet, largeText: 'on' });
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await expectCountdown(page, 'live-countdown', 'suhoor', fajr);
      expect(await misfits(page, '.live__header')).toEqual([]);
      await shot(page, `ramadan-suhoor-large-${locale}`);
      await moved('OK', /^player\//);
      await expect(page.getByTestId('player-bar')).toBeVisible();
      await expectCountdown(page, 'player-countdown', 'suhoor', fajr);
      expect(await misfits(page, '[data-testid="player-bar"]')).toEqual([]);
      await shot(page, `ramadan-bar-large-${locale}`);
    });

    expect(errors).toEqual([]);
  });
}
