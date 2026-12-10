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
}
