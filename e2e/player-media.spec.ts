import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { parseScenario } from '../apps/mock-provider/src/faults';
import { FileMedia } from '../apps/mock-provider/src/file-media';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { EN_TIPS } from '../apps/tv/src/i18n/en-tips';
import { stripIsolates } from '../packages/core/src/bidi';
import { OK_CLICK_WINDOW_MS } from '../packages/ui/src/focus/navigator';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import { colours } from './colours';
import { doc, startConfigServer } from './config-server';
import { programmes } from '../apps/mock-provider/src/epg';
import { guideOf, ordered } from './live-rows';
import { tipsShown } from './alerts';
import { addXtreamAndWatch, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';
import { checkNow, licence, tvOn } from './two-tvs';
import { NO_PRODUCTION_FLAGS } from '../tv-defines.config';

/**
 * The player in the app on the generated media (RELAY step 20a; `pnpm e2e:media`, in
 * `pnpm verify:media`, CI job `media`): OK on a live channel plays it full screen through the
 * browser platform's Html5Engine (desktop Chromium refuses the `.ts` form, the `.m3u8` plays and
 * is remembered), a zap plays the next one, and when the mock breaks the stream's segments the
 * player retries under the "Reconnecting…" badge (no error card) until the stream comes back.
 * The picture goes black meanwhile: Html5Engine closes the connection before each reopen (the
 * last frame kept on screen is later work).
 *
 * The track menu (RELAY step 20b) on the multi-audio MKV: the UI's language chosen as the tracks
 * appear, a pick from the menu, and the channel's choice kept across a zap and, through the
 * profile, across a relaunch that starts on that channel (step 20c1). `audioTracks` is behind a
 * Blink flag on the desktop (webOS ships it), turned on here.
 *
 * The stream info (RELAY step 20c2a) on real live channels: the picture size, the frame rate and
 * the bitrate measured from the `<video>`'s counters, the format and the player.
 *
 * "Test stream" (RELAY step 40b): a dev-signed config names the mock's first channel (SMPTE bars
 * with a tone) as Lablo's test stream; Settings › "Check the connection" › "Test stream" plays it
 * on the app's player under the test screen's bar, and back on the page its line says it played
 * (HLS, the time to the picture) while "Last stream" still says nothing played.
 *
 * The picture's 4:3 mode (RELAY step 20c2b) on a real picture, read from the screen's pixels.
 *
 * Radio (RELAY step 37b): the mock's radio channel (MP3 in HLS segments, no picture) plays through
 * the `<video>` past the 5 s a picture would have had, with the radio card on the dark stage, in
 * English, Arabic and the pseudo-locale.
 *
 * Pause on live (RELAY step 66d), in English and Arabic: PLAY_PAUSE on "Lablo Test 1 SMPTE" (seven
 * days of archive) holds its picture as a paused catch-up of the programme on air ("Paused", "1 min
 * behind live"); PLAY_PAUSE again asks the archive for the pause minute and plays it. On "Lablo
 * Test FR - Mire" (no archive) the pause is plain ("Paused" in the bar's head),
 * and PLAY_PAUSE plays it live again with the hint. Both bars, and the hint, fit at both text sizes.
 *
 * Rewind on live (RELAY step 66e), in English and Arabic: RW on "Lablo Test 1 SMPTE" plays its
 * archive from the minute five minutes back (or the programme's start), the picture moving, behind
 * live; "Go live" at the end of the seek bar's row (fitting at both text sizes) plays it live again.
 *
 * Catch-up from the guide (RELAY step 25a): "Start over" (step 96c) in a programme's details plays it
 * from the archive (the desktop refuses the `.ts` timeshift; its `.m3u8` form plays), and the
 * mock served the programme's own start.
 *
 * A movie (RELAY step 26c): "Play" in Big Buck Bunny's details plays its MP4; three RIGHTs seek
 * 30 s on inside the file (no new play) and the frames move on from there; FF stops 10 s before
 * the end, and the end shows "The movie has ended", whose "Back" returns to the details.
 *
 * Resume (RELAY step 26d): Big Buck Bunny left five minutes in keeps that place (to the second);
 * "Resume from 5:0x" plays its file from within 5 s of it, the frames moving on.
 *
 * An episode (RELAY step 27c1): "Lablo Test Series" S1 E1 (an MKV) left a minute in keeps that
 * place in its row ("Resume from 1:0x"); OK there plays its file from within 5 s of it. Played to
 * its end, "The episode has ended" offers the next one (step 27c2: "Next: S1 E2 · Tone and
 * Clock", "Starts in 10 s"), which plays after the countdown, its frames moving; Back lands on it.
 *
 * The setup funnel (RELAY step 63a): the first play to its first frame sends `first_play` once,
 * with nothing of the source; a zap sends none, and Lablo's test stream counts as no play.
 *
 * A licence that is used: where only an unused one is paid back, the list's preview and a play
 * before its time leave "Ask for your money back" there; the first full-screen play from then on
 * takes it away, for good (a check and a restart); a licence bought later has its own.
 *
 * The live list's preview (RELAY step 67b), in English and Arabic: resting on "Lablo Test 1 SMPTE"
 * plays it in the box at the list's inline end, its picture moving, the screen's background
 * around the box (the hole); OK opens the player full screen (one play: previews don't count) and
 * Back brings the preview again. Since step 67c on the same stream both ways: the `<video>` gets no
 * new source and no `load()`.
 */
const MEDIA_DIR = path.resolve(import.meta.dirname, '../.cache/media');
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

test.use({ launchOptions: { args: [...NO_PRODUCTION_FLAGS, '--enable-blink-features=AudioVideoTracks'] } });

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

/** A telemetry send now (the test hook), its answer. */
function sendNow(page: Page): Promise<unknown> {
  return page.evaluate(() => window.__LABLO_TEST__!.sendTelemetry());
}

/** The funnel's steps in the stand-in API's telemetry posts, in order (step 63a). */
function funnelSteps(posts: readonly string[]): unknown[] {
  const steps: unknown[] = [];
  for (const body of posts) for (const e of (JSON.parse(body) as { events: { kind: string; step?: unknown }[] }).events) if (e.kind === 'funnel') steps.push(e.step);
  return steps;
}

/** The kinds in the stand-in API's telemetry posts, in order. */
function kindsOf(posts: readonly string[]): string[] {
  const kinds: string[] = [];
  for (const body of posts) for (const e of (JSON.parse(body) as { events: { kind: string }[] }).events) kinds.push(e.kind);
  return kinds;
}

/** The stage's `<video>`: its clock and picture. */
function video(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('#stage video') as HTMLVideoElement | null;
    return v === null ? null : { time: v.currentTime, width: v.videoWidth, height: v.videoHeight, paused: v.paused };
  });
}

async function expectMoving(page: Page): Promise<void> {
  const before = await video(page);
  await page.waitForTimeout(1500);
  const after = await video(page);
  expect(before?.width ?? 0).toBeGreaterThan(0);
  expect((after?.time ?? 0) - (before?.time ?? 0), 'the picture moves').toBeGreaterThan(0.5);
}

/**
 * Back over a playing picture with the info bar up only hides the bar, and the player stays
 * (step 96n1, W4): the caller's next Back leaves. The bar is shown afresh first (once it has hidden
 * by itself), so its own timer can't hide it between INFO and Back.
 */
async function backHidesBar(page: Page, remote: RemoteDriver): Promise<void> {
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', /^(playing|buffering)$/);
  await expect(player).toHaveAttribute('data-info', 'false', { timeout: 15_000 });
  await remote.press('INFO');
  await expect(player).toHaveAttribute('data-info', 'true');
  await remote.press('BACK');
  await expect(player).toHaveAttribute('data-info', 'false');
  expect(await remote.focusPath()).toMatch(/^player\//);
}

test('plays a live channel in the app, zaps to the next, and shows "Reconnecting…" through a broken stream until it comes back', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await remote.press('OK');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'hls');
  await expectMoving(page);
  // The bar goes 5 s after the last key once the picture shows.
  await expect(player).toHaveAttribute('data-info', 'false', { timeout: 10_000 });
  await remote.press('INFO');
  await expect(page.getByTestId('player-bar')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'player-live-en.png'), animations: 'disabled' });

  // CH+: the next channel, straight to HLS (remembered for the source).
  await remote.press('CH_UP');
  await expect(player).toHaveAttribute('data-playing', '1');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'hls');
  await expectMoving(page);

  // The panel stops serving the stream's segments: the player retries with the badge up.
  app.mockState.scenario = parseScenario({ description: 'Segments fail', rules: [{ match: { path: '/hls/**' }, faults: [{ type: 'status', status: 503 }] }] }, 'broken-segments');
  await expect(player).toHaveAttribute('data-state', 'reconnecting', { timeout: 60_000 });
  await expect(page.getByTestId('player-reconnecting')).toBeVisible();
  await expect(page.getByTestId('player-card')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'player-reconnecting-en.png'), animations: 'disabled' });
  // It comes back before the player gives up.
  app.mockState.scenario = null;
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 40_000 });
  await expect(page.getByTestId('player-reconnecting')).toHaveCount(0);
  await expectMoving(page);

  await backHidesBar(page, remote);
  await remote.press('BACK');
  await remote.expectFocus('live/channels/1');
  // The stream goes on in the live list's box (step 67c); to the rail, it stops: the stage's element holds no source.
  await expect(page.getByTestId('live-preview')).toHaveAttribute('data-on', 'true');
  const src = (): Promise<string | null> => page.evaluate(() => (document.querySelector('#stage video') as HTMLVideoElement).getAttribute('src'));
  expect(await src()).not.toBeNull();
  // "All channels", after "Recently watched" since the plays (step 92b).
  await remote.go('LEFT', 'live/rail/1');
  await expect.poll(src).toBeNull();
  // The failed segments are logged by the browser.
  expect(errors.filter((e) => e.indexOf('status of 503') === -1)).toEqual([]);
});

/** The stage's `<video>`: which of its audio tracks plays (the Blink flag lists them). */
function enabledAudio(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('#stage video') as (HTMLVideoElement & { audioTracks?: { length: number; [i: number]: { enabled: boolean; language: string } } }) | null;
    const list = v?.audioTracks;
    if (list === undefined) return null;
    const out: string[] = [];
    for (let i = 0; i < list.length; i += 1) if (list[i]!.enabled) out.push(list[i]!.language);
    return out;
  });
}

test("the audio menu on a stream with three languages: the UI's language first, a pick from the menu, remembered for the channel across a relaunch", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  // Channel 104 (row 5) answers with the multi-audio MKV (AAC ara, eng, spa; ara is its default):
  // desktop Chromium lists no languages for HLS audio, but it does for Matroska.
  const mkv = `http://${host}/movie/${U}/${P}/206.mkv`;
  await page.route(`**/live/${U}/${P}/104.*`, (route) => route.fulfill({ status: 302, headers: { location: mkv } }));
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  for (let i = 0; i < 5; i += 1) await remote.press('DOWN');
  await remote.expectFocus('live/channels/5');
  await remote.press('OK');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  // English, the UI's language, took over from the file's Arabic as the tracks appeared.
  await expect.poll(() => enabledAudio(page)).toEqual(['eng']);
  await expectMoving(page);

  await remote.press('AUDIO');
  await remote.expectFocus('tracks/audio/1');
  const menu = page.getByTestId('tracks');
  await expect(menu).toHaveAttribute('data-switching', 'reliable');
  expect(await page.getByTestId('tracks-audio-list').locator('[role=menuitemradio]').allTextContents()).toEqual(['Arabic', 'English', 'Spanish']);
  await expect(page.getByTestId('tracks-audio-1')).toHaveAttribute('data-selected', 'true');
  // No in-band subtitles on the desktop.
  await expect(page.getByTestId('tracks-text-note')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'player-tracks-media-en.png'), animations: 'disabled' });

  // Arabic from the menu: it plays at once, without a restart, and the menu stays.
  await remote.press('UP', 'OK');
  await expect(page.getByTestId('tracks-audio-0')).toHaveAttribute('data-selected', 'true');
  await expect.poll(() => enabledAudio(page)).toEqual(['ara']);
  await expect(menu).toHaveAttribute('data-refused', '');
  await expect(player).toHaveAttribute('data-state', 'playing');
  await expect(player).toHaveAttribute('data-session', '1');
  await remote.press('BACK');
  await expect(player).toHaveAttribute('data-menu', 'false');

  // Away to the next channel and back: the channel's own choice wins over the UI's language.
  await remote.press('CH_UP');
  await expect(player).toHaveAttribute('data-playing', '6');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await remote.press('CH_DOWN');
  await expect(player).toHaveAttribute('data-playing', '5');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect.poll(() => enabledAudio(page)).toEqual(['ara']);
  await remote.press('AUDIO');
  await remote.expectFocus('tracks/audio/0');
  await remote.press('BACK');
  await expect(player).toHaveAttribute('data-menu', 'false');
  await backHidesBar(page, remote);
  await remote.press('BACK');
  await remote.expectFocus('live/channels/5');

  // A relaunch (step 20c1): the last channel plays at once, in the Arabic the profile kept for it.
  await page.reload();
  await remote.expectFocus('player/actions/1');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-playing', '5');
  await expect.poll(() => enabledAudio(page)).toEqual(['ara']);
  await backHidesBar(page, remote);
  await remote.press('BACK');
  await remote.expectFocus('live/channels/5');
  expect(errors).toEqual([]);
});

/** The stage's `<video>`: the languages of its text tracks that show. */
function showingText(page: Page) {
  return page.evaluate(() => {
    const v = document.querySelector('#stage video') as HTMLVideoElement | null;
    if (v === null) return null;
    const out: string[] = [];
    for (let i = 0; i < v.textTracks.length; i += 1) if (v.textTracks[i]!.mode === 'showing') out.push(v.textTracks[i]!.language);
    return out;
  });
}

/** Settings › "Player"'s track languages in OK order from the app's (step 84b), and the stream's names for them. */
const TRACK_ORDER = ['ar', 'en', 'fr', 'es'] as const;
const STREAM_AUDIO = { ara: 'ar', eng: 'en', spa: 'es' } as const;

for (const { locale, audio, subtitles } of [
  { locale: 'en-US', audio: 'ara', subtitles: 'en' },
  { locale: 'ar-SA', audio: 'eng', subtitles: 'ar' },
  // A language the app's own two aren't (step 84b): Spanish sound, French subtitles.
  { locale: 'en-US', audio: 'spa', subtitles: 'fr' },
] as const) {
  test(`Settings › "Player"'s languages on real tracks (step 38d3): the sound and the subtitles chosen there, not the app's language (${locale}, ${audio}, ${subtitles})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const next = locale === 'ar-SA' ? 'LEFT' : 'RIGHT';
    // Desktop Chromium lists no in-band subtitles: the stage's <video> gets three text tracks,
    // Arabic, English and French (as webOS's <video> lists a stream's), before the stream's tracks
    // are read.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const v = document.querySelector('#stage video') as (HTMLVideoElement & { labloTracks?: boolean }) | null;
        if (v === null || v.labloTracks === true) return;
        v.labloTracks = true;
        v.addTextTrack('subtitles', 'Arabic', 'ar');
        v.addTextTrack('subtitles', 'English', 'en');
        v.addTextTrack('subtitles', 'French', 'fr');
      }).observe(document, { childList: true, subtree: true });
    });
    // Channel 104 (row 5) answers with the multi-audio MKV (AAC ara, eng, spa; ara is its default).
    const mkv = `http://${host}/movie/${U}/${P}/206.mkv`;
    await page.route(`**/live/${U}/${P}/104.*`, (route) => route.fulfill({ status: 302, headers: { location: mkv } }));
    const remote = new RemoteDriver(page);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    // Settings › "Player": an audio language the app's language isn't (OK round Arabic, English,
    // French, Spanish).
    await openSettings(remote, next);
    await toSettingsRow(remote, 'player');
    await remote.go('OK', 'player-settings/rows/0');
    for (let i = 0; i <= TRACK_ORDER.indexOf(STREAM_AUDIO[audio]); i += 1) await remote.press('OK');
    await expect(page.getByTestId('player-settings-audio')).toHaveAttribute('data-value', STREAM_AUDIO[audio]);
    // The subtitles: OK round to theirs, the same way.
    await remote.go('DOWN', 'player-settings/rows/1');
    for (let i = 0; i <= TRACK_ORDER.indexOf(subtitles); i += 1) await remote.press('OK');
    await expect(page.getByTestId('player-settings-subtitles')).toHaveAttribute('data-value', subtitles);
    await remote.go('BACK', settingsRow('player'));
    await remote.go('BACK', 'live/header/5');
    await remote.go('DOWN', 'live/channels/0');
    for (let i = 1; i <= 5; i += 1) await remote.go('DOWN', `live/channels/${i}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    // Both chosen as the tracks appeared (the subtitles after the sound, in the same pass).
    await expect.poll(() => showingText(page)).toEqual([subtitles]);
    await expect.poll(() => enabledAudio(page)).toEqual([audio]);
    await expectMoving(page);
    // And it stays: the app's language would have switched the sound.
    expect(await enabledAudio(page)).toEqual([audio]);
    await remote.press('SUBTITLES');
    // (Each row by its track's id: the <video>'s index.)
    await expect(page.getByTestId(`tracks-text-${TRACK_ORDER.indexOf(subtitles)}`)).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('tracks-text-off')).toHaveAttribute('data-selected', 'false');
    await remote.press('BACK');
    await expect(player).toHaveAttribute('data-menu', 'false');
    expect(errors).toEqual([]);
  });
}

/** A figure of the stream info panel. */
function figure(page: Page, id: string) {
  return page.getByTestId(`stream-info-${id}`).locator('.stream-info__value');
}

/** The panel's bitrate in kb/s. */
async function kbps(page: Page): Promise<number> {
  const shown = (await figure(page, 'bitrate').textContent()) ?? '';
  const m = /^([\d.]+) (kb|Mb)\/s$/.exec(shown.replace(/[\u2066-\u2069]/g, ''));
  if (m === null) return NaN;
  return Number(m[1]) * (m[2] === 'Mb' ? 1000 : 1);
}

test('the stream info on real live channels: the size, a measured frame rate and bitrate, the format and the player, following a channel change', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  // Lablo Test 1 SMPTE: 960x540 at 25 fps, about 0.5 Mb/s of video.
  await remote.press('OK');
  const player = page.getByTestId('player');
  await remote.expectFocus('player/actions/1');
  // "Edit", then its first row: "Stream info" (step 96n2).
  for (let i = 2; i <= 4; i += 1) await remote.go('RIGHT', `player/actions/${i}`);
  await remote.go('OK', 'channel-edit/actions/0');
  await expect(page.getByTestId('channel-edit')).toHaveAttribute('data-pending', '0');
  await remote.go('OK', 'player/actions/4');
  await expect(player).toHaveAttribute('data-stats', 'true');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  const info = page.getByTestId('player-stream-info');
  await expect(info).toHaveAttribute('data-picture', 'true');
  await expect(figure(page, 'resolution')).toHaveText('960×540');
  await expect(figure(page, 'format')).toHaveText('HLS');
  await expect(figure(page, 'engine')).toHaveText('HTML5');
  // Measured over a few seconds of playback.
  await expect(figure(page, 'fps')).toHaveText(/^(2[2-8]) fps$/, { timeout: 10_000 });
  await expect.poll(() => kbps(page), { timeout: 10_000 }).toBeGreaterThan(200);
  expect(await kbps(page)).toBeLessThan(2000);
  // The <video> names no codec.
  await expect(page.getByTestId('stream-info-video')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'player-stream-info-live-en.png'), animations: 'disabled' });

  // The number 6: Lablo Sports Test HD, 1280x720 at 50 fps, about 1.8 Mb/s of video.
  await remote.press('DIGIT_6');
  await expect(player).toHaveAttribute('data-playing', '8', { timeout: 5_000 });
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-stats', 'true');
  await expect(figure(page, 'resolution')).toHaveText('1280×720', { timeout: 10_000 });
  await expect(figure(page, 'fps')).toHaveText(/^(4[5-9]|5[0-5]) fps$/, { timeout: 10_000 });
  await expect.poll(() => kbps(page), { timeout: 10_000 }).toBeGreaterThan(1000);

  await backHidesBar(page, remote);
  await remote.press('BACK');
  await remote.expectFocus('live/channels/8');

  // Settings › "Check the connection" (step 40a): the last stream played over HLS, and when its picture came.
  for (let i = 7; i >= 0; i -= 1) await remote.go('UP', `live/channels/${i}`);
  await openSettings(remote, 'RIGHT');
  await toSettingsRow(remote, 'connection');
  await remote.go('OK', 'connection-check/actions/0');
  await expect(page.getByTestId('connection')).toHaveAttribute('data-verdict', 'ok');
  const last = stripIsolates((await page.getByTestId('connection-last-value').textContent()) ?? '');
  expect(last).toMatch(/^Played \(HLS\): the picture after \d+(\.\d)? s$/);
  await expect(page.getByTestId('connection-last')).toHaveAttribute('data-tone', 'ok');
  expect(errors).toEqual([]);
});

test('"Test stream" plays the config\'s link on the app\'s player under its bar; the page says it played, the last stream untouched (step 40b)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const server = await startConfigServer('');
  try {
    // The mock's first channel (Lablo Test 1 SMPTE: bars and a tone) stands in for Lablo's test pattern.
    server.serve(devSignedAnswer(doc({ kill: [], testStream: { url: `http://${host}/live/${U}/${P}/101.m3u8` } })));
    const query = `locale=en-US&api=${encodeURIComponent(server.origin)}`;
    // (What the usage reports say of the test stream is checked below: this TV said yes to them.)
    await addXtreamAndWatch(remote, { host, username: U, password: P }, query, 20_000, 'all');
    await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.config()?.status ?? null)).toBe('fresh');
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'connection');
    await remote.go('OK', 'connection-check/actions/0');
    await expect(page.getByTestId('connection')).toHaveAttribute('data-verdict', 'ok');
    await expect(page.getByTestId('connection-test-value')).toHaveText('Not played yet');
    await remote.go('RIGHT', 'connection-check/actions/1');
    await remote.go('OK', 'test-stream/test/0');
    const screen = page.getByTestId('test-stream');
    await expect(screen).toHaveAttribute('data-phase', 'playing', { timeout: 30_000 });
    await expect(page.getByTestId('test-stream-state')).toHaveText('If you see the picture and hear the sound, this TV and Lablo play video.');
    // The bars move on the stage, under the transparent page.
    await expectMoving(page);
    expect(await video(page)).toMatchObject({ width: 960, height: 540 });
    await page.screenshot({ path: path.join(SHOTS, 'test-stream-playing-en.png'), animations: 'disabled' });

    await remote.go('BACK', 'connection-check/actions/1');
    await expect(page.locator('html')).toHaveAttribute('data-player', 'off');
    // The player let the stream go.
    await expect.poll(() => page.evaluate(() => document.querySelector('#stage video')?.getAttribute('src') ?? null)).toBeNull();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-verdict', 'ok');
    expect(stripIsolates((await page.getByTestId('connection-test-value').textContent()) ?? '')).toMatch(/^Played \(HLS\): the picture after \d+(\.\d)? s$/);
    await expect(page.getByTestId('connection-test')).toHaveAttribute('data-tone', 'ok');
    // The test isn't a provider's stream: "Last stream" (and telemetry) never hear of it. Opened
    // again (a fresh check, its result cleared), the page reads the last stream again.
    await remote.go('BACK', settingsRow('connection'));
    await remote.go('OK', 'connection-check/actions/0');
    await expect(page.getByTestId('connection-test-value')).toHaveText('Not played yet');
    await expect(page.getByTestId('connection-last-value')).toHaveText('Nothing played since Lablo started');
    // Nor the funnel (step 63a): onboarding's steps, no play and no first play.
    expect(await sendNow(page)).toMatchObject({ state: 'sent' });
    expect(funnelSteps(server.telemetry.posts)).toEqual(['install', 'first_source']);
    expect(kindsOf(server.telemetry.posts)).not.toContain('play_result');
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("the first play to its first frame sends the funnel's first play, once; a zap sends none (step 63a)", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const server = await startConfigServer(devSignedAnswer(doc({})));
  try {
    const query = `locale=en-US&api=${encodeURIComponent(server.origin)}`;
    await addXtreamAndWatch(remote, { host, username: U, password: P }, query, 20_000, 'all');
    // Onboarding's steps first.
    expect(await sendNow(page)).toMatchObject({ state: 'sent' });
    expect(funnelSteps(server.telemetry.posts)).toEqual(['install', 'first_source']);

    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect.poll(async () => ((await sendNow(page)) as { state: string } | null)?.state === 'sent' && kindsOf(server.telemetry.posts).includes('play_result'), { timeout: 15_000 }).toBe(true);
    expect(funnelSteps(server.telemetry.posts)).toEqual(['install', 'first_source', 'first_play']);
    const plays = kindsOf(server.telemetry.posts).filter((kind) => kind === 'play_result').length;

    // CH+: another first frame, no funnel step.
    await remote.press('CH_UP');
    await expect(player).toHaveAttribute('data-playing', '1');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect.poll(async () => ((await sendNow(page)) as { state: string } | null)?.state === 'sent' && kindsOf(server.telemetry.posts).filter((kind) => kind === 'play_result').length > plays, { timeout: 15_000 }).toBe(true);
    expect(funnelSteps(server.telemetry.posts)).toEqual(['install', 'first_source', 'first_play']);
    for (const body of server.telemetry.posts) for (const secret of [U, P, host, 'http']) expect(body).not.toContain(secret);
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test('a licence paid back only while it is unused: the first full-screen play from its time on uses it, the preview never does', async ({ page }) => {
  test.setTimeout(180_000);
  const tv = tvOn('TV', page, 'en-US');
  const { remote } = tv;
  const server = await startConfigServer(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - 86_400_000) })));
  try {
    const open = (usedFrom: number) => ({ state: 'licensed', licence: { kind: 'home' }, refund: { state: 'open', until: Date.now() + 3 * 86_400_000, usedFrom } }) as const;
    const refund = () => licence(page).then((v) => (v === null ? 'no view' : (v.refund ?? null)));
    const column = page.getByTestId('live-preview');
    const player = page.getByTestId('player');
    const query = `locale=en-US&api=${encodeURIComponent(server.origin)}`;
    /** OK on the list's channel: full screen, playing; then back on the list, its preview playing. */
    const play = async (): Promise<void> => {
      await remote.press('OK');
      await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
      await backHidesBar(page, remote);
      await remote.go('BACK', 'live/channels/0');
      await expect(column).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    };
    await addXtreamAndWatch(remote, { host, username: U, password: P }, query);
    await remote.expectFocus('live/channels/0');
    await expect(column).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });

    // The trial still runs for an hour: a play now doesn't use what was bought.
    const later = Date.now() + 3_600_000;
    server.licence.next = open(later);
    expect((await checkNow(page))?.refund).toMatchObject({ state: 'open', usedFrom: later });
    await play();
    expect(await refund()).toMatchObject({ state: 'open', usedFrom: later });

    // It counts from a minute ago: the preview playing leaves it as it is, full screen uses it.
    const now = Date.now() - 60_000;
    server.licence.next = open(now);
    expect((await checkNow(page))?.refund).toMatchObject({ state: 'open', usedFrom: now });
    await page.waitForTimeout(2_000);
    await expect(column).toHaveAttribute('data-state', 'playing');
    expect(await refund()).toMatchObject({ state: 'open', usedFrom: now });
    await play();
    expect(await refund()).toBeNull();

    // The same answer from the server again, and a restart: it stays used, and the page has no button.
    expect((await checkNow(page))?.refund).toBeUndefined();
    await page.goto(`/?${query}`);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 30_000 }).toBe('licensed');
    expect((await checkNow(page))?.refund).toBeUndefined();
    // (The app starts on the channel watched last.)
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await backHidesBar(page, remote);
    await remote.press('BACK');
    await expect.poll(() => remote.focusPath()).toMatch(/^live\//);

    // One bought after that play is unused, until the next.
    const bought = Date.now() - 1_000;
    server.licence.next = open(bought);
    expect((await checkNow(page))?.refund).toMatchObject({ state: 'open', usedFrom: bought });
    expect(tv.errors).toEqual([]);
  } finally {
    await server.close();
  }
});

/** Black: the side bars. The SMPTE HD bars' edges are 40% grey. */
const dark = (rgb: number[]): boolean => rgb.every((v) => v < 24);

test('the picture in 4:3 on a real live channel: the 16:9 bars squeezed into the middle, black at the sides', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  // Lablo Test 1 SMPTE: 960x540 HD colour bars, grey at both edges.
  await remote.press('OK');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);
  // Fit: the 16:9 picture fills the 16:9 screen, edge to edge (above the info bar).
  const edges = [[24, 200], [1896, 200]] as const;
  expect((await colours(page, edges)).map(dark)).toEqual([false, false]);
  await remote.expectFocus('player/actions/1');
  await remote.go('RIGHT', 'player/actions/2');
  await remote.press('OK');
  await remote.press('OK');
  await remote.press('OK');
  await expect(player).toHaveAttribute('data-picture', '4:3');
  // The picture between x 240 and 1680, black beside it; the stream plays on.
  const shown = await colours(page, [...edges, [216, 200], [264, 200], [1656, 200], [1704, 200]]);
  expect(shown.map(dark)).toEqual([true, true, true, false, false, true]);
  await expectMoving(page);
  await expect(player).toHaveAttribute('data-plays', '1');
  await page.screenshot({ path: path.join(SHOTS, 'player-picture-43-live-en.png'), animations: 'disabled' });
  // Fit again: edge to edge.
  await remote.press('OK');
  await expect(player).toHaveAttribute('data-picture', 'fit');
  expect((await colours(page, edges)).map(dark)).toEqual([false, false]);
  await backHidesBar(page, remote);
  await remote.press('BACK');
  await remote.expectFocus('live/channels/0');
  expect(errors).toEqual([]);
});

/** Settings › "Player"'s "Info bar stays" as the profile keeps it (`player.options.infoBar`; absent for 5 s). */
function storedInfoBar(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            const player = (req.result as { doc: { player: { options?: Record<string, unknown> } } }).doc.player;
            resolve(player.options?.['infoBar'] ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/**
 * The bar still up 16 s after `opened` (the player opened about then), Back hides it while the
 * picture plays on, the second leaves onto `focus`. At 5 s the bar would be gone by then: its timer
 * runs from the opening in 5 s steps and hides it at the first step after the picture came, here
 * within 10 s.
 */
async function barStays30(page: Page, remote: RemoteDriver, opened: number, focus: string): Promise<void> {
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-info', 'true');
  expect(Date.now() - opened, 'the picture came within 10 s').toBeLessThan(10_000);
  await page.waitForTimeout(Math.max(0, opened + 16_000 - Date.now()));
  await expect(player).toHaveAttribute('data-state', /^(playing|buffering)$/);
  await expect(player).toHaveAttribute('data-info', 'true');
  await remote.press('BACK');
  await expect(player).toHaveAttribute('data-info', 'false');
  expect(await remote.focusPath()).toMatch(/^player\//);
  await expectMoving(page);
  await remote.press('BACK');
  await remote.expectFocus(focus);
}

test('"Info bar stays" at 30 s on a real live channel (step 96n1, W4): kept in the profile, the bar still up 16 s after the channel opened, Back hides it, a second Back leaves; the same after a relaunch', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await openSettings(remote, 'RIGHT');
  await toSettingsRow(remote, 'player');
  await remote.go('OK', 'player-settings/rows/0');
  for (let i = 1; i <= 9; i += 1) await remote.go('DOWN', `player-settings/rows/${i}`);
  const row = page.getByTestId('player-settings-infoBar');
  await expect(row).toHaveAttribute('data-value', '5');
  expect(await storedInfoBar(page)).toBeNull();
  // OK round 5, 10 and 30 seconds.
  await remote.press('OK', 'OK');
  await expect(row).toHaveAttribute('data-value', '30');
  await expect(page.getByTestId('player-settings-infoBar-value')).toHaveText('30 seconds');
  await expect.poll(() => storedInfoBar(page)).toBe('30');
  await remote.go('BACK', settingsRow('player'));
  await remote.go('BACK', 'live/header/5');
  await remote.go('DOWN', 'live/channels/0');
  // Settings' seconds reach the player of this run.
  await remote.press('OK');
  await barStays30(page, remote, Date.now(), 'live/channels/0');
  // A relaunch: the last channel plays at once, with the profile's seconds.
  await page.reload();
  await remote.expectFocus('player/actions/1', 10_000);
  await barStays30(page, remote, Date.now(), 'live/channels/0');
  expect(errors).toEqual([]);
});

/** The screen's background (`--color-bg`, #0b0f14), around the preview's box. */
const BG = [11, 15, 20];

for (const [locale, lang] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`the live list's preview plays a real picture in its box, the screen's background around it (step 67b), in ${lang}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.expectFocus('live/channels/0');
    const column = page.getByTestId('live-preview');
    await expect(column).toHaveAttribute('data-previews', '1', { timeout: 5_000 });
    await expect(column).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);
    // The SMPTE bars in the box (x 1184, or 96 in Arabic; y 134; 640x360); the background beside it and under the column's lines.
    const x = lang === 'ar' ? 96 : 1184;
    expect((await colours(page, [[x + 160, 200], [x + 480, 200], [x + 320, 300]])).map(dark)).toEqual([false, false, false]);
    const gap = lang === 'ar' ? 96 + 640 + 16 : 1184 - 16;
    expect(await colours(page, [[gap, 300], [x + 320, 1000]])).toEqual([BG, BG]);
    await page.screenshot({ path: path.join(SHOTS, `live-preview-media-${lang}.png`), animations: 'disabled' });
    // From here, every new source and every load() on a media element (step 67c: none, the stream plays on).
    await countMediaLoads(page);
    // OK: the player full screen on the same stream, the picture edge to edge; previews aren't plays.
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(player).toHaveAttribute('data-plays', '1');
    await expect(page.locator('html')).toHaveAttribute('data-preview', 'off');
    await expectMoving(page);
    expect((await colours(page, [[24, 200], [1896, 200]])).map(dark)).toEqual([false, false]);
    // Back (after a first that hides the bar, step 96n1): the same stream in the box at once, still playing: no new preview.
    await backHidesBar(page, remote);
    await remote.press('BACK');
    await remote.expectFocus('live/channels/0');
    await expect(column).toHaveAttribute('data-on', 'true');
    await expect(column).toHaveAttribute('data-state', 'playing');
    await expectMoving(page);
    expect((await colours(page, [[x + 160, 200]])).map(dark)).toEqual([false]);
    expect(await column.getAttribute('data-previews')).toBe('1');
    expect(await mediaLoads(page)).toEqual({ srcs: 0, loads: 0 });
    expect(errors).toEqual([]);
  });
}

/** Counts, from now on, each `src` set and each `load()` on the page's media elements (step 67c). */
async function countMediaLoads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __mediaLoads: { srcs: number; loads: number } };
    w.__mediaLoads = { srcs: 0, loads: 0 };
    const proto = HTMLMediaElement.prototype;
    const load = proto.load;
    proto.load = function (this: HTMLMediaElement): void {
      w.__mediaLoads.loads += 1;
      load.call(this);
    };
    const src = Object.getOwnPropertyDescriptor(proto, 'src')!;
    Object.defineProperty(proto, 'src', {
      configurable: true,
      enumerable: src.enumerable,
      get: src.get,
      set(this: HTMLMediaElement, value: string): void {
        w.__mediaLoads.srcs += 1;
        src.set!.call(this, value);
      },
    });
  });
}

/** What `countMediaLoads` counted. */
function mediaLoads(page: Page): Promise<{ srcs: number; loads: number }> {
  return page.evaluate(() => (window as unknown as { __mediaLoads: { srcs: number; loads: number } }).__mediaLoads);
}

/** The `<video>`'s no-picture limit (`NO_PICTURE_MS` in packages/player/src/html5-engine.ts). */
const NO_PICTURE_MS = 5000;

/**
 * Our strings in the radio card, in the pseudo-locale: anything with letters outside the
 * provider's text (`translate="no"`) must be bracketed (en-XA's labels end in `]`).
 */
function radioUntranslated(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid=player-radio]');
    if (root === null) return ['no radio card'];
    const out: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.nodeValue ?? '').trim();
      if (!/\p{L}/u.test(text) || node.parentElement?.closest('[translate="no"]') != null) continue;
      if (!(text.startsWith('[') && text.endsWith(']'))) out.push(text);
    }
    return out;
  });
}

/** The radio card's box and its parts' boxes (left, top, width, height), rounded. */
function radioBoxes(page: Page) {
  return page.evaluate(() => {
    const box = (id: string): number[] | null => {
      const el = document.querySelector(`[data-testid=${id}]`);
      if (el === null) return null;
      const r = el.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    };
    const name = document.querySelector('[data-testid=player-radio-name]') as HTMLElement | null;
    const logo = document.querySelector('[data-testid=player-radio-logo]') as HTMLImageElement | null;
    return {
      card: box('player-radio'),
      mark: box('player-radio-mark'),
      logo: box('player-radio-logo'),
      decoded: logo !== null && logo.complete && logo.naturalWidth > 0,
      cut: name === null ? null : name.scrollWidth > name.clientWidth,
    };
  });
}

/** The mock's catalog before a radio run gave the radio channel a logo (put back after the test). */
let plainCatalog: MockServer['mockState']['catalog'] | null = null;
test.afterEach(() => {
  if (plainCatalog === null) return;
  app.mockState.catalog = plainCatalog;
  plainCatalog = null;
});

for (const [locale, lang] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
  ['en-XA', 'xa'],
] as const) {
  test(`plays a radio channel with no picture: the radio card on the dark stage, its clock moving past the no-picture limit, no failure (step 37b, ${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // In Arabic the radio channel has a logo (the mock's 1x1 PNG): the card shows it in place of the
    // mark. In the pseudo-locale it has one that fails to load: the card falls back to the mark.
    const logo = locale === 'ar-SA';
    if (locale !== 'en-US') {
      const plain = app.mockState.catalog;
      plainCatalog = plain;
      app.mockState.catalog = { ...plain, live: plain.live.map((c) => (c.id === 108 ? { ...c, logo: true } : c)) };
    }
    let failedLogos = 0;
    if (locale === 'en-XA') {
      await page.route('**/images/channel-108.png', (route) => {
        failedLogos += 1;
        return route.fulfill({ status: 404, body: '' });
      });
    }
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    // A channel with a picture: no card.
    await expect(player).toHaveAttribute('data-radio', 'false');
    await expect(page.getByTestId('player-radio')).toHaveCount(0);

    // The number 8: Lablo Radio Test, MP3 in HLS segments with no picture.
    await remote.press('DIGIT_8');
    await expect(player).toHaveAttribute('data-plays', '2', { timeout: 5_000 });
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(player).toHaveAttribute('data-container', 'hls');
    await expect(player).toHaveAttribute('data-radio', 'true');
    const card = page.getByTestId('player-radio');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-logo', String(logo));
    await expect(page.getByTestId('player-radio-name')).toHaveText('Lablo Radio Test');
    await expect(page.getByTestId(logo ? 'player-radio-logo' : 'player-radio-mark')).toBeVisible();
    await expect(page.getByTestId(logo ? 'player-radio-mark' : 'player-radio-logo')).toHaveCount(0);
    // The pseudo-locale's logo was asked for, once: it failed, and the mark stays.
    expect(failedLogos).toBe(locale === 'en-XA' ? 1 : 0);
    // Past the 5 s a picture would have had: still playing, with no picture, and no second open.
    const before = await video(page);
    await page.waitForTimeout(NO_PICTURE_MS + 1000);
    const after = await video(page);
    expect(after?.width).toBe(0);
    expect(after?.paused).toBe(false);
    expect((after?.time ?? 0) - (before?.time ?? 0), 'the radio plays on').toBeGreaterThan(NO_PICTURE_MS / 1000);
    await expect(player).toHaveAttribute('data-state', 'playing');
    await expect(player).toHaveAttribute('data-failure', '');
    await expect(player).toHaveAttribute('data-plays', '2');
    await expect(page.getByTestId('player-card')).toHaveCount(0);
    // The card: in the middle, the logo (whole in its 16:9 box) or the mark centred over the name,
    // nothing cut; the stage black around it.
    const boxes = await radioBoxes(page);
    expect(boxes.card).toEqual([360, 300, 1200, expect.any(Number)]);
    if (logo) {
      expect(boxes.logo).toEqual([760, 300, 400, 224]);
      expect(boxes.decoded).toBe(true);
    } else {
      expect(boxes.mark).toEqual([872, 324, 176, 176]);
    }
    expect(boxes.cut).toBe(false);
    expect((await colours(page, [[24, 200], [1896, 200], [960, 1000]])).map(dark)).toEqual([true, true, true]);
    // The bar went 5 s after the last key: the card alone.
    await expect(player).toHaveAttribute('data-info', 'false', { timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOTS, `player-radio-${lang}.png`), animations: 'disabled' });
    if (locale === 'en-XA') {
      expect(await radioUntranslated(page)).toEqual([]);
      await expect(card.locator('.z-badge')).toHaveText(/^\[.+\]$/u);
    } else {
      await expect(card.locator('.z-badge')).toHaveText(locale === 'en-US' ? 'Radio' : 'إذاعة');
    }
    // The bar over it: the card stays under it.
    await remote.press('INFO');
    await expect(page.getByTestId('player-bar')).toBeVisible();
    await expect(card).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, `player-radio-bar-${lang}.png`), animations: 'disabled' });
    // The pseudo-locale's logo failed to load: the browser logs its 404.
    expect(errors.filter((e) => locale !== 'en-XA' || e.indexOf('404') === -1)).toEqual([]);
    if (locale !== 'en-US') return;

    // CH-: back to a channel with a picture, and the card goes.
    await remote.press('CH_DOWN');
    await expect(player).toHaveAttribute('data-plays', '3', { timeout: 5_000 });
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(player).toHaveAttribute('data-radio', 'false');
    await expect(page.getByTestId('player-radio')).toHaveCount(0);
    await expectMoving(page);
    expect(errors).toEqual([]);
  });
}

test('plays a programme gone by from the archive: "Start over" in its details, the picture moving (steps 25a, 96c)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  // The guide on the first channel (Lablo Test 1 SMPTE: seven days of archive, colour bars), a cell back from now.
  await remote.go('UP', 'live/header/0');
  await remote.go('OK', 'guide/grid/0');
  const screen = page.getByTestId('guide-screen');
  await expect(screen).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  const focusedStart = (): Promise<number> =>
    page.evaluate(() => Number(document.querySelector('[data-testid=guide-screen] .z-guide__cell[data-state=focused]')?.getAttribute('data-start') ?? NaN));
  const onAir = await focusedStart();
  await remote.press('LEFT');
  await expect.poll(focusedStart).toBeLessThan(onAir);
  const start = await focusedStart();
  await remote.go('OK', 'programme/actions/0');
  await expect(page.getByTestId('programme-archive')).toHaveText('Start over');
  const asked = archiveStarts.length;
  await remote.go('OK', 'player/seek/0');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-archive', String(start));
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'hls');
  await expectMoving(page);
  // Every archive answer was the programme's own start.
  const served = archiveStarts.slice(asked);
  expect(served.length).toBeGreaterThan(0);
  expect(served.every((s) => s === start * 60)).toBe(true);
  await page.screenshot({ path: path.join(SHOTS, 'player-catchup-en.png'), animations: 'disabled' });

  // Step 25d: RIGHT on the seek bar seeks inside the archive's HLS (no new URL): the clock jumps a
  // minute on, the seek bar says so, and the picture moves on from there.
  const seek = page.getByTestId('player-seek');
  const from = (await video(page))!.time;
  const answered = archiveStarts.length;
  await remote.press('RIGHT');
  await expect.poll(async () => (await video(page))!.time, { timeout: 15_000 }).toBeGreaterThan(from + 55);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);
  expect(archiveStarts.length).toBe(answered);
  await expect.poll(async () => Number(await seek.getAttribute('data-at')) - start * 60_000, { timeout: 5000 }).toBeGreaterThan(60_000);
  await expect(seek).toHaveAttribute('data-seeking', 'false');
  // PLAY/PAUSE pauses the picture ("Paused" on the bar), and plays it on.
  await remote.press('PLAY_PAUSE');
  await expect(player).toHaveAttribute('data-state', 'paused');
  await expect(seek).toContainText('Paused');
  const still = (await video(page))!;
  await page.waitForTimeout(1000);
  expect((await video(page))!).toMatchObject({ paused: true, time: still.time });
  await page.screenshot({ path: path.join(SHOTS, 'player-catchup-paused-en.png'), animations: 'disabled' });
  await remote.press('PLAY_PAUSE');
  await expect(player).toHaveAttribute('data-state', 'playing');
  await expectMoving(page);
  await backHidesBar(page, remote);
  await remote.go('BACK', 'guide/grid/0');
  expect(errors).toEqual([]);
});

/** The player's bar (and what sits over it) has every line inside its box, at both text sizes (step 66d: the walk has no picture to pause). */
async function expectFits(page: Page, root: string): Promise<void> {
  expect(await misfits(page, root)).toEqual([]);
  await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
  try {
    await page.waitForTimeout(300);
    expect(await misfits(page, root)).toEqual([]);
  } finally {
    await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
  }
}

for (const [locale, tag] of [
  ['en-US', 'en'],
  ['ar-SA', 'ar'],
] as const) {
  test(`pauses live (step 66d, ${locale}): with catch-up it holds the picture and plays the archive from the pause minute; without, live again with a hint`, async ({ page }) => {
    test.setTimeout(240_000);
    const words = tag === 'ar' ? AR : EN;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    expect([ordered[0]!.id, ordered[0]!.archiveDays, ordered[2]!.id, ordered[2]!.archiveDays]).toEqual([101, 7, 110, 0]);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    // The list's now/next for the channel is in (the bar shows its programme).
    await expect(page.getByTestId('player-now')).toBeVisible();
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);

    // 101 (seven days of archive): PLAY_PAUSE holds the picture, as a paused catch-up of the programme on air.
    await remote.press('PLAY_PAUSE');
    await expect(player).toHaveAttribute('data-state', 'paused');
    await expect(player).not.toHaveAttribute('data-archive', '');
    await remote.expectFocus('player/seek/0');
    const seek = page.getByTestId('player-seek');
    expect(stripIsolates((await seek.textContent()) ?? '')).toContain(words['player.paused']);
    await expect(seek).toHaveAttribute('data-behind', '1');
    expect(stripIsolates((await page.getByTestId('player-aired').textContent()) ?? '')).toContain(tag === 'ar' ? 'متأخر عن البث المباشر' : 'min behind live');
    const still = (await video(page))!;
    expect(still.width).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    expect((await video(page))!).toMatchObject({ paused: true, time: still.time });
    const pausedAt = Number(await seek.getAttribute('data-at'));
    await expectFits(page, '[data-testid=player-bar]');
    await page.screenshot({ path: path.join(SHOTS, `player-live-paused-${tag}.png`), animations: 'disabled' });

    // Resumed after two segments' time: the archive from the pause minute, its picture moving. (Its end is 66b's: the
    // desktop's HLS player didn't always send `ended` at an archive's end, leg 185, so the e2e doesn't wait for it.)
    await page.waitForTimeout(12_000);
    const asked = archiveStarts.length;
    await remote.press('PLAY_PAUSE');
    await expect.poll(() => archiveStarts.length, { timeout: 15_000 }).toBeGreaterThan(asked);
    expect(archiveStarts.slice(asked).every((s) => s === Math.floor(pausedAt / 60_000) * 60)).toBe(true);
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(player).not.toHaveAttribute('data-archive', '');
    await expectMoving(page);

    // 110 (no archive): a plain pause, "Paused" in the bar's head; PLAY_PAUSE plays it live again with the hint.
    await remote.press('CH_UP');
    await remote.press('CH_UP');
    await expect(player).toHaveAttribute('data-playing', '2');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await remote.press('PLAY_PAUSE');
    await expect(player).toHaveAttribute('data-state', 'paused');
    await expect(page.getByTestId('player-paused')).toBeVisible();
    await expect(seek).toHaveCount(0);
    await expect(player).toHaveAttribute('data-archive', '');
    await expectFits(page, '[data-testid=player-bar]');
    const plays = Number(await player.getAttribute('data-plays'));
    const before = archiveStarts.length;
    await remote.press('PLAY_PAUSE');
    await expect(player).toHaveAttribute('data-plays', String(plays + 1));
    const hint = page.getByTestId('player-live-again');
    await expect(hint).toBeVisible();
    expect(stripIsolates((await hint.textContent()) ?? '')).toBe(words['player.liveAgain']);
    await expectFits(page, '.player__bottom');
    await page.screenshot({ path: path.join(SHOTS, `player-live-again-${tag}.png`), animations: 'disabled' });
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(hint).toHaveCount(0, { timeout: 10_000 });
    await expectMoving(page);
    expect(archiveStarts.length).toBe(before);
    expect(errors).toEqual([]);
  });

  test(`rewinds live (step 66e, ${locale}): RW plays the archive from five minutes back with its picture moving; "Go live" plays live again`, async ({ page }) => {
    test.setTimeout(180_000);
    const words = tag === 'ar' ? AR : EN;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(page.getByTestId('player-now')).toBeVisible();
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);

    // RW on 101: one archive play, from the minute five minutes back (or the programme's start), its picture moving.
    const asked = archiveStarts.length;
    const pressed = Date.now();
    await remote.press('RW');
    await expect.poll(() => archiveStarts.length, { timeout: 15_000 }).toBeGreaterThan(asked);
    const answered = Date.now();
    const onAir = Number(await player.getAttribute('data-archive'));
    const from = archiveStarts[asked]! / 60;
    const rewound = (ms: number): number => Math.max(Math.floor((ms - 5 * 60_000) / 60_000), onAir);
    expect([rewound(pressed), rewound(answered)]).toContain(from);
    expect(archiveStarts.slice(asked).every((s) => s === from * 60)).toBe(true);
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);
    const seek = page.getByTestId('player-seek');
    await expect(seek).toHaveAttribute('data-behind', /^[1-9]\d*$/);

    // "Go live" at the seek bar's row's end, the seventh button (DOWN shows the bar first if it hid).
    await expect.poll(async () => {
      await remote.press('DOWN');
      return remote.focusPath();
    }).toBe('player/actions/1');
    const button = page.getByTestId('player-go-live');
    await expect(button).toBeVisible();
    expect(stripIsolates((await button.textContent()) ?? '')).toBe(words['player.goLive']);
    await expectFits(page, '[data-testid=player-bar]');
    await page.screenshot({ path: path.join(SHOTS, `player-live-rewound-${tag}.png`), animations: 'disabled' });
    for (let i = 2; i <= 5; i += 1) await remote.go(next, `player/actions/${i}`);
    const plays = Number(await player.getAttribute('data-plays'));
    const served = archiveStarts.length;
    await remote.press('OK');
    await expect(player).toHaveAttribute('data-plays', String(plays + 1));
    await expect(player).toHaveAttribute('data-archive', '');
    await expect(button).toHaveCount(0);
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expectMoving(page);
    expect(archiveStarts.length).toBe(served);
    expect(errors).toEqual([]);
  });

  test(`shows live pause and rewind (step 96o2, W1, ${locale}): OK opens the bar onto the timeline at "Live"; LEFT goes a minute back, OK on it holds the picture`, async ({ page }) => {
    test.setTimeout(180_000);
    const words = tag === 'ar' ? AR : EN;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(page.getByTestId('player-now')).toBeVisible();
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    // 101 (seven days of archive) live: the timeline at the live edge, in place of the programme line's progress; the play's bar keeps the buttons.
    const seek = page.getByTestId('player-seek');
    await expect(seek).toHaveAttribute('data-live', 'true');
    await expect(page.locator('[data-testid=player-now] .player__progress')).toHaveCount(0);
    expect(stripIsolates((await page.getByTestId('player-aired').textContent()) ?? '')).toBe(words['player.live']);
    await remote.expectFocus('player/actions/1');

    // Back hides the bar; OK opens it onto the timeline, no new stream.
    await remote.press('BACK');
    await expect(player).toHaveAttribute('data-info', 'false');
    await remote.press('OK');
    await remote.expectFocus('player/seek/0');
    await expect(seek).toHaveClass(/is-focused/);
    await expect(player).toHaveAttribute('data-plays', '1');
    await expectFits(page, '[data-testid=player-bar]');

    // The start's tip (step 96o2b, `catchup-keys`): the key strip "◀ Rewind · OK Pause" just above the bar, centred,
    // the Left key's arrow unturned in Arabic too; written once it showed. It takes no key: LEFT below still rewinds.
    const strip = page.getByTestId('tip-strip');
    await expect(strip).toBeVisible();
    const tips = tag === 'ar' ? AR : EN_TIPS;
    const parts = strip.locator('.tip-strip__part');
    await expect(parts).toHaveCount(2);
    await expect(parts.nth(0)).toContainText(tips['tips.liveRewind.left']);
    await expect(parts.nth(1)).toContainText(tips['tips.liveRewind.ok']);
    expect(await strip.locator('.tip-strip__key').evaluateAll((keys) => keys.map((key) => [key.getAttribute('data-key'), key.getAttribute('aria-label')]))).toEqual([
      ['left', tips['tips.key.left']],
      ['ok', tips['tips.key.ok']],
    ]);
    const [line, bar] = [(await strip.locator('.tip-strip__line').boundingBox())!, (await page.getByTestId('player-bar').boundingBox())!];
    expect(bar.y - (line.y + line.height)).toBeCloseTo(16, 0);
    expect(Math.abs(line.x + line.width / 2 - 960)).toBeLessThanOrEqual(1);
    // In Arabic the parts run right to left (Rewind first, at the right); the arrow's tip is at its left either way.
    const [rewindBox, pauseBox] = [(await parts.nth(0).boundingBox())!, (await parts.nth(1).boundingBox())!];
    expect(tag === 'ar' ? rewindBox.x > pauseBox.x : rewindBox.x < pauseBox.x).toBe(true);
    expect(await strip.locator('.tip-strip__arrow').evaluate((arrow) => getComputedStyle(arrow).transform)).toBe('none');
    await expect.poll(() => tipsShown(page)).toContain('catchup-keys');
    await page.screenshot({ path: path.join(SHOTS, `player-live-seek-${tag}.png`), animations: 'disabled' });

    // LEFT (in Arabic too: the timeline runs left to right): a minute back, then the archive from that minute; the strip goes.
    const asked = archiveStarts.length;
    const pressed = Date.now();
    await remote.press('LEFT');
    await expect(seek).toHaveAttribute('data-behind', '1');
    await expect(strip).toHaveCount(0);
    await expect.poll(() => archiveStarts.length, { timeout: 15_000 }).toBeGreaterThan(asked);
    const answered = Date.now();
    const onAir = Number(await player.getAttribute('data-archive'));
    const back = (ms: number): number => Math.max(Math.floor((ms - 60_000) / 60_000), onAir);
    expect([back(pressed), back(answered)]).toContain(archiveStarts[asked]! / 60);
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });

    // "Go live" (the last button; DOWN shows the bar first if it hid), then the timeline again: Back hides the bar, OK opens it onto it, OK holds the picture.
    await expect.poll(async () => {
      await remote.press('DOWN');
      return remote.focusPath();
    }).toBe('player/actions/1');
    for (let i = 2; i <= 5; i += 1) await remote.go(next, `player/actions/${i}`);
    await remote.press('OK');
    await expect(player).toHaveAttribute('data-archive', '');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(seek).toHaveAttribute('data-live', 'true');
    const plays = Number(await player.getAttribute('data-plays'));
    await remote.press('BACK');
    await expect(player).toHaveAttribute('data-info', 'false');
    await remote.press('OK');
    await remote.expectFocus('player/seek/0');
    await remote.press('OK');
    await expect(player).toHaveAttribute('data-state', 'paused');
    expect(stripIsolates((await seek.textContent()) ?? '')).toContain(words['player.paused']);
    await expect(seek).toHaveAttribute('data-behind', '1');
    await expect(player).toHaveAttribute('data-plays', String(plays));
    await remote.expectFocus('player/seek/0');
    // The strip was the start's one tip: the bar opening onto the timeline again shows none.
    await expect(strip).toHaveCount(0);

    // A pointer's click on the timeline (the LG's Magic Remote) holds the picture as OK does (step 102c; it used to
    // pause the live stream bare, behind nothing): played on from the pause minute, "Go live", then a click.
    await remote.press('OK');
    await expect(player).not.toHaveAttribute('data-archive', '');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect.poll(async () => {
      await remote.press('DOWN');
      return remote.focusPath();
    }).toBe('player/actions/1');
    for (let i = 2; i <= 5; i += 1) await remote.go(next, `player/actions/${i}`);
    await remote.press('OK');
    await expect(player).toHaveAttribute('data-archive', '');
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    await expect(seek).toHaveAttribute('data-live', 'true');
    const live = Number(await player.getAttribute('data-plays'));
    // (A click within the window of the last OK is that key's twin, as the Magic Remote sends both: it would only move the focus.)
    await page.waitForTimeout(OK_CLICK_WINDOW_MS);
    await seek.click();
    await expect(player).toHaveAttribute('data-state', 'paused');
    await expect(seek).toHaveAttribute('data-behind', '1');
    await expect(player).toHaveAttribute('data-plays', String(live));
    expect(errors).toEqual([]);
  });

  test(`steps a refused minute back (step 66f, ${locale}): under a 120 s lag, LEFT's minute is refused and a minute further back plays, its picture moving`, async ({ page }) => {
    test.setTimeout(330_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await remote.press('OK');
    const player = page.getByTestId('player');
    await expect(page.getByTestId('player-now')).toBeVisible();
    await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
    // The first 20 s of a minute, three minutes into the programme on air (live-lag.spec.ts says why).
    const MINUTE = 60_000;
    await expect
      .poll(
        async () => {
          const now = Date.now();
          if (now % MINUTE < 20_000 && now - programmes(guideOf(ordered[0]!)!, now, now + 1)[0]!.start >= 3 * MINUTE) return true;
          await page.waitForTimeout(500);
          return false;
        },
        { timeout: 240_000, intervals: [0] },
      )
      .toBe(true);
    app.mockState.scenario = parseScenario({ description: 'Every archive 120 s behind now', rules: [{ faults: [{ type: 'catchup-lag', lag_s: 120 }] }] }, 'catchup-lag');
    try {
      if ((await player.getAttribute('data-info')) === 'true') await remote.press('INFO');
      await expect(player).toHaveAttribute('data-info', 'false');
      const asked = archiveStarts.length;
      const pressed = Date.now();
      await remote.press('LEFT');
      expect(pressed % MINUTE).toBeLessThan(40_000);
      const first = Math.floor((pressed - MINUTE) / MINUTE) * 60;
      // The refusals carry no archive headers: every window served is the minute further back.
      await expect.poll(() => archiveStarts.length, { timeout: 60_000 }).toBeGreaterThan(asked);
      expect(archiveStarts.slice(asked).every((s) => s === first - 60)).toBe(true);
      await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
      await expect(player).not.toHaveAttribute('data-archive', '');
      await expect(page.getByTestId('player-card')).toHaveCount(0);
      await expectMoving(page);
      // The bar hides once the picture plays: DOWN shows it (and moves to the buttons), behind live.
      await expect.poll(async () => {
        await remote.press('DOWN');
        return remote.focusPath();
      }).toBe('player/actions/1');
      await expect(page.getByTestId('player-seek')).toHaveAttribute('data-behind', /^[2-9]$/);
      await expect(page.getByTestId('player-go-live')).toBeVisible();
      await page.screenshot({ path: path.join(SHOTS, `player-live-stepped-${tag}.png`), animations: 'disabled' });
    } finally {
      app.mockState.scenario = null;
    }
    // The refusals' own lines: the browser logs each archive answered 404.
    expect(errors.filter((e) => e !== 'console: Failed to load resource: the server responded with a status of 404 (Not Found)')).toEqual([]);
  });
}

test('plays a movie from its details, seeks inside it with the frames moving on, and ends on "The movie has ended" (step 26c)', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await remote.go('UP', 'live/header/0');
  await remote.go('RIGHT', 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(page.getByTestId('movies-screen')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await remote.go('OK', 'movie/actions/0');
  await expect(page.getByTestId('movie-details')).toHaveAttribute('data-status', 'read');
  await remote.go('OK', 'player/seek/0');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-movie', /:movie:201$/);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'mp4');
  await expectMoving(page);
  // The bar's length is the file's, once the engine knows it.
  const duration = await page.evaluate(() => (document.querySelector('#stage video') as HTMLVideoElement).duration * 1000);
  await expect.poll(async () => Number(await player.getAttribute('data-length'))).toBe(duration);

  // Three RIGHTs: 30 s on inside the file (no new play), the frames moving on from there.
  const plays = await player.getAttribute('data-plays');
  const from = (await video(page))!.time;
  await remote.press('RIGHT');
  await remote.press('RIGHT');
  await remote.press('RIGHT');
  await expect.poll(async () => (await video(page))!.time, { timeout: 15_000 }).toBeGreaterThan(from + 28);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);
  await expect(player).toHaveAttribute('data-plays', plays!);
  const seek = page.getByTestId('player-seek');
  await expect(seek).toHaveAttribute('data-seeking', 'false');
  await page.screenshot({ path: path.join(SHOTS, 'player-movie-en.png'), animations: 'disabled' });

  // FF until it stops 10 s before the end; the end's card, then its "Back" to the details.
  for (let i = 0; i < 4; i += 1) await remote.press('FF');
  await expect.poll(async () => Number(await seek.getAttribute('data-at'))).toBe(duration - 10_000);
  await expect(page.getByTestId('player-ended')).toContainText('The movie has ended', { timeout: 40_000 });
  await expect(player).toHaveAttribute('data-state', 'ended');
  await expect(player).toHaveAttribute('data-zone', 'card');
  await page.screenshot({ path: path.join(SHOTS, 'player-movie-ended-en.png'), animations: 'disabled' });
  await remote.go('OK', 'movie/actions/0');
  await expect(page.getByTestId('movie-details')).toHaveAttribute('data-status', 'read');
  await remote.go('BACK', 'movies/grid/0');
  expect(errors).toEqual([]);
});

test('resumes a movie within 5 s of where it was left, inside its file (step 26d)', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  await remote.go('UP', 'live/header/0');
  await remote.go('RIGHT', 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(page.getByTestId('movies-screen')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await remote.go('OK', 'movie/actions/0');
  const details = page.getByTestId('movie-details');
  await expect(details).toHaveAttribute('data-status', 'read');
  await remote.go('OK', 'player/seek/0');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });

  // FF: five minutes on inside the file, the frames moving on from there.
  await remote.press('FF');
  await expect.poll(async () => (await video(page))!.time, { timeout: 15_000 }).toBeGreaterThan(300);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);

  // Back (after a first that hides the bar, step 96n1): the place the picture was at, to the second (it plays on while the key goes in).
  await backHidesBar(page, remote);
  const left = (await video(page))!.time * 1000;
  await remote.go('BACK', 'movie/actions/0');
  await expect(details).not.toHaveAttribute('data-resume', '');
  const kept = Number(await details.getAttribute('data-resume'));
  expect(kept - left).toBeGreaterThanOrEqual(0);
  expect(kept - left).toBeLessThan(3_000);
  await expect(page.getByTestId('movie-resume')).toHaveText(/^Resume from \S*5:\d\d\S*$/);
  await expect(page.getByTestId('movie-resume')).toHaveAttribute('data-state', 'focused');

  // "Resume": the file from within 5 s of that place, the frames moving on.
  await remote.go('OK', 'player/seek/0');
  await expect(player).toHaveAttribute('data-from', String(kept));
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  const at = (await video(page))!.time * 1000;
  expect(Math.abs(at - kept), `resumed at ${Math.round(at)} ms, left at ${kept} ms`).toBeLessThanOrEqual(5_000);
  await expectMoving(page);
  await page.screenshot({ path: path.join(SHOTS, 'player-movie-resumed-en.png'), animations: 'disabled' });
  await backHidesBar(page, remote);
  await remote.go('BACK', 'movie/actions/0');
  expect(errors).toEqual([]);
});

test('resumes an episode within 5 s of where it was left, inside its file, and its end plays the next (steps 27c1, 27c2)', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  // "Series", "Recently updated" (302, then 301), OK on "Lablo Test Series": its first episode.
  await remote.go('UP', 'live/header/0');
  await remote.go('RIGHT', 'live/header/1');
  await remote.go('RIGHT', 'live/header/2');
  await remote.go('OK', 'series/grid/0');
  await expect(page.getByTestId('series-screen')).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await remote.go('RIGHT', 'series/grid/1');
  await remote.press('OK');
  const details = page.getByTestId('show-details');
  await expect(details).toHaveAttribute('data-status', 'read');
  await remote.expectFocus('show/episodes/0');
  await remote.go('OK', 'player/seek/0');
  const player = page.getByTestId('player');
  await expect(player).toHaveAttribute('data-movie', /:episode:3001$/);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'mkv');

  // Six RIGHTs: a minute on, the frames moving on from there.
  for (let i = 0; i < 6; i += 1) await remote.press('RIGHT');
  await expect.poll(async () => (await video(page))!.time, { timeout: 15_000 }).toBeGreaterThan(60);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expectMoving(page);

  // Back (after a first that hides the bar, step 96n1): the details on that episode, its place to the second (it plays on while the key goes in).
  await backHidesBar(page, remote);
  const left = (await video(page))!.time * 1000;
  await remote.go('BACK', 'show/episodes/0');
  const row = page.getByTestId('episode-0');
  await expect(row).not.toHaveAttribute('data-resume', '');
  const kept = Number(await row.getAttribute('data-resume'));
  expect(kept - left).toBeGreaterThanOrEqual(0);
  expect(kept - left).toBeLessThan(3_000);
  await expect(page.getByTestId('episode-resume-0')).toHaveText(/^Resume from \S*1:\d\d\S*$/);

  // OK: the file from within 5 s of that place, the frames moving on.
  await remote.go('OK', 'player/seek/0');
  await expect(player).toHaveAttribute('data-from', String(kept));
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  const at = (await video(page))!.time * 1000;
  expect(Math.abs(at - kept), `resumed at ${Math.round(at)} ms, left at ${kept} ms`).toBeLessThanOrEqual(5_000);
  await expectMoving(page);
  await page.screenshot({ path: path.join(SHOTS, 'player-episode-resumed-en.png'), animations: 'disabled' });

  // FF to 10 s before its end: "The episode has ended", with the show and the episode, and the next
  // one (step 27c2) with its countdown, "Play now" focused.
  await remote.press('FF');
  const ended = page.getByTestId('player-ended');
  await expect(ended).toContainText('The episode has ended', { timeout: 40_000 });
  await expect(ended).toContainText('Lablo Test Series');
  await expect(page.getByTestId('player-ended-episode')).toHaveText(/^S\S*1\S* E\S*1\S* · Pilot - Colour Bars$/);
  await expect(page.getByTestId('player-next-episode')).toHaveText(/^Next: \S*S\S*1\S* E\S*2\S*\S* · Tone and Clock$/);
  await expect(page.getByTestId('player-countdown')).toHaveText(/^Starts in \S*(10|9)\S* s$/);
  await remote.expectFocus('player/card/0');
  await page.screenshot({ path: path.join(SHOTS, 'player-episode-ended-en.png'), animations: 'disabled' });
  // The countdown's end: S1 E2 plays in the same player, its frames moving.
  await expect(player).toHaveAttribute('data-movie', /:episode:3002$/, { timeout: 15_000 });
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await expect(player).toHaveAttribute('data-container', 'mkv');
  await expect(page.getByTestId('player-ended')).toHaveCount(0);
  await expectMoving(page);
  await page.screenshot({ path: path.join(SHOTS, 'player-episode-next-en.png'), animations: 'disabled' });
  // Back (after a first that hides the bar, step 96n1): the details on S1 E2; S1 E1 is watched (no place kept).
  await backHidesBar(page, remote);
  await remote.go('BACK', 'show/episodes/1');
  await expect(row).toHaveAttribute('data-resume', '');
  expect(errors).toEqual([]);
});

/** The rail's labels of the movies or the series screen, in order. */
function chips(page: Page, screen: 'movies' | 'series') {
  return page.locator(`[data-testid^=${screen}-chip-] .z-chip__label`);
}

/** The profile's "Watched" (step 92c), as stored. */
function watchedOf(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('lablo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('profile').objectStore('profile').get('current');
          req.onsuccess = () => {
            db.close();
            resolve((req.result as { doc: { watched?: unknown } } | undefined)?.doc.watched);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

test('"Watched" (step 92c): a film played is there beside "Continue watching"; finished, it leaves "Continue watching" and stays; a show played is under the series\' "Watched"', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await addXtreamAndWatch(remote, { host, username: U, password: P }, 'locale=en-US');
  const movies = page.getByTestId('movies-screen');
  const series = page.getByTestId('series-screen');
  const player = page.getByTestId('player');
  await remote.go('UP', 'live/header/0');
  await remote.go('RIGHT', 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(movies).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  // Nothing played: no "Watched".
  await expect(chips(page, 'movies').nth(0)).toHaveText('Recently added');
  expect(await watchedOf(page)).toBeUndefined();

  // Big Buck Bunny plays, five minutes on, and is left there: part way.
  await remote.go('OK', 'movie/actions/0');
  await expect(page.getByTestId('movie-details')).toHaveAttribute('data-status', 'read');
  await remote.go('OK', 'player/seek/0');
  await expect(player).toHaveAttribute('data-movie', /:movie:201$/);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await remote.press('FF');
  await expect.poll(async () => (await video(page))!.time, { timeout: 15_000 }).toBeGreaterThan(300);
  await backHidesBar(page, remote);
  await remote.go('BACK', 'movie/actions/0');
  await remote.go('BACK', 'movies/grid/0');
  await expect(movies).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  // "Continue watching", then "Watched", above "Recently added", which stays on show.
  await expect(chips(page, 'movies').nth(0)).toHaveText('Continue watching');
  await expect(chips(page, 'movies').nth(1)).toHaveText('Watched');
  await expect(chips(page, 'movies').nth(2)).toHaveText('Recently added');
  await expect(page.getByTestId('movies-chip-1').locator('.z-chip__count')).toHaveText('1');
  await expect(movies).toHaveAttribute('data-category', '2');
  // "Watched": the film.
  await remote.go('BACK', 'movies/rail/2');
  await remote.go('UP', 'movies/rail/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(movies).toHaveAttribute('data-category', '1');
  await expect(page.getByTestId('movie-0')).toContainText('Big Buck Bunny');
  await expect(page.getByTestId('movie-1')).toHaveCount(0);
  expect(await watchedOf(page)).toEqual([{ key: 'x:s1:movie:201', kind: 'movie', updated: expect.any(Number) }]);

  // Resumed from there, on to its end: "The movie has ended", Back to the details, Back to the grid.
  await remote.go('OK', 'movie/actions/0');
  await expect(page.getByTestId('movie-resume')).toHaveAttribute('data-state', 'focused');
  await remote.go('OK', 'player/seek/0');
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  for (let i = 0; i < 4; i += 1) await remote.press('FF');
  await expect(page.getByTestId('player-ended')).toContainText('The movie has ended', { timeout: 40_000 });
  await remote.go('OK', 'movie/actions/0');
  await remote.go('BACK', 'movies/grid/0');
  await expect(movies).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  // "Continue watching" went; "Watched" keeps it, on show, the focus on it.
  await expect(chips(page, 'movies').nth(0)).toHaveText('Watched');
  await expect(chips(page, 'movies').nth(1)).toHaveText('Recently added');
  await expect(movies).toHaveAttribute('data-category', '0');
  await expect(page.getByTestId('movie-0')).toContainText('Big Buck Bunny');
  await expect(page.getByTestId('movie-1')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'watched-movies-en.png'), animations: 'disabled' });
  await remote.go('BACK', 'movies/rail/0');
  await remote.go('BACK', 'live/header/1');

  // The series: "Lablo Test Series"' S1 E1 plays, and is left at once.
  await remote.go('RIGHT', 'live/header/2');
  await remote.go('OK', 'series/grid/0');
  await expect(series).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await expect(chips(page, 'series').nth(0)).toHaveText('Recently updated');
  await remote.go('RIGHT', 'series/grid/1');
  await remote.press('OK');
  await expect(page.getByTestId('show-details')).toHaveAttribute('data-status', 'read');
  await remote.expectFocus('show/episodes/0');
  await remote.go('OK', 'player/seek/0');
  await expect(player).toHaveAttribute('data-movie', /:episode:3001$/);
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 30_000 });
  await backHidesBar(page, remote);
  await remote.go('BACK', 'show/episodes/0');
  await remote.go('BACK', 'show/seasons/0');
  await remote.go('BACK', 'series/grid/1');
  await expect(series).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  // The show under the series' "Watched" (the episode counts its show), after "Continue watching".
  await expect(chips(page, 'series').nth(0)).toHaveText('Continue watching');
  await expect(chips(page, 'series').nth(1)).toHaveText('Watched');
  await expect(chips(page, 'series').nth(2)).toHaveText('Recently updated');
  await expect(series).toHaveAttribute('data-category', '2');
  await remote.go('BACK', 'series/rail/2');
  await remote.go('UP', 'series/rail/1');
  await remote.go('OK', 'series/grid/0');
  await expect(page.getByTestId('show-0')).toContainText('Lablo Test Series');
  await expect(page.getByTestId('show-1')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'watched-series-en.png'), animations: 'disabled' });
  expect(await watchedOf(page)).toEqual([
    { key: 'x:s1:series:301', kind: 'series', updated: expect.any(Number) },
    { key: 'x:s1:movie:201', kind: 'movie', updated: expect.any(Number) },
  ]);
  // The movies' "Watched" lists no show.
  await remote.go('BACK', 'series/rail/1');
  await remote.go('BACK', 'live/header/2');
  await remote.go('LEFT', 'live/header/1');
  await remote.go('OK', 'movies/grid/0');
  await expect(movies).toHaveAttribute('data-pending', '0', { timeout: 10_000 });
  await expect(chips(page, 'movies').nth(0)).toHaveText('Watched');
  await expect(page.getByTestId('movies-chip-0').locator('.z-chip__count')).toHaveText('1');
  expect(errors).toEqual([]);
});
