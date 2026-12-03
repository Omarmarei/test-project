import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { AR as PHONE_AR, EN as PHONE_EN, t as phoneSay } from '../apps/web/src/phone/catalog';
import { stripIsolates } from '../packages/core/src/bidi';
import { expectAnswer, expectShown, notice, pushAlert } from './alerts';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { REMOTE_RELAY_ORIGIN, REMOTE_RELAY_TTL_MS } from './remote-relay';
import { rows as liveRows } from './live-rows';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import type { Misfit } from './text-fit';
import { misfits } from './text-fit';

/**
 * RELAY step 78a1 (ADR-017): the TV's "Phone remote" against the real relay (`wrangler dev`, rooms
 * of 30 s) and the real phone page `/r` (`next start`, through the test front), in English and
 * Arabic. Settings › "Phone remote" loads remote.js behind its own loading screen (the first load
 * held), then first answers "too many" and "unavailable" (the room opens answered by the test),
 * and "Try again" opens a room: its QR's link is the API's `/r` with the room and its key. A phone opens the link and the TV lets it in at once: "Phone connected" on the TV,
 * connected on the phone. Back keeps the phone, the live list's yellow key comes back to it, and
 * "Disconnect the phone" ends it on both. The yellow key opens a new room, which ends with its
 * time; "New code" opens another, and "Done" closes it. Each view's text fits its box at both text
 * sizes (`html[data-large-text]`, as main sets it; the screen has no list, whose rows Larger text
 * also scales).
 *
 * Step 78b1, the pad: the phone's Back closes the TV's remote screen and keeps the phone, its
 * arrows move the TV's focus, OK opens the row again, and an alert on the TV takes the phone's keys
 * as the remote's (the next button, then OK).
 *
 * Step 78a2b, the typed code: the TV shows a code under the QR with the page's address; a phone
 * types it on `/r` (no link), both show the same six digits, and "Allow" connects it. "New code",
 * another phone and "Don't allow": the phone is declined, and the TV opens a new room with a new
 * code. The code view with its code and the question fit at both text sizes.
 *
 * Step 78b2, the latency harness (English only): 20 pad taps, DOWN and UP between two Settings
 * rows; for each, the tap to the first painted frame with the TV's new focus, and the phone's round
 * trip from its key's frame to the TV's ack. Both pages run on this desktop's clock
 * (`performance.timeOrigin + performance.now()`). It prints the median, p95 and max (the runbook
 * keeps a run's numbers) and gates only loosely: each median under `LATENCY_MEDIAN_MS`.
 *
 * Step 78c, the phone's keyboard: the pad takes the TV from Settings to Search; the phone's box
 * shows the TV's search field by its label; OK from the pad opens the TV's keyboard (the app's own in
 * English, `keyboard=own`; the TV's own, a DOM focus, in Arabic), and the phone's typing closes it
 * and fills the field, whose search answers; Done moves the TV to the results; Back to the field
 * shows its text on the phone again.
 *
 * Step 78d, the phone's search: the pad's Back leaves the TV on Settings; the phone's Search tab
 * searches "lablo test" and lists the TV's own results (its channels, the movie, the show, each
 * with its kind and group), the TV's screen unchanged; a channel's tap plays it on the TV, and the
 * pad's Back returns to Settings; the movie's tap opens its details, and Back returns again.
 *
 * Step 78e2, the phone's lineup: the pad's Back leaves the TV on Settings; the phone's Channels tab
 * lists no favourites lists and the TV's source, then the source's live groups in the rail's order
 * with their counts, then "Test News"'s channels with the numbers the TV's list gives them; a
 * channel's tap plays it on the TV (its name and number on the info bar), and Back goes up a view.
 * This is the first test of main's `remoteLineup` wiring (the data engine, the licence's lock,
 * `playPicked`). A second channel's tap, from the lineup or the search, plays over the player (it
 * found the player's `show` doing nothing while open: main's `playPicked` closes it first).
 *
 * Step 78f2a, the phone's edits: with the TV on Settings, the phone hides "Kids Test | أطفال" and
 * moves "Radio Test" up a place, then renames "Lablo Test 2 Clock" and gives it the number 77 (in
 * Arabic digits in Arabic); each view the TV reads again shows the change, and the TV's focus stays
 * on Settings. The pad's Back to the live screen: the rail without the hidden group, "Radio Test"
 * before "Sports Test", and the list's row with the new name and number. The first test of the
 * companion's edits (`createPhoneEdits`, step 78f1) against the TV's own data, end to end.
 *
 * Step 78f2b, the phone's favourites lists: with the TV on Settings, the phone makes a list from
 * home's "New list", adds "Lablo Test 2 Clock" to it from the picker, and makes a second list with
 * "Lablo Test FR - Mire" in it from the picker's "New list" (each row marked a favourite as the TV
 * reads it again); home's lists then move, one is renamed and the other deleted after the question;
 * the list left shows its channel at its place. The pad's Back to the live screen: the rail has the
 * renamed list and not the deleted one. The TV's focus stays on Settings throughout.
 *
 * Step 78h1, the phone page's finish against the real TV: the box's label carries the TV's
 * language (its hello's `lang`), and in 78f2a's edits the focus goes back to the row's Edit when its
 * actions close (an edit the TV took, or Cancel), with "Saved on your TV." for a screen reader.
 *
 * The TV's room opens go out with a TEST-NET `cf-connecting-ip` of their own, so the relay's 10
 * opens a minute for 127.0.0.1 stay with e2e/remote-page-api.spec.ts: the QR tests' from 192.0.2.x,
 * the typed tests' from 203.0.113.x, the latency test's from a /64 of 2001:db8:78b2::/48, the
 * keyboard's from a /64 of 2001:db8:78c0::/48, the search's from a /64 of 2001:db8:78d::/48,
 * the lineup's from one of 2001:db8:78e::/48 and the edits' from one of 2001:db8:78f::/48 (above
 * e2e/remote-page-api.spec.ts's: 78f2a's at 0x200 + seed, 78f2b's at 0x300 + seed). Each test opens 1 to 4 rooms; every room on show registers a
 * typed code with the web server through the test front.
 */

/** The relay's room opens, as the TV's companion worker asks them. */
const ROOMS = `${REMOTE_RELAY_ORIGIN}/v1/rooms`;
/** A run's own TEST-NET addresses for the relay's open limit, a pair a run. */
const SEED = Math.floor(Date.now() / 1000) % 120;

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

let fronts = 0;

async function withFront(run: (front: ApiFront) => Promise<void>): Promise<void> {
  fronts += 1;
  const front = await startApiFront({ upstream: `http://127.0.0.1:${Number(process.env.LABLO_WEB_E2E_PORT ?? 3101)}`, address: `10.245.${test.info().workerIndex % 250}.${fronts % 250}` });
  try {
    await run(front);
  } finally {
    await front.close();
  }
}

/** The room opens the test answers itself, in turn (`null`: on to the relay). */
type Held = { status: number; headers: Record<string, string> } | null;

/**
 * The TV's room opens: each goes to the relay with `address` as Cloudflare's caller, unless the
 * test holds an answer for it. Counts the opens that reached the relay.
 */
async function routeRooms(page: Page, address: string): Promise<{ held: Held[]; opened: () => number }> {
  const held: Held[] = [];
  let opened = 0;
  await page.route(ROOMS, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    const answer = held.shift() ?? null;
    if (answer !== null) return route.fulfill({ status: answer.status, headers: { 'Access-Control-Allow-Origin': '*', ...answer.headers }, body: '{}' });
    opened += 1;
    return route.continue({ headers: { ...request.headers(), 'cf-connecting-ip': address } });
  });
  return { held, opened: () => opened };
}

/** A two-button alert the phone's pad answers (step 78b1). */
const PAD_ALERT = notice('pad', {
  actions: [
    { id: 'first', label: { en: 'First', ar: 'الأول' } },
    { id: 'second', label: { en: 'Second', ar: 'الثاني' } },
  ],
});

/** The latency harness's taps, and the loose gate on each median (this PC's timings swing 3×). */
const LATENCY_TAPS = 20;
const LATENCY_MEDIAN_MS = 1000;

/** The phone page's record (step 78b2): its taps and its socket's binary frames, each on the desktop's clock. */
interface LatencyLog {
  readonly taps: number[];
  readonly sent: number[];
  readonly got: number[];
}
type LatencyWindow = Window & { __labloLatency?: LatencyLog; __labloFocusAt?: Promise<number | null> };

/**
 * An init script for the phone's page: a tap is a `click` (the pad's buttons act on it), a frame
 * sent is a non-text `send` (not the heartbeat's ping), and a frame received is a non-text message
 * on any socket the page sent on.
 */
function recordPhone(): void {
  const w = window as LatencyWindow;
  const at = (): number => performance.timeOrigin + performance.now();
  const log: LatencyLog = { taps: [], sent: [], got: [] };
  w.__labloLatency = log;
  addEventListener('click', () => log.taps.push(at()), true);
  const send = WebSocket.prototype.send;
  const watched: WebSocket[] = [];
  WebSocket.prototype.send = function (this: WebSocket, data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    if (watched.indexOf(this) < 0) {
      watched.push(this);
      this.addEventListener('message', (event: MessageEvent) => {
        if (typeof event.data !== 'string') log.got.push(at());
      });
    }
    if (typeof data !== 'string') log.sent.push(at());
    send.call(this, data);
  };
}

/** On the TV's page: resolves with the time after the first painted frame whose focus is `expected` (as `RemoteDriver.timedPress`), or null after `timeoutMs`. */
function armFocus({ expected, timeoutMs }: { expected: string; timeoutMs: number }): void {
  const w = window as LatencyWindow;
  const start = performance.now();
  w.__labloFocusAt = new Promise<number | null>((resolve) => {
    const tick = (): void => {
      if (w.__LABLO_TEST__?.focusPath() === expected) setTimeout(() => resolve(performance.timeOrigin + performance.now()), 0);
      else if (performance.now() - start > timeoutMs) resolve(null);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** The value at `p` (0–1) of `values` sorted, nearest rank. */
function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]!;
}

const LINK = (origin: string): RegExp => new RegExp(`^${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/r#r=[A-Za-z0-9_-]{22}&k=[A-Za-z0-9_-]{43}$`);

test("a pad key's latency (step 78b2): the tap to the TV's painted focus, and the phone's round trip to the TV's ack", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const rooms = await routeRooms(page, `2001:db8:78b2:${SEED.toString(16)}::1`);
  const screen = page.getByTestId('remote');
  await withFront(async (front) => {
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(front.origin)}`));
    await openSettings(remote, 'RIGHT');
    await toSettingsRow(remote, 'remote');
    await remote.press('OK');
    await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
    const link = (await screen.getAttribute('data-link'))!;
    expect(rooms.opened()).toBe(1);
    await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

    const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-US' });
    try {
      await context.addInitScript(recordPhone);
      const phone = await context.newPage();
      const phoneErrors = trackErrors(phone);
      await phone.goto(link);
      await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
      const pad = phone.getByTestId('pad');
      await pad.locator('[data-key="BACK"]').click();
      await remote.expectFocus(settingsRow('remote'));

      const focus: number[] = [];
      const roundTrip: number[] = [];
      const tapToAck: number[] = [];
      for (let i = 0; i < LATENCY_TAPS; i++) {
        const [key, path] = i % 2 === 0 ? ['DOWN', settingsRow('backup')] : ['UP', settingsRow('remote')];
        await phone.evaluate(() => {
          const log = (window as LatencyWindow).__labloLatency!;
          for (const list of [log.taps, log.sent, log.got]) list.length = 0;
        });
        await page.evaluate(armFocus, { expected: path, timeoutMs: 5_000 });
        await pad.locator(`[data-key="${key}"]`).click();
        const shown = await page.evaluate(() => (window as LatencyWindow).__labloFocusAt!);
        if (shown === null) throw new Error(`tap ${i + 1} (${key}): the TV's focus never reached ${path}`);
        await expect.poll(() => phone.evaluate(() => (window as LatencyWindow).__labloLatency!.got.length), { timeout: 5_000 }).toBeGreaterThan(0);
        const log = await phone.evaluate(() => (window as LatencyWindow).__labloLatency!);
        const [tap, sent, ack] = [log.taps[0]!, log.sent[0]!, log.got[0]!];
        expect([log.taps.length, log.sent.length], `tap ${i + 1}: one tap, one frame`).toEqual([1, 1]);
        expect(sent).toBeGreaterThanOrEqual(tap);
        expect(ack).toBeGreaterThan(sent);
        focus.push(shown - tap);
        roundTrip.push(ack - sent);
        tapToAck.push(ack - tap);
        await remote.expectFocus(path);
      }

      const line = (name: string, values: number[]): string =>
        `${name}: median ${percentile(values, 0.5).toFixed(1)} ms, p95 ${percentile(values, 0.95).toFixed(1)} ms, max ${Math.max(...values).toFixed(1)} ms`;
      const report = [
        `${LATENCY_TAPS} taps`,
        line("the tap to the TV's painted focus", focus),
        line("the phone's round trip (its key's frame to the TV's ack)", roundTrip),
        line("the tap to the TV's ack", tapToAck),
      ].join('; ');
      console.log(`[latency] ${report}`);
      test.info().annotations.push({ type: 'latency', description: report });
      expect(percentile(focus, 0.5)).toBeLessThan(LATENCY_MEDIAN_MS);
      expect(percentile(roundTrip, 0.5)).toBeLessThan(LATENCY_MEDIAN_MS);
      expect(phoneErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
  expect(errors).toEqual([]);
});

for (const { locale, tag, keyboard } of [
  { locale: 'en-US', tag: 'en', keyboard: 'own' },
  { locale: 'ar-SA', tag: 'ar', keyboard: 'native' },
] as const) {
  test(`the phone's keyboard (step 78c): the TV's search field from the phone, its keyboard closed by the phone's typing, Done to the results (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const back = tag === 'ar' ? 'RIGHT' : 'LEFT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:78c0:${SEED.toString(16)}::1`);
    const screen = page.getByTestId('remote');
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      if (keyboard === 'own') {
        // Onboarded on the native keyboard (the helper types on the desktop's), then the TV starts again with its own.
        await page.goto(`/?${query}&keyboard=own`);
        await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
        await settled(page.getByTestId('live'));
      }
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      const link = (await screen.getAttribute('data-link'))!;
      expect(rooms.opened()).toBe(1);
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto(link);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        const pad = phone.getByTestId('pad');
        const tap = (key: string): Promise<void> => pad.locator(`[data-key="${key}"]`).click();
        const box = phone.getByTestId('type-input');
        const search = page.getByTestId('search-screen');
        const field = page.getByTestId('search-field').locator('input');

        await test.step('no field on the TV: the box waits', async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await expect(box).toBeDisabled();
          await expect(box).toHaveAttribute('data-input', 'none');
        });

        await test.step("the pad to Search: the phone's box shows the TV's field by its label", async () => {
          await tap('BACK');
          await remote.expectFocus('live/header/5');
          await tap(back);
          await remote.expectFocus('live/header/4');
          await tap('OK');
          await remote.expectFocus('search/field/0');
          await expect(box).toBeEnabled();
          await expect(box).toHaveAttribute('data-input', 'text');
          await expect(box).toHaveValue('');
          await expect(phone.getByTestId('type-label')).toHaveText(words['search.field']);
          // Marked with the TV's language for a screen reader's voice (step 78h1).
          await expect(phone.getByTestId('type-label')).toHaveAttribute('lang', tag);
        });

        await test.step("the TV's keyboard open, the phone types: the keyboard closes, the field fills, the search answers", async () => {
          await tap('OK');
          await expect(search).toHaveAttribute('data-editing', 'search-field');
          if (keyboard === 'own') await expect(page.locator('.z-kbd')).toHaveCount(1);
          else await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).toBe('search-field');
          // A refused key while the TV's keyboard types: the line says keys.
          await tap('DOWN');
          await expect(phone.getByTestId('key-note')).toHaveAttribute('data-refused', 'key');
          await box.fill('lablo test');
          await expect(search).toHaveAttribute('data-editing', '');
          await expect(page.locator('.z-kbd')).toHaveCount(0);
          expect(await page.evaluate(() => document.activeElement?.id ?? '')).not.toBe('search-field');
          await expect(field).toHaveValue('lablo test');
          await expect(search).toHaveAttribute('data-answered', 'lablo test');
          await expect(search).not.toHaveAttribute('data-count', '0');
          await expect(phone.getByTestId('key-note')).toHaveCount(0);
          await remote.expectFocus('search/field/0');
          await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-typed-tv.png`, animations: 'disabled' });
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-typed.png`, fullPage: true });
        });

        await test.step("Done moves the TV to the results; Back to the field shows its text on the phone again", async () => {
          await box.press('Enter');
          await remote.expectFocus('search/results/0');
          await expect(box).toBeDisabled();
          await tap('BACK');
          await remote.expectFocus('search/field/0');
          await expect(box).toBeEnabled();
          await expect(box).toHaveValue('lablo test');
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

/** "lablo test" as the TV's search ranks it (e2e/search.spec.ts): its kind, name and group. */
const LABLO_TEST = [
  ['live', 'Lablo Test 1 SMPTE', 'Test News'],
  ['live', 'Lablo Test 2 Clock', 'Test News'],
  ['live', 'Lablo Test FR - Mire', 'Test News'],
  ['live', 'Lablo Test 1 SMPTE', 'اختبار - أخبار'],
  ['live', 'Lablo Kids Test', 'Kids Test | أطفال'],
  ['live', 'Lablo Sports Test HD', 'Sports Test'],
  ['live', 'Lablo Sports Test FHD', 'Sports Test'],
  ['live', 'Lablo Radio Test', 'Radio Test'],
  ['movie', 'Lablo Test Pattern 4K HEVC', 'Test Patterns'],
  ['series', 'Lablo Test Series', 'Test Series | مسلسلات تجريبية'],
] as const;

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`the phone's search (step 78d): the TV's results on the phone, a channel's tap played on the TV, the movie's tap its details, Back from the pad (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const words = tag === 'ar' ? PHONE_AR : PHONE_EN;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:78d:${(0x200 + SEED).toString(16)}::1`);
    const screen = page.getByTestId('remote');
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      const link = (await screen.getAttribute('data-link'))!;
      expect(rooms.opened()).toBe(1);
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto(link);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        const tap = (key: string): Promise<void> => phone.getByTestId('pad').locator(`[data-key="${key}"]`).click();
        const tab = (id: 'pad' | 'search'): Promise<void> => phone.getByTestId(`tab-${id}`).click();
        const hits = phone.getByTestId('hit');

        await test.step("the pad's Back to Settings; the Search tab lists the TV's results, the TV's screen unchanged", async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tab('search');
          await phone.getByTestId('search-input').fill('lablo test');
          await expect(phone.getByTestId('search-line')).toHaveAttribute('data-state', 'count');
          await expect(phone.getByTestId('search-line')).toHaveText(tag === 'ar' ? '10 نتائج' : '10 results');
          await expect(hits).toHaveCount(LABLO_TEST.length);
          const listed = await hits.evaluateAll((buttons) =>
            buttons.map((button) => [button.getAttribute('data-kind'), button.querySelector('.phone__hit-name')!.textContent, button.querySelector('bdi')?.textContent ?? null]),
          );
          expect(listed).toEqual(LABLO_TEST.map(([kind, name, group]) => [kind, name, group]));
          for (const [i, kind] of [[0, 'live'], [8, 'movie'], [9, 'series']] as const) {
            await expect(hits.nth(i).locator('.phone__hit-meta')).toHaveText(`${words[`remote.kind.${kind}`] as string} · ${LABLO_TEST[i]![2]}`);
          }
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-search.png`, fullPage: true });
        });

        await test.step("a channel's tap plays it on the TV, another's over the player (step 78e2); the pad's Back returns to Settings", async () => {
          await hits.nth(2).click();
          await expect(page.getByTestId('player-name')).toHaveText('Lablo Test FR - Mire');
          await expect(phone.getByTestId('search-note')).toHaveCount(0);
          await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-search-played-tv.png`, animations: 'disabled' });
          await hits.nth(5).click();
          await expect(page.getByTestId('player-name')).toHaveText('Lablo Sports Test HD');
          await expect(phone.getByTestId('search-note')).toHaveCount(0);
          await tab('pad');
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
        });

        await test.step("the movie's tap opens its details; the pad's Back returns to Settings", async () => {
          await tab('search');
          await expect(hits).toHaveCount(LABLO_TEST.length);
          await hits.nth(8).click();
          await expect(page.getByTestId('movie-title')).toHaveText('Lablo Test Pattern 4K HEVC');
          await remote.expectFocus('movie/actions/0');
          await expect(phone.getByTestId('search-note')).toHaveCount(0);
          await tab('pad');
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

/** The mock's live groups as the TV's rail lists them (e2e/groups.spec.ts; the locked "18+ Test (lock check)" out while the session is locked), with their channels. */
const LINEUP_GROUPS = [
  ['Test News', 4],
  ['اختبار - أخبار', 3],
  ['Kids Test | أطفال', 1],
  ['Sports Test', 2],
  ['Radio Test', 1],
] as const;
/** "Test News"'s channels with the numbers the TV's list gives them. */
const LINEUP_NEWS = [
  ['1', 'Lablo Test 1 SMPTE'],
  ['2', 'Lablo Test 2 Clock'],
  ['10', 'Lablo Test FR - Mire'],
  ['11', 'Lablo Prueba ES - Carta de ajuste'],
] as const;

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`the phone's lineup (step 78e2): the TV's source, its groups in the rail's order, a group's channels with the TV's numbers, a tap played on the TV, Back (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const words = tag === 'ar' ? PHONE_AR : PHONE_EN;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:78e:${(0x200 + SEED).toString(16)}::1`);
    const screen = page.getByTestId('remote');
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      const link = (await screen.getAttribute('data-link'))!;
      expect(rooms.opened()).toBe(1);
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto(link);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        const tap = (key: string): Promise<void> => phone.getByTestId('pad').locator(`[data-key="${key}"]`).click();
        const tab = (id: 'pad' | 'lineup'): Promise<void> => phone.getByTestId(`tab-${id}`).click();
        const shelf = (scope: string): Locator => phone.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
        const rows = phone.getByTestId('lineup-row');
        const view = phone.getByTestId('lineup');
        /** Each row as the phone shows it: its number (channels), its name, its meta line. */
        const listed = (): Promise<string[][]> =>
          rows.evaluateAll((buttons) =>
            buttons.map((button) => [
              button.querySelector('[data-testid="lineup-num"]')?.textContent ?? '',
              button.querySelector('.phone__hit-name')!.textContent ?? '',
              button.querySelector('.phone__hit-meta')?.textContent ?? '',
            ]),
          );

        await test.step("the pad's Back to Settings; the Channels tab lists no favourites lists and the TV's source", async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tab('lineup');
          await expect(shelf('lists').getByTestId('lineup-line')).toHaveText(words['remote.lineupNoLists'] as string);
          await expect(shelf('sources').getByTestId('lineup-row')).toHaveCount(1);
          // The source as the TV names it: its server's host.
          expect(await listed()).toEqual([['', new URL(`http://${host}`).hostname, '']]);
          await remote.expectFocus(settingsRow('remote'));
        });

        await test.step("the source's live groups, in the rail's order, with their counts", async () => {
          await shelf('sources').getByTestId('lineup-row').click();
          await expect(view).toHaveAttribute('data-view', 'groups');
          await expect(rows).toHaveCount(LINEUP_GROUPS.length);
          expect(await listed()).toEqual(LINEUP_GROUPS.map(([name, n]) => ['', name, phoneSay(tag, 'remote.lineupCount', { n })]));
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-lineup-groups.png`, fullPage: true });
        });

        await test.step("Test News's channels with the TV's numbers; a tap plays one on the TV", async () => {
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(view).toHaveAttribute('data-view', 'group');
          await expect(phone.getByTestId('lineup-title')).toHaveText('Test News');
          await expect(rows).toHaveCount(LINEUP_NEWS.length);
          expect(await listed()).toEqual(LINEUP_NEWS.map(([num, name]) => [num, name, '']));
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-lineup-group.png`, fullPage: true });
          // Each tap plays the channel on the TV, whose info bar gives the number the phone showed; the second over the player (it closes first).
          for (const i of [1, 2]) {
            await rows.nth(i).click();
            await expect(page.getByTestId('player-name')).toHaveText(LINEUP_NEWS[i]![1]);
            await expect(page.getByTestId('player-number')).toHaveText(LINEUP_NEWS[i]![0]);
          }
          await expect(phone.getByTestId('lineup-note')).toHaveCount(0);
          await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-lineup-played-tv.png`, animations: 'disabled' });
        });

        await test.step("Back to the groups; the pad's Back returns the TV to Settings", async () => {
          await phone.getByTestId('lineup-back').click();
          await expect(view).toHaveAttribute('data-view', 'groups');
          await tab('pad');
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`the phone's edits (step 78f2a): a group hidden and another moved up, a channel renamed and numbered; the TV's rail and list show them (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:78f:${(0x200 + SEED).toString(16)}::1`);
    const screen = page.getByTestId('remote');
    const renamed = tag === 'ar' ? 'لابلو الهاتف' : 'Lablo Phone Two';
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      const link = (await screen.getAttribute('data-link'))!;
      expect(rooms.opened()).toBe(1);
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto(link);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        const tap = (key: string): Promise<void> => phone.getByTestId('pad').locator(`[data-key="${key}"]`).click();
        const tab = (id: 'pad' | 'lineup'): Promise<void> => phone.getByTestId(`tab-${id}`).click();
        const rows = phone.getByTestId('lineup-row');
        const view = phone.getByTestId('lineup');
        /** Row `i`'s Edit, then its action `act`. */
        const act = async (i: number, act: string): Promise<void> => {
          await phone.getByTestId('lineup-edit').nth(i).click();
          await phone.getByTestId('lineup-acts').locator(`[data-act="${act}"]`).click();
        };
        /** Row `i`'s form for `act`, filled with `text` and saved. */
        const save = async (i: number, act: 'rename' | 'number', text: string): Promise<void> => {
          await phone.getByTestId('lineup-edit').nth(i).click();
          await phone.getByTestId('lineup-acts').locator(`[data-act="${act}"]`).click();
          await phone.getByTestId('lineup-input').fill(text);
          await phone.getByTestId('lineup-save').click();
        };
        const listed = (): Promise<string[][]> =>
          rows.evaluateAll((buttons) =>
            buttons.map((button) => [
              button.querySelector('[data-testid="lineup-num"]')?.textContent ?? '',
              button.querySelector('.phone__hit-name')!.textContent ?? '',
              button.querySelector('.phone__hit-meta')?.textContent ?? '',
            ]),
          );
        const count = (n: number): string => phoneSay(tag, 'remote.lineupCount', { n });
        const hidden = phoneSay(tag, 'remote.mark.hidden');
        const edited = phoneSay(tag, 'remote.mark.edited');
        // Step 78h1: the row's Edit takes the focus back, and a screen reader hears the edit went through.
        const pencil = (i: number) => phone.getByTestId('lineup-edit').nth(i);
        const saved = phone.getByTestId('lineup-saved');
        const savedLine = phoneSay(tag, 'remote.editSaved');

        await test.step('from the phone, "Kids Test | أطفال" hidden and "Radio Test" moved up, the TV still on Settings', async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tab('lineup');
          await phone.locator('[data-testid="lineup-shelf"][data-scope="sources"]').getByTestId('lineup-row').click();
          await expect(view).toHaveAttribute('data-view', 'groups');
          await expect(rows).toHaveCount(LINEUP_GROUPS.length);
          await act(2, 'hide');
          await expect(phone.getByTestId('lineup-acts')).toHaveCount(0);
          await expect.poll(listed).toEqual(LINEUP_GROUPS.map(([name, n], i) => ['', name, i === 2 ? `${count(n)} · ${hidden}` : count(n)]));
          await expect(pencil(2)).toBeFocused();
          await expect(saved).toHaveText(savedLine);
          await act(4, 'up');
          const moved = [LINEUP_GROUPS[0], LINEUP_GROUPS[1], LINEUP_GROUPS[2], LINEUP_GROUPS[4], LINEUP_GROUPS[3]];
          await expect.poll(listed).toEqual(moved.map(([name, n], i) => ['', name, i === 2 ? `${count(n)} · ${hidden}` : count(n)]));
          // The actions stay on the moved row, now the fourth.
          await expect(phone.getByTestId('lineup-acts')).toHaveAttribute('id', 'lineup-edit-3');
          await phone.getByTestId('lineup-cancel').click();
          await expect(pencil(3)).toBeFocused();
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-groups.png`, fullPage: true });
        });

        await test.step('"Lablo Test 2 Clock" renamed and numbered from the phone, as the TV gives it back', async () => {
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(view).toHaveAttribute('data-view', 'group');
          await expect(rows).toHaveCount(LINEUP_NEWS.length);
          await save(1, 'rename', renamed);
          await expect.poll(async () => (await listed())[1]).toEqual(['2', renamed, edited]);
          await expect(pencil(1)).toBeFocused();
          await expect(saved).toHaveText(savedLine);
          await save(1, 'number', tag === 'ar' ? '٧٧' : '77');
          await expect.poll(async () => (await listed())[1]).toEqual(['77', renamed, edited]);
          await expect(pencil(1)).toBeFocused();
          expect((await listed()).filter((_, i) => i !== 1)).toEqual(LINEUP_NEWS.filter((_, i) => i !== 1).map(([num, name]) => [num, name, '']));
          await expect(phone.getByTestId('lineup-edit-note')).toHaveCount(0);
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-channel.png`, fullPage: true });
        });

        await test.step("the pad's Back to the live screen: the rail without the hidden group, in its new order; the list with the channel's new name and number", async () => {
          await tab('pad');
          await tap('BACK');
          // (Back to the header's "Settings", where Settings was opened from.)
          await remote.expectFocus('live/header/5');
          await settled(page.getByTestId('live'));
          const names: readonly string[] = LINEUP_GROUPS.map(([name]) => name);
          const chips = async (): Promise<string[]> => (await page.locator('[data-testid^=chip-] .z-chip__label').allTextContents()).map((n) => stripIsolates(n)).filter((n) => names.includes(n));
          await expect.poll(chips).toEqual(['Test News', 'اختبار - أخبار', 'Radio Test', 'Sports Test']);
          await expect.poll(async () => (await liveRows(page)).filter((row) => stripIsolates(row.name) === renamed).map((row) => row.number)).toEqual(['77']);
          await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-tv.png`, animations: 'disabled' });
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  test(`the phone's favourites lists (step 78f2b): made, filled from the picker, moved, renamed and deleted; the TV's rail shows them (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:78f:${(0x300 + SEED).toString(16)}::1`);
    const screen = page.getByTestId('remote');
    const [first, second, evening] = tag === 'ar' ? ['قائمة الهاتف', 'قائمة ثانية', 'المساء'] : ['Phone list', 'Second list', 'Evening'];
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      const link = (await screen.getAttribute('data-link'))!;
      expect(rooms.opened()).toBe(1);
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto(link);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        const tap = (key: string): Promise<void> => phone.getByTestId('pad').locator(`[data-key="${key}"]`).click();
        const tab = (id: 'pad' | 'lineup'): Promise<void> => phone.getByTestId(`tab-${id}`).click();
        const shelf = (scope: string): Locator => phone.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
        const rows = phone.getByTestId('lineup-row');
        const view = phone.getByTestId('lineup');
        const acts = phone.getByTestId('lineup-acts');
        /** Row `i`'s Edit, then its action `act`. */
        const act = async (i: number, act: string): Promise<void> => {
          await phone.getByTestId('lineup-edit').nth(i).click();
          await acts.locator(`[data-act="${act}"]`).click();
        };
        /** The open form filled with `text` and saved. */
        const save = async (text: string): Promise<void> => {
          await phone.getByTestId('lineup-input').fill(text);
          await phone.getByTestId('lineup-save').click();
        };
        const listed = (): Promise<string[][]> =>
          rows.evaluateAll((buttons) =>
            buttons.map((button) => [
              button.querySelector('[data-testid="lineup-num"]')?.textContent ?? '',
              button.querySelector('.phone__hit-name')!.textContent ?? '',
              button.querySelector('.phone__hit-meta')?.textContent ?? '',
            ]),
          );
        const lists = (): Promise<string[][]> => listed().then((all) => all.slice(0, -1));
        const count = (n: number): string => phoneSay(tag, 'remote.lineupCount', { n });
        const fav = phoneSay(tag, 'remote.mark.fav');

        await test.step("home's New list makes a list on the TV", async () => {
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tab('lineup');
          await expect(shelf('lists').getByTestId('lineup-line')).toHaveText(phoneSay(tag, 'remote.lineupNoLists'));
          await phone.getByTestId('lineup-new').click();
          await save(`  ${first} `);
          await expect(acts).toHaveCount(0);
          await expect.poll(lists).toEqual([['', first, count(0)]]);
          await expect(phone.getByTestId('lineup-edit-note')).toHaveCount(0);
          await remote.expectFocus(settingsRow('remote'));
        });

        await test.step("Test News's channels added from the picker: to the list, then to a new one; each marked a favourite", async () => {
          await shelf('sources').getByTestId('lineup-row').click();
          await expect(view).toHaveAttribute('data-view', 'groups');
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(view).toHaveAttribute('data-view', 'group');
          await expect(rows).toHaveCount(LINEUP_NEWS.length);
          await act(1, 'pick');
          const picks = phone.getByTestId('lineup-pick');
          await expect(picks).toHaveCount(1);
          await expect(picks.locator('.phone__hit-name')).toHaveText(first);
          await expect(picks.locator('.phone__hit-meta')).toHaveText(count(0));
          // The view's rows are left as they were: the TV kept its held scope across the lists' read.
          await expect(rows).toHaveCount(LINEUP_NEWS.length);
          await picks.nth(0).click();
          await expect(acts).toHaveCount(0);
          await expect.poll(async () => (await listed())[1]).toEqual([LINEUP_NEWS[1][0], LINEUP_NEWS[1][1], fav]);
          await act(2, 'pick');
          await expect(picks).toHaveCount(1);
          await phone.getByTestId('lineup-pick-new').click();
          await save(second);
          await expect(acts).toHaveCount(0);
          await expect.poll(async () => (await listed())[2]).toEqual([LINEUP_NEWS[2][0], LINEUP_NEWS[2][1], fav]);
          await expect(phone.getByTestId('lineup-edit-note')).toHaveCount(0);
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-picked.png`, fullPage: true });
          // A tap after the picker's reads still plays: the TV kept the group's rows held (the picker's lists are read whole).
          await act(3, 'pick');
          await expect(picks).toHaveCount(2);
          await phone.getByTestId('lineup-form-cancel').click();
          await phone.getByTestId('lineup-cancel').click();
          await rows.nth(3).click();
          await expect(page.getByTestId('player-name')).toHaveText(LINEUP_NEWS[3][1]);
          await expect(phone.getByTestId('lineup-note')).toHaveCount(0);
          await tab('pad');
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tab('lineup');
        });

        await test.step("home's lists: the second moved up, renamed; the first deleted after the question", async () => {
          await phone.getByTestId('lineup-back').click();
          await phone.getByTestId('lineup-back').click();
          await expect(view).toHaveAttribute('data-view', 'home');
          await expect.poll(lists).toEqual([
            ['', first, count(1)],
            ['', second, count(1)],
          ]);
          await act(1, 'up');
          await expect.poll(lists).toEqual([
            ['', second, count(1)],
            ['', first, count(1)],
          ]);
          // The actions stay on the moved list, now the first.
          await expect(acts).toHaveAttribute('id', 'lineup-edit-0');
          await acts.locator('[data-act="rename"]').click();
          await expect(phone.getByTestId('lineup-input')).toHaveValue(second);
          await save(evening);
          await expect.poll(lists).toEqual([
            ['', evening, count(1)],
            ['', first, count(1)],
          ]);
          await act(1, 'delete');
          await expect(phone.getByTestId('lineup-question')).toBeVisible();
          await phone.getByTestId('lineup-delete').click();
          await expect.poll(lists).toEqual([['', evening, count(1)]]);
          await expect(phone.getByTestId('lineup-edit-note')).toHaveCount(0);
          await remote.expectFocus(settingsRow('remote'));
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-lists.png`, fullPage: true });
        });

        await test.step('the list left shows its channel at its place; a tap plays it on the TV', async () => {
          await shelf('lists').getByTestId('lineup-row').click();
          await expect(view).toHaveAttribute('data-view', 'list');
          await expect(phone.getByTestId('lineup-title')).toHaveText(evening);
          // (A list's own rows carry no favourite mark: every one of them is.)
          await expect.poll(listed).toEqual([['1', LINEUP_NEWS[2][1], '']]);
          await rows.nth(0).click();
          await expect(page.getByTestId('player-name')).toHaveText(LINEUP_NEWS[2][1]);
          await expect(phone.getByTestId('lineup-note')).toHaveCount(0);
        });

        await test.step("the pad's Back to the live screen: the rail has the renamed list, not the deleted one", async () => {
          await tab('pad');
          // The player closes back to Settings, then Back to the header's "Settings", where Settings was opened from.
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tap('BACK');
          await remote.expectFocus('live/header/5');
          await settled(page.getByTestId('live'));
          const chips = async (): Promise<string[]> => (await page.locator('[data-testid^=chip-] .z-chip__label').allTextContents()).map((n) => stripIsolates(n));
          await expect.poll(chips).toContain(evening);
          expect(await chips()).not.toContain(first);
          expect(await chips()).not.toContain(second);
          await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-edit-lists-tv.png`, animations: 'disabled' });
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the phone remote by its QR: a phone let in, kept on Back, the yellow key, disconnected, a room's end and a new code (${locale})`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `192.0.2.${SEED * 2 + n}`);
    const screen: Locator = page.getByTestId('remote');
    const found: Record<string, Misfit[]> = {};
    /** The screen's text at both sizes, as main sets them, back to normal after. */
    const fits = async (name: string): Promise<void> => {
      for (const large of [false, true]) {
        await page.evaluate((on) => {
          if (on) document.documentElement.setAttribute('data-large-text', 'on');
          else document.documentElement.removeAttribute('data-large-text');
        }, large);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(150);
        const list = await misfits(page);
        const label = `${name}-${large ? 'large' : 'normal'}`;
        if (list.length > 0) found[label] = list;
        await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-${label}.png`, animations: 'disabled' });
      }
      await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
    };
    const toLive = async (): Promise<void> => {
      await expect.poll(() => remote.focusPath(), { timeout: 10_000 }).toMatch(/^live\//);
    };

    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));

      await test.step('Settings › "Phone remote": too many rooms, then the relay unavailable; "Try again" leads', async () => {
        rooms.held.push({ status: 429, headers: { 'Retry-After': '60' } }, { status: 503, headers: {} });
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await expect(page.getByTestId('settings-remote')).toContainText(words['settings.remote']);
        // remote.js's own loading screen on a slow first load: the dev server serves its entry as a module, held for 2 s.
        await page.route(/\/src\/remote\/remote\.ts/, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
          await route.continue();
        });
        await remote.press('OK');
        const loading = page.getByTestId('lazy-loading');
        await expect(loading).toHaveAttribute('data-phase', 'spinner');
        await expect(loading).toHaveAttribute('data-screen', 'remote-loading');
        await remote.expectFocus('phone-remote/actions/0', 15_000);
        await page.unroute(/\/src\/remote\/remote\.ts/);
        await expect(screen).toHaveAttribute('data-view', 'unavailable');
        await expect(screen).toHaveAttribute('data-failure', 'rate');
        await expect(page.getByTestId('remote-error')).toHaveText(words['pair.rate']);
        await expect(page.getByTestId('remote-retry')).toHaveText(words['loading.retry']);
        await fits('rate');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-failure', 'status');
        await expect(page.getByTestId('remote-error')).toHaveText(words['remote.unavailable']);
        await fits('unavailable');
        expect(rooms.opened()).toBe(0);
      });

      let first = '';
      await test.step("a room: the QR of the phone page's link; the phone let in at once", async () => {
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code');
        first = (await screen.getAttribute('data-link'))!;
        expect(first).toMatch(LINK(front.origin));
        expect(rooms.opened()).toBe(1);
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        await expect(screen).toHaveAttribute('data-phone', 'false');
        await expect(page.getByTestId('pair-qr')).toBeVisible();
        await expect(page.getByTestId('remote-title')).toHaveText(words['remote.title']);
        await expect(page.getByTestId('remote-state')).toHaveText(words['pair.waiting']);
        await remote.expectFocus('phone-remote/actions/0');
      });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const phoneView = phone.getByTestId('remote');
        await test.step('the phone opens the link: connected on both, no digits to compare', async () => {
          await phone.goto(first);
          await expect(phoneView).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await expect(phoneView).toHaveAttribute('lang', tag);
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          await expect(page.getByTestId('remote-title')).toHaveText(words['remote.connected']);
          await expect(page.getByTestId('remote-state')).toHaveText(words['remote.connectedBody']);
          await expect(page.getByTestId('remote-disconnect')).toHaveText(words['remote.disconnect']);
          await remote.expectFocus('phone-remote/actions/0');
          await fits('paired');
        });

        await test.step("the phone's pad works the TV as its remote: Back keeps the phone, the arrows, OK, and an alert", async () => {
          const pad = phone.getByTestId('pad');
          const tap = (key: string): Promise<void> => pad.locator(`[data-key="${key}"]`).click();
          await expect(pad).toHaveAttribute('dir', 'ltr');
          await expect(pad.locator('button')).toHaveCount(23);
          await expect(pad.locator('[data-key="OK"]')).toBeEnabled();
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tap('DOWN');
          await remote.expectFocus(settingsRow('backup'));
          await tap('UP');
          await remote.expectFocus(settingsRow('remote'));
          await tap('OK');
          await remote.expectFocus('phone-remote/actions/0');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          // An alert takes every key, the phone's too: the next button (the screen's own direction), then OK.
          await pushAlert(page, PAD_ALERT);
          await expectShown(page, 'pad');
          await tap(next);
          await tap('OK');
          await expectAnswer(page, 'pad', 'second');
          await expectShown(page, '');
          await remote.expectFocus('phone-remote/actions/0');
          await expect(phone.getByTestId('key-note')).toHaveCount(0);
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-pad.png`, fullPage: true });
        });

        await test.step('Back keeps the phone; the live list’s yellow key comes back to it', async () => {
          await remote.go('BACK', settingsRow('remote'));
          await remote.press('BACK');
          await toLive();
          await remote.press('YELLOW');
          await remote.expectFocus('phone-remote/actions/0');
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          await expect(phoneView).toHaveAttribute('data-view', 'connected');
          expect(rooms.opened()).toBe(1);
        });

        await test.step('"Disconnect the phone": the live list on the TV, the TV’s goodbye on the phone', async () => {
          await remote.go(next, 'phone-remote/actions/1');
          await remote.go(next, 'phone-remote/actions/2');
          await remote.press('OK');
          await toLive();
          await expect(phoneView).toHaveAttribute('data-view', 'ended', { timeout: 10_000 });
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'bye');
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }

      let second = '';
      await test.step("the yellow key opens a new room, which ends with its time; \"New code\" leads", async () => {
        await remote.press('YELLOW');
        await remote.expectFocus('phone-remote/actions/0');
        await expect(screen).toHaveAttribute('data-view', 'code');
        second = (await screen.getAttribute('data-link'))!;
        expect(second).toMatch(LINK(front.origin));
        expect(second).not.toBe(first);
        expect(rooms.opened()).toBe(2);
        await expect(screen).toHaveAttribute('data-view', 'ended', { timeout: REMOTE_RELAY_TTL_MS + 15_000 });
        await expect(screen).toHaveAttribute('data-why', 'time');
        await expect(page.getByTestId('remote-ended')).toHaveText(words['remote.ended']);
        await expect(page.getByTestId('remote-new-code')).toHaveText(words['pair.newCode']);
        await remote.expectFocus('phone-remote/actions/0');
        await fits('ended');
      });

      await test.step('"New code": another room; "Done" closes it', async () => {
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code');
        const third = (await screen.getAttribute('data-link'))!;
        expect(third).toMatch(LINK(front.origin));
        expect(third).not.toBe(second);
        expect(rooms.opened()).toBe(3);
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        await fits('code');
        await remote.expectFocus('phone-remote/actions/0');
        await remote.press('OK');
        await toLive();
        await expect(page.getByTestId('remote-screen')).toHaveCount(0);
      });
    });

    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });

  test(`the phone remote by its typed code: the code on the TV, typed on /r, the six digits on both; "Allow", then another phone and "Don't allow" (${locale})`, async ({ page, browser }) => {
    test.setTimeout(180_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // Step 78a2b's own TEST-NET-3 pair for the relay's open limit (192.0.2.x is the QR test's, 198.51.100.x remote-page-api's).
    const rooms = await routeRooms(page, `203.0.113.${SEED * 2 + n}`);
    const screen: Locator = page.getByTestId('remote');
    const found: Record<string, Misfit[]> = {};
    const fits = async (name: string): Promise<void> => {
      for (const large of [false, true]) {
        await page.evaluate((on) => {
          if (on) document.documentElement.setAttribute('data-large-text', 'on');
          else document.documentElement.removeAttribute('data-large-text');
        }, large);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(150);
        const list = await misfits(page);
        const label = `${name}-${large ? 'large' : 'normal'}`;
        if (list.length > 0) found[label] = list;
        await page.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-${label}.png`, animations: 'disabled' });
      }
      await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
    };
    /** The typed code on show once our API gave one: its text, grouped as the TV shows it, and the address. */
    const shownCode = async (front: ApiFront): Promise<string> => {
      await expect(screen).toHaveAttribute('data-code', /^[0-9A-HJKMNP-TV-Z]{8}$/, { timeout: 10_000 });
      const code = (await screen.getAttribute('data-code'))!;
      await expect(page.getByTestId('remote-code')).toHaveText(`${code.slice(0, 4)} ${code.slice(4)}`);
      await expect(page.getByTestId('remote-address')).toHaveText(`${front.origin.replace(/^http:\/\//, '')}/r`);
      return code;
    };
    /** A phone on `/r` with no link types `code`: the six digits it shows, as the TV must show them too. */
    const typeOnPhone = async (phone: Page, front: ApiFront, code: string): Promise<string> => {
      await phone.goto(`${front.origin}/r`);
      const view = phone.getByTestId('remote');
      await expect(view).toHaveAttribute('data-view', 'code');
      await phone.getByTestId('code').fill(`${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`);
      await phone.getByTestId('code-submit').click();
      await expect(view).toHaveAttribute('data-view', 'pairing', { timeout: 15_000 });
      return (await phone.getByTestId('sas').textContent())!;
    };

    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));

      let firstCode = '';
      let firstLink = '';
      await test.step('Settings › "Phone remote": the QR and, under it, the typed code with the page’s address', async () => {
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await remote.expectFocus('phone-remote/actions/0', 15_000);
        await expect(screen).toHaveAttribute('data-view', 'code');
        firstLink = (await screen.getAttribute('data-link'))!;
        expect(firstLink).toMatch(LINK(front.origin));
        firstCode = await shownCode(front);
        await expect(page.getByText(words['pair.open'])).toBeVisible();
        await expect(page.getByText(words['pair.enter'])).toBeVisible();
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        await fits('typed');
      });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const phoneView = phone.getByTestId('remote');
        await test.step('the phone types the code: the TV asks, with the six digits both show; "Allow" connects', async () => {
          const sas = await typeOnPhone(phone, front, firstCode);
          await expect(screen).toHaveAttribute('data-view', 'allow', { timeout: 10_000 });
          await expect(page.getByTestId('remote-sas')).toHaveText(sas);
          await expect(page.getByTestId('remote-title')).toHaveText(words['remote.allowTitle']);
          await expect(page.getByTestId('remote-allow')).toHaveText(words['remote.allow']);
          await expect(page.getByTestId('remote-refuse')).toHaveText(words['remote.refuse']);
          await remote.expectFocus('phone-remote/actions/0');
          await fits('allow');
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await expect(screen).toHaveAttribute('data-phone', 'here');
          await expect(phoneView).toHaveAttribute('data-view', 'connected', { timeout: 10_000 });
          // The phone came by the typed code: its link holds the room and T2, never the QR's T.
          const typedLink = new URL(phone.url());
          const qrLink = new URL(firstLink);
          expect(new URLSearchParams(typedLink.hash.slice(1)).get('r')).toBe(new URLSearchParams(qrLink.hash.slice(1)).get('r'));
          expect(new URLSearchParams(typedLink.hash.slice(1)).get('k')).not.toBe(new URLSearchParams(qrLink.hash.slice(1)).get('k'));
          expect(rooms.opened()).toBe(1);
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }

      const other = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await other.newPage();
        const phoneErrors = trackErrors(phone);
        await test.step('"New code", another phone types it, "Don’t allow": declined on the phone, a new room and code on the TV', async () => {
          await remote.go(next, 'phone-remote/actions/1');
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-view', 'code');
          const secondLink = (await screen.getAttribute('data-link'))!;
          expect(secondLink).not.toBe(firstLink);
          const secondCode = await shownCode(front);
          expect(secondCode).not.toBe(firstCode);
          expect(rooms.opened()).toBe(2);
          const sas = await typeOnPhone(phone, front, secondCode);
          await expect(screen).toHaveAttribute('data-view', 'allow', { timeout: 10_000 });
          await expect(page.getByTestId('remote-sas')).toHaveText(sas);
          await remote.go(next, 'phone-remote/actions/1');
          await remote.press('OK');
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'declined', { timeout: 10_000 });
          await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 10_000 });
          expect(await screen.getAttribute('data-link')).not.toBe(secondLink);
          const thirdCode = await shownCode(front);
          expect(thirdCode).not.toBe(secondCode);
          expect(rooms.opened()).toBe(3);
          await remote.expectFocus('phone-remote/actions/0');
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await other.close();
      }

      await test.step('"Done" closes the room: back on Settings › "Phone remote"', async () => {
        await remote.press('OK');
        await remote.expectFocus(settingsRow('remote'));
        await expect(page.getByTestId('remote-screen')).toHaveCount(0);
      });
    });

    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}
