import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { stripIsolates } from '../packages/core/src/bidi';
import { LEGAL_CONTACT } from '../packages/protocol/src/legal-common';
import { KEY_ICONS } from '../packages/ui/src/focus/keyboard-layouts';
import { devSignedAnswer } from '../tools/engines/src/config';
import { devLicenceTokenKey, lockingLicence } from '../tools/engines/src/licence-stand-in';
import { expectAnswer, expectShown, notice, pushAlert, shownAlert } from './alerts';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { RemoteDriver } from './remote-driver';
import { SETTINGS_ROWS, SETTINGS_FIRST, fromSettingsRow, goSettingsRow, toSettingsRow } from './settings-rows';

/**
 * RELAY step 72c: the licence's lock, in English and Arabic, against the e2e config server (a
 * config whose rule locks every TV) and its licence stand-in (tokens signed with the dev licence
 * key; 503 until the test gives an answer).
 *
 * - **The trial or pass ended** (the stand-in's `locked`): the lock card over the live screen,
 *   "Lablo is locked", why, what stays open; Buy · I already have a licence · Check now · Settings,
 *   on Buy. The colour keys open nothing under it. Buy opens the Buy screen (step 74a3), "I
 *   already have a licence" the link screen (73b2a); Settings opens over the card with "Check the connection" and the rest, and
 *   Back returns to the card. Back on the card: "Exit Lablo?" (Stay keeps it). The funnel's
 *   `trial_start` and `locked` (the step and its time only). A check that answers a Home: the
 *   card goes, the live list is back.
 * - **Not checked for too long** (a token past its hold, no grace, the check failing): the card
 *   says so, on "Check now"; it fails, then a trial's token lifts the lock.
 * - **At start** (the last answer's reason kept in `localStorage`): after a reload the card shows
 *   at once and the channel watched last doesn't play (no stream asked).
 * - **Per store and country** (English): a rule for another country or platform leaves the TV
 *   exempt; one for its country from a later day counts the trial from that day.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;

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

/** The funnel steps the telemetry stand-in got from post `from` on, with each event's keys. */
function funnelEvents(from: number): { step: unknown; keys: string[] }[] {
  const out: { step: unknown; keys: string[] }[] = [];
  for (const post of config.telemetry.posts.slice(from)) {
    const batch = JSON.parse(post) as { events: Record<string, unknown>[] };
    for (const event of batch.events) if (event['kind'] === 'funnel') out.push({ step: event['step'], keys: Object.keys(event).sort() });
  }
  return out;
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
] as const) {
  const words = tag === 'ar' ? AR : ENGLISH;
  // The key towards the reading end.
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`the lock card: over the live screen, Settings open under it, the exit dialog, the funnel, unlocked by a check (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // The lock on for every TV since yesterday; the check fails at first, so the TV counts its own trial.
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
    const posts = config.telemetry.posts.length;
    const query = `locale=${locale}&api=${encodeURIComponent(config.origin)}`;
    // (The funnel's step below is in the usage reports: this TV said yes to them.)
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, query, 20_000, 'all');
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');

    await test.step('the server says the trial ended: the card over the live list, on Buy; why (a used TV: this install had days left, terms 12.5), and what stays open', async () => {
      config.licence.next = { state: 'locked' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
      // Its own first start was minutes ago: the server ended a trial that went before.
      expect(await licence(page).then((v) => [v?.reason, v?.before])).toEqual(['over', true]);
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      const card = page.getByTestId('licence-lock');
      await expect(card).toHaveAttribute('data-reason', 'over');
      await expect(page.getByTestId('licence-lock-screen')).toHaveAttribute('data-language', tag);
      expect(await text(page, 'licence-lock-title')).toBe(words['licence.locked']);
      expect(await text(page, 'licence-lock-line')).toBe(words['lock.trialBefore']);
      expect(await text(page, 'licence-lock-open')).toBe(words['lock.open']);
      expect([await text(page, 'lock-buy'), await text(page, 'lock-have'), await text(page, 'lock-check'), await text(page, 'lock-settings')]).toEqual([words['lock.buy'], words['lock.have'], words['licence.check'], words['settings.open']]);
      // Nothing of the live screen under it.
      await expect(page.getByTestId('channels')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-lock-${tag}-over.png`) });
      // The colour keys and the Guide key open nothing.
      await remote.press('GREEN', 'BLUE', 'GUIDE', 'RED');
      await expect.poll(() => focus(page)).toBe('licence-lock/actions/0');
    });

    await test.step('Buy opens the Buy screen (74a3), "I already have a licence" the link screen (73b2a); Back returns to the card', async () => {
      // (The browser's fake store: its two offers, Home first, the focus on One: no code, step 90b3.)
      await remote.go('OK', 'licence-buy/offers/1');
      expect(await text(page, 'licence-buy-title')).toBe(words['licence.buyTitle']);
      await expect(page.getByTestId('licence-buy')).toHaveAttribute('data-count', '2');
      await remote.go('BACK', 'licence-lock/actions/0');
      await remote.go(next, 'licence-lock/actions/1');
      await remote.go('OK', 'licence-link/actions/0');
      await expect(page.getByTestId('licence-link')).toHaveAttribute('data-view', 'code', { timeout: 15_000 });
      await remote.go('BACK', 'licence-lock/actions/1');
    });

    await test.step('Settings opens over the card, "Licence" among its rows and says the trial went before; "Check the connection" opens; Back returns to the card', async () => {
      await remote.go(next, 'licence-lock/actions/2');
      await remote.go(next, 'licence-lock/actions/3');
      await remote.go('OK', SETTINGS_FIRST);
      await expect(page.locator('.settings__items')).toHaveAttribute('data-count', String(SETTINGS_ROWS.length));
      await toSettingsRow(remote, 'licence');
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^licence\/actions\//);
      await expect(page.getByTestId('licence')).toHaveAttribute('data-reason', 'over');
      expect(await text(page, 'licence-line')).toBe(words['licence.trialBefore']);
      await goSettingsRow(remote, 'BACK', 'licence');
      await fromSettingsRow(remote, 'licence', 'connection');
      await remote.press('OK');
      await expect.poll(() => focus(page)).toMatch(/^connection-check\//);
      await goSettingsRow(remote, 'BACK', 'connection');
      await remote.go('BACK', 'licence-lock/actions/3');
    });

    await test.step('Back on the card: "Exit Lablo?" over it; Stay keeps the card', async () => {
      await remote.go('BACK', 'licence-exit/buttons/0');
      await expect(page.getByTestId('exit-dialog')).toBeVisible();
      await expect(page.getByTestId('licence-lock')).toBeVisible();
      await page.screenshot({ path: path.join(SHOTS, `licence-lock-${tag}-exit.png`) });
      await remote.go('OK', 'licence-lock/actions/3');
      await expect(page.getByTestId('exit-dialog')).toHaveCount(0);
    });

    await test.step('an alert waits under the lock (the features are out of reach)', async () => {
      await pushAlert(page, notice('under-lock'));
      await page.waitForTimeout(1_000);
      expect((await shownAlert(page)).id).toBe('');
      await expect.poll(() => focus(page)).toBe('licence-lock/actions/3');
    });

    await test.step('the funnel: the trial began, then the lock; the step and its time only', async () => {
      await page.evaluate(() => window.__LABLO_TEST__?.sendTelemetry());
      await expect.poll(() => config.telemetry.posts.length).toBeGreaterThan(posts);
      const funnel = funnelEvents(posts).filter((e) => e.step === 'trial_start' || e.step === 'locked');
      expect(funnel.map((e) => e.step).sort()).toEqual(['locked', 'trial_start']);
      for (const event of funnel) expect(event.keys).toEqual(['at', 'kind', 'step']);
    });

    await test.step('a check that answers a Home: the card goes, the live list is back', async () => {
      config.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 1 };
      await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence-lock/actions/2');
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      await expect(page.getByTestId('channels')).toBeVisible();
      expect((await licence(page))?.state).toBe('licensed');
      // The alert that waited shows now.
      await expectShown(page, 'under-lock');
      await remote.press('OK');
      await expectAnswer(page, 'under-lock', 'ok');
    });

    await test.step('locked again with Search open (search.js, step 96r0): the card covers it', async () => {
      await remote.go('BLUE', 'search/field/0');
      config.licence.next = { state: 'locked' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('search-screen')).toHaveCount(0);
    });

    expect(errors).toEqual([]);
  });

  test(`a blocked TV (step 94c4): its card with the TV ID and no Buy, still blocked offline past its hold, the ID on Licence and About, then a trial plays (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // No days' grace: past its hold, a locked token that isn't blocked would read `unchecked`.
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY, 0) })));
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY };
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    const tvId = (await licence(page))?.tvId ?? '';
    expect(tvId).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{3}-[0-9A-Z]{3}$/);
    const idLine = words['licence.tvIdLine'].replace('{id}', tvId);

    await test.step('the server says blocked: "This TV is blocked", why, where to write, the TV ID; only "Check now" and Settings, on "Check now"', async () => {
      config.licence.next = { state: 'locked', blocked: true, why: 'notice', holdMs: 6_000 };
      await expect.poll(() => checkNow(page).then((v) => v?.reason ?? null), { timeout: 15_000 }).toBe('blocked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'blocked');
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.blockedTitle']);
      // The reason the token names, and where to write (legal Task 13).
      expect(await text(page, 'licence-lock-line')).toBe(words['licence.blockedNotice']);
      expect(await text(page, 'licence-lock-write')).toContain(LEGAL_CONTACT);
      expect(await text(page, 'licence-lock-tv-id')).toBe(idLine);
      await expect(page.getByTestId('lock-buy')).toHaveCount(0);
      await expect(page.getByTestId('lock-have')).toHaveCount(0);
      expect([await text(page, 'lock-check'), await text(page, 'lock-settings')]).toEqual([words['licence.check'], words['settings.open']]);
      await expect(page.getByTestId('channels')).toHaveCount(0);
      await page.screenshot({ path: path.join(SHOTS, `licence-lock-${tag}-blocked.png`) });
    });

    await test.step('offline past the token\'s hold: still blocked, not "couldn\'t check"', async () => {
      config.licence.next = null;
      // The hold is 6 s from the answer: wait it out, then a check that fails reads the kept token.
      await page.waitForTimeout(7_000);
      const view = await checkNow(page);
      expect([view?.state, view?.reason, view?.why]).toEqual(['locked', 'blocked', 'notice']);
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'blocked');
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.blockedTitle']);
      expect(await text(page, 'licence-lock-line')).toBe(words['licence.blockedNotice']);
    });

    await test.step('Settings › Licence: why, the TV ID, only "Check now" and Close; About shows the TV ID; Back returns to the card', async () => {
      await remote.go(next, 'licence-lock/actions/1');
      await remote.go('OK', SETTINGS_FIRST);
      await toSettingsRow(remote, 'licence');
      await remote.go('OK', 'licence/actions/0');
      await expect(page.getByTestId('licence')).toHaveAttribute('data-reason', 'blocked');
      expect(await text(page, 'licence-line')).toContain(words['licence.blockedNotice']);
      expect(await text(page, 'licence-line')).toContain(LEGAL_CONTACT);
      expect(await text(page, 'licence-tv-id')).toBe(idLine);
      await expect(page.getByTestId('licence-buy')).toHaveCount(0);
      await expect(page.getByTestId('licence-join')).toHaveCount(0);
      await expect(page.getByTestId('licence-make')).toHaveCount(0);
      expect([await text(page, 'licence-check'), await text(page, 'licence-close')]).toEqual([words['licence.check'], words['action.close']]);
      await page.screenshot({ path: path.join(SHOTS, `licence-page-${tag}-blocked.png`) });
      await goSettingsRow(remote, 'BACK', 'licence');
      await fromSettingsRow(remote, 'licence', 'about');
      await remote.go('OK', 'about/rows/0');
      await remote.go('OK', 'about-info/actions/0');
      expect(await text(page, 'about-tv-id')).toBe(`${words['settings.tvId']} ${tvId}`);
      await expect(page.getByTestId('about-tv-id').locator('[dir=ltr]')).toHaveText(tvId);
      await page.screenshot({ path: path.join(SHOTS, `about-info-${tag}-tv-id.png`) });
      await remote.go('BACK', 'about/rows/0');
      await goSettingsRow(remote, 'BACK', 'about');
      await remote.go('BACK', 'licence-lock/actions/1');
    });

    await test.step('unblocked: "Check now" takes a trial\'s token, the live list is back', async () => {
      config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY };
      await remote.go(tag === 'ar' ? 'RIGHT' : 'LEFT', 'licence-lock/actions/0');
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      expect((await licence(page))?.state).toBe('trial');
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '12');
    });

    expect(errors).toEqual([]);
  });

  test(`not checked for too long: the card on "Check now", which fails, then lifts the lock (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // No days' grace: a token past its hold locks at once where the rule locks.
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY, 0) })));
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY, holdMs: 6_000 };
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
    // On the guide (a covered screen) when the lock comes.
    await remote.press('GREEN');
    await expect.poll(() => focus(page)).toMatch(/^guide\//);
    // The server goes away; the token's hold ends.
    config.licence.next = null;

    await test.step('the card over the guide says Lablo needs the internet, on "Check now" (first and teal), Buy last', async () => {
      await expect.poll(() => focus(page), { timeout: 30_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('guide-screen')).toHaveCount(0);
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
      // Step 96k3 (T4): about the internet, not the licence.
      expect(await text(page, 'licence-lock-title')).toBe(words['lock.offlineTitle']);
      expect(await text(page, 'licence-lock-line')).toBe(words['licence.unchecked']);
      expect(await page.locator('.licence__buttons [data-testid]').evaluateAll((all) => all.map((one) => one.getAttribute('data-testid')))).toEqual(['lock-check', 'lock-connection', 'lock-have', 'lock-settings', 'lock-buy']);
      expect(await text(page, 'lock-connection')).toBe(words['lock.connection']);
      // The card's one primary button is "Check now", focused: the theme's focus fill (Buy is plain).
      await expect(page.getByTestId('lock-check')).toHaveClass(/z-button--primary/);
      await expect(page.locator('.licence__buttons .z-button--primary')).toHaveCount(1);
      // (Polled: the focus look fades in.)
      await expect
        .poll(() =>
          page.evaluate(() => {
            const div = document.createElement('div');
            div.style.background = 'var(--color-focus)';
            document.body.appendChild(div);
            const focusFill = getComputedStyle(div).backgroundColor;
            div.remove();
            return getComputedStyle(document.querySelector('[data-testid=lock-check]')!).backgroundColor === focusFill;
          }),
        )
        .toBe(true);
      await page.screenshot({ path: path.join(SHOTS, `licence-lock-${tag}-unchecked.png`) });
    });

    await test.step('"Check the connection" opens Settings\' check over the card; Back returns to the card on it', async () => {
      await remote.go(next, 'licence-lock/actions/1');
      await remote.go('OK', 'connection-check/actions/0');
      await expect(page.getByTestId('connection-internet')).toBeVisible();
      await expect(page.getByTestId('settings')).toHaveCount(0);
      await expect(page.getByTestId('licence-lock')).toHaveCount(0);
      await remote.go('BACK', 'licence-lock/actions/1');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-reason', 'unchecked');
      await remote.go(next === 'RIGHT' ? 'LEFT' : 'RIGHT', 'licence-lock/actions/0');
    });

    await test.step('"Check now" fails (503): Lablo still can\'t reach the internet; then a trial\'s token lifts the lock', async () => {
      await remote.press('OK');
      await expect(page.getByTestId('licence-lock')).toHaveAttribute('data-check', 'failed', { timeout: 15_000 });
      expect(await text(page, 'licence-lock-check-line')).toBe(words['lock.stillOffline']);
      config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY };
      await remote.press('OK');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toMatch(/^live\//);
      expect((await licence(page))?.state).toBe('trial');
      await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '12');
    });

    expect(errors).toEqual([]);
  });

  test(`locked at start: the card at once after a reload, and the channel watched last doesn't play (${locale})`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    // Every screen on top, as the test hook's focus path, from each page load on (polled every 5 ms).
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __screens: string[] }).__screens = seen;
      setInterval(() => {
        const path = window.__LABLO_TEST__?.focusPath() ?? '';
        if (path !== '' && seen[seen.length - 1] !== path) seen.push(path);
      }, 5);
    });
    const screens = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __screens: string[] }).__screens.slice());
    config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
    config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY };
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}&api=${encodeURIComponent(config.origin)}`);
    await settled(live);
    await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');

    await test.step('a channel plays; the lock comes: the player closes under the card', async () => {
      await remote.press('OK');
      await expect.poll(() => focus(page)).toMatch(/^player\//);
      config.licence.next = { state: 'locked' };
      await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
      await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
      await expect(page.getByTestId('player')).toHaveCount(0);
      // The player closed, not only covered: the page is opaque again.
      await expect(page.locator('html')).toHaveAttribute('data-player', 'off');
      // (The recorder saw the player: it would see it after the reload too.)
      expect((await screens()).some((s) => s.startsWith('player/'))).toBe(true);
    });

    await test.step('after a reload: the card from the first paint (never the live list), and the channel watched last never opens', async () => {
      await page.reload();
      await expect.poll(() => focus(page), { timeout: 20_000 }).toBe('licence-lock/actions/0');
      // The worker's answer comes after: locked still.
      await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('locked');
      await page.waitForTimeout(1_000);
      await expect.poll(() => focus(page)).toBe('licence-lock/actions/0');
      // (Before the config schedule set its answer and policy together, the first licence run went without a policy: exempt,
      // and the live list showed for a moment.)
      const seen = await screens();
      expect(seen.filter((s) => /^(live|player)\//.test(s))).toEqual([]);
      expect(seen[seen.length - 1]).toBe('licence-lock/actions/0');
    });

    expect(errors).toEqual([]);
  });
}

test('the keyboard\'s "Phone" key (step 96x): on Search, but not on the voucher\'s field over the lock, where Phone remote can\'t open', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  config.serve(devSignedAnswer(doc({ licence: lockingLicence(12, Date.now() - DAY) })));
  config.licence.next = { state: 'trial', trialEnds: Date.now() + 12 * DAY };
  const query = `locale=en-US&api=${encodeURIComponent(config.origin)}`;
  await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, query));
  // Onboarded on the desktop's keyboard, then the TV starts again with its own.
  await page.goto(`/?${query}&keyboard=own`);
  await expect.poll(() => focus(page), { timeout: 20_000 }).toMatch(/^live\//);
  await settled(page.getByTestId('live'));
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('trial');
  const keyboard = page.locator('.z-kbd');
  const phoneKey = page.locator(`.z-kbd__key:has(path[d="${KEY_ICONS['phone']}"])`);

  await remote.go('UP', 'live/header/0');
  for (let i = 1; i <= 4; i += 1) await remote.go('RIGHT', `live/header/${i}`);
  await remote.go('OK', 'search/field/0');
  await remote.press('OK');
  await expect(keyboard).toBeVisible();
  await expect(phoneKey).toHaveCount(1);
  await remote.press('BACK');
  await expect(keyboard).toHaveCount(0);

  config.licence.next = { state: 'locked' };
  await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('locked');
  await expect.poll(() => focus(page), { timeout: 15_000 }).toBe('licence-lock/actions/0');
  await remote.go('OK', 'licence-buy/offers/1');
  await remote.go('DOWN', 'licence-buy/actions/0');
  await remote.go('OK', 'licence-voucher/field/0');
  await remote.press('OK');
  await expect(keyboard).toBeVisible();
  await expect(keyboard.locator('.z-kbd__key').first()).toBeVisible();
  await expect(phoneKey).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('per store and country: a rule for another country or platform leaves the TV exempt; one for its country from a later day asks about the trial at the next start, then counts it from that day', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const block = (match: Record<string, unknown>, from: number) => ({ rules: [{ id: 'e2e-store', match, lock: true, from }], trialDays: 12, graceDays: 7, tokenKeys: [devLicenceTokenKey()] });
  // The e2e config server's country is AE.
  config.serve(devSignedAnswer(doc({ licence: block({ countries: ['US'] }, Date.now() - DAY) })));
  const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=en-US&api=${encodeURIComponent(config.origin)}`);
  await settled(live);
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 20_000 }).toBe('exempt');
  await expect(page.getByTestId('live-licence')).toHaveCount(0);

  // Another store's rule (webOS): exempt still.
  config.serve(devSignedAnswer(doc({ licence: block({ platform: 'webos' }, Date.now() - DAY) })));
  await page.evaluate(() => window.__LABLO_TEST__?.refreshConfig());
  await expect.poll(() => checkNow(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('exempt');

  // This TV's country, the lock on from two days on: the 12 days count from then (14 left).
  config.serve(devSignedAnswer(doc({ licence: block({ countries: ['AE'] }, Date.now() + 2 * DAY) })));
  // It was never asked about a trial (no rule locked it at setup), so it stays open until its next start, which asks first.
  await page.evaluate(() => window.__LABLO_TEST__?.refreshConfig());
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lablo.trial.ask')), { timeout: 15_000 }).toBe('1');
  expect((await checkNow(page))?.state).toBe('exempt');
  await page.reload();
  await remote.expectFocus('trial/actions/0');
  await expect(page.getByTestId('live')).toHaveCount(0);
  await remote.press('OK');
  await expect(live).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  await remote.expectFocus('live/channels/0');
  await expect.poll(() => licence(page).then((v) => v?.state ?? null), { timeout: 15_000 }).toBe('trial');
  await expect(page.getByTestId('live-licence')).toHaveAttribute('data-days', '14');
  expect(await page.evaluate(() => localStorage.getItem('lablo.trial.ask'))).toBeNull();
  await expect(page.getByTestId('licence-lock')).toHaveCount(0);
  expect(errors).toEqual([]);
});
