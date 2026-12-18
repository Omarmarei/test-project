import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { shownAlert } from './alerts';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, writeProfile } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { AR } from '../apps/tv/src/i18n/ar';
import { SETTINGS_ROWS, openSettings, toSettingsRow, goSettingsRow } from './settings-rows';
import { answerOnTv } from './tv-answers';
import type { TvClock } from './tv-clock';
import { installTvClock, setHidden } from './tv-clock';

/**
 * RELAY step 72d: the licence over time, in English and Arabic, with the TV's clock moved
 * (e2e/tv-clock.ts: main's through Playwright's clock, the licence worker's through its script),
 * against the e2e config server (a config whose rule locks every TV, the trial 42 days) and its
 * licence stand-in (tokens signed with the dev licence key, at the server's time the test names).
 *
 * - **Days 1, 35, 36, 41, 42 and 43 on the server's token** (its clock agreeing with the TV's): "Free
 *   trial: 42 days", 8 days in the text's colour, 7 in the accent (step 96h1), "Free trial: 2 days",
 *   "Free trial: 1 day" (the chip; the page on day 42); in day 42's last seconds the
 *   card comes by itself at the trial's end (`over`); on day 43 the server says `locked`.
 * - **The same days on the TV's own count** (no check ever answered): the card on day 43 says it
 *   couldn't check (`unchecked`), on "Check now", and stays after a restart.
 * - **Offline grace:** a token from day 1 (a week's hold, 7 days' grace), the server gone: day 10
 *   keeps the trial and its days after a restart; the card comes by itself when the grace ends; the
 *   server back, "Check now" lifts it.
 * - **The clock set back** (with no grace): hidden, the clock 10 days back, shown: a run (the
 *   schedule sees the jump), and the chip keeps its days. A token's short hold with the server gone
 *   ends on the worker's floor, not on the TV's clock (the card comes). Hidden past a due run, the
 *   clock set back again, shown: the run happens (before step 72d it never came).
 * - **The lock off by config:** locked by its own count, the rule turned off: the card goes, with
 *   no chip and no "Licence" row; the rule back: the card again. Locked by the server (`over`),
 *   the server then answering `exempt`: the card goes.
 * - **The trial's warnings** (step 96h2): a check that brings the trial to 6 days shows no card
 *   (the first view of a start only); a start on day 37 shows "6 days" (BACK: Later), a start the
 *   same day none; shown again on day 40, "3 days", whose Buy opens the Buy screen; a start on day
 *   42 that plays the last channel shows none over the player, then "within a day" once it closes.
 * - **A licence, 60 days without our server:** day 59 and day 61 with our server answering errors,
 *   licensed and no card (the Licence page says our server isn't answering); day 61 with nothing
 *   answering, the card after the check, not kept for the next start; the internet back and our
 *   server still down, "Check now" lifts it; our server back, the licence as before.
 * - **Nothing locks the TV:** one check, none at the starts of the next 29 days, one on day 31, and
 *   one at once when asked or when a rule locks it; a block waits for that check.
 * - **In Ramadan** (step 96h1, Makkah in the profile, 15 Ramadan at 14:00): 10 days left, Iftar's
 *   countdown keeps the header's slot; 3 days left, the chip in the accent takes it and the
 *   countdown goes from the header.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const HOUR = 3_600_000;
/** The trial, as the production config will have it. */
const TRIAL_DAYS = 42;
/** How long before a change the TV's clock is set, so the change comes by itself while the test waits. */
const LEAD_MS = 8_000;
/** Makkah, as ramadan.spec.ts writes it into the profile (Umm al-Qura: Ramadan 1448 runs 8 February to 8 March 2027). */
const MAKKAH = {
  city: { id: 104515, label: { en: 'Makkah, Saudi Arabia', ar: 'مكة المكرمة، السعودية' }, country: 'SA', latitude: 21.43, longitude: 39.83 },
  method: 'ummAlQura',
} as const;
/** 14:00 in Riyadh on 22 February 2027 (15 Ramadan): Iftar's countdown in the header. */
const FAST = Date.UTC(2027, 1, 22, 11);

let app: MockServer;
let host: string;
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});
test.afterEach(() => {
  config.licence.next = null;
  config.outage = null;
});

function focus(page: Page): Promise<string> {
  return page.evaluate(() => window.__LABLO_TEST__?.focusPath() ?? '');
}

function licence(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.licence() ?? null);
}

function checkNow(page: Page): Promise<LabloLicenceView | null> {
  return page.evaluate(() => window.__LABLO_TEST__?.checkLicence() ?? Promise.resolve(null));
}

const text = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

/** The chip's days, or null with no chip. */
async function chipDays(page: Page): Promise<number | null> {
  const chip = page.getByTestId('live-licence');
  if ((await chip.count()) === 0) return null;
  return Number(await chip.getAttribute('data-days'));
}

/** The chip's colour against the text's and the accent's, all as computed colours (step 96h1: the last week in the accent). */
function chipColours(page: Page): Promise<{ chip: string; text: string; accent: string }> {
  return page.evaluate(() => {
    const probe = (token: string): string => {
      const box = document.createElement('p');
      box.style.color = `var(${token})`;
      document.body.appendChild(box);
      const colour = getComputedStyle(box).color;
      box.remove();
      return colour;
    };
    return { chip: getComputedStyle(document.querySelector('[data-testid=live-licence]')!).color, text: probe('--color-text'), accent: probe('--color-accent') };
  });
}

/** The live screen painted again (the chip counts at each paint): down a row and back. */
async function repaint(remote: RemoteDriver): Promise<void> {
  await remote.press('DOWN', 'UP');
}

/** A config whose rule locks every TV since the day before `t0`, with `graceDays`. */
function lockingConfig(t0: number, graceDays = 7): string {
  return devSignedAnswer(doc({ licence: lockingLicence(TRIAL_DAYS, t0 - DAY, graceDays) }));
}

/** The same config with its rule's lock off. */
function lockOffConfig(t0: number): string {
  const block = lockingLicence(TRIAL_DAYS, t0 - DAY);
  return devSignedAnswer(doc({ licence: { ...block, rules: [{ id: 'e2e-lock', match: {}, lock: false, from: t0 - DAY }] } }));
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';
  // A trial reads as one (step 96h1, ux-pass T1).
  const chip =
    tag === 'ar'
      ? { 42: 'تجربة مجانية: 42 يومًا', 33: 'تجربة مجانية: 33 يومًا', 8: 'تجربة مجانية: 8 أيام', 7: 'تجربة مجانية: 7 أيام', 3: 'تجربة مجانية: 3 أيام', 2: 'تجربة مجانية: يومان', 1: 'تجربة مجانية: يوم واحد' }
      : { 42: 'Free trial: 42 days', 33: 'Free trial: 33 days', 8: 'Free trial: 8 days', 7: 'Free trial: 7 days', 3: 'Free trial: 3 days', 2: 'Free trial: 2 days', 1: 'Free trial: 1 day' };
  const lastDay = tag === 'ar' ? 'تبقّى يوم واحد، حتى ' : '1 day left, until ';
  // The card before the trial ends (step 96h2, ux-pass T2).
  const warn =
    tag === 'ar'
      ? { 6: 'تنتهي تجربتك المجانية خلال 6 أيام', 3: 'تنتهي تجربتك المجانية خلال 3 أيام', 1: 'تنتهي تجربتك المجانية خلال يوم واحد', labels: ['شراء', 'لاحقًا'] }
      : { 6: 'Your free trial ends in 6 days', 3: 'Your free trial ends in 3 days', 1: 'Your free trial ends within a day', labels: ['Buy', 'Later'] };
  const start = (remote: RemoteDriver) => addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);

  /** The TV on `day` of its trial (day 1 starts at `t0`), `offset` into it. */
  const onDay = (tv: TvClock, t0: number, day: number, offset = HOUR): Promise<void> => tv.set(t0 + (day - 1) * DAY + offset);

  test(`days 1, 41, 42 and 43 on the server's token: the days left, then the card at the trial's end by itself (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    const ends = t0 + TRIAL_DAYS * DAY;
    config.serve(lockingConfig(t0));
    // The server's clock agrees with the TV's: each answer is signed at the TV's time, the trial's end the server's.
    const trial = () => ({ state: 'trial' as const, trialEnds: ends, at: tv.now() });
    config.licence.next = trial();
    const live = await start(remote);
    await settled(live);

    await test.step('day 1: 42 days left', async () => {
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(42);
      expect(await text(page, 'live-licence')).toBe(chip[42]);
      await expect(page.getByTestId('live-licence')).not.toHaveAttribute('data-urgent');
    });

    await test.step('days 35 and 36: 8 days left in the text\'s colour, then 7 in the accent (step 96h1, ux-pass T1)', async () => {
      await onDay(tv, t0, 35);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(8);
      expect(await text(page, 'live-licence')).toBe(chip[8]);
      await expect(page.getByTestId('live-licence')).not.toHaveAttribute('data-urgent');
      const day35 = await chipColours(page);
      expect(day35.text).not.toBe(day35.accent);
      expect(day35.chip).toBe(day35.text);
      await onDay(tv, t0, 36);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(7);
      expect(await text(page, 'live-licence')).toBe(chip[7]);
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-urgent', 'true');
      const day36 = await chipColours(page);
      expect(day36.chip).toBe(day36.accent);
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-day36.png`) });
    });

    await test.step('day 41: 2 days left; the licence worker reads the TV\'s clock as main does', async () => {
      const served = await tv.served();
      await onDay(tv, t0, 41);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      expect(await tv.served()).toBeGreaterThan(served);
      // The worker's trusted time is the TV's clock (no more than the answer's way to main apart).
      expect(Math.abs((await licence(page))!.ahead)).toBeLessThan(5_000);
      await expect.poll(() => chipDays(page)).toBe(2);
      expect(await text(page, 'live-licence')).toBe(chip[2]);
    });

    await test.step('day 42: 1 day left, in the chip and on the Licence page', async () => {
      await onDay(tv, t0, 42);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(1);
      expect(await text(page, 'live-licence')).toBe(chip[1]);
      await openSettings(remote, next);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      expect(await text(page, 'licence-line')).toContain(lastDay);
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-day42.png`) });
      // ("Make a Lablo code" and "Type a Lablo code" between, steps 73a and 73b1: no seat yet; then "Buy a licence", 74a3.)
      await remote.go(next, 'licence/actions/1');
      await remote.go(next, 'licence/actions/2');
      await remote.go(next, 'licence/actions/3');
      await remote.go(next, 'licence/actions/4');
      await goSettingsRow(remote, 'OK', 'licence');
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
    });

    await test.step('day 42\'s last seconds: the card comes by itself at the trial\'s end (over), with no key and no check asked', async () => {
      await tv.set(ends - LEAD_MS);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(1);
      await expect.poll(() => focus(page), { timeout: LEAD_MS + 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
      expect((await licence(page))?.state).toBe('locked');
    });

    await test.step('day 43: the server says locked; the card stays', async () => {
      await onDay(tv, t0, 43);
      config.licence.next = { state: 'locked', at: tv.now() };
      expect((await checkNow(page))?.state).toBe('locked');
      await expect.poll(() => focus(page)).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
    });

    expect(errors).toEqual([]);
  });

  test(`days 1, 41, 42 and 43 on the TV's own count (no check ever answered): the card says it couldn't check (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    config.serve(lockingConfig(Date.now()));
    config.licence.next = null;
    const live = await start(remote);
    await settled(live);

    // Day 1 begins at the licence worker's first run: the trial ends 42 days after it.
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    const ends = (await licence(page))!.ends!;
    const t0 = ends - TRIAL_DAYS * DAY;
    await expect.poll(() => chipDays(page)).toBe(42);

    await test.step('days 41 and 42: 2 days left, then 1', async () => {
      await onDay(tv, t0, 41);
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(2);
      expect(await text(page, 'live-licence')).toBe(chip[2]);
      await onDay(tv, t0, 42);
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(1);
      expect(await text(page, 'live-licence')).toBe(chip[1]);
    });

    await test.step('day 42\'s last seconds: at the trial\'s end the card comes by itself, on "Check now" (unchecked)', async () => {
      await tv.set(ends - LEAD_MS);
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => focus(page), { timeout: LEAD_MS + 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
    });

    await test.step('day 43, after a restart: the card at once, the worker\'s answer locked', async () => {
      await onDay(tv, t0, 43);
      await page.reload();
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      await expect.poll(() => licence(page).then((v) => (v === null ? null : [v.state, v.reason])), { timeout: 20_000 }).toEqual(['locked', 'unchecked']);
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-day43.png`) });
    });

    expect(errors).toEqual([]);
  });

  test(`offline grace: past the token's hold the trial holds for the grace days, then the card comes by itself (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    config.serve(lockingConfig(t0, 7));
    // A week's hold from day 1: it holds until day 8, and 7 days' grace more, to the start of day 15.
    config.licence.next = { state: 'trial', trialEnds: t0 + TRIAL_DAYS * DAY, at: t0 };
    const live = await start(remote);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    await expect.poll(() => chipDays(page)).toBe(42);
    // The server goes away.
    config.licence.next = null;

    await test.step('day 10, after a restart: the token past its hold, in its grace: the trial and its days', async () => {
      await onDay(tv, t0, 10, 0);
      await page.reload();
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(33);
      expect(await text(page, 'live-licence')).toBe(chip[33]);
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
    });

    await test.step('the grace\'s last seconds: the card comes by itself when it ends (unchecked)', async () => {
      await tv.set(t0 + 14 * DAY - LEAD_MS);
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => focus(page), { timeout: LEAD_MS + 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
    });

    await test.step('the server back: "Check now" lifts the lock, 28 days left', async () => {
      config.licence.next = { state: 'trial', trialEnds: t0 + TRIAL_DAYS * DAY, at: tv.now() };
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect.poll(() => chipDays(page)).toBe(28);
    });

    expect(errors).toEqual([]);
  });

  test(`a licence, 60 days without our server: our outage locks nothing, no internet does, and the internet lifts it (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    // Another host on the internet: the signed config's speed test file.
    const other = await startConfigServer('');
    try {
      // (Asked for its root only: the file is never there.)
      config.serve(devSignedAnswer(doc({ licence: lockingLicence(TRIAL_DAYS, t0 - DAY), speedTest: { url: `${other.origin}/speed.bin`, bytes: 25_000_000 } })));
      config.licence.next = { state: 'licensed', licence: { kind: 'home' }, at: t0 };
      const live = await start(remote);
      await settled(live);
      const seen = () => licence(page).then((v) => (v === null ? null : [v.state, v.overdue === true, v.reach ?? null]));
      await expect.poll(seen, { timeout: 20_000 }).toEqual(['licensed', false, 'answered']);

      await test.step('day 59, our server answering errors: licensed', async () => {
        config.outage = 'error';
        await onDay(tv, t0, 59);
        await page.reload();
        await expect.poll(seen, { timeout: 20_000 }).toEqual(['licensed', false, 'us-down']);
        await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      });

      await test.step('day 62: past the 60 days and still licensed; the Licence page says why, and that nothing is to do', async () => {
        await onDay(tv, t0, 62);
        await page.reload();
        await expect.poll(seen, { timeout: 20_000 }).toEqual(['licensed', true, 'us-down']);
        await expect(page.getByTestId('licence-lock')).toHaveCount(0);
        await expect.poll(() => focus(page)).toMatch(/^live\//);
        await openSettings(remote, next);
        await toSettingsRow(remote, 'licence');
        await remote.press('OK');
        await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed');
        expect(await text(page, 'licence-us-down')).toBe(words['licence.usDown']);
        await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-us-down.png`) });
      });

      await test.step('day 62, nothing on the internet answering: the card after the check, and nothing kept for the next start', async () => {
        config.outage = 'gone';
        other.outage = 'gone';
        await page.reload();
        await expect.poll(seen, { timeout: 20_000 }).toEqual(['locked', true, 'no-internet']);
        await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
        expect(await text(page, 'licence-lock-title')).toBe(words['lock.offlineTitle']);
        expect(await text(page, 'licence-lock-line')).toBe(words['licence.overdue']);
        expect(await page.evaluate(() => localStorage.getItem('lablo.licence.locked'))).toBeNull();
        await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-overdue.png`) });
        // "Check now" with nothing there still: the card stays.
        await remote.press('OK');
        await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
        expect(await focus(page)).toBe('licence-lock/actions/0');
      });

      await test.step('the internet back, our server not: "Check now" lifts the card', async () => {
        other.outage = null;
        await remote.press('OK');
        await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
        expect(await seen()).toEqual(['licensed', true, 'us-down']);
      });

      await test.step('our server back: the licence as before', async () => {
        config.outage = null;
        config.licence.next = { state: 'licensed', licence: { kind: 'home' }, at: tv.now() };
        expect((await checkNow(page))?.state).toBe('licensed');
        expect(await seen()).toEqual(['licensed', false, 'answered']);
      });
      expect(errors).toEqual([]);
    } finally {
      await other.close();
    }
  });

  test(`the clock set back: no days added, a token's hold ends on the worker's floor, and a run due while hidden still comes (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    const ends = t0 + TRIAL_DAYS * DAY;
    // No grace: a token past its hold locks at once where the rule locks.
    config.serve(lockingConfig(t0, 0));
    // The server's clock stays right from here on (the stand-in's own).
    config.licence.next = { state: 'trial', trialEnds: ends };
    const live = await start(remote);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    await expect.poll(() => chipDays(page)).toBe(42);

    await test.step('hidden, the TV\'s clock set 10 days back, shown: the licence runs, and the chip keeps its 42 days', async () => {
      const checks = config.licence.requests.length;
      await setHidden(page, true);
      await tv.set(Date.now() - 10 * DAY);
      await setHidden(page, false);
      await expect.poll(() => config.licence.requests.length, { timeout: 15_000 }).toBeGreaterThan(checks);
      // The worker's trusted time (the server's) is 10 days ahead of the TV's clock now.
      await expect.poll(() => licence(page).then((v) => (v === null ? 0 : Math.round(v.ahead / DAY))), { timeout: 15_000 }).toBe(10);
      await repaint(remote);
      expect(await chipDays(page)).toBe(42);
      expect(await text(page, 'live-licence')).toBe(chip[42]);
    });

    await test.step('a token holding 8 s, then the server gone: its hold ends on the worker\'s floor, not on the TV\'s clock (10 days back): the card comes', async () => {
      config.licence.next = { state: 'trial', trialEnds: ends, holdMs: LEAD_MS };
      expect((await checkNow(page))?.state).toBe('trial');
      config.licence.next = null;
      await expect.poll(() => focus(page), { timeout: LEAD_MS + 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
    });

    await test.step('hidden past a due run, the clock set back a day more, shown: the run comes, and the card with it', async () => {
      config.licence.next = { state: 'trial', trialEnds: ends, holdMs: LEAD_MS };
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      config.licence.next = null;
      await setHidden(page, true);
      // The run at the hold's end comes due while hidden: its timer fires and waits for the app to show.
      await page.waitForTimeout(LEAD_MS + 2_000);
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      await tv.set(tv.now() - DAY);
      await setHidden(page, false);
      // (Before step 72d: not due on the set-back clock and no timer left, so the run never came.)
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
    });

    expect(errors).toEqual([]);
  });

  test(`the lock off by config: the card goes; back on, it comes again; the server's exempt lifts its own lock (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    config.serve(lockingConfig(t0));
    config.licence.next = null;
    const live = await start(remote);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');

    await test.step('day 43 on its own count: the card', async () => {
      await onDay(tv, t0, 43);
      expect((await checkNow(page))?.state).toBe('locked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
    });

    await test.step('the config turns the lock off for this TV: the card goes, no chip, and no "Licence" row', async () => {
      config.serve(lockOffConfig(t0));
      await page.evaluate(() => window.__LABLO_TEST__?.refreshConfig());
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('exempt');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('live-licence')).toHaveCount(0);
      await openSettings(remote, next);
      await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_ROWS.length - 1));
      await expect(page.getByTestId('settings-licence')).toHaveCount(0);
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
    });

    await test.step('the lock back on: the card again', async () => {
      config.serve(lockingConfig(t0));
      await page.evaluate(() => window.__LABLO_TEST__?.refreshConfig());
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
    });

    await test.step('the server says locked (over), then that the lock is off for this TV (exempt): the card goes', async () => {
      config.licence.next = { state: 'locked', at: tv.now() };
      expect((await checkNow(page))?.state).toBe('locked');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'over');
      config.licence.next = { state: 'exempt', at: tv.now() };
      expect((await checkNow(page))?.state).toBe('exempt');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('live-licence')).toHaveCount(0);
    });

    expect(errors).toEqual([]);
  });

  test(`nothing locks the TV: it checks once in 30 days, or at once when asked or when a rule locks it (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    config.serve(lockOffConfig(t0));
    const exempt = () => ({ state: 'exempt' as const, at: tv.now() });
    config.licence.next = exempt();
    const asked = () => config.licence.requests.length;
    const before = asked();
    const live = await start(remote);
    await settled(live);
    // Its setup asked nothing of the trial, as no rule locks it: a TV that has answered checks.
    expect(asked()).toBe(before);
    await answerOnTv(page, ['trialId'], true);
    await page.reload();
    await expect.poll(asked, { timeout: 20_000 }).toBe(before + 1);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null)).toBe('exempt');

    /** A start on `day`, its licence run done. */
    const startOn = async (day: number): Promise<void> => {
      await onDay(tv, t0, day);
      config.licence.next = exempt();
      await page.reload();
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
      await appIdle(page);
    };

    await test.step('the starts of days 2 and 30: no check', async () => {
      await startOn(2);
      await startOn(30);
      expect(asked()).toBe(before + 1);
    });

    await test.step('asked for: a check at once', async () => {
      expect((await checkNow(page))?.state).toBe('exempt');
      expect(asked()).toBe(before + 2);
    });

    await test.step('31 days after that one: a check', async () => {
      await startOn(59);
      expect(asked()).toBe(before + 2);
      await startOn(61);
      expect(asked()).toBe(before + 3);
    });

    await test.step('a rule locks it: a check at once, 20 days after the last, with no card before its answer; a block comes with it', async () => {
      await onDay(tv, t0, 81);
      config.licence.next = { state: 'locked', blocked: true, at: tv.now() };
      config.serve(lockingConfig(t0));
      const reasons = await page.evaluate(async () => {
        const found: (string | null)[] = [];
        await window.__LABLO_TEST__?.refreshConfig();
        for (let i = 0; i < 100; i++) {
          const card = document.querySelector('[data-testid=licence-lock]');
          const reason = card === null ? null : card.getAttribute('data-reason');
          if (found[found.length - 1] !== reason) found.push(reason);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return found;
      });
      expect(asked()).toBe(before + 4);
      expect(reasons).toEqual([null, 'blocked']);
    });

    expect(errors).toEqual([]);
  });

  test(`the trial's warnings at 7, 3 and 1 day(s) left: once each, Buy opens the Buy screen, never over the player (step 96h2, ux-pass T2) (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    const ends = t0 + TRIAL_DAYS * DAY;
    config.serve(lockingConfig(t0));
    const trial = () => ({ state: 'trial' as const, trialEnds: ends, at: tv.now() });
    config.licence.next = trial();
    const live = await start(remote);
    await settled(live);
    /** The app started again on `day`: its first licence view. */
    const restart = async (day: number): Promise<void> => {
      await appIdle(page);
      await onDay(tv, t0, day);
      config.licence.next = trial();
      await page.goto(`/?locale=${locale}&api=${encodeURIComponent(config.origin)}`);
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    };
    /** The card on show, its words without isolates (`id` '' with none). */
    const card = async () => {
      const shown = await shownAlert(page);
      return { id: shown.id, title: stripIsolates(shown.title), labels: shown.labels.map(stripIsolates), focused: shown.focused };
    };
    /** No card a while after the look's profile read. */
    const noCard = async (): Promise<void> => {
      await page.waitForTimeout(2_000);
      expect((await card()).id).toBe('');
    };

    await test.step('day 1: 42 days, no card; day 37 by a check (no start): 6 days, still no card (the first view only)', async () => {
      await expect.poll(() => chipDays(page), { timeout: 20_000 }).toBe(42);
      await onDay(tv, t0, 37);
      config.licence.next = trial();
      expect((await checkNow(page))?.state).toBe('trial');
      await expect.poll(() => chipDays(page)).toBe(6);
      await noCard();
    });

    await test.step('day 37, a start: the card says 6 days on Buy; BACK answers Later; a start the same day: none', async () => {
      await restart(37);
      await expect.poll(() => card().then((c) => c.id), { timeout: 15_000 }).toBe('trial-ends');
      expect(await card()).toEqual({ id: 'trial-ends', title: warn[6], labels: warn.labels, focused: 0 });
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-warn-day37.png`) });
      await remote.press('BACK');
      await expect.poll(() => card().then((c) => c.id)).toBe('');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
      await restart(37);
      await expect.poll(() => chipDays(page)).toBe(6);
      await noCard();
    });

    await test.step('day 40, hidden and shown again: the card says 3 days; OK on Buy opens the Buy screen', async () => {
      await setHidden(page, true);
      await onDay(tv, t0, 40);
      config.licence.next = trial();
      await setHidden(page, false);
      await expect.poll(() => card().then((c) => c.title), { timeout: 15_000 }).toBe(warn[3]);
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^licence-buy\//);
      expect((await card()).id).toBe('');
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\/channels\//);
    });

    await test.step('day 42, a start that plays the last channel: no card over the player; it comes once the player closes', async () => {
      await remote.press('OK');
      await expect.poll(() => focus(page)).toMatch(/^player\//);
      await restart(42);
      await remote.expectFocus('player/actions/1');
      await noCard();
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
      await expect.poll(() => card().then((c) => c.title), { timeout: 15_000 }).toBe(warn[1]);
      await remote.press('BACK');
      await expect.poll(() => card().then((c) => c.id)).toBe('');
    });

    expect(errors).toEqual([]);
  });

  test(`a licence from a stopped code (terms 9.3, legal Task 13): the Licence page opens by itself once a day with the end and where to write (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    const stopping = t0 + 30 * DAY;
    config.serve(lockingConfig(t0));
    const stopped = () => ({ state: 'licensed' as const, licence: { kind: 'home' as const }, at: tv.now(), holdMs: 7 * DAY, stopping });
    config.licence.next = stopped();
    // The page's line: the catalog's words, the date as the TV writes it, the address.
    const parts = words['licence.stopping'].split(/\{date\}|\{email\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const line = new RegExp(`^${parts[0]}.+${parts[1]}info@lablo\\.net${parts[2]}$`);
    const restart = async (day: number): Promise<void> => {
      await appIdle(page);
      await onDay(tv, t0, day);
      config.licence.next = stopped();
      await page.goto(`/?locale=${locale}&api=${encodeURIComponent(config.origin)}`);
      await expect.poll(() => licence(page).then((v) => v?.notice ?? null), { timeout: 20_000 }).toEqual({ kind: 'stopping', until: stopping });
    };

    await test.step('the first start that hears it: the Licence page opens by itself, licensed, with the end and the address', async () => {
      // (The page may open before the live screen has settled: it comes with the first answer.)
      await start(remote);
      await expect.poll(() => licence(page).then((v) => v?.notice ?? null), { timeout: 20_000 }).toEqual({ kind: 'stopping', until: stopping });
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed', { timeout: 15_000 });
      expect(await text(page, 'licence-line')).toMatch(line);
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-stopping.png`) });
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
      await expect(page.getByTestId('licence')).toHaveCount(0);
    });

    await test.step('a start the same day: the page stays shut; the next day: it opens again', async () => {
      await restart(1);
      await page.waitForTimeout(2_000);
      await expect(page.getByTestId('licence')).toHaveCount(0);
      await restart(2);
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'licensed', { timeout: 15_000 });
      expect(await text(page, 'licence-line')).toMatch(line);
    });
    expect(errors).toEqual([]);
  });

  test(`a warning on a TV in its trial (terms 20.3, legal Task 13): the Licence page opens by itself with the reason, the date and where to write, until the date (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = tag === 'ar' ? AR : ENGLISH;
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const tv = await installTvClock(page);
    const t0 = Date.now();
    const warn = { why: 'misuse' as const, until: t0 + 14 * DAY };
    config.serve(lockingConfig(t0));
    const warned = () => ({ state: 'trial' as const, trialEnds: t0 + 42 * DAY, at: tv.now(), holdMs: 7 * DAY, warn });
    config.licence.next = warned();
    const parts = words['licence.warnUntil'].split(/\{date\}|\{email\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const line = new RegExp(`^${words['licence.warnMisuse'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ${parts[0]}.+${parts[1]}info@lablo\\.net${parts[2]}$`);

    await test.step('the first start that hears it: the Licence page opens by itself, in the trial, with the reason, the date and the address', async () => {
      await start(remote);
      await expect.poll(() => licence(page).then((v) => v?.notice ?? null), { timeout: 20_000 }).toEqual({ kind: 'warn', why: 'misuse', until: warn.until });
      await expect(page.getByTestId('licence')).toHaveAttribute('data-state', 'trial', { timeout: 15_000 });
      expect(await text(page, 'licence-line')).toMatch(line);
      await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-warn.png`) });
      await remote.press('BACK');
      await expect.poll(() => focus(page)).toMatch(/^live\//);
    });

    await test.step('past its date: no notice, and the page stays shut', async () => {
      await appIdle(page);
      await onDay(tv, t0, 15);
      config.licence.next = warned();
      await page.goto(`/?locale=${locale}&api=${encodeURIComponent(config.origin)}`);
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
      await page.waitForTimeout(2_000);
      expect((await licence(page))?.notice).toBeUndefined();
      await expect(page.getByTestId('licence')).toHaveCount(0);
    });
    expect(errors).toEqual([]);
  });

  test.describe('in Ramadan', () => {
    // Makkah's Iftar countdown is worked out on the TV's own day.
    test.use({ timezoneId: 'Asia/Riyadh' });

    test(`a trial's last week beats Ramadan's countdown in the header; 10 days left yields to it (step 96h1, ux-pass T1) (${locale})`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = trackErrors(page);
      const remote = new RemoteDriver(page);
      const tv = await installTvClock(page);
      const t0 = Date.now();
      config.serve(lockingConfig(t0));
      const tenDays = FAST + 10 * DAY - HOUR;
      config.licence.next = { state: 'trial', trialEnds: tenDays, at: tv.now() };
      const live = await start(remote);
      await settled(live);
      // Makkah in the profile (the app stopped: the gallery page), then a start on 15 Ramadan at 14:00.
      await appIdle(page);
      await page.goto('/?screen=gallery');
      await writeProfile(page, { prayer: MAKKAH });
      await tv.set(FAST);
      config.licence.next = { state: 'trial', trialEnds: tenDays, at: tv.now() };
      await page.goto(`/?locale=${locale}&api=${encodeURIComponent(config.origin)}`);
      await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\/channels\//);
      await settled(live, 20_000);

      await test.step('10 days left: Ramadan\'s countdown keeps the slot, no chip', async () => {
        await expect.poll(() => licence(page).then((v) => (v === null ? null : `${v.state} ${String(v.ends)}`)), { timeout: 20_000 }).toBe(`trial ${String(tenDays)}`);
        await expect(page.getByTestId('live-countdown')).toHaveAttribute('data-kind', 'iftar');
        await expect(page.getByTestId('live-licence')).toHaveCount(0);
      });

      await test.step('3 days left: the chip in the accent takes the slot, Ramadan\'s countdown goes from the header', async () => {
        config.licence.next = { state: 'trial', trialEnds: FAST + 3 * DAY - HOUR, at: tv.now() };
        expect((await checkNow(page))?.state).toBe('trial');
        await expect.poll(() => chipDays(page)).toBe(3);
        await expect(page.getByTestId('live-licence')).toHaveAttribute('data-urgent', 'true');
        expect(await text(page, 'live-licence')).toBe(chip[3]);
        await expect(page.getByTestId('live-countdown')).toHaveCount(0);
        const colours = await chipColours(page);
        expect(colours.chip).toBe(colours.accent);
        await page.screenshot({ path: path.join(SHOTS, `licence-time-${tag}-ramadan-day3.png`) });
      });

      expect(errors).toEqual([]);
    });
  });
}
