import type { Page } from '@playwright/test';
import { LEGAL_CONTACT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { misfits } from '../../../e2e/text-fit';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { ICON_LOOK, markSvg } from '../src/ui/mark-shapes';
import { expect, shot, test } from './support';

/**
 * The new look's foundation in a browser (RELAY step 89a, docs/design/site-redesign.md), on
 * `next start`: the sample page `/dev/site` draws the header and the footer in the new faces in
 * four languages; the three fonts come from this origin, each file under 60 KB, and nothing is
 * asked of another host (the `requests` fixture); no text out of its box, no link under 48 px and
 * no sideways scroll at a Pixel 7's width and a 320 px phone's; the colours that carry meaning
 * pinned. On the landing page, under its own policy (`font-src 'self'`, unchanged), the faces
 * load; and the icon, the Apple icon and the share image answer from the site.
 */

const SAMPLE = '[data-testid=site-sample]';

/** The links in the sample under 48 px tall, each as `testid-or-text h`. */
function smallLinks(page: Page): Promise<string[]> {
  return page.locator(`${SAMPLE} a`).evaluateAll((links) =>
    links.flatMap((link) => {
      const box = link.getBoundingClientRect();
      return box.height >= 47.5 ? [] : [`${link.getAttribute('data-testid') ?? link.textContent} ${Math.round(box.height)}`];
    }),
  );
}

/** The font files the page fetched: their address and size. */
function fontFiles(page: Page): Promise<{ readonly url: string; readonly bytes: number }[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => /\.woff2(\?|$)/.test(entry.name))
      .map((entry) => ({ url: entry.name, bytes: (entry as PerformanceResourceTiming).encodedBodySize })),
  );
}

/**
 * The three faces' family names, from the root layout's variables, without the quotes next/font
 * puts round them (a computed `font-family` prints a plain name bare).
 */
function faceFamilies(page: Page): Promise<Record<'display' | 'text' | 'arabic', string>> {
  return page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const of = (name: string): string => css.getPropertyValue(name).trim().replace(/^['"]|['"]$/g, '');
    return { display: of('--font-face-display'), text: of('--font-face-text'), arabic: of('--font-face-arabic') };
  });
}

const unquote = (family: string): string => family.replace(/^['"]|['"]$/g, '');

for (const lang of LANGS) {
  test(`/dev/site?lang=${lang}: the header and the footer in the new faces, from this origin, fitting a phone`, async ({ page, baseURL }) => {
    const answer = await page.goto(`/dev/site?lang=${lang}`);
    expect(answer?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const root = page.getByTestId('site-sample');
    await expect(root).toHaveAttribute('lang', lang);
    await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

    // The header: the mark and the name home, the other three languages as pills.
    const home = page.getByTestId('site-home');
    await expect(home).toHaveAttribute('href', `/?lang=${lang}`);
    await expect(home).toHaveText(t(lang, 'app.name'));
    await expect(page.getByTestId('site-switch')).toHaveAttribute('aria-label', t(lang, 'lang.switch'));
    for (const other of otherLangs(lang)) {
      const link = page.getByTestId(`site-switch-${other}`);
      await expect(link).toHaveText(LANG_NAMES[other]);
      await expect(link).toHaveAttribute('href', `/dev/site?lang=${other}`);
      await expect(link).toHaveAttribute('hreflang', other);
      await expect(link).toHaveAttribute('lang', other);
    }
    await expect(page.locator('h1')).toHaveCount(1);

    // The footer.
    await expect(page.getByTestId('site-important')).toHaveText(t(lang, 'site.important'));
    await expect(page.getByTestId('site-terms')).toHaveText(legalDoc(lang, 'terms').title);
    await expect(page.getByTestId('site-terms')).toHaveAttribute('href', `/terms?lang=${lang}`);
    await expect(page.getByTestId('site-privacy-link')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('site-contact')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
    // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
    await expect(page.locator('body')).not.toContainText(LEGAL_DRAFT_MARK[lang]);

    // The fonts: three files, all from this origin's static folder, each under 60 KB, and the faces they hold in use.
    const origin = new URL(baseURL!).origin;
    const files = await fontFiles(page);
    expect(files.map((file) => new URL(file.url).origin)).toEqual([origin, origin, origin]);
    for (const file of files) {
      expect(new URL(file.url).pathname, file.url).toMatch(/^\/_next\/static\/media\/[\w.-]+\.woff2$/);
      expect(file.bytes, file.url).toBeGreaterThan(5000);
      expect(file.bytes, file.url).toBeLessThan(60 * 1024);
    }
    const families = await faceFamilies(page);
    const loaded = await page.evaluate(() => [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family));
    expect(new Set(loaded.map(unquote))).toEqual(new Set(Object.values(families)));
    expect(families.display, 'a family name, not an empty variable').toMatch(/\w/);
    // Each face keeps to its script (its `unicode-range`, not every code point). Since 89d all three are preloaded (every page
    // in the new look draws each: the switch names Arabic on a Latin page and the others on the Arabic one), and a preload is
    // the file the face then uses: the three files above are the only fetches, so no face fetched its file a second time.
    const ranges = await page.evaluate(() => [...document.fonts].map((face) => `${face.family} ${face.unicodeRange}`));
    expect(ranges).toHaveLength(3);
    for (const range of ranges) expect(range).not.toMatch(/U\+0-10FFFF$/i);
    const preloads = await page.locator('link[rel=preload][as=font]').evaluateAll((links) => links.map((link) => [(link as HTMLLinkElement).href, link.getAttribute('type')]));
    expect(new Set(preloads.map(([href]) => href))).toEqual(new Set(files.map((file) => file.url)));
    expect(preloads.map(([, type]) => type)).toEqual(['font/woff2', 'font/woff2', 'font/woff2']);
    const used = await page.evaluate(() => ({
      heading: getComputedStyle(document.querySelector('h1')!).fontFamily,
      text: getComputedStyle(document.querySelector('[data-testid=site-sample-text]')!).fontFamily,
    }));
    expect(used.heading.startsWith(families.display), used.heading).toBe(true);
    expect(used.text.startsWith(families.text), used.text).toBe(true);
    // Arabic letters fall through to Readex Pro from either stack.
    expect(used.heading).toContain(families.arabic);
    expect(used.text).toContain(families.arabic);

    // The colours that carry meaning: the ground, the text, the accent (the mark's dot, the address).
    const colours = await page.evaluate(() => {
      const css = (selector: string, property: string): string => getComputedStyle(document.querySelector(selector)!).getPropertyValue(property);
      return {
        ground: css('[data-testid=site-sample]', 'background-color'),
        text: css('[data-testid=site-sample]', 'color'),
        dot: css('.site-mark__dot', 'fill'),
        address: css('[data-testid=site-contact]', 'color'),
        letterSpacing: css('h1', 'letter-spacing'),
      };
    });
    expect(colours).toMatchObject({ ground: 'rgb(7, 9, 13)', text: 'rgb(238, 242, 247)', dot: 'rgb(63, 208, 194)', address: 'rgb(63, 208, 194)' });
    // No letter-spacing in Arabic; the display size's -0.035em elsewhere.
    if (lang === 'ar') expect(colours.letterSpacing).toBe('normal');
    else expect(colours.letterSpacing).not.toBe('normal');

    // No text out of its box, no small link, no sideways scroll at 412 and 320 px; the header on one row and the footer in two columns on a desktop.
    const size = page.viewportSize()!;
    const found: Record<string, unknown> = {};
    for (const width of [412, 320]) {
      await page.setViewportSize({ width, height: size.height });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const list = await misfits(page, SAMPLE);
      if (list.length > 0) found[`${width}`] = list;
      const small = await smallLinks(page);
      if (small.length > 0) found[`${width}-links`] = small;
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 0) found[`${width}-scroll`] = wide;
      await shot(page, `site-${lang}-${width}`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    const desk = await page.evaluate(() => {
      const box = (id: string): DOMRect => document.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect();
      const middle = (rect: DOMRect): number => rect.top + rect.height / 2;
      // The contact line's label ("Contact:") and its address, a space apart (white space between flex items collapses).
      const link = document.querySelector('[data-testid=site-contact]')!;
      const label = document.createRange();
      label.setStartBefore(link.parentElement!.firstChild!);
      label.setEndBefore(link);
      const words = label.getBoundingClientRect();
      const address = link.getBoundingClientRect();
      return {
        rows: Math.abs(middle(box('site-home')) - middle(box('site-switch'))),
        columns: Math.abs(box('site-important').top - box('site-terms').top),
        space: getComputedStyle(link.parentElement!).direction === 'rtl' ? words.left - address.right : address.left - words.right,
      };
    });
    expect(desk.rows, 'the header on one row').toBeLessThan(4);
    expect(desk.columns, 'the footer in two columns').toBeLessThan(80);
    expect(desk.space, 'a space between "Contact:" and the address').toBeGreaterThan(2);
    await page.screenshot({ path: `artifacts/screenshots/site-${lang}-1280.png`, fullPage: true });
    await page.setViewportSize(size);
    expect(found).toEqual({});
  });
}

test('every path has the site’s headers: a page that isn’t there, the API’s answers, the manifest and a picture (step 98e1)', async ({ request }) => {
  for (const [path, status] of [
    ['/no-such-page', 404],
    ['/no/such/page', 404],
    ['/v1/health', 200],
    ['/v1/no-such-route', 404],
    ['/v1/pair/ZZZZZZZZ/status', 404],
    ['/remote.webmanifest', 200],
    ['/opengraph-image', 200],
  ] as const) {
    const answer = await request.get(path);
    expect([path, answer.status()]).toEqual([path, status]);
    expect([path, answer.headers()['content-security-policy']]).toEqual([path, phoneCsp(null)]);
    expect([path, answer.headers()['referrer-policy']]).toEqual([path, 'no-referrer']);
    expect([path, answer.headers()['x-content-type-options']]).toEqual([path, 'nosniff']);
  }
});

test('the landing page: the faces load under its own policy, unchanged; the icons and the share image answer from the site', async ({ page, request }) => {
  const answer = await page.goto('/?lang=ar');
  expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
  // The three faces preloaded (89d), under the same policy.
  await expect(page.locator('link[rel=preload][as=font]')).toHaveCount(3);
  const families = await faceFamilies(page);
  const result = await page.evaluate(async (faces) => {
    const violations: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => violations.push(`${event.violatedDirective} ${event.blockedURI}`));
    const loads: Record<string, string[]> = {};
    for (const [name, family, sample] of [
      ['display', faces.display, 'Aa'],
      ['text', faces.text, 'Aa'],
      ['arabic', faces.arabic, String.fromCharCode(0x628)],
    ] as const) {
      loads[name] = (await document.fonts.load(`700 20px ${family}`, sample)).map((face) => face.status);
    }
    return { loads, violations };
  }, families);
  expect(result).toEqual({ loads: { display: ['loaded'], text: ['loaded'], arabic: ['loaded'] }, violations: [] });

  // The icon: the mark on the page's ground, as SVG.
  const iconHref = await page.locator('link[rel=icon]').getAttribute('href');
  const icon = await request.get(iconHref!);
  expect([icon.status(), icon.headers()['content-type']]).toEqual([200, 'image/svg+xml']);
  // No page uses next/image: its route answers nothing (step 98d1).
  expect((await request.get(`/_next/image?url=${encodeURIComponent(iconHref!)}&w=64&q=75`)).status()).toBe(404);
  expect(await icon.text()).toBe(markSvg(ICON_LOOK));

  // The Apple icon and the share image: PNGs of their size (the IHDR's width and height); the share image's address on the site's own.
  const png = async (href: string): Promise<[number, string | undefined, number, number]> => {
    const got = await request.get(href);
    const body = await got.body();
    return [got.status(), got.headers()['content-type'], body.readUInt32BE(16), body.readUInt32BE(20)];
  };
  expect(await png((await page.locator('link[rel=apple-touch-icon]').getAttribute('href'))!)).toEqual([200, 'image/png', 180, 180]);
  const share = (await page.locator('meta[property="og:image"]').getAttribute('content'))!;
  expect(share.startsWith('https://lablo.net/opengraph-image'), share).toBe(true);
  const sharePath = new URL(share);
  expect(await png(`${sharePath.pathname}${sharePath.search}`)).toEqual([200, 'image/png', 1200, 630]);
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
  // The page's ground for the browser's own bars.
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#07090D');
});
