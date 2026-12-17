import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ABROAD_VERSION, POLICY_VERSION, TERMS_VERSION } from '@lablo/protocol/legal-version';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { legalDoc } from '../packages/protocol/src/legal';
import { devSignedAnswer } from '../tools/engines/src/config';
import { LICENCE_CHECK_PATH, lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addM3uAndWatch, settled, trackErrors } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';
import { storedAnswers, textsOnTv } from './tv-answers';

/**
 * The agreement to the terms of use, by keys, in the app's four languages:
 * - **A new TV**: the ten key points come after the language and before anything else, the first one
 *   focused; each is whole on the screen when it has the focus; "Read everything" shows every section
 *   of the terms; our servers are asked for nothing but the config until "I agree"; what was agreed
 *   to is kept with its version and language, and isn't asked again.
 * - **The terms changed** (the kept version is an older one), Larger text on: a TV without a licence
 *   may say "Not now" for 30 days, and then has to agree or leave; one with a licence may keep the old
 *   terms, and isn't asked again.
 * - **Egypt**: whether its data may be kept abroad is a question of its own; a "no" keeps the TV out
 *   and sends nothing, a yes goes with the agreement in the licence check, until an answer says it came.
 * - **The privacy policy changed**: told once, with nothing to agree to.
 * Screenshots: artifacts/screenshots/agree-*.png.
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const DAY = 86_400_000;
const PLAYLIST = '#EXTM3U\n#EXTINF:-1 tvg-id="news" group-title="News",Family News\nhttp://127.0.0.1:9/live/1.ts\n#EXTINF:-1 tvg-id="films" group-title="Films",Film Night\nhttp://127.0.0.1:9/live/2.ts\n';
/** Terms from before today's. */
const OLDER = '2026-01-01';

let server: ConfigServer;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});
test.beforeEach(async () => {
  server = await startConfigServer('');
  // The lock on for every TV since yesterday, 42 days of trial, Lablo offered in these countries.
  server.serve(devSignedAnswer(doc({ licence: lockingLicence(42, Date.now() - DAY), offer: { countries: ['EG', 'SA', 'US'] } })));
  server.file('/list.m3u', PLAYLIST, 'audio/x-mpegurl');
});
test.afterEach(() => server.close());

const said = async (page: Page, id: string): Promise<string> => stripIsolates((await page.getByTestId(id).textContent()) ?? '');

async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(SHOTS, `agree-${name}.png`), animations: 'disabled' });
}

/** The buttons beside the points, in order, by what each does. */
const buttons = (page: Page): Promise<string[]> => page.locator('.agree__buttons > *').evaluateAll((nodes) => nodes.map((node) => (node.getAttribute('data-testid') ?? '').replace('agree-', '')));

/** The focused point is whole inside the list, and every box of the screen inside the safe area. */
async function pointShows(page: Page, index: number): Promise<void> {
  const at = await page.evaluate(() => {
    const list = document.querySelector('[data-testid=agree-points]')!.getBoundingClientRect();
    const all = Array.from(document.querySelectorAll('[data-testid=agree-point]'));
    const focused = all.findIndex((point) => point.getAttribute('data-state') === 'focused');
    const row = all[focused]!.getBoundingClientRect();
    return { focused, above: row.top - list.top, below: list.bottom - row.bottom };
  });
  expect(at.focused).toBe(index);
  expect(at.above, `point ${index + 1}'s top`).toBeGreaterThanOrEqual(-1);
  expect(at.below, `point ${index + 1}'s bottom`).toBeGreaterThanOrEqual(-1);
}

/** Everything around the list is inside the safe area, and the side's parts, top to bottom, don't cover each other. */
async function sideFits(page: Page): Promise<void> {
  const boxes = await page.evaluate(() =>
    ['[data-testid=onboarding-title]', '[data-testid=agree-points]', '[data-testid=agree-declare]', '[data-testid=agree-note]', '.agree__buttons', '[data-testid=agree-qr]', '[data-testid=agree-scan]'].flatMap((selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return r === undefined ? [] : [{ selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom }];
    }),
  );
  for (const box of boxes) {
    expect(box.left, box.selector).toBeGreaterThanOrEqual(96);
    expect(box.top, box.selector).toBeGreaterThanOrEqual(54);
    expect(box.right, box.selector).toBeLessThanOrEqual(1824.5);
    expect(box.bottom, box.selector).toBeLessThanOrEqual(1026.5);
  }
  const side = boxes.slice(2);
  expect(side.length).toBe(4);
  for (let i = 1; i < side.length; i += 1) expect(side[i]!.top, `${side[i]!.selector} under ${side[i - 1]!.selector}`).toBeGreaterThanOrEqual(side[i - 1]!.bottom);
}

/** The start's next screen, for a TV that is asked something. */
async function asked(page: Page, remote: RemoteDriver, focus: string): Promise<void> {
  await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await remote.expectFocus(focus, 20_000);
}

async function onLive(page: Page, remote: RemoteDriver): Promise<void> {
  await expect(page.getByTestId('live')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 });
  await remote.expectFocus('live/channels/0', 20_000);
}

const LANGUAGES = [
  { locale: 'en-US', tag: 'en', words: ENGLISH, at: 0 },
  { locale: 'ar-SA', tag: 'ar', words: AR, at: 1 },
  { locale: 'fr-CA', tag: 'fr', words: FR, at: 2 },
  { locale: 'es-US', tag: 'es', words: ES, at: 3 },
] as const;

for (const { locale, tag, words, at } of LANGUAGES) {
  const rtl = tag === 'ar';
  const end = rtl ? 'LEFT' : 'RIGHT';
  const start = rtl ? 'RIGHT' : 'LEFT';

  test(`a new TV reads the ten points, or all of the terms, and nothing is sent before "I agree" (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const url = `/?device=e2e-agree-${tag}&api=${encodeURIComponent(server.origin)}&locale=${locale}`;

    await test.step('the points, one by one', async () => {
      await page.goto(url);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      await remote.expectFocus(`language/languages/${at}`);
      await remote.go('OK', 'agree/points/0');
      expect(await said(page, 'onboarding-title')).toBe(words['agree.title']);
      await expect(page.getByTestId('agree-point')).toHaveCount(10);
      expect(await buttons(page)).toEqual(['agree', 'read']);
      await expect(page.getByTestId('agree-note')).toHaveCount(0);
      await expect(page.getByTestId('agree-qr')).toHaveAttribute('data-link', `${server.origin}/terms?lang=${tag}`);
      // An OK on a point agrees to nothing.
      await remote.press('OK');
      await remote.expectFocus('agree/points/0');
      expect(await misfits(page, '.agree__side')).toEqual([]);
      await sideFits(page);
      await page.waitForTimeout(300);
      await shoot(page, tag);
      for (let n = 1; n < 10; n += 1) {
        await remote.go('DOWN', `agree/points/${n}`);
        await pointShows(page, n);
      }
      await page.waitForTimeout(300);
      await shoot(page, `${tag}-end`);
      for (let n = 8; n >= 0; n -= 1) {
        await remote.go('UP', `agree/points/${n}`);
        await pointShows(page, n);
      }
    });

    await test.step('"Read everything": every section, and back on its button', async () => {
      await remote.go(end, 'agree/actions/0');
      await page.waitForTimeout(300);
      await shoot(page, `${tag}-button`);
      await remote.go('DOWN', 'agree/actions/1');
      await remote.go('OK', 'about-doc/actions/1');
      const { title, sections } = legalDoc(tag, 'terms');
      expect(await said(page, 'about-doc-title')).toBe(stripIsolates(title));
      for (let n = 0; n < sections.length; n += 1) {
        await expect(page.getByTestId('about-doc')).toHaveAttribute('data-page', String(n));
        expect(await said(page, 'about-heading')).toBe(stripIsolates(sections[n]!.heading));
        expect(await misfits(page), `section ${n + 1}`).toEqual([]);
        if (n === 0) {
          // Drawn as Settings draws it: the page under the dots, its buttons at the bottom, apart.
          const drawn = await page.evaluate(() => {
            const box = (id: string): DOMRect => document.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect();
            const [one, two] = [box('about-previous'), box('about-next')].sort((a, b) => a.left - b.left);
            return { title: box('about-doc-title').top - box('step-dots').bottom, bottom: box('about-close').bottom, gap: two!.left - one!.right };
          });
          expect(drawn.title).toBeGreaterThan(0);
          expect(drawn.title).toBeLessThan(60);
          expect(drawn.bottom).toBeGreaterThan(1000);
          expect(drawn.gap).toBeGreaterThanOrEqual(12);
          await shoot(page, `${tag}-doc`);
        }
        await remote.press('OK');
      }
      await remote.go('BACK', 'agree/actions/1');
      await remote.go(start, 'agree/points/0');
    });

    // Nothing asked of our servers but the config, and nothing kept as agreed.
    await appIdle(page);
    expect(server.licence.requests).toEqual([]);
    expect(server.backup.requests).toEqual([]);
    expect((await storedAnswers(page)).agreed).toBeUndefined();

    await test.step('"I agree": kept with its version and language; the next start goes on after it', async () => {
      const before = Date.now();
      // (The buttons keep the one last focused.)
      await remote.go(end, 'agree/actions/1');
      await remote.go('UP', 'agree/actions/0');
      await remote.go('OK', 'used/rows/0');
      const kept = { lang: tag, at: expect.any(Number), sentFor: null };
      await expect.poll(() => storedAnswers(page)).toEqual({ v: 1, agreed: { version: TERMS_VERSION, ...kept }, policy: { version: POLICY_VERSION, ...kept } });
      expect((await storedAnswers(page)).agreed!.at).toBeGreaterThanOrEqual(before);
      await page.goto(url);
      await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
      await remote.expectFocus(`language/languages/${at}`);
      await remote.go('OK', 'used/rows/0');
    });
    expect(errors).toEqual([]);
  });

  test(`changed terms on a TV without a licence, Larger text: "Not now" for 30 days, then "I agree" or "Exit" (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const exits: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('exitApp()')) exits.push(message.text());
    });
    const remote = new RemoteDriver(page);
    const query = `device=e2e-agree-${tag}&api=${encodeURIComponent(server.origin)}&locale=${locale}`;
    const large = { player: { options: { largeText: 'on' } } };
    /** The next start, after `texts` were written. */
    const startWith = async (texts: Parameters<typeof textsOnTv>[1]): Promise<void> => {
      await appIdle(page);
      await textsOnTv(page, texts);
      await restartWith(page, large, `/?${query}`);
    };
    const trial = { state: 'trial', trialEnds: Date.now() + 40 * DAY } as const;
    server.licence.next = trial;
    await settled(await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query));
    const first = (await storedAnswers(page)).agreed!;

    await test.step('the change: "Not now" goes on, and isn’t asked again while the days run', async () => {
      await startWith({ agreed: { version: OLDER } });
      await asked(page, remote, 'agree/points/0');
      await expect(page.getByTestId('agree')).toHaveAttribute('data-due', 'changed');
      await expect(page.getByTestId('agree')).toHaveAttribute('data-licensed', 'false');
      expect(await said(page, 'onboarding-title')).toBe(words['agree.changedTitle']);
      expect(await buttons(page)).toEqual(['agree', 'later', 'read']);
      await expect(page.getByTestId('agree-qr')).toHaveCount(0);
      await expect(page.getByTestId('agree-scan')).toContainText('/terms');
      await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
      await page.waitForTimeout(300);
      await shoot(page, `${tag}-changed-large`);
      expect(await misfits(page, '.agree__side')).toEqual([]);
      await sideFits(page);
      for (let n = 1; n < 10; n += 1) {
        await remote.go('DOWN', `agree/points/${n}`);
        await pointShows(page, n);
      }
      await remote.go(end, 'agree/actions/0');
      await remote.go('DOWN', 'agree/actions/1');
      await remote.press('OK');
      await onLive(page, remote);
      const now = await storedAnswers(page);
      expect(now.later).toEqual({ version: TERMS_VERSION, lang: tag, at: expect.any(Number), sentFor: null });
      expect(now.agreed!.version).toBe(OLDER);
      await startWith({});
      await onLive(page, remote);
      await expect(page.getByTestId('onboarding')).toHaveCount(0);
    });

    await test.step('the days over: "Exit" leaves, "I agree" goes on', async () => {
      await startWith({ later: { at: Date.now() - 31 * DAY } });
      await asked(page, remote, 'agree/points/0');
      await expect(page.getByTestId('agree')).toHaveAttribute('data-due', 'over');
      expect(await buttons(page)).toEqual(['agree', 'read', 'exit']);
      await page.waitForTimeout(300);
      await shoot(page, `${tag}-over-large`);
      expect(await misfits(page, '.agree__side')).toEqual([]);
      await sideFits(page);
      await remote.go(end, 'agree/actions/0');
      await remote.go('DOWN', 'agree/actions/1');
      await remote.go('DOWN', 'agree/actions/2');
      expect(exits).toEqual([]);
      await remote.press('OK');
      await expect.poll(() => exits.length).toBe(1);
      await remote.go('UP', 'agree/actions/1');
      await remote.go('UP', 'agree/actions/0');
      await remote.press('OK');
      await onLive(page, remote);
      const now = (await storedAnswers(page)).agreed!;
      expect(now).toMatchObject({ version: TERMS_VERSION, lang: tag });
      expect(now.at).toBeGreaterThan(first.at);
    });
    expect(errors.filter((e) => !/Failed to load resource|ERR_UNSAFE_PORT/.test(e))).toEqual([]);
  });

  test(`Egypt: the data's country is a question of its own, a "no" keeps the TV out and sends nothing (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const query = `device=e2e-abroad-${tag}&api=${encodeURIComponent(server.origin)}&locale=${locale}&store-country=EG`;

    await page.goto(`/?${query}`);
    await expect(page.getByTestId('onboarding')).toHaveAttribute('data-ready', 'true');
    await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.config()?.status ?? null)).toBe('fresh');
    await remote.expectFocus(`language/languages/${at}`);
    await remote.go('OK', 'agree/points/0');
    // Egypt's own refund line, and no other country's.
    await expect(page.locator('.agree__line')).toHaveCount(1);
    await remote.go(end, 'agree/actions/0');
    await remote.go('OK', 'abroad/actions/0');
    expect(await said(page, 'onboarding-title')).toBe(words['abroad.title']);
    expect(await misfits(page)).toEqual([]);
    await page.waitForTimeout(300);
    await shoot(page, `${tag}-abroad`);
    await remote.go(end, 'abroad/actions/1');
    await remote.go('OK', 'abroad-no/actions/0');
    expect(await said(page, 'onboarding-title')).toBe(words['abroad.noTitle']);
    expect(await misfits(page)).toEqual([]);
    await page.waitForTimeout(300);
    await shoot(page, `${tag}-abroad-no`);
    await page.evaluate(() => document.documentElement.setAttribute('data-large-text', 'on'));
    expect(await misfits(page)).toEqual([]);
    await remote.go('OK', 'abroad/actions/1');
    expect(await misfits(page)).toEqual([]);
    await page.evaluate(() => document.documentElement.removeAttribute('data-large-text'));
    await appIdle(page);
    expect((await storedAnswers(page)).abroad).toBeUndefined();
    expect(server.licence.requests).toEqual([]);
    expect(server.backup.requests).toEqual([]);
    await remote.go(start, 'abroad/actions/0');
    await remote.go('OK', 'used/rows/0');
    await expect.poll(async () => (await storedAnswers(page)).abroad).toEqual({ version: ABROAD_VERSION, lang: tag, at: expect.any(Number), sentFor: null });

    expect(errors.filter((e) => !/Failed to load resource|ERR_UNSAFE_PORT/.test(e))).toEqual([]);
  });
}

test('both answers go with the licence check, again until one says they came, and never after', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = `device=e2e-abroad-sent&api=${encodeURIComponent(server.origin)}&locale=en-US&store-country=EG`;
  const checks = (): { agreed?: unknown; abroad?: unknown; storeCountry?: unknown }[] => server.licence.requests.filter((r) => r.path === LICENCE_CHECK_PATH).map((r) => r.body as object);
  server.licence.next = { status: 503 };
  await settled(await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query));
  await expect.poll(() => checks().length).toBeGreaterThan(0);
  const both = { storeCountry: 'EG', agreed: { version: TERMS_VERSION, lang: 'en', at: expect.any(Number) }, abroad: { version: ABROAD_VERSION, lang: 'en', at: expect.any(Number) } };
  expect(checks().at(-1)).toMatchObject(both);
  expect((await storedAnswers(page)).agreed!.sentFor).toBeNull();
  // The next check is answered.
  server.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  let before = checks().length;
  await page.evaluate(() => window.__LABLO_TEST__!.checkLicence());
  expect(checks().length).toBeGreaterThan(before);
  expect(checks().at(-1)).toMatchObject(both);
  await expect.poll(async () => [(await storedAnswers(page)).agreed!.sentFor, (await storedAnswers(page)).abroad!.sentFor]).toEqual([expect.any(String), expect.any(String)]);
  // And now it is there: the check brings neither.
  before = checks().length;
  await page.evaluate(() => window.__LABLO_TEST__!.checkLicence());
  expect(checks().length).toBeGreaterThan(before);
  expect(checks().at(-1)).not.toHaveProperty('agreed');
  expect(checks().at(-1)).not.toHaveProperty('abroad');
  expect(errors.filter((e) => !/Failed to load resource|ERR_UNSAFE_PORT/.test(e))).toEqual([]);
});

test('Egypt known from an earlier start: the next one asks about the data before it sends anything, though the store has not answered', async ({ page }) => {
  test.setTimeout(120_000);
  const remote = new RemoteDriver(page);
  const query = `device=e2e-abroad-late&api=${encodeURIComponent(server.origin)}&locale=en-US`;
  server.licence.next = { state: 'trial', trialEnds: Date.now() + 40 * DAY };
  // Set up while the store said nothing: no question about it.
  await settled(await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query));
  expect((await storedAnswers(page)).abroad).toBeUndefined();
  await appIdle(page);
  // A start that hears "Egypt", gone before anything is answered.
  await page.goto(`/?${query}&store-country=EG`);
  await asked(page, remote, 'abroad/actions/0');
  // The next start's store is silent.
  const before = server.licence.requests.length;
  await page.goto(`/?${query}`);
  await asked(page, remote, 'abroad/actions/0');
  await page.waitForTimeout(1_000);
  expect(server.licence.requests.length).toBe(before);
  await remote.press('OK');
  await onLive(page, remote);
  expect((await storedAnswers(page)).abroad).toMatchObject({ version: ABROAD_VERSION, lang: 'en' });
  await expect.poll(() => server.licence.requests.length, { timeout: 20_000 }).toBeGreaterThan(before);
});

test('changed terms on a TV with a licence: "Keep the old terms" locks nothing and isn’t asked again; the changed policy is told once', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const remote = new RemoteDriver(page);
  const query = `device=e2e-agree-licensed&api=${encodeURIComponent(server.origin)}&locale=en-US`;
  server.licence.next = { state: 'licensed', licence: { kind: 'home' }, seats: 1 };
  await settled(await addM3uAndWatch(remote, `${server.origin.replace(/^http:\/\//, '')}/list.m3u`, query));
  await expect.poll(() => page.evaluate(() => window.__LABLO_TEST__?.licence()?.state ?? null), { timeout: 20_000 }).toBe('licensed');
  await appIdle(page);
  await textsOnTv(page, { agreed: { version: OLDER }, policy: { version: OLDER } });
  await page.goto(`/?${query}`);
  await asked(page, remote, 'agree/points/0');
  await expect(page.getByTestId('agree')).toHaveAttribute('data-licensed', 'true');
  expect(await buttons(page)).toEqual(['agree', 'old', 'read']);
  expect(await said(page, 'agree-note')).toContain(ENGLISH['agree.old']);
  expect(await misfits(page, '.agree__side')).toEqual([]);
  await sideFits(page);
  await shoot(page, 'en-changed-licensed');
  await remote.go('RIGHT', 'agree/actions/0');
  await remote.go('DOWN', 'agree/actions/1');
  // The policy's notice comes next: read it, then "OK".
  await remote.go('OK', 'policy/actions/0');
  expect(await said(page, 'onboarding-title')).toBe(ENGLISH['policy.title']);
  expect(await misfits(page)).toEqual([]);
  await shoot(page, 'en-policy');
  await remote.go('RIGHT', 'policy/actions/1');
  await remote.go('OK', 'about-doc/actions/1');
  await expect(page.getByTestId('about-doc')).toHaveAttribute('data-doc', 'privacy');
  await remote.go('BACK', 'policy/actions/1');
  await remote.go('LEFT', 'policy/actions/0');
  await remote.press('OK');
  await onLive(page, remote);
  const kept = await storedAnswers(page);
  expect(kept.kept!.version).toBe(TERMS_VERSION);
  expect(kept.agreed!.version).toBe(OLDER);
  expect(kept.policy!.version).toBe(POLICY_VERSION);
  expect(await page.evaluate(() => window.__LABLO_TEST__?.licence()?.state ?? null)).toBe('licensed');
  // Only a yes goes to the server: no check brings the old version again, nor a "no".
  for (const { body } of server.licence.requests.slice(-1)) expect(body).not.toHaveProperty('agreed');
  await appIdle(page);
  await page.goto(`/?${query}`);
  await onLive(page, remote);
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  expect(errors.filter((e) => !/Failed to load resource|ERR_UNSAFE_PORT/.test(e))).toEqual([]);
});
