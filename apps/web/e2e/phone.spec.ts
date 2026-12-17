import type { Locator, Page } from '@playwright/test';
import type { Platform } from '@lablo/protocol';
import { PAIR_STATUSES, pairStatusFits } from '@lablo/protocol';
import { misfits } from '../../../e2e/text-fit';
import { AR, EN, t } from '../src/phone/catalog';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { E2E_STORE_ENV } from '../test/web-db';
import type { Tv } from './support';
import { alert, BUILT_CSP, endCode, expect, openQr, phone, plain, shot, test } from './support';

/**
 * The phone page `/p` against `next start` (RELAY step 31b's "Done when"): the QR link and the
 * typed code both send a payload that opens, with the TV's secret key, to exactly the typed
 * source; the progress shows each state and each TV status; in English and Arabic, and since step
 * 84e2 in French and Spanish (each fitting at 412 and 320 px). Each test
 * plays the TV over the API. The `requests` fixture checks every request went to the page's own
 * origin.
 */

test('the QR link: an Xtream login, sealed for the TV, then each state of the progress', async ({ page, tv, requests }) => {
  const set = await tv();
  const answer = await page.goto(set.qrPath);
  // The browser keeps the page's own origin: the policy that says so is on the page.
  expect(answer?.headers()['content-security-policy']).toBe(BUILT_CSP);
  expect(answer?.headers()['referrer-policy']).toBe('no-referrer');

  await expect(phone(page)).toHaveAttribute('data-view', 'form');
  await expect(phone(page)).toHaveAttribute('dir', 'ltr');
  // The fragment is read, then gone from the address bar; the key came from it, not the server.
  expect(new URL(page.url()).hash).toBe('');
  expect(requests.some((url) => new URL(url).pathname === `/v1/pair/${set.code}`)).toBe(false);
  expect(requests.some((url) => url.includes(set.tvPk))).toBe(false);
  await expect(page.getByTestId('form-code')).toContainText(`${set.code.slice(0, 4)} ${set.code.slice(4)}`);
  await expect(page.getByTestId('form-mine')).toHaveText(EN['form.mine']);

  await page.locator('#server').fill('  Example.COM:8080/ ');
  await page.locator('#username').fill(' user1 ');
  await page.locator('#password').fill('p@ss w0rd!');
  await page.locator('#epg0').fill('https://epg.example/guide.xml.gz');
  await page.locator('#name').fill(' Living room ');
  await shot(page, 'phone-form-en');
  await page.getByTestId('send').click();

  const progress = page.getByTestId('progress');
  await expect(progress).toHaveAttribute('data-state', 'sent');
  await expect(progress).toHaveText(EN['progress.sentWaiting']);
  // A new view takes the focus to its heading (a screen reader starts there).
  await expect(page.locator('h1')).toBeFocused();
  await shot(page, 'phone-progress-en');

  expect(await set.receive()).toEqual({
    v: 1,
    source: { type: 'xtream', server: 'http://example.com:8080/', username: 'user1', password: 'p@ss w0rd!' },
    name: 'Living room',
    epg: ['https://epg.example/guide.xml.gz'],
  });
  await expect(progress).toHaveAttribute('data-state', 'received');
  await expect(progress).toHaveText(EN['progress.receivedChecking']);

  await set.report('ok');
  const result = page.getByTestId('result');
  await expect(result).toHaveAttribute('data-status', 'ok');
  await expect(result).toHaveText(EN['done.ok']);
  await expect(page.locator('h1')).toHaveText(EN['done.okTitle']);
  await shot(page, 'phone-done-en');

  // "Add another source": a new code, the form empty.
  await page.getByRole('button', { name: EN['done.another'] }).click();
  await expect(phone(page)).toHaveAttribute('data-view', 'code');
});

test.describe('in Arabic', () => {
  test.use({ locale: 'ar-SA' });

  test('a typed code: an M3U link with two guide links and a name', async ({ page, tv, requests }) => {
    const set = await tv();
    await page.goto('/p');
    await expect(phone(page)).toHaveAttribute('data-view', 'code');
    await expect(phone(page)).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveText(AR['code.title'] as string);
    await shot(page, 'phone-code-ar');

    // As a person might type it: lower case, a dash between the halves.
    await page.locator('#code').fill(`${set.code.slice(0, 4).toLowerCase()}-${set.code.slice(4).toLowerCase()}`);
    await page.locator('#code').press('Enter');
    await expect(phone(page)).toHaveAttribute('data-view', 'form');
    // The typed path asks the server for the TV's key.
    expect(requests.some((url) => new URL(url).pathname === `/v1/pair/${set.code}`)).toBe(true);

    await page.locator('input[name="source-type"][value="m3u"]').check();
    await page.locator('#playlist').fill('HTTPS://Lists.Example/get.php?username=a&password=b&type=m3u_plus');
    await page.locator('#epg0').fill('lists.example/epg.xml');
    await page.getByRole('button', { name: AR['field.epgAdd'] as string }).click();
    await page.locator('#epg1').fill('https://second.example/guide.xml');
    await page.locator('#name').fill('غرفة الجلوس');
    await shot(page, 'phone-form-ar');
    await page.getByTestId('send').click();

    await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'sent');
    await expect(page.getByTestId('progress')).toHaveText(AR['progress.sentWaiting'] as string);
    expect(await set.receive()).toEqual({
      v: 1,
      source: { type: 'm3u', url: 'https://lists.example/get.php?username=a&password=b&type=m3u_plus' },
      name: 'غرفة الجلوس',
      epg: ['http://lists.example/epg.xml', 'https://second.example/guide.xml'],
    });
    await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'received');
    await shot(page, 'phone-progress-ar');

    await set.report('auth_failed');
    await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'auth_failed');
    await expect(page.getByTestId('result')).toHaveText(AR['done.auth_failed'] as string);
    // A failure's chip in the danger colour (RELAY step 89g1).
    expect(await resultColour(page)).toBe(await colourOf(page, '--color-danger'));
    await shot(page, 'phone-done-failed-ar');

    // "Fix and send again": a new code, the values kept.
    await page.getByRole('button', { name: AR['done.fix'] as string }).click();
    const again = await tv();
    await page.locator('#code').fill(again.code);
    await page.locator('#code').press('Enter');
    await expect(page.locator('#playlist')).toHaveValue('HTTPS://Lists.Example/get.php?username=a&password=b&type=m3u_plus');
    await expect(page.locator('#name')).toHaveValue('غرفة الجلوس');
  });

  test('the TV statuses in Arabic', async ({ page, tv }) => {
    for (const status of ['ok', 'blocked', 'declined'] as const) {
      const set = await tv();
      await openQr(page, set);
      await page.locator('input[name="source-type"][value="m3u"]').check();
      await page.locator('#playlist').fill('https://lists.example/a.m3u');
      await page.getByTestId('send').click();
      await set.receive();
      await set.report(status);
      await expect(page.getByTestId('result')).toHaveAttribute('data-status', status);
      await expect(page.getByTestId('result')).toHaveText(AR[`done.${status}`] as string);
      if (status === 'ok') await shot(page, 'phone-done-ar');
    }
  });
});

/** No text out of its box, no tap target under 48 px and no sideways scroll on the whole page at a Pixel 7's width and a 320 px phone's, with a shot of each. */
async function pageFits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, '[data-testid=phone]');
    if (list.length > 0) found[`${name}-${width}`] = list;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

for (const [lang, locale] of [
  ['fr', 'fr-CA'],
  ['es', 'es-US'],
] as const) {
  test.describe(`in ${lang === 'fr' ? 'French' : 'Spanish'} (RELAY step 84e2)`, () => {
    test.use({ locale });

    test('a typed code, a problem on the form, the progress and the success screen, each fitting at 412 and 320', async ({ page, tv }) => {
      const set = await tv();
      await page.goto('/p');
      await expect(phone(page)).toHaveAttribute('data-view', 'code');
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page).toHaveTitle(t(lang, 'meta.title'));
      await expect(page.locator('h1')).toHaveText(t(lang, 'code.title'));
      await expect(page.getByTestId('lang').locator('button')).toHaveText(otherLangs(lang).map((other) => LANG_NAMES[other]));
      await expect(page.getByTestId('lang')).toHaveAttribute('aria-label', t(lang, 'lang.switch'));
      await pageFits(page, `phone-code-${lang}`);

      await page.locator('#code').fill(set.code);
      await page.locator('#code').press('Enter');
      await expect(phone(page)).toHaveAttribute('data-view', 'form');
      await expect(page.locator('h1')).toHaveText(t(lang, 'form.title'));
      await page.locator('#server').fill('provider.example');
      await page.locator('#username').fill('someone');
      await page.getByTestId('send').click();
      // The password is missing: the problem shows in the page's language, on the field.
      await expect(page.locator('#password-problem')).toHaveText(t(lang, 'field.required'));
      await pageFits(page, `phone-problems-${lang}`);

      await page.locator('#password').fill('secret');
      await page.getByTestId('send').click();
      await expect(page.getByTestId('progress')).toHaveText(t(lang, 'progress.sentWaiting'));
      await pageFits(page, `phone-progress-${lang}`);
      await set.receive();
      await set.report('ok', 'tizen');
      await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'ok');
      await expect(page.getByTestId('result')).toHaveText(t(lang, 'done.ok'));
      await pageFits(page, `phone-done-${lang}`);
    });
  });
}

test('every TV status of an add, in English', async ({ page, tv }) => {
  for (const status of PAIR_STATUSES.filter((one) => pairStatusFits('add', one))) {
    const set = await tv();
    await openQr(page, set);
    await page.locator('input[name="source-type"][value="m3u"]').check();
    await page.locator('#playlist').fill('https://lists.example/a.m3u');
    await page.getByTestId('send').click();
    await set.receive();
    await set.report(status, 'tizen');
    await expect(page.getByTestId('result')).toHaveAttribute('data-status', status);
    await expect(page.getByTestId('result')).toHaveText(EN[`done.${status}`]);
    await expect(page.locator('h1')).toHaveText(status === 'ok' ? EN['done.okTitle'] : status === 'declined' ? EN['done.declinedTitle'] : EN['done.failedTitle']);
    // Share and rate (step 83b) only when it worked, though the TV named its store each time.
    await expect(page.getByTestId('growth')).toHaveCount(status === 'ok' ? 1 : 0);
    await expect(page.getByTestId('rate')).toHaveCount(status === 'ok' ? 1 : 0);
    // "Use this phone as the remote" (step 96x): only when it worked, above "Add another source" and share.
    await expect(page.getByTestId('done-remote')).toHaveCount(status === 'ok' ? 1 : 0);
    if (status === 'ok') {
      await expect(page.getByTestId('done-remote')).toHaveText(EN['done.remoteTitle'] + EN['done.remoteHow'] + EN['done.helper']);
      const top = async (locator: Locator): Promise<number> => (await locator.boundingBox())!.y;
      const at = [await top(page.getByTestId('result')), await top(page.getByTestId('done-remote')), await top(phone(page).getByRole('button', { name: EN['done.another'] })), await top(page.getByTestId('share'))];
      expect([...at].sort((a, b) => a - b)).toEqual(at);
    }
  }
});

test.describe('the PIN’s login check (RELAY step 38c4)', () => {
  test('the QR link: the login alone, sealed for the TV, then the match', async ({ page, tv, requests }) => {
    const set = await tv('check');
    await openQr(page, set);
    await expect(phone(page)).toHaveAttribute('data-view', 'form');
    // The purpose came with the fragment: the server wasn't asked for the key.
    expect(requests.some((url) => new URL(url).pathname === `/v1/pair/${set.code}`)).toBe(false);
    await expect(page.locator('section[data-purpose]')).toHaveAttribute('data-purpose', 'check');
    await expect(page.locator('h1')).toHaveText(EN['check.title']);
    await expect(page.getByText(EN['check.body'])).toBeVisible();
    // The login, the link and (step 96e) the file again: no guide links, no name.
    await expect(page.locator('input[name="source-type"]')).toHaveCount(3);
    await expect(page.locator('input[name="source-type"][value="file"]')).toHaveCount(1);
    await expect(page.getByTestId('epg')).toHaveCount(0);
    await expect(page.locator('#name')).toHaveCount(0);

    await page.locator('#server').fill('panel.example:8080');
    await page.locator('#username').fill(' user1 ');
    await page.locator('#password').fill('secret');
    await shot(page, 'phone-check-form-en');
    await page.getByTestId('send').click();
    await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'sent');
    expect(await set.receive()).toEqual({ v: 1, source: { type: 'xtream', server: 'http://panel.example:8080', username: 'user1', password: 'secret' } });
    await expect(page.getByTestId('progress')).toHaveText(EN['progress.receivedLogin']);

    await set.report('match', 'tizen');
    await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'match');
    await expect(page.getByTestId('result')).toHaveText(EN['done.match']);
    await expect(page.locator('h1')).toHaveText(EN['done.matchTitle']);
    // The TV takes it from here: nothing to press, not even share or rate (step 83b: a check is no new source).
    await expect(phone(page).getByRole('button', { name: EN['done.fix'] })).toHaveCount(0);
    await expect(phone(page).getByRole('button', { name: EN['done.another'] })).toHaveCount(0);
    await expect(page.getByTestId('growth')).toHaveCount(0);
    await shot(page, 'phone-check-match-en');
  });

  test.describe('in Arabic', () => {
    test.use({ locale: 'ar-SA' });

    test('a typed code: the link, no match, then fixed with a new code', async ({ page, tv }) => {
      const set = await tv('check');
      await page.goto('/p');
      await page.locator('#code').fill(set.code);
      await page.locator('#code').press('Enter');
      await expect(phone(page)).toHaveAttribute('data-view', 'form');
      // The typed path's purpose is the server's.
      await expect(page.locator('h1')).toHaveText(AR['check.title'] as string);
      await expect(page.locator('input[name="source-type"]')).toHaveCount(3);
      await page.locator('input[name="source-type"][value="m3u"]').check();
      await page.locator('#playlist').fill('lists.example/get.php?username=a&password=b');
      await shot(page, 'phone-check-form-ar');
      await page.getByTestId('send').click();
      expect(await set.receive()).toEqual({ v: 1, source: { type: 'm3u', url: 'http://lists.example/get.php?username=a&password=b' } });
      await expect(page.getByTestId('progress')).toHaveText(AR['progress.receivedLogin'] as string);

      await set.report('no_match');
      await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'no_match');
      await expect(page.getByTestId('result')).toHaveText(AR['done.no_match'] as string);
      await expect(page.locator('h1')).toHaveText(AR['done.noMatchTitle'] as string);
      await shot(page, 'phone-check-no-match-ar');

      // "Fix and send again": the link kept for the next code.
      await page.getByRole('button', { name: AR['done.fix'] as string }).click();
      const again = await tv('check');
      await page.locator('#code').fill(again.code);
      await page.locator('#code').press('Enter');
      await expect(page.locator('#playlist')).toHaveValue('lists.example/get.php?username=a&password=b');
    });
  });
});

test('codes that don’t work: malformed, unknown, used, ended while the form was filled', async ({ page, tv, request, address }) => {
  await page.goto('/p');
  const code = page.locator('#code');
  const error = alert(page);

  await code.fill('ABC');
  await code.press('Enter');
  await expect(error).toHaveAttribute('data-error', 'format');
  expect(plain((await error.textContent()) ?? '')).toBe(plain(EN['code.format'].replace('{example}', '7K3M Q9XD')));

  await code.fill('ZZZZ ZZZZ');
  await code.press('Enter');
  await expect(error).toHaveAttribute('data-error', 'unknown');
  await expect(error).toHaveText(EN['code.unknown']);

  // A code whose payload was sent: the QR link shows its progress, not the form.
  const used = await tv();
  await openQr(page, used);
  await page.locator('input[name="source-type"][value="m3u"]').check();
  await page.locator('#playlist').fill('https://lists.example/a.m3u');
  await page.getByTestId('send').click();
  await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'sent');
  await openQr(page, used);
  await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'sent');

  // The code ends while the form is filled: a new code sends the same values.
  const first = await tv();
  await openQr(page, first);
  await page.locator('#server').fill('provider.example:8000');
  await page.locator('#username').fill('kept');
  await page.locator('#password').fill('kept-too');
  await endCode(first.code);
  await page.getByTestId('send').click();
  await expect(phone(page)).toHaveAttribute('data-view', 'code');
  await expect(error).toHaveAttribute('data-error', 'ended');
  await expect(error).toHaveText(EN['code.ended']);
  const second = await tv();
  await code.fill(second.code);
  await code.press('Enter');
  await expect(page.locator('#username')).toHaveValue('kept');
  await page.getByTestId('send').click();
  expect(await second.receive()).toEqual({ v: 1, source: { type: 'xtream', server: 'http://provider.example:8000', username: 'kept', password: 'kept-too' } });

  // A QR link to an ended code.
  const ended = await tv();
  await endCode(ended.code);
  await openQr(page, ended);
  await expect(error).toHaveAttribute('data-error', 'ended');

  // Too many guesses from this address: the page says how long to wait.
  for (let i = 0; i < 30; i++) {
    const answer = await request.get('/v1/pair/ZZZZZZZZ', { headers: { 'x-forwarded-for': address } });
    if (answer.status() === 429) break;
  }
  await code.fill('ZZZZ ZZZZ');
  await code.press('Enter');
  await expect(error).toHaveAttribute('data-error', 'limited');
  await expect(error).toHaveText(/Try again in (10|9) minutes\./);
});

test('the language toggle keeps what was typed', async ({ page, tv }) => {
  const set = await tv();
  await page.goto(set.qrPath);
  await page.locator('#server').fill('provider.example');
  await page.locator('#username').fill('someone');
  // The other three languages, each a button in its own name.
  await expect(page.getByTestId('lang').locator('button')).toHaveText(otherLangs('en').map((other) => LANG_NAMES[other]));
  await expect(page.getByTestId('lang')).toHaveAttribute('role', 'group');
  await expect(page.getByTestId('lang')).toHaveAttribute('aria-label', EN['lang.switch']);
  await expect(page.getByTestId('lang-ar')).toHaveAttribute('lang', 'ar');
  await page.getByTestId('lang-ar').click();
  await expect(phone(page)).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page).toHaveTitle(AR['meta.title'] as string);
  expect(new URL(page.url()).searchParams.get('lang')).toBe('ar');
  await expect(page.locator('h1')).toHaveText(AR['form.title'] as string);
  await expect(page.locator('#server')).toHaveValue('provider.example');
  await expect(page.locator('#username')).toHaveValue('someone');
  await page.getByTestId('send').click();
  // The password is missing: the problem shows in Arabic, on the field.
  await expect(page.locator('#password-problem')).toHaveText(AR['field.required'] as string);
  await expect(page.locator('#password')).toBeFocused();
  await shot(page, 'phone-problems-ar');
  await expect(page.getByTestId('lang').locator('button')).toHaveText(otherLangs('ar').map((other) => LANG_NAMES[other]));
  // French: the problem follows, the values stay, the page reads left to right again.
  await page.getByTestId('lang-fr').click();
  await expect(page.locator('#password-problem')).toHaveText(t('fr', 'field.required'));
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(phone(page)).toHaveAttribute('dir', 'ltr');
  expect(new URL(page.url()).searchParams.get('lang')).toBe('fr');
  await expect(page.locator('#server')).toHaveValue('provider.example');
  await page.getByTestId('lang-en').click();
  await expect(page.locator('#password-problem')).toHaveText(EN['field.required']);
  await expect(phone(page)).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

  // Another TV's QR link opened in this tab: only the fragment changes, and the page starts again.
  const next = await tv();
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, next.qrPath.slice(next.qrPath.indexOf('#')));
  await expect(page.getByTestId('form-code')).toContainText(`${next.code.slice(0, 4)} ${next.code.slice(4)}`);
  await expect(page.locator('#server')).toHaveValue('');
  expect(new URL(page.url()).hash).toBe('');
});

/** A token's colour as the page computes it (`rgb(…)`), read through a probe, so a check compares like with like. */
async function colourOf(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, token);
}

/** The result line's colour: a good outcome's chip in the success colour, a failed one's in the danger colour. */
async function resultColour(page: Page): Promise<string> {
  return page.getByTestId('result').evaluate((element) => getComputedStyle(element).color);
}

test('the frame in the new look on /p and /r: the mark and the name, the languages as pills on its line, the note with no side border (RELAY step 89g1)', async ({ page, tv }) => {
  const set = await tv();
  const pages = [
    { path: set.qrPath, root: 'phone', ready: page.locator('#server') },
    { path: '/r?lang=en', root: 'remote', ready: page.getByTestId('code') },
  ];
  for (const { path, root, ready } of pages) {
    await page.goto(path);
    await expect(ready).toBeVisible();
    for (const lang of ['en', 'ar'] as const) {
      if (lang === 'ar') await page.getByTestId('lang-ar').click();
      await expect(page.getByTestId(root)).toHaveAttribute('lang', lang);
      await page.evaluate(() => document.fonts.ready);
      const frame = await page.getByTestId(root).evaluate((element) => {
        const middle = (box: DOMRect | undefined): number => (box === undefined ? NaN : box.top + box.height / 2);
        const brand = element.querySelector('.phone__brand');
        const note = element.querySelector('.phone__private');
        const style = note === null ? null : getComputedStyle(note);
        const title = element.querySelector('h1.phone__title');
        return {
          root: element.className,
          // A TV's or a source's name can be one long word (step 89h).
          titleWrap: title === null ? null : getComputedStyle(title).overflowWrap,
          mark: brand?.querySelector('svg.site-mark')?.getAttribute('aria-hidden') ?? null,
          name: brand?.querySelector('[translate="no"]')?.textContent ?? null,
          brand: middle(brand?.getBoundingClientRect()),
          pills: [...element.querySelectorAll('[data-testid="lang"] > button')].map((pill) => ({ name: pill.className, height: pill.getBoundingClientRect().height, middle: middle(pill.getBoundingClientRect()) })),
          note: style === null ? null : { start: style.borderInlineStartWidth, align: style.textAlign },
        };
      });
      const where = `${path} ${lang}`;
      expect(frame.root, where).toBe('site phone');
      expect(frame.titleWrap, where).toBe('anywhere');
      expect(frame.mark, where).toBe('true');
      expect(frame.name, where).toBe(t(lang, 'app.name'));
      expect(frame.pills.map((pill) => pill.name), where).toEqual(['site-lang phone__lang', 'site-lang phone__lang', 'site-lang phone__lang']);
      for (const pill of frame.pills) {
        expect(pill.height, where).toBeGreaterThanOrEqual(47.5);
        // At 412 px the three share the brand's line.
        expect(Math.abs(pill.middle - frame.brand), where).toBeLessThan(2);
      }
      expect(frame.note, where).toEqual({ start: '0px', align: 'center' });
    }
  }
});

test('the server renders the language before any script runs', async ({ request, address }) => {
  const html = async (path: string, acceptLanguage: string): Promise<string> => {
    const answer = await request.get(path, { headers: { 'accept-language': acceptLanguage, 'x-forwarded-for': address } });
    expect(answer.status()).toBe(200);
    return answer.text();
  };
  const arabic = await html('/p', 'ar-SA,ar;q=0.9,en;q=0.8');
  expect(arabic).toContain('<html lang="ar" dir="rtl"');
  // `site` beside `phone` since the new look (RELAY step 89g1): base.css acts only inside `.site`.
  expect(arabic).toContain('<div class="site phone" lang="ar" dir="rtl" data-testid="phone" data-view="starting">');
  expect(arabic).toContain(`<title>${AR['meta.title'] as string}</title>`);
  expect(arabic).toContain('<meta name="robots" content="noindex, nofollow"/>');

  // `?lang` wins for the page; the document follows once the page runs.
  const asked = await html('/p?lang=ar', 'en-US,en;q=0.9');
  expect(asked).toContain('<html lang="en" dir="ltr"');
  expect(asked).toContain('<div class="site phone" lang="ar" dir="rtl"');
  expect(asked).toContain(`<title>${AR['meta.title'] as string}</title>`);

  const english = await html('/p?lang=en', 'ar');
  expect(english).toContain('<div class="site phone" lang="en" dir="ltr"');
  expect(english).toContain(`<title>${EN['meta.title']}</title>`);
  // A language the site doesn't have is passed over for one it has (French and Spanish since step 84e2), else English.
  expect(await html('/p', 'de-DE,fr;q=0.5')).toContain('<div class="site phone" lang="fr" dir="ltr"');
  expect(await html('/p', 'de-DE,es;q=0.5')).toContain('<div class="site phone" lang="es" dir="ltr"');
  expect(await html('/p', 'de-DE')).toContain('<div class="site phone" lang="en" dir="ltr"');
});

test.describe('the link to a Lablo code (RELAY step 73b2a)', () => {
  /** A Lablo code as a TV makes one. */
  const LABLO = '7ABCDEFGHJKMNPQRSTVWXYZ012';

  for (const lang of LANGS) {
    test(`${lang}: the QR link first asks whether this person’s TV shows the code; "No" says why, and asks for nothing (step 98e1)`, async ({ page, tv, requests }) => {
      const set = await tv('link');
      await page.goto(set.qrPath.replace('/p#', `/p?lang=${lang}#`));
      await expect(phone(page)).toHaveAttribute('data-view', 'confirm');
      await expect(page.locator('h1')).toHaveText(t(lang, 'mine.title'));
      await expect(page.locator('h1')).toBeFocused();
      // The code as the TV shows it, read left to right in Arabic too.
      await expect(page.getByTestId('confirm-code')).toHaveText(`${set.code.slice(0, 4)} ${set.code.slice(4)}`);
      await expect(page.getByTestId('confirm-code')).toHaveCSS('direction', 'ltr');
      await expect(page.getByText(t(lang, 'mine.body'))).toBeVisible();
      await expect(page.getByTestId('confirm-yes')).toHaveText(t(lang, 'mine.yes'));
      await expect(page.getByTestId('confirm-no')).toHaveText(t(lang, 'mine.no'));
      await expect(phone(page).locator('input')).toHaveCount(0);
      await pageFits(page, `phone-link-mine-${lang}`);

      await page.getByTestId('confirm-no').click();
      await expect(page.getByTestId('confirm')).toHaveAttribute('data-answer', 'no');
      await expect(page.locator('h1')).toHaveText(t(lang, 'mine.stopTitle'));
      await expect(page.locator('h1')).toBeFocused();
      await expect(page.getByText(t(lang, 'mine.stop'))).toBeVisible();
      await expect(phone(page).locator('input')).toHaveCount(0);
      await expect(page.getByTestId('confirm-yes')).toHaveCount(0);
      await pageFits(page, `phone-link-not-mine-${lang}`);
      // Nothing went to the server but the look at the code's progress.
      expect(requests.map((url) => new URL(url).pathname).filter((path) => path.startsWith('/v1/'))).toEqual([`/v1/pair/${set.code}/status`]);

      // The only way on is another code, typed from a TV.
      await page.getByTestId('confirm-other').click();
      await expect(phone(page)).toHaveAttribute('data-view', 'code');
      await expect(page.locator('#code')).toHaveValue('');
    });
  }

  test('the QR link: the Lablo code alone, sealed for the TV, then the join', async ({ page, tv, requests }) => {
    const set = await tv('link');
    await openQr(page, set);
    await expect(phone(page)).toHaveAttribute('data-view', 'confirm');
    await page.getByTestId('confirm-yes').click();
    await expect(phone(page)).toHaveAttribute('data-view', 'form');
    await expect(page.locator('h1')).toBeFocused();
    await expect(page.getByTestId('form-mine')).toHaveText(EN['form.mine']);
    expect(requests.some((url) => new URL(url).pathname === `/v1/pair/${set.code}`)).toBe(false);
    await expect(page.locator('section[data-purpose]')).toHaveAttribute('data-purpose', 'link');
    await expect(page.locator('h1')).toHaveText(EN['link.title']);
    await expect(page.getByText(EN['link.body'])).toBeVisible();
    // The code alone: no source type, no login, no guide links, no name.
    await expect(page.locator('input[name="source-type"]')).toHaveCount(0);
    await expect(page.locator('#server')).toHaveCount(0);
    await expect(page.getByTestId('epg')).toHaveCount(0);
    await expect(page.locator('#name')).toHaveCount(0);
    await expect(page.locator('#lablo')).toHaveAttribute('dir', 'ltr');

    // Nothing typed, then a code too short: the field says so, nothing is sent.
    await page.getByTestId('send').click();
    await expect(page.locator('[data-field="lablo"] .phone__problem')).toHaveText(EN['field.required']);
    await page.locator('#lablo').fill('7abc defg');
    await expect(page.locator('[data-field="lablo"] .phone__problem')).toContainText('A Lablo code has');
    await expect(page.locator('[data-field="lablo"] .phone__problem')).toContainText('26');
    await page.locator('#lablo').fill('7abc-defg hjkm npqr stvw xyzo 12');
    await shot(page, 'phone-link-form-en');
    await page.getByTestId('send').click();
    await expect(page.getByTestId('progress')).toHaveAttribute('data-state', 'sent');
    expect(await set.receiveLink()).toBe(LABLO);
    await expect(page.getByTestId('progress')).toHaveText(EN['progress.receivedLink']);

    await set.report('joined', 'tizen');
    await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'joined');
    await expect(page.getByTestId('result')).toHaveText(EN['done.joined']);
    await expect(page.locator('h1')).toHaveText(EN['done.joinedTitle']);
    // The TV takes it from here: nothing to press, and no new code needed.
    await expect(page.getByTestId('result')).toHaveClass('phone__result');
    // A good outcome's chip in the success colour (RELAY step 89g1).
    expect(await resultColour(page)).toBe(await colourOf(page, '--color-success'));
    await expect(page.getByText(EN['done.newCode'])).toHaveCount(0);
    await expect(phone(page).getByRole('button', { name: EN['done.fix'] })).toHaveCount(0);
    await expect(phone(page).getByRole('button', { name: EN['done.another'] })).toHaveCount(0);
    // Joined, the source may be days old: no "Use this phone as the remote" (step 96x).
    await expect(page.getByTestId('done-remote')).toHaveCount(0);
    // A TV on the code: share and rate (step 83b), the Samsung TV's store.
    await expect(page.getByTestId('share')).toHaveText(EN['done.share']);
    await expect(page.getByTestId('rate')).toHaveAttribute('href', E2E_STORE_ENV.LABLO_STORE_TIZEN);
    await shot(page, 'phone-link-joined-en');
  });

  test.describe('in Arabic', () => {
    test.use({ locale: 'ar-SA' });

    test('a typed code: the link, a code no TVs use, then fixed with a new code', async ({ page, tv }) => {
      const set = await tv('link');
      await page.goto('/p');
      await page.locator('#code').fill(set.code);
      await page.locator('#code').press('Enter');
      await expect(phone(page)).toHaveAttribute('data-view', 'form');
      // The typed path's purpose is the server's; a typed code gets the line, not the question.
      await expect(page.locator('h1')).toHaveText(AR['link.title'] as string);
      await expect(page.getByTestId('form-mine')).toHaveText(AR['form.mine'] as string);
      await page.locator('#lablo').fill(LABLO);
      await shot(page, 'phone-link-form-ar');
      await page.getByTestId('send').click();
      expect(await set.receiveLink()).toBe(LABLO);
      await expect(page.getByTestId('progress')).toHaveText(AR['progress.receivedLink'] as string);
      await set.report('unknown_code');
      await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'unknown_code');
      await expect(page.getByTestId('result')).toHaveText(AR['done.unknown_code'] as string);
      await expect(page.locator('h1')).toHaveText(AR['done.failedTitle'] as string);
      await shot(page, 'phone-link-unknown-ar');
      // "Fix and send again": a new code from the TV, the typed Lablo code kept.
      await page.getByRole('button', { name: AR['done.fix'] as string }).click();
      await expect(phone(page)).toHaveAttribute('data-view', 'code');
      const again = await tv('link');
      await page.locator('#code').fill(again.code);
      await page.locator('#code').press('Enter');
      await expect(page.locator('#lablo')).toHaveValue(LABLO);
    });
  });
});

test.describe('share and rate on the success screen (RELAY step 83b)', () => {
  /** What the stand-in share sheet and clipboard were given, in order. */
  type Given = { share: { title: string; text: string; url: string } } | { copy: string };

  /**
   * The browser's share sheet and clipboard as a test sets them (a desktop Chromium has a sheet on
   * Windows and none on Linux, so each test says): each records what it was given on
   * `window.__given`. Never the real ones: a real sheet would wait for a person.
   */
  async function browser(page: Page, parts: { readonly share: 'works' | 'refuses' | 'none'; readonly clipboard: 'works' | 'none' }): Promise<void> {
    await page.addInitScript((set) => {
      const given: unknown[] = [];
      (window as unknown as { __given: unknown[] }).__given = given;
      const proto = Navigator.prototype as unknown as Record<string, unknown>;
      if (set.share === 'none') delete proto.share;
      else {
        Object.defineProperty(Navigator.prototype, 'share', {
          configurable: true,
          value: (data: unknown) => {
            given.push({ share: data });
            return set.share === 'works' ? Promise.resolve() : Promise.reject(new DOMException('No user activation', 'NotAllowedError'));
          },
        });
      }
      const clipboard = { writeText: (text: string) => (given.push({ copy: text }), Promise.resolve()) };
      Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => (set.clipboard === 'works' ? clipboard : undefined) });
    }, parts);
  }

  const given = (page: Page): Promise<Given[]> => page.evaluate(() => (window as unknown as { __given: Given[] }).__given);

  /** An add from the TV's QR link that worked, reported by `platform`'s TV (none: a TV before 1.1), in the browser's language. */
  async function added(page: Page, set: Tv, platform?: Platform): Promise<void> {
    await openQr(page, set);
    await page.locator('input[name="source-type"][value="m3u"]').check();
    await page.locator('#playlist').fill('https://lists.example/a.m3u');
    await page.getByTestId('send').click();
    await set.receive();
    await set.report('ok', platform);
    await expect(page.getByTestId('result')).toHaveAttribute('data-status', 'ok');
  }

  /** No text out of its box, the rate link 48 px or more and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
  async function fits(page: Page, name: string): Promise<void> {
    const size = page.viewportSize()!;
    const found: Record<string, unknown> = {};
    for (const width of [412, 320]) {
      await page.setViewportSize({ width, height: size.height });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const list = await misfits(page, '[data-testid=growth]');
      if (list.length > 0) found[`${name}-${width}`] = list;
      const rate = (await page.getByTestId('rate').count()) === 0 ? null : await page.getByTestId('rate').boundingBox();
      if (rate !== null && rate.height < 47.5) found[`${name}-${width}-rate`] = rate.height;
      // Its words in the middle of it, as a button's are (step 96x): it is a link.
      if (rate !== null) {
        const off = await page.getByTestId('rate').evaluate((el) => {
          const words = document.createRange();
          words.selectNodeContents(el);
          const [inner, outer] = [words.getBoundingClientRect(), el.getBoundingClientRect()];
          return Math.max(Math.abs((inner.top + inner.bottom - outer.top - outer.bottom) / 2), Math.abs((inner.left + inner.right - outer.left - outer.right) / 2));
        });
        if (off > 2) found[`${name}-${width}-rate-off`] = off;
      }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 0) found[`${name}-${width}-scroll`] = wide;
      await shot(page, `${name}-${width}`);
    }
    await page.setViewportSize(size);
    expect(found).toEqual({});
  }

  test("a Samsung TV's add: the share sheet takes the landing page, rate opens Samsung's store", async ({ page, tv }) => {
    await browser(page, { share: 'works', clipboard: 'works' });
    await added(page, await tv(), 'tizen');
    const origin = new URL(page.url()).origin;
    await expect(page.getByTestId('share')).toHaveText(EN['done.share']);
    const rate = page.getByTestId('rate');
    await expect(rate).toHaveText(EN['done.rate']);
    await expect(rate).toHaveAttribute('href', E2E_STORE_ENV.LABLO_STORE_TIZEN);
    await expect(rate).toHaveAttribute('target', '_blank');
    await expect(rate).toHaveAttribute('rel', 'noopener noreferrer');
    await fits(page, 'phone-done-share-en');

    await page.getByTestId('share').click();
    await expect.poll(() => given(page)).toStrictEqual([{ share: { title: EN['app.name'], text: EN['home.tagline'], url: `${origin}/?lang=en` } }]);
    // The sheet was the answer: no note, no link to copy.
    await expect(page.getByTestId('share-note')).toHaveText('');
    await expect(page.getByTestId('share-link')).toHaveCount(0);
  });

  test.describe('in Arabic', () => {
    test.use({ locale: 'ar-SA' });

    test("an LG TV's add: the sheet refuses, the link is copied; LG has no store page yet, so no rate", async ({ page, tv }) => {
      await browser(page, { share: 'refuses', clipboard: 'works' });
      await added(page, await tv(), 'webos');
      await expect(phone(page)).toHaveAttribute('dir', 'rtl');
      const origin = new URL(page.url()).origin;
      await expect(page.getByTestId('share')).toHaveText(AR['done.share'] as string);
      await expect(page.getByTestId('rate')).toHaveCount(0);

      // The note is a live region from the start, so a screen reader says it when it fills.
      await expect(page.getByTestId('share-note')).toHaveAttribute('role', 'status');
      await page.getByTestId('share').click();
      await expect(page.getByTestId('share-note')).toHaveText(AR['done.copied'] as string);
      const url = `${origin}/?lang=ar`;
      expect(await given(page)).toStrictEqual([{ share: { title: AR['app.name'], text: AR['home.tagline'], url } }, { copy: url }]);
      await expect(page.getByTestId('share-link')).toHaveCount(0);
      await fits(page, 'phone-done-copied-ar');
    });

    test("a Samsung TV's add with no sheet and no clipboard: the link to copy, and rate", async ({ page, tv }) => {
      await browser(page, { share: 'none', clipboard: 'none' });
      await added(page, await tv(), 'tizen');
      await expect(page.getByTestId('rate')).toHaveText(AR['done.rate'] as string);
      await expect(page.getByTestId('rate')).toHaveAttribute('href', E2E_STORE_ENV.LABLO_STORE_TIZEN);
      await page.getByTestId('share').click();
      await expect(page.getByLabel(AR['done.shareLink'] as string)).toHaveValue(`${new URL(page.url()).origin}/?lang=ar`);
      // The address reads left to right inside the Arabic page.
      await expect(page.getByTestId('share-link')).toHaveAttribute('dir', 'ltr');
      await fits(page, 'phone-done-link-ar');
    });
  });

  test('no share sheet and no clipboard: the link shows, selected, to copy by hand', async ({ page, tv }) => {
    await browser(page, { share: 'none', clipboard: 'none' });
    await added(page, await tv(), 'tizen');
    const url = `${new URL(page.url()).origin}/?lang=en`;
    await page.getByTestId('share').click();
    const link = page.getByTestId('share-link');
    await expect(link).toHaveValue(url);
    await expect(link).toBeFocused();
    await expect(link).toHaveAttribute('readonly', '');
    await expect(page.getByLabel(EN['done.shareLink'])).toHaveValue(url);
    expect(await link.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0))).toBe(url);
    await expect(page.getByTestId('share-note')).toHaveText('');
    expect(await given(page)).toStrictEqual([]);
    await fits(page, 'phone-done-link-en');
  });

  test('a TV that names no platform: share, and no rate', async ({ page, tv }) => {
    await browser(page, { share: 'none', clipboard: 'works' });
    await added(page, await tv());
    await expect(page.getByTestId('share')).toBeVisible();
    await expect(page.getByTestId('rate')).toHaveCount(0);
    await page.getByTestId('share').click();
    await expect(page.getByTestId('share-note')).toHaveText(EN['done.copied']);
    expect(await given(page)).toStrictEqual([{ copy: `${new URL(page.url()).origin}/?lang=en` }]);
  });
});
