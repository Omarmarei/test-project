import type { Page } from '@playwright/test';
import { LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { misfits } from '../../../e2e/text-fit';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { E2E_STORE_ENV } from '../test/web-db';
import { expect, shot, test } from './support';

/**
 * The landing page `/` against `next start` (RELAY step 83a's "Done when"): English, Arabic, and
 * since step 84e2 French and Spanish (whose legal quotes stay English's until step 84e3, marked
 * `lang="en"`), from `?lang=` and from `Accept-Language`; what Lablo is and the privacy note in legal.ts's own
 * words; the e2e server's one store page (`E2E_STORE_ENV`: Samsung's) linked and LG's "Coming
 * soon"; the legal links in the page's language; the policy headers; no text out of its box and
 * no link under 48 px at a Pixel 7's width and a 320 px phone's; nothing asked of another host
 * (the `requests` fixture checks, so no test follows the store's link).
 */

/** The links on the page under 48 px tall, each as `testid-or-text h`. */
function smallLinks(page: Page): Promise<string[]> {
  return page
    .getByTestId('home')
    .locator('a')
    .evaluateAll((links) =>
      links.flatMap((link) => {
        const box = link.getBoundingClientRect();
        return box.height >= 47.5 ? [] : [`${link.getAttribute('data-testid') ?? link.textContent} ${Math.round(box.height)}`];
      }),
    );
}

/** No text out of its box, no small link and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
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

    await expect(page.getByTestId('home-title')).toHaveText(t(lang, 'app.name'));
    await expect(page.getByTestId('home-tagline')).toHaveText(t(lang, 'home.tagline'));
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
    await expect(stores.nth(0)).toHaveText(t(lang, 'helper.tvs.tizen'));
    await expect(stores.nth(1)).toHaveAttribute('data-platform', 'webos');
    await expect(stores.nth(1)).toHaveAttribute('data-soon', 'true');
    await expect(stores.nth(1).locator('a')).toHaveCount(0);
    await expect(stores.nth(1)).toContainText(t(lang, 'home.storeSoon'));

    await expect(page.getByTestId('home-privacy-more')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('home-terms')).toHaveAttribute('href', `/terms?lang=${lang}`);
    await expect(page.getByTestId('home-privacy-link')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('home-terms')).toHaveText(legalDoc(legal, 'terms').title);
    const mail = page.getByTestId('home-contact');
    await expect(mail).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
    await expect(mail).toHaveAttribute('dir', 'ltr');
    if (LEGAL_DRAFT) await expect(page.getByTestId('home-draft')).toHaveText(LEGAL_DRAFT_MARK[legal]);
    await fits(page, `home-${lang}`);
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

test('/: the page needs no script to read: its words are in the HTML the server sends', async ({ request }) => {
  const html = await (await request.get('/?lang=en')).text();
  for (const words of [t('en', 'home.howTitle'), t('en', 'home.storesTitle'), t('en', 'home.storeSoon'), t('en', 'helper.tvs.webos'), E2E_STORE_ENV.LABLO_STORE_TIZEN]) {
    expect(html).toContain(words);
  }
});
