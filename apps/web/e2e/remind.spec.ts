import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import { LANGS } from '../src/phone/lang';
import { BUYER_STOP, recipientHash, signedId } from '../src/server/mail-token';
import { E2E_CRON_ENV, E2E_MAIL_ENV } from '../test/web-db';
import { fits } from './link-pages';
import { expect, orderPingback, sql, test } from './support';

/**
 * A buyer's stop page against `next start` (decision 16, RELAY step 87a2's "Done when"): the link
 * every mail about a purchase carries. The page does nothing on load; its button deletes every
 * `BuyerMail` row with the link's address and the reminders claimed for it; the mail's one-click
 * POST does the same; links that aren't valid say so. English and Arabic, French and Spanish, no
 * text out of its box and no tap under 48 px at a Pixel 7's width and a 320 px phone's.
 *
 * The page's tests make their own rows and sign the link with the e2e server's made-up mail
 * secret; the code mail's test (step 87b1) follows a real order's mail to its one-click stop.
 */

const SECRET = E2E_MAIL_ENV.LABLO_MAIL_SECRET;
const hex = (bytes: number): string => randomBytes(bytes).toString('hex');

interface Buyer {
  readonly email: string;
  /** The stop link of the address's first row. */
  readonly token: string;
  /** Another address's row, in the same household: it stays. */
  readonly otherEmail: string;
  readonly orders: readonly string[];
  readonly household: string;
}

/** An address with two purchases' rows and a household's, a reminder claimed for it, and another address's row. */
async function seed(label: string): Promise<Buyer> {
  const email = `e2e-buyer-${label}-${hex(6)}@example.com`;
  const otherEmail = `e2e-other-${label}-${hex(6)}@example.com`;
  const orders = [`o${hex(16)}`, `o${hex(16)}`];
  const household = `e2e-household-${hex(12)}`.padEnd(43, 'h');
  const rows = [`b${hex(16)}`, `b${hex(16)}`, `b${hex(16)}`, `b${hex(16)}`];
  for (const order of orders) expect(await sql('INSERT INTO "WebOrder" ("id", "kind", "codeHash") VALUES ($1, $2, $3)', [order, 'pass', `e2e-code-${hex(12)}`.padEnd(43, 'c')])).toBe(1);
  expect(await sql('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [household, 'a'.repeat(43)])).toBe(1);
  const insert = 'INSERT INTO "BuyerMail" ("id", "email", "lang", "orderId", "householdId", "gift", "mailTries") VALUES ($1, $2, $3, $4, $5, $6, 0)';
  expect(await sql(insert, [rows[0], email, 'en', orders[0], null, false])).toBe(1);
  expect(await sql(insert, [rows[1], email, 'ar', orders[1], null, true])).toBe(1);
  expect(await sql(insert, [rows[2], email, 'fr', null, household, false])).toBe(1);
  expect(await sql(insert, [rows[3], otherEmail, 'es', null, household, false])).toBe(1);
  const claim = 'INSERT INTO "BuyerReminder" ("owner", "recipientHash", "endsAt", "stage") VALUES ($1, $2, now() + interval \'20 days\', 30)';
  expect(await sql(claim, [household, recipientHash(email, SECRET)])).toBe(1);
  expect(await sql(claim, [household, recipientHash(otherEmail, SECRET)])).toBe(1);
  return { email, token: signedId(BUYER_STOP, rows[0]!, SECRET), otherEmail, orders, household };
}

/** How many rows and claims an address has. */
async function kept(email: string): Promise<{ rows: number; claims: number }> {
  return {
    rows: await sql('SELECT 1 FROM "BuyerMail" WHERE "email" = $1', [email]),
    claims: await sql('SELECT 1 FROM "BuyerReminder" WHERE "recipientHash" = $1', [recipientHash(email, SECRET)]),
  };
}

/** The rows a test made go, so no other spec's household sweep trips on them. */
async function clean(buyer: Buyer): Promise<void> {
  await sql('DELETE FROM "BuyerMail" WHERE "email" = ANY($1)', [[buyer.email, buyer.otherEmail]]);
  await sql('DELETE FROM "BuyerReminder" WHERE "owner" = $1', [buyer.household]);
  await sql('DELETE FROM "WebOrder" WHERE "id" = ANY($1)', [buyer.orders]);
  await sql('DELETE FROM "Household" WHERE "id" = $1', [buyer.household]);
}

const result = (page: Page) => page.getByTestId('remind-stop-result');

/** The `/v1/buyer/` requests the page made. */
const buyerCalls = (requests: string[]) => requests.filter((url) => new URL(url).pathname.startsWith('/v1/buyer/'));

for (const lang of LANGS) {
  test(`${lang}: the stop page warns, does nothing on load, and its button deletes every row of the address and its reminders`, async ({ page, requests }) => {
    const buyer = await seed(lang);
    try {
      const answer = await page.goto(`/remind/stop?t=${encodeURIComponent(buyer.token)}&lang=${lang}`);
      expect(answer?.status()).toBe(200);
      expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
      expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
      expect(answer?.headers()['x-content-type-options']).toBe('nosniff');
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
      expect(await page.locator('meta[name="referrer"]').getAttribute('content')).toBe('no-referrer');
      await expect(page).toHaveTitle(t(lang, 'remind.stop.meta'));
      const root = page.getByTestId('remind-stop');
      await expect(root).toHaveAttribute('lang', lang);
      await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('remind-stop-title')).toHaveText(t(lang, 'remind.stop.title'));
      await expect(page.getByTestId('remind-stop-line')).toHaveText(t(lang, 'remind.stop.line'));
      await expect(page.getByTestId('remind-stop-lost')).toHaveText(t(lang, 'remind.stop.lost'));
      await expect(page.getByTestId('remind-stop-press')).toBeEnabled();
      expect(buyerCalls(requests)).toEqual([]);
      expect(await kept(buyer.email)).toEqual({ rows: 3, claims: 1 });
      await fits(page, '[data-testid=remind-stop]', `remind-stop-${lang}`);

      await page.getByTestId('remind-stop-press').click();
      await expect(root).toHaveAttribute('data-view', 'done');
      await expect(result(page)).toHaveText(t(lang, 'remind.stop.done'));
      await expect(result(page)).toBeFocused();
      await expect(page.getByTestId('remind-stop-press')).toHaveCount(0);
      await expect(page.getByTestId('remind-stop-lost')).toHaveCount(0);
      expect(buyerCalls(requests)).toHaveLength(1);
      expect(await kept(buyer.email)).toEqual({ rows: 0, claims: 0 });
      expect(await kept(buyer.otherEmail)).toEqual({ rows: 1, claims: 1 });
      await fits(page, '[data-testid=remind-stop]', `remind-stopped-${lang}`);

      // Opened again: the address is gone, so the link isn't valid any more; the latest mail's or support.
      await page.reload();
      await page.getByTestId('remind-stop-press').click();
      await expect(root).toHaveAttribute('data-view', 'dead');
      await expect(result(page)).toHaveText(`${t(lang, 'remind.stop.dead')} ${LEGAL_CONTACT}`);
      await expect(page.getByTestId('remind-stop-contact')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
      await fits(page, '[data-testid=remind-stop]', `remind-dead-${lang}`);
      await page.getByTestId('remind-stop-home').click();
      await expect(page).toHaveURL(new RegExp(`/\\?lang=${lang}$`));
      await expect(page.getByTestId('home')).toHaveAttribute('lang', lang);
    } finally {
      await clean(buyer);
    }
  });
}

test('a link of the wrong shape says at once it isn’t valid, with no request; a signed one for no row says so after the press', async ({ page, requests }) => {
  for (const token of ['', 'short', `s${hex(16)}.${'b'.repeat(43)}`]) {
    await page.goto(`/remind/stop?t=${encodeURIComponent(token)}&lang=ar`);
    await expect(page.getByTestId('remind-stop')).toHaveAttribute('data-view', 'dead');
    await expect(page.getByTestId('remind-stop-press')).toHaveCount(0);
    await expect(result(page)).toHaveText(`${t('ar', 'remind.stop.dead')} ${LEGAL_CONTACT}`);
  }
  expect(buyerCalls(requests)).toEqual([]);
  await page.goto(`/remind/stop?t=${encodeURIComponent(signedId(BUYER_STOP, `b${hex(16)}`, SECRET))}`);
  await expect(page.getByTestId('remind-stop')).toHaveAttribute('lang', 'en');
  await page.getByTestId('remind-stop-press').click();
  await expect(page.getByTestId('remind-stop')).toHaveAttribute('data-view', 'dead');
  expect(buyerCalls(requests)).toHaveLength(1);
});

/**
 * Step 87b1 under `next start`: the pingback's `after()` sends the code mail once the answer has
 * gone. Its first try is refused (the memory sender's switch for this address only), the claim is
 * released with a try counted; step 87c's daily route (with the cron's bearer only) tries again,
 * refused once more, and its next run sends it. Its one-click POST then deletes the row. The
 * order's row goes in the `finally` (its buyer row with it).
 */
test('an order given with an address: the paid pingback answers OK, then mails the code (refused there and by the daily job, sent by its next run); the mail’s stop works', async ({ request, address }) => {
  const email = `e2e-code-mail-${hex(6)}@example.com`;
  const made = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address }, data: { product: 'lifetime', lang: 'en', email } });
  expect(made.status()).toBe(201);
  const { order, code } = (await made.json()) as { order: string; code: string };
  const tries = (n: number) => sql('SELECT 1 FROM "BuyerMail" WHERE "orderId" = $1 AND "mailTries" = $2 AND "mailedAt" IS NULL', [order, n]);
  // Vercel's cron (step 87c): the only spec that calls it, as it mails every code still due.
  const daily = (authorization?: string) => request.get('/v1/cron/daily', { headers: authorization === undefined ? {} : { authorization } });
  const bearer = `Bearer ${E2E_CRON_ENV.CRON_SECRET}`;
  try {
    const switched = (on: boolean) => request.post(`/dev/mail?to=${encodeURIComponent(email)}&refuse=${on ? 1 : 0}`);
    expect((await switched(true)).status()).toBe(200);
    const ref = `e2e-87b1-${hex(6)}`;
    const paid = await orderPingback(request, address, order, 'LABLO_LIFETIME', '0', ref);
    expect([paid.status(), await paid.text()]).toEqual([200, 'OK']);
    await expect.poll(() => tries(1), { timeout: 10_000 }).toBe(1);
    expect((await daily()).status()).toBe(401);
    expect((await daily(`Bearer ${E2E_CRON_ENV.CRON_SECRET}x`)).status()).toBe(401);
    expect(await tries(1)).toBe(1);
    const refusedAgain = await daily(bearer);
    expect(refusedAgain.status()).toBe(200);
    expect(((await refusedAgain.json()) as { codeMails: { failed: number } }).codeMails.failed).toBeGreaterThanOrEqual(1);
    expect(await tries(2)).toBe(1);
    expect((await switched(false)).status()).toBe(200);
    const sent = await daily(bearer);
    expect([sent.status(), sent.headers()['cache-control']]).toEqual([200, 'no-store']);
    expect(((await sent.json()) as { codeMails: { sent: number } }).codeMails.sent).toBeGreaterThanOrEqual(1);
    const mails = async () => ((await (await request.get(`/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: { text: string; headers: Record<string, string> }[] }).mails;
    await expect.poll(async () => (await mails()).length, { timeout: 10_000 }).toBe(1);
    const [mail] = await mails();
    expect(mail!.text.split('\n')).toContain(`${code.slice(0, 4)} ${code.slice(4, 8)} ${code.slice(8)}`);
    expect(await sql('SELECT 1 FROM "BuyerMail" WHERE "orderId" = $1 AND "sealedCode" IS NULL AND "mailedAt" IS NOT NULL', [order])).toBe(1);
    // The one-click POST from the mail's header (on the request's origin: `next start` names it localhost).
    const oneClick = new URL(/^<(\S+)>$/.exec(mail!.headers['List-Unsubscribe'] ?? '')![1]!);
    const stopped = await request.post(`${oneClick.pathname}${oneClick.search}`, { headers: { 'x-forwarded-for': address, 'content-type': 'application/x-www-form-urlencoded' }, data: 'List-Unsubscribe=One-Click' });
    expect([stopped.status(), await stopped.json()]).toEqual([200, { status: 'stopped' }]);
    expect(await sql('SELECT 1 FROM "BuyerMail" WHERE "email" = $1', [email])).toBe(0);
  } finally {
    await sql('DELETE FROM "Voucher" WHERE "codeHash" = (SELECT "codeHash" FROM "WebOrder" WHERE "id" = $1)', [order]);
    await sql('DELETE FROM "WebOrder" WHERE "id" = $1', [order]);
  }
});

test('the mail’s one-click POST (RFC 8058) deletes the address too, whatever its body; then the link answers 404', async ({ request, address }) => {
  const buyer = await seed('one-click');
  try {
    const post = () => request.post(`/v1/buyer/stop?t=${encodeURIComponent(buyer.token)}`, { headers: { 'x-forwarded-for': address, 'content-type': 'application/x-www-form-urlencoded' }, data: 'List-Unsubscribe=One-Click' });
    const first = await post();
    expect([first.status(), await first.json(), first.headers()['cache-control']]).toEqual([200, { status: 'stopped' }, 'no-store']);
    expect(await kept(buyer.email)).toEqual({ rows: 0, claims: 0 });
    expect(await kept(buyer.otherEmail)).toEqual({ rows: 1, claims: 1 });
    const second = await post();
    expect([second.status(), await second.json()]).toEqual([404, { error: 'not_found' }]);
  } finally {
    await clean(buyer);
  }
});
