import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { MockServer } from '../apps/mock-provider/src/server';
import { P, U, listen, mock } from '../apps/mock-provider/test/helpers';
import { AR } from '../apps/tv/src/i18n/ar';
import { EN } from '../apps/tv/src/i18n/en';
import { ES } from '../apps/tv/src/i18n/es';
import { FR } from '../apps/tv/src/i18n/fr';
import { stripIsolates } from '../packages/core/src/bidi';
import { addXtreamAndWatch, settled, trackErrors } from './onboard';
import { appIdle, restartWith } from './profile-edit';
import { RemoteDriver } from './remote-driver';
import { misfits } from './text-fit';

const SHOTS = path.resolve(import.meta.dirname, '../artifacts/screenshots');

/**
 * The Guide tab on a phone (RELAY step 103e1): the guide drawn for touch over the TV's guide
 * screen (hidden under it), one channel's day as a list. The days are chips, the channels near the
 * one shown a strip; each moves the TV guide's own cursor, and a tap on a programme is OK on its
 * cell (on air: the Start over menu with catch-up, else the player; the rest: its details). The
 * details and the on-air menu are sheets over the touch guide (step 103e2), their buttons the TV
 * dialog's own. The focus ids stay the TV's (`guide/grid/N`).
 */

const MINUTE_MS = 60_000;
/** tokens.css: `--color-accent`, `--color-text-muted`. */
const ACCENT = 'rgb(47, 181, 168)';
const MUTED = 'rgb(154, 171, 190)';

let app: MockServer;
let host: string;

test.beforeAll(async () => {
  app = await mock({ now: () => Date.now() });
  host = (await listen(app)).replace(/^http:\/\//, '');
});
test.afterAll(async () => {
  await app.close();
});

/** The live navigator's focus as the phone walk reads it: `screen/zone/index` on `#app > [data-screen]`. */
const focusId = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const main = document.querySelector('#app > [data-screen]');
    return main === null ? '' : `${main.getAttribute('data-screen')}/${main.getAttribute('data-zone')}/${main.getAttribute('data-index')}`;
  });

/** An element's computed colours, once its transitions have ended (memory: colour checks wait for transitions). */
const colours = (item: Locator): Promise<{ border: string; color: string }> =>
  item.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
    const s = getComputedStyle(el);
    return { border: s.borderTopColor, color: s.color };
  });

/**
 * Hides the `items` (a selector) cut at their scroller's edge for a text-fit check (chips, plates
 * and programmes scroll, so the one at the edge is cut by its scroller); `showEdges` brings them back.
 */
const hideEdges = (page: Page, items: string): Promise<number> =>
  page.evaluate((selector) => {
    let hidden = 0;
    for (const item of document.querySelectorAll<HTMLElement>(selector)) {
      let scroller = item.parentElement;
      while (scroller !== null && getComputedStyle(scroller).overflowX === 'visible' && getComputedStyle(scroller).overflowY === 'visible') scroller = scroller.parentElement;
      if (scroller === null) continue;
      const a = item.getBoundingClientRect();
      const b = scroller.getBoundingClientRect();
      if (a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1) {
        item.setAttribute('data-fit-edge', '');
        hidden += 1;
      }
    }
    const style = document.createElement('style');
    style.id = 'fit-edge';
    style.textContent = '[data-fit-edge] { visibility: hidden !important; }';
    document.head.append(style);
    return hidden;
  }, items);

const showEdges = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.getElementById('fit-edge')?.remove();
    for (const item of document.querySelectorAll('[data-fit-edge]')) item.removeAttribute('data-fit-edge');
  });

const textOf = async (item: Locator): Promise<string> => stripIsolates((await item.textContent()) ?? '').trim();

/** Text-fit of the touch guide, the chips, plates, pane rows and programmes cut at their scrollers' edges hidden. */
async function guideFits(page: Page, where: string): Promise<void> {
  await hideEdges(page, '.tk-guide__day-item, .tk-guide__plate, .tk-guide__pane-item, .tk-guide__item');
  expect(await misfits(page, '[data-testid=touch-guide]'), where).toEqual([]);
  await showEdges(page);
}

for (const { locale, dir, words } of [
  { locale: 'en-US', dir: 'ltr', words: EN },
  { locale: 'ar-SA', dir: 'rtl', words: AR },
] as const) {
  test(`the guide on a phone, ${locale}: the days, the channels, a channel's day (RELAY step 103e1)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    // Xtream: the list's first two channels keep catch-up (7 and 3 days), its fourth none.
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    // (The TV's tip after a first reminder is seen already: it is not the touch guide's.)
    await restartWith(page, { prayerOff: true, tipsShown: ['follow-after-reminder'] }, `/?ui=touch&locale=${locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    const tabs = page.getByTestId('touch-tabs');
    await tabs.locator('[data-tab="guide"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^guide\/grid\/\d+$/);
    const view = page.getByTestId('touch-guide');
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    const row = Number(await view.getAttribute('data-row'));
    expect(await focusId(page)).toBe(`guide/grid/${row}`);
    await expect(tabs.locator('[data-tab="guide"]')).toHaveAttribute('aria-selected', 'true');

    // The TV's guide under it, hidden, its grid still drawn (the phone walk reads its cells).
    expect(await page.locator('#app > .guide').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    await expect(page.locator('[data-testid=guide] .z-guide__cell').first()).toBeAttached();
    await expect(view.locator('.tk-guide__title')).toHaveText(words['guide.title']);
    // The window less the tab bar: the view ends where the bar starts.
    const viewBox = (await view.boundingBox())!;
    const tabsBox = (await tabs.boundingBox())!;
    expect(Math.round(viewBox.y + viewBox.height)).toBe(Math.round(tabsBox.y));
    expect(Math.round(viewBox.width)).toBe(360);

    // The days: today's chip says so, outlined and named in the accent; at least tomorrow after it.
    const days = view.getByTestId('touch-guide-days').locator('.tk-guide__day');
    const today = Number(await view.getAttribute('data-today'));
    await expect(view).toHaveAttribute('data-day', String(today));
    expect(await days.count()).toBeGreaterThanOrEqual(today + 2);
    await expect(days.nth(today)).toHaveText(words['home.today']);
    await expect(days.nth(today)).toHaveAttribute('aria-current', 'date');
    await expect(view.locator('.tk-guide__day[aria-current]')).toHaveCount(1);
    expect(await colours(days.nth(today))).toEqual({ border: ACCENT, color: ACCENT });
    expect(await colours(days.nth(today + 1))).not.toEqual({ border: ACCENT, color: ACCENT });
    // The range starts as far back as the archive reaches (a week), and the row opens scrolled to today's chip.
    expect(today, 'days before today').toBeGreaterThan(2);
    await expect
      .poll(async () => {
        const rowBox = (await view.getByTestId('touch-guide-days').boundingBox())!;
        const chip = (await days.nth(today).boundingBox())!;
        return chip.x >= rowBox.x - 1 && chip.x + chip.width <= rowBox.x + rowBox.width + 1;
      }, { message: "today's chip whole in its row" })
      .toBe(true);

    // The strip: the channel shown in the window's middle, ringed in the accent; the next one on the reading side.
    const strip = view.getByTestId('touch-guide-strip');
    const current = strip.locator('.tk-guide__plate[aria-current]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('data-row', String(row));
    const cur = (await current.boundingBox())!;
    expect(Math.abs(cur.x + cur.width / 2 - 180)).toBeLessThanOrEqual(1);
    expect(cur.height).toBeGreaterThanOrEqual(48);
    expect(await colours(current)).toEqual({ border: ACCENT, color: ACCENT });
    const next = (await strip.locator(`[data-row="${row + 1}"]`).boundingBox())!;
    expect(dir === 'rtl' ? next.x < cur.x : next.x > cur.x, 'the next channel on the reading side').toBe(true);
    // Its line: the TV guide's channel (number and name).
    const tvName = page.getByTestId('guide-channel').locator('.guide__name');
    expect(await textOf(view.locator('.tk-guide__name'))).toBe(await textOf(tvName));

    // The day's programmes: one on air, marked LIVE with its bar, scrolled into view; its title is the TV's cell under the cursor.
    const items = view.locator('.tk-guide__item');
    await expect.poll(() => items.count()).toBeGreaterThan(3);
    const onAir = view.locator('.tk-guide__item.is-now');
    await expect(onAir).toHaveCount(1);
    await expect(onAir.locator('.z-badge--live')).toHaveText(words['badge.live']);
    await expect(onAir.locator('.tk-guide__bar')).toBeVisible();
    await expect(onAir.locator('.tk-guide__programme')).toHaveAttribute('aria-current', 'time');
    const listBox = (await view.getByTestId('touch-guide-programmes').boundingBox())!;
    const onAirBox = (await onAir.boundingBox())!;
    // Scrolled to it: the one before it at the top, unless the day ends sooner (the list then scrolled to its end).
    const scroll = await view.getByTestId('touch-guide-programmes').evaluate((ol) => ({
      top: ol.scrollTop,
      max: ol.scrollHeight - ol.clientHeight,
      index: Array.prototype.indexOf.call(ol.children, ol.querySelector('.is-now')),
    }));
    if (scroll.index === 0) expect(scroll.top, 'the day starts with it: at the top').toBe(0);
    else if (scroll.top < scroll.max - 1) {
      expect(onAirBox.y - listBox.y).toBeGreaterThanOrEqual(onAirBox.height * 0.5);
      expect(onAirBox.y - listBox.y).toBeLessThanOrEqual(onAirBox.height * 2);
    } else expect(scroll.top, 'scrolled to the end').toBeGreaterThan(0);
    expect(await textOf(onAir.locator('.tk-guide__what'))).toBe(await textOf(page.getByTestId('guide-details').locator('.guide__what')));
    // The time before the title: on its left in English, its right in Arabic.
    const timeBox = (await onAir.locator('.tk-guide__time').boundingBox())!;
    const whatBox = (await onAir.locator('.tk-guide__what').boundingBox())!;
    expect(dir === 'rtl' ? timeBox.x > whatBox.x : timeBox.x < whatBox.x, 'the time on the start side').toBe(true);
    for (const height of await view.locator('.tk-guide__programme').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) {
      expect(height, 'a touch target').toBeGreaterThanOrEqual(48);
    }
    // Gone by: muted, each with the catch-up mark (channel 101's week); none to come has one.
    const past = view.locator('.tk-guide__item.is-past');
    const pastCount = await past.count();
    if (pastCount > 0) {
      expect((await colours(past.first().locator('.tk-guide__programme'))).color).toBe(MUTED);
      await expect(past.locator('.z-badge--neutral')).toHaveCount(pastCount);
      await expect(past.first().locator('.z-badge--neutral')).toHaveText(words['badge.catchUp']);
    }
    await expect(view.locator('.tk-guide__item.is-coming .z-badge')).toHaveCount(0);
    expect((await colours(onAir.locator('.tk-guide__programme'))).color).not.toBe(MUTED);

    // Text-fit, the chips, plates and programmes cut at their scrollers' edges hidden.
    await hideEdges(page, '.tk-guide__day-item, .tk-guide__plate, .tk-guide__item');
    expect(await misfits(page, '[data-testid=touch-guide]')).toEqual([]);
    await showEdges(page);
    await page.screenshot({ path: path.join(SHOTS, `touch-guide-${locale}-360x800.png`), animations: 'disabled' });

    // The next channel: the TV guide's cursor moves there, its day read.
    await strip.locator(`[data-row="${row + 1}"]`).tap();
    await expect(view).toHaveAttribute('data-row', String(row + 1));
    await expect.poll(() => focusId(page)).toBe(`guide/grid/${row + 1}`);
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await expect(strip.locator('.tk-guide__plate[aria-current]')).toHaveAttribute('data-row', String(row + 1));
    await expect.poll(() => textOf(tvName)).not.toBe('');
    expect(await textOf(view.locator('.tk-guide__name'))).toBe(await textOf(tvName));
    await expect(view.locator('.tk-guide__item.is-now')).toHaveCount(1);

    // Tomorrow: the cursor a day on at the same time of day, its programmes all to come.
    await days.nth(today + 1).tap();
    await expect(view).toHaveAttribute('data-day', String(today + 1));
    await expect(days.nth(today + 1)).toHaveAttribute('aria-current', 'date');
    const nowMinute = Math.floor(Date.now() / MINUTE_MS);
    const cursor = Number(await page.locator('#app > [data-screen]').getAttribute('data-time'));
    expect(cursor - nowMinute).toBeGreaterThanOrEqual(1380 - 2);
    expect(cursor - nowMinute).toBeLessThanOrEqual(1500);
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await expect.poll(() => items.count()).toBeGreaterThan(3);
    await expect(view.locator('.tk-guide__item.is-now')).toHaveCount(0);
    await expect(view.locator('.tk-guide__item.is-coming').last()).toBeAttached();
    // Back to today: the programme on air again.
    await days.nth(today).tap();
    await expect(view).toHaveAttribute('data-day', String(today));
    await expect(view.locator('.tk-guide__item.is-now')).toHaveCount(1);

    // The programme on air, with catch-up (channel 102): the on-air menu as a sheet over the touch
    // guide (step 103e2), the TV's menu on the navigator under it, hidden; its close is the menu's Back.
    const onAirTitle = await textOf(view.locator('.tk-guide__item.is-now .tk-guide__what'));
    await view.locator('.tk-guide__item.is-now .tk-guide__programme').tap();
    await expect.poll(() => focusId(page)).toMatch(/^guide-now\//);
    const nowSheet = page.getByTestId('touch-guide-now');
    await expect(nowSheet).toBeVisible();
    await expect(view).toBeVisible();
    await expect(page.getByTestId('guide-now-menu')).toBeHidden();
    expect(await textOf(nowSheet.locator('.tk-sheet__title'))).toBe(onAirTitle);
    await expect(nowSheet.locator('.tk-menu__item')).toHaveText([words['player.watchLive'], words['player.startOver']]);
    expect(await misfits(page, '[data-testid=touch-guide-now] .tk-sheet__panel')).toEqual([]);
    await page.getByTestId('touch-guide-now-close').tap();
    await expect.poll(() => focusId(page)).toBe(`guide/grid/${row + 1}`);
    await expect(nowSheet).toHaveCount(0);
    // Start over: the TV menu's own button, the programme from the archive in the player; Back to the guide.
    await view.locator('.tk-guide__item.is-now .tk-guide__programme').tap();
    await nowSheet.locator('[data-item="startOver"]').tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await expect(page.getByTestId('touch-player')).toBeVisible();
    // From the archive, not live: the catch-up badge and "Go live".
    await expect(page.getByTestId('touch-player-badge')).toHaveText(words['badge.catchUp']);
    await expect(page.getByTestId('touch-player-goLive')).toHaveText(words['player.goLive']);
    await expect(nowSheet).toHaveCount(0);
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).toBe(`guide/grid/${row + 1}`);
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });

    // A programme gone by in the archive: its details as a sheet, "Watch from the start" first, the
    // days left; the TV's dialog hidden under it. Back (the phone's) closes it.
    const sheet = page.getByTestId('touch-programme');
    if ((await past.count()) > 0) {
      const pastTitle = await textOf(past.last().locator('.tk-guide__what'));
      await past.last().locator('.tk-guide__programme').tap();
      await expect.poll(() => focusId(page)).toMatch(/^programme\//);
      await expect(sheet).toBeVisible();
      await expect(view).toBeVisible();
      await expect(page.getByTestId('programme')).toBeHidden();
      expect(await textOf(sheet.locator('.tk-sheet__title'))).toBe(pastTitle);
      await expect(sheet.getByTestId('touch-programme-body')).not.toHaveAttribute('data-status', 'reading', { timeout: 15_000 });
      const buttons = sheet.locator('.tk-programme__buttons .tk-button');
      await expect(buttons.first()).toHaveText(words['details.archive']);
      await expect(buttons.first()).toHaveClass(/tk-button--primary/);
      await expect(sheet.getByTestId('touch-programme-watch')).toHaveText(words['details.watch']);
      await expect(sheet.getByTestId('touch-programme-close')).toHaveCount(1);
      await expect(sheet.locator('.tk-programme__buttons').getByText(words['details.close'], { exact: true })).toHaveCount(0);
      await expect(sheet.getByTestId('touch-programme-left')).toBeVisible();
      for (const height of await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(height, 'a touch target').toBeGreaterThanOrEqual(48);
      expect(await misfits(page, '[data-testid=touch-programme] .tk-sheet__panel')).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-guide-details-${locale}-360x800.png`), animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect.poll(() => focusId(page)).toBe(`guide/grid/${row + 1}`);
      await expect(sheet).toHaveCount(0);
    }

    // A programme to come: "Remind me" stays in the sheet and turns to "Remove reminder" with its
    // line; again, and it is gone. A tap outside the sheet closes it.
    await view.locator('.tk-guide__item.is-coming .tk-guide__programme').first().tap();
    await expect.poll(() => focusId(page)).toMatch(/^programme\//);
    const remind = sheet.getByTestId('touch-programme-remind');
    await expect(remind).toHaveText(words['details.remind']);
    await remind.tap();
    await expect(remind).toHaveText(words['details.unremind']);
    await expect(sheet.getByTestId('touch-programme-reminded')).toHaveText(words['details.reminded']);
    expect(await focusId(page)).toMatch(/^programme\//);
    await remind.tap();
    await expect(remind).toHaveText(words['details.remind']);
    await expect(sheet.getByTestId('touch-programme-reminded')).toHaveCount(0);
    await sheet.locator('[data-part="scrim"]').tap({ position: { x: 180, y: 20 } });
    await expect.poll(() => focusId(page)).toBe(`guide/grid/${row + 1}`);
    await expect(sheet).toHaveCount(0);
    // A channel with no catch-up (the list's fourth, number 11): no marks, and the programme on air plays.
    await strip.locator(`[data-row="${row + 3}"]`).tap();
    await expect(view).toHaveAttribute('data-row', String(row + 3));
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await expect.poll(() => items.count()).toBeGreaterThan(3);
    await expect(view.locator('.tk-guide__item .z-badge--neutral')).toHaveCount(0);
    await view.locator('.tk-guide__item.is-now .tk-guide__programme').tap();
    await expect.poll(() => focusId(page)).toMatch(/^player\//);
    await expect(page.getByTestId('touch-player')).toBeVisible();
    await page.getByTestId('touch-player-back').tap();
    await expect.poll(() => focusId(page)).not.toMatch(/^player\//);

    // A tablet: the same view beside the rail, on the start side (the right in Arabic).
    if (!(await focusId(page)).startsWith('guide/')) await tabs.locator('[data-tab="guide"]').tap();
    await page.setViewportSize({ width: 800, height: 1280 });
    await expect(tabs).toHaveAttribute('data-placement', 'side');
    await expect(view).toBeVisible();
    const rail = (await tabs.boundingBox())!;
    const wide = (await view.boundingBox())!;
    if (dir === 'rtl') expect(Math.round(wide.x + wide.width)).toBe(Math.round(800 - rail.width));
    else expect(Math.round(wide.x)).toBe(Math.round(rail.width));
    // Two panes (step 103e3): the channels near the one shown, each with what is on, beside its day; no strip.
    await expect(view).toHaveAttribute('data-layout', 'panes');
    await expect(strip).toHaveCount(0);
    const pane = view.getByTestId('touch-guide-channels');
    const paneCurrent = pane.locator('.tk-guide__pane-row[aria-current]');
    await expect(paneCurrent).toHaveAttribute('data-row', String(await view.getAttribute('data-row')));
    expect(await colours(paneCurrent)).toMatchObject({ border: ACCENT });
    const paneBox = (await pane.boundingBox())!;
    const dayBox = (await view.getByTestId('touch-guide-programmes').boundingBox())!;
    expect(dir === 'rtl' ? paneBox.x > dayBox.x : paneBox.x < dayBox.x, 'the pane on the start side').toBe(true);
    expect(Math.abs(paneBox.y - dayBox.y)).toBeLessThanOrEqual(80);
    // What is on: the row shown says the touch list's programme on air.
    const onAirNow = await textOf(view.locator('.tk-guide__item.is-now .tk-guide__what'));
    expect(await textOf(paneCurrent.locator('.tk-guide__pane-now'))).toBe(onAirNow);
    const paneHeights = await pane.locator('.tk-guide__pane-row').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    for (const height of paneHeights) expect(height, 'a touch target').toBeGreaterThanOrEqual(48);
    // One line each for the name and what is on: a long name is cut, not wrapped (the rows all one height).
    expect(new Set(paneHeights).size, `pane rows' heights ${paneHeights.join(', ')}`).toBe(1);
    // A tap on the next channel in the pane: the TV guide's cursor there.
    const shownRow = Number(await view.getAttribute('data-row'));
    await pane.locator(`[data-row="${shownRow + 1}"]`).tap();
    await expect(view).toHaveAttribute('data-row', String(shownRow + 1));
    await expect.poll(() => focusId(page)).toBe(`guide/grid/${shownRow + 1}`);
    await expect(pane.locator('.tk-guide__pane-row[aria-current]')).toHaveAttribute('data-row', String(shownRow + 1));
    await page.screenshot({ path: path.join(SHOTS, `touch-guide-${locale}-800x1280.png`), animations: 'disabled' });
    await guideFits(page, `${locale} 800x1280`);
    // A tablet on its side: the panes still, the current row in the pane's view.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(view).toHaveAttribute('data-layout', 'panes');
    await expect(pane.locator('.tk-guide__pane-row[aria-current]')).toBeInViewport();
    // The day's list scrolled again to the programme on air, which the turn could have left out of view.
    await expect(view.locator('.tk-guide__item.is-now')).toBeInViewport();
    await guideFits(page, `${locale} 1280x800`);
    await page.screenshot({ path: path.join(SHOTS, `touch-guide-${locale}-1280x800.png`), animations: 'disabled' });

    // Back closes the guide: the live screen.
    await page.keyboard.press('Escape');
    await expect.poll(() => focusId(page)).toMatch(/^live\//);
    await expect(view).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const { locale, words } of [
  { locale: 'fr-CA', words: FR },
  { locale: 'es-US', words: ES },
] as const) {
  test(`the guide's words fit, ${locale}: a phone, a tablet upright and on its side, with its sheets (RELAY step 103e3)`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = trackErrors(page);
    const remote = new RemoteDriver(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await settled(await addXtreamAndWatch(remote, { host, username: U, password: P }, `locale=${locale}`));
    await appIdle(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await restartWith(page, { prayerOff: true, tipsShown: ['follow-after-reminder'] }, `/?ui=touch&locale=${locale}`);
    await expect.poll(() => focusId(page), { timeout: 20_000 }).toMatch(/^(live|player)\//);
    if ((await focusId(page)).startsWith('player/')) {
      await page.getByTestId('touch-player-back').tap();
      await expect.poll(() => focusId(page)).toMatch(/^live\//);
    }
    await page.getByTestId('touch-tabs').locator('[data-tab="guide"]').tap();
    const view = page.getByTestId('touch-guide');
    await expect(view).toHaveAttribute('data-pending', '0', { timeout: 15_000 });
    await expect(view.locator('.tk-guide__title')).toHaveText(words['guide.title']);
    await expect(view.locator('.tk-guide__item.is-now')).toHaveCount(1);
    await guideFits(page, `${locale} 360x800`);
    // The sheets: the on-air menu (the first channel keeps catch-up), then a programme gone by's details.
    await view.locator('.tk-guide__item.is-now .tk-guide__programme').tap();
    await expect(page.getByTestId('touch-guide-now')).toBeVisible();
    expect(await misfits(page, '[data-testid=touch-guide-now] .tk-sheet__panel'), `${locale} on-air sheet`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(() => focusId(page)).toMatch(/^guide\/grid\//);
    const past = view.locator('.tk-guide__item.is-past');
    if ((await past.count()) > 0) {
      await past.last().locator('.tk-guide__programme').tap();
      const sheet = page.getByTestId('touch-programme');
      await expect(sheet.getByTestId('touch-programme-body')).not.toHaveAttribute('data-status', 'reading', { timeout: 15_000 });
      await expect(sheet.locator('.tk-programme__buttons .tk-button').first()).toHaveText(words['details.archive']);
      expect(await misfits(page, '[data-testid=touch-programme] .tk-sheet__panel'), `${locale} details sheet`).toEqual([]);
      await page.screenshot({ path: path.join(SHOTS, `touch-guide-details-${locale}-360x800.png`), animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect.poll(() => focusId(page)).toMatch(/^guide\/grid\//);
    }
    for (const [width, height] of [
      [800, 1280],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(view).toHaveAttribute('data-layout', 'panes');
      await guideFits(page, `${locale} ${width}x${height}`);
      await page.screenshot({ path: path.join(SHOTS, `touch-guide-${locale}-${width}x${height}.png`), animations: 'disabled' });
    }
    expect(errors).toEqual([]);
  });
}
