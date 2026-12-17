import { randomBytes } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import type { Catalog } from '../apps/mock-provider/src/config';
import { loadCatalog } from '../apps/mock-provider/src/config';
import { parseScenario } from '../apps/mock-provider/src/faults';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import type { MessageKey as PhoneKey } from '../apps/web/src/phone/catalog';
import { AR as PHONE_AR, EN as PHONE_EN, t as phoneSay, statusKey } from '../apps/web/src/phone/catalog';
import type { PhoneOutcome, PhoneRelayEvents, PhoneSocket } from '../apps/web/src/remote/phone-relay';
import { PhoneRelay, newPhoneSeatKey } from '../apps/web/src/remote/phone-relay';
import { stripIsolates } from '../packages/core/src/bidi';
import { fromBase64Url, newBoxKeyPair, toBase64Url } from '@lablo/crypto';
import { KEY_ICONS } from '../packages/ui/src/focus/keyboard-layouts';
import { RELAY_TRUST_ASK_MS } from '@lablo/protocol/relay-frames';
import { HelperPhone, socketAt, until } from './helper-phone';
import { answerTip, expectAnswer, expectShown, notice, pushAlert, shownAlert, tipsShown } from './alerts';
import type { ApiFront } from './api-front';
import { startApiFront } from './api-front';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { keptTvs } from './phone-helpers';
import { RemoteDriver } from './remote-driver';
import { REMOTE_RELAY_ORIGIN, REMOTE_RELAY_TTL_MS } from './remote-relay';
import { catalog, rows as liveRows } from './live-rows';
import { openSources, storedProfile } from './pairing-steps';
import { chips, toLastEntry, typePin } from './parental-steps';
import { PLAYLIST_ONLY_RULE } from './playlist-only';
import { pinFields, restartWith } from './profile-edit';
import { fromSettingsRow, openSettings, settingsRow, toSettingsRow } from './settings-rows';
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
 * Step 96x, the keyboard's "Phone" key (`keyboard=own`): with no phone, Search's field hands over to
 * "Phone remote", whose screen closes by itself once a phone joined from its QR, back on the field
 * with the text typed so far, which that phone shows at once; the mark says "Type on your phone"
 * until it types. With the phone here the key opens no screen, only the mark, which goes by itself;
 * its press was the second opening of the keyboard, and the tip that names the phone stays away.
 * Back on the code opens nothing: the field again, with no mark.
 *
 * Step 96x, the phone's sound buttons: a TV whose volume no app may turn gives Mute alone, refused
 * with its own line until something played. With a channel on, Mute turns the `<video>`'s sound off
 * and the TV says so over the player, under an alert too; again, and the sound is back with no
 * mark. A mute ends with the phone: the TV's "Disconnect the phone" (en), the phone's page closed
 * (ar). In Arabic the TV has a volume (`volume=own`, which logs each call): three buttons, a held
 * one repeats, and a step up ends the mute.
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
 * Step 79a2, the helper's question: a phone played in Node (79a3 builds its page), joined from the
 * QR's link, asks to stay as a helper (`trust`). The TV asks on the alert host ("Keep ‹name› as a
 * helper?" with the session's six digits); the phone's key is refused and a second `trust` is
 * `busy` while it waits. OK on "Allow" (no parental PIN) has the relay worker keep the phone (the
 * first run of relay.worker.ts's `openDb`) and answer `trusted` with the TV's helper key and
 * `tizen` (the dev browser); BACK refuses. A new room's phone fills the list to 8, and a ninth gets
 * `full` with no question. Settings › "Family helpers" lists them newest first; its dialog's Cancel
 * keeps one and Remove forgets it, down to none. The question's card fits at both sizes by
 * `html[data-large-text]`; the page's rows and dialog by the real "Larger text" (rows scale).
 *
 * Step 79a3, the phone page's helper: a Pixel 7 phone joined from the QR asks from its page; the
 * TV asks with the name typed and the six digits the phone shows; OK on "Allow" puts the phone page
 * on "This phone now helps your TV" with the TV's helper key in its IndexedDB `lablo-helper`. Asked
 * again with the name the page starts with, BACK refuses it, and the phone keeps its one record.
 *
 * The TV's room opens go out with a TEST-NET `cf-connecting-ip` of their own, so the relay's 10
 * opens a minute for 127.0.0.1 stay with e2e/remote-page-api.spec.ts: the QR tests' from 192.0.2.x,
 * the typed tests' from 203.0.113.x, the latency test's from a /64 of 2001:db8:78b2::/48, the
 * keyboard's from a /64 of 2001:db8:78c0::/48, the search's from a /64 of 2001:db8:78d::/48,
 * the lineup's from one of 2001:db8:78e::/48, the edits' from one of 2001:db8:78f::/48 (above
 * e2e/remote-page-api.spec.ts's English and Arabic, below its French and Spanish at 0x1000 and
 * 0x2000 + seed: 78f2a's at 0x200 + seed, 78f2b's at 0x300 + seed), the helper's question's from
 * one of 2001:db8:79a2::/48, and the phone page's helper's from one of 2001:db8:79a3::/48 (between
 * the same, at 0x100 · n + seed). The helper
 * listener's (step 79b3a) and what the TV shows of its helpers (step 79b3b) share
 * 2001:db8:79b3::/48: 79b3a's at 0x100 + seed, 79b3b's at 0x100 · (n + 1) + seed, its second
 * helper 0x80 above. The helper's page's (step 79c2) are a /64 of 2001:db8:79c2::/48 at 0x100 · n
 * + seed: the TV's rooms from ::1, the phone page's opens and knocks from ::3 (`page.route`, so
 * they aren't 127.0.0.1's), the test's own knocks from ::4. Each test opens 1 to 4 rooms; every
 * room on show registers a typed code with the web server through the test front.
 *
 * The relay's joins a minute for 127.0.0.1 are the browsers' (the TV's sockets and the phone
 * pages'): the phones played in Node join from a /64 of their own (`NODE_PHONES`, 2001:db8:70e0::/48;
 * the helper listener's phone from 79b3a's). Since step 79b3a a TV sits at its door after each
 * "Allow", and the helper tests' Node phones from 127.0.0.1 took the run's busiest minute past 60
 * (leg 301: 72 counted, e2e/remote-page-api.spec.ts's next rooms refused). The helper tests'
 * TVs, pages and doors still join from 127.0.0.1, and their two locales side by side took a minute
 * to 62 (leg 312), so playwright.web.config.ts runs every test whose title has "(step 79" one at a
 * time in its own project (`tv-helpers`), first, beside the licence specs. A new helper test's
 * title needs it too. Back to back they still took a fixed minute to 57 of 60 (leg 314), so since
 * step 79e1 the run's relay allows 240 joins a minute (apps/relay/wrangler.e2e.json; production's
 * 60 is one household's address, and no e2e tests the limit itself).
 */

/** The relay's room opens, as the TV's companion worker asks them. */
const ROOMS = `${REMOTE_RELAY_ORIGIN}/v1/rooms`;
/** A run's own TEST-NET addresses for the relay's open limit, a pair a run. */
const SEED = Math.floor(Date.now() / 1000) % 120;
/** The Node phones' `cf-connecting-ip`: a run's own /64, off the browsers' joins (see above). */
const NODE_PHONES = `2001:db8:70e0:${SEED.toString(16)}::2`;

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

/**
 * The backup up to date, then `change`, then the app hidden as a TV hides it, where a change still to send goes at once
 * (else a minute later, backup-schedule.ts): the profile is sent once more, so `change` asked for it (step 98f2).
 */
async function backedUpAfter(page: Page, front: ApiFront, change: () => Promise<void>): Promise<void> {
  const hide = (hidden: boolean): Promise<void> =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  const sends = (): number => front.received.filter((r) => r.method === 'PUT' && r.path.startsWith('/v1/backup/')).length;
  expect(['sent', 'same']).toContain(await page.evaluate(() => window.__LABLO_TEST__!.uploadBackup()));
  const before = sends();
  expect(before).toBeGreaterThan(0);
  await change();
  await hide(true);
  await expect.poll(sends, { timeout: 15_000 }).toBe(before + 1);
  await hide(false);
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
/** "Family helpers"' tip (step 96i3): shown once a phone was taken and the screen it was taken on closed. */
const HELPER_TIP = 'helper-after-remote';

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
      await answerTip(page, HELPER_TIP, () => pad.locator('[data-key="BACK"]').click());
      await remote.expectFocus(settingsRow('remote'));

      const focus: number[] = [];
      const roundTrip: number[] = [];
      const tapToAck: number[] = [];
      for (let i = 0; i < LATENCY_TAPS; i++) {
        const [key, path] = i % 2 === 0 ? ['DOWN', settingsRow('helpers')] : ['UP', settingsRow('remote')];
        await phone.evaluate(() => {
          const log = (window as LatencyWindow).__labloLatency!;
          for (const list of [log.taps, log.sent, log.got]) list.length = 0;
        });
        await page.evaluate(armFocus, { expected: path, timeoutMs: 5_000 });
        await pad.locator(`[data-key="${key}"]`).click();
        const shown = await page.evaluate(() => (window as LatencyWindow).__labloFocusAt!);
        if (shown === null) throw new Error(`tap ${i + 1} (${key}): the TV's focus never reached ${path}`);
        // The ack is the first frame received after this key's frame went: a frame the previous key
        // brought can still land after the log was cleared, before this tap (on CI, 36 ms before
        // the send, twice in a row in leg 400's PR #402).
        const ackAfterSend = (): number | undefined => {
          const l = (window as LatencyWindow).__labloLatency!;
          const sentAt = l.sent[0];
          return sentAt === undefined ? undefined : l.got.find((at) => at > sentAt);
        };
        await expect.poll(() => phone.evaluate(ackAfterSend), { timeout: 5_000 }).toBeDefined();
        const log = await phone.evaluate(() => (window as LatencyWindow).__labloLatency!);
        const ack = (await phone.evaluate(ackAfterSend))!;
        const [tap, sent] = [log.taps[0]!, log.sent[0]!];
        expect([log.taps.length, log.sent.length], `tap ${i + 1}: one tap, one frame`).toEqual([1, 1]);
        expect(sent).toBeGreaterThanOrEqual(tap);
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
          await answerTip(page, HELPER_TIP, () => tap('BACK'));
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
          // (Opened from Live, Search lists the channels alone, a grid: step 92e.)
          await expect(search).toHaveAttribute('data-filter', 'live');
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

/** The TV keyboard's "Phone" key, by its icon (no text in it). */
const phoneKey = (page: Page): Locator => page.locator(`.z-kbd__key:has(path[d="${KEY_ICONS['phone']}"])`);

/** From the open keyboard's first focus to its "Phone" key by the remote: down to the last row, then along it. */
async function toPhoneKey(page: Page, remote: RemoteDriver): Promise<void> {
  const inLastRow = (): Promise<boolean> => page.locator('.z-kbd__row').last().locator('.is-focused').count().then((n) => n === 1);
  for (let i = 0; i < 5 && !(await inLastRow()); i += 1) await remote.press('DOWN');
  expect(await inLastRow()).toBe(true);
  const onPhone = (): Promise<boolean> => phoneKey(page).evaluate((key) => key.classList.contains('is-focused'));
  const along = (await page.locator('.z-kbd').getAttribute('dir')) === 'rtl' ? 'LEFT' : 'RIGHT';
  for (let i = 0; i < 8 && !(await onPhone()); i += 1) await remote.press(along);
  expect(await onPhone()).toBe(true);
}

for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the keyboard's "Phone" key (step 96x): no phone, "Phone remote" until one joins, back on the field; a phone here, only "Type on your phone" (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:96a0:${(n * 0x100 + SEED).toString(16)}::1`);
    const keyboard = page.locator('.z-kbd');
    const screen = page.getByTestId('remote');
    const field = page.getByTestId('search-field').locator('input');
    const mark = page.getByTestId('phone-typing');
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      // Onboarded on the desktop's keyboard, then the TV starts again with its own.
      await page.goto(`/?${query}&keyboard=own`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      await remote.go('UP', 'live/header/0');
      for (let i = 1; i <= 4; i += 1) await remote.go(next, `live/header/${i}`);
      await remote.go('OK', 'search/field/0');

      let link = '';
      await test.step('the key sits before Done, named under it; OK ends the edit, its text kept, and opens "Phone remote"', async () => {
        await remote.press('OK');
        await expect(keyboard).toBeVisible();
        await page.keyboard.type('lab');
        await toPhoneKey(page, remote);
        await expect(phoneKey(page)).toHaveAttribute('aria-label', words['keyboard.phone']);
        await expect(phoneKey(page).locator('.z-kbd__caption')).toHaveText(words['keyboard.phone']);
        expect(await phoneKey(page).evaluate((key) => key.nextElementSibling?.textContent)).toBe(words['keyboard.done']);
        // Its name under it is whole, and so is each key of the row with one key more.
        expect(await page.locator('.z-kbd__row').last().locator('.z-kbd__key').evaluateAll((keys) => keys.filter((key) => key.scrollWidth > key.clientWidth).length)).toBe(0);
        await page.screenshot({ path: `artifacts/screenshots/keyboard-phone-key-${tag}.png`, animations: 'disabled' });
        await remote.press('OK');
        await expect(keyboard).toHaveCount(0);
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect.poll(() => remote.focusPath()).toMatch(/^phone-remote\//);
        await expect(mark).toHaveCount(0);
      });

      await test.step('Back on the code: the field again, its text kept, no mark', async () => {
        await remote.go('BACK', 'search/field/0');
        await expect(screen).toHaveCount(0);
        await expect(field).toHaveValue('lab');
        await expect(mark).toHaveCount(0);
      });

      // The keyboard's second opening in this start: the tip that names the phone would follow it.
      await test.step('the key again: a new code', async () => {
        await remote.press('OK');
        await expect(keyboard).toBeVisible();
        await toPhoneKey(page, remote);
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        link = (await screen.getAttribute('data-link'))!;
        expect(rooms.opened()).toBe(2);
      });

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const box = phone.getByTestId('type-input');

        await test.step('a phone joins: the screen closes by itself, the field has the focus, and the phone shows its text', async () => {
          await phone.goto(link);
          await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await expect(screen).toHaveCount(0);
          await remote.expectFocus('search/field/0');
          await expect(mark).toHaveText(words['remote.typeHere']);
          await expect(box).toBeEnabled();
          await expect(box).toHaveValue('lab');
          await expect(phone.getByTestId('type-label')).toHaveText(words['search.field']);
          await page.screenshot({ path: `artifacts/screenshots/keyboard-phone-mark-${tag}.png`, animations: 'disabled' });
        });

        await test.step('the phone types: the field fills, and the mark goes', async () => {
          await box.fill('lablo test');
          await expect(field).toHaveValue('lablo test');
          await expect(mark).toHaveCount(0);
          await expect(page.getByTestId('search-screen')).toHaveAttribute('data-answered', 'lablo test');
        });

        await test.step('the key with that phone here: no screen, only the mark, which goes by itself', async () => {
          await remote.press('OK');
          await expect(keyboard).toBeVisible();
          await toPhoneKey(page, remote);
          await remote.press('OK');
          await expect(keyboard).toHaveCount(0);
          await expect(mark).toHaveText(words['remote.typeHere']);
          await remote.expectFocus('search/field/0');
          await expect(screen).toHaveCount(0);
          await expect(mark).toHaveCount(0, { timeout: 12_000 });
          expect(rooms.opened()).toBe(2);
        });

        await test.step("no card over the field; the helpers' waits until Search closes, and the keyboard's never came", async () => {
          expect((await shownAlert(page)).id).toBe('');
          await remote.go('BACK', 'live/header/4');
          await answerTip(page, HELPER_TIP, () => remote.press('BACK'));
          // (`remote-used`: the mark that a phone was taken, no card.)
          await expect.poll(() => tipsShown(page)).toEqual(['remote-used', HELPER_TIP]);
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
/** The stage's `<video>`s: how many, and whether the first's sound is off (`null`: nothing has played). */
const stageVideo = (page: Page): Promise<{ count: number; muted: boolean | null }> =>
  page.evaluate(() => {
    const all = document.querySelectorAll<HTMLVideoElement>('#stage video');
    return { count: all.length, muted: all.length === 0 ? null : all[0]!.muted };
  });

for (const { locale, tag, own, keys, n } of [
  { locale: 'en-US', tag: 'en', own: false, keys: ['MUTE'], n: 1 },
  { locale: 'ar-SA', tag: 'ar', own: true, keys: ['VOL_DOWN', 'MUTE', 'VOL_UP'], n: 2 },
] as const) {
  test(`the phone's sound buttons (step 96x): ${own ? "the TV's volume and Mute" : 'Mute alone'}; refused with nothing played, the sound off and on, back when the phone goes (${locale})`, async ({ page, browser }) => {
    test.setTimeout(150_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const say = tag === 'ar' ? PHONE_AR : PHONE_EN;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const turned: string[] = [];
    page.on('console', (message) => {
      if (message.text().startsWith('[lablo] TV volume: ')) turned.push(message.text().slice(19));
    });
    const remote = new RemoteDriver(page);
    await routeRooms(page, `2001:db8:96a0:${(0x800 + n * 0x100 + SEED).toString(16)}::1`);
    const screen = page.getByTestId('remote');
    const mark = page.getByTestId('phone-muted');
    await withFront(async (front) => {
      const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}${own ? '&volume=own' : ''}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      // Started again with the list's preview off: nothing plays in this run until the phone asks.
      await restartWith(page, { player: { last: null, containers: {}, redirects: {}, tracks: {}, options: { preview: 'off' } } }, `/?${query}`);
      await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^live\//);
      await settled(page.getByTestId('live'));
      await openSettings(remote, next);
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
      const link = (await screen.getAttribute('data-link'))!;

      const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 320, height: 700 }, locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const pad = phone.getByTestId('pad');
        const key = (name: string): Locator => pad.locator(`[data-key="${name}"]`);
        const sounds = pad.locator('[data-key="VOL_DOWN"], [data-key="MUTE"], [data-key="VOL_UP"]');
        const note = phone.getByTestId('key-note');

        await test.step('the buttons the TV takes, in one row that fits, each with its name', async () => {
          await phone.goto(link);
          await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          expect(await sounds.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-key')))).toEqual(keys);
          for (const name of keys) await expect(key(name)).toHaveAttribute('aria-label', say[`remote.key.${name}`] as string);
          const boxes = await sounds.evaluateAll((buttons) => buttons.map((button) => ({ top: Math.round(button.getBoundingClientRect().top), cut: button.scrollWidth > button.clientWidth, height: button.getBoundingClientRect().height })));
          expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
          for (const box of boxes) expect([box.cut, box.height >= 48]).toEqual([false, true]);
          expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        });

        await test.step('Mute with nothing played: refused, with its own line', async () => {
          expect(await stageVideo(page)).toEqual({ count: 0, muted: null });
          await key('MUTE').click();
          await expect(note).toHaveText(say['remote.soundRefused'] as string);
          await expect(note).toHaveAttribute('data-refused', 'sound');
          await expect(mark).toHaveCount(0);
          await phone.screenshot({ path: `artifacts/screenshots/phone-remote-${tag}-sound.png`, fullPage: true });
        });

        await test.step('with a channel on, Mute turns its sound off, and the TV says so over the player', async () => {
          await key('BACK').click();
          await remote.expectFocus(settingsRow('remote'));
          await answerTip(page, HELPER_TIP, () => key('BACK').click());
          await phone.getByTestId('tab-search').click();
          await phone.getByTestId('search-input').fill('lablo test 2');
          await phone.getByTestId('hit').first().click();
          await expect(page.getByTestId('player-name')).toHaveText('Lablo Test 2 Clock');
          await phone.getByTestId('tab-pad').click();
          expect((await stageVideo(page)).muted).toBe(false);
          await key('MUTE').click();
          await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: true });
          await expect(mark).toHaveText(words['remote.soundOff']);
          await expect(note).toHaveCount(0);
          await page.screenshot({ path: `artifacts/screenshots/phone-muted-${tag}.png`, animations: 'disabled' });
        });

        await test.step('Mute again: the sound back, no mark; under an alert too, which stays', async () => {
          await key('MUTE').click();
          await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: false });
          await expect(mark).toHaveCount(0);
          await pushAlert(page, PAD_ALERT);
          await expectShown(page, 'pad');
          await key('MUTE').click();
          await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: true });
          await expectShown(page, 'pad');
          await remote.press('OK');
          await expectAnswer(page, 'pad', 'first');
          await expect(mark).toHaveText(words['remote.soundOff']);
        });

        if (own) {
          await test.step("the TV's volume: a step up ends the mute, a held step down repeats", async () => {
            expect(turned).toEqual([]);
            await key('VOL_UP').click();
            await expect.poll(() => turned).toEqual(['up']);
            await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: false });
            await expect(mark).toHaveCount(0);
            await key('VOL_DOWN').hover();
            await phone.mouse.down();
            await expect.poll(() => turned.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(4);
            await phone.mouse.up();
            expect(new Set(turned.slice(1))).toEqual(new Set(['down']));
            await key('MUTE').click();
            await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: true });
            await expect(mark).toHaveCount(1);
          });

          await test.step("the phone's page closed: the sound back, no mark", async () => {
            await phone.goto('about:blank');
            await expect.poll(() => stageVideo(page), { timeout: 10_000 }).toEqual({ count: 1, muted: false });
            await expect(mark).toHaveCount(0);
          });
        } else {
          await test.step('"Disconnect the phone" on the TV: the sound back, no mark', async () => {
            expect(turned).toEqual([]);
            await key('BACK').click();
            await remote.expectFocus(settingsRow('remote'));
            await expect(mark).toHaveCount(1);
            await remote.go('OK', 'phone-remote/actions/0');
            await remote.go(next, 'phone-remote/actions/1');
            await remote.go(next, 'phone-remote/actions/2');
            expect((await stageVideo(page)).muted).toBe(true);
            await remote.press('OK');
            await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'ended', { timeout: 10_000 });
            await expect.poll(() => stageVideo(page)).toEqual({ count: 1, muted: false });
            await expect(mark).toHaveCount(0);
          });
        }
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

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
          await answerTip(page, HELPER_TIP, () => tap('BACK'));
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
          await answerTip(page, HELPER_TIP, () => tap('BACK'));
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
          await answerTip(page, HELPER_TIP, () => tap('BACK'));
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
          await answerTip(page, HELPER_TIP, () => tap('BACK'));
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
          await expect(pad.locator('button')).toHaveCount(24);
          await expect(pad.locator('[data-key="OK"]')).toBeEnabled();
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          // The phone taken and its screen closed: "Family helpers"' tip (step 96i3), answered from the phone. "Show me"
          // opens Family helpers in a Settings of its own, over this one: Back to its row, Back again to this one's.
          await expect.poll(() => shownAlert(page).then((shown) => shown.id), { timeout: 15_000 }).toBe(`tip-${HELPER_TIP}`);
          expect(await shownAlert(page)).toEqual({
            id: `tip-${HELPER_TIP}`,
            title: words['tips.helper.title'],
            message: words['tips.helper.body'],
            labels: [words['tips.showMe'], words['tips.later']],
            focused: 0,
          });
          await page.screenshot({ path: `artifacts/screenshots/tips-helper-${tag}.png`, animations: 'disabled' });
          // The phone's connection wrote `remote-used` (Home's "More" row reads it, ux-pass L6), then the card its tip.
          await expect.poll(() => tipsShown(page)).toEqual(['remote-used', HELPER_TIP]);
          await tap('OK');
          await expect.poll(() => remote.focusPath(), { timeout: 20_000 }).toMatch(/^helpers\//);
          await tap('BACK');
          await remote.expectFocus(settingsRow('helpers'));
          await tap('BACK');
          await remote.expectFocus(settingsRow('remote'));
          await tap('DOWN');
          await remote.expectFocus(settingsRow('helpers'));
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

/** Step 79a2: a phone played in Node, as 79a3's page will speak, joined from the TV's QR link and taken. */
async function nodePhone(link: string, lang: string): Promise<{ relay: PhoneRelay; sas: string }> {
  const events: Array<{ name: keyof PhoneRelayEvents; value: unknown }> = [];
  const relay = new PhoneRelay({
    socket: (url) => socketAt(url, NODE_PHONES) as unknown as PhoneSocket,
    emit: (name, value) => events.push({ name, value }),
  });
  const hash = new URLSearchParams(new URL(link).hash.slice(1));
  relay.join({ base: REMOTE_RELAY_ORIGIN, room: hash.get('r')!, key: hash.get('k')!, seat: newPhoneSeatKey(), lang });
  await expect.poll(() => events.some((event) => event.name === 'taken'), { message: 'the TV takes the phone', timeout: 15_000 }).toBe(true);
  const hello = events.find((event) => event.name === 'hello')!.value as PhoneRelayEvents['hello'];
  return { relay, sas: hello.sas };
}

/** A phone's helper public key: 32 random bytes, base64url. */
const helperKey = (): string => randomBytes(32).toString('base64url');

/** Names of the most characters a `trust` carries (`RELAY_HELPER_NAME_MAX`, 30). */
const LONG_NAMES = {
  en: ["Noor's tablet in the kitchen 2", "Grandma Layla's phone upstairs"],
  ar: ['جهاز نور اللوحي في مطبخ الفيلا', 'هاتف جدتي ليلى في غرفة النوم ١'],
} as const;

for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the helper's question (step 79a2): a phone's "trust" allowed on the TV, refused, the ninth full; Settings › "Family helpers" lists and removes them (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:79a2:${(0x100 * n + SEED).toString(16)}::1`);
    const screen: Locator = page.getByTestId('remote');
    const helpers = page.getByTestId('helpers');
    const settingsScreen = page.getByTestId('settings-screen');
    const [long, long2] = LONG_NAMES[tag];
    const helperName = (i: number): string => (tag === 'ar' ? `هاتف مساعد ${i}` : `Helper phone ${i}`);
    const phones: PhoneRelay[] = [];
    const found: Record<string, Misfit[]> = {};
    /** The page's text as it is (`label`), with a screenshot. */
    const look = async (label: string): Promise<void> => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(150);
      const list = await misfits(page);
      if (list.length > 0) found[label] = list;
      await page.screenshot({ path: `artifacts/screenshots/phone-trust-${tag}-${label}.png`, animations: 'disabled' });
    };
    /** Boxes without a list (the question's card, the empty page): both sizes by `html[data-large-text]`, then as it was. */
    const lookBoth = async (name: string): Promise<void> => {
      const was = await page.evaluate(() => document.documentElement.getAttribute('data-large-text'));
      for (const large of [false, true]) {
        await page.evaluate((on) => {
          if (on) document.documentElement.setAttribute('data-large-text', 'on');
          else document.documentElement.removeAttribute('data-large-text');
        }, large);
        await look(`${name}-${large ? 'large' : 'normal'}`);
      }
      await page.evaluate((value) => {
        if (value === null) document.documentElement.removeAttribute('data-large-text');
        else document.documentElement.setAttribute('data-large-text', value);
      }, was);
    };
    /** The question on show: its title with `name`, the six digits as the phone has them, Allow focused. */
    const expectQuestion = async (name: string, sas: string): Promise<void> => {
      await expectShown(page, 'phone-trust');
      expect(await shownAlert(page)).toEqual({
        id: 'phone-trust',
        title: words['remote.trustTitle'].replace('{name}', name),
        message: words['remote.trustBody'].replace('{sas}', `${sas.slice(0, 3)} ${sas.slice(3)}`),
        labels: [words['remote.allow'], words['remote.refuse']],
        focused: 0,
      });
    };
    const ask = (phone: PhoneRelay, name: string): Promise<PhoneOutcome> => phone.request({ k: 'trust', key: helperKey(), name });
    const acked = (why: string) => ({ ok: true, answer: { k: 'ack', re: expect.any(Number), why } });
    /** A `trusted` answer: the TV's helper key, and `tizen` (main maps anything but webOS to it). */
    const trustedKey = (outcome: PhoneOutcome): string => {
      expect(outcome).toEqual({ ok: true, answer: { k: 'trusted', re: expect.any(Number), key: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), tv: 'tizen', door: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) } });
      return (outcome as { answer: { key: string } }).answer.key;
    };
    /** OK on the first row, then the dialog's Remove (focused): one row fewer, the page settled. */
    const removeFirst = async (left: number): Promise<void> => {
      await remote.go('OK', 'helper-remove/actions/0');
      await remote.press('OK');
      await expect(helpers).toHaveAttribute('data-count', String(left));
      await expect(settingsScreen).toHaveAttribute('data-pending', '0');
    };
    expect([long.length, long2.length]).toEqual([30, 30]);

    try {
      await withFront(async (front) => {
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        expect(rooms.opened()).toBe(1);

        let tvKey = '';
        await test.step('a phone asks to stay as a helper: the question with its name and six digits, its key refused meanwhile; "Allow" keeps it', async () => {
          const phone = await nodePhone((await screen.getAttribute('data-link'))!, tag);
          phones.push(phone.relay);
          await expect(screen).toHaveAttribute('data-view', 'paired');
          const asked = ask(phone.relay, long);
          await expectQuestion(long, phone.sas);
          // Only the TV's remote answers: a phone's key would reach the question.
          expect(await phone.relay.request({ k: 'key', key: 'DOWN' })).toEqual(acked('refused'));
          await lookBoth('question');
          await remote.press('OK');
          tvKey = trustedKey(await asked);
          await expectShown(page, '');
          // Nothing was pushed for the question: the remote screen is as it was.
          await expect(screen).toHaveAttribute('data-view', 'paired');
          await remote.expectFocus('phone-remote/actions/0');

          // Another `trust`: a third while it waits is busy (the worker's), and BACK refuses it.
          const refused = ask(phone.relay, helperName(1));
          await expectQuestion(helperName(1), phone.sas);
          expect(await ask(phone.relay, helperName(9))).toEqual(acked('busy'));
          await remote.press('BACK');
          expect(await refused).toEqual(acked('refused'));
          await expectShown(page, '');
          await remote.expectFocus('phone-remote/actions/0');
        });

        await test.step('"New code": a new room\'s phone fills the list to 8; a ninth is full, with no question', async () => {
          const first = await screen.getAttribute('data-link');
          await remote.go(next, 'phone-remote/actions/1');
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
          await expect(screen).not.toHaveAttribute('data-link', first!);
          await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
          expect(rooms.opened()).toBe(2);
          const phone = await nodePhone((await screen.getAttribute('data-link'))!, tag);
          phones.push(phone.relay);
          for (let i = 2; i <= 8; i += 1) {
            const name = i === 8 ? long2 : helperName(i);
            const asked = ask(phone.relay, name);
            await expectQuestion(name, phone.sas);
            await remote.press('OK');
            // One TV, one helper key.
            expect(trustedKey(await asked)).toBe(tvKey);
            await expectShown(page, '');
          }
          expect(await ask(phone.relay, helperName(9))).toEqual(acked('full'));
          expect((await shownAlert(page)).id).toBe('');
          // The phone goes; Back closes the remote screen, and the phones taken bring "Family helpers"' tip (step 96i3).
          phone.relay.close();
          await expect(screen).toHaveAttribute('data-phone', 'left');
          await remote.go('BACK', settingsRow('remote'));
          await answerTip(page, HELPER_TIP, () => remote.press('BACK'));
          await remote.expectFocus(settingsRow('remote'));
        });

        await test.step('Settings › "Family helpers": the 8 newest first; Cancel keeps one, Remove forgets it', async () => {
          await fromSettingsRow(remote, 'remote', 'helpers');
          await expect(page.getByTestId('settings-helpers')).toContainText(words['settings.helpers']);
          await remote.go('OK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-status', 'ready');
          await expect(helpers).toHaveAttribute('data-count', '8');
          await expect(page.getByTestId('helpers-title')).toHaveText(words['settings.helpers']);
          await expect(page.getByTestId('helpers-intro')).toHaveText(words['helpers.intro']);
          await expect(page.getByTestId('helpers-row-0-name')).toHaveText(long2);
          await expect(page.getByTestId('helpers-row-1-name')).toHaveText(helperName(7));
          await expect(page.getByTestId('helpers-row-0-line')).not.toBeEmpty();
          await look('rows-normal');
          await remote.go('OK', 'helper-remove/actions/0');
          expect(stripIsolates((await page.getByTestId('helper-remove').textContent()) ?? '')).toContain(words['helpers.removeTitle'].replace('{name}', long2));
          await look('dialog-normal');
          await remote.go(next, 'helper-remove/actions/1');
          await remote.go('OK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-count', '8');
          await removeFirst(7);
          await expect(page.getByTestId('helpers-row-0-name')).toHaveText(helperName(7));
          await remote.expectFocus('helpers/rows/0');
        });

        await test.step('"Larger text" on: the rows and the dialog again; removed down to none, the empty page', async () => {
          await remote.go('BACK', settingsRow('helpers'));
          // (Appearance's "Larger text", its one place since step 96d.)
          await fromSettingsRow(remote, 'helpers', 'appearance');
          await remote.go('OK', 'appearance/rows/0');
          await remote.go('DOWN', 'appearance/rows/1');
          await remote.press('OK');
          await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
          await remote.go('BACK', settingsRow('appearance'));
          await fromSettingsRow(remote, 'appearance', 'helpers');
          await remote.go('OK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-count', '7');
          await look('rows-large');
          await remote.go('OK', 'helper-remove/actions/0');
          await look('dialog-large');
          await remote.go('BACK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-count', '7');
          for (let left = 6; left >= 0; left -= 1) await removeFirst(left);
          await expect(page.getByTestId('helpers-intro')).toHaveText(words['helpers.none']);
          await expect(page.getByTestId('helpers-list')).toHaveCount(0);
          await remote.expectFocus('helpers/actions/0');
          await expect(page.getByTestId('helpers-lead')).toHaveText(words['helpers.openRemote']);
          await lookBoth('empty');
          await remote.go('BACK', settingsRow('helpers'));
        });
      });
    } finally {
      for (const phone of phones) phone.close();
    }

    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}

test('"Family helpers" with none (step 79a2, button of step 96s): its button opens "Phone remote" over the page; a phone kept there is a row on Back, and no tip leads to the page it is on', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  await routeRooms(page, `2001:db8:96a5:${SEED.toString(16)}::1`);
  const screen: Locator = page.getByTestId('remote');
  const helpers = page.getByTestId('helpers');
  let phone: PhoneRelay | null = null;
  try {
    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(front.origin)}`));
      await openSettings(remote, 'RIGHT');
      await toSettingsRow(remote, 'helpers');
      await remote.go('OK', 'helpers/actions/0');
      await expect(page.getByTestId('helpers-intro')).toHaveText(ENGLISH['helpers.none']);

      // Looked at and closed with no phone: the page as it was.
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 15_000 });
      await remote.go('BACK', 'helpers/actions/0');
      await expect(helpers).toHaveAttribute('data-status', 'ready');

      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 15_000 });
      const paired = await nodePhone((await screen.getAttribute('data-link'))!, 'en');
      phone = paired.relay;
      await expect(screen).toHaveAttribute('data-view', 'paired');
      const asked = phone.request({ k: 'trust', key: helperKey(), name: "Mum's phone" });
      await expectShown(page, 'phone-trust');
      await remote.press('OK');
      expect(await asked).toMatchObject({ ok: true, answer: { k: 'trusted' } });
      await expectShown(page, '');
      phone.close();
      await expect(screen).toHaveAttribute('data-phone', 'left');
      await remote.go('BACK', 'helpers/rows/0');
      await expect(helpers).toHaveAttribute('data-count', '1');
      await expect(page.getByTestId('helpers-row-0-name')).toHaveText("Mum's phone");
      await expect(page.getByTestId('helpers-lead')).toHaveCount(0);
      // The tip that leads here is written as known, and never shown.
      await expect.poll(async () => (await tipsShown(page)) ?? []).toContain(HELPER_TIP);
      expect((await shownAlert(page)).id).toBe('');
      await remote.go('BACK', settingsRow('helpers'));
      await page.waitForTimeout(500);
      expect((await shownAlert(page)).id).toBe('');
    });
  } finally {
    (phone as PhoneRelay | null)?.close();
  }
  expect(errors).toEqual([]);
});

for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the phone page keeps a helper (step 79a3): asked on the phone, the same six digits on both, "Allow" kept on the phone, BACK refused (${locale})`, async ({ page, browser }) => {
    test.setTimeout(180_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const rooms = await routeRooms(page, `2001:db8:79a3:${(0x100 * n + SEED).toString(16)}::1`);
    const screen: Locator = page.getByTestId('remote');
    const name = tag === 'ar' ? 'هاتف ليلى' : "Layla's phone";

    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));
      await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
      expect(rooms.opened()).toBe(1);

      const context = await browser.newContext({ ...devices['Pixel 7'], locale });
      try {
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await phone.goto((await screen.getAttribute('data-link'))!);
        await expect(phone.getByTestId('remote')).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-view', 'paired');
        const helper = phone.getByTestId('helper');
        const status = phone.getByTestId('helper-status');

        await test.step('asked on the phone: the TV asks with its name and the digits the phone shows; "Allow" keeps the TV\'s key on the phone', async () => {
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(name);
          await phone.getByTestId('helper-ask').click();
          await expect(helper).toHaveAttribute('data-step', 'asking');
          await expect(status).toHaveText(phoneSay(tag, 'remote.helperWaiting'));
          await expectShown(page, 'phone-trust');
          const sas = (await helper.getByTestId('sas').textContent()) ?? '';
          expect(sas).toMatch(/^\d{3} \d{3}$/);
          expect(await shownAlert(page)).toMatchObject({ title: words['remote.trustTitle'].replace('{name}', name), message: words['remote.trustBody'].replace('{sas}', sas) });
          await remote.press('OK');
          await expect(helper).toHaveAttribute('data-step', 'done');
          await expect(status).toHaveText(phoneSay(tag, 'remote.helperDone'));
          await expectShown(page, '');
          expect(await keptTvs(phone)).toEqual([
            {
              id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
              sk: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
              pk: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
              tvKey: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
              // The dev browser is no webOS: main says tizen.
              tv: 'tizen',
              door: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
              added: expect.any(Number),
            },
          ]);
          await phone.getByTestId('helper-finish').click();
          await expect(phone.getByTestId('panel-pad')).toBeVisible();
        });

        await test.step('asked again with the phone\'s own name: BACK on the TV refuses it, and the phone keeps its one record', async () => {
          const before = await keptTvs(phone);
          await phone.getByTestId('helper-open').click();
          await expect(phone.getByTestId('helper-name')).toHaveValue(phoneSay(tag, 'remote.helperName.android'));
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          expect((await shownAlert(page)).title).toBe(words['remote.trustTitle'].replace('{name}', phoneSay(tag, 'remote.helperName.android')));
          await remote.press('BACK');
          await expect(helper).toHaveAttribute('data-note', 'refused');
          await expect(status).toHaveText(phoneSay(tag, 'remote.helperRefused'));
          await expectShown(page, '');
          await remote.expectFocus('phone-remote/actions/0');
          expect(await keptTvs(phone)).toEqual(before);
        });
        expect(phoneErrors).toEqual([]);
      } finally {
        await context.close();
      }
    });
    expect(errors).toEqual([]);
  });
}

/**
 * Step 79b3a, the TV listens for its helpers: a phone kept through the QR's "Allow" with a real
 * helper key pair, then played in Node (e2e/helper-phone.ts) from its own room at its own address
 * (a /64 of 2001:db8:79b3::/48), knocking on the door its `trusted` named. Until 79d a helper's
 * requests are refused; 79b3b adds what the TV shows, in en and ar. Step 79e3 adds a hello with
 * Mum's key and a proof of another key pair, refused.
 */
test('the helper listener (step 79b3a): "Allow" opens the TV\'s door; a helper\'s knock is taken and its key refused; a reload listens again; removing the phone byes it and closes the door', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const block = (0x100 + SEED).toString(16);
  const rooms = await routeRooms(page, `2001:db8:79b3:${block}::1`);
  const screen: Locator = page.getByTestId('remote');
  const helpers = page.getByTestId('helpers');
  const settingsScreen = page.getByTestId('settings-screen');
  const mum = { keys: newBoxKeyPair(), id: '', name: 'Mum' };
  const open: { close(): void }[] = [];
  /** A helper phone of `mum`'s at the test's phone address, closed after the test. */
  const helperPhone = (tvKey: string): HelperPhone => {
    const phone = new HelperPhone(REMOTE_RELAY_ORIGIN, fromBase64Url(tvKey)!, mum, `2001:db8:79b3:${block}::2`);
    open.push(phone);
    return phone;
  };
  /** Knocks until the door answers `status` (the listener sits a moment after the paint or the "Allow"): a few knocks, under the door's 10. */
  const knocks = (phone: HelperPhone, door: string, status: number): Promise<void> =>
    expect.poll(() => phone.knock(door), { message: `the door answers ${status}`, intervals: [500, 1000, 2000, 3000], timeout: 20_000 }).toBe(status);
  /** A knock taken: the TV sits in the phone's room, its English hello, the phone's hello acked; then a key acked `refused`. */
  const taken = async (phone: HelperPhone, door: string): Promise<void> => {
    await knocks(phone, door, 202);
    const hello = await phone.hello('en', 10_000);
    expect(phone.tvHello).toEqual({ k: 'hello', v: 1, lang: 'en' });
    expect(await phone.next(10_000)).toEqual({ k: 'ack', re: hello });
    const n = phone.send({ k: 'key', key: 'DOWN' });
    expect(await phone.next()).toEqual({ k: 'ack', re: n, why: 'refused' });
  };

  try {
    await withFront(async (front) => {
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(front.origin)}`));
      let tvKey = '';
      let door = '';

      await test.step('a phone kept through the QR\'s "Allow": its knock is taken, its key refused', async () => {
        await openSettings(remote, 'RIGHT');
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        expect(rooms.opened()).toBe(1);
        const qr = await nodePhone((await screen.getAttribute('data-link'))!, 'en');
        open.push(qr.relay);
        const asked = qr.relay.request({ k: 'trust', key: toBase64Url(mum.keys.publicKey), name: mum.name });
        await expectShown(page, 'phone-trust');
        // (The backup takes the phone kept, step 98f2.)
        await backedUpAfter(page, front, async () => {
          await remote.press('OK');
          await asked;
        });
        const outcome = await asked;
        expect(outcome).toEqual({ ok: true, answer: { k: 'trusted', re: expect.any(Number), key: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), tv: 'tizen', door: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) } });
        ({ key: tvKey, door } = (outcome as { answer: { key: string; door: string } }).answer);
        await expectShown(page, '');
        // The QR's phone goes; the helper comes from a room of its own.
        qr.relay.close();
        await expect(screen).toHaveAttribute('data-phone', 'left');
        await taken(helperPhone(tvKey), door);
      });

      await test.step("a hello with Mum's key but another pair's proof: refused, and the TV leaves its room (step 79e3)", async () => {
        // Someone who learnt Mum's public key but not her secret one proves with a pair of their own.
        const forged = { ...mum, keys: { publicKey: mum.keys.publicKey, secretKey: newBoxKeyPair().secretKey } };
        const forger = new HelperPhone(REMOTE_RELAY_ORIGIN, fromBase64Url(tvKey)!, forged, `2001:db8:79b3:${block}::3`);
        open.push(forger);
        await knocks(forger, door, 202);
        const hello = await forger.hello('en', 10_000);
        expect(await forger.next(10_000)).toEqual({ k: 'ack', re: hello, why: 'refused' });
        await until('the TV out of the refused room', () => !forger.tvThere, 10_000);
      });

      await test.step('a reload: the start listens again by itself', async () => {
        await page.reload();
        await taken(helperPhone(tvKey), door);
      });

      await test.step('Settings › "Family helpers": removing the phone says bye to its session, and closes the door', async () => {
        const phone = helperPhone(tvKey);
        await taken(phone, door);
        await openSettings(remote, 'RIGHT');
        await toSettingsRow(remote, 'helpers');
        await remote.go('OK', 'helpers/rows/0');
        await expect(helpers).toHaveAttribute('data-count', '1');
        await remote.go('OK', 'helper-remove/actions/0');
        // (And lets it go when it is removed.)
        await backedUpAfter(page, front, async () => {
          await remote.press('OK');
          await expect(helpers).toHaveAttribute('data-count', '0');
          await expect(settingsScreen).toHaveAttribute('data-pending', '0');
          expect(await phone.next(10_000)).toEqual({ k: 'bye' });
          await until('the TV out of the room', () => !phone.tvThere, 10_000);
        });
        await knocks(helperPhone(tvKey), door, 404);
      });
    });
  } finally {
    for (const one of open) one.close();
  }
  expect(errors).toEqual([]);
});

/**
 * Step 79b3b, what the TV shows of its helpers: two phones kept through the QR's "Allow" (the second
 * with a name of the most characters a phone may give), a reload, then each knocks from its own
 * /64. The first knock loads remote.js quietly for the mark; the mark keeps a line per helper over
 * every screen, and Settings › "Family helpers" says "Connected now" on their rows. A removal ends
 * its line while the other stays, and the removed phone's next knock is refused.
 */
for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`what the TV shows of its helpers (step 79b3b): "‹name› is connected" on a knock, a line per helper, a removal ends its line; "Connected now" in Settings (${locale})`, async ({ page }) => {
    test.setTimeout(240_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * (n + 1) + SEED).toString(16);
    const block2 = (0x100 * (n + 1) + 0x80 + SEED).toString(16);
    const rooms = await routeRooms(page, `2001:db8:79b3:${block}::1`);
    const screen: Locator = page.getByTestId('remote');
    const helpers = page.getByTestId('helpers');
    const settingsScreen = page.getByTestId('settings-screen');
    const mark = page.getByTestId('helper-mark');
    const mum = { keys: newBoxKeyPair(), id: '', name: tag === 'ar' ? 'هاتف أمي' : 'Mum' };
    const gran = { keys: newBoxKeyPair(), id: '', name: LONG_NAMES[tag][1] };
    const open: { close(): void }[] = [];
    const found: Record<string, Misfit[]> = {};
    /** A helper phone of `who`'s from its own /64, closed after the test. */
    const helperPhone = (tvKey: string, who: typeof mum, at: string): HelperPhone => {
      const phone = new HelperPhone(REMOTE_RELAY_ORIGIN, fromBase64Url(tvKey)!, who, `2001:db8:79b3:${at}::2`);
      open.push(phone);
      return phone;
    };
    /** Knocks until the door answers 202 (the listener sits a moment after the start), then the hellos: the TV's in its language. */
    const taken = async (phone: HelperPhone, door: string): Promise<number> => {
      await expect.poll(() => phone.knock(door), { message: 'the door answers 202', intervals: [500, 1000, 2000, 3000], timeout: 20_000 }).toBe(202);
      const hello = await phone.hello(tag, 10_000);
      expect(phone.tvHello).toEqual({ k: 'hello', v: 1, lang: tag });
      return hello;
    };
    /** The mark's lines, as read (the names isolated). */
    const lines = async (): Promise<string[]> => (await page.getByTestId('helper-mark-line').allTextContents()).map(stripIsolates);
    const line = (name: string): string => words['remote.helperConnected'].replace('{name}', name);
    /** The page's text as it is (`label`), with a screenshot. */
    const look = async (label: string, root?: string): Promise<void> => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(150);
      const list = await misfits(page, root);
      if (list.length > 0) found[label] = list;
      await page.screenshot({ path: `artifacts/screenshots/helper-mark-${tag}-${label}.png`, animations: 'disabled' });
    };
    /** The mark alone at both sizes by `html[data-large-text]` (CSS only, no list), then as it was. */
    const lookMark = async (name: string): Promise<void> => {
      const was = await page.evaluate(() => document.documentElement.getAttribute('data-large-text'));
      for (const large of [false, true]) {
        await page.evaluate((on) => {
          if (on) document.documentElement.setAttribute('data-large-text', 'on');
          else document.documentElement.removeAttribute('data-large-text');
        }, large);
        await look(`${name}-${large ? 'large' : 'normal'}`, '[data-testid=helper-mark]');
      }
      await page.evaluate((value) => {
        if (value === null) document.documentElement.removeAttribute('data-large-text');
        else document.documentElement.setAttribute('data-large-text', value);
      }, was);
    };
    /**
     * The mark's place: the top-end corner (the right in English, the left in Arabic) under the
     * header row (the live screen's buttons stay in sight), and nothing of the app over it.
     */
    const expectCorner = async (): Promise<void> => {
      const placed = await mark.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const first = element.firstElementChild!.getBoundingClientRect();
        const hit = document.elementFromPoint(first.left + first.width / 2, first.top + first.height / 2);
        const header = document.querySelector('.live__header, .settings__header');
        return { left: box.left, right: box.right, top: box.top, width: window.innerWidth, inMark: hit !== null && element.contains(hit), headerBottom: header === null ? 0 : header.getBoundingClientRect().bottom };
      });
      expect(placed.inMark).toBe(true);
      expect(placed.headerBottom).toBeGreaterThan(0);
      expect(placed.top).toBeGreaterThanOrEqual(placed.headerBottom);
      expect(placed.top).toBeLessThan(200);
      if (tag === 'ar') expect(placed.left).toBeLessThan(placed.width / 2);
      else expect(placed.right).toBeGreaterThan(placed.width / 2);
    };
    /** Row `i` of "Family helpers": its name, whether it says "Connected now". */
    const expectRow = async (i: number, name: string, connected: boolean): Promise<void> => {
      await expect(page.getByTestId(`helpers-row-${i}-name`)).toHaveText(name);
      await expect(page.getByTestId(`helpers-row-${i}`)).toHaveAttribute('data-connected', String(connected));
      const said = stripIsolates((await page.getByTestId(`helpers-row-${i}-line`).textContent()) ?? '');
      if (connected) expect(said.startsWith(`${words['helpers.connected']} · `)).toBe(true);
      else expect(said).not.toContain(words['helpers.connected']);
    };
    expect(gran.name.length).toBe(30);

    try {
      await withFront(async (front) => {
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));
        let tvKey = '';
        let door = '';

        await test.step('two phones kept through the QR\'s "Allow"; no mark while none is connected', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'remote');
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
          await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
          expect(rooms.opened()).toBe(1);
          const qr = await nodePhone((await screen.getAttribute('data-link'))!, tag);
          open.push(qr.relay);
          for (const who of [mum, gran]) {
            const asked = qr.relay.request({ k: 'trust', key: toBase64Url(who.keys.publicKey), name: who.name });
            await expectShown(page, 'phone-trust');
            await remote.press('OK');
            const outcome = await asked;
            expect(outcome).toMatchObject({ ok: true, answer: { k: 'trusted' } });
            ({ key: tvKey, door } = (outcome as { answer: { key: string; door: string } }).answer);
            await expectShown(page, '');
          }
          qr.relay.close();
          await expect(screen).toHaveAttribute('data-phone', 'left');
          await expect(mark).toHaveCount(0);
        });

        let mumPhone: HelperPhone | null = null;
        await test.step('a reload, then a knock: remote.js loads quietly and the mark names the helper in the top-end corner', async () => {
          await page.reload();
          const live = page.getByTestId('live');
          await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
          await settled(live, 15_000);
          const before = await remote.focusPath();
          mumPhone = helperPhone(tvKey, mum, block);
          const hello = await taken(mumPhone, door);
          expect(await mumPhone.next(10_000)).toEqual({ k: 'ack', re: hello });
          await expect(mark).toHaveAttribute('data-count', '1', { timeout: 10_000 });
          expect(await lines()).toEqual([line(mum.name)]);
          // No loading screen came for it: the focus is where it was.
          expect(await remote.focusPath()).toBe(before);
          await expect(page.getByTestId('helper-mark-root')).toHaveAttribute('role', 'status');
          await expectCorner();
        });

        let granPhone: HelperPhone | null = null;
        await test.step('a second helper: a second line, in the order they came; the longest name fits at both sizes', async () => {
          granPhone = helperPhone(tvKey, gran, block2);
          const hello = await taken(granPhone, door);
          expect(await granPhone.next(10_000)).toEqual({ k: 'ack', re: hello });
          await expect(mark).toHaveAttribute('data-count', '2', { timeout: 10_000 });
          expect(await lines()).toEqual([line(mum.name), line(gran.name)]);
          await expectCorner();
          await lookMark('two');
        });

        await test.step('Settings › "Family helpers": "Connected now" on both rows, the mark over the settings', async () => {
          await openSettings(remote, next);
          await toSettingsRow(remote, 'helpers');
          await remote.go('OK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-count', '2');
          // The newest first.
          await expectRow(0, gran.name, true);
          await expectRow(1, mum.name, true);
          await expectCorner();
          await look('rows-normal');
        });

        await test.step('removing Mum ends her line and her session; Gran\'s stays; Mum\'s next knock is refused', async () => {
          await remote.go('DOWN', 'helpers/rows/1');
          await remote.go('OK', 'helper-remove/actions/0');
          await remote.press('OK');
          await expect(helpers).toHaveAttribute('data-count', '1');
          await expect(settingsScreen).toHaveAttribute('data-pending', '0');
          expect(await mumPhone!.next(10_000)).toEqual({ k: 'bye' });
          await until('the TV out of the room', () => !mumPhone!.tvThere, 10_000);
          await expect(mark).toHaveAttribute('data-count', '1');
          expect(await lines()).toEqual([line(gran.name)]);
          await expectRow(0, gran.name, true);
          // Gran keeps the door open: the knock is taken, the hello refused, and the TV leaves.
          const again = helperPhone(tvKey, mum, block);
          const hello = await taken(again, door);
          expect(await again.next(10_000)).toEqual({ k: 'ack', re: hello, why: 'refused' });
          await until('the TV out of the refused room', () => !again.tvThere, 10_000);
          expect(await lines()).toEqual([line(gran.name)]);
        });

        await test.step('"Larger text" on: the row that says "Connected now" again', async () => {
          await remote.go('BACK', settingsRow('helpers'));
          // (Appearance's "Larger text", its one place since step 96d.)
          await fromSettingsRow(remote, 'helpers', 'appearance');
          await remote.go('OK', 'appearance/rows/0');
          await remote.go('DOWN', 'appearance/rows/1');
          await remote.press('OK');
          await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
          await remote.go('BACK', settingsRow('appearance'));
          await fromSettingsRow(remote, 'appearance', 'helpers');
          await remote.go('OK', 'helpers/rows/0');
          await expectRow(0, gran.name, true);
          await look('rows-large');
        });

        await test.step('Gran says bye: her line goes, the mark with it, and her row says "Connected now" no more', async () => {
          granPhone!.bye();
          await expect(mark).toHaveCount(0, { timeout: 10_000 });
          await expectRow(0, gran.name, false);
          await expect(page.getByTestId('helper-mark-root')).toBeEmpty();
        });
      });
    } finally {
      for (const one of open) one.close();
    }
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}

/** The phone page's widths for the helper's page (step 79c2): a Pixel 7's, and a small phone's. */
const PHONE_WIDTHS = [412, 320] as const;

/**
 * The phone page as it shows: no text out of its box and no button, field or link under 48 px, at
 * each of `PHONE_WIDTHS` (then back), with a shot of each. What doesn't fit goes in `found`.
 */
async function phoneFits(phone: Page, name: string, found: Record<string, unknown>): Promise<void> {
  const size = phone.viewportSize()!;
  for (const width of PHONE_WIDTHS) {
    await phone.setViewportSize({ width, height: size.height });
    await phone.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(phone);
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await phone
      .getByTestId('remote')
      .locator('button, input, a')
      .evaluateAll((elements) =>
        elements.flatMap((element) => {
          const box = element.getBoundingClientRect();
          if ((box.width === 0 && box.height === 0) || (box.width >= 47.5 && box.height >= 47.5)) return [];
          return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}x${Math.round(box.height)}`];
        }),
      );
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
    await phone.screenshot({ path: `artifacts/screenshots/${name}-${width}.png`, fullPage: true });
  }
  await phone.setViewportSize(size);
}

/**
 * The helper's page's requests to the relay (step 79c2): the room's open and the knock go out with
 * `address` as Cloudflare's caller, off the browsers' 127.0.0.1, unless the test holds an answer
 * for an open (a status, or `abort` for no answer at all). Counts what reached the relay.
 */
async function routeHelperPage(phone: Page, address: string): Promise<{ held: Array<number | 'abort'>; opened: () => number; knocked: () => number }> {
  const held: Array<number | 'abort'> = [];
  let opened = 0;
  let knocked = 0;
  await phone.route(`${REMOTE_RELAY_ORIGIN}/v1/**`, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    if (/^\/v1\/doors\/[A-Za-z0-9_-]+\/knock$/.test(new URL(request.url()).pathname)) {
      knocked += 1;
    } else {
      const answer = held.shift();
      if (answer === 'abort') return route.abort();
      if (answer !== undefined) return route.fulfill({ status: answer, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
      opened += 1;
    }
    return route.continue({ headers: { ...request.headers(), 'cf-connecting-ip': address } });
  });
  return { held, opened: () => opened, knocked: () => knocked };
}

/**
 * Step 79c2, the helper's page `/h`: a Node phone kept first ("Gran", so the TV's door stays open
 * once this phone is removed), then a Pixel 7 page kept through a new code's QR, which follows the
 * done note's link to `/h`. There, the TV by its platform's name; the head's title and description
 * (`?lang=` over the browser's language), and the other language from the header; Connect (the
 * room's open and the knock from the page's own address) → connected, with the TV's mark naming the
 * phone; a new fragment that loads nothing again; Disconnect → the list, the mark gone; Rename (a
 * blank name refused, then saved; Save and Cancel on one line); Forget's question and
 * Cancel; the open's 429 (`limited`) and no answer (`unreachable`); the TV removing this phone →
 * `removed`; Lablo closed on the TV → `closed`; Forget → the empty list. Three connects reach the
 * relay (with the QR's join, four phone joins from 127.0.0.1). Text-fit at 412 and 320 px.
 */
for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the helper's page (step 79c2): this phone's TVs on /h, Connect and Disconnect, Rename, each end, Forget (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * n + SEED).toString(16);
    const rooms = await routeRooms(page, `2001:db8:79c2:${block}::1`);
    const screen: Locator = page.getByTestId('remote');
    const helpers = page.getByTestId('helpers');
    const mark = page.getByTestId('helper-mark');
    const name = tag === 'ar' ? 'هاتف ليلى' : "Layla's phone";
    const renamed = tag === 'ar' ? 'تلفاز الصالة' : 'Living room TV';
    const say = (key: PhoneKey, values?: Readonly<Record<string, string | number>>): string => phoneSay(tag, key, values);
    const platform = say('helper.tvs.tizen');
    const found: Record<string, unknown> = {};
    const open: { close(): void }[] = [];
    const context = await browser.newContext({ ...devices['Pixel 7'], locale });

    try {
      await withFront(async (front) => {
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(front.origin)}`));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        const relay = await routeHelperPage(phone, `2001:db8:79c2:${block}::3`);
        const view = phone.getByTestId('remote');
        const title = phone.locator('h1');

        await test.step('Gran kept from a phone in Node; a new code; this phone kept through its page, and the done note\'s link', async () => {
          const qr = await nodePhone((await screen.getAttribute('data-link'))!, tag);
          open.push(qr.relay);
          const asked = qr.relay.request({ k: 'trust', key: toBase64Url(newBoxKeyPair().publicKey), name: 'Gran' });
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          expect(await asked).toMatchObject({ ok: true, answer: { k: 'trusted' } });
          await expectShown(page, '');
          qr.relay.close();
          await expect(screen).toHaveAttribute('data-phone', 'left');
          const first = await screen.getAttribute('data-link');
          await remote.go(next, 'phone-remote/actions/1');
          await remote.press('OK');
          await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
          await expect(screen).not.toHaveAttribute('data-link', first!);
          await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
          expect(rooms.opened()).toBe(2);

          await phone.goto((await screen.getAttribute('data-link'))!);
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(name);
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          await expect(phone.getByTestId('helper')).toHaveAttribute('data-step', 'done');
          await expectShown(page, '');
          await expect(phone.getByTestId('helper-tvs')).toHaveText(say('remote.helperTvs'));
          await phoneFits(phone, `helper-page-${tag}-done`, found);
        });

        await test.step('/h from the link: the TV by its platform\'s name, kept today; the remote\'s session ended', async () => {
          await phone.getByTestId('helper-tvs').click();
          await expect(phone).toHaveURL(new RegExp(`/h\\?lang=${tag}$`));
          await expect(view).toHaveAttribute('data-view', 'tvs', { timeout: 10_000 });
          await expect(title).toHaveText(say('helper.tvs.title'));
          await expect(phone.getByTestId('tv')).toHaveCount(1);
          await expect(phone.getByTestId('tv-name')).toHaveText(platform);
          expect(stripIsolates((await phone.getByTestId('tv-added').textContent()) ?? '')).toContain(String(new Date().getFullYear()));
          await expect(screen).toHaveAttribute('data-phone', 'left');
          // The browser says the page can go on the home screen (step 96x): the button under the TVs, gone once it asked.
          await phone.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: () => Promise.resolve() })));
          await expect(phone.getByTestId('install')).toHaveText(say('install.add'));
          await phoneFits(phone, `helper-page-${tag}-install`, found);
          await phone.getByTestId('install').click();
          await expect(phone.getByTestId('install')).toHaveCount(0);
          await expect(title).toBeFocused();
          expect(await phone.title()).toBe(say('helper.meta.title'));
          // The page's own head, as a link's preview reads it: `?lang=` before the browser's language.
          const head = await phone.request.get(new URL(`/h?lang=${tag}`, phone.url()).href, { headers: { 'Accept-Language': tag === 'ar' ? 'en' : 'ar' } });
          expect(await head.text()).toContain(`<title>${say('helper.meta.title')}</title>`);
          expect(await head.text()).toContain(`content="${say('helper.meta.description')}"`);
          // The other language from the header: the words and the tab's title follow it (the head's title is the first language's), then back.
          const other = tag === 'ar' ? 'en' : 'ar';
          await phone.getByTestId(`lang-${other}`).click();
          await expect(title).toHaveText(phoneSay(other, 'helper.tvs.title'));
          await expect(phone).toHaveTitle(phoneSay(other, 'helper.meta.title'));
          await phone.getByTestId(`lang-${tag}`).click();
          await expect(phone).toHaveTitle(say('helper.meta.title'));
          await expect(phone).toHaveURL(new RegExp(`/h\\?lang=${tag}$`));
          await phoneFits(phone, `helper-page-${tag}-list`, found);
        });

        await test.step("Connect: the room's open and one knock from the page's address; connected, and the TV's mark names this phone; Disconnect: the list, the mark gone", async () => {
          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 20_000 });
          await expect(title).toHaveText(say('helper.tvs.connectedTitle', { name: platform }));
          await expect(phone.getByTestId('status')).toHaveAttribute('data-link', 'up');
          await expect(phone.getByTestId('sas')).toHaveCount(0);
          // A helper's three tabs (steps 79d2, 79d3), never /r's pad or search.
          await expect(phone.getByTestId('tabs').getByRole('tab')).toHaveCount(3);
          await expect(phone.getByTestId('tab-pad')).toHaveCount(0);
          await expect(phone.getByTestId('tab-search')).toHaveCount(0);
          expect({ opened: relay.opened(), knocked: relay.knocked() }).toEqual({ opened: 1, knocked: 1 });
          await expect(mark).toHaveAttribute('data-count', '1', { timeout: 10_000 });
          expect((await page.getByTestId('helper-mark-line').allTextContents()).map(stripIsolates)).toEqual([words['remote.helperConnected'].replace('{name}', name)]);
          await phoneFits(phone, `helper-page-${tag}-connected`, found);
          // A new fragment on /h loads nothing again (on /r it is a new QR's room): the connect stays, and this mark to the end.
          await phone.evaluate(() => {
            (window as { kept?: boolean }).kept = true;
            window.location.hash = 'x';
          });
          await phone.getByTestId('tv-disconnect').click({ timeout: 10_000 });
          await expect(view).toHaveAttribute('data-view', 'tvs');
          await expect(mark).toHaveCount(0, { timeout: 10_000 });
        });

        await test.step('Rename: a blank name refused, a new one saved and listed; Forget asks, and Cancel keeps the TV', async () => {
          await phone.getByTestId('tv-rename').click();
          const field = phone.getByTestId('tv-name-input');
          await expect(field).toHaveValue(platform);
          await expect(field).toBeFocused();
          // Save and Cancel share a line: an end's rule for the way under its button stays out of a pair.
          const [save, cancel] = await Promise.all([phone.getByTestId('tv-save').boundingBox(), phone.getByTestId('tv-cancel').boundingBox()]);
          expect(cancel!.y).toBeCloseTo(save!.y, 0);
          await phoneFits(phone, `helper-page-${tag}-rename`, found);
          await field.fill('   ');
          await phone.getByTestId('tv-save').click();
          await expect(phone.getByTestId('tv-name-hint')).toHaveText(say('helper.tvs.nameError'));
          await expect(field).toHaveAttribute('aria-invalid', 'true');
          await field.fill(renamed);
          await phone.getByTestId('tv-save').click();
          await expect(phone.getByTestId('tv-form')).toHaveCount(0);
          await expect(phone.getByTestId('tv-name')).toHaveText(renamed);
          await expect(phone.getByTestId('tv-rename')).toBeFocused();
          expect(await keptTvs(phone)).toEqual([expect.objectContaining({ name: renamed })]);

          await phone.getByTestId('tv-forget').click();
          await expect(phone.getByTestId('tv-form')).toHaveAttribute('data-form', 'forget');
          await expect(phone.getByTestId('tv-form')).toContainText(say('helper.tvs.forgetTitle', { name: renamed }));
          await expect(phone.getByTestId('tv-cancel')).toBeFocused();
          await phoneFits(phone, `helper-page-${tag}-forget`, found);
          await phone.getByTestId('tv-cancel').click();
          await expect(phone.getByTestId('tv-form')).toHaveCount(0);
          await expect(phone.getByTestId('tv-forget')).toBeFocused();
        });

        await test.step('the room\'s open answered 429 (limited), then not at all (unreachable): Try again, Back to your TVs', async () => {
          relay.held.push(429, 'abort');
          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'helperEnded');
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'limited');
          await expect(phone.getByTestId('status')).toHaveText(say('helper.tvs.limited'));
          await expect(title).toHaveText(say('helper.tvs.failedTitle', { name: renamed }));
          await phoneFits(phone, `helper-page-${tag}-limited`, found);
          await phone.getByTestId('tv-again').click();
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'unreachable');
          await expect(phone.getByTestId('status')).toHaveText(say('helper.tvs.unreachable'));
          await phone.getByTestId('tv-back').click();
          await expect(view).toHaveAttribute('data-view', 'tvs');
          expect({ opened: relay.opened(), knocked: relay.knocked() }).toEqual({ opened: 1, knocked: 1 });
        });

        await test.step('the TV removes this phone (Gran keeps its door open): Connect → removed, with Forget this TV', async () => {
          await remote.go('BACK', settingsRow('remote'));
          // The phones taken on the remote screen: "Family helpers"' tip once it closed (step 96i3).
          await answerTip(page, HELPER_TIP, () => remote.press('BACK'));
          await remote.expectFocus(settingsRow('remote'));
          await fromSettingsRow(remote, 'remote', 'helpers');
          await remote.go('OK', 'helpers/rows/0');
          await expect(helpers).toHaveAttribute('data-count', '2');
          // The newest first: this phone, then Gran.
          await expect(page.getByTestId('helpers-row-0-name')).toHaveText(name);
          await remote.go('OK', 'helper-remove/actions/0');
          await remote.press('OK');
          await expect(helpers).toHaveAttribute('data-count', '1');
          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'helperEnded', { timeout: 20_000 });
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'removed');
          await expect(phone.getByTestId('status')).toHaveText(say('helper.tvs.removed'));
          await expect(phone.getByTestId('tv-forget-this')).toHaveText(say('helper.tvs.forgetThis'));
          await phoneFits(phone, `helper-page-${tag}-removed`, found);
          await phone.getByTestId('tv-back').click();
          await expect(view).toHaveAttribute('data-view', 'tvs');
        });

        await test.step('Lablo closed on the TV: Connect → closed', async () => {
          const door = ((await keptTvs(phone))[0] as { door: string }).door;
          await page.close();
          // The relay hears the TV's socket close: its door answers 404 before the page knocks.
          const knock = (): Promise<number> =>
            fetch(`${REMOTE_RELAY_ORIGIN}/v1/doors/${door}/knock`, {
              method: 'POST',
              body: JSON.stringify({ room: 'A'.repeat(22) }),
              headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'cf-connecting-ip': `2001:db8:79c2:${block}::4` },
            }).then((answer) => answer.status);
          await expect.poll(knock, { message: 'the door closed', intervals: [250, 500, 1000], timeout: 15_000 }).toBe(404);
          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'helperEnded', { timeout: 20_000 });
          await expect(phone.getByTestId('status')).toHaveAttribute('data-why', 'closed');
          await expect(phone.getByTestId('status')).toHaveText(say('helper.tvs.closed'));
          await phoneFits(phone, `helper-page-${tag}-closed`, found);
          await phone.getByTestId('tv-back').click();
          await expect(view).toHaveAttribute('data-view', 'tvs');
          expect({ opened: relay.opened(), knocked: relay.knocked() }).toEqual({ opened: 3, knocked: 3 });
        });

        await test.step('Forget: the question, then the empty list, and nothing kept', async () => {
          await phone.getByTestId('tv-forget').click();
          await phone.getByTestId('tv-forget-confirm').click();
          await expect(phone.getByTestId('tvs-empty')).toHaveText(say('helper.tvs.empty'));
          await expect(phone.getByTestId('tv')).toHaveCount(0);
          await expect(title).toBeFocused();
          expect(await keptTvs(phone)).toEqual([]);
          expect(await phone.evaluate(() => (window as { kept?: boolean }).kept)).toBe(true);
          await phoneFits(phone, `helper-page-${tag}-empty`, found);
        });
        // The browser's own lines for the answers this test makes fail (the 429, the abort, the closed door's 404) aside.
        expect(phoneErrors.filter((error) => !error.startsWith('console: Failed to load resource'))).toEqual([]);
      });
    } finally {
      for (const one of open) one.close();
      await context.close();
    }
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}

const PIN = '2468';
const ADULT_GROUP = catalog.liveCategories.find((c) => c.id === catalog.live.find((ch) => ch.adult)!.categoryId)!.name;

/**
 * Step 79d1, the helper's lineup: Gran kept from a phone in Node, then a Pixel 7 page kept through a
 * new code's QR; then a PIN set on the TV (written to its profile, the app started again: with a
 * PIN, "Allow" asks it first). On `/h`, Connect opens the TV's lineup on the card: home, the
 * source's groups without the locked 18+ one, a group's channels as rows that play nothing, each
 * with its Edit. The TV unlocked with its PIN on its rail: the helper's groups still lack it. From
 * the phone, "Radio Test" hidden and a new list made from the picker with a channel in it: the
 * TV's rail shows both. Gran from Node: its key, text (step 79e3), play and search refused, its
 * lineup without the locked group, which it can't open or hide (`missing`; the hide from 79e3).
 * Four phone joins a locale (the two QR joins, the page's connect, Gran's). Text-fit at 412 and
 * 320 px.
 */
for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the helper's lineup (step 79d1): the TV's lineup on /h, read as locked while the TV is unlocked; edits on the TV's rail; a helper's play refused (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const ar = tag === 'ar';
    const next = ar ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * n + SEED).toString(16);
    const rooms = await routeRooms(page, `2001:db8:79d1:${block}::1`);
    const screen: Locator = page.getByTestId('remote');
    const name = ar ? 'هاتف ليلى' : "Layla's phone";
    const listName = ar ? 'سهرة' : 'Evening';
    const say = (key: PhoneKey, values?: Readonly<Record<string, string | number>>): string => phoneSay(tag, key, values);
    const gran = { keys: newBoxKeyPair(), id: '', name: 'Gran' };
    const found: Record<string, unknown> = {};
    const open: { close(): void }[] = [];
    const context = await browser.newContext({ ...devices['Pixel 7'], locale });

    try {
      await withFront(async (front) => {
        const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await routeHelperPage(phone, `2001:db8:79d1:${block}::3`);
        const view = phone.getByTestId('remote');
        const lineup = phone.getByTestId('lineup');
        const rows = phone.getByTestId('lineup-row');
        const shelf = (scope: string): Locator => phone.locator(`[data-testid="lineup-shelf"][data-scope="${scope}"]`);
        const acts = phone.getByTestId('lineup-acts');
        /** Row `i`'s Edit, then its action `act`. */
        const act = async (i: number, which: string): Promise<void> => {
          await phone.getByTestId('lineup-edit').nth(i).click();
          await acts.locator(`[data-act="${which}"]`).click();
        };
        /** Each row as the phone shows it: its element, its number (channels), its name, its meta line. */
        const listed = (): Promise<string[][]> =>
          rows.evaluateAll((all) =>
            all.map((row) => [
              row.tagName.toLowerCase(),
              row.querySelector('[data-testid="lineup-num"]')?.textContent ?? '',
              row.querySelector('.phone__hit-name')!.textContent ?? '',
              row.querySelector('.phone__hit-meta')?.textContent ?? '',
            ]),
          );
        const count = (k: number): string => say('remote.lineupCount', { n: k });
        const groups = LINEUP_GROUPS.map(([group, k]) => ['button', '', group, count(k)]);
        let tvKey = '';
        let door = '';

        await test.step('Gran kept from a phone in Node; a new code; this phone kept through its page; a PIN set, the app started again; /h, Connect: the lineup\'s home', async () => {
          const qr = await nodePhone((await screen.getAttribute('data-link'))!, tag);
          open.push(qr.relay);
          const asked = qr.relay.request({ k: 'trust', key: toBase64Url(gran.keys.publicKey), name: gran.name });
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          const outcome = await asked;
          expect(outcome).toMatchObject({ ok: true, answer: { k: 'trusted' } });
          ({ key: tvKey, door } = (outcome as { answer: { key: string; door: string } }).answer);
          await expectShown(page, '');
          qr.relay.close();
          await expect(screen).toHaveAttribute('data-phone', 'left');
          const first = await screen.getAttribute('data-link');
          await remote.go(next, 'phone-remote/actions/1');
          await remote.press('OK');
          await expect(screen).not.toHaveAttribute('data-link', first!, { timeout: 15_000 });
          await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
          expect(rooms.opened()).toBe(2);

          await phone.goto((await screen.getAttribute('data-link'))!);
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(name);
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          await expect(phone.getByTestId('helper')).toHaveAttribute('data-step', 'done');
          await expectShown(page, '');
          await phone.getByTestId('helper-tvs').click();
          await expect(view).toHaveAttribute('data-view', 'tvs', { timeout: 10_000 });
          // The PIN after the "Allow"s (with one, "Allow" asks it first); the start listens for the helpers again.
          await restartWith(page, { parental: pinFields(PIN) }, `/?${query}`);
          await settled(page.getByTestId('live'));
          await remote.expectFocus('live/channels/0');

          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 20_000 });
          await expect(lineup).toHaveAttribute('data-view', 'home');
          await expect(shelf('lists').getByTestId('lineup-line')).toHaveText(say('remote.lineupNoLists'));
          expect(await listed()).toEqual([['button', '', new URL(`http://${host}`).hostname, '']]);
          // The lineup sits between the link's line and Disconnect, under its tab (step 79d2), chosen at a connect.
          await expect(phone.getByTestId('tab-lineup')).toHaveAttribute('aria-selected', 'true');
          const [line, panel, disconnect] = await Promise.all([phone.getByTestId('status').boundingBox(), lineup.boundingBox(), phone.getByTestId('tv-disconnect').boundingBox()]);
          expect(line!.y).toBeLessThan(panel!.y);
          expect(panel!.y + panel!.height).toBeLessThanOrEqual(disconnect!.y);
          await phoneFits(phone, `helper-lineup-${tag}-home`, found);
        });

        await test.step("the source's groups without the locked one; a group's channels play nothing and keep their Edit", async () => {
          await shelf('sources').getByTestId('lineup-row').click();
          await expect(lineup).toHaveAttribute('data-view', 'groups');
          await expect(rows).toHaveCount(LINEUP_GROUPS.length);
          expect(await listed()).toEqual(groups);
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(lineup).toHaveAttribute('data-view', 'group');
          await expect(rows).toHaveCount(LINEUP_NEWS.length);
          expect(await listed()).toEqual(LINEUP_NEWS.map(([num, channel]) => ['div', num, channel, '']));
          await expect(phone.getByTestId('lineup-edit')).toHaveCount(LINEUP_NEWS.length);
          // A tap on a channel's row plays nothing on the TV.
          await rows.nth(0).click();
          await phoneFits(phone, `helper-lineup-${tag}-group`, found);
          await expect(page.getByTestId('player-name')).toHaveCount(0);
          await remote.expectFocus('live/channels/0');
        });

        await test.step('the TV unlocked with its PIN on its rail: the helper\'s groups still lack the locked one', async () => {
          await toLastEntry(remote, ar, LINEUP_GROUPS.length + 2);
          await remote.go('OK', 'pin/pad/0');
          await typePin(remote, PIN);
          await expect.poll(() => chips(page)).toContain(`open ${ADULT_GROUP}`);
          await phone.getByTestId('lineup-back').click();
          await expect(lineup).toHaveAttribute('data-view', 'groups');
          await expect(rows).toHaveCount(LINEUP_GROUPS.length);
          expect(await listed()).toEqual(groups);
          expect(await phone.getByTestId('lineup').textContent()).not.toContain(ADULT_GROUP);
        });

        await test.step('"Radio Test" hidden and a list made with a channel from the phone: the TV\'s rail shows both', async () => {
          await act(4, 'hide');
          await expect(acts).toHaveCount(0);
          await expect.poll(async () => (await listed())[4]).toEqual(['button', '', 'Radio Test', `${count(1)} · ${say('remote.mark.hidden')}`]);
          await rows.filter({ hasText: 'Test News' }).click();
          await expect(lineup).toHaveAttribute('data-view', 'group');
          await act(1, 'pick');
          await phone.getByTestId('lineup-pick-new').click();
          await phone.getByTestId('lineup-input').fill(listName);
          await phone.getByTestId('lineup-save').click();
          await expect(acts).toHaveCount(0);
          await expect.poll(async () => (await listed())[1]).toEqual(['div', LINEUP_NEWS[1][0], LINEUP_NEWS[1][1], say('remote.mark.fav')]);
          await expect(phone.getByTestId('lineup-edit-note')).toHaveCount(0);
          await phoneFits(phone, `helper-lineup-${tag}-picked`, found);
          await expect.poll(() => chips(page), { timeout: 15_000 }).toContain(listName);
          expect(await chips(page)).not.toContain('Radio Test');
          await page.screenshot({ path: `artifacts/screenshots/helper-lineup-${tag}-tv.png`, animations: 'disabled' });
        });

        await test.step('Gran from Node: its key, text, play and search refused; its lineup without the locked group, which it can neither open nor hide', async () => {
          const helper = new HelperPhone(REMOTE_RELAY_ORIGIN, fromBase64Url(tvKey)!, gran, `2001:db8:79d1:${block}::2`);
          open.push(helper);
          await expect.poll(() => helper.knock(door), { message: 'the door answers 202', intervals: [500, 1000, 2000], timeout: 20_000 }).toBe(202);
          const hello = await helper.hello(tag, 10_000);
          expect(await helper.next(10_000)).toEqual({ k: 'ack', re: hello });
          const ask = async (body: Record<string, unknown>): Promise<unknown> => {
            const asked = helper.send(body);
            const answer = await helper.next(10_000);
            expect(answer).toMatchObject({ re: asked });
            return answer;
          };
          const refused = (body: Record<string, unknown>): Promise<unknown> => ask(body).then((answer) => expect(answer).toMatchObject({ k: 'ack', why: 'refused' }));
          await refused({ k: 'key', key: 'DOWN' });
          await refused({ k: 'search', query: 'Test', from: 0 });
          // A text too (step 79e3): nothing a helper sends drives what the TV shows.
          await refused({ k: 'text', f: 1, text: 'Test', done: false });
          const sources = (await ask({ k: 'lineup', of: { t: 'sources' }, from: 0 })) as { rows: Array<{ src: string }> };
          const src = sources.rows[0]!.src;
          const read = (await ask({ k: 'lineup', of: { t: 'groups', src }, from: 0 })) as { k: string; rows: Array<{ name: string; hidden?: boolean }> };
          expect(read.k).toBe('lineup');
          expect(read.rows.map((row) => [row.name, row.hidden === true])).toEqual(LINEUP_GROUPS.map(([group]) => [group, group === 'Radio Test']));
          expect(await ask({ k: 'lineup', of: { t: 'group', src, name: ADULT_GROUP }, from: 0 })).toMatchObject({ k: 'ack', why: 'missing' });
          // Nor can it change that group while the TV is unlocked (step 79e3): the PIN stays on the TV.
          expect(await ask({ k: 'edit', edit: { kind: 'group', change: { op: 'hide', group: { src, name: ADULT_GROUP } } } })).toMatchObject({ k: 'ack', why: 'missing' });
          const news = (await ask({ k: 'lineup', of: { t: 'group', src, name: 'Test News' }, from: 0 })) as { rows: Array<{ key: string; name: string }> };
          expect(news.rows.map((row) => row.name)).toEqual(LINEUP_NEWS.map(([, channel]) => channel));
          await refused({ k: 'play', key: news.rows[0]!.key });
          await expect(page.getByTestId('player-name')).toHaveCount(0);
          helper.bye();
        });
        expect(phoneErrors).toEqual([]);
      });
    } finally {
      for (const one of open) one.close();
      await context.close();
    }
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}

/**
 * Step 79e3, the approval's guards no earlier e2e reached: on a TV with a parental PIN, a phone's
 * `trust` asks the question; "Allow" opens the PIN pad, whose BACK refuses the phone; asked again,
 * "Allow" and the PIN keep it. A third `trust` left to the question's end (main's clock moved past
 * its two minutes; the relay worker keeps real time) is refused. English only: no new words.
 */
test('the approval\'s PIN (step 79e3): "Allow" on a TV with a PIN asks it first; the pad\'s BACK refuses the phone, the PIN keeps it; the question\'s end refuses it', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const rooms = await routeRooms(page, `2001:db8:79e3:${(0x100 + SEED).toString(16)}::1`);
  const screen: Locator = page.getByTestId('remote');
  const pad = page.getByTestId('pin');
  const open: { close(): void }[] = [];
  const refused = { ok: true, answer: { k: 'ack', re: expect.any(Number), why: 'refused' } };
  await page.clock.install();

  try {
    await withFront(async (front) => {
      const query = `locale=en-US&api=${encodeURIComponent(front.origin)}`;
      await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
      await restartWith(page, { parental: pinFields(PIN) }, `/?${query}`);
      await settled(page.getByTestId('live'));
      await openSettings(remote, 'RIGHT');
      await toSettingsRow(remote, 'remote');
      await remote.press('OK');
      await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
      expect(rooms.opened()).toBe(1);
      const phone = await nodePhone((await screen.getAttribute('data-link'))!, 'en');
      open.push(phone.relay);
      await expect(screen).toHaveAttribute('data-view', 'paired');
      const ask = (name: string): Promise<PhoneOutcome> => phone.relay.request({ k: 'trust', key: helperKey(), name });

      await test.step('"Allow" opens the PIN pad; its BACK refuses the phone', async () => {
        const asked = ask('Mum');
        await expectShown(page, 'phone-trust');
        await remote.go('OK', 'pin/pad/0');
        await expect(pad).toHaveCount(1);
        await remote.press('BACK');
        expect(await asked).toEqual(refused);
        await expect(pad).toHaveCount(0);
        await expectShown(page, '');
      });

      await test.step('asked again: "Allow" and the PIN keep the phone', async () => {
        const asked = ask('Mum');
        await expectShown(page, 'phone-trust');
        await remote.go('OK', 'pin/pad/0');
        await typePin(remote, PIN);
        expect(await asked).toMatchObject({ ok: true, answer: { k: 'trusted' } });
        await expect(pad).toHaveCount(0);
        await expectShown(page, '');
      });

      await test.step('a question left to its end refuses the phone', async () => {
        const asked = ask('Gran');
        await expectShown(page, 'phone-trust');
        await page.clock.fastForward(RELAY_TRUST_ASK_MS + 1_000);
        expect(await asked).toEqual(refused);
        await expectShown(page, '');
      });
    });
  } finally {
    for (const one of open) one.close();
  }
  expect(errors).toEqual([]);
});

/** The player's options as the TV's profile keeps them (Settings › Player's own; null: all at their defaults). */
function playerOptions(page: Page): Promise<unknown> {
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
            resolve((req.result as { doc?: { player?: { options?: unknown } } } | undefined)?.doc?.player?.options ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/**
 * Step 79d2, the helper's settings: a Pixel 7 page kept through the TV's QR, then the app started
 * again. On `/h`, Connect opens on the Channels tab; Settings reads the TV's six. "Larger text" on
 * and the captions in yellow from the phone: the TV's `<html data-large-text>`, and its profile
 * keeps both (the caption overlay draws only with a subtitle cue, which these streams lack). A
 * channel played on the TV, then the TV's language switched from the phone and back while it plays:
 * `<html lang>`, the player and the helper's mark follow it, and the player stays open on the same
 * stream (its session and its `<video>` kept). Two phone joins a locale (the QR's, the connect's).
 * Text-fit at 412 and 320 px.
 */
for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the helper's settings (step 79d2): the TV's six on /h's Settings tab; larger text and a caption colour on the TV; its language switched both ways while a channel plays (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const ar = tag === 'ar';
    const other = ar ? 'en' : 'ar';
    const next = ar ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * n + SEED).toString(16);
    await routeRooms(page, `2001:db8:79d2:${block}::1`);
    const screen: Locator = page.getByTestId('remote');
    const name = ar ? 'هاتف ليلى' : "Layla's phone";
    const found: Record<string, unknown> = {};
    const context = await browser.newContext({ ...devices['Pixel 7'], locale });

    try {
      await withFront(async (front) => {
        const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await routeHelperPage(phone, `2001:db8:79d2:${block}::3`);
        const view = phone.getByTestId('remote');
        const panel = phone.getByTestId('panel-settings');
        /** The pressed choice of each setting, in the panel's order. */
        const pressed = (): Promise<Array<string | null>> => panel.locator('[aria-pressed="true"]').evaluateAll((all) => all.map((button) => button.getAttribute('data-testid')));
        const html = page.locator('html');
        const player = page.getByTestId('player');

        await test.step('this phone kept through the QR; the app started again; /h, Connect: the Channels tab, then Settings reads the TV', async () => {
          await phone.goto((await screen.getAttribute('data-link'))!);
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(name);
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          await expect(phone.getByTestId('helper')).toHaveAttribute('data-step', 'done');
          await expectShown(page, '');
          await phone.getByTestId('helper-tvs').click();
          await expect(view).toHaveAttribute('data-view', 'tvs', { timeout: 10_000 });
          await restartWith(page, {}, `/?${query}`);
          await settled(page.getByTestId('live'));
          await remote.expectFocus('live/channels/0');

          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 20_000 });
          await expect(phone.getByTestId('tab-lineup')).toHaveAttribute('aria-selected', 'true');
          await expect(phone.getByTestId('lineup')).toHaveAttribute('data-view', 'home');
          await expect(phone.getByTestId('tab-settings')).toHaveText(phoneSay(tag, 'helper.tabSettings'));
          await phone.getByTestId('tab-settings').click();
          await expect(phone.getByTestId('tab-settings')).toHaveAttribute('aria-selected', 'true');
          await expect(phone.getByTestId('lineup')).toHaveCount(0);
          await expect(phone.getByTestId('pref-lang-en')).toBeVisible();
          expect(await pressed()).toEqual([`pref-lang-${tag}`, 'pref-large-off', 'pref-subs-off', 'pref-size-m', 'pref-bg-dark', 'pref-color-white']);
          await expect(panel).toHaveAttribute('aria-busy', 'false');
          await expect(phone.getByTestId('prefs-note')).toHaveCount(0);
          await phoneFits(phone, `helper-prefs-${tag}`, found);
        });

        await test.step('"Larger text" on and the captions in yellow from the phone: the TV shows the larger text and keeps both', async () => {
          await expect(html).not.toHaveAttribute('data-large-text', 'on');
          await phone.getByTestId('pref-large-on').click();
          await expect(html).toHaveAttribute('data-large-text', 'on');
          await expect(phone.getByTestId('pref-large-on')).toHaveAttribute('aria-pressed', 'true');
          await expect(panel).toHaveAttribute('aria-busy', 'false');
          await phone.getByTestId('pref-color-yellow').click();
          await expect(phone.getByTestId('pref-color-yellow')).toHaveAttribute('aria-pressed', 'true');
          await expect(panel).toHaveAttribute('aria-busy', 'false');
          expect(await pressed()).toEqual([`pref-lang-${tag}`, 'pref-large-on', 'pref-subs-off', 'pref-size-m', 'pref-bg-dark', 'pref-color-yellow']);
          await expect.poll(() => playerOptions(page)).toMatchObject({ largeText: 'on', captionColor: 'yellow' });
          await remote.expectFocus('live/channels/0');
          await page.screenshot({ path: `artifacts/screenshots/helper-prefs-${tag}-large-tv.png`, animations: 'disabled' });
        });

        await test.step("a channel playing on the TV, its language switched from the phone and back: <html lang> and the player follow, the stream plays on", async () => {
          await remote.press('OK');
          await expect(page.getByTestId('player-name')).not.toHaveText('', { timeout: 15_000 });
          const channel = await page.getByTestId('player-name').textContent();
          const session = await player.getAttribute('data-session');
          await page.locator('video').first().evaluate((video) => video.setAttribute('data-kept', 'yes'));
          for (const lang of [other, tag]) {
            await phone.getByTestId(`pref-lang-${lang}`).click();
            // The TV's region stays (`ar-US` from en-US).
            await expect(html).toHaveAttribute('lang', new RegExp(`^${lang}-`));
            await expect(html).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
            await expect(phone.getByTestId(`pref-lang-${lang}`)).toHaveAttribute('aria-pressed', 'true');
            await expect(panel).toHaveAttribute('aria-busy', 'false');
            await expect(player).toHaveAttribute('data-language', lang);
            await expect(page.getByTestId('player-name')).toHaveText(channel!);
            expect(await player.getAttribute('data-session'), lang).toBe(session);
            await expect(page.locator('video[data-kept="yes"]')).toHaveCount(1);
            // The helper's mark says it in the new language too.
            await expect.poll(async () => (await page.getByTestId('helper-mark-line').allTextContents()).map(stripIsolates)).toEqual([(lang === 'ar' ? AR : ENGLISH)['remote.helperConnected'].replace('{name}', name)]);
            // The phone keeps its own language.
            await expect(view).toHaveAttribute('lang', tag);
            if (lang === other) await page.screenshot({ path: `artifacts/screenshots/helper-prefs-${tag}-switched-tv.png`, animations: 'disabled' });
          }
          await phoneFits(phone, `helper-prefs-${tag}-changed`, found);
        });
        expect(phoneErrors).toEqual([]);
      });
    } finally {
      await context.close();
    }
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}

/** The helper's M3U link's catalog (step 79d3): one group of its own, "Music Test", one channel, nothing else. */
function addedCatalog(): Catalog {
  const base = loadCatalog();
  const news = base.liveCategories.find((c) => c.id === 1)!;
  const clock = base.live.find((c) => c.id === 102)!;
  return { ...base, liveCategories: [{ ...news, id: 7, name: 'Music Test' }], live: [{ ...clock, id: 113, num: 13, name: 'Lablo Music Test', categoryId: 7 }], vodCategories: [], movies: [], seriesCategories: [], series: [] };
}

/** How long the second mock holds its playlist's headers, so the TV is seen while it adds. */
const ADD_HOLD_MS = 4000;

/**
 * Step 79d3, a helper adds a source: a Pixel 7 page kept through the TV's QR, then the app started
 * again, and Connect on `/h`. The third tab, "Add a source": an M3U link sent with nothing in it is
 * the pairing page's "required" problem, and nothing leaves the phone. A second mock's `get.php`
 * link (its API lists nothing, so the link stays a playlist: `PLAYLIST_ONLY_RULE`; its headers held
 * `ADD_HOLD_MS`) sent with a name: the tab says somebody at the TV has to choose Add, "Add to TV"
 * waits, and the TV asks, naming the server, with nothing asked of that server yet. "Cancel" says so
 * on the phone, the form kept. Sent again and "Add" pressed, the TV stays on its channel list with
 * nothing on show but the helper's mark; then "Your TV has the new source" and,
 * the panel's 18+ group being locked with no PIN set, where the PIN is set (`pin`); the form
 * emptied, and the TV's rail has the link's own group. A wrong Xtream password says the
 * pairing's `auth_failed` words, the form kept. The TV's Sources then lists both, the profile keeping
 * the link as an M3U under its name. Two phone joins a locale (the QR's, the connect's); the TV's
 * rooms from a /64 of 2001:db8:79d3::/48 at 0x100 · n + seed (::1), the page's from ::3. Text-fit at
 * 412 and 320 px: the three tabs, the empty form, its problem, and each end.
 */
for (const { locale, tag, n } of [
  { locale: 'en-US', tag: 'en', n: 1 },
  { locale: 'ar-SA', tag: 'ar', n: 2 },
] as const) {
  test(`the helper's add (step 79d3): an M3U link from /h's "Add a source" lands in the TV's Sources and rail; a wrong Xtream login says so (${locale})`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const block = (0x100 * n + SEED).toString(16);
    await routeRooms(page, `2001:db8:79d3:${block}::1`);
    const screen: Locator = page.getByTestId('remote');
    const name = tag === 'ar' ? 'هاتف ليلى' : "Layla's phone";
    const listName = tag === 'ar' ? 'قائمة الهاتف' : 'Phone list';
    const found: Record<string, unknown> = {};
    const context = await browser.newContext({ ...devices['Pixel 7'], locale });
    const second = await mock({
      now: () => Date.now(),
      catalog: addedCatalog(),
      scenario: parseScenario({ description: 'A playlist link, slow to answer', rules: [PLAYLIST_ONLY_RULE, { match: { path: '/get.php' }, faults: [{ type: 'slow-headers', delay_ms: ADD_HOLD_MS }] }] }, 'slow-playlist'),
    });
    let listAsked = 0;
    second.addHook('onRequest', (_request, _reply, done) => {
      listAsked += 1;
      done();
    });
    const link = `${await listen(second)}/get.php?username=${U}&password=${P}&type=m3u_plus`;

    try {
      await withFront(async (front) => {
        const query = `locale=${locale}&api=${encodeURIComponent(front.origin)}`;
        await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
        await openSettings(remote, next);
        await toSettingsRow(remote, 'remote');
        await remote.press('OK');
        await expect(screen).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
        await expect(screen).toHaveAttribute('data-up', 'true', { timeout: 10_000 });
        const phone = await context.newPage();
        const phoneErrors = trackErrors(phone);
        await routeHelperPage(phone, `2001:db8:79d3:${block}::3`);
        const view = phone.getByTestId('remote');
        const status = phone.getByTestId('add-status');
        const send = phone.getByTestId('add-send');
        const mark = (): Promise<string[]> => page.getByTestId('helper-mark-line').allTextContents().then((all) => all.map(stripIsolates));
        const marked = [(tag === 'ar' ? AR : ENGLISH)['remote.helperConnected'].replace('{name}', name)];

        await test.step('this phone kept through the QR; the app started again; /h, Connect: three tabs, and "Add a source" opens on an empty Xtream form', async () => {
          await phone.goto((await screen.getAttribute('data-link'))!);
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 15_000 });
          await phone.getByTestId('helper-open').click();
          await phone.getByTestId('helper-name').fill(name);
          await phone.getByTestId('helper-ask').click();
          await expectShown(page, 'phone-trust');
          await remote.press('OK');
          await expect(phone.getByTestId('helper')).toHaveAttribute('data-step', 'done');
          await expectShown(page, '');
          await phone.getByTestId('helper-tvs').click();
          await expect(view).toHaveAttribute('data-view', 'tvs', { timeout: 10_000 });
          await restartWith(page, {}, `/?${query}`);
          await settled(page.getByTestId('live'));
          await remote.expectFocus('live/channels/0');
          const rail = await chips(page);
          expect(rail).not.toContain('Music Test');

          await phone.getByTestId('tv-connect').click();
          await expect(view).toHaveAttribute('data-view', 'connected', { timeout: 20_000 });
          await expect(phone.getByTestId('tabs').getByRole('tab')).toHaveCount(3);
          await expect(phone.getByTestId('tab-add')).toHaveText(phoneSay(tag, 'helper.tabAdd'));
          await phone.getByTestId('tab-add').click();
          await expect(phone.getByTestId('tab-add')).toHaveAttribute('aria-selected', 'true');
          await expect(phone.getByTestId('lineup')).toHaveCount(0);
          await expect(phone.getByTestId('add-type-xtream')).toHaveAttribute('aria-pressed', 'true');
          await expect(phone.getByTestId('add-server')).toHaveValue('');
          await expect(phone.getByTestId('add-playlist')).toHaveCount(0);
          await expect(status).toHaveAttribute('data-end', '');
          await expect(send).toBeEnabled();
          await expect.poll(mark).toEqual(marked);
          await phoneFits(phone, `helper-add-${tag}`, found);
        });

        await test.step('M3U with nothing typed: the pairing page\'s "required", and nothing leaves the phone', async () => {
          await phone.getByTestId('add-type-m3u').click();
          await expect(phone.getByTestId('add-type-m3u')).toHaveAttribute('aria-pressed', 'true');
          await expect(phone.getByTestId('add-server')).toHaveCount(0);
          await send.click();
          await expect(phone.getByTestId('add-playlist')).toHaveAttribute('aria-invalid', 'true');
          await expect(phone.locator('#add-playlist-problem')).toHaveText(phoneSay(tag, 'field.required'));
          await expect(phone.getByTestId('add-form').locator('[data-error="problems"]')).toHaveText(phoneSay(tag, 'form.check'));
          await expect(status).toHaveAttribute('data-end', '');
          // The refused send takes the focus to its first problem, as /p (step 89h); typing elsewhere keeps it there.
          await expect(phone.getByTestId('add-playlist')).toBeFocused();
          await phone.getByTestId('add-name').click();
          await phone.keyboard.type('x');
          await expect(phone.getByTestId('add-name')).toBeFocused();
          await expect(phone.getByTestId('add-name')).toHaveValue('x');
          await phoneFits(phone, `helper-add-${tag}-problem`, found);
        });

        await test.step('the link and a name sent: the TV asks before it opens anything; "Cancel" adds nothing, and the phone says so', async () => {
          await phone.getByTestId('add-playlist').fill(link);
          await phone.getByTestId('add-name').fill(listName);
          await send.click();
          await expect(status).toHaveAttribute('data-end', 'adding');
          await expectShown(page, 'helper-add');
          const asked = await shownAlert(page);
          expect(stripIsolates(asked.message)).toContain('127.0.0.1');
          expect(stripIsolates(asked.message)).toContain(listName);
          await page.screenshot({ path: `artifacts/screenshots/helper-add-${tag}-asked-tv.png`, animations: 'disabled' });
          await phoneFits(phone, `helper-add-${tag}-asked`, found);
          await remote.press('BACK');
          await expect(status).toHaveAttribute('data-end', 'declined');
          await expect(status).toHaveText(phoneSay(tag, 'done.declined'));
          await expectShown(page, '');
          await expect(phone.getByTestId('add-playlist')).toHaveValue(link);
          expect(listAsked).toBe(0);
          expect((await storedProfile(page))?.sources).toHaveLength(1);
        });

        await test.step('sent again, and "Add" on the TV: "adding" on the phone while the TV shows nothing but the mark; then the new source and the PIN\'s place, the form emptied, its group on the rail', async () => {
          await send.click();
          await expectShown(page, 'helper-add');
          await remote.press('OK');
          await expect(status).toHaveAttribute('data-end', 'adding');
          await expect(status).toHaveText(phoneSay(tag, 'helper.add.adding'));
          await expect(send).toBeDisabled();
          await expect(phone.getByTestId('add-playlist')).toHaveAttribute('readonly', '');
          await expect(phone.getByTestId('add-type-xtream')).toBeDisabled();
          // After the yes the TV adds in the background: its list keeps the focus, no alert or screen on top.
          await expectShown(page, '');
          await remote.expectFocus('live/channels/0');
          expect(await mark()).toEqual(marked);
          await page.screenshot({ path: `artifacts/screenshots/helper-add-${tag}-adding-tv.png`, animations: 'disabled' });
          await phoneFits(phone, `helper-add-${tag}-adding`, found);

          // In, with where the PIN is set: the panel's 18+ group is locked and the TV has no PIN.
          await expect(status).toHaveAttribute('data-end', 'pin', { timeout: 60_000 });
          await expect(status).toHaveText(`${phoneSay(tag, 'helper.add.ok')} ${phoneSay(tag, 'helper.add.pin')}`);
          await expect(send).toBeEnabled();
          await expect(phone.getByTestId('add-type-xtream')).toHaveAttribute('aria-pressed', 'true');
          await expect(phone.getByTestId('add-server')).toHaveValue('');
          await expect.poll(() => chips(page), { timeout: 15_000 }).toContain('Music Test');
          await remote.expectFocus('live/channels/0');
          await expectShown(page, '');
          const kept = await storedProfile(page);
          expect(kept?.sources.map((s) => s.id)).toEqual(['s1', 's2']);
          expect(kept?.sources[1]).toMatchObject({ type: 'm3u', name: listName });
          await page.screenshot({ path: `artifacts/screenshots/helper-add-${tag}-added-tv.png`, animations: 'disabled' });
          await phoneFits(phone, `helper-add-${tag}-pin`, found);
        });

        await test.step("a wrong Xtream password: the pairing's auth_failed words, the form kept; the TV's Sources lists the two", async () => {
          await phone.getByTestId('add-server').fill(`http://${host}`);
          await phone.getByTestId('add-username').fill(U);
          await phone.getByTestId('add-password').fill('wrong-password');
          await send.click();
          await expectShown(page, 'helper-add');
          await remote.press('OK');
          await expect(status).toHaveAttribute('data-end', 'auth_failed', { timeout: 30_000 });
          await expect(status).toHaveText(phoneSay(tag, statusKey('auth_failed', 'xtream')));
          await expect(phone.getByTestId('add-username')).toHaveValue(U);
          await expect(send).toBeEnabled();
          await phoneFits(phone, `helper-add-${tag}-failed`, found);
          expect((await storedProfile(page))?.sources).toHaveLength(2);

          await openSources(remote, tag);
          await expect(page.getByTestId('sources')).toHaveAttribute('data-count', '2');
          await expect(page.getByTestId('settings-screen')).toContainText(listName);
          await page.screenshot({ path: `artifacts/screenshots/helper-add-${tag}-sources-tv.png`, animations: 'disabled' });
        });
        expect(phoneErrors).toEqual([]);
      });
    } finally {
      await context.close();
      await second.close();
    }
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  });
}
