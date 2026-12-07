import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { EMAIL_CONFIRM_HOURS, LEGAL_CONTACT } from '@lablo/protocol/legal';
import { misfits } from '../../../e2e/text-fit';
import { phoneCsp } from '../next.config';
import type { MessageKey } from '../src/phone/catalog';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';
import { expect, shot, sql, test } from './support';

/**
 * The email updates' pages against `next start` (RELAY step 83c2's "Done when"): the sign-up on
 * `/`, the confirmation mail read from the memory outbox (`/dev/mail?to=`), its two links' pages
 * (one button each, nothing done on load), the mail's one-click unsubscribe, links that aren't
 * valid, and each line the form and the pages can say; English and Arabic, and since step 84e2
 * French and Spanish (the mail in each), no text out of its box and no tap under 48 px at a Pixel
 * 7's width and a 320 px phone's.
 *
 * Each test signs up its own new address (3 confirmation mails a day per address), and the page
 * calls from the test's own `x-forwarded-for` (`address`: 10 sign-ups an hour per caller).
 */

/** A new address on the reserved example domain. */
function newEmail(label: string): string {
  return `e2e-${label}-${randomBytes(6).toString('hex')}@example.com`;
}

interface SentMail {
  readonly subject: string;
  readonly text: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** The memory outbox's mails to `email`, the newest first. */
async function mailsTo(request: APIRequestContext, email: string): Promise<SentMail[]> {
  const answer = await request.get(`/dev/mail?to=${encodeURIComponent(email)}`);
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { mails: SentMail[] }).mails;
}

/**
 * The confirmation mail's links, as paths: without `LABLO_SITE_ORIGIN` they are on the request's
 * origin, which `next start` names `localhost` while the tests browse `127.0.0.1` (same port).
 */
async function linksOf(request: APIRequestContext, email: string, baseURL: string): Promise<{ confirm: string; stop: string; oneClick: string }> {
  const [mail] = await mailsTo(request, email);
  expect(mail).toBeDefined();
  const path = (link: string | undefined): string => {
    expect(link, mail!.text).toBeDefined();
    const url = new URL(link!);
    expect(url.protocol).toBe('http:');
    expect(url.port).toBe(new URL(baseURL).port);
    return `${url.pathname}${url.search}`;
  };
  return {
    confirm: path(/^(\S+\/subscribe\/confirm\?\S+)$/m.exec(mail!.text)?.[1]),
    stop: path(/^(\S+\/subscribe\/stop\?\S+)$/m.exec(mail!.text)?.[1]),
    oneClick: path(/^<(\S+)>$/.exec(mail!.headers['List-Unsubscribe'] ?? '')?.[1]),
  };
}

/** A sign-up over the API, from `address`, as the form would post it. */
async function signUp(request: APIRequestContext, address: string, email: string, lang: Lang): Promise<void> {
  const answer = await request.post('/v1/subscribe', { data: { email, lang }, headers: { 'x-forwarded-for': address } });
  expect(answer.status()).toBe(202);
}

/** Whether the table holds `email`, and whether it is confirmed. */
async function row(email: string): Promise<'none' | 'unconfirmed' | 'confirmed'> {
  if ((await sql('SELECT 1 FROM "Subscriber" WHERE "email" = $1 AND "confirmedAt" IS NOT NULL', [email])) === 1) return 'confirmed';
  return (await sql('SELECT 1 FROM "Subscriber" WHERE "email" = $1', [email])) === 1 ? 'unconfirmed' : 'none';
}

/** The taps under 48 px either way in `root`: buttons, fields and the links on a line of their own (not one inside a sentence). */
function smallTaps(page: Page, root: string): Promise<string[]> {
  return page
    .locator(root)
    .locator('button, input, a:not(.home__note a)')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.height >= 47.5 && (element.tagName === 'A' || box.width >= 47.5)) return [];
        return [`${element.getAttribute('data-testid') ?? element.tagName} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/** No text out of its box, no small tap and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
async function fits(page: Page, root: string, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, root);
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await smallTaps(page, root);
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

const note = (page: Page) => page.getByTestId('home-subscribe-note');
const result = (page: Page) => page.getByTestId('subscribe-result');
const words = (lang: Lang, key: MessageKey) => t(lang, key, { hours: EMAIL_CONFIRM_HOURS });

/** The form on `/`: types `email` and sends it. */
async function sendForm(page: Page, email: string): Promise<void> {
  await page.getByTestId('home-subscribe-email').fill(email);
  await page.getByTestId('home-subscribe-send').click();
}

/** The `/v1/subscribe` requests the page made. */
const subscribeCalls = (requests: string[]) => requests.filter((url) => new URL(url).pathname.startsWith('/v1/subscribe'));

for (const lang of LANGS) {
  test(`${lang}: sign up on /, the mail, confirm with the button (not on load), sign up again (no new mail), stop`, async ({ page, request, baseURL, requests }) => {
    const email = newEmail(lang);
    await page.goto(`/?lang=${lang}`);
    await expect(page.getByTestId('home-subscribe').locator('h2')).toHaveText(t(lang, 'sub.title'));
    await sendForm(page, email);
    await expect(note(page)).toHaveAttribute('data-note', 'sent');
    await expect(note(page)).toHaveText(words(lang, 'sub.sent'));
    await expect(note(page)).toHaveAttribute('class', 'home__note');
    await expect(page.getByTestId('home-subscribe-email')).toHaveAttribute('aria-describedby', 'home-subscribe-line home-subscribe-note');
    await fits(page, '[data-testid=home]', `subscribe-sent-${lang}`);
    expect(await row(email)).toBe('unconfirmed');

    const mails = await mailsTo(request, email);
    expect(mails).toHaveLength(1);
    const links = await linksOf(request, email, baseURL!);
    expect(links.confirm).toContain(`&lang=${lang}`);
    expect(links.stop).toContain(`&lang=${lang}`);

    // The confirmation page: its headers and tags, and nothing done until the button.
    const before = subscribeCalls(requests).length;
    const answer = await page.goto(links.confirm);
    expect(answer?.status()).toBe(200);
    expect(answer?.headers()['content-security-policy']).toBe(phoneCsp(null));
    expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
    expect(answer?.headers()['x-content-type-options']).toBe('nosniff');
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex, nofollow');
    expect(await page.locator('meta[name="referrer"]').getAttribute('content')).toBe('no-referrer');
    await expect(page).toHaveTitle(t(lang, 'sub.confirm.meta'));
    const root = page.getByTestId('subscribe');
    await expect(root).toHaveAttribute('lang', lang);
    await expect(root).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    await expect(page.getByTestId('subscribe-title')).toHaveText(t(lang, 'sub.confirm.title'));
    await expect(page.getByTestId('subscribe-press')).toBeEnabled();
    expect(subscribeCalls(requests)).toHaveLength(before);
    expect(await row(email)).toBe('unconfirmed');
    await fits(page, '[data-testid=subscribe]', `subscribe-confirm-${lang}`);

    await page.getByTestId('subscribe-press').click();
    await expect(root).toHaveAttribute('data-view', 'done');
    await expect(result(page)).toHaveText(t(lang, 'sub.confirm.done'));
    await expect(result(page)).toBeFocused();
    await expect(page.getByTestId('subscribe-press')).toHaveCount(0);
    expect(await row(email)).toBe('confirmed');
    await fits(page, '[data-testid=subscribe]', `subscribe-confirmed-${lang}`);
    // A second press (the link opened again) says the same.
    await page.reload();
    await page.getByTestId('subscribe-press').click();
    await expect(result(page)).toHaveText(t(lang, 'sub.confirm.done'));

    // Signing up again says the same "check your inbox", and sends nothing to a confirmed address.
    await page.goto(`/?lang=${lang}`);
    await sendForm(page, email.toUpperCase());
    await expect(note(page)).toHaveAttribute('data-note', 'sent');
    expect(await mailsTo(request, email)).toHaveLength(1);

    // The unsubscribe page deletes the row with its button.
    await page.goto(links.stop);
    await expect(page).toHaveTitle(t(lang, 'sub.stop.meta'));
    await expect(page.getByTestId('subscribe-title')).toHaveText(t(lang, 'sub.stop.title'));
    await expect(page.getByTestId('subscribe-line')).toHaveText(t(lang, 'sub.stop.line'));
    await expect(page.getByTestId('subscribe-press')).toBeEnabled();
    expect(await row(email)).toBe('confirmed');
    await page.getByTestId('subscribe-press').click();
    await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'done');
    await expect(result(page)).toHaveText(t(lang, 'sub.stop.done'));
    expect(await row(email)).toBe('none');
    await fits(page, '[data-testid=subscribe]', `subscribe-stopped-${lang}`);
    // Pressed again once the row is gone: still stopped. The home link goes back in the same language.
    await page.reload();
    await page.getByTestId('subscribe-press').click();
    await expect(result(page)).toHaveText(t(lang, 'sub.stop.done'));
    await page.getByTestId('subscribe-home').click();
    await expect(page).toHaveURL(new RegExp(`/\\?lang=${lang}$`));
    await expect(page.getByTestId('home')).toHaveAttribute('lang', lang);
  });
}

test('the mail’s one-click unsubscribe (RFC 8058) deletes the address; its confirmation link is then no longer valid', async ({ page, request, baseURL, address }) => {
  const email = newEmail('oneclick');
  await signUp(request, address, email, 'en');
  const [mail] = await mailsTo(request, email);
  expect(mail!.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  const links = await linksOf(request, email, baseURL!);
  expect(await row(email)).toBe('unconfirmed');
  const answer = await request.post(links.oneClick, { form: { 'List-Unsubscribe': 'One-Click' }, headers: { 'x-forwarded-for': address } });
  expect(answer.status()).toBe(200);
  expect(await row(email)).toBe('none');

  await page.goto(links.confirm);
  await page.getByTestId('subscribe-press').click();
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'dead');
  await expect(result(page)).toHaveText(words('en', 'sub.confirm.dead'));
  await expect(page.getByTestId('subscribe-press')).toHaveCount(0);
});

for (const lang of LANGS) {
  test(`${lang}: links that aren’t valid: the wrong shape at once (no request), an unknown token and a bad signature after the press`, async ({ page, requests }) => {
    await page.goto(`/subscribe/confirm?t=short&lang=${lang}`);
    await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'dead');
    await expect(result(page)).toHaveText(words(lang, 'sub.confirm.dead'));
    await expect(page.getByTestId('subscribe-press')).toHaveCount(0);
    await expect(page.getByTestId('subscribe-home')).toHaveAttribute('href', `/?lang=${lang}`);
    await fits(page, '[data-testid=subscribe]', `subscribe-dead-confirm-${lang}`);

    await page.goto(`/subscribe/confirm?t=${randomBytes(32).toString('base64url')}&lang=${lang}`);
    await page.getByTestId('subscribe-press').click();
    await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'dead');
    await expect(result(page)).toHaveText(words(lang, 'sub.confirm.dead'));

    await page.goto(`/subscribe/stop?t=s${randomBytes(16).toString('hex')}.${randomBytes(32).toString('base64url')}&lang=${lang}`);
    await page.getByTestId('subscribe-press').click();
    await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'dead');
    await expect(result(page)).toHaveText(`${t(lang, 'sub.stop.dead')} ${LEGAL_CONTACT}`);
    await expect(page.getByTestId('subscribe-contact')).toHaveAttribute('href', `mailto:${LEGAL_CONTACT}`);
    await fits(page, '[data-testid=subscribe]', `subscribe-dead-stop-${lang}`);

    // Only the two presses reached the server.
    expect(subscribeCalls(requests).map((url) => new URL(url).pathname)).toEqual(['/v1/subscribe/confirm', '/v1/subscribe/stop']);
  });
}

test('the form’s lines: an empty field (no request), an address the server refuses (400), too many sign-ups (429), no service (503) and no answer', async ({ page, request, address, requests }) => {
  await page.goto('/?lang=ar');
  const input = page.getByTestId('home-subscribe-email');
  await expect(page.getByTestId('home-subscribe-send')).toBeEnabled();
  await page.getByTestId('home-subscribe-send').click();
  await expect(note(page)).toHaveAttribute('data-note', 'invalid');
  await expect(note(page)).toHaveText(t('ar', 'sub.invalid'));
  await expect(note(page)).toHaveAttribute('class', 'home__note home__note--warn');
  await expect(input).toBeFocused();
  // Spaces alone are no address either (the click on the button takes the focus; the answer gives it back).
  await sendForm(page, '   ');
  await expect(note(page)).toHaveAttribute('data-note', 'invalid');
  await expect(input).toBeFocused();
  expect(subscribeCalls(requests)).toEqual([]);

  // A browser takes `someone@localhost`; the server wants a dot in the domain.
  await sendForm(page, 'someone@localhost');
  await expect(note(page)).toHaveAttribute('data-note', 'invalid');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toBeFocused();
  expect(subscribeCalls(requests)).toHaveLength(1);
  await fits(page, '[data-testid=home]', 'subscribe-invalid-ar');

  // The caller's sign-ups this hour: one above, then nine more over the API, then the page's eleventh.
  for (let i = 0; i < 9; i++) await signUp(request, address, newEmail(`limit${i}`), 'ar');
  await sendForm(page, newEmail('limited'));
  await expect(note(page)).toHaveAttribute('data-note', 'limited');
  await expect(note(page)).toHaveText(t('ar', 'sub.limited'));
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');

  // While the post is on its way: "Signing up…" and the button off, so one press sends one post.
  let answer = (): void => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/v1/subscribe', async (route) => {
    await held;
    await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' });
  });
  await page.goto('/?lang=en');
  await sendForm(page, newEmail('down'));
  await expect(note(page)).toHaveAttribute('data-note', 'sending');
  await expect(note(page)).toHaveText(t('en', 'sub.sending'));
  await expect(page.getByTestId('home-subscribe-send')).toBeDisabled();
  answer();
  await expect(note(page)).toHaveAttribute('data-note', 'unavailable');
  await expect(page.getByTestId('home-subscribe-send')).toBeEnabled();
  await expect(note(page)).toHaveText(t('en', 'sub.unavailable'));
  await fits(page, '[data-testid=home]', 'subscribe-unavailable-en');

  await page.unroute('**/v1/subscribe');
  await page.route('**/v1/subscribe', (route) => route.abort('connectionfailed'));
  await sendForm(page, newEmail('offline'));
  await expect(note(page)).toHaveAttribute('data-note', 'unavailable');
  await page.unroute('**/v1/subscribe');
  await page.goto('/?lang=en');
  await sendForm(page, newEmail('limited-en'));
  await expect(note(page)).toHaveText(t('en', 'sub.limited'));
});

test('a link page’s “try later” lines keep its button, and a later press works', async ({ page, request, baseURL, address }) => {
  const email = newEmail('later');
  await signUp(request, address, email, 'ar');
  const links = await linksOf(request, email, baseURL!);
  await page.route('**/v1/subscribe/confirm?*', (route) => route.fulfill({ status: 429, contentType: 'application/json', headers: { 'retry-after': '60' }, body: '{"error":"rate_limited"}' }));
  await page.goto(links.confirm);
  await page.getByTestId('subscribe-press').click();
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'limited');
  await expect(result(page)).toHaveText(t('ar', 'sub.pressLimited'));
  await expect(page.getByTestId('subscribe-press')).toBeEnabled();
  await fits(page, '[data-testid=subscribe]', 'subscribe-limited-ar');

  await page.unroute('**/v1/subscribe/confirm?*');
  await page.route('**/v1/subscribe/confirm?*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
  await page.getByTestId('subscribe-press').click();
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'unavailable');
  await expect(result(page)).toHaveText(t('ar', 'sub.pressUnavailable'));
  expect(await row(email)).toBe('unconfirmed');

  // While the press is on its way: "One moment…" and the button off.
  await page.unroute('**/v1/subscribe/confirm?*');
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/v1/subscribe/confirm?*', async (route) => {
    await held;
    await route.continue();
  });
  await page.getByTestId('subscribe-press').click();
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'pressing');
  await expect(result(page)).toHaveText(t('ar', 'sub.pressing'));
  await expect(page.getByTestId('subscribe-press')).toBeDisabled();
  release();
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'done');
  await expect(result(page)).toHaveText(t('ar', 'sub.confirm.done'));
  expect(await row(email)).toBe('confirmed');
});

test('a link with two tokens takes the first, as any query value the pages read', async ({ page, request, baseURL, address }) => {
  const email = newEmail('twice');
  await signUp(request, address, email, 'en');
  const { confirm } = await linksOf(request, email, baseURL!);
  await page.goto(`${confirm}&t=short`);
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'ready');
  await page.goto(`/subscribe/confirm?t=short&${confirm.slice(confirm.indexOf('?') + 1)}`);
  await expect(page.getByTestId('subscribe')).toHaveAttribute('data-view', 'dead');
});
