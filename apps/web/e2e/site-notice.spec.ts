import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type * as Pg from 'pg';
import { E2E_BOOK_DATABASE, E2E_BOOK_PORT, serverUrl, WEB, withDatabase } from '../test/web-db';

/**
 * The website's notice banner (RELAY step 94h3) against the price book's `next start` of
 * `pnpm e2e:web` and its own database (`lablo_e2e_book`), so the notice never reaches the pages the
 * first server's specs check. A notice the panel would write is put in `SiteNotice`; within the
 * server's minute it shows above the header of each site page (not on the phone page `/p`), in the
 * page's language with its direction, the English where it has none; at its end it goes, without a
 * new read.
 */

// The root has no `pg`: load apps/web's.
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as typeof Pg;

/** site-notice.ts's `SITE_NOTICE_CACHE_MS` (not imported: that module brings the server's database client). */
const CACHE_MS = 60_000;
/** The notice ends this long after the seed: past the server's minute, with room for the checks. */
const ENDS_IN_MS = CACHE_MS + 40_000;
const EN = 'The store pages are being updated tonight; buying a code works as usual.';
const AR = 'صفحات المتجر قيد التحديث الليلة، وشراء الرمز يعمل كالمعتاد.';
const ES = 'Las páginas de la tienda se actualizan esta noche; comprar un código funciona como siempre.';

test.use({ baseURL: `http://127.0.0.1:${E2E_BOOK_PORT}` });

async function sql(text: string, values: unknown[] = []): Promise<void> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_BOOK_DATABASE) });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

test('the notice banner (step 94h3): shown above each site page’s header in its language and direction, the English where it has none, not on /p, and gone at its end', async ({ page }, testInfo) => {
  test.setTimeout(ENDS_IN_MS + 60_000);
  // A retry's server may still keep the first try's read.
  if (testInfo.retry > 0) await page.waitForTimeout(CACHE_MS + 1000);
  await sql('DELETE FROM "SiteNotice"');
  const endsAt = Date.now() + ENDS_IN_MS;
  await sql(`INSERT INTO "SiteNotice" ("id", "en", "ar", "fr", "es", "startsAt", "endsAt") VALUES ($1, $2, $3, NULL, $4, now() - interval '1 minute', $5)`, [`n${'e2e'.padStart(32, '0')}`, EN, AR, ES, new Date(endsAt)]);
  const notice = page.getByTestId('site-notice');

  // Within the server's minute: the kept read before the seed may stand that long.
  await expect(async () => {
    await page.goto('/?lang=en');
    await expect(notice).toHaveText(EN, { timeout: 1000 });
  }).toPass({ timeout: CACHE_MS + 15_000, intervals: [2000] });
  await expect(notice).toHaveAttribute('lang', 'en');
  await expect(notice).toHaveAttribute('dir', 'ltr');
  // Above the header, the page's first element; in the accent's soft tint (tokens.css `--color-accent-soft`).
  expect(await page.locator('[data-testid="home"] > :first-child').getAttribute('data-testid')).toBe('site-notice');
  expect(await notice.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgba(63, 208, 194, 0.14)');

  // Arabic: its own text, right to left, and no sideways scroll on the phone.
  await page.goto('/?lang=ar');
  await expect(notice).toHaveText(AR);
  await expect(notice).toHaveAttribute('lang', 'ar');
  expect(await notice.evaluate((element) => getComputedStyle(element).direction)).toBe('rtl');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: path.join('artifacts', 'screenshots', 'site-notice-ar.png') });

  // French has no text: the English, left to right, inside the French page.
  await page.goto('/privacy?lang=fr');
  await expect(notice).toHaveText(EN);
  await expect(notice).toHaveAttribute('lang', 'en');
  expect(await notice.evaluate((element) => getComputedStyle(element).direction)).toBe('ltr');
  expect(await page.locator('[data-testid="legal"]').getAttribute('dir')).toBe('ltr');

  // Every page with the site's header shows it; the phone page doesn't.
  for (const [address, text] of [
    ['/terms?lang=es', ES],
    ['/buy/lost?lang=ar', AR],
    ['/buy/lost/new?lang=en&t=x', EN],
    ['/remind/stop?lang=es&t=x', ES],
    ['/subscribe/confirm?lang=fr&t=x', EN],
  ] as const) {
    await page.goto(address);
    await expect(notice, address).toHaveText(text);
  }
  await page.goto('/p');
  await expect(page.getByTestId('site-notice')).toHaveCount(0);

  // At its end it goes on the next page, from the same read.
  await page.waitForTimeout(Math.max(0, endsAt - Date.now() + 500));
  await page.goto('/?lang=en');
  await expect(page.getByTestId('site-header')).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.goto('/privacy?lang=ar');
  await expect(notice).toHaveCount(0);
  await sql('DELETE FROM "SiteNotice"');
});
