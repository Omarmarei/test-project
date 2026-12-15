import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { ENGLISH } from '../apps/tv/src/i18n/english';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { arabicHelp } from '../apps/tv/src/i18n/help-ar';
import { englishHelp } from '../apps/tv/src/i18n/help-en';
import { spanishHelp } from '../apps/tv/src/i18n/help-es';
import { frenchHelp } from '../apps/tv/src/i18n/help-fr';
import type { HelpTexts } from '../apps/tv/src/settings/help-text';
import { HELP_ACTIONS, HELP_TOPICS, SUPPORT_EMAIL, helpNamesBy } from '../apps/tv/src/settings/help-text';
import { stripIsolates } from '../packages/core/src/bidi';
import { devSignedAnswer } from '../tools/engines/src/config';
import { lockingLicence } from '../tools/engines/src/licence-stand-in';
import type { ConfigServer } from './config-server';
import { doc, startConfigServer } from './config-server';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { untranslated } from './parental-steps';
import { restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { openSettings, settingsRow, toSettingsRow } from './settings-rows';
import { misfits } from './text-fit';

/**
 * Settings › "Help" (RELAY step 40c), in English, Arabic, French, Spanish (step 84e1: each page in
 * its language's own help, which came with its catalog's file) and the pseudo-locale: the last row,
 * its list of topics, and every topic's page: its words fit the safe area (nothing is clipped; a
 * page too long shows in parts of whole blocks, turned by Down and Up: step 96r1), error
 * codes and the address are left to right, the support topic carries the address and, with no
 * report sent, says there is no code yet. OK on a topic opens its page, OK on "Close" and Back
 * return to its row in the list, then to the settings' row. Then the same with "Larger text" on a
 * TV in its trial, whose list has "Your licence" too (step 96r1).
 */
const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');
const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

let app: MockServer;
let host: string;
/** Puts every TV in a trial: Settings lists "Licence", so Help has its topic. */
let config: ConfigServer;

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
  config = await startConfigServer('');
  config.serve(devSignedAnswer(doc({ kill: [], licence: lockingLicence(42, Date.now() - 86_400_000) })));
});
test.afterAll(async () => {
  await app.close();
  await config.close();
});

/**
 * The open topic's page, part by part with Down, then back up: in each part only whole blocks show,
 * inside the body; together the parts show every block once, in order. Returns how many parts.
 */
async function walkParts(page: Page, remote: RemoteDriver, topic: string): Promise<number> {
  const help = page.getByTestId('help-page');
  await expect(help).toHaveAttribute('data-part', '0');
  const parts = Number(await help.getAttribute('data-parts'));
  const seen: number[] = [];
  for (let part = 0; part < parts; part += 1) {
    if (part > 0) await remote.press('DOWN');
    await expect(help).toHaveAttribute('data-part', String(part));
    const view = await page.evaluate(() => {
      const body = document.querySelector('.help__body')!;
      const box = body.getBoundingClientRect();
      const shown: number[] = [];
      let out = 0;
      Array.from(body.children).forEach((block, i) => {
        if (getComputedStyle(block).visibility === 'hidden') return;
        shown.push(i);
        const r = block.getBoundingClientRect();
        out = Math.max(out, box.top - r.top, r.bottom - box.bottom, box.left - r.left, r.right - box.right);
      });
      return { shown, out, blocks: body.children.length };
    });
    expect(view.out, `${topic} part ${part}: a block out of the body`).toBeLessThanOrEqual(1);
    expect(view.shown.length, `${topic} part ${part}`).toBeGreaterThan(0);
    for (const i of view.shown) seen.push(i);
    if (part === parts - 1) expect(seen, `${topic}: every block once`).toEqual(Array.from({ length: view.blocks }, (_, i) => i));
  }
  await expect(page.getByTestId('help-turn')).toHaveCount(parts > 1 ? 1 : 0);
  for (let part = parts - 2; part >= 0; part -= 1) {
    await remote.press('UP');
    await expect(help).toHaveAttribute('data-part', String(part));
  }
  return parts;
}

/** The topics without the licence's (its row shows in the trial, under a lock and with a licence). */
const TOPICS = HELP_TOPICS.filter((topic) => topic !== 'licence');
/** The rows in the list's window (`SETTINGS_VISIBLE`, whose module would break root tsc here). */
const SETTINGS_WINDOW = 7;

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'fr-CA', tag: 'fr' },
  { locale: 'es-US', tag: 'es' },
  { locale: 'en-XA', tag: 'en-XA' },
] as const) {
  const words = tag === 'ar' ? AR : tag === 'en' ? ENGLISH : tag === 'fr' ? FR : tag === 'es' ? ES : null;
  // The page's own help (a title quotes no row, so any names do).
  const help: HelpTexts | null = tag === 'ar' ? arabicHelp : tag === 'en' ? englishHelp : tag === 'fr' ? frenchHelp : tag === 'es' ? spanishHelp : null;
  const titles = help === null ? null : help(helpNamesBy(() => ''));
  const next = tag === 'ar' ? 'LEFT' : 'RIGHT';

  test(`Settings › "Help": the last row, the topics and every page inside the safe area (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const live = await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`);
    await settled(live);

    await test.step('the row, first in "Help and support" above "Check the connection" (step 96d), with its name and line', async () => {
      await openSettings(remote, next);
      await toSettingsRow(remote, 'help');
      if (words !== null) {
        expect(stripIsolates((await page.locator('[data-testid=settings-help] .settings__name').textContent()) ?? '')).toBe(words['settings.help']);
        expect(stripIsolates((await page.locator('[data-testid=settings-help] .settings__hint').textContent()) ?? '')).toBe(words['settings.helpHint']);
      }
      await expect(page.getByTestId('settings-section-help')).toHaveCount(1);
      await remote.go('DOWN', settingsRow('connection'));
      await remote.go('UP', settingsRow('help'));
    });

    await test.step('its list: every topic as a row, the first one focused', async () => {
      await remote.go('OK', 'help/topics/0');
      await expect(page.getByTestId('settings')).toHaveCount(0);
      // The lock is off here, so no "Your licence"; the rows after the window's are a chevron until Down.
      await expect(page.locator('[data-testid=help] .settings__items')).toHaveAttribute('data-count', String(TOPICS.length));
      await expect(page.locator('[data-testid^=help-topic-]')).toHaveCount(SETTINGS_WINDOW);
      await expect(page.getByTestId('help-more-down')).toHaveCount(1);
      if (words !== null) expect(stripIsolates((await page.locator('.settings__title').first().textContent()) ?? '')).toBe(words['settings.help']);
      else expect(await untranslated(page, '[data-testid=settings-screen]')).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `help-list-${tag}.png`), animations: 'disabled' });
    });

    for (let i = 0; i < TOPICS.length; i++) {
      const topic = TOPICS[i]!;
      await test.step(`the page of "${topic}": its words fit, left-to-right marks stay left to right`, async () => {
        if (i > 0) await remote.go('DOWN', `help/topics/${i}`);
        await remote.go('OK', 'help-topic/actions/0');
        await expect(page.getByTestId('help-page')).toHaveAttribute('data-topic', topic);
        if (titles !== null) expect(stripIsolates((await page.getByTestId('help-title').textContent()) ?? '')).toBe(titles[topic].title);
        // Nothing is clipped: at the normal size each page shows all its words at once (the pseudo-locale's longer ones in two parts); the title and "Close" are in the safe area.
        const parts = await walkParts(page, remote, topic);
        expect(parts, `${topic} parts`).toBeLessThanOrEqual(words === null ? 2 : 1);
        const step = HELP_ACTIONS[topic];
        for (const id of step === undefined ? ['help-title', 'help-close'] : ['help-title', 'help-action', 'help-close']) {
          const box = await page.getByTestId(id).boundingBox();
          expect(box, id).not.toBeNull();
          expect(box!.x, id).toBeGreaterThanOrEqual(SAFE.left);
          expect(box!.y, id).toBeGreaterThanOrEqual(SAFE.top);
          expect(box!.x + box!.width, id).toBeLessThanOrEqual(SAFE.right);
          expect(box!.y + box!.height, id).toBeLessThanOrEqual(SAFE.bottom);
        }
        if (words !== null) expect(await page.getByTestId('help-close').textContent()).toBe(words['action.close']);
        // Codes and the address are left to right whatever the page's direction.
        const dirs = await page.evaluate(() => Array.from(document.querySelectorAll('.help__term--code, .help__address')).map((e) => e.getAttribute('dir')));
        for (const dir of dirs) expect(dir).toBe('ltr');
        if (words === null) expect(await untranslated(page, '[data-testid=settings-screen]')).toEqual([]);
        await page.screenshot({ path: path.join(SHOTS, `help-${topic}-${tag}.png`), animations: 'disabled' });
        if (topic === 'codes') {
          expect(dirs).toHaveLength(13);
          expect(stripIsolates((await page.locator('[data-testid=help-item-0] .help__term').textContent()) ?? '')).toBe('PRV-AUTH');
        }
        if (topic === 'support') {
          expect(stripIsolates((await page.getByTestId('help-mail').textContent()) ?? '')).toContain(SUPPORT_EMAIL);
          // No report was sent: no code yet (the code itself is the unit test's).
          await expect(page.getByTestId('help-code')).toBeVisible();
          await expect(page.getByTestId('help-code-value')).toHaveCount(0);
        }
        // The topic's own button comes first (step 96r2): "Sources" and the check open over the page, and Back returns to it.
        if (step === 'sources' || step === 'connection') {
          await remote.press('OK');
          await expect(page.getByTestId(step)).toBeVisible();
          await remote.go('BACK', 'help-topic/actions/0');
        }
        if (step !== undefined) await remote.go(next, 'help-topic/actions/1');
        await remote.go('OK', `help/topics/${i}`);
      });
    }

    await test.step('Back returns to the settings row', async () => {
      await remote.go('BACK', settingsRow('help'));
    });

    expect(errors).toEqual([]);
  });
}

for (const { locale, tag } of [
  { locale: 'en-US', tag: 'en' },
  { locale: 'ar-SA', tag: 'ar' },
  { locale: 'fr-CA', tag: 'fr' },
  { locale: 'es-US', tag: 'es' },
] as const) {
  test(`Help with "Larger text" in a trial: every topic, in parts where it is long (${locale})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    const start = `locale=${locale}&api=${encodeURIComponent(config.origin)}`;
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, start));
    await restartWith(page, { player: { options: { largeText: 'on' } } }, `/?${start}`);
    await settled(page.getByTestId('live'));
    await expect(page.locator('html')).toHaveAttribute('data-large-text', 'on');
    await openSettings(remote, tag === 'ar' ? 'LEFT' : 'RIGHT');
    await toSettingsRow(remote, 'help');
    await remote.go('OK', 'help/topics/0');
    await expect(page.locator('[data-testid=help] .settings__items')).toHaveAttribute('data-count', String(HELP_TOPICS.length));
    let long = 0;
    for (let i = 0; i < HELP_TOPICS.length; i++) {
      const topic = HELP_TOPICS[i]!;
      await test.step(`the page of "${topic}"`, async () => {
        if (i > 0) await remote.go('DOWN', `help/topics/${i}`);
        expect(await misfits(page, '[data-testid=help]'), `the list at ${topic}`).toEqual([]);
        if (i === HELP_TOPICS.length - 1) await page.screenshot({ path: path.join(SHOTS, `help-large-list-${tag}.png`), animations: 'disabled' });
        await remote.go('OK', 'help-topic/actions/0');
        await expect(page.getByTestId('help-page')).toHaveAttribute('data-topic', topic);
        const parts = await walkParts(page, remote, topic);
        if (parts > 1) long += 1;
        // "Close" and the line beside it stay in the safe area.
        const step = HELP_ACTIONS[topic];
        for (const id of ['help-close'].concat(parts > 1 ? ['help-turn'] : [], step === undefined ? [] : ['help-action'])) {
          const box = (await page.getByTestId(id).boundingBox())!;
          expect(box.x, id).toBeGreaterThanOrEqual(SAFE.left);
          expect(box.x + box.width, id).toBeLessThanOrEqual(SAFE.right);
          expect(box.y + box.height, id).toBeLessThanOrEqual(SAFE.bottom);
        }
        await page.screenshot({ path: path.join(SHOTS, `help-large-${topic}-${tag}.png`), animations: 'disabled' });
        if (step !== undefined) await remote.go(tag === 'ar' ? 'LEFT' : 'RIGHT', 'help-topic/actions/1');
        await remote.go('OK', `help/topics/${i}`);
      });
    }
    // The codes' thirteen lines never fit at once at this size.
    expect(long).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
