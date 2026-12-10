import type { Page } from '@playwright/test';
import { misfits } from '../../../e2e/text-fit';
import type { Lang } from '../src/phone/lang';
import { otherLangs } from '../src/phone/lang';
import { expect, shot } from './support';

/**
 * The fit check of the site's own pages (RELAY step 83c2's, shared since step 87a2): the landing
 * page, the email updates' link pages and a buyer's stop page.
 */

/** The taps under 48 px either way in `root`: buttons, fields and the links on a line of their own (not one inside a sentence). */
function linkTaps(page: Page, root: string): Promise<string[]> {
  return page
    .locator(root)
    .locator('button, input, a:not(.home__note a)')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.height >= 47.5 && (element.tagName === 'A' || box.width >= 47.5)) return [];
        return [`${element.getAttribute('data-testid') ?? element.tagName} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/**
 * On a phone each button takes its row (RELAY step 89e: one thumb, one target): the page's buttons
 * (`site-page__button`) and the email forms' (`home__button`) narrower than the room inside the box
 * that holds them, as `testid width/room`. The code box's row of buttons (`site-page__actions`)
 * counts as the code box, so a row that shrinks to its one button is caught too.
 */
export function narrowButtons(page: Page, root: string): Promise<string[]> {
  return page
    .locator(root)
    .locator('.site-page__button, .home__button')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        let holder = element.parentElement!;
        if (holder.classList.contains('site-page__actions')) holder = holder.parentElement!;
        const style = getComputedStyle(holder);
        const room = holder.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (box.width >= room - 1) return [];
        return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}/${Math.round(room)}`];
      }),
    );
}

/** The links on a line of their own (`site-page__back`: the way home, support's address) that share a line with the element before or after them, as `testid+testid`. */
export function sharedLines(page: Page, root: string): Promise<string[]> {
  return page
    .locator(root)
    .locator('.site-page__back')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.height === 0) return [];
        const name = (node: Element) => node.getAttribute('data-testid') ?? node.tagName;
        return [element.previousElementSibling, element.nextElementSibling].flatMap((other) => {
          if (other === null) return [];
          const near = other.getBoundingClientRect();
          if (near.height === 0 || near.bottom <= box.top + 1 || box.bottom <= near.top + 1) return [];
          return [`${name(element)}+${name(other)}`];
        });
      }),
    );
}

/** No text out of its box, no small tap and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
export async function fits(page: Page, root: string, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, root);
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await linkTaps(page, root);
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
    const narrow = await narrowButtons(page, root);
    if (narrow.length > 0) found[`${name}-${width}-narrow`] = narrow;
    const shared = await sharedLines(page, root);
    if (shared.length > 0) found[`${name}-${width}-shared`] = shared;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

/**
 * A page in the new look (RELAY step 89e): the site's header and footer inside the page's root,
 * one `<main>` with one `<h1>`, the header's language links to the same page in each other
 * language with the page's own query values kept (a mail link's token: `query`), and the footer's
 * legal links in the page's language (test ids `<foot>-terms`, `<foot>-privacy-link`).
 */
export async function siteChrome(page: Page, root: string, ids: { readonly switch: string; readonly foot: string }, lang: Lang, path: string, query: Readonly<Record<string, string>> = {}): Promise<void> {
  const box = page.locator(root);
  await expect(box.getByTestId('site-header')).toHaveCount(1);
  await expect(box.getByTestId('site-footer')).toHaveCount(1);
  await expect(box.locator('main')).toHaveCount(1);
  await expect(box.locator('main h1')).toHaveCount(1);
  await expect(box.getByTestId('site-home')).toHaveAttribute('href', `/?lang=${lang}`);
  const kept = Object.entries(query)
    .map(([name, value]) => `&${name}=${encodeURIComponent(value)}`)
    .join('');
  const hrefs = await box
    .getByTestId(ids.switch)
    .locator('a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(hrefs).toStrictEqual(otherLangs(lang).map((other) => `${path}?lang=${other}${kept}`));
  await expect(box.getByTestId(`${ids.foot}-terms`)).toHaveAttribute('href', `/terms?lang=${lang}`);
  await expect(box.getByTestId(`${ids.foot}-privacy-link`)).toHaveAttribute('href', `/privacy?lang=${lang}`);
  // The footer ends the page: in a window taller than the page it sits at the window's foot (page.css'
  // flex column), not under the last line; on a page taller than the window (the legal pages, step
  // 89f) it is the last thing on it. So its foot, in the page's own coordinates, is the larger of the two.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 2400 });
  const foot = await box.evaluate((root) => {
    const width = (testId: string) => Math.round(root.querySelector(`[data-testid=${testId}]`)!.getBoundingClientRect().width);
    const footer = root.querySelector('[data-testid=site-footer]')!;
    // The header and the footer as wide as the page (a flex column would shrink a centred child to its content).
    return {
      bottom: Math.round(footer.getBoundingClientRect().bottom + scrollY),
      end: Math.max(innerHeight, document.documentElement.scrollHeight),
      window: innerHeight,
      header: width('site-header'),
      footer: width('site-footer'),
      page: Math.round(root.getBoundingClientRect().width),
    };
  });
  await page.setViewportSize(size);
  expect(foot).toStrictEqual({ bottom: foot.end, end: foot.end, window: 2400, header: foot.page, footer: foot.page, page: size.width });
}
