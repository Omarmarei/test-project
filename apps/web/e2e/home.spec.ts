import type { Page } from '@playwright/test';
import { LEGAL_CONTACT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { misfits } from '../../../e2e/text-fit';
import { phoneCsp } from '../next.config';
import { HOME_FACTS, HOME_HERO, HOME_NAV, HOME_PARAMS, HOME_QUESTIONS, HOME_TILES, homeItems } from '../src/home/home-words';
import { t } from '../src/phone/catalog';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { E2E_SAMSUNG_PORT, E2E_STORE_ENV } from '../test/web-db';
import { expect, shot, test } from './support';

/**
 * The landing page `/` against `next start` (RELAY step 83a's "Done when"): English, Arabic, and
 * since step 84e2 French and Spanish (whose legal quotes stay English's until step 84e3, marked
 * `lang="en"`), from `?lang=` and from `Accept-Language`; what Lablo is and the privacy note in legal.ts's own
 * words; the e2e server's one store page (`E2E_STORE_ENV`: Samsung's) linked and LG's "Coming
 * soon"; the legal links in the page's language; the policy headers; no text out of its box and
 * no link under 48 px at a Pixel 7's width and a 320 px phone's; nothing asked of another host
 * (the `requests` fixture checks, so no test follows the store's link).
 *
 * Since step 89d the page is in the new look: the `<h1>` is the hero's title with its last
 * sentence in the accent, the tagline is the page's description, the header carries a skip link,
 * the section links and "Get Lablo". The e2e server is the "with prices" state with Samsung's page;
 * the second server (`E2E_SAMSUNG_PORT`: no prices, no store page) is the state before either.
 */

/** The accent and the words drawn on it (tokens.css' `--color-accent` and `--color-on-accent`). */
const ACCENT = 'rgb(63, 208, 194)';
const ON_ACCENT = 'rgb(4, 17, 15)';

/**
 * The links on the page under 48 px tall, each as `testid-or-text h`. A link with no box at all is
 * not drawn (the section links under 960 px, "Get Lablo" under 640 px), so it is no target.
 */
function smallLinks(page: Page): Promise<string[]> {
  return page
    .getByTestId('home')
    .locator('a')
    .evaluateAll((links) =>
      links.flatMap((link) => {
        const box = link.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        return box.height >= 47.5 ? [] : [`${link.getAttribute('data-testid') ?? link.textContent} ${Math.round(box.height)}`];
      }),
    );
}

/**
 * The links drawn partly outside the window, each as `testid-or-text left right`. The page clips
 * what spills sideways (`overflow-x: clip`), so a link cut off there makes no sideways scroll.
 */
function outsideLinks(page: Page): Promise<string[]> {
  return page
    .getByTestId('home')
    .locator('a')
    .evaluateAll((links) =>
      links.flatMap((link) => {
        const box = link.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        const width = document.documentElement.clientWidth;
        return box.left >= -0.5 && box.right <= width + 0.5 ? [] : [`${link.getAttribute('data-testid') ?? link.textContent} ${Math.round(box.left)} ${Math.round(box.right)}`];
      }),
    );
}

/** No text out of its box, no small link, no link cut off and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
async function fits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, '[data-testid=home]');
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await smallLinks(page);
    if (small.length > 0) found[`${name}-${width}-links`] = small;
    const outside = await outsideLinks(page);
    if (outside.length > 0) found[`${name}-${width}-outside`] = outside;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

for (const lang of LANGS) {
  test(`/?lang=${lang}: what Lablo is, the stores, the privacy note, the direction, the headers`, async ({ page }) => {
    const answer = await page.goto(`/?lang=${lang}`);
    expect(answer?.status()).toBe(200);
    expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
    expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
    expect(answer?.headers()['x-content-type-options']).toBe('nosniff');

    // The legal text's own language is the page's in each (French and Spanish since step 84e3).
    const legal = lang;
    const root = page.getByTestId('home');
    await expect(root).toHaveAttribute('lang', lang);
    await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    await expect(page).toHaveTitle(t(lang, 'home.meta.title'));
    expect(await page.locator('meta[name="description"]').getAttribute('content')).toBe(t(lang, 'home.meta.description'));
    // Found and indexed: the page's own robots tag replaces the layout's noindex.
    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('index');
    expect(robots).not.toContain('noindex');

    // The `<h1>` is the hero's title (step 89d; "Lablo" is the header's mark), its last sentence in the accent.
    const title = page.getByTestId('home-title');
    await expect(title).toHaveText(t(lang, HOME_HERO.title, HOME_PARAMS));
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByTestId('home-tagline')).toHaveText(t(lang, HOME_HERO.text, HOME_PARAMS));
    const accent = title.locator('.landing-title__accent');
    await expect(accent).toHaveCount(1);
    expect(t(lang, HOME_HERO.title, HOME_PARAMS).endsWith((await accent.textContent())!)).toBe(true);
    expect(await accent.evaluate((span) => getComputedStyle(span).color)).toBe(ACCENT);
    expect(await title.evaluate((h1) => getComputedStyle(h1).color)).not.toBe(ACCENT);
    // The switch offers the other three languages, each in its own name.
    await expect(page.getByTestId('home-switch').locator('a')).toHaveText(otherLangs(lang).map((other) => LANG_NAMES[other]));
    const terms = legalDoc(legal, 'terms').sections[0]!;
    // A legal quote is in the page's language, so it carries no language of its own (it did in French and Spanish until 84e3).
    for (const quoted of ['home-what', 'home-privacy-quote']) await expect(page.getByTestId(quoted)).not.toHaveAttribute('lang', /./);
    await expect(page.getByTestId('home-what').locator('h2')).toHaveText(terms.heading);
    await expect(page.getByTestId('home-what').locator('p')).toHaveText(terms.paragraphs[0]!);
    await expect(page.getByTestId('home-how').locator('li')).toHaveText([t(lang, 'home.step1'), t(lang, 'home.step2'), t(lang, 'home.step3')]);
    await expect(page.getByTestId('home-privacy').locator('p').first()).toHaveText(legalDoc(legal, 'privacy').sections[0]!.paragraphs[0]!);

    // Samsung's page is the e2e server's; LG has none yet.
    const stores = page.getByTestId('home-store');
    await expect(stores).toHaveCount(2);
    await expect(stores.nth(0)).toHaveAttribute('data-platform', 'tizen');
    await expect(stores.nth(0).locator('a')).toHaveAttribute('href', E2E_STORE_ENV.LABLO_STORE_TIZEN);
    await expect(stores.nth(0)).toHaveText(t(lang, 'home.store.tizen'));
    // The first store with a page is the main button: the accent fill, its words on it.
    const main = await stores.nth(0).locator('a').evaluate((link) => [getComputedStyle(link).backgroundColor, getComputedStyle(link).color]);
    expect(main).toEqual([ACCENT, ON_ACCENT]);
    await expect(stores.nth(1)).toHaveAttribute('data-platform', 'webos');
    await expect(stores.nth(1)).toHaveAttribute('data-soon', 'true');
    await expect(stores.nth(1).locator('a')).toHaveCount(0);
    await expect(stores.nth(1)).toContainText(t(lang, 'home.storeSoon'));
    // With a store page there is no "email updates" button in the hero, and "Get Lablo" leads to the hero's buttons.
    await expect(page.getByTestId('home-updates-link')).toHaveCount(0);
    await expect(page.getByTestId('home-get')).toHaveAttribute('href', '#get');
    await expect(page.getByTestId('home-get')).toHaveText(t(lang, 'home.storesTitle'));
    // With prices: the licence section, its link in the header, and the state's items.
    await expect(page.getByTestId('home-nav').locator('a')).toHaveText(homeItems(HOME_NAV, true).map((link) => t(lang, link.label, HOME_PARAMS)));
    await expect(page.getByTestId('home-licence')).toHaveCount(1);
    await expect(page.getByTestId('home-buy')).toHaveAttribute('href', `/buy?lang=${lang}`);
    await expect(page.getByTestId('home-facts').locator('li')).toHaveCount(homeItems(HOME_FACTS, true).length);
    await expect(page.getByTestId('home-tile')).toHaveCount(homeItems(HOME_TILES, true).length);
    await expect(page.getByTestId('home-question').locator('summary')).toHaveText(homeItems(HOME_QUESTIONS, true).map((item) => t(lang, item.title, HOME_PARAMS)));

    await expect(page.getByTestId('home-privacy-more')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('home-terms')).toHaveAttribute('href', `/terms?lang=${lang}`);
    await expect(page.getByTestId('home-privacy-link')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('home-terms')).toHaveText(legalDoc(legal, 'terms').title);
    const mail = page.getByTestId('home-contact');
    await expect(mail).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
    await expect(mail).toHaveAttribute('dir', 'ltr');
    // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
    await expect(page.locator('body')).not.toContainText(LEGAL_DRAFT_MARK[legal]);
    await fits(page, `home-${lang}`);
    // The board's phone has no section links and no "Get Lablo" (the hero's buttons are right under the header); a desktop has both.
    await expect(page.getByTestId('home-nav')).toBeHidden();
    await expect(page.getByTestId('home-get')).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByTestId('home-nav')).toBeVisible();
    await expect(page.getByTestId('home-get')).toBeVisible();
  });
}

test("/: the browser's language (its Accept-Language) picks the language, ?lang= overrides it, English is the default", async ({ browser, baseURL }) => {
  const open = async (locale: string, query: string) => {
    const context = await browser.newContext({ baseURL: baseURL!, locale });
    const page = await context.newPage();
    await page.goto(`/${query}`);
    const lang = await page.getByTestId('home').getAttribute('data-lang');
    await context.close();
    return lang;
  };
  expect(await open('ar-SA', '')).toBe('ar');
  expect(await open('ar-SA', '?lang=en')).toBe('en');
  expect(await open('fr-FR', '')).toBe('fr');
  expect(await open('fr-CA', '')).toBe('fr');
  expect(await open('es-MX', '')).toBe('es');
  expect(await open('de-DE', '')).toBe('en');
  expect(await open('en-US', '?lang=ar')).toBe('ar');
  expect(await open('ar', '?lang=zz')).toBe('ar');
});

test('/: the language switch, and the legal pages open in the language being read', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.getByTestId('home-switch-ar').click();
  await expect(page).toHaveURL(/\/\?lang=ar$/);
  await expect(page.getByTestId('home')).toHaveAttribute('lang', 'ar');
  await page.getByTestId('home-privacy-more').click();
  await expect(page).toHaveURL(/\/privacy\?lang=ar$/);
  await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('ar', 'privacy').title);
  await page.goBack();
  await page.getByTestId('home-terms').click();
  await expect(page).toHaveURL(/\/terms\?lang=ar$/);
  await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('ar', 'terms').title);
  await page.goBack();
  // French and Spanish: their own words, and their own legal pages (step 84e3).
  await page.getByTestId('home-switch-fr').click();
  await expect(page).toHaveURL(/\/\?lang=fr$/);
  await expect(page.getByTestId('home')).toHaveAttribute('lang', 'fr');
  await page.getByTestId('home-terms').click();
  await expect(page).toHaveURL(/\/terms\?lang=fr$/);
  await expect(page.getByTestId('legal')).toHaveAttribute('data-lang', 'fr');
  await expect(page.getByTestId('legal')).toHaveAttribute('lang', 'fr');
  await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('fr', 'terms').title);
  await page.goBack();
  await page.getByTestId('home-switch-es').click();
  await expect(page).toHaveURL(/\/\?lang=es$/);
  await expect(page.getByTestId('home')).toHaveAttribute('lang', 'es');
  await page.getByTestId('home-privacy-more').click();
  await expect(page).toHaveURL(/\/privacy\?lang=es$/);
  await expect(page.getByTestId('legal')).toHaveAttribute('lang', 'es');
  await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('es', 'privacy').title);
  await page.goBack();
  await page.getByTestId('home-switch-en').click();
  await expect(page.getByTestId('home')).toHaveAttribute('lang', 'en');
});

test('/: the skip link is the first stop, hidden until focused, and lands on <main>', async ({ page }) => {
  await page.goto('/?lang=en');
  const skip = page.getByTestId('site-skip');
  await expect(skip).toHaveText(t('en', 'site.skip'));
  await expect(skip).toHaveAttribute('href', '#main');
  // Out of sight until a key reaches it.
  const hidden = (await skip.boundingBox())!;
  expect(hidden.y + hidden.height, 'above the page').toBeLessThanOrEqual(0);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  const shown = (await skip.boundingBox())!;
  expect(shown.y, 'in sight').toBeGreaterThanOrEqual(0);
  expect(shown.height, 'a 48 px target').toBeGreaterThanOrEqual(47.5);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/\?lang=en#main$/);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
  await expect(skip).not.toBeFocused();
});

test.describe('the second server: no prices and no store page yet', () => {
  test.use({ baseURL: `http://127.0.0.1:${E2E_SAMSUNG_PORT}` });

  for (const lang of LANGS) {
    test(`/?lang=${lang}: "Coming soon" for both TVs, the email updates lead, no licence`, async ({ page }) => {
      await page.goto(`/?lang=${lang}`);
      const stores = page.getByTestId('home-store');
      await expect(stores).toHaveCount(2);
      for (const index of [0, 1]) {
        await expect(stores.nth(index)).toHaveAttribute('data-soon', 'true');
        await expect(stores.nth(index).locator('a')).toHaveCount(0);
      }
      // The hero's main button and "Get Lablo" lead to the email updates, in the accent.
      const updates = page.getByTestId('home-updates-link');
      await expect(updates).toHaveText(t(lang, 'sub.title'));
      await expect(updates).toHaveAttribute('href', '#updates');
      expect(await updates.evaluate((link) => [getComputedStyle(link).backgroundColor, getComputedStyle(link).color])).toEqual([ACCENT, ON_ACCENT]);
      await expect(page.getByTestId('home-get')).toHaveAttribute('href', '#updates');
      // Without prices: no licence section and no link to it, and the other state's items.
      await expect(page.getByTestId('home-licence')).toHaveCount(0);
      await expect(page.getByTestId('home-buy')).toHaveCount(0);
      await expect(page.getByTestId('home-nav').locator('a')).toHaveText(homeItems(HOME_NAV, false).map((link) => t(lang, link.label, HOME_PARAMS)));
      await expect(page.getByTestId('home-facts').locator('li')).toHaveCount(homeItems(HOME_FACTS, false).length);
      await expect(page.getByTestId('home-tile')).toHaveCount(homeItems(HOME_TILES, false).length);
      await expect(page.getByTestId('home-question').locator('summary')).toHaveText(homeItems(HOME_QUESTIONS, false).map((item) => t(lang, item.title, HOME_PARAMS)));
      // The button reaches the form.
      await updates.click();
      await expect(page).toHaveURL(new RegExp(`/\\?lang=${lang}#updates$`));
      await expect(page.locator('#updates')).toBeInViewport();
      await fits(page, `home-soon-${lang}`);
    });
  }
});

test('/: a question opens with <details>, no script', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/?lang=en');
  const first = page.getByTestId('home-question').first();
  // The question is read as itself: its "+" is in an aria-hidden span (generated text counts in a name otherwise).
  await expect(first.locator('summary')).toHaveAccessibleName(t('en', homeItems(HOME_QUESTIONS, true)[0]!.title, HOME_PARAMS));
  const answer = first.locator('p');
  await expect(answer).toBeHidden();
  await first.locator('summary').click();
  await expect(answer).toBeVisible();
  await expect(answer).toHaveText(t('en', homeItems(HOME_QUESTIONS, true)[0]!.text, HOME_PARAMS));
  await context.close();
});

test('/: the page needs no script to read: its words are in the HTML the server sends', async ({ request }) => {
  const html = await (await request.get('/?lang=en')).text();
  for (const words of [t('en', 'home.howTitle'), t('en', 'home.storesTitle'), t('en', 'home.storeSoon'), t('en', 'helper.tvs.webos'), E2E_STORE_ENV.LABLO_STORE_TIZEN]) {
    expect(html).toContain(words);
  }
});
