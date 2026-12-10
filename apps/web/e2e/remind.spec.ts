import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { householdKeys, licenceKeys, sealSeatLabel } from '@lablo/crypto';
import { mailLinkResponseSchema } from '@lablo/protocol';
import { EMAIL_CONFIRM_HOURS, LEGAL_CONTACT } from '@lablo/protocol/legal';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import { LANGS, LOCALES } from '../src/phone/lang';
import { BUYER_STOP, recipientHash, signedId } from '../src/server/mail-token';
import { E2E_CRON_ENV, E2E_MAIL_ENV } from '../test/web-db';
import { fits, siteChrome } from './link-pages';
import { expect, orderPingback, sql, test } from './support';

/**
 * A buyer's stop page against `next start` (decision 16, RELAY step 87a2's "Done when"): the link
 * every mail about a purchase carries. The page does nothing on load; its button deletes every
 * `BuyerMail` row with the link's address and the reminders claimed for it; the mail's one-click
 * POST does the same; links that aren't valid say so. English and Arabic, French and Spanish, no
 * text out of its box and no tap under 48 px at a Pixel 7's width and a 320 px phone's.
 *
 * The page's tests make their own rows and sign the link with the e2e server's made-up mail
 * secret; the code mail's test (step 87b1) follows a real order's mail to its one-click stop, and
 * the reminder's (step 87d) a seeded pass voucher's (decision 20: no product sold is a pass).
 *
 * A household's reminders (step 87f2): a scripted TV seated in a new household asks for its
 * 2-hour link; `/remind?t=` takes an address, the confirmation mail's link opens
 * `/remind/confirm`, whose button starts the reminders; a link that ended or isn't one; and the
 * box on the TV's buy page (`/buy?h=&m=`), sent before any payment, the order's body untouched.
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
  // Decision 20: the website's products, a One and a Home.
  for (const [i, order] of orders.entries()) expect(await sql('INSERT INTO "WebOrder" ("id", "kind", "codeHash") VALUES ($1, $2, $3)', [order, i === 0 ? 'one' : 'home', `e2e-code-${hex(12)}`.padEnd(43, 'c')])).toBe(1);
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
      await siteChrome(page, '[data-testid=remind-stop]', { switch: 'remind-stop-switch', foot: 'remind-stop-foot' }, lang, '/remind/stop', { t: buyer.token });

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
 * The daily route (Vercel’s cron, steps 87c and 87d) acts on the whole e2e database: it mails every
 * code and reminder due and runs every sweep. Only this group calls it, one test after the other,
 * so one run can’t take the other test’s rows half way.
 */
test.describe('the daily job (Vercel’s cron)', () => {
  test.describe.configure({ mode: 'serial' });

  /**
   * Step 87b1 under `next start`: the pingback's `after()` sends the code mail once the answer has
   * gone. Its first try is refused (the memory sender's switch for this address only), the claim is
   * released with a try counted; step 87c's daily route (with the cron's bearer only) tries again,
   * refused once more, and its next run sends it. Its one-click POST then deletes the row. The
   * order's row goes in the `finally` (its buyer row with it).
   */
  test('an order given with an address: the paid pingback answers OK, then mails the code (refused there and by the daily job, sent by its next run); the mail’s stop works', async ({ request, address }) => {
    const email = `e2e-code-mail-${hex(6)}@example.com`;
    const made = await request.post('/v1/licence/order', { headers: { 'x-forwarded-for': address }, data: { product: 'home', lang: 'en', email } });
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
      const paid = await orderPingback(request, address, order, 'LABLO_HOME', '0', ref);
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

  /**
   * Step 87d under `next start`, with step 87f's household rows (87h's "Done when"), in decision
   * 20's kinds (step 90b1): no product sold is a pass any more, so the pass is a pass voucher's (a
   * beta tester's or a reviewer's) on a household, its end 20 days away. The daily route (with the
   * cron's bearer) mails its 30-day reminder once to each of the household's confirmed addresses,
   * in that row's language, dated in UTC, with the buy page's link. One of them also has a newer
   * row, of a One it bought for itself: a One never ends, so that row calls for no reminder and
   * doesn't set the language. A gift One's address gets none. Both Ones' rows (used codes whose
   * mail went) go in that run's sweep. The next run sends nothing more. The one-click stop deletes
   * every row of its address and its claim, and leaves the other address's.
   */
  test('a pass voucher’s licence that ends in 20 days, on a household: the daily route mails one 30-day reminder to each confirmed address, in its row’s language; none about a One bought for oneself or a gift (their rows swept); a stop deletes its address’s rows and claim', async ({ request, address }) => {
    const DAY = 86_400_000;
    const email = `e2e-reminder-${hex(6)}@example.com`;
    const homeEmail = `e2e-reminder-home-${hex(6)}@example.com`;
    const giftEmail = `e2e-reminder-gift-${hex(6)}@example.com`;
    const tv = `e2e-tv-${hex(12)}`.padEnd(43, 't');
    const oneTv = `e2e-tv-${hex(12)}`.padEnd(43, 't');
    const giftTv = `e2e-tv-${hex(12)}`.padEnd(43, 't');
    const home = `e2e-household-${hex(12)}`.padEnd(43, 'h');
    const order = `o${hex(16)}`;
    const giftOrder = `o${hex(16)}`;
    const passHash = `e2e-code-${hex(12)}`.padEnd(43, 'c');
    const codeHash = `e2e-code-${hex(12)}`.padEnd(43, 'c');
    const giftCodeHash = `e2e-code-${hex(12)}`.padEnd(43, 'c');
    const row = `b${hex(16)}`;
    const giftRow = `b${hex(16)}`;
    const homeRows = [`b${hex(16)}`, `b${hex(16)}`] as const;
    // UTC text: a `timestamp` column ignores the zone, so it keeps that UTC time.
    const now = Date.now();
    const at = (ms: number): string => new Date(ms).toISOString();
    const end = now + 20 * DAY;
    const bought = at(now - 345 * DAY);
    // The household's rows are older than the One's order row, so that one is the address's newer row.
    const confirmed = at(now - 346 * DAY);
    const daily = () => request.get('/v1/cron/daily', { headers: { authorization: `Bearer ${E2E_CRON_ENV.CRON_SECRET}` } });
    const mails = async (to: string) => ((await (await request.get(`/dev/mail?to=${encodeURIComponent(to)}`)).json()) as { mails: { subject: string; text: string; headers: Record<string, string> }[] }).mails;
    const claims = (to: string) => sql('SELECT 1 FROM "BuyerReminder" WHERE "owner" = $1 AND "recipientHash" = $2 AND "stage" = 30', [home, recipientHash(to, SECRET)]);
    const links = (text: string) => text.split('\n').filter((line) => line.includes('://')).map((line) => new URL(line).pathname + new URL(line).search);
    try {
      for (const id of [tv, oneTv, giftTv]) expect(await sql('INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform") VALUES ($1, $2, $3)', [id, 's'.repeat(43), 'webos'])).toBe(1);
      expect(await sql('INSERT INTO "Household" ("id", "authHash") VALUES ($1, $2)', [home, 'a'.repeat(43)])).toBe(1);
      expect(await sql('INSERT INTO "Seat" ("id", "householdId", "tvIdHash", "labelNonce", "labelCt") VALUES ($1, $2, $3, $4, $5)', [`seat-${hex(8)}`, home, tv, 'nonce', 'ct'])).toBe(1);
      const webOrder = 'INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "createdAt", "paidAt") VALUES ($1, $2, $3, $4, $5::timestamp, $5::timestamp)';
      const voucher = 'INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses") VALUES ($1, $2, 1, 1)';
      const licence = 'INSERT INTO "Licence" ("householdId", "tvIdHash", "kind", "until", "store", "receiptHash", "voucherHash", "createdAt") VALUES ($1, $2, $3, $4::timestamp, $5, $6, $7, $8::timestamp)';
      // The household's pass: a pass voucher's, used on the household's TV (no order).
      expect(await sql(voucher, [passHash, 'pass'])).toBe(1);
      expect(await sql(licence, [home, null, 'pass', at(end), 'voucher', `e2e-receipt-${hex(12)}`, passHash, bought])).toBe(1);
      // A One bought for oneself and a gift One, each used by a TV on no Lablo code: no end.
      for (const [id, hash] of [[order, codeHash], [giftOrder, giftCodeHash]] as const) {
        expect(await sql(webOrder, [id, 'one', hash, `e2e-ref-${hex(12)}`, bought])).toBe(1);
        expect(await sql(voucher, [hash, 'one'])).toBe(1);
      }
      expect(await sql(licence, [null, oneTv, 'one', null, 'voucher', `e2e-receipt-${hex(12)}`, codeHash, bought])).toBe(1);
      expect(await sql(licence, [null, giftTv, 'one', null, 'voucher', `e2e-receipt-${hex(12)}`, giftCodeHash, bought])).toBe(1);
      const buyerRow = 'INSERT INTO "BuyerMail" ("id", "email", "lang", "orderId", "gift", "mailTries", "createdAt", "mailedAt") VALUES ($1, $2, $3, $4, $5, 0, $6::timestamp, $6::timestamp)';
      expect(await sql(buyerRow, [row, email, 'ar', order, false, bought])).toBe(1);
      expect(await sql(buyerRow, [giftRow, giftEmail, 'en', giftOrder, true, bought])).toBe(1);
      const homeRow = 'INSERT INTO "BuyerMail" ("id", "email", "lang", "householdId", "createdAt", "confirmedAt") VALUES ($1, $2, $3, $4, $5::timestamp, $5::timestamp)';
      expect(await sql(homeRow, [homeRows[0], email, 'fr', home, confirmed])).toBe(1);
      expect(await sql(homeRow, [homeRows[1], homeEmail, 'es', home, confirmed])).toBe(1);

      const first = await daily();
      expect([first.status(), first.headers()['cache-control']]).toEqual([200, 'no-store']);
      expect(((await first.json()) as { reminders: { sent: number } }).reminders.sent).toBeGreaterThanOrEqual(2);
      await expect.poll(async () => [(await mails(email)).length, (await mails(homeEmail)).length], { timeout: 10_000 }).toEqual([1, 1]);
      // In the household row's French, not the One's newer Arabic row's.
      const [mail] = await mails(email);
      const date = new Intl.DateTimeFormat(LOCALES.fr, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(end);
      expect(mail!.subject).toContain(date);
      expect(links(mail!.text)).toEqual(['/buy?lang=fr', `/remind/stop?t=${encodeURIComponent(signedId(BUYER_STOP, homeRows[0], SECRET))}&lang=fr`]);
      const [homeMail] = await mails(homeEmail);
      expect(links(homeMail!.text)).toEqual(['/buy?lang=es', `/remind/stop?t=${encodeURIComponent(signedId(BUYER_STOP, homeRows[1], SECRET))}&lang=es`]);
      expect([await claims(email), await claims(homeEmail)]).toEqual([1, 1]);
      expect(await mails(giftEmail)).toEqual([]);
      expect(await sql('SELECT 1 FROM "BuyerReminder" WHERE "recipientHash" = $1', [recipientHash(giftEmail, SECRET)])).toBe(0);
      // The Ones' rows: used codes whose mail went, so the run's sweep took them (decision 20: any kind but a pass).
      expect(await sql('SELECT 1 FROM "BuyerMail" WHERE "id" = ANY($1)', [[row, giftRow]])).toBe(0);

      expect((await daily()).status()).toBe(200);
      expect([(await mails(email)).length, (await mails(homeEmail)).length, (await mails(giftEmail)).length]).toEqual([1, 1, 0]);

      const oneClick = new URL(/^<(\S+)>$/.exec(mail!.headers['List-Unsubscribe'] ?? '')![1]!);
      const stopped = await request.post(`${oneClick.pathname}${oneClick.search}`, { headers: { 'x-forwarded-for': address, 'content-type': 'application/x-www-form-urlencoded' }, data: 'List-Unsubscribe=One-Click' });
      expect([stopped.status(), await stopped.json()]).toEqual([200, { status: 'stopped' }]);
      expect([await sql('SELECT 1 FROM "BuyerMail" WHERE "email" = $1', [email]), await claims(email)]).toEqual([0, 0]);
      expect([await sql('SELECT 1 FROM "BuyerMail" WHERE "email" = $1', [homeEmail]), await claims(homeEmail)]).toEqual([1, 1]);
    } finally {
      await sql('DELETE FROM "BuyerReminder" WHERE "owner" = ANY($1)', [[home, tv, oneTv, giftTv]]);
      await sql('DELETE FROM "BuyerMail" WHERE "id" = ANY($1)', [[row, giftRow, ...homeRows]]);
      await sql('DELETE FROM "Licence" WHERE "voucherHash" = ANY($1)', [[passHash, codeHash, giftCodeHash]]);
      await sql('DELETE FROM "Voucher" WHERE "codeHash" = ANY($1)', [[passHash, codeHash, giftCodeHash]]);
      await sql('DELETE FROM "WebOrder" WHERE "id" = ANY($1)', [[order, giftOrder]]);
      await sql('DELETE FROM "Seat" WHERE "householdId" = $1', [home]);
      await sql('DELETE FROM "Household" WHERE "id" = $1', [home]);
      await sql('DELETE FROM "Trial" WHERE "tvIdHash" = ANY($1)', [[tv, oneTv, giftTv]]);
    }
  });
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

interface Home {
  readonly householdId: string;
  /** The household's 2-hour mail link, as the TV puts it in its QRs. */
  readonly link: string;
}

/** A scripted TV seated in a new household (what its Lablo code makes), then its mail link from `POST /v1/licence/mail-link`. */
async function tvHome(request: APIRequestContext, address: string): Promise<Home> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const headers = { 'x-forwarded-for': address, origin: 'null' };
  const seated = await request.post('/v1/licence/household', {
    headers,
    data: { tvId: tv.tvId, secret: tv.secret, platform: 'tizen', appVersion: '1.1.0', householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) },
  });
  expect(seated.status()).toBe(200);
  const asked = await request.post('/v1/licence/mail-link', { headers, data: { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth } });
  expect(asked.status()).toBe(200);
  const answer = mailLinkResponseSchema.parse(await asked.json());
  expect(answer.token.startsWith(`${home.householdId}.`)).toBe(true);
  return { householdId: home.householdId, link: answer.token };
}

/** The household's rows go, so the daily job's sweeps don't meet them. */
async function cleanHome(home: Home): Promise<void> {
  await sql('DELETE FROM "BuyerMail" WHERE "householdId" = $1', [home.householdId]);
}

/** The mails the e2e server's memory sender holds for `email`, the newest first. */
async function mailsTo(request: APIRequestContext, email: string): Promise<{ subject: string; text: string }[]> {
  return ((await (await request.get(`/dev/mail?to=${encodeURIComponent(email)}`)).json()) as { mails: { subject: string; text: string }[] }).mails;
}

/** The household's rows for `email`: how many, and how many confirmed. */
async function homeRows(home: Home, email: string): Promise<{ rows: number; confirmed: number }> {
  return {
    rows: await sql('SELECT 1 FROM "BuyerMail" WHERE "householdId" = $1 AND "email" = $2', [home.householdId, email]),
    confirmed: await sql('SELECT 1 FROM "BuyerMail" WHERE "householdId" = $1 AND "email" = $2 AND "confirmedAt" IS NOT NULL', [home.householdId, email]),
  };
}

/** The confirmation mail's link to `/remind/confirm`, as a path on this server. */
function confirmPath(text: string): string {
  const found = /https?:\/\/[^\s/]+(\/remind\/confirm\?t=[^\s&]+&lang=[a-z]{2})/.exec(text);
  expect(found, 'the confirmation mail links /remind/confirm').not.toBeNull();
  return found![1]!;
}

const askNote = (page: Page, prefix = 'remind') => page.getByTestId(`${prefix}-note`);

for (const lang of LANGS) {
  test(`${lang}: a TV’s reminders QR: the page asks for an address (nothing sent on load or while empty), the mail’s link opens the confirm page, whose button starts the reminders once`, async ({ page, request, address, requests }) => {
    const home = await tvHome(request, address);
    const email = `e2e-remind-${lang}-${hex(6)}@example.com`;
    try {
      const answer = await page.goto(`/remind?t=${encodeURIComponent(home.link)}&lang=${lang}`);
      expect(answer?.status()).toBe(200);
      expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
      expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
      await expect(page).toHaveTitle(t(lang, 'remind.ask.meta'));
      const root = page.getByTestId('remind');
      await expect(root).toHaveAttribute('lang', lang);
      await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('remind-title')).toHaveText(t(lang, 'remind.ask.title'));
      await expect(page.getByTestId('remind-line')).toHaveText(t(lang, 'remind.ask.line'));
      await expect(page.getByTestId('remind-send')).toBeEnabled();
      await fits(page, '[data-testid=remind]', `remind-ask-${lang}`);
      await siteChrome(page, '[data-testid=remind]', { switch: 'remind-switch', foot: 'remind-foot' }, lang, '/remind', { t: home.link });

      // An empty address is said at once, with no request.
      await page.getByTestId('remind-send').click();
      await expect(page.getByTestId('remind-form')).toHaveAttribute('data-note', 'invalid');
      await expect(askNote(page)).toHaveText(t(lang, 'sub.invalid'));
      await expect(page.getByTestId('remind-email')).toBeFocused();
      expect(buyerCalls(requests)).toEqual([]);
      await fits(page, '[data-testid=remind]', `remind-invalid-${lang}`);

      // An address the server refuses (400): the form stays, the field takes the focus back.
      await page.getByTestId('remind-email').fill('not-an-address');
      await page.getByTestId('remind-send').click();
      await expect.poll(() => buyerCalls(requests).length).toBe(1);
      await expect(page.getByTestId('remind-form')).toHaveAttribute('data-note', 'invalid');
      await expect(askNote(page)).toHaveText(t(lang, 'sub.invalid'));
      await expect(page.getByTestId('remind-email')).toBeFocused();

      await page.getByTestId('remind-email').fill(email);
      await page.getByTestId('remind-send').click();
      await expect(askNote(page)).toHaveText(t(lang, 'remind.ask.sent', { hours: EMAIL_CONFIRM_HOURS }));
      await expect(askNote(page)).toBeFocused();
      await expect(page.getByTestId('remind-form')).toHaveCount(0);
      expect(buyerCalls(requests).map((url) => new URL(url).pathname)).toEqual(['/v1/buyer/remind', '/v1/buyer/remind']);
      expect(await homeRows(home, email)).toEqual({ rows: 1, confirmed: 0 });
      expect(await sql('SELECT 1 FROM "BuyerMail" WHERE "householdId" = $1 AND "lang" = $2', [home.householdId, lang])).toBe(1);
      await fits(page, '[data-testid=remind]', `remind-sent-${lang}`);

      const mails = await mailsTo(request, email);
      expect(mails).toHaveLength(1);
      const path = confirmPath(mails[0]!.text);
      expect(path.endsWith(`&lang=${lang}`)).toBe(true);
      const opened = await page.goto(path);
      expect(opened?.status()).toBe(200);
      expect(opened?.headers()['content-security-policy']).toBe(phoneCsp(null));
      expect(opened?.headers()['referrer-policy']).toBe('no-referrer');
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
      await expect(page).toHaveTitle(t(lang, 'remind.confirm.meta'));
      const confirm = page.getByTestId('remind-confirm');
      await expect(confirm).toHaveAttribute('lang', lang);
      await expect(confirm).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('remind-confirm-title')).toHaveText(t(lang, 'remind.confirm.title'));
      await expect(page.getByTestId('remind-confirm-line')).toHaveText(t(lang, 'remind.confirm.line'));
      await expect(page.getByTestId('remind-confirm-press')).toHaveText(t(lang, 'remind.confirm.button'));
      await expect(page.getByTestId('remind-confirm-press')).toBeEnabled();
      // Opening the link confirms nothing (mail scanners open links).
      expect(buyerCalls(requests)).toHaveLength(2);
      expect(await homeRows(home, email)).toEqual({ rows: 1, confirmed: 0 });
      await fits(page, '[data-testid=remind-confirm]', `remind-confirm-${lang}`);
      await siteChrome(page, '[data-testid=remind-confirm]', { switch: 'remind-confirm-switch', foot: 'remind-confirm-foot' }, lang, '/remind/confirm', { t: new URL(path, 'http://127.0.0.1').searchParams.get('t')! });

      await page.getByTestId('remind-confirm-press').click();
      await expect(confirm).toHaveAttribute('data-view', 'done');
      await expect(page.getByTestId('remind-confirm-result')).toHaveText(t(lang, 'remind.confirm.done'));
      await expect(page.getByTestId('remind-confirm-result')).toBeFocused();
      await expect(page.getByTestId('remind-confirm-press')).toHaveCount(0);
      expect(await homeRows(home, email)).toEqual({ rows: 1, confirmed: 1 });
      await fits(page, '[data-testid=remind-confirm]', `remind-confirmed-${lang}`);

      // The same link pressed again says done again, and changes nothing.
      await page.reload();
      await page.getByTestId('remind-confirm-press').click();
      await expect(confirm).toHaveAttribute('data-view', 'done');
      expect(buyerCalls(requests).map((url) => new URL(url).pathname)).toEqual(['/v1/buyer/remind', '/v1/buyer/remind', '/v1/buyer/confirm', '/v1/buyer/confirm']);
      expect(await homeRows(home, email)).toEqual({ rows: 1, confirmed: 1 });
      await page.getByTestId('remind-confirm-home').click();
      await expect(page).toHaveURL(new RegExp(`/\\?lang=${lang}$`));
    } finally {
      await cleanHome(home);
    }
  });
}

test('a TV’s link that isn’t one is dead at once, with no request; a well-shaped one the server didn’t sign is dead after the press; a confirm link likewise', async ({ page, requests }) => {
  for (const link of ['', 'short', `${'A'.repeat(43)}.1795000000000`]) {
    await page.goto(`/remind?t=${encodeURIComponent(link)}&lang=ar`);
    await expect(page.getByTestId('remind')).toHaveAttribute('lang', 'ar');
    await expect(page.getByTestId('remind-form')).toHaveCount(0);
    await expect(askNote(page)).toHaveText(t('ar', 'remind.ask.dead'));
  }
  await fits(page, '[data-testid=remind]', 'remind-dead-ar');
  expect(buyerCalls(requests)).toEqual([]);

  await page.goto(`/remind?t=${encodeURIComponent(`${'A'.repeat(43)}.1795000000000.${'B'.repeat(43)}`)}`);
  await expect(page.getByTestId('remind')).toHaveAttribute('lang', 'en');
  await page.getByTestId('remind-email').fill(`e2e-remind-dead-${hex(6)}@example.com`);
  await page.getByTestId('remind-send').click();
  await expect(askNote(page)).toHaveText(t('en', 'remind.ask.dead'));
  await expect(askNote(page)).toBeFocused();
  await expect(page.getByTestId('remind-form')).toHaveCount(0);
  expect(buyerCalls(requests)).toHaveLength(1);

  for (const token of ['', 'short']) {
    await page.goto(`/remind/confirm?t=${encodeURIComponent(token)}&lang=es`);
    await expect(page.getByTestId('remind-confirm')).toHaveAttribute('data-view', 'dead');
    await expect(page.getByTestId('remind-confirm-press')).toHaveCount(0);
    await expect(page.getByTestId('remind-confirm-result')).toHaveText(t('es', 'remind.confirm.dead'));
  }
  await fits(page, '[data-testid=remind-confirm]', 'remind-confirm-dead-es');
  expect(buyerCalls(requests)).toHaveLength(1);
  // A token of the right shape that no row has: dead after the press.
  await page.goto(`/remind/confirm?t=${'C'.repeat(43)}&lang=fr`);
  await page.getByTestId('remind-confirm-press').click();
  await expect(page.getByTestId('remind-confirm')).toHaveAttribute('data-view', 'dead');
  await expect(page.getByTestId('remind-confirm-result')).toHaveText(t('fr', 'remind.confirm.dead'));
  await expect(page.getByTestId('remind-confirm-result')).toBeFocused();
  expect(buyerCalls(requests)).toHaveLength(2);
});

for (const lang of ['en', 'ar'] as const) {
  test(`${lang}: the TV’s buy QR with its link (\`/buy?h=&m=\`): the reminders box before the offers sends the address by itself; the order keeps its three keys; another household’s link shows no box`, async ({ page, request, address, requests }) => {
    const home = await tvHome(request, address);
    const email = `e2e-buy-remind-${lang}-${hex(6)}@example.com`;
    try {
      const other = await tvHome(request, address);
      await page.goto(`/buy?h=${home.householdId}&m=${encodeURIComponent(other.link)}&lang=${lang}`);
      await expect(page.getByTestId('buy')).toHaveAttribute('data-view', 'offers');
      await expect(page.getByTestId('buy-offer-one')).toBeVisible();
      await expect(page.getByTestId('buy-remind')).toHaveCount(0);

      await page.goto(`/buy?h=${home.householdId}&m=${encodeURIComponent(home.link)}&lang=${lang}`);
      const box = page.getByTestId('buy-remind');
      await expect(box.getByRole('heading', { level: 2 })).toHaveText(t(lang, 'buy.remindTitle'));
      await expect(page.getByTestId('buy-remind-line')).toHaveText(t(lang, 'buy.remindLine'));
      await expect(page.getByTestId('buy-remind-send')).toBeEnabled();
      expect(await page.getByTestId('buy-remind').evaluate((element) => element.compareDocumentPosition(document.querySelector('[data-testid=buy-offer-one]')!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
      await expect(page.getByTestId('buy-privacy')).toHaveText(t(lang, 'buy.privacy'));
      await fits(page, '[data-testid=buy-remind]', `buy-remind-${lang}`);

      await page.getByTestId('buy-remind-email').fill(email);
      await page.getByTestId('buy-remind-send').click();
      await expect(askNote(page, 'buy-remind')).toHaveText(t(lang, 'remind.ask.sent', { hours: EMAIL_CONFIRM_HOURS }));
      await expect(askNote(page, 'buy-remind')).toBeFocused();
      await expect(page.getByTestId('buy-remind-form')).toHaveCount(0);
      expect(buyerCalls(requests).map((url) => new URL(url).pathname)).toEqual(['/v1/buyer/remind']);
      expect(await homeRows(home, email)).toEqual({ rows: 1, confirmed: 0 });
      expect(await mailsTo(request, email)).toHaveLength(1);
      await fits(page, '[data-testid=buy-remind]', `buy-remind-sent-${lang}`);

      // The language links keep the link, so the box is there in the other language too.
      const to = lang === 'en' ? 'ar' : 'en';
      await page.getByTestId(`buy-switch-${to}`).click();
      await expect(page.getByTestId('buy')).toHaveAttribute('lang', to);
      await expect(page.getByTestId('buy-remind-form')).toBeVisible();

      // Buy still posts the household's order with its three keys, and nothing of the box.
      let body = '';
      await page.route(
        (url) => url.pathname === '/v1/licence/order',
        async (route) => {
          body = route.request().postData() ?? '';
          await route.abort();
        },
        { times: 1 },
      );
      await page.getByTestId('buy-one').click();
      await expect.poll(() => body).not.toBe('');
      expect(JSON.parse(body)).toStrictEqual({ product: 'one', lang: to, household: home.householdId });
    } finally {
      await cleanHome(home);
    }
  });
}
