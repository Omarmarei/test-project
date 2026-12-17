import { createHash, randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import type { WebProduct } from '@lablo/protocol';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { fits, siteChrome } from './link-pages';
import { expect, orderPingback, sql, test } from './support';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';

/**
 * "Lost your code?" against `next start` (decision 16, RELAY step 87e2's "Done when"): a real
 * order given with an address is paid, its code mail goes; the buy page's link leads to
 * `/buy/lost`, which asks for the address and says the same thing whoever bought; the mail's
 * one-time link opens `/buy/lost/new`, which does nothing on load; its button closes the old code
 * and shows the new one once (mailed too); the spent link then says so, with the way back. English
 * and Arabic, no text out of its box and no tap under 48 px at a Pixel 7's width and a 320 px
 * phone's. Each test has its own caller address (the routes' rate keys) and its own buyer address.
 */

const hex = (bytes: number): string => randomBytes(bytes).toString('hex');
/** A code as the tables keep it (`voucherHash`: b64url SHA-256). */
const hashOf = (code: string): string => createHash('sha256').update(code, 'utf8').digest('base64url');

interface Mail {
  readonly subject: string;
  readonly text: string;
}

/** The mails the memory sender kept for `email`. */
async function mails(request: APIRequestContext, email: string): Promise<Mail[]> {
  return ((await (await request.get(`/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: Mail[] }).mails;
}

/** The "Lost your code?" requests the page made. */
const lostCalls = (requests: string[]) => requests.filter((url) => new URL(url).pathname.startsWith('/v1/licence/lost'));

/** Opens `path` and checks the production headers of a page with a token in its URL, and its own `no-referrer`. */
async function openWithHeaders(page: Page, path: string): Promise<void> {
  const answer = await page.goto(path);
  expect(answer?.status()).toBe(200);
  expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  expect(answer?.headers()['x-content-type-options']).toBe('nosniff');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
}

// Decision 20 (step 90b1): a One in English, a Home in Arabic; the new code keeps its order's product.
const CASES = [
  { lang: 'en', product: 'one', goodsid: 'LABLO_ONE' },
  { lang: 'ar', product: 'home', goodsid: 'LABLO_HOME' },
] as const satisfies readonly { lang: Lang; product: WebProduct; goodsid: string }[];

for (const { lang, product, goodsid } of CASES) {
  test(`${lang}: the buy page’s "Lost your code?" asks for the address, the mail’s link makes a new code (a ${product === 'one' ? 'One' : 'Home'}) on the press only, once`, async ({ page, request, address, requests }) => {
    const email = `e2e-lost-${lang}-${hex(6)}@example.com`;
    const made = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address }, data: { product, lang, terms: TERMS_VERSION, email } });
    expect(made.status()).toBe(201);
    const { order, code } = (await made.json()) as { order: string; code: string };
    let fresh = '';
    try {
      const paid = await orderPingback(request, address, order, goodsid, '0', `e2e-87e2-${hex(6)}`);
      expect([paid.status(), await paid.text()]).toEqual([200, 'OK']);
      // The code mail (step 87b1) goes after the pingback's answer.
      await expect.poll(async () => (await mails(request, email)).length, { timeout: 10_000 }).toBe(1);

      // The buy page back from the widget in another browser (no code kept here): its "Lost your code?" link leads here.
      await page.goto(`/buy?order=${order}&lang=${lang}`);
      await expect(page.getByTestId('buy')).toHaveAttribute('data-view', 'lost', { timeout: 10_000 });
      await page.getByTestId('buy-lost-link').click();
      await expect(page).toHaveURL(new RegExp(`/buy/lost\\?lang=${lang}$`));
      await expect(page.getByTestId('lost-send')).toBeEnabled();
      await openWithHeaders(page, `/buy/lost?lang=${lang}`);
      // The layout's default, as the buy page's.
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
      await expect(page).toHaveTitle(t(lang, 'lost.ask.meta'));
      const root = page.getByTestId('lost');
      await expect(root).toHaveAttribute('lang', lang);
      await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('lost-title')).toHaveText(t(lang, 'lost.name'));
      await expect(page.getByTestId('lost-line')).toHaveText(t(lang, 'lost.ask.line'));
      await expect(page.getByTestId('lost-send')).toBeEnabled();
      expect(lostCalls(requests)).toEqual([]);
      await fits(page, '[data-testid=lost]', `lost-ask-${lang}`);
      await siteChrome(page, '[data-testid=lost]', { switch: 'lost-switch', foot: 'lost-foot' }, lang, '/buy/lost');

      // Nothing typed: the page says so itself, with no request.
      await page.getByTestId('lost-send').click();
      await expect(root).toHaveAttribute('data-note', 'invalid');
      await expect(page.getByTestId('lost-note')).toHaveClass('home__note home__note--warn');
      await expect(page.getByTestId('lost-email')).toBeFocused();
      expect(lostCalls(requests)).toEqual([]);
      // Not an address: the server's 400, and the field to fix.
      await page.getByTestId('lost-email').fill('not-an-address@example');
      await page.getByTestId('lost-send').click();
      await expect(root).toHaveAttribute('data-note', 'invalid');
      await expect(page.getByTestId('lost-note')).toHaveText(t(lang, 'sub.invalid'));
      await expect(page.getByTestId('lost-email')).toBeFocused();
      // An address no order has: the very same answer as the buyer's own.
      await page.getByTestId('lost-email').fill(`e2e-nobody-${hex(6)}@example.com`);
      await page.getByTestId('lost-send').click();
      await expect(root).toHaveAttribute('data-note', 'sent');
      const sent = t(lang, 'lost.ask.sent', { hours: 24 });
      await expect(page.getByTestId('lost-note')).toHaveText(sent);
      await page.getByTestId('lost-email').fill(email);
      await page.getByTestId('lost-send').click();
      await expect(root).toHaveAttribute('data-note', 'sent');
      await expect(page.getByTestId('lost-note')).toHaveText(sent);
      await expect(page.getByTestId('lost-note')).toHaveClass('home__note');
      expect(lostCalls(requests)).toHaveLength(3);
      await fits(page, '[data-testid=lost]', `lost-sent-${lang}`);

      // The mail, after the answer, in the asker's language: the unused code's one-time link.
      await expect.poll(async () => (await mails(request, email)).length, { timeout: 10_000 }).toBe(2);
      const lines = (await mails(request, email)).flatMap((mail) => mail.text.split('\n')).filter((line) => line.includes('/buy/lost/new?'));
      expect(lines).toHaveLength(1);
      const link = new URL(lines[0]!.trim());
      expect([...link.searchParams.keys()]).toEqual(['t', 'lang']);
      expect(link.searchParams.get('lang')).toBe(lang);

      // Opened (as a mail scanner would): nothing happens.
      await openWithHeaders(page, `${link.pathname}${link.search}`);
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
      await expect(page).toHaveTitle(t(lang, 'lost.new.meta'));
      const view = page.getByTestId('lost-new');
      await expect(view).toHaveAttribute('data-view', 'ready');
      await expect(view).toHaveAttribute('lang', lang);
      await expect(view).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('lost-new-title')).toHaveText(t(lang, 'lost.new.title'));
      await expect(page.getByTestId('lost-new-line')).toHaveText(t(lang, 'lost.new.line'));
      await expect(page.getByTestId('lost-new-press')).toBeEnabled();
      expect(lostCalls(requests)).toHaveLength(3);
      expect(await sql('SELECT 1 FROM "WebOrder" WHERE "id" = $1 AND "codeHash" = $2', [order, hashOf(code)])).toBe(1);
      await fits(page, '[data-testid=lost-new]', `lost-new-${lang}`);
      await siteChrome(page, '[data-testid=lost-new]', { switch: 'lost-new-switch', foot: 'lost-new-foot' }, lang, '/buy/lost/new', { t: link.searchParams.get('t')! });

      // The press: the old code closed, the new one shown once, left to right, with the TV's steps.
      await page.getByTestId('lost-new-press').click();
      await expect(view).toHaveAttribute('data-view', 'code');
      const result = page.getByTestId('lost-new-result');
      await expect(result).toHaveText(t(lang, 'lost.new.done'));
      await expect(result).toBeFocused();
      await expect(page.getByTestId('lost-new-title')).toHaveText(t(lang, 'lost.new.doneTitle'));
      await expect(page.getByTestId('lost-new-press')).toHaveCount(0);
      await expect(page.getByTestId('lost-new-product')).toHaveText(t(lang, product === 'one' ? 'buy.one' : 'buy.home'));
      await expect(page.getByTestId('lost-new-use')).toHaveText(t(lang, 'buy.use'));
      // Neither product ends: no line about when a year starts.
      await expect(page.getByTestId('lost-new-pass')).toHaveCount(0);
      const shown = (await page.getByTestId('lost-new-code').textContent()) ?? '';
      expect(shown).toMatch(/^[0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4}$/);
      fresh = shown.replaceAll(' ', '');
      expect(fresh).not.toBe(code);
      expect(lostCalls(requests)).toHaveLength(4);
      expect(await sql('SELECT 1 FROM "Voucher" WHERE "codeHash" = $1 AND "uses" = "maxUses" AND "kind" = $2', [hashOf(code), product])).toBe(1);
      expect(await sql('SELECT 1 FROM "Voucher" WHERE "codeHash" = $1 AND "uses" = 0 AND "kind" = $2', [hashOf(fresh), product])).toBe(1);
      expect(await sql('SELECT 1 FROM "WebOrder" WHERE "id" = $1 AND "codeHash" = $2', [order, hashOf(fresh)])).toBe(1);
      await fits(page, '[data-testid=lost-new]', `lost-code-${lang}`);
      // Mailed too, after the answer.
      await expect.poll(async () => (await mails(request, email)).length, { timeout: 10_000 }).toBe(3);
      expect((await mails(request, email)).filter((mail) => mail.text.split('\n').includes(shown))).toHaveLength(1);

      // The link again (a reload, a second press): spent; the way back to ask again.
      await page.reload();
      await expect(page.getByTestId('lost-new-code')).toHaveCount(0);
      await page.getByTestId('lost-new-press').click();
      await expect(view).toHaveAttribute('data-view', 'dead');
      await expect(result).toHaveText(`${t(lang, 'lost.new.dead')} ${t(lang, 'lost.name')}`);
      expect(await sql('SELECT 1 FROM "WebOrder" WHERE "id" = $1 AND "codeHash" = $2', [order, hashOf(fresh)])).toBe(1);
      await fits(page, '[data-testid=lost-new]', `lost-dead-${lang}`);
      await page.getByTestId('lost-new-again').click();
      await expect(page).toHaveURL(new RegExp(`/buy/lost\\?lang=${lang}$`));
      await expect(page.getByTestId('lost')).toHaveAttribute('lang', lang);
    } finally {
      await sql('DELETE FROM "BuyerMail" WHERE "email" = $1', [email]);
      await sql('DELETE FROM "WebOrder" WHERE "id" = $1', [order]);
      await sql('DELETE FROM "Voucher" WHERE "codeHash" = ANY($1)', [[hashOf(code), ...(fresh === '' ? [] : [hashOf(fresh)])]]);
    }
  });
}

test('a link of the wrong shape says at once it expired, with no request; a well-formed one for no row says so after the press', async ({ page, requests }) => {
  for (const token of ['', 'short', `${'A'.repeat(42)}=`]) {
    await page.goto(`/buy/lost/new?t=${encodeURIComponent(token)}&lang=ar`);
    await expect(page.getByTestId('lost-new')).toHaveAttribute('data-view', 'dead');
    await expect(page.getByTestId('lost-new-press')).toHaveCount(0);
    await expect(page.getByTestId('lost-new-result')).toHaveText(`${t('ar', 'lost.new.dead')} ${t('ar', 'lost.name')}`);
  }
  expect(lostCalls(requests)).toEqual([]);
  await page.goto(`/buy/lost/new?t=${randomBytes(32).toString('base64url')}`);
  await expect(page.getByTestId('lost-new')).toHaveAttribute('lang', 'en');
  await page.getByTestId('lost-new-press').click();
  await expect(page.getByTestId('lost-new')).toHaveAttribute('data-view', 'dead');
  expect(lostCalls(requests)).toHaveLength(1);
});
