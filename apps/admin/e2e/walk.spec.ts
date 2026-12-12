import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, CDPSession, Page, TestInfo } from '@playwright/test';
import type * as Pg from 'pg';
import { hotp, totpStep } from '../src/server/totp';
import { WORDS } from '../src/ui/words';
import { EMAIL } from '../test/access-token';
import { ADMIN } from '../test/admin-db';
import { tvIdLabel } from '@lablo/protocol';
import { ISSUER_ORIGIN, ownerUrl } from './admin-e2e';
import { DESK_EMAIL, DESK_LABLO_CODE, DESK_LABLO_CODE_TYPED, DESK_ORDER_CODE, DESK_ORDER_ID, DESK_TV_A, DESK_TV_B, DESK_TV_LONE, deskHouseholdId } from './desk-seed';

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

/** The setup's recovery codes: the walk uses the first, the desk's test the second (the tests run in order, in one worker). */
let recovery: string[] = [];

test('without Access, or with a token for someone else, every page answers 403 (step 94a5)', async ({ page, context }) => {
  for (const at of ['/', '/login', '/setup', '/security', `/household/${DESK_TV_A}`, `/tv/${DESK_TV_LONE}`, `/order/${DESK_ORDER_ID}`]) {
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
  await expect(page.getByTestId('licences').locator('tbody tr')).toHaveCount(1);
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
  await expect(page.getByTestId('not-recorded').locator('li')).toHaveCount(3);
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
