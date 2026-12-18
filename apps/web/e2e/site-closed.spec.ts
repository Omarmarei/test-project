import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_CLOSED_PORT, E2E_PREVIEW_KEY } from '../test/web-db';
import { CONSTRUCTION_WORDS } from '../src/server/site-gate';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';

/**
 * The public site until Omar publishes it (src/server/site-gate.ts), against its own `next start`
 * without `LABLO_SITE_OPEN`: "Lablo, under construction" at every page's address and nothing of the
 * app, the TV's routes as ever, no sign-up, the stop links of mails already sent, and the whole site
 * for a browser that opened the private preview link.
 */

test.use({ baseURL: `http://127.0.0.1:${E2E_CLOSED_PORT}` });

const PAGES = ['/', '/terms', '/privacy', '/buy', '/buy/lost', '/p', '/r', '/h', '/subscribe/confirm?t=x', '/subscribe/stop', '/nothing-here'];

test('every page says only "Lablo, under construction", in the visitor’s language, and fits a phone and a desktop', async ({ page }) => {
  for (const address of PAGES) {
    const answer = await page.goto(address);
    expect(answer!.status(), address).toBe(address === '/' ? 200 : 404);
    expect(answer!.headers()['x-robots-tag'], address).toBe('noindex, nofollow');
    // The site's own policy covers the page (next.config.ts): its one style block is allowed, and it asks for nothing.
    expect(answer!.headers()['content-security-policy'], address).toContain("default-src 'self'");
    expect((await page.locator('body').innerText()).replace(/\s+/g, ' ').trim(), address).toBe(`Lablo. ${CONSTRUCTION_WORDS.en}`);
    expect(await page.title(), address).toBe('Lablo');
    expect(await page.locator('script, a, img').count(), address).toBe(0);
  }
  for (const lang of LANGS satisfies readonly Lang[]) {
    for (const [name, width, height] of [['phone', 320, 640], ['desktop', 1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/?lang=${lang}`);
      await expect(page.locator('p')).toHaveText(CONSTRUCTION_WORDS[lang]);
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight].every((over) => over <= 0))).toBe(true);
      expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(238, 242, 247)');
      await page.screenshot({ path: path.join('artifacts', 'screenshots', `site-closed-${lang}-${name}.png`) });
    }
  }
});

test('the pictures, the share image and the phone remote’s app file are closed too', async ({ request }) => {
  for (const address of ['/opengraph-image', '/icon', '/apple-icon', '/remote.webmanifest', '/remote-icon/192']) {
    const answer = await request.get(address);
    expect(answer.status(), address).toBe(404);
    expect(await answer.text(), address).toContain(CONSTRUCTION_WORDS.en);
  }
});

test('the TV’s routes answer as ever, and the sign-up takes no address', async ({ request }) => {
  const health = await request.get('/v1/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ ok: true, db: 'up' });
  expect((await request.get('/v1/config')).headers()['content-type']).toContain('application/json');
  // The stop and confirm routes reach their own code: a made-up token is refused by it, in its own words.
  expect((await request.post('/v1/subscribe/stop', { data: { token: 'x' } })).headers()['content-type']).toContain('application/json');
  const signUp = await request.post('/v1/subscribe', { data: { email: 'someone@example.com', lang: 'en' } });
  expect(signUp.status()).toBe(404);
  expect(await signUp.json()).toEqual({ error: 'not-found' });
});

test('a mail’s stop link still opens its page', async ({ page }) => {
  for (const address of ['/subscribe/stop?t=x&lang=en', '/remind/stop?t=x&lang=en']) {
    const answer = await page.goto(address);
    expect(answer!.status(), address).toBe(200);
    await expect(page.getByTestId('site-header'), address).toBeVisible();
    await expect(page.locator('h1'), address).toContainText('Stop');
  }
});

test('the preview link opens the whole site in that browser only', async ({ page, browser }) => {
  await page.goto(`/terms?lang=en&preview=${E2E_PREVIEW_KEY}`);
  await expect(page.getByTestId('legal')).toBeVisible();
  expect(new URL(page.url()).search, 'the key leaves the address').toBe('?lang=en');
  await page.goto('/?lang=en');
  await expect(page.getByTestId('home')).toBeVisible();
  // The page a TV's QR code opens on this phone.
  expect((await page.goto('/p'))!.status()).toBe(200);
  await expect(page.locator('body')).not.toContainText(CONSTRUCTION_WORDS.en);

  const other = await browser.newContext({ baseURL: `http://127.0.0.1:${E2E_CLOSED_PORT}` });
  const stranger = await other.newPage();
  for (const address of ['/terms', '/terms?preview=wrong']) {
    await stranger.goto(address);
    await expect(stranger.locator('p')).toHaveText(CONSTRUCTION_WORDS.en);
  }
  await other.close();
});
