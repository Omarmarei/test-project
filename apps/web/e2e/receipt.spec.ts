import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { companyLine, TEST_COMPANY } from '../src/server/company';
import { fits, siteChrome } from './link-pages';
import { expect, orderPingback, test } from './support';

/**
 * The buyer's copy of the contract against `next start` (legal run Task 10 step 3): a real order
 * given with an address is paid, its code mail links `/receipt/<token>` and names the seller; the
 * page shows the seller, the number, the date, the product, the price, the tax, the country, the
 * terms' version with its link and the country's refund line, in Arabic first for Egypt with the
 * reader's language beside it, and in the reader's alone elsewhere. It prints, sends no referrer,
 * isn't indexed, fits a 320 px phone; a refund shows on it at once; a token that isn't signed says
 * so, with support's address. The e2e server sells as the stand-in company (`TEST_COMPANY`).
 */

const hex = (bytes: number): string => randomBytes(bytes).toString('hex');
const ROOT = '[data-testid=receipt]';

interface Mail {
  readonly subject: string;
  readonly text: string;
}

async function mails(request: APIRequestContext, email: string): Promise<Mail[]> {
  return ((await (await request.get(`/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: Mail[] }).mails;
}

/** A paid order from `country` in `lang`, with an address: its id and the copy's path from the code mail. */
async function paidOrder(request: APIRequestContext, address: string, country: string, lang: Lang): Promise<{ order: string; path: string; ref: string; mail: Mail }> {
  const email = `e2e-receipt-${lang}-${hex(6)}@example.com`;
  const made = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address, 'x-vercel-ip-country': country }, data: { product: 'one', lang, terms: TERMS_VERSION, email } });
  expect(made.status()).toBe(201);
  const { order } = (await made.json()) as { order: string };
  const ref = `e2e-receipt-${hex(6)}`;
  const paid = await orderPingback(request, address, order, 'LABLO_ONE', '0', ref);
  expect([paid.status(), await paid.text()]).toEqual([200, 'OK']);
  await expect.poll(async () => (await mails(request, email)).length, { timeout: 10_000 }).toBe(1);
  const [mail] = await mails(request, email);
  const lines = mail!.text.split('\n');
  const link = lines[lines.indexOf(t(lang, 'receipt.mailLine')) + 1]!;
  expect(link).toMatch(new RegExp(`/receipt/o[0-9a-f]{32}\\.[A-Za-z0-9_-]{43}\\?lang=${lang}$`));
  // The seller's line before the signature.
  expect(lines).toContain(companyLine(TEST_COMPANY));
  const url = new URL(link);
  return { order, path: url.pathname + url.search, ref, mail: mail! };
}

/** A row's value in the column of `lang`. */
const value = (page: Page, lang: Lang, row: string) => page.getByTestId(`receipt-${lang}-${row}`).locator('dd');

test('Egypt, read in English: the copy in Arabic and in English side by side, every row, printable, private; a refund shows on it', async ({ page, request, address }) => {
  const { order, path, ref } = await paidOrder(request, address, 'EG', 'en');
  const answer = await page.goto(path);
  expect(answer?.status()).toBe(200);
  expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
  await expect(page).toHaveTitle(t('en', 'receipt.meta'));

  const root = page.getByTestId('receipt');
  await expect(root).toHaveAttribute('data-langs', 'ar en');
  await expect(page.getByTestId('receipt-title')).toHaveText(t('en', 'receipt.title'));
  for (const lang of ['ar', 'en'] as const) {
    const column = page.getByTestId(`receipt-${lang}`);
    await expect(column).toHaveAttribute('lang', lang);
    await expect(column).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    await expect(value(page, lang, 'seller')).toHaveText(`${TEST_COMPANY.name} (${TEST_COMPANY.form})`);
    await expect(value(page, lang, 'address')).toHaveText(TEST_COMPANY.address);
    await expect(value(page, lang, 'number')).toHaveText(`L-${order}`);
    // Numbers and codes read left to right in both columns, at the column's own edge (the Arabic one's right).
    for (const row of ['number', 'phone', 'register']) await expect(value(page, lang, row)).toHaveAttribute('dir', 'ltr');
    await expect(value(page, lang, 'address')).toHaveAttribute('dir', 'auto');
    expect(await value(page, lang, 'phone').evaluate((dd) => getComputedStyle(dd).textAlign)).toBe(lang === 'ar' ? 'right' : 'start');
    await expect(value(page, lang, 'product')).toHaveText(t(lang, 'buy.one'));
    await expect(value(page, lang, 'price')).toContainText('299');
    await expect(value(page, lang, 'tax')).toHaveText(t(lang, 'buy.boxTax'));
    await expect(value(page, lang, 'terms')).toHaveText(t(lang, 'receipt.termsVersion', { version: TERMS_VERSION }));
    await expect(value(page, lang, 'terms').locator('a')).toHaveAttribute('href', `/terms?lang=${lang}`);
    await expect(value(page, lang, 'refund')).toHaveText(t(lang, 'buy.refundEgypt'));
    await expect(page.getByTestId(`receipt-${lang}-warranty`)).toHaveCount(0);
    await expect(page.getByTestId(`receipt-${lang}-refunded`)).toHaveCount(0);
  }
  await siteChrome(page, ROOT, { switch: 'receipt-switch', foot: 'receipt-foot' }, 'en', path.split('?')[0]!);

  // Print: the browser's dialog, and the printed page is the copy alone.
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.getByTestId('receipt-print').click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  for (const hidden of ['site-header', 'receipt-print', 'receipt-foot']) await expect(page.getByTestId(hidden).first(), hidden).toBeHidden();
  await expect(page.getByTestId('receipt-ar')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  await fits(page, ROOT, 'receipt-eg-en');

  // A refund shows at once.
  const refunded = await orderPingback(request, address, order, 'LABLO_ONE', '2', ref);
  expect(refunded.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('receipt-en-refunded')).toBeVisible();
  await expect(page.getByTestId('receipt-ar-refunded')).toBeVisible();
});

test('the United States, read in Spanish: one column, Spanish; the switch to Arabic keeps the token', async ({ page, request, address }) => {
  const { path } = await paidOrder(request, address, 'US', 'es');
  await page.goto(path);
  await expect(page.getByTestId('receipt')).toHaveAttribute('data-langs', 'es');
  await expect(page.getByTestId('receipt-ar')).toHaveCount(0);
  await expect(value(page, 'es', 'refund')).toHaveText(t('es', 'buy.refundNone'));
  await expect(value(page, 'es', 'price')).toContainText('12.99');
  await fits(page, ROOT, 'receipt-us-es');
  const token = path.split('?')[0]!;
  await page.goto(`${token}?lang=ar`);
  await expect(page.getByTestId('receipt')).toHaveAttribute('data-langs', 'ar');
  await expect(page.getByTestId('receipt')).toHaveAttribute('dir', 'rtl');
});

test('a token that isn’t signed, or names no paid order, says the link isn’t valid, with support’s address', async ({ page, request, address }) => {
  const made = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' }, data: { product: 'one', lang: 'en', terms: TERMS_VERSION } });
  const { order } = (await made.json()) as { order: string };
  for (const path of [`/receipt/${order}.${'A'.repeat(43)}?lang=fr`, `/receipt/42.${'b'.repeat(43)}?lang=fr`, '/receipt/nothing?lang=fr']) {
    const answer = await page.goto(path);
    expect(answer?.status(), path).toBe(200);
    await expect(page.getByTestId('receipt-dead')).toContainText(t('fr', 'receipt.dead'));
    await expect(page.getByTestId('receipt-contact')).toHaveAttribute('href', /^mailto:/);
    await expect(page.getByTestId('receipt-print')).toHaveCount(0);
  }
  await fits(page, ROOT, 'receipt-dead-fr');
});
