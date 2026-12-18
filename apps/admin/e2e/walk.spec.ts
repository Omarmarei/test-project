import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, CDPSession, Page, TestInfo } from '@playwright/test';
import type * as Pg from 'pg';
import { hotp, totpStep } from '../src/server/totp';
import { CONSOLE_LINKS } from '../src/ui/links';
import { noticeReplyText } from '../src/ui/notice-replies';
import { WORDS } from '../src/ui/words';
import { EMAIL } from '../test/access-token';
import { ADMIN } from '../test/admin-db';
import { committedDoc, DEV_KEY, signed } from '../test/config-files';
import { tvIdLabel } from '@lablo/protocol';
import { ISSUER_ORIGIN, mainOwnerUrl, ownerUrl } from './admin-e2e';
import {
  ERASE_EMAIL,
  ERASE_HOUSEHOLD,
  ERASE_TV,
  HELD_EMAIL,
  HELD_ORDER_ID,
  HELD_SEALED,
  DESK_EMAIL,
  DESK_FRESH_ORDER_CODE,
  DESK_FRESH_ORDER_ID,
  DESK_LABLO_CODE,
  DESK_LABLO_CODE_TYPED,
  DESK_ORDER_CODE,
  DESK_ORDER_ID,
  DESK_SUPPORT_CODE,
  DESK_TV_A,
  DESK_TV_B,
  DESK_TV_LONE,
  deskHouseholdId,
  WATCH_COUNTRIES,
  WATCH_HOUSEHOLD,
  WATCH_SEATED_TV,
  WATCH_TV,
} from './desk-seed';

/**
 * The admin panel's walk in a browser (RELAY step 94a5; docs/runbooks/admin.md): the built app
 * under `next start` behind the stand-in Access team, its forms calling the real server actions
 * through the one wrapper (the Origin, the session, the step-up), passkeys from Chromium's virtual
 * authenticator (RP ID `localhost`) and authenticator app codes from the setup page's key.
 * Every page fails the walk on a Content-Security-Policy violation or an uncaught error.
 */

const pg = createRequire(path.join(ADMIN, 'package.json'))('pg') as typeof Pg;
const ROOT = path.resolve(ADMIN, '..', '..');

/** An application token from the stand-in team, for `email` (Omar's by default). */
async function accessToken(email?: string): Promise<string> {
  const query = email === undefined ? '' : `?email=${encodeURIComponent(email)}`;
  const response = await fetch(`${ISSUER_ORIGIN}/__token${query}`);
  expect(response.status).toBe(200);
  return response.text();
}

/** Lets the context through the panel's Access check, as Cloudflare would. */
async function behindAccess(context: BrowserContext, email?: string): Promise<void> {
  await context.setExtraHTTPHeaders({ 'cf-access-jwt-assertion': await accessToken(email) });
}

/** Collects every CSP violation and uncaught error on `page`, from before its first script. */
async function watched(page: Page): Promise<string[]> {
  const problems: string[] = [];
  await page.exposeBinding('labloPolicyViolation', (_source, text: string) => {
    problems.push(`CSP: ${text}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { labloPolicyViolation: (text: string) => void }).labloPolicyViolation(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  return problems;
}

/** A virtual platform authenticator that holds passkeys and verifies its user, as a phone does. */
async function newAuthenticator(cdp: CDPSession): Promise<string> {
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return authenticatorId;
}

/** The relying parties of the passkeys `authenticatorId` holds. */
async function passkeyRps(cdp: CDPSession, authenticatorId: string): Promise<string[]> {
  const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  return credentials.map((credential) => credential.rpId ?? '');
}

/** `pnpm admin:setup`, as Omar runs it, against the e2e database: the token it prints. */
function setupToken(): string {
  const tsx = createRequire(path.join(ROOT, 'package.json')).resolve('tsx/cli');
  const out = execFileSync(process.execPath, [tsx, 'apps/admin/scripts/setup.ts'], { cwd: ROOT, env: { ...process.env, ADMIN_MIGRATE_URL: ownerUrl() }, encoding: 'utf8', timeout: 60_000 });
  const token = /^ {2}(\S+)$/m.exec(out)?.[1];
  if (token === undefined) throw new Error(`pnpm admin:setup printed no token:\n${out}`);
  return token;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** The authenticator app's secret from the setup page's text (base32, maybe in groups). */
function secretFrom(text: string): Uint8Array {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of text.replace(/[\s-]/g, '').toUpperCase()) {
    const digit = BASE32.indexOf(char);
    if (digit < 0) throw new Error(`not base32: ${text}`);
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** The app's next code: the current step's, or a later one than `used` (a used step is refused). */
function nextCode(secret: Uint8Array, used: number): { code: string; step: number } {
  const step = Math.max(totpStep(Date.now()), used + 1);
  return { code: hotp(secret, step), step };
}

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
}

/** Runs `sql` on the e2e database as its owner (the walk ages a step-up). */
async function asOwner(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl(), connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** The setup's recovery codes: the walk uses the first, the desk's tests the second, third and fourth (the tests run in order, in one worker). */
let recovery: string[] = [];
/** The authenticator app's key and its last used step, for the report test's step-up. */
let app: { secret: Uint8Array; used: number } | null = null;

/** Runs `sql` on the e2e database as its owner, answering its rows. */
async function ownerRows(sql: string, url: string = ownerUrl()): Promise<Record<string, unknown>[]> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    return (await client.query(sql)).rows as Record<string, unknown>[];
  } finally {
    await client.end();
  }
}

/** Runs `sql` on the e2e main database (apps/web's) as its owner, answering its rows. */
const mainRows = (sql: string) => ownerRows(sql, mainOwnerUrl());

test('without Access, or with a token for someone else, every page answers 403 (step 94a5)', async ({ page, context }) => {
  for (const at of ['/', '/login', '/setup', '/security', `/household/${DESK_TV_A}`, `/tv/${DESK_TV_LONE}`, `/order/${DESK_ORDER_ID}`, `/report/${DESK_SUPPORT_CODE}`]) {
    const response = await page.goto(at);
    expect(response?.status(), at).toBe(403);
  }
  await behindAccess(context, 'someone@else.test');
  expect((await page.goto('/login'))?.status()).toBe(403);
  await behindAccess(context);
  expect((await page.goto('/login'))?.status()).toBe(200);
});

test('the walk: setup, login, step-up, a second passkey, sign out (step 94a5)', async ({ page, context }, info) => {
  const problems = await watched(page);
  await behindAccess(context);
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const phone = await newAuthenticator(cdp);

  // Setup: the token `pnpm admin:setup` prints, the authenticator app's key, a passkey, then the codes.
  const token = setupToken();
  await page.goto('/setup');
  await page.getByTestId('setup-token').fill(token);
  await page.getByTestId('setup-token').press('Enter');
  await expect(page.getByTestId('setup-qr')).toBeVisible();
  await shot(page, info, '1-setup-factors');
  const secret = secretFrom(await page.getByTestId('setup-secret').innerText());
  expect(secret.length).toBe(20);
  let used = totpStep(Date.now());
  await page.getByTestId('setup-code').fill(hotp(secret, used));
  await page.getByTestId('setup-finish').click();
  const codes = page.getByTestId('setup-codes').locator('li');
  await expect(codes).toHaveCount(10);
  recovery = await codes.allInnerTexts();
  await shot(page, info, '2-setup-codes');
  expect(await passkeyRps(cdp, phone)).toEqual(['localhost']);

  // The setup signed in. Sign out, then log in with the passkey: home says how, and who Access let in.
  await page.goto('/');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('passkey'));
  await page.getByTestId('to-security').click();
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await shot(page, info, '3-login');
  await page.getByTestId('login-passkey').click();
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('passkey'));
  await expect(page.getByTestId('access-email')).toHaveText(WORDS.accessAs(EMAIL));
  await shot(page, info, '4-home');

  // The step-up: a login steps up; a code steps up again.
  await page.getByTestId('to-security').click();
  await expect(page.getByTestId('stepped-up')).toHaveText(WORDS.security.steppedUp);
  const first = nextCode(secret, used);
  used = first.step;
  app = { secret, used };
  await page.getByTestId('stepup-code').fill(first.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);

  // Past its 5 minutes, the wrapper refuses a write and the page asks for a step-up; a passkey tap gives one.
  await asOwner(`UPDATE "AdminSession" SET "stepUpAt" = now() - interval '6 minutes' WHERE "endedAt" IS NULL`);
  await page.reload();
  await expect(page.getByTestId('stepped-up')).toHaveText(WORDS.security.notSteppedUp);
  await page.getByTestId('add-passkey').click();
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpNeeded);
  await page.getByTestId('stepup-passkey').click();
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);
  await expect(page.getByTestId('stepped-up')).toHaveText(WORDS.security.steppedUp);

  // A second passkey, on a new authenticator (a spare key): the page lists both.
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: phone });
  const spare = await newAuthenticator(cdp);
  await page.getByTestId('add-passkey-label').fill('Spare key');
  await page.getByTestId('add-passkey').click();
  await expect(page.getByTestId('passkeys').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('passkeys')).toContainText('Spare key: added');
  expect(await passkeyRps(cdp, spare)).toEqual(['localhost']);
  await shot(page, info, '5-security');

  // Sign out; the spare key logs in.
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByTestId('login-passkey').click();
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('passkey'));

  // Sign out again; a recovery code logs in, once.
  await page.goto('/security');
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[0] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await page.goto('/security');
  await expect(page.getByTestId('recovery-left')).toHaveText(WORDS.security.recoveryLeft(9));

  // Sign out everywhere: home needs a login again.
  await page.getByTestId('sign-out-everywhere').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);

  expect(problems).toEqual([]);
  // The watch itself: an image from another origin, which the policy's img-src refuses, is reported.
  await page.evaluate(() => {
    const image = document.createElement('img');
    image.src = 'http://127.0.0.1:9/seeded.png';
    document.body.append(image);
  });
  await expect.poll(() => problems.length).toBe(1);
  expect(problems[0]).toMatch(/^CSP: img-src http:\/\/127\.0\.0\.1:9\/seeded\.png$/);
});

test('the desk: search, the order, household and TV pages; a Lablo code leaves the browser only as its household id (step 94b1)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  const problems = await watched(page);
  const sent: { url: string; body: string }[] = [];
  page.on('request', (request) => sent.push({ url: request.url(), body: request.postData() ?? '' }));
  await behindAccess(context);
  const household = await deskHouseholdId();
  const tvId = tvIdLabel(DESK_TV_LONE) ?? '';
  const orderCodeTyped = `${DESK_ORDER_CODE.slice(0, 4)}-${DESK_ORDER_CODE.slice(4, 8)}-${DESK_ORDER_CODE.slice(8)}`.toLowerCase();

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[1] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));

  async function search(typed: string, found: number): Promise<void> {
    await page.goto('/');
    await page.getByTestId('desk-query').fill(typed);
    await page.getByTestId('desk-search').click();
    await expect(page.getByTestId('desk-note')).toHaveText(WORDS.desk.found(found), { timeout: 30_000 });
  }
  const hits = page.getByTestId('desk-hit');

  // An email, in capitals: the buyer row, on its order's page; the page never shows the sealed code.
  await search(DESK_EMAIL.toUpperCase(), 1);
  await expect(hits).toHaveAttribute('data-match', 'buyer-email');
  await shot(page, info, '6-desk-email');
  await hits.getByTestId('desk-open').click();
  await expect(page).toHaveURL(new RegExp(`/order/${DESK_ORDER_ID}$`));
  await expect(page.getByTestId('order-voucher')).toHaveText(WORDS.order.voucher('one', 1, 1));
  // Step 94e4: the price its widget signed with the dollars paid, and the buyer's country.
  const facts = page.getByTestId('order-facts').locator('tbody td');
  await expect(facts.nth(WORDS.order.facts.indexOf('Price paid'))).toHaveText(WORDS.household.paid('49.00', 'SAR', '13.06')!);
  await expect(facts.nth(WORDS.order.facts.indexOf('Country'))).toHaveText('SA');
  await expect(page.getByTestId('licences').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('licences-paid-note')).toHaveText(WORDS.household.paidNote);
  await expect(page.getByTestId('buyers')).toContainText(DESK_EMAIL);
  expect(await page.content()).not.toContain('sealed-desk-code');
  await expect(page.getByTestId('licences').getByRole('link', { name: WORDS.household.ownerHousehold })).toHaveAttribute('href', `/household/${household}`);
  await shot(page, info, '7-desk-order');

  // The order's code, in lower case with dashes: the voucher (on the household it gave a One) and the order.
  await search(orderCodeTyped, 2);
  expect(await hits.evaluateAll((items) => items.map((item) => item.getAttribute('data-match')))).toStrictEqual(['voucher', 'website-code']);

  // The Lablo code: worked out in the browser, the household found by its id; its page.
  await search(DESK_LABLO_CODE_TYPED, 1);
  await expect(hits).toHaveAttribute('data-match', 'household');
  await hits.getByTestId('desk-open').click();
  await expect(page).toHaveURL(new RegExp(`/household/${household}$`));
  await expect(page.getByTestId('tvs').locator('tbody tr')).toHaveCount(2);
  for (const tv of [DESK_TV_A, DESK_TV_B]) await expect(page.getByTestId('tvs')).toContainText(tvIdLabel(tv) ?? '');
  await expect(page.getByTestId('code-holds')).toHaveText(WORDS.household.codeOnes(1));
  await expect(page.getByTestId('licences').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('removals')).toHaveText(WORDS.household.removals(1, 1));
  await expect(page.getByTestId('sync-use')).toContainText('2.0 KB');
  await expect(page.getByTestId('buyers')).toContainText(DESK_EMAIL);
  await expect(page.getByTestId('household-frozen')).toHaveText(WORDS.household.notFrozen);
  await expect(page.getByTestId('payment-issues')).toHaveText(WORDS.household.noIssues);
  await expect(page.getByTestId('timeline').locator('tbody tr').first()).toBeVisible();
  await shot(page, info, '8-desk-household');

  // A write (step 94b2; the recovery login stepped up): the preview counts, the reason goes with the write, the page reloads its data.
  const reset = page.getByTestId('reset-removals');
  await reset.getByRole('button', { name: WORDS.deskWrite.removals }).click();
  await expect(page.getByTestId('reset-removals-counts')).toHaveText(WORDS.deskWrite.counts({ removals: 1 }, false, 'removals'));
  await reset.getByRole('textbox').fill('The buyer replaced a broken TV');
  await shot(page, info, '8b-desk-write-preview');
  await reset.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(page.getByTestId('removals')).toHaveText(WORDS.household.removals(0, 0));
  await expect(reset).toHaveCount(0);

  // A TV ID: the TV with no household, and the Home it owns.
  await search(tvId, 1);
  await expect(hits).toHaveAttribute('data-match', 'tv');
  await hits.getByTestId('desk-open').click();
  await expect(page).toHaveURL(new RegExp(`/tv/${DESK_TV_LONE}$`));
  await expect(page.getByTestId('tv-household')).toHaveText(WORDS.tv.noHousehold);
  await expect(page.getByTestId('tv-facts')).toContainText(WORDS.licence.home);
  await shot(page, info, '9-desk-tv');

  // What left the browser: the queries in bodies only, never in a URL; the Lablo code nowhere, only its household's id.
  const lower = (text: string) => text.toLowerCase();
  for (const typed of [DESK_EMAIL, DESK_EMAIL.toUpperCase(), orderCodeTyped, DESK_ORDER_CODE, DESK_LABLO_CODE_TYPED, DESK_LABLO_CODE, tvId]) {
    for (const form of [typed, encodeURIComponent(typed)]) expect(sent.filter((request) => lower(request.url).includes(lower(form))).map((request) => request.url), typed).toStrictEqual([]);
  }
  for (const code of [DESK_LABLO_CODE, DESK_LABLO_CODE_TYPED, DESK_LABLO_CODE_TYPED.replace(/-/g, '')]) {
    expect(sent.filter((request) => lower(request.body).includes(lower(code))).length, code).toBe(0);
  }
  expect(sent.some((request) => request.body.includes(DESK_EMAIL.toUpperCase()))).toBe(true);
  expect(sent.some((request) => request.body.includes(`"householdId":"${household}"`))).toBe(true);
  expect(problems).toEqual([]);
});

test('a support report with its replies, Arabic right to left; a reissue shows the new code once, after a step-up (step 94b3)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  // Up to 30 s waiting for the app's next step (below), on top of the walk itself.
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[2] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));

  // The support code, typed in lower case: the report's hit opens its page.
  await page.getByTestId('desk-query').fill(DESK_SUPPORT_CODE.toLowerCase());
  await page.getByTestId('desk-search').click();
  await expect(page.getByTestId('desk-note')).toHaveText(WORDS.desk.found(1), { timeout: 30_000 });
  const hit = page.getByTestId('desk-hit');
  await expect(hit).toHaveAttribute('data-match', 'support-report');
  await hit.getByTestId('desk-open').click();
  await expect(page).toHaveURL(new RegExp(`/report/${DESK_SUPPORT_CODE}$`));
  const facts = page.getByTestId('report-facts');
  await expect(facts).toContainText('OLED55A1PVA');
  await expect(facts).toContainText(WORDS.report.clockOff(-12 * 60_000));
  await expect(facts).toContainText(WORDS.report.zone(180));
  await expect(facts).toContainText(WORDS.report.language.ar);
  await expect(page.getByTestId('report-sources').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('report-guides').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('report-events').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('report-events')).toContainText(WORDS.report.details.play_result('html5', 'hls', 'live', null, 'http http 403'));
  await expect(page.getByTestId('report-probes').locator('tbody tr')).toHaveCount(2);

  // The replies: the TV's language first; Arabic alone right to left.
  const texts = page.locator('textarea[data-testid^="reply-"]');
  expect(await texts.evaluateAll((items) => items.map((item) => item.getAttribute('lang')))).toStrictEqual(['ar', 'en', 'fr', 'es']);
  for (const [lang, direction] of [
    ['ar', 'rtl'],
    ['en', 'ltr'],
    ['fr', 'ltr'],
    ['es', 'ltr'],
  ] as const) {
    await expect(page.getByTestId(`reply-${lang}-text`)).toHaveCSS('direction', direction);
  }
  // Filled in: the code and the TV; a source without its login, a failed play and the clock, each its own paragraph.
  const arabic = await page.getByTestId('reply-ar-text').inputValue();
  expect(arabic).toContain(DESK_SUPPORT_CODE);
  expect(arabic).toContain('LG OLED55A1PVA');
  expect(arabic.split('\n\n')).toHaveLength(7);
  await page.getByTestId('reply-ar-copy').click();
  await expect(page.getByTestId('reply-ar-note')).toHaveText(WORDS.report.copied);
  // Windows's clipboard hands lines back with CRLF.
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(arabic);
  await shot(page, info, '10-desk-report');

  // A reissue past the step-up's 5 minutes: refused, nothing written, no code shown.
  await asOwner(`UPDATE "AdminSession" SET "stepUpAt" = now() - interval '6 minutes' WHERE "endedAt" IS NULL`);
  await page.goto(`/order/${DESK_FRESH_ORDER_ID}`);
  const reissue = page.getByTestId('reissue');
  // No buyer email came with the order: no "reissue and mail", no "mail the waiting code".
  await expect(page.getByTestId('reissue-mail')).toHaveCount(0);
  await expect(page.getByTestId('code-mail')).toHaveCount(0);
  async function reissueNow(): Promise<void> {
    await reissue.getByRole('button', { name: WORDS.deskWrite.reissue }).click();
    await expect(page.getByTestId('reissue-counts')).toHaveText(WORDS.deskWrite.counts({ codes: 1, buyerRows: 0 }, false, 'reissue'));
    await reissue.getByRole('textbox').fill('The buyer lost the code');
    await reissue.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  }
  const reissued = `SELECT "target" AS "target", "after"::text AS "after", "reason" AS "reason" FROM "AdminAudit" WHERE "action" = 'order.reissue' AND "outcome" = 'ok' ORDER BY "id"`;
  await reissueNow();
  await expect(reissue.getByRole('status')).toContainText(WORDS.deskWrite.stepUp);
  await expect(page.getByTestId('reissue-code')).toHaveCount(0);
  expect(await ownerRows(reissued)).toStrictEqual([]);

  // A code from the authenticator app steps up; then the reissue answers with the new code, shown once.
  await page.goto('/security');
  // The walk may have used the step after the one then current, and a code more than one step
  // ahead is refused (`TOTP_WINDOW`): wait until that step is the current one, then take the next.
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);
  await page.goto(`/order/${DESK_FRESH_ORDER_ID}`);
  await reissueNow();
  const shown = page.getByTestId('reissue-code');
  await expect(shown).toHaveText(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  const fresh = (await shown.innerText()).replace(/-/g, '');
  expect(fresh).not.toBe(DESK_FRESH_ORDER_CODE);
  await expect(reissue.getByRole('status').first()).toContainText(WORDS.deskWrite.counts({ codes: 1, buyerRows: 0 }, true, 'reissue'));
  await shot(page, info, '11-desk-reissue');
  await page.reload();
  await expect(page.getByTestId('reissue-code')).toHaveCount(0);
  expect(await page.content()).not.toContain(fresh);

  // The audit keeps the reissue with its reason and counts, never the code.
  const rows = await ownerRows(reissued);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ target: `order ${DESK_FRESH_ORDER_ID}`, reason: 'The buyer lost the code' });
  expect(String(rows[0]?.after)).toContain('"codes": 1');
  expect(String(rows[0]?.after)).not.toContain(fresh);
  expect(problems).toEqual([]);
});

test('an email request: what we hold after a step-up, as a page and a JSON file, then forget it; a household erased, with its warnings and receipt (step 94b4)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  // Up to 30 s waiting for the app's next step, as in the report test.
  test.setTimeout(90_000);
  const problems = await watched(page);
  const sent: { url: string; body: string; rsc: boolean; at: number }[] = [];
  page.on('request', (request) => {
    const headers = request.headers();
    sent.push({ url: request.url(), body: request.postData() ?? '', rsc: headers.rsc === '1' && headers['next-action'] === undefined, at: Date.now() });
  });
  await behindAccess(context);
  const words = WORDS.email;
  // Typed as a person might; the server lower-cases it.
  const typed = 'Held-Buyer@Example.com';

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[3] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));

  // Past the step-up's 5 minutes, what we hold is refused and nothing is read.
  await asOwner(`UPDATE "AdminSession" SET "stepUpAt" = now() - interval '6 minutes' WHERE "endedAt" IS NULL`);
  await page.getByRole('link', { name: WORDS.toEmail }).click();
  await expect(page).toHaveURL(/\/email$/);
  await page.getByTestId('email-address').fill(typed);
  await page.getByTestId('email-show').click();
  await expect(page.getByTestId('email-note')).toContainText(WORDS.deskWrite.stepUp);
  await expect(page.getByTestId('email-held')).toHaveCount(0);
  const heldRows = `SELECT "target" AS "target", "outcome" AS "outcome", "after"::text AS "after" FROM "AdminAudit" WHERE "action" = 'email.held' ORDER BY "id"`;
  // The wrapper's refusal row names no target: the address was never read.
  expect(await ownerRows(heldRows)).toStrictEqual([{ target: null, outcome: 'refused', after: null }]);

  // A code from the authenticator app steps up (see the report test for the wait).
  await page.goto('/security');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);

  // What we hold: the sign-up, both buyer rows (the gift order's code waiting, never shown), the order, the household, the reminder.
  await page.goto('/email');
  await page.getByTestId('email-address').fill(typed);
  await page.getByTestId('email-show').click();
  const held = page.getByTestId('email-held');
  await expect(held).toBeVisible();
  await expect(page.getByTestId('email-subscriber')).toContainText('Language fr, signed up ');
  await expect(page.getByTestId('email-buyers').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('email-orders').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('email-orders').getByRole('link', { name: HELD_ORDER_ID })).toHaveAttribute('href', `/order/${HELD_ORDER_ID}`);
  const deskHousehold = await deskHouseholdId();
  await expect(page.getByTestId('email-households').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('email-households').locator('tbody tr')).toContainText(deskHousehold);
  await expect(page.getByTestId('email-reminders').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('email-reminders').locator('tbody tr')).toContainText(deskHousehold);
  expect(await page.content()).not.toContain(HELD_SEALED);
  await shot(page, info, '12-email-held');

  // The JSON file for the reply: the same rows, no sealed code, no token's hash.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('email-download').click()]);
  expect(download.suggestedFilename()).toBe(words.fileName);
  const file = readFileSync(await download.path(), 'utf8');
  expect(file).not.toContain(HELD_SEALED);
  expect(file).not.toMatch(/tokenHash|sealedCode|recipientHash/i);
  const json = JSON.parse(file) as { subscriber: { lang: string } | null; buyerRows: { orderId: string | null; householdId: string | null; gift: boolean; codeWaiting: boolean }[]; orders: { id: string; kind: string }[]; households: { id: string; licences: number }[]; reminders: { owner: string; stage: number }[] };
  expect(Object.keys(json)).toStrictEqual(['subscriber', 'buyerRows', 'orders', 'households', 'reminders']);
  expect(json.subscriber?.lang).toBe('fr');
  expect(json.buyerRows.map((row) => [row.orderId, row.householdId, row.gift, row.codeWaiting])).toStrictEqual([
    [HELD_ORDER_ID, null, true, true],
    [null, deskHousehold, false, false],
  ]);
  expect(json.orders.map((order) => [order.id, order.kind])).toStrictEqual([[HELD_ORDER_ID, 'home']]);
  expect(json.households).toMatchObject([{ id: deskHousehold, licences: 1 }]);
  expect(json.reminders).toMatchObject([{ owner: deskHousehold, stage: 30 }]);

  // Forget it: the preview counts, the reason goes with the write; then nothing is held.
  const forget = page.getByTestId('forget');
  await forget.getByRole('button', { name: WORDS.deskWrite.forget }).click();
  await expect(page.getByTestId('forget-counts')).toHaveText(WORDS.deskWrite.counts({ buyerRows: 2, reminders: 1, subscribers: 1 }, false, 'forget'));
  await forget.getByRole('textbox').fill('The buyer asked to be forgotten');
  await forget.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(forget.getByRole('status')).toHaveText(WORDS.deskWrite.counts({ reminders: 1, buyerRows: 2, subscribers: 1 }, true, 'forget'));
  await page.getByTestId('email-show').click();
  await expect(page.getByTestId('email-subscriber')).toHaveText(words.none);
  await expect(page.getByTestId('email-buyers')).toHaveCount(0);
  await expect(page.getByTestId('email-reminders')).toHaveCount(0);
  expect(await mainRows(`SELECT (SELECT count(*) FROM "BuyerMail" WHERE "email" = '${HELD_EMAIL}')::int AS "buyers", (SELECT count(*) FROM "Subscriber" WHERE "email" = '${HELD_EMAIL}')::int AS "subscribers", (SELECT count(*) FROM "BuyerReminder" WHERE "owner" = '${deskHousehold}')::int AS "reminders", (SELECT count(*) FROM "WebOrder" WHERE "id" = '${HELD_ORDER_ID}')::int AS "orders"`)).toStrictEqual([
    { buyers: 0, subscribers: 0, reminders: 0, orders: 1 },
  ]);

  // The audit names the address by its keyed hash only.
  const audit = await ownerRows(`SELECT "action" AS "action", "target" AS "target", "outcome" AS "outcome", "after"::text AS "after", "reason" AS "reason" FROM "AdminAudit" WHERE "action" IN ('email.held', 'email.forget') ORDER BY "id"`);
  expect(audit.map((row) => [row.action, row.outcome])).toStrictEqual([
    ['email.held', 'refused'],
    ['email.held', 'start'],
    ['email.held', 'ok'],
    ['email.forget', 'start'],
    ['email.forget', 'ok'],
    ['email.held', 'start'],
    ['email.held', 'ok'],
  ]);
  const targets = new Set(audit.slice(1).map((row) => row.target));
  expect(targets.size).toBe(1);
  expect(String(audit[1]?.target)).toMatch(/^email [A-Za-z0-9_-]{43}$/);

  // Erase a household: the counts, both warnings in red, then the receipt, with no reload after it.
  await page.goto(`/household/${ERASE_HOUSEHOLD}`);
  const erase = page.getByTestId('erase');
  await erase.getByRole('button', { name: WORDS.deskWrite.erase }).click();
  // (Its TV's record is cleared as the TV's own erase clears it: legal run, Task 11. It checked from no country.)
  const counts = { blobs: 2, syncSlots: 2, buyerRows: 1, reminders: 1, paymentStarts: 1, tvRecords: 1, licences: 1, seats: 1, households: 1 };
  await expect(page.getByTestId('erase-counts')).toHaveText(WORDS.deskWrite.counts(counts, false, 'erase'));
  const warnings = page.getByTestId('erase-note');
  await expect(warnings).toHaveText(WORDS.deskWrite.notes({ paidLicences: 1, recentPayments: 1 }));
  for (const warning of await warnings.all()) await expect(warning).toHaveCSS('color', 'rgb(179, 38, 30)');
  await erase.getByRole('textbox').fill('A deletion request from the household');
  await shot(page, info, '13-erase-preview');
  const clicked = Date.now();
  await erase.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  const receipt = erase.getByRole('status');
  await expect(receipt).toContainText(WORDS.deskWrite.counts(counts, true, 'erase'));
  await expect(receipt).toContainText('Receipt: erased ');
  await page.waitForLoadState('networkidle');
  await expect(receipt).toContainText('A TV that still holds the Lablo code can make the household again.');
  expect(sent.filter((request) => request.at >= clicked && request.rsc).map((request) => request.url)).toStrictEqual([]);
  await shot(page, info, '14-erase-receipt');
  expect(
    await mainRows(
      `SELECT (SELECT count(*) FROM "Household" WHERE "id" = '${ERASE_HOUSEHOLD}')::int AS "households", (SELECT count(*) FROM "SyncSlot" WHERE "householdId" = '${ERASE_HOUSEHOLD}')::int AS "slots", (SELECT count(*) FROM "BuyerMail" WHERE "email" = '${ERASE_EMAIL}')::int AS "buyers", (SELECT count(*) FROM "PaymentStart" WHERE "householdId" = '${ERASE_HOUSEHOLD}')::int AS "payments", (SELECT count(*) FROM "Trial" WHERE "tvIdHash" = '${ERASE_TV}')::int AS "trials"`,
    ),
  ).toStrictEqual([{ households: 0, slots: 0, buyers: 0, payments: 0, trials: 1 }]);
  const erased = await ownerRows(`SELECT "target" AS "target", "after"::text AS "after", "reason" AS "reason" FROM "AdminAudit" WHERE "action" = 'household.erase' AND "outcome" = 'ok'`);
  expect(erased).toHaveLength(1);
  expect(erased[0]).toMatchObject({ target: `household ${ERASE_HOUSEHOLD}`, reason: 'A deletion request from the household' });
  expect(String(erased[0]?.after)).toContain('"blobs": 2');
  expect(String(erased[0]?.after)).toContain('"at": ');
  // Its page is gone: the panel's own "not found" page, within the CSP.
  expect((await page.goto(`/household/${ERASE_HOUSEHOLD}`))?.status()).toBe(404);
  await expect(page.getByTestId('not-found')).toHaveText(WORDS.notFound.help);

  // No address in any URL, and none in the audit.
  const lower = (text: string) => text.toLowerCase();
  for (const address of [HELD_EMAIL, ERASE_EMAIL]) {
    for (const form of [address, encodeURIComponent(address)]) expect(sent.filter((request) => lower(request.url).includes(lower(form))).map((request) => request.url), address).toStrictEqual([]);
  }
  expect(sent.some((request) => request.body.includes(typed))).toBe(true);
  const everything = JSON.stringify(await ownerRows(`SELECT * FROM "AdminAudit"`)).toLowerCase();
  for (const address of [HELD_EMAIL, ERASE_EMAIL]) expect(everything).not.toContain(address);
  expect(problems).toEqual([]);
});

test('a TV blocked and unblocked, a household frozen, and the abuse watch with one flag closed (step 94c6)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  // Up to 30 s waiting for the app's next step, as in the report test.
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[4] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  // A code from the authenticator app steps up (see the report test for the wait).
  await page.goto('/security');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);

  /**
   * One desk write on the page: the preview's counts, a reason, "Do it". The write refreshes the
   * page, which swaps the form for its opposite (`then`: Block for Unblock, Freeze for Unfreeze).
   */
  async function write(name: 'block' | 'unblock' | 'freeze' | 'unwarn', then: 'block' | 'unblock' | 'unfreeze' | 'warn', label: string, counts: Readonly<Record<string, number>>, reason: string): Promise<void> {
    const form = page.getByTestId(name);
    await form.getByRole('button', { name: label }).click();
    await expect(page.getByTestId(`${name}-counts`)).toHaveText(WORDS.deskWrite.counts(counts, false, name));
    await form.getByRole('textbox').fill(reason);
    await form.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
    await expect(page.getByTestId(then)).toBeVisible();
    await expect(page.getByTestId(name)).toHaveCount(0);
  }
  const blocked = `SELECT ("blockedAt" IS NOT NULL) AS "blocked" FROM "Trial" WHERE "tvIdHash" = '${WATCH_TV}'`;
  const checksRow = page.getByTestId('tv-checks').locator('tbody tr').first().locator('td');

  // The TV's page: its countries, then Block; its "Blocked" cell says when, and Unblock takes it back.
  await page.goto(`/tv/${WATCH_TV}`);
  await expect(page.getByTestId('tv-countries').locator('tbody tr')).toHaveCount(WATCH_COUNTRIES.length);
  await expect(checksRow.first()).toHaveText(WORDS.desk.dash);
  await write('block', 'unblock', WORDS.deskWrite.block, { tvs: 1 }, 'Codes tried in vain from one TV');
  expect(await mainRows(blocked)).toStrictEqual([{ blocked: true }]);
  await page.reload();
  await expect(checksRow.first()).toHaveText(/ UTC$/);
  await expect(page.getByTestId('block')).toHaveCount(0);
  await shot(page, info, '15-tv-blocked');
  await write('unblock', 'block', WORDS.deskWrite.unblock, { tvs: 1 }, 'Blocked by mistake');
  expect(await mainRows(blocked)).toStrictEqual([{ blocked: false }]);
  await page.reload();
  await expect(checksRow.first()).toHaveText(WORDS.desk.dash);

  // A warning (terms 20.3, legal Task 13): a reason and the days to put it right, then its end.
  await expect(page.getByTestId('tv-warning')).toHaveText(WORDS.deskWrite.noWarning);
  await expect(page.getByTestId('unwarn')).toHaveCount(0);
  await page.getByTestId('warn-why').selectOption('notice');
  await page.getByTestId('warn-days').fill('7');
  const warnForm = page.getByTestId('warn');
  await warnForm.getByRole('button', { name: WORDS.deskWrite.warnTv }).click();
  await expect(page.getByTestId('warn-counts')).toHaveText(WORDS.deskWrite.counts({ warnings: 1 }, false, 'warn'));
  await warnForm.getByRole('textbox').fill('A notice names a source used on this TV');
  await warnForm.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(page.getByTestId('unwarn')).toBeVisible();
  await expect(page.getByTestId('tv-warning')).toHaveText(new RegExp(`^Warned \\(${WORDS.deskWrite.whys.notice ?? ''}\\) until .* UTC\\.$`));
  expect(await mainRows(`SELECT "warnWhy", ("warnUntil" - now() BETWEEN interval '6 days 23 hours' AND interval '7 days') AS "days" FROM "Trial" WHERE "tvIdHash" = '${WATCH_TV}'`)).toStrictEqual([{ warnWhy: 'notice', days: true }]);
  await shot(page, info, '15b-tv-warned');
  await write('unwarn', 'warn', WORDS.deskWrite.unwarn, { warnings: 1 }, 'Put right');
  await expect(page.getByTestId('tv-warning')).toHaveText(WORDS.deskWrite.noWarning);
  expect(await mainRows(`SELECT "warnWhy" FROM "Trial" WHERE "tvIdHash" = '${WATCH_TV}'`)).toStrictEqual([{ warnWhy: null }]);

  // The household's page: Freeze counts it and its seated TV; its TV's page then says it is frozen.
  await page.goto(`/household/${WATCH_HOUSEHOLD}`);
  await expect(page.getByTestId('household-frozen')).toHaveText(WORDS.household.notFrozen);
  await write('freeze', 'unfreeze', WORDS.deskWrite.freeze, { households: 1, tvs: 1 }, 'Its code is shared far beyond its TVs');
  await page.reload();
  await expect(page.getByTestId('household-frozen')).toHaveText(/^Frozen .* UTC: /);
  expect(await mainRows(`SELECT ("frozenAt" IS NOT NULL) AS "frozen" FROM "Household" WHERE "id" = '${WATCH_HOUSEHOLD}'`)).toStrictEqual([{ frozen: true }]);
  await page.goto(`/tv/${WATCH_SEATED_TV}`);
  await expect(page.getByTestId('tv-frozen')).toBeVisible();

  // The watch, from the home page: the thresholds, the frozen household's flag with Close alone, the TV's two flags with Block.
  await page.goto('/');
  await page.getByRole('link', { name: WORDS.toWatch }).click();
  await expect(page).toHaveURL(/\/watch$/);
  await expect(page.getByTestId('watch-thresholds').locator('tbody tr')).toHaveCount(9);
  await expect(page.getByTestId('watch-thresholds')).toContainText('within 24 hours');
  await expect(page.getByTestId('watch-closed')).toHaveCount(0);
  const joins = page.getByTestId('watch-refused-joins-flags').locator('tbody tr');
  await expect(joins).toHaveCount(1);
  await expect(joins.first()).toContainText(WATCH_HOUSEHOLD);
  await expect(page.getByTestId('watch-refused-joins-0-freeze')).toHaveCount(0);
  await expect(page.getByTestId('watch-refused-joins-0-close-button')).toBeVisible();
  for (const kind of ['failed-codes', 'tv-countries']) {
    await expect(page.getByTestId(`watch-${kind}-flags`).locator('tbody tr')).toHaveCount(1);
    await expect(page.getByTestId(`watch-${kind}-flags`)).toContainText(WATCH_TV);
    await expect(page.getByTestId(`watch-${kind}-0-block`)).toBeVisible();
  }
  await shot(page, info, '16-watch');

  // Close the countries flag: it leaves the page, the page counts it closed, and the admin database keeps it with its number.
  await page.getByTestId('watch-tv-countries-0-close-button').click();
  await expect(page.getByTestId('watch-tv-countries-flags')).toHaveCount(0);
  await expect(page.getByTestId('watch-closed')).toHaveText(WORDS.watch.closed(1));
  await expect(page.getByTestId('watch-failed-codes-flags')).toContainText(WATCH_TV);
  await page.reload();
  await expect(page.getByTestId('watch-tv-countries-flags')).toHaveCount(0);
  await shot(page, info, '17-watch-closed');
  expect(await ownerRows(`SELECT "kind" AS "kind", "subject" AS "subject", "evidence" AS "evidence" FROM "WatchClosed"`)).toStrictEqual([{ kind: 'tv-countries', subject: WATCH_TV, evidence: WATCH_COUNTRIES.length }]);

  // The audit keeps each write with its target and reason.
  const audit = await ownerRows(`SELECT "action" AS "action", "target" AS "target", "reason" AS "reason" FROM "AdminAudit" WHERE "action" IN ('tv.block', 'tv.unblock', 'household.freeze', 'watch.close') AND "outcome" = 'ok' ORDER BY "id"`);
  expect(audit).toStrictEqual([
    { action: 'tv.block', target: `tv ${WATCH_TV}`, reason: 'Codes tried in vain from one TV' },
    { action: 'tv.unblock', target: `tv ${WATCH_TV}`, reason: 'Blocked by mistake' },
    { action: 'household.freeze', target: `household ${WATCH_HOUSEHOLD}`, reason: 'Its code is shared far beyond its TVs' },
    { action: 'watch.close', target: `tv-countries ${WATCH_TV}`, reason: null },
  ]);
  expect(problems).toEqual([]);
});

test('a batch made, a code shown after a step-up, its CSV downloaded and its cards printed in Arabic (step 94d3)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  // Up to 30 s waiting for the app's next step, as in the report test.
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.batches;

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[5] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await page.goto('/security');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);

  // Make a batch from the home page's link: 2 Home codes, shown once with the batch's link.
  await page.goto('/');
  await page.getByRole('link', { name: WORDS.toBatches }).click();
  await expect(page).toHaveURL(/\/batches$/);
  await expect(page.getByTestId('kit-lock')).toBeVisible();
  const form = page.getByTestId('batch-form');
  await form.locator('select[name="kind"]').selectOption('home');
  await form.locator('input[name="count"]').fill('2');
  await form.locator('input[name="uses"]').fill('1');
  await form.locator('input[name="name"]').fill('Walk batch');
  const make = page.getByTestId('batch-make');
  await make.getByRole('button', { name: words.make }).click();
  await expect(page.getByTestId('batch-make-counts')).toHaveText(WORDS.deskWrite.counts({ codes: 2 }, false, 'make'));
  await make.getByRole('textbox').fill('Codes for the walk');
  await make.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  const shown = page.getByTestId('batch-make-codes').locator('code');
  await expect(shown).toHaveCount(2);
  const codes = await shown.allTextContents();
  for (const code of codes) expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await page.getByTestId('batch-make-batch').click();
  await expect(page).toHaveURL(/\/batch\/[A-Za-z0-9_-]{22}$/);
  const batchId = page.url().split('/').at(-1) ?? '';
  await expect(page.getByTestId('batch-codes').locator('tbody tr')).toHaveCount(2);

  // Show code #2: the same code the make showed.
  await page.getByTestId('reveal-2').getByRole('button', { name: WORDS.reveal.show }).click();
  await expect(page.getByTestId('reveal-2-code')).toHaveText(codes[1] ?? '');
  await shot(page, info, '18-batch');

  // The CSV: a plain download link; its answer an attachment, never cached, with both codes in their
  // order. Fetched through the page's request context: Chromium sends no extra headers on a download,
  // so the stand-in Access header would be missing (Cloudflare's edge adds it to every request).
  const link = page.getByTestId('batch-csv');
  await expect(link).toHaveAttribute('href', `/batch/${batchId}/csv`);
  await expect(link).toHaveAttribute('download', '');
  const answer = await page.request.get(`/batch/${batchId}/csv`);
  expect(answer.status()).toBe(200);
  expect(answer.headers()['content-disposition']).toBe(`attachment; filename="lablo-batch-${batchId}.csv"`);
  expect(answer.headers()['cache-control']).toBe('no-store');
  const csv = (await answer.text()).split('\r\n');
  expect(csv.slice(0, 3)).toStrictEqual(['index,code,kind,uses,max_uses,redeem_by,state,unreadable', `1,${codes[0]},home,0,1,,open,`, `2,${codes[1]},home,0,1,,open,`]);

  // The Arabic cards open in a new tab: right to left, both codes left to right, the print CSS applied (its nonce passed the CSP).
  const [cards] = await Promise.all([context.waitForEvent('page'), page.getByTestId('batch-cards-ar').click()]);
  const cardProblems: string[] = [];
  cards.on('console', (message) => {
    if (message.type() === 'error') cardProblems.push(message.text());
  });
  await cards.waitForLoadState();
  await expect(cards.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(cards.getByTestId('card-code')).toHaveText(codes);
  await expect(cards.getByTestId('card-code').first()).toHaveAttribute('dir', 'ltr');
  expect(await cards.getByTestId('card').first().evaluate((card) => getComputedStyle(card).borderTopStyle)).toBe('dashed');
  await shot(cards, info, '19-cards-ar');
  expect(cardProblems).toEqual([]);

  // The audit: the make, the reveal and each export, by the batch and never a code.
  const audit = await ownerRows(`SELECT "action" AS "action", "target" AS "target", "after"::text AS "after" FROM "AdminAudit" WHERE "action" IN ('batch.make', 'voucher.reveal', 'batch.csv', 'batch.cards') AND "outcome" = 'ok' ORDER BY "id"`);
  expect(audit.map((row) => `${String(row.action)} ${String(row.target)}`)).toStrictEqual([`batch.make batch ${batchId}`, `voucher.reveal batch ${batchId} code 2`, `batch.csv batch ${batchId}`, `batch.cards batch ${batchId}`]);
  for (const code of codes) expect(JSON.stringify(audit)).not.toContain(code.replace(/-/g, ''));
  expect(problems).toEqual([]);
});

test('the prices page: the book’s first website price, with its warnings, a floor refused, and an LG price’s portal task ticked (steps 94e2, 94e3)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.prices;

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[6] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await page.goto('/security');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);

  // From the home page's link: an empty book, so the website still reads the env, and the copy form is offered.
  await page.goto('/');
  await page.getByRole('link', { name: WORDS.toPrices }).click();
  await expect(page).toHaveURL(/\/prices$/);
  await expect(page.getByTestId('price-switch')).toHaveText(words.notInCharge);
  await expect(page.getByTestId('copy-form')).toBeVisible();
  await expect(page.getByTestId('price-countries').locator('tbody tr')).toHaveText([['EG', words.no, words.yes].join('')]);

  // The website's One at US$12.99 in the US, from now: the preview warns that the book takes over and the sale opens.
  const form = page.getByTestId('price-form');
  await form.locator('input[name="country"]').fill('us');
  await form.locator('input[name="amount"]').fill('12.99');
  const change = page.getByTestId('price-change');
  await change.getByRole('button', { name: words.change }).click();
  await expect(page.getByTestId('price-change-counts')).toHaveText(WORDS.deskWrite.counts({ closed: 0, added: 1, tasks: 0 }, false, 'priceChange'));
  await expect(page.getByTestId('price-change-note')).toHaveText(WORDS.deskWrite.notes({ firstWeb: 1, opensSale: 1 }));
  await change.getByRole('textbox').fill('The launch price');
  await change.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(change.getByRole('status')).toHaveText(WORDS.deskWrite.counts({ closed: 0, added: 1, tasks: 0 }, true, 'priceChange'));
  // The page reloads its data: the price in the website's column, the book in charge, the copy form gone.
  await expect(page.getByTestId('price-switch')).toHaveText(words.inCharge);
  const row = page.getByTestId('prices').locator('tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row.locator('td').nth(0)).toHaveText('US');
  await expect(row.locator('td').nth(2)).toContainText('12.99 USD (US$12.99)');
  await expect(row.locator('td').nth(3)).toHaveText(/^\s*$/);
  await expect(page.getByTestId('copy-form')).toHaveCount(0);

  // Saudi Arabia locked (the site's codes work only there): its row joins Egypt's.
  const country = page.getByTestId('country-form');
  await country.locator('input[name="flagCountry"]').fill('sa');
  await country.getByLabel(words.lock).check();
  const flags = page.getByTestId('country-set');
  await flags.getByRole('button', { name: words.countrySet }).click();
  await expect(page.getByTestId('country-set-counts')).toHaveText(WORDS.deskWrite.counts({ countries: 1 }, false, 'priceCountry'));
  await flags.getByRole('textbox').fill('Codes sold for Saudi Arabia');
  await flags.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(page.getByTestId('price-countries').locator('tbody tr')).toHaveText([['EG', words.no, words.yes].join(''), ['SA', words.yes, words.no].join('')]);

  // A One floor of US$9.00 is above two-thirds of 12.99: refused at the preview, nothing written.
  const floor = page.getByTestId('floor-form');
  await floor.locator('input[name="floorUsd"]').fill('9.00');
  await page.getByTestId('floor-set').getByRole('button', { name: words.floorSet }).click();
  await expect(page.getByTestId('floor-set').getByRole('status')).toHaveText(WORDS.deskWrite.floorHigh);
  await expect(page.getByTestId('price-floors').locator('tbody tr').first()).toHaveText([words.products.one, '3.00', words.floorDefault].join(''));
  await expect(page.getByTestId('prices-to-portal')).toHaveText(words.toPortal(0));
  await shot(page, info, '20-prices');

  // Step 94e3: an LG price for Saudi Arabia makes a store portal task, set there by hand and ticked done.
  await form.locator('select[name="channel"]').selectOption('lg');
  await form.locator('input[name="country"]').fill('sa');
  await form.locator('input[name="currency"]').fill('sar');
  await form.locator('input[name="amount"]').fill('60.00');
  await form.locator('input[name="usd"]').fill('16.00');
  await change.getByRole('button', { name: words.change }).click();
  await expect(page.getByTestId('price-change-counts')).toHaveText(WORDS.deskWrite.counts({ closed: 0, added: 1, tasks: 1 }, false, 'priceChange'));
  await change.getByRole('textbox').fill('LG in Saudi Arabia');
  await change.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  await expect(change.getByRole('status')).toHaveText(WORDS.deskWrite.counts({ closed: 0, added: 1, tasks: 1 }, true, 'priceChange'));
  await expect(page.getByTestId('prices-to-portal')).toHaveText(words.toPortal(1));
  await page.getByTestId('prices-to-portal').click();
  await expect(page).toHaveURL(/\/portal$/);
  const task = page.getByTestId('portal-open').locator('tbody tr');
  await expect(task).toHaveCount(1);
  await expect(task.locator('td').nth(0)).toHaveText(WORDS.portal.stores.lg ?? '');
  await expect(task.locator('td').nth(5)).toContainText('set One (1 TV) for SA to 60.00 SAR (US$16.00)');
  await expect(task.getByRole('link', { name: WORDS.portal.linkText.lg ?? '' })).toHaveAttribute('href', WORDS.portal.links.lg ?? '');
  await shot(page, info, '21-portal');
  const tick = task.locator('[data-testid^="portal-done-"]');
  await tick.getByRole('button', { name: WORDS.portal.done }).click();
  await expect(tick.getByTestId(/-counts$/)).toHaveText(WORDS.deskWrite.counts({ tasks: 1 }, false, 'portalDone'));
  await tick.getByRole('textbox').fill('Set in Paymentwall');
  await tick.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  // The page reloads: nothing left to set, and the task under "Ticked lately".
  await expect(page.getByTestId('portal-none')).toHaveText(WORDS.portal.none);
  await expect(page.getByTestId('portal-done').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('portal-done').locator('tbody tr td').nth(5)).toHaveText(WORDS.portal.never);

  const audit = await ownerRows(`SELECT "action" AS "action", "outcome" AS "outcome", "reason" AS "reason" FROM "AdminAudit" WHERE "action" LIKE 'price.%' OR "action" LIKE 'portal.%' ORDER BY "id"`);
  expect(audit).toStrictEqual([
    { action: 'price.change', outcome: 'start', reason: 'The launch price' },
    { action: 'price.change', outcome: 'ok', reason: 'The launch price' },
    { action: 'price.country', outcome: 'start', reason: 'Codes sold for Saudi Arabia' },
    { action: 'price.country', outcome: 'ok', reason: 'Codes sold for Saudi Arabia' },
    { action: 'price.change', outcome: 'start', reason: 'LG in Saudi Arabia' },
    { action: 'price.change', outcome: 'ok', reason: 'LG in Saudi Arabia' },
    { action: 'portal.done', outcome: 'start', reason: 'Set in Paymentwall' },
    { action: 'portal.done', outcome: 'ok', reason: 'Set in Paymentwall' },
  ]);
  const prices = await mainRows(`SELECT "product" AS "product", "channel" AS "channel", "country" AS "country", "amount" AS "amount", "validTo" AS "validTo" FROM "PriceBook" ORDER BY "channel" DESC`);
  expect(prices).toStrictEqual([
    { product: 'one', channel: 'web', country: 'US', amount: '12.99', validTo: null },
    { product: 'one', channel: 'lg', country: 'SA', amount: '60.00', validTo: null },
  ]);
  expect(await mainRows(`SELECT "channel" AS "channel", "country" AS "country", "doneAt" IS NOT NULL AS "done" FROM "PortalTask"`)).toStrictEqual([{ channel: 'lg', country: 'SA', done: true }]);
  expect(await mainRows(`SELECT "product" AS "product" FROM "PriceFloor"`)).toStrictEqual([]);
  expect(problems).toEqual([]);
});

test('the home: the daily job’s run, the countdown in red, today and yesterday, and a red item closed with a reason (step 94f3)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.home;
  const now = Date.now();
  const DAY = 86_400_000;
  // The daily job's run an hour ago, as it notes it (step 94f3), with the config 10 days from its end; and an order paid twice.
  const counts = {
    services: { blobs: 'up', limiter: 'up' },
    mail: { day: new Date(now).toISOString().slice(0, 10), today: null, dayCap: 100, monthCap: 3000 },
    config: { source: 'bundled', releaseId: null, issuedAt: now - 100 * DAY, expiresAt: now + 10 * DAY + 3_600_000, tokenKeys: 2 },
  };
  const ran = new Date(now - 3_600_000).toISOString();
  await mainRows(`INSERT INTO "JobRun" ("name", "startedAt", "finishedAt", "ok", "counts") VALUES ('daily', '${ran}', '${ran}', true, '${JSON.stringify(counts)}') RETURNING "name"`);
  const refHash = `walk-twice${'w'.repeat(33)}`;
  await mainRows(`INSERT INTO "PaymentIssue" ("kind", "store", "refHash", "at") VALUES ('paid_twice', 'paymentwall', '${refHash}', '${ran}') RETURNING "id"`);

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[7] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await expect(page.getByTestId('home-db')).toHaveText(words.dbUp);
  await expect(page.getByTestId('home-job')).toHaveAttribute('data-red', 'no');
  await expect(page.getByTestId('home-job')).toContainText('ended well');
  await expect(page.getByTestId('home-services')).toHaveText(words.services('up', 'up'));
  await expect(page.getByTestId('home-mail')).toHaveText(words.mail(null, counts.mail.day, 100, 3000));
  // Ten days left: red, in the alert colour.
  await expect(page.getByTestId('home-countdown')).toHaveText(words.countdown(10, new Date(counts.config.expiresAt).toISOString().slice(0, 10)));
  await expect(page.getByTestId('home-countdown')).toHaveAttribute('data-red', 'yes');
  await expect(page.getByTestId('home-countdown')).toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('home-job')).not.toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('home-config')).toContainText('the bundled file');
  await expect(page.getByTestId('home-days').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('home-red-paid-twice-count')).toHaveText(`${words.redKinds['red-paid-twice']}: 1`);
  await expect(page.getByTestId('home-red-paid-twice-rows').locator('tbody tr')).toHaveCount(1);
  await shot(page, info, '22-home');

  // After a step-up: Close with no reason asks for one; with a reason, the item leaves the list.
  await page.goto('/security');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('stepup-code').fill(step.code);
  await page.getByTestId('stepup-code').press('Enter');
  await expect(page.getByTestId('security-note')).toHaveText(WORDS.security.stepUpDone);
  await page.goto('/');
  await page.getByTestId('home-red-paid-twice-0-close').getByRole('button', { name: words.close }).click();
  await expect(page.getByTestId('home-red-paid-twice-0-close-note')).toHaveText(words.noReason);
  await page.getByTestId('home-red-paid-twice-0-close-reason').fill('Refunded in Paymentwall');
  await page.getByTestId('home-red-paid-twice-0-close').getByRole('button', { name: words.close }).click();
  await expect(page.getByTestId('home-red-paid-twice-count')).toHaveText(`${words.redKinds['red-paid-twice']}: 0`);
  await expect(page.getByTestId('home-red-paid-twice-closed')).toHaveText(words.redClosed(1));
  await expect(page.getByTestId('home-red-paid-twice-count')).toHaveAttribute('data-red', 'no');
  await shot(page, info, '23-home-closed');
  const audit = await ownerRows(`SELECT "outcome" AS "outcome", "reason" AS "reason" FROM "AdminAudit" WHERE "action" = 'red.close' ORDER BY "id"`);
  expect(audit).toStrictEqual([
    { outcome: 'start', reason: 'Refunded in Paymentwall' },
    { outcome: 'ok', reason: 'Refunded in Paymentwall' },
  ]);
  expect(problems).toEqual([]);
});

test('sales and trials with a period picked, and the licences page filtered (step 94f4)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.sales;
  // A Samsung sale this morning, refunded since (read live), in country AQ, which no other step uses: the rate is red.
  const tv = `walk-sales${'s'.repeat(33)}`;
  // (A minute ago, but never before Cairo's midnight: a run in the day's first minute would sell yesterday.)
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
  const sinceMidnight = ((clock[0] ?? 0) * 3600 + (clock[1] ?? 0) * 60 + (clock[2] ?? 0)) * 1000;
  const at = new Date(Date.now() - Math.min(60_000, sinceMidnight)).toISOString();
  await mainRows(`INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen", "country") VALUES ('${tv}', 'secret', 'webos', '${at}', 'AQ') RETURNING "tvIdHash"`);
  await mainRows(
    `INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "createdAt", "refundedAt", "amount", "currency", "usd", "country") VALUES ('${tv}', 'one', 'samsung', 'walk-sale${'r'.repeat(34)}', '${at}', '${at}', '12.99', 'USD', 12.99, 'AQ') RETURNING "id"`,
  );
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[8] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await page.getByTestId('to-sales').click();
  await expect(page).toHaveURL(/\/sales$/);
  // This Sunday week by default, today read live.
  await expect(page.getByTestId('sales-period')).toHaveValue('week');
  await expect(page.getByTestId('sales-shown')).toContainText(' to ');
  await expect(page.getByTestId('sales-total').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('sales-rate')).toHaveAttribute('data-red', 'yes');
  await expect(page.getByTestId('sales-rate')).toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('sales-trials')).not.toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('sales-channels')).toContainText(words.channels.samsung ?? 'Samsung');
  await expect(page.getByTestId('sales-countries')).toContainText('AQ');
  await shot(page, info, '24-sales');

  // One day, picked with the form: the address carries it.
  await page.getByTestId('sales-period').selectOption('day');
  await page.getByTestId('sales-day').fill(today);
  await page.getByTestId('sales-show').click();
  await expect(page).toHaveURL(/period=day/);
  await expect(page.getByTestId('sales-shown')).toHaveText(words.shown(today, today));
  await expect(page.getByTestId('sales-days')).toHaveText(words.days(0, 1));
  await expect(page.getByTestId('sales-rate')).toHaveAttribute('data-red', 'yes');

  // The licences: the totals, then the list filtered to that one licence.
  await page.goto('/');
  await page.getByTestId('to-licences').click();
  await expect(page.getByTestId('licences-active')).toBeVisible();
  await expect(page.getByTestId('licences-blocked')).toBeVisible();
  await page.getByTestId('licences-store').selectOption('samsung');
  await page.getByTestId('licences-country').fill('AQ');
  await page.getByTestId('licences-state').selectOption('refunded');
  await page.getByTestId('licences-filter').click();
  await expect(page).toHaveURL(/store=samsung/);
  await expect(page.getByTestId('licences-count')).toHaveText(WORDS.licences.count(1, 1, 1));
  await expect(page.getByTestId('licences-rows').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('licences-rows').locator('tbody tr')).toContainText('webos');
  await expect(page.getByTestId('licences-rows').locator('tbody tr')).toContainText(WORDS.licences.states.refunded);
  await shot(page, info, '25-licences');
  // Another state: none.
  await page.getByTestId('licences-state').selectOption('active');
  await page.getByTestId('licences-filter').click();
  await expect(page.getByTestId('licences-count')).toHaveText(WORDS.licences.count(0, 1, 1));
  expect(problems).toEqual([]);
});

// The last recovery code: 94f5's pages share this one test (its later parts add the retention proof and the VAT export here).
test('app health over a day picked, the retention proof, and the VAT export (step 94f5)', async ({ page, context }, info) => {
  expect(recovery).toHaveLength(10);
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.appHealth;
  // Yesterday's reports as the daily job writes them, under a version and a signature no other step uses.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  await mainRows(
    `INSERT INTO "DailyStat" ("day", "metric", "key", "count") VALUES ('${yesterday}', 'day.done', '', 1), ('${yesterday}', 'telemetry.tvs', 'tizen|0.0.94', 4), ('${yesterday}', 'crash', '0.0.94|boot|walk94f5sig0', 2)
     ON CONFLICT ("day", "metric", "key") DO NOTHING RETURNING "metric"`,
  );

  await page.goto('/login');
  await page.locator('input[name="kind"][value="recovery"]').check();
  await page.getByTestId('login-code').fill(recovery[9] ?? '');
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('recovery'));
  await page.getByTestId('to-app-health').click();
  await expect(page).toHaveURL(/\/app-health$/);
  await expect(page.getByTestId('health-active')).toBeVisible();
  await expect(page.getByTestId('health-pairing')).toHaveText(words.pairing);
  await expect(page.getByTestId('health-funnel').locator('tbody tr')).toHaveCount(6);

  // Yesterday, picked with the form: its reports, the crash under its signature.
  await page.getByTestId('health-period').selectOption('day');
  await page.getByTestId('health-day').fill(yesterday);
  await page.getByTestId('health-show').click();
  await expect(page).toHaveURL(/period=day/);
  await expect(page.getByTestId('health-shown')).toHaveText(words.shown(yesterday, yesterday));
  await expect(page.getByTestId('health-days')).toHaveText(words.days(1, 0));
  await expect(page.getByTestId('health-reporting')).toContainText(yesterday);
  await expect(page.getByTestId('health-reporting-versions')).toContainText('0.0.94');
  await expect(page.getByTestId('health-crash-list')).toContainText('walk94f5sig0');
  await shot(page, info, '26-app-health');

  // The retention proof (part b): an email update never confirmed, 5 days old, is past its 48 hours
  // plus the daily job's slack, so its line is red; a phone pairing has nothing past its hour.
  await mainRows(
    `INSERT INTO "Subscriber" ("id", "email", "lang", "confirmTokenHash", "createdAt") VALUES ('s${'5b'.repeat(16)}', 'walk94f5@example.com', 'en', 'walk94f5-token-hash', now() - interval '5 days') RETURNING "id"`,
  );
  // Legal task 12: a payment start 40 days old is past its 30 days, but the daily job only counts that rule until the owner's yes: never red.
  await mainRows(`INSERT INTO "PaymentStart" ("householdId", "tvIdHash", "createdAt") VALUES ('walk94f5-household', 'walk94f5-tv', now() - interval '40 days') RETURNING "householdId"`);
  await page.goto('/');
  await page.getByTestId('to-retention').click();
  await expect(page).toHaveURL(/\/retention$/);
  await expect(page.getByTestId('retention-rules').locator('tbody tr')).toHaveCount(21);
  await expect(page.getByTestId('retention-payment-starts-past')).toHaveText('1');
  await expect(page.getByTestId('retention-payment-starts')).toHaveAttribute('data-red', 'no');
  await expect(page.getByTestId('retention-payment-starts')).not.toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('retention-payment-starts')).toContainText('the daily job counts it until the owner says yes');
  await expect(page.getByTestId('retention-run')).toBeVisible();
  await expect(page.getByTestId('retention-lost-links')).toContainText('for 24 hours');
  await expect(page.getByTestId('retention-subscribers')).toHaveAttribute('data-red', 'yes');
  await expect(page.getByTestId('retention-subscribers-past')).toHaveText('1');
  await expect(page.getByTestId('retention-subscribers')).toHaveCSS('color', 'rgb(179, 38, 30)');
  await expect(page.getByTestId('retention-pairs')).toHaveAttribute('data-red', 'no');
  await expect(page.getByTestId('retention-pairs')).not.toHaveCSS('color', 'rgb(179, 38, 30)');
  await shot(page, info, '27-retention');

  // The VAT export (part c): a sale on the 15th of last month, a finished day; the page shows the last
  // whole month by default, and the CSV comes within the login's step-up, as an attachment.
  const [year, month] = today.split('-').map(Number);
  const lastMonth = new Date(Date.UTC(year ?? 0, (month ?? 1) - 2, 15)).toISOString().slice(0, 10);
  await mainRows(
    `INSERT INTO "DailyStat" ("day", "metric", "key", "count", "sum") VALUES ('${lastMonth}', 'day.done', '', 2, NULL), ('${lastMonth}', 'sales', 'samsung|home|QA|QAR', 1, 45.50), ('${lastMonth}', 'sales.usd', 'samsung|home|QA', 1, 12.50)
     ON CONFLICT ("day", "metric", "key") DO NOTHING RETURNING "metric"`,
  );
  await page.goto('/');
  await page.getByTestId('to-vat').click();
  await expect(page).toHaveURL(/\/vat$/);
  await expect(page.getByTestId('vat-shown')).toContainText(lastMonth.slice(0, 7));
  await expect(page.getByTestId('vat-lines')).toContainText('QAR');
  const vatLink = page.getByTestId('vat-csv');
  await expect(vatLink).toHaveAttribute('href', `/vat/csv?period=month&month=${lastMonth.slice(0, 7)}`);
  await shot(page, info, '28-vat');
  const vat = await page.request.get(`/vat/csv?period=month&month=${lastMonth.slice(0, 7)}`);
  expect(vat.status()).toBe(200);
  expect(vat.headers()['content-disposition']).toBe(`attachment; filename="lablo-vat-${lastMonth.slice(0, 7)}.csv"`);
  expect((await vat.text()).split('\r\n')).toContain(`${lastMonth.slice(0, 7)},QA,samsung,home,QAR,1,45.50,0,0.00,45.50,12.50,0.00,12.50`);
  expect(problems).toEqual([]);
});

test('the control room: a draft started, a lock rule saved with its TVs counted, a form from an older page refused, the rule removed, the draft discarded (step 94g2b)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.control;
  // Two TVs that checked in today from a country no other step uses, and one that last checked 40 days ago.
  const tv = (n: number) => `walk-ctl${n}${'c'.repeat(34)}`;
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
  await mainRows(
    `INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen", "lastCheckAt", "lastAppVersion", "country") VALUES ('${tv(1)}', 's', 'webos', '${day(30)}', '${day(0)}', '0.0.97', 'BV'), ('${tv(2)}', 's', 'tizen', '${day(30)}', '${day(1)}', '0.0.97', 'BV'), ('${tv(3)}', 's', 'webos', '${day(30)}', '${day(40)}', '0.0.97', 'BV')
     ON CONFLICT ("tvIdHash") DO NOTHING RETURNING "tvIdHash"`,
  );
  await asOwner('DELETE FROM "ConfigDraft"');

  // A login with the authenticator app counts as a step-up for the next 5 minutes.
  await page.goto('/login');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('login-code').fill(step.code);
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
  await page.getByTestId('to-control').click();
  await expect(page).toHaveURL(/\/control$/);
  await expect(page.getByTestId('control-live')).toContainText(words.facts.trial);
  await expect(page.getByTestId('control-no-draft')).toHaveText(words.noDraft);

  await page.getByTestId('control-start-button').click();
  await expect(page.getByTestId('control-draft-from')).toContainText('Not changed yet.');
  const lock = page.getByTestId('control-form-lock.add');
  await lock.getByTestId('control-lock.add-id').fill('bv-lock');
  await lock.getByTestId('control-lock.add-lockFrom').fill('2027-01-15');
  await lock.getByTestId('control-lock.add-countries').fill('bv');
  await lock.getByTestId('control-form-lock.add-save').click();
  const rules = page.getByTestId('control-lock-rules');
  await expect(rules.locator('tbody tr')).toHaveCount(1);
  await expect(rules).toContainText('bv-lock');
  await expect(rules).toContainText('in BV');
  // The two TVs seen in the last 35 days, not the one seen 40 days ago.
  await expect(rules).toContainText(words.about(2));
  await expect(page.getByTestId('control-draft-from')).toContainText('Changed once');
  await shot(page, info, '29-control');

  // An announcement with French but no Spanish (step 94h1): the draft keeps the French, and the row names its languages.
  const kill = page.getByTestId('control-form-kill.add');
  await kill.getByTestId('control-kill.add-id').fill('walk-news');
  await kill.getByTestId('control-kill.add-mode').selectOption('notice');
  await kill.getByTestId('control-kill.add-messageEn').fill('Walk news.');
  await kill.getByTestId('control-kill.add-messageAr').fill('أخبار الجولة.');
  await kill.getByTestId('control-kill.add-messageFr').fill('Nouvelles de la visite.');
  // Step 100b: for Android only (the TVs read a rule for a platform they don't know as matching none of them, step 100a).
  await kill.getByTestId('control-kill.add-platform').selectOption('android');
  await kill.getByTestId('control-form-kill.add-save').click();
  await expect(page.getByTestId('control-kill-rules')).toContainText(words.killMessage('notice', 'Walk news.', ['en', 'ar', 'fr']));
  await expect(page.getByTestId('control-draft-from')).toContainText('Changed 2 times');
  const [saved] = await ownerRows(`SELECT "doc" AS "doc" FROM "ConfigDraft"`);
  expect((JSON.parse(String(saved!.doc)) as { kill: unknown[] }).kill).toStrictEqual([
    { id: 'walk-news', match: { platform: 'android' }, mode: 'notice', message: { en: 'Walk news.', ar: 'أخبار الجولة.', fr: 'Nouvelles de la visite.' } },
  ]);

  // Where Lablo is offered: the whole list, in any case and order, shown sorted.
  await expect(page.getByTestId('control-offer-list')).toHaveText(words.offerEverywhere);
  await page.getByTestId('control-form-offer').getByTestId('control-offer-offerCountries').fill('us, eg');
  await page.getByTestId('control-form-offer').getByTestId('control-form-offer-save').click();
  await expect(page.getByTestId('control-offer-list')).toHaveText(words.offerList(['EG', 'US']));

  // Another tab saves first: this page's form is at an older revision, so its save is refused.
  await asOwner('UPDATE "ConfigDraft" SET "revision" = "revision" + 1');
  const grace = page.getByTestId('control-form-grace');
  await grace.getByTestId('control-grace-days').fill('3');
  await grace.getByTestId('control-form-grace-save').click();
  await expect(page.getByTestId('control-form-grace-note')).toContainText(words.reasons.stale);
  await page.reload();
  await expect(page.getByTestId('control-grace')).toHaveText(words.graceShown(7));

  await page.getByTestId('control-lock-0-remove-button').click();
  await expect(page.getByTestId('control-lock-rules')).toHaveCount(0);
  await page.getByTestId('control-discard-button').click();
  await expect(page.getByTestId('control-no-draft')).toHaveText(words.noDraft);
  expect(await ownerRows(`SELECT "action" AS "action", "outcome" AS "outcome" FROM "AdminAudit" WHERE "action" LIKE 'control.%' AND "outcome" <> 'start' ORDER BY "id"`)).toStrictEqual([
    { action: 'control.start', outcome: 'ok' },
    { action: 'control.save', outcome: 'ok' },
    { action: 'control.save', outcome: 'ok' },
    { action: 'control.save', outcome: 'ok' },
    { action: 'control.save', outcome: 'refused' },
    { action: 'control.save', outcome: 'ok' },
    { action: 'control.discard', outcome: 'ok' },
  ]);
  expect(problems).toEqual([]);
});

test('the control room’s publishing: the expiry warning, a rollback drafted from an older release, its diff, its download, and a dev-key file refused (step 94g3)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.control;
  // Two releases the dev key signed (the panel runs off Vercel here, so the dev key verifies them):
  // the live one, newer than the bundled file and 10 days from its expiry, and an older one with a 2-day grace.
  const expiresAt = Date.now() + 10 * 86_400_000 + 3_600_000;
  const liveRelease = signed(1, 'dev', { expiresAt });
  const older = signed(-1, 'dev', { licence: { ...committedDoc.licence, graceDays: 2 } });
  const releases = async (rows: readonly ReturnType<typeof signed>[]) => {
    const client = new pg.Client({ connectionString: mainOwnerUrl(), connectionTimeoutMillis: 5000 });
    await client.connect();
    try {
      await client.query(`DELETE FROM "ConfigRelease" WHERE "keyId" = $1`, [DEV_KEY]);
      for (const row of rows) await client.query(`INSERT INTO "ConfigRelease" ("id", "doc", "sig", "issuedAt", "expiresAt", "keyId") VALUES ($1, $2, $3, $4, $5, $6)`, [row.id, row.doc, row.sig, row.issuedAt, row.expiresAt, row.keyId]);
    } finally {
      await client.end();
    }
  };
  await releases([liveRelease, older]);
  await asOwner('DELETE FROM "ConfigDraft"');

  try {
    await page.goto('/login');
    await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
    const step = nextCode(key.secret, key.used);
    app = { ...key, used: step.step };
    await page.getByTestId('login-code').fill(step.code);
    await page.getByTestId('login-code').press('Enter');
    await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
    await page.goto('/control');
    await expect(page.getByTestId('control-live')).toContainText(words.source(liveRelease.id));
    // Under 30 days left: the warning, in the alert colour.
    await expect(page.getByTestId('control-expiry')).toHaveText(words.expiry(new Date(expiresAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC', 10, false));
    await expect(page.getByTestId('control-expiry')).toHaveCSS('color', 'rgb(179, 38, 30)');

    // The earlier configs: the older release, then the bundled file (the live release is not listed).
    const history = page.getByTestId('control-history-rows');
    await expect(history.locator('tbody tr')).toHaveCount(2);
    await expect(history.locator('tbody tr').nth(0)).toContainText(words.releaseName(older.id));
    await expect(history.locator('tbody tr').nth(0)).toContainText(words.changeCount(1));
    await expect(history.locator('tbody tr').nth(1)).toContainText(words.bundledName);
    // Nothing to sign yet, but a signed file can be uploaded.
    await expect(page.getByTestId('control-download')).toHaveCount(0);
    await page.getByTestId('control-upload-button').click();
    await expect(page.getByTestId('control-upload-note')).toHaveText(words.noFile);

    await page.getByTestId('control-rollback-0-button').click();
    await expect(page.getByTestId('control-draft-from')).toContainText(`release ${older.id}`);
    // A draft exists: no more rollbacks until it is discarded.
    await expect(page.getByTestId('control-rollback-0')).toHaveCount(0);
    const diff = page.getByTestId('control-diff');
    await expect(diff.locator('tbody tr')).toHaveCount(1);
    await expect(diff.locator('tbody tr').nth(0).locator('td')).toHaveText(['licence.graceDays', words.changes.changed, '7', '2']);
    await shot(page, info, '30-control-publish');

    // The download: the draft at the revision shown, as the signer reads it.
    const draftRow = await ownerRows('SELECT "id" AS "id" FROM "ConfigDraft"');
    const href = `/control/draft?id=${String(draftRow[0]?.id)}&revision=0`;
    await expect(page.getByTestId('control-download')).toHaveAttribute('href', href);
    await expect(page.getByTestId('control-download')).toHaveAttribute('download', 'lablo-draft-0.json');
    await expect(page.getByTestId('control-download')).toHaveText('Download the draft (not changed yet)');
    const answer = await page.request.get(href);
    expect(answer.status()).toBe(200);
    expect(answer.headers()['content-disposition']).toBe('attachment; filename="lablo-draft-0.json"');
    const draft = JSON.parse(await answer.text()) as { licence: { graceDays: number }; issuedAt?: number };
    expect(draft.licence.graceDays).toBe(2);
    expect(draft.issuedAt).toBeUndefined();
    await expect(page.getByTestId('control-sign-help')).toContainText('pnpm sign-config sign --in lablo-draft-0.json --days 365');

    // Signed with the dev key, not the production one: refused, and nothing is stored.
    const devSigned = signed(2, 'dev', draft);
    await page.getByTestId('control-upload-file').setInputFiles({ name: 'lablo-draft-0.signed.json', mimeType: 'application/json', buffer: Buffer.from(devSigned.file) });
    await page.getByTestId('control-upload-button').click();
    await expect(page.getByTestId('control-upload-note')).toHaveText(words.uploadRefusals['dev-key']);
    expect(await mainRows(`SELECT count(*)::int AS "n" FROM "ConfigRelease"`)).toStrictEqual([{ n: 2 }]);

    await page.getByTestId('control-discard-button').click();
    await expect(page.getByTestId('control-no-draft')).toHaveText(words.noDraft);
    expect(await ownerRows(`SELECT "action" AS "action", "outcome" AS "outcome", "after" AS "after" FROM "AdminAudit" WHERE "action" IN ('control.rollback', 'control.upload') AND "outcome" <> 'start' ORDER BY "id"`)).toStrictEqual([
      { action: 'control.rollback', outcome: 'ok', after: { baseId: older.id, revision: 0 } },
      { action: 'control.upload', outcome: 'refused', after: { refusal: 'dev-key' } },
    ]);
    expect(problems).toEqual([]);
  } finally {
    // The bundled file is the live config again for the steps after this one.
    await releases([]);
  }
});

test('the takedown register: a notice recorded once its host is blocked in the draft, with its hour, a kill rule that isn’t there refused, then the hour it went live (step 94g4, legal Task 13)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.takedowns;
  await asOwner('DELETE FROM "ConfigDraft"');
  await mainRows('DELETE FROM "TakedownEvent"');
  await mainRows('DELETE FROM "Takedown"');
  try {
    await page.goto('/login');
    await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
    const step = nextCode(key.secret, key.used);
    app = { ...key, used: step.step };
    await page.getByTestId('login-code').fill(step.code);
    await page.getByTestId('login-code').press('Enter');
    await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
    // The host blocked in a draft first: the register links to it.
    await page.goto('/control');
    await page.getByTestId('control-start-button').click();
    const block = page.getByTestId('control-form-block');
    await block.getByTestId('control-block-hosts').fill('nw.example.net');
    await block.getByTestId('control-form-block-save').click();
    await expect(page.getByTestId('control-blocked')).toHaveText(WORDS.control.blocklist(1));

    await page.getByTestId('to-takedowns').click();
    await expect(page).toHaveURL(/\/takedowns$/);
    await expect(page.getByTestId('takedowns-none')).toHaveText(words.none);
    const form = page.getByTestId('takedown-form');
    await form.getByTestId('takedown-host').fill('NW.Example.net');
    await form.getByTestId('takedown-requester').fill('Northwind Rights Agency');
    await form.getByTestId('takedown-reference').fill('NW-2026-0042');
    await form.getByTestId('takedown-receivedOn').fill('2026-12-12');
    await form.getByTestId('takedown-receivedAt').fill('2026-12-12T10:30');
    await form.getByTestId('takedown-action').selectOption('blocklist');
    await form.getByTestId('takedown-by').fill('Duty officer');
    await form.getByTestId('takedown-record').click();
    await expect(page.getByTestId('takedown-note')).toHaveText(words.recorded);
    const rows = page.getByTestId('takedowns').locator('tbody tr');
    await expect(rows).toHaveCount(1);
    // The hour it came, typed in Cairo time (UTC+2 in December), shown in UTC.
    await expect(rows.nth(0).locator('td').nth(0)).toHaveText('2026-12-12 08:30 UTC');
    await expect(rows.nth(0).locator('td').nth(1)).toHaveText('nw.example.net');
    await expect(rows.nth(0).locator('td').nth(5)).toHaveText(words.actions.blocklist ?? '');
    await expect(rows.nth(0).locator('td').nth(7)).toHaveText(words.states.draft ?? '');
    await expect(rows.nth(0).getByTestId('takedown-clock')).toHaveText(/^Decided after \d+ h$/);
    await expect(page.getByTestId('takedowns-count')).toHaveText(words.count(1, 1));
    // The form was cleared: a kill rule the draft doesn't hold is refused, and nothing is stored.
    await expect(form.getByTestId('takedown-host')).toHaveValue('');
    await form.getByTestId('takedown-host').fill('nw.example.net');
    await form.getByTestId('takedown-requester').fill('Northwind Rights Agency');
    await form.getByTestId('takedown-reference').fill('NW-2026-0043');
    await form.getByTestId('takedown-receivedOn').fill('2026-12-12');
    await form.getByTestId('takedown-receivedAt').fill('2026-12-12T11:00');
    await form.getByTestId('takedown-action').selectOption('kill');
    await form.getByTestId('takedown-ruleId').fill('nw-missing');
    await form.getByTestId('takedown-by').fill('Duty officer');
    await form.getByTestId('takedown-record').click();
    await expect(page.getByTestId('takedown-note')).toHaveText(words.notLinked('kill'));
    await expect(rows).toHaveCount(1);
    // What happened next, under the row: the block went live, which is then offered no more.
    const next = page.getByTestId('takedown-next');
    await expect(next).toHaveCount(1);
    const later = next.getByTestId('takedown-event-form');
    const kinds = later.locator('select[name="kind"] option');
    await expect(kinds).toHaveText([words.kinds.live ?? '', words.kinds.objection ?? '', words.kinds.removed ?? '']);
    await later.locator('select[name="kind"]').selectOption('live');
    await later.locator('input[name="by"]').fill('Duty officer');
    await later.getByTestId('takedown-event-add').click();
    await expect(later.getByTestId('takedown-event-note')).toHaveText(words.recorded);
    await expect(rows.nth(0).getByTestId('takedown-events')).toHaveText(/^Came 2026-12-12 08:30 UTC \(Duty officer\) · Decided .+ \(Duty officer\) · Live .+ \(Duty officer\)$/);
    await expect(kinds).toHaveText([words.kinds.objection ?? '', words.kinds.removed ?? '']);
    // The six ready answers in four languages, closed until opened, the reference and the day filled in (legal Task 13).
    await expect(next.getByTestId('takedown-replies').locator('details')).toHaveCount(4);
    const arabic = next.getByTestId('takedown-replies-ar');
    await expect(arabic.getByTestId('takedown-reply-ar-first-text')).toBeHidden();
    await arabic.locator('summary').click();
    await expect(arabic.locator('textarea')).toHaveCount(6);
    const first = arabic.getByTestId('takedown-reply-ar-first-text');
    await expect(first).toHaveAttribute('dir', 'rtl');
    expect(await first.inputValue()).toBe(noticeReplyText('ar', 'first', { ref: 'NW-2026-0042', date: '2026-12-12' }));
    await shot(page, info, '31-takedowns');
    expect(await mainRows(`SELECT "host" AS "host", "action" AS "action", "ruleId" AS "ruleId" FROM "Takedown"`)).toStrictEqual([{ host: 'nw.example.net', action: 'blocklist', ruleId: null }]);
    expect(await mainRows(`SELECT "kind" AS "kind", "by" AS "by" FROM "TakedownEvent" ORDER BY "at", "kind"`)).toStrictEqual([
      { kind: 'received', by: 'Duty officer' },
      { kind: 'decided', by: 'Duty officer' },
      { kind: 'live', by: 'Duty officer' },
    ]);
    expect(await ownerRows(`SELECT "outcome" AS "outcome", "after" AS "after" FROM "AdminAudit" WHERE "action" = 'takedown.add' AND "outcome" <> 'start' ORDER BY "id"`)).toStrictEqual([
      { outcome: 'ok', after: { action: 'blocklist', ruleId: null, about: 'host', source: 'notice', receivedOn: '2026-12-12' } },
      { outcome: 'refused', after: { reason: 'not-linked' } },
    ]);
    expect(problems).toEqual([]);
  } finally {
    await asOwner('DELETE FROM "ConfigDraft"');
    await mainRows('DELETE FROM "TakedownEvent"');
    await mainRows('DELETE FROM "Takedown"');
  }
});

test('the release tracker: a version’s store status set and moved on, its TVs counted, and “Set as minimum” filling the control room’s form in (step 94h2)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.releases;
  // Two LG TVs on 0.0.98 that checked in this week.
  const tv = (n: number) => `walk-rel${n}${'r'.repeat(34)}`;
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
  await mainRows(
    `INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen", "lastCheckAt", "lastAppVersion", "country") VALUES ('${tv(1)}', 's', 'webos', '${day(30)}', '${day(0)}', '0.0.98', 'BV'), ('${tv(2)}', 's', 'webos', '${day(30)}', '${day(2)}', '0.0.98', 'BV')
     ON CONFLICT ("tvIdHash") DO NOTHING RETURNING "tvIdHash"`,
  );
  await asOwner('DELETE FROM "ConfigDraft"');
  await asOwner('DELETE FROM "StoreSubmission"');
  try {
    await page.goto('/login');
    await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
    const step = nextCode(key.secret, key.used);
    app = { ...key, used: step.step };
    await page.getByTestId('login-code').fill(step.code);
    await page.getByTestId('login-code').press('Enter');
    await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
    await page.getByTestId('to-releases').click();
    await expect(page).toHaveURL(/\/releases$/);
    const lg = page.getByTestId('releases-webos-rows').locator('tbody tr');
    // A version's row: its first cell is the version, then " (below the minimum)" when it is.
    const versionRow = (version: string) => lg.filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${version.replaceAll('.', '\\.')}( |$)`) }) });
    await expect(versionRow('0.0.98').locator('td').nth(1)).toHaveText('2');

    // A new version submitted to LG, then approved: one row, moved on.
    const form = page.getByTestId('release-form');
    for (const [state, note] of [
      ['submitted', 'LG ref 4471'],
      ['approved', ''],
    ] as const) {
      await form.getByTestId('release-platform').selectOption('webos');
      await form.getByTestId('release-version').fill('0.0.99');
      await form.getByTestId('release-status').selectOption(state);
      await form.getByTestId('release-note').fill(note);
      await form.getByTestId('release-save').click();
      await expect(page.getByTestId('release-form-note')).toHaveText(words.saved);
      await expect(versionRow('0.0.99').locator('td').nth(5)).toHaveText(words.statuses[state] ?? '');
    }
    await expect(versionRow('0.0.99')).toHaveCount(1);
    await expect(versionRow('0.0.99').locator('td').nth(1)).toHaveText('0');
    await expect(versionRow('0.0.99').locator('td').nth(6)).toHaveText('—');
    // A version that isn't one is refused, and nothing is stored.
    await form.getByTestId('release-version').fill('1.2');
    await form.getByTestId('release-save').click();
    await expect(page.getByTestId('release-form-note')).toHaveText(words.bad(words.fields.version ?? ''));
    await shot(page, info, '32-releases');

    // "Set as minimum" opens the control room with the forced-update form filled in; saved into a new draft.
    await versionRow('0.0.98').getByText(words.setMinimum).click();
    await expect(page).toHaveURL(/\/control\?minPlatform=webos&minVersion=0\.0\.98#control-min-version$/);
    await page.getByTestId('control-start-button').click();
    await expect(page.getByTestId('control-min-version-from')).toHaveText(WORDS.control.minVersionFrom);
    const min = page.getByTestId('control-form-minVersion');
    await expect(min.getByTestId('control-minVersion-forPlatform')).toHaveValue('webos');
    await expect(min.getByTestId('control-minVersion-version')).toHaveValue('0.0.98');
    await min.getByTestId('control-form-minVersion-save').click();
    await expect(page.getByTestId('control-draft-from')).toContainText('Changed once');
    await expect(page.getByTestId('control-min-version-rows').locator('tbody tr').nth(1).locator('td').nth(1)).toHaveText('0.0.98');

    expect(await ownerRows(`SELECT "platform" AS "platform", "version" AS "version", "status" AS "status", "note" AS "note" FROM "StoreSubmission"`)).toStrictEqual([{ platform: 'webos', version: '0.0.99', status: 'approved', note: '' }]);
    expect(await ownerRows(`SELECT "target" AS "target", "before" AS "before", "after" AS "after" FROM "AdminAudit" WHERE "action" = 'release.status' AND "outcome" <> 'start' ORDER BY "id"`)).toStrictEqual([
      { target: 'webos 0.0.99', before: null, after: { status: 'submitted' } },
      { target: 'webos 0.0.99', before: { status: 'submitted' }, after: { status: 'approved' } },
    ]);
    expect(problems).toEqual([]);
  } finally {
    await asOwner('DELETE FROM "ConfigDraft"');
    await asOwner('DELETE FROM "StoreSubmission"');
  }
});

test('the website notice: one set now in two languages, a later one ending it at its start, an English left out refused, both ended (step 94h3)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.notice;
  const en = 'The store pages are being updated tonight.';
  const ar = 'صفحات المتجر قيد التحديث الليلة.';
  await mainRows('DELETE FROM "SiteNotice"');
  try {
    await page.goto('/login');
    await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
    const step = nextCode(key.secret, key.used);
    app = { ...key, used: step.step };
    await page.getByTestId('login-code').fill(step.code);
    await page.getByTestId('login-code').press('Enter');
    await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
    await page.getByTestId('to-notice').click();
    await expect(page).toHaveURL(/\/notice$/);
    await expect(page.getByTestId('notice-none')).toHaveText(words.none);

    // One now, until ended, in English and Arabic.
    const form = page.getByTestId('notice-form');
    await form.getByTestId('notice-en').fill(en);
    await form.getByTestId('notice-ar').fill(ar);
    await form.getByTestId('notice-set').click();
    await expect(page.getByTestId('notice-note')).toHaveText(words.saved);
    const rows = page.getByTestId('notices').locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0).locator('td').nth(1)).toHaveText('en, ar');
    await expect(rows.nth(0).locator('td').nth(3)).toHaveText(words.untilEnded);
    await expect(rows.nth(0).locator('td').nth(4)).toHaveText(words.states.live ?? '');
    await expect(rows.nth(0).getByTestId('notice-text-ar')).toHaveAttribute('dir', 'rtl');
    await expect(rows.nth(0).getByTestId('notice-text-ar')).toHaveText(ar);

    // English left out: refused, nothing stored.
    await form.getByTestId('notice-fr').fill('Seulement en français.');
    await form.getByTestId('notice-set').click();
    await expect(page.getByTestId('notice-note')).toHaveText(words.bad(words.fields.en ?? ''));
    await expect(rows).toHaveCount(1);

    // A later one, in French too: the first now ends at its start.
    await form.getByTestId('notice-en').fill('Maintenance on 1 January.');
    await form.getByTestId('notice-startsAt').fill('2030-01-01T10:00');
    await form.getByTestId('notice-endsAt').fill('2030-01-01T12:00');
    await form.getByTestId('notice-set').click();
    await expect(page.getByTestId('notice-note')).toHaveText(words.saved);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('td').nth(2)).toHaveText('2030-01-01 10:00 Cairo');
    await expect(rows.nth(0).locator('td').nth(4)).toHaveText(words.states.scheduled ?? '');
    await expect(rows.nth(1).locator('td').nth(3)).toHaveText('2030-01-01 10:00 Cairo');
    await shot(page, info, '33-notice');

    // Ending the scheduled one cancels it; ending the live one ends it now.
    await rows.nth(0).getByTestId('notice-end').click();
    await expect(rows.nth(0).locator('td').nth(4)).toHaveText(words.states.cancelled ?? '');
    await rows.nth(1).getByTestId('notice-end').click();
    await expect(rows.nth(1).locator('td').nth(4)).toHaveText(words.states.ended ?? '');
    await expect(page.getByTestId('notice-end')).toHaveCount(0);

    expect(await mainRows(`SELECT "en" AS "en", "ar" AS "ar", "fr" AS "fr", "es" AS "es" FROM "SiteNotice" ORDER BY "startsAt"`)).toStrictEqual([
      { en, ar, fr: null, es: null },
      { en: 'Maintenance on 1 January.', ar: null, fr: 'Seulement en français.', es: null },
    ]);
    const audit = await ownerRows(`SELECT "action" AS "action", "outcome" AS "outcome", "before" AS "before", "after" AS "after" FROM "AdminAudit" WHERE "action" LIKE 'notice.%' AND "outcome" <> 'start' ORDER BY "id"`);
    expect(audit.map((row) => `${String(row.action)} ${String(row.outcome)}`)).toStrictEqual(['notice.set ok', 'notice.set ok', 'notice.end ok', 'notice.end ok']);
    expect((audit[1]?.before as { langs?: unknown }).langs).toStrictEqual(['en', 'fr']);
    // The audit keeps no text.
    expect(JSON.stringify(audit)).not.toMatch(/store|Maintenance|français|صفحات/);
    expect(problems).toEqual([]);
  } finally {
    await mainRows('DELETE FROM "SiteNotice"');
  }
});

test('the security page’s sessions and sign-in history with this session named by its tag, and the links hub (step 94h4)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.security;
  await page.goto('/login');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('login-code').fill(step.code);
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
  await page.getByTestId('to-security').click();
  await expect(page).toHaveURL(/\/security$/);

  // This session is the newest, by the app's code, and the only one named as this one.
  const sessions = page.getByTestId('sessions').locator('tbody tr');
  await expect(sessions.nth(0).locator('td').nth(1)).toHaveText(words.factors.totp ?? '');
  await expect(sessions.nth(0).locator('td').nth(5)).toHaveText(words.thisSession);
  await expect(page.getByTestId('sessions').getByText(words.thisSession, { exact: true })).toHaveCount(1);
  // The walk's earlier sessions are listed too, each signed out, idle or still open.
  expect(await sessions.count()).toBeGreaterThan(1);
  const tag = (await sessions.nth(0).locator('td').nth(0).textContent()) ?? '';
  expect(tag).toMatch(/^[0-9a-f]{6}$/);
  const [newest] = await ownerRows('SELECT "tokenHash" AS "hash" FROM "AdminSession" ORDER BY "createdAt" DESC LIMIT 1');
  const hash = String(newest?.hash);
  expect(hash.startsWith(tag)).toBe(true);
  expect(await page.content()).not.toContain(hash);

  // The history's newest row is this sign-in, with the same tag.
  const history = page.getByTestId('history').locator('tbody tr');
  await expect(history.nth(0).locator('td').nth(1)).toHaveText(words.actions.login ?? '');
  await expect(history.nth(0).locator('td').nth(2)).toHaveText(words.factors.totp ?? '');
  await expect(history.nth(0).locator('td').nth(3)).toHaveText('OK');
  await expect(history.nth(0).locator('td').nth(4)).toHaveText(tag);
  await shot(page, info, '34-security');

  // The links hub: every console, opening in a new tab without the panel's address.
  await page.getByRole('link', { name: words.back }).click();
  await page.getByTestId('to-links').click();
  await expect(page).toHaveURL(/\/links$/);
  const links = page.getByTestId('links').locator('tbody tr a');
  await expect(links).toHaveCount(CONSOLE_LINKS.length);
  for (const [index, link] of CONSOLE_LINKS.entries()) {
    await expect(links.nth(index)).toHaveText(link.name);
    await expect(links.nth(index)).toHaveAttribute('href', link.url);
    await expect(links.nth(index)).toHaveAttribute('target', '_blank');
    await expect(links.nth(index)).toHaveAttribute('rel', 'noopener noreferrer');
  }
  await shot(page, info, '35-links');
  expect(problems).toEqual([]);
});

test('the settings page: the panel’s names set or not, the website’s as its daily job noted them, the switches, the zone; never a value (step 94h5a); the zone and week start set (step 94h5b)', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const words = WORDS.settings;
  // The home test's daily run (step 94f3) now notes four of the website's names; the rest are not noted (an older release's run).
  const env = { CRON_SECRET: true, LABLO_WEB_PRICES: true, LABLO_STORE_TIZEN: true, LABLO_STORE_WEBOS: false };
  const [daily] = await mainRows(`UPDATE "JobRun" SET "counts" = "counts" || '${JSON.stringify({ env })}'::jsonb WHERE "name" = 'daily' RETURNING "startedAt" AS "at"`);
  expect(daily).toBeDefined();
  const [book] = await mainRows(`SELECT count(*)::int AS "web" FROM "PriceBook" WHERE "channel" = 'web'`);
  try {
    await page.goto('/login');
    await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
    const step = nextCode(key.secret, key.used);
    app = { ...key, used: step.step };
    await page.getByTestId('login-code').fill(step.code);
    await page.getByTestId('login-code').press('Enter');
    await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));
    await page.getByTestId('to-settings').click();
    await expect(page).toHaveURL(/\/settings$/);

    // The panel's own names: the sign-in's first, set (the panel would not open otherwise).
    const panel = page.getByTestId('settings-panel').locator('tbody tr');
    await expect(panel.nth(0).locator('td')).toHaveText(['LABLO_ACCESS_TEAM', words.groups.signIn ?? '', words.set(true)]);
    await expect(panel.filter({ hasText: 'ADMIN_DATABASE_URL' }).locator('td').nth(2)).toHaveText(words.set(true));
    expect(await panel.count()).toBeGreaterThan(14);
    await expect(page.getByTestId('settings-forbidden')).toContainText('LABLO_LICENCE_KEY, PAYMENTWALL_PROJECT_KEY');

    // The website's names, as noted: set, not set, or not noted.
    const site = page.getByTestId('settings-site').locator('tbody tr');
    await expect(site.filter({ hasText: 'CRON_SECRET' }).locator('td').nth(1)).toHaveText(words.set(true));
    await expect(site.filter({ hasText: 'LABLO_STORE_WEBOS' }).locator('td').nth(1)).toHaveText(words.set(false));
    await expect(site.filter({ hasText: 'RESEND_API_KEY' }).locator('td').nth(1)).toHaveText(words.set(null));

    // The switches: the sale follows the price book once it has a website price (the prices test adds some).
    const switches = page.getByTestId('settings-switches').locator('tbody tr');
    await expect(switches.nth(0).locator('td').nth(1)).toHaveText((Number(book?.web) > 0 ? words.saleState.book : words.saleState.on) ?? '');
    await expect(switches.nth(1).locator('td').nth(1)).toHaveText(words.storeState.on ?? '');
    await expect(switches.nth(2).locator('td').nth(1)).toHaveText(words.storeState.off ?? '');
    // Step 100b: Android's link, not noted by this run.
    await expect(switches.nth(3).locator('td')).toHaveText([words.storeAndroid, words.storeState.unknown ?? '']);
    await expect(page.getByTestId('settings-zone')).toHaveText(words.zone('Africa/Cairo', 0));

    // Never a value: no database address, key or topic is on the page.
    expect(await page.content()).not.toMatch(/postgres(?:ql)?:\/\/|ntfy\.sh\/|re_[A-Za-z0-9]{8}/);
    await shot(page, info, '36-settings');

    // The zone and week start (step 94h5b; the authenticator sign-in is the step-up): a wrong zone is refused, then Dubai and Monday saved.
    await expect(page.getByTestId('settings-zone-name')).toHaveValue('Africa/Cairo');
    await expect(page.getByTestId('settings-week-start')).toHaveValue('sunday');
    await page.getByTestId('settings-zone-name').fill('Mars/Olympus');
    await page.getByTestId('settings-zone-save').click();
    await expect(page.getByTestId('settings-zone-note')).toHaveText(words.zoneBad(words.zoneFields.zone ?? ''));
    await page.getByTestId('settings-zone-name').fill('asia/dubai');
    await page.getByTestId('settings-week-start').selectOption('monday');
    await page.getByTestId('settings-zone-save').click();
    await expect(page.getByTestId('settings-zone-note')).toHaveText(words.zoneSaved);
    await expect(page.getByTestId('settings-zone')).toHaveText(words.zone('Asia/Dubai', 1));
    await expect(page.getByTestId('settings-zone-name')).toHaveValue('Asia/Dubai');
    await shot(page, info, '37-settings-zone');
    const [audit] = await ownerRows(`SELECT "after" AS "after" FROM "AdminAudit" WHERE "action" = 'settings.reports' AND "outcome" = 'ok' ORDER BY "id" DESC LIMIT 1`);
    expect(audit?.after).toStrictEqual({ zone: 'Asia/Dubai', weekStart: 'monday' });

    // The home's today and yesterday are Dubai days; the sales weeks start on Monday (still Cairo days).
    await page.goto('/');
    await expect(page.getByRole('heading', { name: WORDS.home.daysHeading('Asia/Dubai') })).toBeVisible();
    await page.goto('/sales');
    await expect(page.getByTestId('sales-period').locator('option:checked')).toHaveText(WORDS.sales.periodLabel('week', 1));
    const from = await page.getByTestId('sales-from').inputValue();
    expect(new Date(`${from}T00:00:00Z`).getUTCDay(), from).toBe(1);
    await page.goto('/app-health');
    await expect(page.getByTestId('health-period').locator('option:checked')).toHaveText(WORDS.sales.periodLabel('week', 1));

    // Back to Cairo and Sunday through the form.
    await page.goto('/settings');
    await page.getByTestId('settings-zone-name').fill('Africa/Cairo');
    await page.getByTestId('settings-week-start').selectOption('sunday');
    await page.getByTestId('settings-zone-save').click();
    await expect(page.getByTestId('settings-zone')).toHaveText(words.zone('Africa/Cairo', 0));
    expect(problems).toEqual([]);
  } finally {
    await mainRows(`UPDATE "JobRun" SET "counts" = "counts" - 'env' WHERE "name" = 'daily' RETURNING "name"`);
    await asOwner('DELETE FROM "AdminSetting"');
  }
});

test('a lost TV’s licence moved to the buyer’s new Lablo code, which never leaves the browser; the old household then says where its licences went', async ({ page, context }, info) => {
  if (app === null) throw new Error('the walk test keeps the authenticator app’s key');
  const key = app;
  test.setTimeout(90_000);
  const problems = await watched(page);
  await behindAccess(context);
  const posted: string[] = [];
  page.on('request', (request) => posted.push(request.postData() ?? ''));
  await page.goto('/login');
  await expect.poll(() => totpStep(Date.now()) >= key.used, { timeout: 35_000, intervals: [1000] }).toBe(true);
  const step = nextCode(key.secret, key.used);
  app = { ...key, used: step.step };
  await page.getByTestId('login-code').fill(step.code);
  await page.getByTestId('login-code').press('Enter');
  await expect(page.getByTestId('signed-in')).toHaveText(WORDS.signedInBy('totp'));

  await page.goto(`/tv/${DESK_TV_LONE}`);
  await expect(page.getByTestId('move').locator('li')).toHaveText(WORDS.move.steps);
  await page.getByTestId('move-code').fill('not a code');
  await page.getByTestId('move-read').click();
  await expect(page.getByTestId('move-note')).toHaveText(WORDS.move.notACode);
  await page.getByTestId('move-code').fill(DESK_LABLO_CODE_TYPED);
  await page.getByTestId('move-read').click();
  const to = page.getByTestId('move-to');
  await expect(to).toBeVisible({ timeout: 20_000 });
  const household = (await to.textContent()) ?? '';
  const form = page.getByTestId('move-write');
  await form.getByRole('button', { name: WORDS.move.move }).click();
  await expect(page.getByTestId('move-write-counts')).toHaveText(WORDS.deskWrite.counts({ licences: 1, seats: 0 }, false, 'move'));
  await form.getByRole('textbox').fill('The buyer’s TV broke; the invoice was shown');
  await shot(page, info, '38-licence-move');
  await form.getByRole('button', { name: WORDS.deskWrite.confirm }).click();
  // Its licence is gone from the TV's page, and the form with it.
  await expect(page.getByTestId('move')).toHaveCount(0);
  expect(await mainRows(`SELECT "householdId" AS "household" FROM "Licence" WHERE "store" = 'samsung' AND "kind" = 'home' AND "householdId" = '${household}'`)).toStrictEqual([{ household }]);
  expect(posted.some((body) => body.includes(household))).toBe(true);
  for (const body of posted) expect(body.toUpperCase().replace(/-/g, '')).not.toContain(DESK_LABLO_CODE);

  // A household whose code was replaced leads to the one that has its licences now.
  await mainRows(`UPDATE "Household" SET "movedTo" = '${household}' WHERE "id" = '${WATCH_HOUSEHOLD}' RETURNING "id"`);
  await page.goto(`/household/${WATCH_HOUSEHOLD}`);
  await expect(page.getByTestId('household-moved').getByRole('link')).toHaveText(household);
  await shot(page, info, '39-household-moved');
  expect(problems).toEqual([]);
});
