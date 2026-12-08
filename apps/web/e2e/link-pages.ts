import type { Page } from '@playwright/test';
import { misfits } from '../../../e2e/text-fit';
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
