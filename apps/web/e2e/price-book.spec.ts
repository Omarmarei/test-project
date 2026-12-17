import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type * as Pg from 'pg';
import { priceText } from '../src/buy/format';
import { t } from '../src/phone/catalog';
import { E2E_BOOK_DATABASE, E2E_BOOK_PORT, serverUrl, WEB, withDatabase } from '../test/web-db';

/**
 * The website's prices from the price book (RELAY step 94e1, review lines 4 and 7) against the
 * third `next start` of `pnpm e2e:web`: its own database (`lablo_e2e_book`) and the first server's
 * made-up `LABLO_WEB_PRICES`, which the book's rows must override. Scheduled `web` rows alone put
 * the book in charge with the sale off (`/buy` 404, no licence section on `/`, the env ignored);
 * at their `validFrom` the page sells at the book's prices, a country's own set in its currency,
 * an order charges the book's row as it is now (read afresh, past the page's kept read), and `/`
 * has its licence section. The env's cases stay on the
 * first server (apps/web/e2e/buy.spec.ts, home.spec.ts), whose book is empty.
 */

// The root has no `pg`: load apps/web's.
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as typeof Pg;

/** price-book.ts's `PRICE_BOOK_CACHE_MS` (not imported: that module brings the server's database client). */
const CACHE_MS = 60_000;
/** The rows go live this long after the seed: room for the "off" checks first, well under the cache's time. */
const LIVE_IN_MS = 20_000;
const PAYMENTWALL = 'https://api.paymentwall.com';

test.use({ baseURL: `http://127.0.0.1:${E2E_BOOK_PORT}` });

async function book(text: string, values: unknown[] = []): Promise<void> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_BOOK_DATABASE) });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

test('the price book in charge (step 94e1): scheduled rows alone switch the sale off over the env’s prices; at their validFrom /buy sells at the book’s, an order charges its row, and / has its licence section', async ({ page, request }, testInfo) => {
  test.setTimeout(CACHE_MS + LIVE_IN_MS + 60_000);
  // A retry's server may still keep the first try's read of the book.
  if (testInfo.retry > 0) await page.waitForTimeout(CACHE_MS + 1000);
  await book('DELETE FROM "PriceBook"');
  const from = Date.now() + LIVE_IN_MS;
  const rows = [
    ['US', 'one', 'USD', '9.49', '9.49'],
    ['US', 'home', 'USD', '18.49', '18.49'],
    ['SA', 'one', 'SAR', '35.00', '9.33'],
    ['SA', 'home', 'SAR', '69.00', '18.40'],
  ] as const;
  for (const [index, [country, product, currency, amount, usd]] of rows.entries()) {
    await book(`INSERT INTO "PriceBook" ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom") VALUES ($1, $2, 'web', $3, $4, $5, $6, $7)`, [
      `e2e-book-${index}`,
      product,
      country,
      currency,
      amount,
      usd,
      new Date(from),
    ]);
  }

  // Off: the book holds only scheduled rows, so it is in charge and LABLO_WEB_PRICES counts for nothing.
  expect((await request.get('/buy?lang=en')).status()).toBe(404);
  await page.goto('/?lang=en');
  await expect(page.getByTestId('home-licence')).toHaveCount(0);
  await expect(page.getByTestId('home-buy')).toHaveCount(0);
  expect(Date.now(), 'the "off" checks ran before the rows went live').toBeLessThan(from);

  // On at validFrom, from the same kept read (well under the cache's time).
  await expect.poll(async () => (await request.get('/buy?lang=en')).status(), { timeout: LIVE_IN_MS + 15_000, intervals: [1000] }).toBe(200);
  expect(Date.now()).toBeGreaterThanOrEqual(from);
  await page.goto('/buy?lang=en');
  await expect(page.getByTestId('buy-one')).toHaveText(t('en', 'buy.buy', { price: '$9.49' }));
  await expect(page.getByTestId('buy-home')).toHaveText(t('en', 'buy.buy', { price: '$18.49' }));

  // Saudi Arabia's own set, in riyals (the env's would be 49.00 and 94.00).
  await page.context().setExtraHTTPHeaders({ 'x-vercel-ip-country': 'SA' });
  await page.goto('/buy?lang=en');
  await expect(page.getByTestId('buy-one')).toHaveText(t('en', 'buy.buy', { price: priceText('en', '35.00', 'SAR') }));
  await expect(page.getByTestId('buy-home')).toHaveText(t('en', 'buy.buy', { price: priceText('en', '69.00', 'SAR') }));

  // The panel ends Saudi Arabia's Home price and opens the next (94e2's write, by hand here). The page above came from the
  // server's kept read (under a minute old); an order reads the book afresh and charges the new row: the widget's amount
  // (Paymentwall stood in for).
  const changed = new Date();
  await book(`UPDATE "PriceBook" SET "validTo" = $1 WHERE "id" = 'e2e-book-3'`, [changed]);
  await book(`INSERT INTO "PriceBook" ("id", "product", "channel", "country", "currency", "amount", "usd", "validFrom") VALUES ('e2e-book-4', 'home', 'web', 'SA', 'SAR', '65.00', '17.33', $1)`, [changed]);
  await page.route(
    (url) => url.origin === PAYMENTWALL,
    (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Paymentwall</title><p>Paymentwall stand-in</p>' }),
  );
  await page.getByTestId('buy-home').click();
  await page.waitForURL((url) => url.origin === PAYMENTWALL);
  const widget = new URL(page.url()).searchParams;
  expect([widget.get('ag_external_id'), widget.get('amount'), widget.get('currencyCode')]).toStrictEqual(['LABLO_HOME', '65.00', 'SAR']);

  // The home page's "with prices" state.
  await page.context().setExtraHTTPHeaders({ 'x-vercel-ip-country': 'US' });
  await page.goto('/?lang=en');
  await expect(page.getByTestId('home-licence')).toHaveCount(1);
  await expect(page.getByTestId('home-buy')).toHaveAttribute('href', '/buy?lang=en');
});
