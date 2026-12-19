import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { FileMedia } from '../apps/mock-provider/src/file-media';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { prayerTimes } from '../packages/core/src/prayer-times';
import { expectShown, shownAlert } from './alerts';
import { ordered } from './live-rows';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';
import { NO_PRODUCTION_FLAGS } from '../tv-defines.config';

/**
 * A prayer alert's Pause and Mute on the generated media (RELAY step 69e2b; `pnpm e2e:media`, CI
 * job `media`), with the TV's zone UTC. Each test writes the prayer settings into the profile: a
 * city whose longitude puts one prayer (`solve`) on a whole minute `at` just ahead of the real
 * clock, alerted for 5 minutes. The page's clock starts 45 s before `at`, time flowing.
 * - **A movie paused** (en, ar): it plays; the page's clock jumps to `at` (a movie has no frozen
 *   picture rule): the card says "Paused until …" with "Resume now", the `<video>` paused; the
 *   clock jumps to the length's end: the card goes and the movie plays on.
 * - **Mute** (ar): the movie plays on silent under "Sound off until …"; "Sound on" early gives the
 *   sound back.
 * - **A live channel with catch-up held** (en): live keeps the real clock (a jump would read as a
 *   frozen picture), so the test waits for `at`: 101 is held (66d) under the card; "Resume now"
 *   plays its archive from the pause minute.
 * The fallback (no mute, or the TV's mute with the screen reader on) is unit-tested
 * (prayer-clock.test.ts). Screenshots: artifacts/screenshots.
 */
const MEDIA_DIR = path.resolve(import.meta.dirname, '../.cache/media');
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LENGTH = 5;
/** How long the app has, on the page's clock, to start a stream before the alert's minute. */
const LEAD_MS = 45_000;
const LATITUDE = 21.43;
const LABEL = { en: 'Test City, Saudi Arabia', ar: 'مدينة الاختبار، السعودية' };
const OPTIONS = { method: 'ummAlQura', asr: 'shafii', highLatitude: 'middle', ramadan: false } as const;
/** The prayers a test may alert (not Isha: Umm al-Qura moves it in Ramadan). */
const NAMES = ['fajr', 'dhuhr', 'asr', 'maghrib'] as const;
type Name = (typeof NAMES)[number];

test.use({ timezoneId: 'UTC', launchOptions: { args: [...NO_PRODUCTION_FLAGS, '--enable-blink-features=AudioVideoTracks'] } });

let app: MockServer;
let host: string;
/** The archive windows the mock served (`X-Mock-Archive-Start`, epoch seconds), in order. */
const archiveStarts: number[] = [];

test.beforeAll(async () => {
  expect(existsSync(path.join(MEDIA_DIR, 'manifest.json')), `no generated media in ${MEDIA_DIR}: run pnpm mock:media first`).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  // The real clock: live streams sit on the epoch timeline.
  app = await mock({ now: Date.now, media: new FileMedia({ dir: MEDIA_DIR }) });
  app.addHook('onResponse', async (_request, reply) => {
    const start = reply.getHeader('x-mock-archive-start');
    if (start !== undefined) archiveStarts.push(Number(start));
  });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The prayer and the city's longitude that put it on the minute `at` (the page rounds a time to its minute), on `at`'s UTC day. */
function solve(at: number): { name: Name; longitude: number } {
  const d = new Date(at);
  const day = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  for (const name of NAMES) {
    // About 4 minutes earlier for each degree east.
    let longitude = 0;
    for (let i = 0; i < 8; i += 1) {
      const times = prayerTimes(day, { latitude: LATITUDE, longitude }, OPTIONS);
      if (times === null) break;
      longitude = Math.round((longitude + (times[name] - at) / 240_000) * 10_000) / 10_000;
    }
    const times = Math.abs(longitude) <= 175 ? prayerTimes(day, { latitude: LATITUDE, longitude }, OPTIONS) : null;
    if (times !== null && Math.round(times[name] / MINUTE) * MINUTE === at) return { name, longitude };
  }
  throw new Error(`no prayer falls on ${new Date(at).toISOString()} at latitude ${LATITUDE}`);
}

/** A time as the app shows it in UTC: `h:mm` and the day's half in the page's words. */
function shown(ms: number, tag: 'en' | 'ar'): string {
  const at = new Date(ms);
  const hours = at.getUTCHours();
  const half = hours < 12 ? (tag === 'ar' ? 'ص' : 'AM') : tag === 'ar' ? 'م' : 'PM';
  // The card's times never break: a no-break space before the day's half.
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(at.getUTCMinutes()).padStart(2, '0')}${String.fromCharCode(0xa0)}${half}`;
}

/** The stage's `<video>`: its clock, picture, pause and mute. */
function video(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('#stage video') as HTMLVideoElement | null;
    return v === null ? null : { time: v.currentTime, width: v.videoWidth, paused: v.paused, muted: v.muted };
  });
}

async function expectMoving(page: Page): Promise<void> {
  const before = await video(page);
  await page.waitForTimeout(1500);
  const after = await video(page);
  expect(before?.width ?? 0).toBeGreaterThan(0);
  expect((after?.time ?? 0) - (before?.time ?? 0), 'the picture moves').toBeGreaterThan(0.5);
}

/** Moves the page's clock on to `target` (ms), firing the timers due on the way; nothing when it is there already. */
async function clockTo(page: Page, target: number): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  if (target > now) await page.clock.fastForward(target - now);
}

interface Alerted {
  readonly live: Locator;
  readonly at: number;
  readonly name: Name;
  readonly id: string;
}

/**
 * After onboarding: the prayer settings with one prayer on the next whole minute (two minutes on when
 * channel 101's hour has just begun: the list's now/next and the page agree), alerted as `kind`,
 * then the app started again with the page's clock `LEAD_MS` before it.
 */
async function alertAhead(page: Page, live: Locator, remote: RemoteDriver, kind: 'pause' | 'mute', locale: string): Promise<Alerted> {
  let at = Math.ceil((Date.now() + 1) / MINUTE) * MINUTE;
  if (at % HOUR < 2 * MINUTE) at += 2 * MINUTE;
  const { name, longitude } = solve(at);
  const d = new Date(at);
  await appIdle(page);
  await page.goto('/?screen=gallery');
  await writeProfile(page, {
    prayer: { city: { id: 1, label: LABEL, country: 'SA', latitude: LATITUDE, longitude }, method: 'ummAlQura', alerts: { [name]: { kind, minutes: LENGTH } } },
  });
  await page.clock.install({ time: at - LEAD_MS });
  await page.goto(`/?locale=${locale}`);
  await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(live);
  return { live, at, name, id: `prayer:${name}:${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}` };
}

/** From the live list: Movies, the first film's details, Play; the picture moving. */
async function playMovie(page: Page, remote: RemoteDriver, forward: 'LEFT' | 'RIGHT'): Promise<Locator> {
  await remote.go('UP', 'live/header/0');
  await remote.go(forward, 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(page.getByTestId('movies-screen')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await remote.go('OK', 'movie/actions/0');
  await expect(page.getByTestId('movie-details')).toHaveAttribute('data-status', 'read');
  await remote.go('OK', 'player/seek/0');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-movie', /:movie:/);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);
  return player;
}

/** The card's words: the prayer, its minute, the city, and what the alert did until its end. */
async function expectCard(page: Page, alerted: Alerted, tag: 'en' | 'ar', key: 'prayerAlert.paused' | 'prayerAlert.muted', button: 'prayerAlert.resume' | 'prayerAlert.soundOn'): Promise<void> {
  const words = tag === 'ar' ? AR : ENGLISH;
  const card = await shownAlert(page);
  expect(card.id).toBe(alerted.id);
  expect(card.title).toBe(words[`prayer.${alerted.name}`]);
  expect(card.message).toBe(
    words[key]
      .replace('{time}', shown(alerted.at, tag))
      .replace('{city}', LABEL[tag])
      .replace('{until}', shown(alerted.at + LENGTH * MINUTE, tag)),
  );
  expect(card.labels).toEqual([words[button]]);
  expect(card.focused).toBe(0);
  expect(await misfits(page)).toEqual([]);
}

for (const [locale, tag] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`pauses a movie at a prayer's minute and plays it on at the alert's end (step 69e2b, ${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    const alerted = await alertAhead(page, live, remote, 'pause', locale);
    const player = await playMovie(page, remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
    await expectShown(page, '');

    await clockTo(page, alerted.at + 1_000);
    await expectShown(page, alerted.id);
    await expectCard(page, alerted, tag, 'prayerAlert.paused', 'prayerAlert.resume');
    await expect(player).toHaveAttribute('data-state', 'paused');
    const still = (await video(page))!;
    expect(still.paused).toBe(true);
    await page.screenshot({ path: path.join(SHOTS, `prayer-pause-${tag}-movie.png`), animations: 'disabled' });

    // Still paused just before the length's end; past it, the card goes and the movie plays on.
    await clockTo(page, alerted.at + LENGTH * MINUTE - 5_000);
    await expectShown(page, alerted.id);
    expect((await video(page))!).toMatchObject({ paused: true, time: still.time });
    await clockTo(page, alerted.at + LENGTH * MINUTE + 1_000);
    await expectShown(page, '');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);
    await remote.expectFocus('player/seek/0');
    expect(errors).toEqual([]);
  });
}

test('mutes a movie at a prayer\'s minute, and "Sound on" gives the sound back early (step 69e2b, ar-SA)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=ar-SA');
  const alerted = await alertAhead(page, live, remote, 'mute', 'ar-SA');
  const player = await playMovie(page, remote, 'LEFT');
  expect((await video(page))!.muted).toBe(false);

  await clockTo(page, alerted.at + 1_000);
  await expectShown(page, alerted.id);
  await expectCard(page, alerted, 'ar', 'prayerAlert.muted', 'prayerAlert.soundOn');
  // It plays on, silent.
  expect((await video(page))!.muted).toBe(true);
  await expect(player).toHaveAttribute('data-state', 'playing');
  await expectMoving(page);
  await page.screenshot({ path: path.join(SHOTS, 'prayer-mute-ar-movie.png'), animations: 'disabled' });

  // "Sound on" (OK) before the length's end.
  await remote.press('OK');
  await expectShown(page, '');
  expect((await video(page))!.muted).toBe(false);
  await expect(player).toHaveAttribute('data-state', 'playing');
  // The length's end changes nothing more.
  await clockTo(page, alerted.at + LENGTH * MINUTE + 1_000);
  expect((await video(page))!.muted).toBe(false);
  expect(errors).toEqual([]);
});

test('holds a live channel with catch-up at a prayer\'s minute; "Resume now" plays its archive from the pause minute (step 69e2b, en-US)', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  expect([ordered[0]!.id, ordered[0]!.archiveDays]).toEqual([101, 7]);
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  const alerted = await alertAhead(page, live, remote, 'pause', 'en-US');
  await remote.press('OK');
  const player = page.getByTestId('player');
  await expect(page.getByTestId('player-now')).toBeVisible();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);

  // Live keeps the real clock: the page's reaches the minute by itself.
  await expect.poll(async () => (await shownAlert(page)).id, { timeout: LEAD_MS + 30_000, intervals: [500] }).toBe(alerted.id);
  await expectCard(page, alerted, 'en', 'prayerAlert.paused', 'prayerAlert.resume');
  await expect(player).toHaveAttribute('data-state', 'paused');
  await expect(player).not.toHaveAttribute('data-archive', '');
  const seek = page.getByTestId('player-seek');
  const pausedAt = Number(await seek.getAttribute('data-at'));
  expect(Math.floor(pausedAt / MINUTE) * MINUTE).toBe(alerted.at);
  expect((await video(page))!.paused).toBe(true);
  await page.screenshot({ path: path.join(SHOTS, 'prayer-pause-en-live.png'), animations: 'disabled' });

  // "Resume now" once the archive holds a few seconds past the pause minute.
  await page.waitForTimeout(Math.max(0, alerted.at + 10_000 - Date.now()));
  const asked = archiveStarts.length;
  await remote.press('OK');
  await expectShown(page, '');
  await expect.poll(() => archiveStarts.length, { timeout: 15_000 }).toBeGreaterThan(asked);
  expect(archiveStarts.slice(asked).every((s) => s === alerted.at / 1000)).toBe(true);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).not.toHaveAttribute('data-archive', '');
  await expectMoving(page);
  expect(stripIsolates((await page.getByTestId('player-aired').textContent()) ?? '')).toContain('min behind live');
  expect(errors).toEqual([]);
});
