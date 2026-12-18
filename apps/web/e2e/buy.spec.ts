import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel } from '@lablo/crypto';
import type { LicenceProduct, LicenceTokenDoc, WebProduct } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import { LEGAL_CONTACT, legalDoc } from '@lablo/protocol/legal';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { misfits } from '../../../e2e/text-fit';
import { phoneCsp } from '../next.config';
import { codeMailHref, groupVoucher, priceText } from '../src/buy/format';
import { KEPT_FOR_MS } from '../src/buy/keep';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANG_NAMES, otherLangs } from '../src/phone/lang';
import { AGREED_NOW, E2E_SAMSUNG_PORT } from '../test/web-db';
import { narrowButtons, sharedLines } from './link-pages';
import { expect, orderPingback, shot, sql, test } from './support';

/**
 * The buy page `/buy` against `next start` (RELAY steps 78w3, 78w3c): the offers at the e2e
 * server's made-up prices (`E2E_SALE_ENV`: the default in USD, Saudi Arabia's in SAR by the geo
 * header), an order whose code the browser keeps (30 days at most) before the tab goes to
 * Paymentwall's widget (stood in for here: nothing reaches the real host), the way back to
 * `/buy?order=<id>&lang=<lang>` with a signed pingback paying the order, the code in a second tab,
 * its mail link, "I've saved it" and its undo, the code a scripted TV then redeems, the purge on
 * load, and the views for a lost code, a refund, a late payment, a browser that won't keep the
 * code, and an order that isn't one. Each view in English and Arabic fits a 412 px and a 320 px
 * phone, with 48 px taps. Step 78w4a: the page as a TV's QR opens it (`/buy?h=<household>`), the
 * household's widget, a signed pingback licensing the scripted TV, the paid view, and a link that
 * doesn't work. Step 84e2: French and Spanish, each view that has its own words fitting too, the
 * prices in the language's locale (fr-CA, es-US) and the legal titles in English's words, marked so.
 * Step 87b2: the e2e server can mail (its memory sender), so the page has its optional address box:
 * left empty, every order here is as before; `buyWithEmail` fills it, in English and Arabic.
 */

const PAYMENTWALL = 'https://api.paymentwall.com';
const WIDGET = `${PAYMENTWALL}/api/subscription`;
const ARABIC_DIGITS = /[٠-٩]/;

function buyRoot(page: Page) {
  return page.getByTestId('buy');
}

/** tokens.css' accent (`--color-accent`) and hairline (`--color-line`) as the browser computes them. */
const ACCENT = 'rgb(63, 208, 194)';
const HAIRLINE = 'rgba(255, 255, 255, 0.1)';

/** An element's top border colour, by test id. */
function borderColor(page: Page, testId: string): Promise<string> {
  return page.getByTestId(testId).evaluate((element) => getComputedStyle(element).borderTopColor);
}

/**
 * The page's buttons, stand-alone links, address field and gift tick (step 87b2) under a 48 px tap
 * either way, each as `testid-or-class w×h`. Since step 89e the language links, the way home and
 * the footer's links are the site header's and footer's (`site-lang`, `site-header__home`,
 * `site-footer__link`), and a link drawn as a button is `site-page__button`.
 */
function smallTaps(page: Page): Promise<string[]> {
  return buyRoot(page)
    .locator('button, .site-page__button, .site-lang, .site-header__home, .site-footer__link, .buy__input, .buy__tick')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.width >= 47.5 && box.height >= 47.5) return [];
        return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/** No text out of its box, no small tap and no sideways scroll at a Pixel 7's width and a 320 px phone's (then back), with a shot of each. */
async function fits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, '[data-testid=buy]');
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await smallTaps(page);
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
    const narrow = await narrowButtons(page, '[data-testid=buy]');
    if (narrow.length > 0) found[`${name}-${width}-narrow`] = narrow;
    const shared = await sharedLines(page, '[data-testid=buy]');
    if (shared.length > 0) found[`${name}-${width}-shared`] = shared;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

/** Paymentwall's host, stood in for: each request to it gets a blank page and is kept; none reaches the real host. */
async function standIn(page: Page): Promise<URL[]> {
  const seen: URL[] = [];
  await page.route(
    (url) => url.origin === PAYMENTWALL,
    async (route) => {
      seen.push(new URL(route.request().url()));
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' });
    },
  );
  return seen;
}

/** Takes the stand-in's requests off the fixture's list, once this test has checked them: the page asked no other host. */
function forgetStandIn(requests: string[]): void {
  const kept = requests.filter((url) => new URL(url).origin !== PAYMENTWALL);
  requests.splice(0, requests.length, ...kept);
}

interface Bought {
  readonly order: string;
  readonly code: string;
  readonly widget: URL;
  /** The success URL's path and query: where Paymentwall sends the buyer back. */
  readonly back: string;
}

/**
 * Presses an offer's button and waits for the tab to reach the widget. The order's answer is read
 * on its way to the page (the tab leaves at once, and a page's response body goes with it): the
 * test sends the page's own request and hands the page that same answer.
 */
async function buy(page: Page, product: WebProduct): Promise<Bought> {
  let answer: { order: string; code: string; widget: string } | null = null;
  await page.route(
    (url) => url.pathname === '/v1/licence/order',
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      answer = (await response.json()) as { order: string; code: string; widget: string };
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const from = new URL(page.url()).origin;
  await page.getByTestId(`buy-${product}`).click();
  await page.waitForURL((url) => url.origin === PAYMENTWALL);
  expect(answer).not.toBeNull();
  const { order, code, widget } = answer!;
  const url = new URL(widget);
  const success = new URL(url.searchParams.get('success_url')!);
  // Back to exactly the page's origin, whose storage holds the code.
  expect(success.origin).toBe(from);
  return { order, code, widget: url, back: `${success.pathname}${success.search}` };
}

/**
 * A new TV (on no Lablo code) redeeming the code as its voucher field sends it: the status, on a
 * 200 the token's doc, else the answer's `error`. `country` is the TV's geo header (step 90e),
 * else the page context's.
 */
async function redeemed(page: Page, address: string, code: string, country?: string): Promise<{ status: number; doc: LicenceTokenDoc | null; error: unknown }> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const answer = await page.request.post('/v1/licence/redeem', {
    headers: { 'x-forwarded-for': address, origin: 'null', ...(country === undefined ? {} : { 'x-vercel-ip-country': country }) },
    data: { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', code },
  });
  const status = answer.status();
  if (status === 200) return { status, doc: licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(await answer.json()).doc)), error: null };
  return { status, doc: null, error: ((await answer.json().catch(() => ({}))) as { error?: unknown }).error };
}

/** A TV redeeming the code as its voucher field sends it. */
async function redeem(page: Page, address: string, code: string, country?: string): Promise<number> {
  return (await redeemed(page, address, code, country)).status;
}

const refOf = (order: string): string => `b${order.slice(1, 13)}`;

/** The switch's links on a page in `lang`: the other three languages, each keeping `kept` (the query after the language). */
const switchHrefs = (lang: Lang, kept = ''): string[] => otherLangs(lang).map((other) => `/buy?lang=${other}${kept}`);

/** The switch's links as the page has them. */
function hrefsOf(page: Page): Promise<(string | null)[]> {
  return page
    .getByTestId('buy-switch')
    .locator('a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
}

test('/buy in English: the US prices, the policy headers, the legal links, and the page fits', async ({ page }) => {
  const answer = await page.goto('/buy?lang=en');
  expect(answer?.status()).toBe(200);
  // Its own origin only, whatever the build's R2.
  expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  expect(answer?.headers()['x-content-type-options']).toBe('nosniff');

  const root = buyRoot(page);
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(root).toHaveAttribute('dir', 'ltr');
  await expect(root).toHaveAttribute('data-view', 'offers');
  await expect(page).toHaveTitle(t('en', 'buy.meta.title'));
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.title'));
  // Decision 20 (step 90b1): a One and a Home, at the e2e server's US prices.
  await expect(page.getByTestId('buy-one')).toHaveText(t('en', 'buy.buy', { price: '$12.99' }));
  await expect(page.getByTestId('buy-home')).toHaveText(t('en', 'buy.buy', { price: '$24.99' }));
  await expect(page.getByTestId('buy-offer-one')).toContainText(t('en', 'buy.one'));
  await expect(page.getByTestId('buy-offer-one')).toContainText(t('en', 'buy.oneLine'));
  await expect(page.getByTestId('buy-offer-home')).toContainText(t('en', 'buy.home'));
  await expect(page.getByTestId('buy-offer-home')).toContainText(t('en', 'buy.homeLine'));
  await expect(buyRoot(page).locator('.buy__offer')).toHaveCount(2);
  // Task 10: the box over the offers says what each button agrees to, in this order.
  const box = page.getByTestId('buy-box');
  await expect(box.locator('h2')).toHaveText(t('en', 'buy.boxTitle'));
  expect(await box.locator('li').evaluateAll((items) => items.map((item) => item.getAttribute('data-testid')))).toStrictEqual(['buy-licence', 'buy-promise', 'buy-tax', 'buy-refund']);
  await expect(page.getByTestId('buy-licence')).toHaveText(t('en', 'buy.boxLicence'));
  await expect(page.getByTestId('buy-tax')).toHaveText(t('en', 'buy.boxTax'));
  await expect(page.getByTestId('buy-box-terms')).toContainText(t('en', 'buy.boxTerms'));
  await expect(page.getByTestId('buy-terms-link')).toHaveAttribute('href', '/terms?lang=en');
  await expect(page.getByTestId('buy-terms-link')).toHaveText(t('en', 'buy.boxRead'));
  // Above the offers, so it is read before any button.
  expect((await box.boundingBox())!.y).toBeLessThan((await page.getByTestId('buy-offer-home').boundingBox())!.y);
  await expect(page.getByTestId('buy-privacy')).toHaveText(t('en', 'buy.privacy'));
  await expect(page.getByTestId('buy-terms')).toHaveAttribute('href', '/terms?lang=en');
  await expect(page.getByTestId('buy-terms')).toHaveText(legalDoc('en', 'terms').title);
  await expect(page.getByTestId('buy-privacy-link')).toHaveAttribute('href', '/privacy?lang=en');
  expect(await hrefsOf(page)).toStrictEqual(switchHrefs('en'));
  await expect(page.getByTestId('buy-switch').locator('a')).toHaveText(otherLangs('en').map((other) => LANG_NAMES[other]));
  // The new look (step 89e): the site's header and footer around one <main>, the Home's card marked by the accent's border.
  await expect(root.getByTestId('site-header')).toHaveCount(1);
  await expect(root.getByTestId('site-footer')).toHaveCount(1);
  await expect(root.locator('main')).toHaveCount(1);
  await expect(root.locator('main h1')).toHaveCount(1);
  await expect(page.getByTestId('site-home')).toHaveAttribute('href', '/?lang=en');
  await expect(page.getByTestId('buy-contact')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
  expect(await borderColor(page, 'buy-offer-home')).toBe(ACCENT);
  expect(await borderColor(page, 'buy-offer-one')).toBe(HAIRLINE);
  expect(await page.getByTestId('buy-home').evaluate((button) => getComputedStyle(button).backgroundColor)).toBe(ACCENT);
  // Not for search engines yet (the layout's).
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
  await fits(page, 'buy-offers-en');
});

test('/buy: the browser’s language picks the page’s, ?lang= overrides it, and the switch keeps the order', async ({ browser, baseURL }) => {
  const open = async (locale: string, query: string) => {
    const context = await browser.newContext({ baseURL: baseURL!, locale });
    const page = await context.newPage();
    await page.goto(`/buy${query}`);
    const lang = await buyRoot(page).getAttribute('data-lang');
    const hrefs = await hrefsOf(page);
    await context.close();
    return [lang, hrefs];
  };
  const order = `o${'0'.repeat(32)}`;
  expect(await open('ar-SA', '')).toStrictEqual(['ar', switchHrefs('ar')]);
  expect(await open('ar-SA', '?lang=en')).toStrictEqual(['en', switchHrefs('en')]);
  expect(await open('fr-FR', '')).toStrictEqual(['fr', switchHrefs('fr')]);
  expect(await open('fr-CA', '')).toStrictEqual(['fr', switchHrefs('fr')]);
  expect(await open('es-MX', '')).toStrictEqual(['es', switchHrefs('es')]);
  expect(await open('de-DE', '')).toStrictEqual(['en', switchHrefs('en')]);
  expect(await open('en-US', `?order=${order}&lang=ar`)).toStrictEqual(['ar', switchHrefs('ar', `&order=${order}`)]);
  expect(await open('en-US', `?order=${order}&lang=es`)).toStrictEqual(['es', switchHrefs('es', `&order=${order}`)]);
  // A link that isn't an order's isn't carried on.
  expect(await open('en-US', '?order=nothing')).toStrictEqual(['en', switchHrefs('en')]);
});

test('buying a Home: the code kept in this browser, Paymentwall’s widget, back to the code once paid, a second tab, the mail link, “I’ve saved it” and its undo, and a TV redeems it', async ({ page, request, address, requests }) => {
  const seen = await standIn(page);
  const calls: string[] = [];
  page.on('request', (sent) => {
    const url = new URL(sent.url());
    if (url.pathname.startsWith('/v1/')) calls.push(`${sent.method()} ${url.pathname} ${sent.postData() ?? ''}`.trim());
  });
  await page.goto('/buy?lang=en');
  const before = Date.now();
  const bought = await buy(page, 'home');
  const after = Date.now();

  // The widget: this order, its product and price, in English, back to this page.
  expect(`${bought.widget.origin}${bought.widget.pathname}`).toBe(WIDGET);
  const params = bought.widget.searchParams;
  expect([params.get('uid'), params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toStrictEqual([bought.order, 'LABLO_HOME', '24.99', 'USD', 'en']);
  expect(bought.back).toBe(`/buy?order=${bought.order}&lang=en`);
  expect(seen[0]?.toString()).toBe(bought.widget.toString());

  // Back before the payment reached Lablo: the code is in this browser for 30 days from the order, not on the page yet.
  await page.goto(bought.back);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'confirming');
  await expect(page.getByTestId('buy-status')).toHaveText(t('en', 'buy.confirming'));
  const key = `lablo.buy.${bought.order}`;
  const stored = await page.evaluate((name) => localStorage.getItem(name), key);
  const kept = JSON.parse(stored!) as { code: string; product: string; expires: number };
  expect([kept.code, kept.product]).toStrictEqual([bought.code, 'home']);
  expect(kept.expires).toBeGreaterThanOrEqual(before + KEPT_FOR_MS);
  expect(kept.expires).toBeLessThanOrEqual(after + KEPT_FOR_MS);
  expect(stored).toBe(JSON.stringify({ code: bought.code, product: 'home', expires: kept.expires }));
  await expect(page.getByTestId('buy-code')).toHaveCount(0);
  // Unpaid, the code is no voucher.
  expect(await redeem(page, address, bought.code)).toBe(404);

  const paid = await orderPingback(request, address, bought.order, 'LABLO_HOME', '0', refOf(bought.order));
  expect([paid.status(), await paid.text()]).toStrictEqual([200, 'OK']);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.paidTitle'));
  await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
  await expect(page.getByTestId('buy-code')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('buy-product')).toHaveText(t('en', 'buy.home'));
  await expect(buyRoot(page)).toContainText(t('en', 'buy.use'));
  await expect(page.getByTestId('buy-mail')).toHaveAttribute('href', codeMailHref('en', bought.code, 'home'));
  await expect(page.getByTestId('buy-mail')).toHaveText(t('en', 'buy.mail'));
  await expect(page.getByTestId('buy-keep')).toHaveText(t('en', 'buy.keep'));
  await fits(page, 'buy-paid-en');

  // A reload shows it again, and so does a second tab (a bank's app bringing the buyer back in a new one).
  await page.reload();
  await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code), { timeout: 10_000 });
  const second = await page.context().newPage();
  await second.goto(bought.back);
  await expect(buyRoot(second)).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
  await expect(second.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
  await second.close();

  // The code works on a TV, once: a Home, on a TV that holds no Lablo code (so nothing of a code's).
  const used = await redeemed(page, address, bought.code);
  expect(used.status).toBe(200);
  expect(used.doc).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 0 });
  expect(used.doc).not.toHaveProperty('codeLicence');
  expect(await redeem(page, address, bought.code)).toBe(409);

  // The code box is a group named by its label; the code isn't for a translator. "Copy" says it copied (step 89e: and starts again from "Copy" after the undo below).
  await expect(page.getByTestId('buy-code-box')).toHaveAttribute('role', 'group');
  await expect(page.getByTestId('buy-code-box')).toHaveAttribute('aria-labelledby', 'buy-code-label');
  await expect(page.locator('#buy-code-label')).toHaveText(t('en', 'buy.codeLabel'));
  await expect(page.getByTestId('buy-code')).toHaveAttribute('translate', 'no');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByTestId('buy-copy').click();
  await expect(page.getByTestId('buy-copy')).toHaveText(t('en', 'buy.copied'));

  // "I've saved it": the code leaves this browser and the page; "Show the code again" undoes it while the page is open.
  await page.getByTestId('buy-saved').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'saved');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.savedTitle'));
  await expect(page.getByTestId('buy-title')).toBeFocused();
  await expect(page.getByTestId('buy-code')).toHaveCount(0);
  await expect(buyRoot(page)).not.toContainText(bought.code.slice(0, 4));
  await expect(buyRoot(page)).toContainText(t('en', 'buy.savedBody'));
  await expect(buyRoot(page)).toContainText(t('en', 'buy.use'));
  // Support, after "Lost your code?" (step 87b2: the e2e server can mail).
  await expect(page.getByTestId('buy-support').locator('a[href^="mailto:"]')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
  await expect(page.getByTestId('buy-lost-link')).toHaveAttribute('href', '/buy/lost?lang=en');
  expect(await page.evaluate((name) => localStorage.getItem(name), key)).toBeNull();
  await fits(page, 'buy-saved-en');
  await page.getByTestId('buy-show').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'paid');
  await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
  await expect(page.getByTestId('buy-copy')).toHaveText(t('en', 'buy.copy'));
  // Kept again as it was: the same 30 days.
  expect(await page.evaluate((name) => localStorage.getItem(name), key)).toBe(stored);
  await page.getByTestId('buy-saved').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'saved');
  // Once the page is left, this browser has no code for the order.
  await page.reload();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'lost', { timeout: 10_000 });

  // The page's requests to our API: the order's POST with the product and the language only, then the state's reads; the code in none.
  // (The scripted TV's redeems go through the API context, not the page.)
  expect(calls[0]).toBe(`POST /v1/licence/order {"product":"home","lang":"en","terms":"${TERMS_VERSION}"}`);
  expect(new Set(calls.slice(1))).toEqual(new Set([`GET /v1/licence/order/${bought.order}`]));
  expect(requests.filter((url) => url.includes(bought.code))).toEqual([]);
  // The only other host asked: the widget's (stood in for).
  expect(requests.filter((url) => new URL(url).origin === PAYMENTWALL)).toEqual([bought.widget.toString()]);
  forgetStandIn(requests);
});

test('buying a One in Arabic from Saudi Arabia: SAR prices in Latin digits, the code once paid, lost in another browser, then refunded', async ({ page, browser, baseURL, request, address, requests }) => {
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'SA' });
  await standIn(page);
  await page.goto('/buy?lang=ar');
  const root = buyRoot(page);
  await expect(root).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.title'));
  for (const [product, amount] of [
    ['one', '49.00'],
    ['home', '94.00'],
  ] as const) {
    const label = (await page.getByTestId(`buy-${product}`).textContent()) ?? '';
    expect(label).toContain(amount);
    expect(label).not.toMatch(ARABIC_DIGITS);
  }
  await fits(page, 'buy-offers-ar');
  // Task 10: the box in Arabic, Saudi Arabia's refund line (none on a change of mind until its rule of
  // 26 May 2027, protocol's refunds.ts), the button that agrees and pays; with
  // the browser's text twice as large it still fits (a phone's "Larger text").
  await expect(page.getByTestId('buy-box').locator('h2')).toHaveText(t('ar', 'buy.boxTitle'));
  await expect(page.getByTestId('buy-licence')).toHaveText(t('ar', 'buy.boxLicence'));
  await expect(page.getByTestId('buy-tax')).toHaveText(t('ar', 'buy.boxTax'));
  await expect(page.getByTestId('buy-refund')).toHaveText(t('ar', 'buy.refundNone'));
  await expect(page.getByTestId('buy-terms-link')).toHaveAttribute('href', '/terms?lang=ar');
  // (The price is isolated in the words: their part before it.)
  expect((await page.getByTestId('buy-one').textContent()) ?? '').toContain('أوافق وأدفع');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await fits(page, 'buy-box-ar-larger');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });

  const bought = await buy(page, 'one');
  const params = bought.widget.searchParams;
  expect([params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toStrictEqual(['LABLO_ONE', '49.00', 'SAR', 'ar']);
  expect(bought.back).toBe(`/buy?order=${bought.order}&lang=ar`);

  // Paid before the buyer is back: the first read shows the code.
  const ref = refOf(bought.order);
  expect((await orderPingback(request, address, bought.order, 'LABLO_ONE', '0', ref)).status()).toBe(200);
  await page.goto(bought.back);
  await expect(root).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
  await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
  await expect(page.getByTestId('buy-product')).toHaveText(t('ar', 'buy.one'));
  await expect(page.getByTestId('buy-mail')).toHaveAttribute('href', codeMailHref('ar', bought.code, 'one'));
  await expect(page.getByTestId('buy-mail')).toHaveText(t('ar', 'buy.mail'));
  await fits(page, 'buy-paid-ar');

  // Another browser (or a cleared one) at the same link: paid, but no code here; the support line.
  const other = await browser.newContext({ baseURL: baseURL!, extraHTTPHeaders: { 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' } });
  const elsewhere = await other.newPage();
  await elsewhere.goto(bought.back);
  await expect(buyRoot(elsewhere)).toHaveAttribute('data-view', 'lost', { timeout: 10_000 });
  await expect(elsewhere.getByTestId('buy-title')).toHaveText(t('ar', 'buy.lostTitle'));
  await expect(elsewhere.getByTestId('buy-support')).toContainText(t('ar', 'buy.lostHelp'));
  await expect(elsewhere.getByTestId('buy-support').locator('a[href^="mailto:"]')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
  await expect(elsewhere.getByTestId('buy-lost-link')).toHaveAttribute('href', '/buy/lost?lang=ar');
  await expect(buyRoot(elsewhere)).not.toContainText(bought.code.slice(0, 4));
  await fits(elsewhere, 'buy-lost-ar');
  await other.close();

  // Refunded: the page says the code no longer works.
  expect((await orderPingback(request, address, bought.order, 'LABLO_ONE', '2', ref)).status()).toBe(200);
  await page.reload();
  await expect(root).toHaveAttribute('data-view', 'refunded', { timeout: 10_000 });
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.refundedTitle'));
  await fits(page, 'buy-refunded-ar');
  expect(await redeem(page, address, bought.code)).toBe(409);
  forgetStandIn(requests);
});

/** The code mails the e2e server's memory sender holds for `email`, the newest first. */
async function mailsTo(request: APIRequestContext, email: string): Promise<{ text: string }[]> {
  return ((await (await request.get(`/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: { text: string }[] }).mails;
}

/**
 * Step 87b2: an order given with an address in `lang`. An address that isn't one is said before
 * any order (no request), the address is shown back as the order keeps it (trimmed, lower case),
 * the order's body and Paymentwall's widget carry it (and the gift tick), the paid pingback's code
 * mail holds the page's code, and the paid view says where it went instead of offering the mail
 * to oneself; "Lost your code?" links to `/buy/lost`. Each view fits at 412 and 320 px.
 */
async function buyWithEmail(page: Page, request: APIRequestContext, address: string, requests: string[], lang: 'en' | 'ar', gift: boolean): Promise<void> {
  await standIn(page);
  const calls: string[] = [];
  page.on('request', (sent) => {
    const url = new URL(sent.url());
    if (url.pathname.startsWith('/v1/')) calls.push(`${sent.method()} ${url.pathname} ${sent.postData() ?? ''}`.trim());
  });
  const buyer = `e2e-buy-${randomBytes(6).toString('hex')}@example.com`;
  try {
    await page.goto(`/buy?lang=${lang}`);
    const root = buyRoot(page);
    const box = page.getByTestId('buy-email-box');
    await expect(box).toBeVisible();
    await expect(page.getByTestId('buy-privacy')).toHaveText(t(lang, 'buy.privacy'));

    // An address that isn't one: said, the field focused, and no order.
    await page.getByTestId('buy-email').fill('not-an-address');
    await page.getByTestId('buy-one').click();
    await expect(page.getByTestId('buy-email-bad')).toHaveText(t(lang, 'buy.emailBad'));
    await expect(page.getByTestId('buy-email')).toBeFocused();
    await expect(page.getByTestId('buy-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('buy-email-to')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-view', 'offers');
    expect(calls).toEqual([]);
    await fits(page, `buy-email-bad-${lang}`);

    // Typed again: the note goes, and the address shows back as the order keeps it.
    await page.getByTestId('buy-email').fill(` ${buyer.toUpperCase()} `);
    await expect(page.getByTestId('buy-email-bad')).toHaveCount(0);
    await expect(page.getByTestId('buy-email')).not.toHaveAttribute('aria-invalid', /./);
    await expect(page.getByTestId('buy-email-shown')).toHaveText(buyer);
    await expect(page.getByTestId('buy-email-to')).toHaveText(`${t(lang, 'buy.emailTo')}${buyer}`);
    if (gift) await page.getByTestId('buy-gift').check();
    await fits(page, `buy-email-${lang}`);

    const bought = await buy(page, 'one');
    expect(calls).toEqual([`POST /v1/licence/order {"product":"one","lang":"${lang}","terms":"${TERMS_VERSION}","email":"${buyer}","gift":${gift}}`]);
    expect([bought.widget.searchParams.get('email'), bought.widget.searchParams.get('lang')]).toStrictEqual([buyer, lang]);
    expect(await sql('SELECT 1 FROM "BuyerMail" WHERE "orderId" = $1 AND "email" = $2 AND "gift" = $3 AND "lang" = $4 AND "sealedCode" IS NOT NULL', [bought.order, buyer, gift, lang])).toBe(1);

    // Paid: the code mail goes after the pingback's answer, and holds the code the page shows.
    const paid = await orderPingback(request, address, bought.order, 'LABLO_ONE', '0', refOf(bought.order));
    expect([paid.status(), await paid.text()]).toStrictEqual([200, 'OK']);
    await expect.poll(async () => (await mailsTo(request, buyer)).length, { timeout: 10_000 }).toBe(1);
    const [mail] = await mailsTo(request, buyer);
    expect(mail!.text.split('\n')).toContain(groupVoucher(bought.code));
    // The One's name on its own line, never the Home's.
    expect(mail!.text.split('\n')).toContain(t(lang, 'buy.one'));
    expect(mail!.text).not.toContain(t(lang, 'buy.home'));

    await page.goto(bought.back);
    await expect(root).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
    await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
    await expect(page.getByTestId('buy-mailed')).toHaveText(`${t(lang, 'buy.mailedTo')}${buyer}`);
    await expect(page.getByTestId('buy-mailed-to')).toHaveAttribute('dir', 'ltr');
    // Mailed by us: no mail to oneself, and the keep line says so.
    await expect(page.getByTestId('buy-mail')).toHaveCount(0);
    await expect(page.getByTestId('buy-keep')).toHaveText(t(lang, 'buy.keepMailed'));
    const kept = JSON.parse((await page.evaluate((name) => localStorage.getItem(name), `lablo.buy.${bought.order}`))!) as Record<string, unknown>;
    expect([kept.code, kept.product, kept.email]).toStrictEqual([bought.code, 'one', buyer]);
    await fits(page, `buy-paid-mailed-${lang}`);

    // The One covers the TV that types its code (decision 20): here a TV on no Lablo code, so nothing of a code's.
    const used = await redeemed(page, address, bought.code);
    expect(used.status).toBe(200);
    expect(used.doc).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, seats: 0 });
    expect(used.doc).not.toHaveProperty('codeLicence');

    // Saved and left: "Lost your code?" leads to its page, in the page's language; support stays.
    await page.getByTestId('buy-saved').click();
    await expect(root).toHaveAttribute('data-view', 'saved');
    await expect(page.getByTestId('buy-lost-link')).toHaveAttribute('href', `/buy/lost?lang=${lang}`);
    await expect(page.getByTestId('buy-lost-link')).toHaveText(t(lang, 'lost.name'));
    await expect(page.getByTestId('buy-support')).toContainText(t(lang, 'buy.lostHelp'));
    await expect(page.getByTestId('buy-support').locator('a[href^="mailto:"]')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
    await fits(page, `buy-saved-mailed-${lang}`);
    await page.reload();
    await expect(root).toHaveAttribute('data-view', 'lost', { timeout: 10_000 });
    await expect(page.getByTestId('buy-lost-link')).toBeVisible();
    await fits(page, `buy-lost-mailed-${lang}`);
    // The address went to our API and Paymentwall's widget only.
    expect(requests.filter((url) => url.includes(encodeURIComponent(buyer)) && new URL(url).origin !== PAYMENTWALL)).toEqual([]);
    forgetStandIn(requests);
  } finally {
    await sql('DELETE FROM "BuyerMail" WHERE "email" = $1', [buyer]);
  }
}

test('buying a One with an email in English (step 87b2): an address that isn’t one said first, the address shown back, the code mail holds the page’s code, and the paid view says where it went; each view fits', async ({ page, request, address, requests }) => {
  await buyWithEmail(page, request, address, requests, 'en', false);
});

test('buying a One as a gift with an email in Arabic (step 87b2): the same, right to left, the gift kept for the order; each view fits', async ({ page, request, address, requests }) => {
  await buyWithEmail(page, request, address, requests, 'ar', true);
});

test('a payment late to reach Lablo: 20 reads 3 s apart, then "Check again" reads again and shows the code', async ({ page, request, address, requests }) => {
  await standIn(page);
  await page.goto('/buy?lang=en');
  const bought = await buy(page, 'one');
  let reads = 0;
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname === `/v1/licence/order/${bought.order}`) reads += 1;
  });
  await page.clock.install();
  await page.goto(bought.back);
  const root = buyRoot(page);
  // Each jump lets the next read go once the page waits for it; a jump while a read is out changes nothing.
  const readTo = async (n: number) => {
    await expect
      .poll(
        async () => {
          if (reads < n) await page.clock.fastForward(3000);
          return reads;
        },
        { intervals: [50], timeout: 20_000 },
      )
      .toBe(n);
  };
  await readTo(20);
  await expect(root).toHaveAttribute('data-view', 'late');
  await expect(page.getByTestId('buy-late')).toHaveText(t('en', 'buy.late'));
  // No 21st read.
  await page.clock.fastForward(10_000);
  expect(reads).toBe(20);
  await fits(page, 'buy-late-en');

  expect((await orderPingback(request, address, bought.order, 'LABLO_ONE', '0', refOf(bought.order))).status()).toBe(200);
  // The status line is the same element through late, confirming and paid (step 89e): a mark set on it now stays.
  const status = page.getByTestId('buy-status');
  await expect(status).toHaveText('');
  await status.evaluate((el) => {
    (el as Marked).marked = true;
  });
  await page.getByTestId('buy-check').click();
  await expect(root).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
  expect(reads).toBe(21);
  await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
  await expect(status).toHaveText('');
  expect(await status.evaluate((el) => (el as Marked).marked === true)).toBe(true);
  forgetStandIn(requests);
});

/** A status element marked by a test: the mark stays while the page keeps the element. */
type Marked = HTMLElement & { marked?: boolean };

test('pressing Buy changes the status line’s words under the title (step 89e): the line was there, empty, before the press, so a screen reader says “Starting your payment…”', async ({ page, requests }) => {
  await standIn(page);
  // The order's answer waits until the test has read the page's "starting" view.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === '/v1/licence/order',
    async (route) => {
      await held;
      await route.continue();
    },
    { times: 1 },
  );
  await page.goto('/buy?lang=en');
  const status = page.getByTestId('buy-status');
  await expect(status).toHaveText('');
  await expect(status).toHaveAttribute('role', 'status');
  expect(await page.getByTestId('buy-title').evaluate((el) => el.nextElementSibling?.getAttribute('data-testid'))).toBe('buy-status');
  await status.evaluate((el) => {
    (el as Marked).marked = true;
  });

  await page.getByTestId('buy-one').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'ordering');
  await expect(status).toHaveText(t('en', 'buy.ordering'));
  expect(await status.evaluate((el) => (el as Marked).marked === true)).toBe(true);
  await expect(page.getByTestId('buy-title')).toBeFocused();
  await expect(page.getByTestId('buy-one')).toBeDisabled();
  await expect(page.getByTestId('buy-home')).toBeDisabled();

  release();
  await page.waitForURL((url) => url.origin === PAYMENTWALL);
  forgetStandIn(requests);
});

test('on load the page purges its own entries past their 30 days or unreadable, and leaves the rest of the origin’s storage', async ({ page }) => {
  await page.goto('/buy?lang=en');
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'offers');
  const live = `o${'1'.repeat(32)}`;
  const old = `o${'2'.repeat(32)}`;
  // Decision 20: an entry for a product the site no longer sells (a pass) is unreadable, so it goes too.
  const retired = `o${'3'.repeat(32)}`;
  await page.evaluate(
    ([liveKey, oldKey, retiredKey]) => {
      const now = Date.now();
      localStorage.setItem(liveKey!, JSON.stringify({ code: '7K3M9QZT2W4X', product: 'one', expires: now + 600_000 }));
      localStorage.setItem(oldKey!, JSON.stringify({ code: '7K3M9QZT2W4X', product: 'home', expires: now - 1 }));
      localStorage.setItem(retiredKey!, JSON.stringify({ code: '7K3M9QZT2W4X', product: 'pass', expires: now + 600_000 }));
      localStorage.setItem('lablo.buy.broken', '{');
      localStorage.setItem('lablo.theme', 'dark');
    },
    [`lablo.buy.${live}`, `lablo.buy.${old}`, `lablo.buy.${retired}`],
  );
  await page.reload();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'offers');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).sort())).toStrictEqual([`lablo.buy.${live}`, 'lablo.theme']);
});

test('a browser that won’t keep the code: no payment starts, and "Try again" goes back to the offers', async ({ page, requests }) => {
  const seen = await standIn(page);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  await page.goto('/buy?lang=en');
  await page.getByTestId('buy-one').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'storage');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.storageTitle'));
  await expect(page.getByTestId('buy-title')).toBeFocused();
  expect(seen).toEqual([]);
  expect(new URL(page.url()).origin).not.toBe(PAYMENTWALL);
  await fits(page, 'buy-storage-en');
  await page.getByTestId('buy-retry').click();
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'offers');
  expect(requests.filter((url) => new URL(url).origin === PAYMENTWALL)).toEqual([]);
});

test('an order that isn’t one: no such order (read once), a link that can’t be one (not read), and the way back to the offers', async ({ page }) => {
  const reads: string[] = [];
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.startsWith('/v1/licence/order/')) reads.push(new URL(sent.url()).pathname);
  });
  const missing = `o${'0'.repeat(32)}`;
  await page.goto(`/buy?order=${missing}&lang=ar`);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'unknown');
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.unknownTitle'));
  expect(reads).toEqual([`/v1/licence/order/${missing}`]);
  await fits(page, 'buy-unknown-ar');

  await page.goto('/buy?order=../health&lang=en');
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'unknown');
  expect(reads).toHaveLength(1);
  await page.getByTestId('buy-again').click();
  await expect(page).toHaveURL(/\/buy\?lang=en$/);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'offers');
});

/** A scripted TV on a new Lablo code: what the TV's "Buy on your phone" makes before its QR shows (step 78w4a). */
async function tvOnCode(request: APIRequestContext, address: string): Promise<{ tv: LicenceKeys; householdId: string; home: HouseholdKeys }> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const made = await request.post('/v1/licence/household', {
    headers: { 'x-forwarded-for': address, origin: 'null' },
    data: { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) },
  });
  expect(made.status()).toBe(200);
  // As every TV does: its check says where it is, so a QR for its code has a country to sell in.
  await tvCheck(request, address, tv);
  return { tv, householdId: home.householdId, home };
}

/** A second scripted TV joining the code `home` (it takes the next seat). */
async function tvJoins(request: APIRequestContext, address: string, home: HouseholdKeys): Promise<LicenceKeys> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const joined = await request.post('/v1/licence/seat', {
    headers: { 'x-forwarded-for': address, origin: 'null' },
    data: { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Bedroom', home.labelKey) },
  });
  expect(joined.status()).toBe(200);
  return tv;
}

/**
 * The TV's payment start (step 90b1), as its "Buy on your phone" sends it before the QR shows: the
 * One then paid covers this TV, and the QR sells at the price of `country`, where it is (step 98c2).
 */
async function paymentStart(request: APIRequestContext, address: string, tv: LicenceKeys, home: HouseholdKeys, country: string): Promise<void> {
  const started = await request.post('/v1/licence/payment', { headers: { 'x-forwarded-for': address, origin: 'null', 'x-vercel-ip-country': country }, data: { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth, ...AGREED_NOW } });
  expect(started.status()).toBe(204);
}

/** The TV's state from its next check. */
async function tvCheck(request: APIRequestContext, address: string, tv: LicenceKeys): Promise<LicenceTokenDoc> {
  const answer = await request.post('/v1/licence/check', { headers: { 'x-forwarded-for': address, origin: 'null' }, data: { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0' } });
  expect(answer.status()).toBe(200);
  return licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(await answer.json()).doc));
}

/** Presses an offer's button on a TV's page and waits for the tab to reach the widget (as `buy`, with no order and no code). */
async function buyForTv(page: Page, product: LicenceProduct): Promise<{ widget: URL; back: string; body: string }> {
  let answer: { widget: string } | null = null;
  let body = '';
  await page.route(
    (url) => url.pathname === '/v1/licence/order',
    async (route) => {
      body = route.request().postData() ?? '';
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      answer = (await response.json()) as { widget: string };
      expect(Object.keys(answer).sort()).toStrictEqual(['amount', 'currency', 'widget']);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const from = new URL(page.url()).origin;
  await page.getByTestId(`buy-${product}`).click();
  await page.waitForURL((url) => url.origin === PAYMENTWALL);
  const widget = new URL(answer!.widget);
  const success = new URL(widget.searchParams.get('success_url')!);
  expect(success.origin).toBe(from);
  return { widget, back: `${success.pathname}${success.search}`, body };
}

test('a TV’s QR in English: its household’s widget, nothing kept, the TV licensed by the payment, then the paid view; the page fits', async ({ page, request, address, requests }) => {
  const seen = await standIn(page);
  const { tv, householdId } = await tvOnCode(request, address);
  await page.goto(`/buy?h=${householdId}&lang=en`);
  const root = buyRoot(page);
  await expect(root).toHaveAttribute('data-view', 'offers');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.tvTitle'));
  await expect(page.getByTestId('buy-tv')).toHaveText(t('en', 'buy.tvBody'));
  // Decision 20 (step 90b1): on a TV's QR the One covers the TV that showed it; the Home's line is the code's.
  await expect(page.getByTestId('buy-offer-one')).toContainText(t('en', 'buy.tvOneLine'));
  await expect(page.getByTestId('buy-offer-one')).not.toContainText(t('en', 'buy.oneLine'));
  await expect(page.getByTestId('buy-offer-home')).toContainText(t('en', 'buy.homeLine'));
  await expect(page.getByTestId('buy-one')).toHaveText(t('en', 'buy.buy', { price: '$12.99' }));
  await expect(page.getByTestId('buy-home')).toHaveText(t('en', 'buy.buy', { price: '$24.99' }));
  // The code's how-to isn't for this page: there's no code.
  await expect(root).not.toContainText(t('en', 'buy.how2'));
  expect(await hrefsOf(page)).toStrictEqual(switchHrefs('en', `&h=${householdId}`));
  await fits(page, 'buy-tv-offers-en');

  const bought = await buyForTv(page, 'home');
  expect(bought.body).toBe(`{"product":"home","lang":"en","terms":"${TERMS_VERSION}","household":"${householdId}"}`);
  const hex = Buffer.from(householdId, 'base64url').toString('hex');
  const params = bought.widget.searchParams;
  expect(`${bought.widget.origin}${bought.widget.pathname}`).toBe(WIDGET);
  expect([params.get('uid'), params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toStrictEqual([hex, 'LABLO_HOME', '24.99', 'USD', 'en']);
  expect(bought.back).toBe(`/buy?h=${householdId}&paid=1&lang=en`);
  expect(seen.map(String)).toStrictEqual([bought.widget.toString()]);
  // Nothing kept in the browser: no code.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('lablo.buy.')))).toStrictEqual([]);

  // Paymentwall's pingback for the household: the TV's next check is licensed by the code's Home.
  const before = await tvCheck(request, address, tv);
  expect(before.state).not.toBe('licensed');
  expect(before).not.toHaveProperty('codeLicence');
  const paid = await orderPingback(request, address, hex, 'LABLO_HOME', '0', `qr${householdId.slice(0, 10)}`);
  expect([paid.status(), await paid.text()]).toStrictEqual([200, 'OK']);
  expect(await tvCheck(request, address, tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' }, seats: 1 });

  // Back from the widget: thanks, and the TV unlocks by itself; no read of anything.
  const reads: string[] = [];
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.startsWith('/v1/')) reads.push(sent.url());
  });
  await page.goto(bought.back);
  await expect(root).toHaveAttribute('data-view', 'tvPaid');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.tvPaidTitle'));
  await expect(page.getByTestId('buy-tv-paid')).toHaveText(t('en', 'buy.tvPaid'));
  await expect(root).toContainText(t('en', 'buy.tvPaidLate'));
  await expect(page.getByTestId('buy-support').locator('a')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
  expect(await hrefsOf(page)).toStrictEqual(switchHrefs('en', `&h=${householdId}&paid=1`));
  await fits(page, 'buy-tv-paid-en');
  expect(reads).toStrictEqual([]);
  expect(requests.filter((url) => new URL(url).origin === PAYMENTWALL)).toEqual([bought.widget.toString()]);
  forgetStandIn(requests);
});

test('a TV’s QR in Arabic, the TV in Saudi Arabia and the phone elsewhere: SAR prices (step 98c2), the One’s widget, the One covering the TV that showed the QR (not the code’s first TV), and the paid view; the page fits', async ({ page, request, address, requests }) => {
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' });
  await standIn(page);
  // Two TVs on the code; the second, added later, shows the QR (its payment start, step 90b1).
  const { tv: first, householdId, home } = await tvOnCode(request, address);
  const shower = await tvJoins(request, address, home);
  await paymentStart(request, address, shower, home, 'SA');
  await page.goto(`/buy?h=${householdId}&lang=ar`);
  const root = buyRoot(page);
  await expect(root).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.tvTitle'));
  await expect(page.getByTestId('buy-offer-one')).toContainText(t('ar', 'buy.tvOneLine'));
  await expect(page.getByTestId('buy-offer-home')).toContainText(t('ar', 'buy.homeLine'));
  for (const [product, amount] of [
    ['one', '49.00'],
    ['home', '94.00'],
  ] as const) {
    const label = (await page.getByTestId(`buy-${product}`).textContent()) ?? '';
    expect(label).toContain(amount);
    expect(label).not.toMatch(ARABIC_DIGITS);
  }
  await fits(page, 'buy-tv-offers-ar');

  const bought = await buyForTv(page, 'one');
  expect(bought.body).toBe(`{"product":"one","lang":"ar","terms":"${TERMS_VERSION}","household":"${householdId}"}`);
  const params = bought.widget.searchParams;
  expect([params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toStrictEqual(['LABLO_ONE', '49.00', 'SAR', 'ar']);
  expect(bought.back).toBe(`/buy?h=${householdId}&paid=1&lang=ar`);
  const paid = await orderPingback(request, address, params.get('uid')!, 'LABLO_ONE', '0', `qr${householdId.slice(0, 10)}`);
  expect(paid.status()).toBe(200);
  // The One covers the TV that showed the QR; the code's first TV stays as it was, and learns the code holds one One.
  const ONE = { kind: 'one', ones: 1 };
  expect(await tvCheck(request, address, shower)).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: ONE, seats: 2 });
  const other = await tvCheck(request, address, first);
  expect(other.state).not.toBe('licensed');
  expect(other).toMatchObject({ codeLicence: ONE, seats: 2 });

  await page.goto(bought.back);
  await expect(root).toHaveAttribute('data-view', 'tvPaid');
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.tvPaidTitle'));
  await fits(page, 'buy-tv-paid-ar');

  // Step 90c1: the code holds a One now, so its QR offers the upgrade in Home's place (SAR, Latin digits), then a One.
  await page.goto(`/buy?h=${householdId}&lang=ar`);
  await expect(root).toHaveAttribute('data-view', 'offers');
  expect(await offerOrder(page)).toStrictEqual(['buy-offer-upgrade', 'buy-offer-one']);
  await expect(page.getByTestId('buy-offer-upgrade')).toContainText(t('ar', 'buy.upgrade'));
  await expect(page.getByTestId('buy-offer-upgrade')).toContainText(t('ar', 'buy.upgradeLine'));
  const upgrade = (await page.getByTestId('buy-upgrade').textContent()) ?? '';
  expect(upgrade).toContain('45.00');
  expect(upgrade).not.toMatch(ARABIC_DIGITS);
  await fits(page, 'buy-tv-upgrade-ar');
  await desktopShot(page, 'buy-tv-upgrade-ar-desktop');
  forgetStandIn(requests);
});

test('a TV’s QR on a code holding a One (step 90c1): the upgrade in Home’s place, then a One; its widget, and the upgrade covering every TV on the code; the page fits', async ({ page, request, address, requests }) => {
  await standIn(page);
  const { tv: first, householdId, home } = await tvOnCode(request, address);
  const second = await tvJoins(request, address, home);
  const ref = `qr${householdId.slice(0, 10)}`;
  // A fresh code: Home and a One, no upgrade.
  await page.goto(`/buy?h=${householdId}&lang=en`);
  const root = buyRoot(page);
  expect(await offerOrder(page)).toStrictEqual(['buy-offer-home', 'buy-offer-one']);
  // Its One, bought on the QR and paid: it covers one TV of the two.
  const one = await buyForTv(page, 'one');
  expect((await orderPingback(request, address, one.widget.searchParams.get('uid')!, 'LABLO_ONE', '0', `${ref}1`)).status()).toBe(200);
  const ONE = { kind: 'one', ones: 1 };
  const states = async (): Promise<string[]> => [(await tvCheck(request, address, first)).state, (await tvCheck(request, address, second)).state].sort();
  expect(await tvCheck(request, address, first)).toMatchObject({ codeLicence: ONE, seats: 2 });
  expect((await states()).filter((state) => state === 'licensed')).toHaveLength(1);

  // The QR again: the upgrade first, at its own price, then a One; no Home.
  await page.goto(`/buy?h=${householdId}&lang=en`);
  await expect(root).toHaveAttribute('data-view', 'offers');
  expect(await offerOrder(page)).toStrictEqual(['buy-offer-upgrade', 'buy-offer-one']);
  await expect(page.getByTestId('buy-offer-upgrade')).toContainText(t('en', 'buy.upgrade'));
  await expect(page.getByTestId('buy-offer-upgrade')).toContainText(t('en', 'buy.upgradeLine'));
  await expect(page.getByTestId('buy-upgrade')).toHaveText(t('en', 'buy.buy', { price: '$12.00' }));
  await expect(page.getByTestId('buy-one')).toHaveText(t('en', 'buy.buy', { price: '$12.99' }));
  // Home's accent on the upgrade's card (it buys Home's cover), the hairline on the One's.
  expect(await borderColor(page, 'buy-offer-upgrade')).toBe(ACCENT);
  expect(await borderColor(page, 'buy-offer-one')).toBe(HAIRLINE);
  await fits(page, 'buy-tv-upgrade-en');
  await desktopShot(page, 'buy-tv-upgrade-en-desktop');

  // The upgrade's widget: Paymentwall's product LABLO_HOME_UPGRADE at $12.00, for the household.
  const bought = await buyForTv(page, 'upgrade');
  expect(bought.body).toBe(`{"product":"upgrade","lang":"en","terms":"${TERMS_VERSION}","household":"${householdId}"}`);
  const hex = Buffer.from(householdId, 'base64url').toString('hex');
  const params = bought.widget.searchParams;
  expect([params.get('uid'), params.get('ag_external_id'), params.get('amount'), params.get('currencyCode'), params.get('lang')]).toStrictEqual([hex, 'LABLO_HOME_UPGRADE', '12.00', 'USD', 'en']);
  expect(bought.back).toBe(`/buy?h=${householdId}&paid=1&lang=en`);

  // Paid: both TVs licensed, the code a Home; its QR offers no upgrade any more.
  expect((await orderPingback(request, address, hex, 'LABLO_HOME_UPGRADE', '0', `${ref}2`)).status()).toBe(200);
  expect(await states()).toStrictEqual(['licensed', 'licensed']);
  expect(await tvCheck(request, address, second)).toMatchObject({ codeLicence: { kind: 'home' } });
  await page.goto(`/buy?h=${householdId}&lang=en`);
  expect(await offerOrder(page)).toStrictEqual(['buy-offer-home', 'buy-offer-one']);
  forgetStandIn(requests);
});

/** A shot at a desktop's width, its text in its boxes (step 90c1), then back to the phone's. */
async function desktopShot(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await misfits(page, '[data-testid=buy]')).toEqual([]);
  await shot(page, name);
  await page.setViewportSize(size);
}

/** The offers' cards on the page, in order. */
function offerOrder(page: Page): Promise<string[]> {
  return page.locator('[data-testid^=buy-offer-]').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-testid') ?? ''));
}

/** The page's prices for One and Home contain these amounts. */
async function pricesAre(page: Page, one: string, home: string): Promise<void> {
  for (const [product, amount] of [
    ['one', one],
    ['home', home],
  ] as const) {
    expect((await page.getByTestId(`buy-${product}`).textContent()) ?? '', product).toContain(amount);
  }
}

test('from Egypt (step 90e): codes at Egypt’s price, locked to Egypt and said so; a TV in Saudi Arabia is refused one and a TV in Egypt takes it; a code bought in the US works only there; the QR of a TV in Egypt sells at Egypt’s price with no lock', async ({ page, request, address, requests }) => {
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'EG' });
  await standIn(page);
  // `/buy` alone is the code's route: Egypt's entry locks its codes (`lock: true`), so it sells them, and says where they work under the promise and under the gift tick, by the country's name in the page's language.
  await page.goto('/buy?lang=en');
  await expect(page.getByTestId('buy-none')).toHaveCount(0);
  await pricesAre(page, '299.00', '499.00');
  await expect(page.getByTestId('buy-locked')).toHaveText(t('en', 'buy.locked', { country: 'Egypt' }));
  await expect(page.getByTestId('buy-gift-locked')).toHaveText(t('en', 'buy.giftLocked', { country: 'Egypt' }));
  await fits(page, 'buy-locked-en');
  await page.goto('/buy?lang=ar');
  await expect(page.getByTestId('buy-locked')).toHaveText(t('ar', 'buy.locked', { country: 'مصر' }));
  await expect(page.getByTestId('buy-gift-locked')).toHaveText(t('ar', 'buy.giftLocked', { country: 'مصر' }));
  await fits(page, 'buy-locked-ar');

  // A One bought and paid at Egypt's price.
  await page.goto('/buy?lang=en');
  const bought = await buy(page, 'one');
  const params = bought.widget.searchParams;
  expect([params.get('ag_external_id'), params.get('amount'), params.get('currencyCode')]).toStrictEqual(['LABLO_ONE', '299.00', 'EGP']);
  expect((await orderPingback(request, address, bought.order, 'LABLO_ONE', '0', refOf(bought.order))).status()).toBe(200);
  // A TV in Saudi Arabia is refused it (403 `other_country`), and the refusal used nothing: a TV in Egypt takes it, once.
  expect(await redeemed(page, address, bought.code, 'SA')).toMatchObject({ status: 403, doc: null, error: 'other_country' });
  const inEgypt = await redeemed(page, address, bought.code, 'EG');
  expect(inEgypt.status).toBe(200);
  expect(inEgypt.doc).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
  expect(await redeem(page, address, bought.code, 'EG')).toBe(409);

  // From the US, whose entry has no `lock`: its own prices, and its codes are locked to it all the same.
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' });
  await page.goto('/buy?lang=en');
  await pricesAre(page, '12.99', '24.99');
  await expect(page.getByTestId('buy-locked')).toHaveText(t('en', 'buy.locked', { country: 'United States' }));
  await expect(page.getByTestId('buy-gift-locked')).toHaveText(t('en', 'buy.giftLocked', { country: 'United States' }));
  const inUs = await buy(page, 'home');
  expect(inUs.widget.searchParams.get('currencyCode')).toBe('USD');
  expect((await orderPingback(request, address, inUs.order, 'LABLO_HOME', '0', refOf(inUs.order))).status()).toBe(200);
  expect(await redeemed(page, address, inUs.code, 'EG')).toMatchObject({ status: 403, error: 'other_country' });
  expect(await redeemed(page, address, inUs.code, 'US')).toMatchObject({ status: 200, doc: { state: 'licensed', licence: { kind: 'home' } } });

  // A TV's QR (`?h=`) is the household's route: the prices of the country its TV is in (step 98c2), and no lock (it sells to that household, not a code).
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'EG' });
  const abroad = await tvOnCode(request, address);
  await paymentStart(request, address, abroad.tv, abroad.home, 'US');
  await page.goto(`/buy?h=${abroad.householdId}&lang=en`);
  await pricesAre(page, '12.99', '24.99');
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' });
  const { tv, home, householdId } = await tvOnCode(request, address);
  await paymentStart(request, address, tv, home, 'EG');
  await page.goto(`/buy?h=${householdId}&lang=en`);
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.tvTitle'));
  await pricesAre(page, '299.00', '499.00');
  await expect(page.getByTestId('buy-none')).toHaveCount(0);
  await expect(page.getByTestId('buy-locked')).toHaveCount(0);
  await expect(page.getByTestId('buy-gift-locked')).toHaveCount(0);
  forgetStandIn(requests);
});

test('a TV’s link that doesn’t work: a malformed household (no request), or one the server doesn’t know, and the way to the code’s sale', async ({ page, requests }) => {
  const seen = await standIn(page);
  const posts: string[] = [];
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.startsWith('/v1/')) posts.push(`${sent.method()} ${new URL(sent.url()).pathname}`);
  });
  await page.goto(`/buy?h=${'A'.repeat(42)}B&lang=ar`);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'tvLink');
  await expect(page.getByTestId('buy-title')).toHaveText(t('ar', 'buy.tvLinkTitle'));
  // A household that isn't one isn't carried on.
  expect(await hrefsOf(page)).toStrictEqual(switchHrefs('ar'));
  await fits(page, 'buy-tv-link-ar');

  // A well-formed id no TV made: no country, so no price and no payment; a new QR is asked for.
  const stranger = householdKeys(new Uint8Array(randomBytes(32))).householdId;
  await page.goto(`/buy?h=${stranger}&lang=en`);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'tvLink');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.tvLinkTitle'));
  await expect(buyRoot(page)).toContainText(t('en', 'buy.tvLink'));
  await fits(page, 'buy-tv-link-en');
  expect(posts).toStrictEqual([]);
  expect(seen).toEqual([]);
  await page.getByTestId('buy-again').click();
  await expect(page).toHaveURL(/\/buy\?lang=en$/);
  await expect(buyRoot(page)).toHaveAttribute('data-view', 'offers');
  await expect(page.getByTestId('buy-title')).toHaveText(t('en', 'buy.title'));
  expect(requests.filter((url) => new URL(url).origin === PAYMENTWALL)).toEqual([]);
});

for (const lang of ['fr', 'es'] as const) {
  test(`/buy in ${lang === 'fr' ? 'French' : 'Spanish'} (step 84e2): the prices in its locale, English's legal titles marked so, a Home bought and paid, then saved; each view fits`, async ({ page, request, address, requests }) => {
    await standIn(page);
    await page.goto(`/buy?lang=${lang}`);
    const root = buyRoot(page);
    await expect(root).toHaveAttribute('lang', lang);
    await expect(root).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle(t(lang, 'buy.meta.title'));
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.title'));
    await expect(page.getByTestId('buy-one')).toHaveText(t(lang, 'buy.buy', { price: priceText(lang, '12.99', 'USD') }));
    await expect(page.getByTestId('buy-home')).toHaveText(t(lang, 'buy.buy', { price: priceText(lang, '24.99', 'USD') }));
    await expect(page.getByTestId('buy-offer-one')).toContainText(t(lang, 'buy.oneLine'));
    await expect(page.getByTestId('buy-offer-home')).toContainText(t(lang, 'buy.homeLine'));
    await expect(page.getByTestId('buy-privacy')).toHaveText(t(lang, 'buy.privacy'));
    // The legal pages keep the page's language in their links, and their titles are its own (step 84e3; English's, marked, until then).
    await expect(page.getByTestId('buy-terms')).toHaveAttribute('href', `/terms?lang=${lang}`);
    await expect(page.getByTestId('buy-terms')).toHaveText(legalDoc(lang, 'terms').title);
    await expect(page.getByTestId('buy-terms').locator('xpath=..')).not.toHaveAttribute('lang', /./);
    await expect(page.getByTestId('buy-privacy-link')).toHaveAttribute('href', `/privacy?lang=${lang}`);
    await expect(page.getByTestId('buy-privacy-link')).toHaveText(legalDoc(lang, 'privacy').title);
    await expect(page.getByTestId('buy-privacy-link').locator('xpath=..')).not.toHaveAttribute('lang', /./);
    expect(await hrefsOf(page)).toStrictEqual(switchHrefs(lang));
    await expect(page.getByTestId('buy-switch').locator('a')).toHaveText(otherLangs(lang).map((other) => LANG_NAMES[other]));
    await fits(page, `buy-offers-${lang}`);

    // Paymentwall's widget in the page's language, and back to it.
    const bought = await buy(page, 'home');
    expect(bought.widget.searchParams.get('lang')).toBe(lang);
    expect(bought.back).toBe(`/buy?order=${bought.order}&lang=${lang}`);
    await page.goto(bought.back);
    await expect(root).toHaveAttribute('data-view', 'confirming');
    await expect(page.getByTestId('buy-status')).toHaveText(t(lang, 'buy.confirming'));
    await fits(page, `buy-confirming-${lang}`);
    expect((await orderPingback(request, address, bought.order, 'LABLO_HOME', '0', refOf(bought.order))).status()).toBe(200);
    await expect(root).toHaveAttribute('data-view', 'paid', { timeout: 10_000 });
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.paidTitle'));
    await expect(page.getByTestId('buy-code')).toHaveText(groupVoucher(bought.code));
    await expect(page.getByTestId('buy-product')).toHaveText(t(lang, 'buy.home'));
    await expect(page.getByTestId('buy-mail')).toHaveAttribute('href', codeMailHref(lang, bought.code, 'home'));
    await expect(page.getByTestId('buy-mail')).toHaveText(t(lang, 'buy.mail'));
    await fits(page, `buy-paid-${lang}`);
    await page.getByTestId('buy-saved').click();
    await expect(root).toHaveAttribute('data-view', 'saved');
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.savedTitle'));
    await fits(page, `buy-saved-${lang}`);
    // Left, the page has no code for the order.
    await page.reload();
    await expect(root).toHaveAttribute('data-view', 'lost', { timeout: 10_000 });
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.lostTitle'));
    await fits(page, `buy-lost-${lang}`);
    forgetStandIn(requests);
  });

  test(`a TV’s QR in ${lang === 'fr' ? 'French' : 'Spanish'} (step 84e2): the offers, the paid view, a link that doesn’t work; each fits`, async ({ page, request, address }) => {
    const { householdId } = await tvOnCode(request, address);
    await page.goto(`/buy?h=${householdId}&lang=${lang}`);
    const root = buyRoot(page);
    await expect(root).toHaveAttribute('data-view', 'offers');
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.tvTitle'));
    await expect(page.getByTestId('buy-tv')).toHaveText(t(lang, 'buy.tvBody'));
    await expect(page.getByTestId('buy-offer-one')).toContainText(t(lang, 'buy.tvOneLine'));
    await expect(page.getByTestId('buy-offer-home')).toContainText(t(lang, 'buy.homeLine'));
    expect(await hrefsOf(page)).toStrictEqual(switchHrefs(lang, `&h=${householdId}`));
    await fits(page, `buy-tv-offers-${lang}`);

    // Back from the widget (no read of anything: the TV unlocks by itself).
    await page.goto(`/buy?h=${householdId}&paid=1&lang=${lang}`);
    await expect(root).toHaveAttribute('data-view', 'tvPaid');
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.tvPaidTitle'));
    await expect(page.getByTestId('buy-tv-paid')).toHaveText(t(lang, 'buy.tvPaid'));
    await expect(root).toContainText(t(lang, 'buy.tvPaidLate'));
    expect(await hrefsOf(page)).toStrictEqual(switchHrefs(lang, `&h=${householdId}&paid=1`));
    await fits(page, `buy-tv-paid-${lang}`);

    await page.goto(`/buy?h=${'A'.repeat(42)}B&lang=${lang}`);
    await expect(root).toHaveAttribute('data-view', 'tvLink');
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.tvLinkTitle'));
    await expect(root).toContainText(t(lang, 'buy.tvLink'));
    await fits(page, `buy-tv-link-${lang}`);
    await page.getByTestId('buy-again').click();
    await expect(page).toHaveURL(new RegExp(`/buy\\?lang=${lang}$`));
    await expect(page.getByTestId('buy-title')).toHaveText(t(lang, 'buy.title'));
  });
}

test('while the sale is off the page doesn’t exist: 404 on a server without LABLO_WEB_PRICES', async ({ request }) => {
  const answer = await request.get(`http://127.0.0.1:${E2E_SAMSUNG_PORT}/buy?lang=en`);
  expect(answer.status()).toBe(404);
});
