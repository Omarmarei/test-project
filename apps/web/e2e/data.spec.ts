import { randomBytes } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys } from '@lablo/crypto';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import { fits, siteChrome } from './link-pages';
import { expect, test } from './support';

/**
 * "Your data"'s page against `next start` (legal run Task 11): a TV checks in from Saudi Arabia
 * and asks `/v1/tv/data` for what is kept; the page it gets, `/data/<token>`, shows the device and
 * the country it checked from, in English and in Arabic (right to left, numbers left to right);
 * it prints, sends no referrer, isn't indexed, and fits a 320 px phone. After the TV's erase, the
 * same link shows what stays (the device, marked) and no country. A token that isn't signed, or
 * whose time ran out, says the link isn't valid, with support's address.
 */

const ROOT = '[data-testid=data]';
const B43 = (c: string): string => c.repeat(43);

/** A TV that checked its licence once from `country`: its keys. */
async function checkedTv(request: APIRequestContext, address: string, country: string): Promise<LicenceKeys> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const checked = await request.post('/v1/licence/check', { headers: { 'x-forwarded-for': address, 'x-vercel-ip-country': country, origin: 'null' }, data: { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' } });
  expect(checked.status()).toBe(200);
  return tv;
}

async function pageOf(request: APIRequestContext, address: string, tv: LicenceKeys): Promise<string> {
  const answer = await request.post('/v1/tv/data', { headers: { 'x-forwarded-for': address, origin: 'null' }, data: { tvId: tv.tvId, secret: tv.secret } });
  expect(answer.status()).toBe(200);
  const { page } = (await answer.json()) as { page: string | null };
  expect(page).toMatch(/^\/data\/d[0-9a-z]+~[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/);
  return page!;
}

test('a TV\'s page: the device and its country in English and Arabic, printable, private, on a phone; after the erase, what stays', async ({ page, request, address }) => {
  const tv = await checkedTv(request, address, 'SA');
  const path = await pageOf(request, address, tv);

  const answer = await page.goto(`${path}?lang=en`);
  expect(answer?.status()).toBe(200);
  expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
  await expect(page).toHaveTitle(t('en', 'data.meta'));
  await expect(page.getByTestId('data-title')).toHaveText(t('en', 'data.title'));
  await expect(page.getByTestId('data-dead')).toHaveCount(0);
  await expect(page.getByTestId('data-device-platform').locator('dd')).toHaveText('LG');
  await expect(page.getByTestId('data-device-appVersion').locator('dd')).toHaveText('1.1.0');
  await expect(page.getByTestId('data-device-appVersion').locator('dd')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('data-countries-country-SA')).toHaveCount(1);
  await expect(page.getByTestId('data-erase')).toHaveText(t('en', 'data.erase'));
  await expect(page.getByTestId('data-contact')).toHaveAttribute('href', /^mailto:/);
  await siteChrome(page, ROOT, { switch: 'data-switch', foot: 'data-foot' }, 'en', path);

  // Print: the browser's dialog, and the printed page is the records alone.
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.getByTestId('data-print').click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  for (const hidden of ['site-header', 'data-print', 'data-foot']) await expect(page.getByTestId(hidden).first(), hidden).toBeHidden();
  await expect(page.getByTestId('data-device')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await fits(page, ROOT, 'data-en');

  // Arabic: right to left, the version still left to right.
  await page.goto(`${path}?lang=ar`);
  await expect(page.getByTestId('data')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('data-title')).toHaveText(t('ar', 'data.title'));
  await expect(page.getByTestId('data-device-appVersion').locator('dd')).toHaveAttribute('dir', 'ltr');
  await fits(page, ROOT, 'data-ar');

  // The TV's erase: the device stays (marked "had its trial"), the countries go.
  const erased = await request.post('/v1/tv/erase', { headers: { 'x-forwarded-for': address, origin: 'null' }, data: { tvId: tv.tvId, secret: tv.secret } });
  expect(erased.status()).toBe(200);
  expect(((await erased.json()) as { kept: string[] }).kept).toContain('trial-used');
  await page.goto(`${path}?lang=fr`);
  await expect(page.getByTestId('data-device')).toHaveCount(1);
  await expect(page.getByTestId('data-countries')).toHaveCount(0);
  await expect(page.getByTestId('data-device-appVersion')).toHaveCount(0);
  await fits(page, ROOT, 'data-erased-fr');
});

test('a token that isn\'t signed, or whose time ran out, says the link isn\'t valid, with support\'s address', async ({ page }) => {
  for (const path of [`/data/d1~${B43('A')}.${B43('C')}?lang=es`, `/data/d${(Date.now() + 600_000).toString(36)}~${B43('A')}.${B43('C')}?lang=es`, '/data/nothing?lang=es']) {
    const answer = await page.goto(path);
    expect(answer?.status(), path).toBe(200);
    await expect(page.getByTestId('data-dead')).toContainText(t('es', 'data.dead'));
    await expect(page.getByTestId('data-contact')).toHaveAttribute('href', /^mailto:/);
    await expect(page.getByTestId('data-print')).toHaveCount(0);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
  }
  await fits(page, ROOT, 'data-dead-es');
});
