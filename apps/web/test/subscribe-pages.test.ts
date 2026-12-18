import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMAIL_CONFIRM_HOURS, LEGAL_CONTACT } from '@lablo/protocol/legal';
import { HomePage } from '../src/home/HomePage';
import { EMAIL_INPUT_MAX, SubscribeForm } from '../src/home/SubscribeForm';
import type { Fetcher } from '../src/phone/api';
import { createSubscribeApi } from '../src/phone/api';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';
import * as server from '../src/server/subscribe';
import { CONFIRM_TOKEN, STOP_TOKEN, SUBSCRIBE_ACTIONS, firstPressView, pressShown, tokenFits } from '../src/subscribe/flow';
import type { SubscribeAction } from '../src/subscribe/flow';
import { ACTION_WORDS, SubscribePage } from '../src/subscribe/SubscribePage';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * The email updates' pages (RELAY step 83c2): the tokens' shapes the pages share with the server,
 * the requests and how each answer reads, and the form and the two link pages drawn to markup
 * (no DOM here). `e2e/subscribe.spec.ts` runs the whole flow on `next start`.
 */

const CONFIRM = 'A'.repeat(21) + '-_' + 'z09'.repeat(6) + 'Q2';
const STOP = `s${'0123456789abcdef'.repeat(2)}.${'b'.repeat(42)}_`;

describe('the tokens', () => {
  it('have the server’s own shapes: the server takes them from the page’s module', () => {
    expect(server.CONFIRM_TOKEN).toBe(CONFIRM_TOKEN);
    expect(server.STOP_TOKEN).toBe(STOP_TOKEN);
    expect(CONFIRM).toHaveLength(43);
    expect(SUBSCRIBE_ACTIONS).toEqual(['confirm', 'stop']);
  });

  it('fit only their own action', () => {
    expect(tokenFits('confirm', CONFIRM)).toBe(true);
    expect(tokenFits('stop', STOP)).toBe(true);
    expect(tokenFits('confirm', STOP)).toBe(false);
    expect(tokenFits('stop', CONFIRM)).toBe(false);
    for (const bad of [null, '', CONFIRM.slice(1), `${CONFIRM}A`, `${CONFIRM.slice(1)}=`, `${CONFIRM.slice(1)}.`, ` ${CONFIRM.slice(1)}`]) {
      expect(tokenFits('confirm', bad), String(bad)).toBe(false);
    }
    for (const bad of [null, '', STOP.slice(1), STOP.replace('s', 'S'), STOP.replace('.', '_'), `${STOP}A`, STOP.replace('0123', 'ABCD'), `x${STOP}`]) {
      expect(tokenFits('stop', bad), String(bad)).toBe(false);
    }
  });

  it('decide a link page’s first view, and when its button shows', () => {
    expect(firstPressView('confirm', CONFIRM)).toBe('ready');
    expect(firstPressView('stop', STOP)).toBe('ready');
    expect(firstPressView('confirm', null)).toBe('dead');
    expect(firstPressView('stop', 'nope')).toBe('dead');
    expect(firstPressView('confirm', STOP)).toBe('dead');
    expect((['ready', 'pressing', 'done', 'dead', 'limited', 'unavailable'] as const).filter(pressShown)).toEqual(['ready', 'pressing', 'limited', 'unavailable']);
  });
});

interface Call {
  readonly path: string;
  readonly init: RequestInit;
}

/** A fetcher that answers `status` with `body` (a string as given), or throws when `status` is null, and keeps each call. */
function answering(status: number | null, body: unknown = {}): { fetcher: Fetcher; calls: Call[] } {
  const calls: Call[] = [];
  const fetcher: Fetcher = (path, init) => {
    calls.push({ path, init });
    if (status === null) return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  };
  return { fetcher, calls };
}

const PRIVATE = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };

describe('the sign-up request', () => {
  it('posts the address and the language as typed, as JSON, to its own origin, privately', async () => {
    const { fetcher, calls } = answering(202);
    expect(await createSubscribeApi(fetcher).signup(' Someone@Example.com ', 'ar')).toBe('sent');
    expect(calls).toEqual([{ path: '/v1/subscribe', init: { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ' Someone@Example.com ', lang: 'ar' }) } }]);
  });

  it.each([
    [202, 'sent'],
    [400, 'invalid'],
    [413, 'invalid'],
    [429, 'limited'],
    [503, 'unavailable'],
    [500, 'unavailable'],
    [200, 'unavailable'],
    [404, 'unavailable'],
    [null, 'unavailable'],
  ] as const)('reads %s as %s', async (status, result) => {
    expect(await createSubscribeApi(answering(status).fetcher).signup('someone@example.com', 'en')).toBe(result);
  });
});

describe('a link page’s press', () => {
  it.each([
    ['confirm', CONFIRM],
    ['stop', STOP],
  ] as const)('%s POSTs its own route with the token, no body, privately', async (action, token) => {
    const { fetcher, calls } = answering(200, { status: action === 'confirm' ? 'confirmed' : 'stopped', lang: 'en' });
    expect(await createSubscribeApi(fetcher).press(action, token)).toBe('done');
    expect(calls).toEqual([{ path: `/v1/subscribe/${action}?t=${token}`, init: { method: 'POST', ...PRIVATE } }]);
  });

  it.each([
    ['confirm', 200, { status: 'confirmed', lang: 'ar' }, 'done'],
    ['confirm', 200, { status: 'stopped' }, 'unavailable'],
    ['confirm', 200, 'not json', 'unavailable'],
    ['confirm', 200, null, 'unavailable'],
    ['stop', 200, { status: 'stopped' }, 'done'],
    ['stop', 200, { status: 'confirmed' }, 'unavailable'],
    ['stop', 404, { error: 'not_found' }, 'dead'],
    ['confirm', 404, { error: 'not_found' }, 'dead'],
    ['confirm', 429, { error: 'rate_limited' }, 'limited'],
    ['stop', 503, { error: 'unavailable' }, 'unavailable'],
    ['stop', 202, {}, 'unavailable'],
    ['stop', 500, { status: 'stopped' }, 'unavailable'],
    ['confirm', null, {}, 'unavailable'],
  ] as const)('%s: %s %j reads as %s', async (action, status, body, result) => {
    const token = action === 'confirm' ? CONFIRM : STOP;
    expect(await createSubscribeApi(answering(status, body).fetcher).press(action, token)).toBe(result);
  });

  it('never puts a token of the wrong shape in a URL', async () => {
    const { fetcher, calls } = answering(200, { status: 'confirmed' });
    const api = createSubscribeApi(fetcher);
    await expect(api.press('confirm', STOP)).rejects.toThrow(new RangeError('not a confirm token'));
    await expect(api.press('stop', `${STOP}&t=x`)).rejects.toThrow(new RangeError('not a stop token'));
    expect(calls).toEqual([]);
  });
});

const byId = (root: El, id: string): El | null => root.querySelector(testId(id));

function drawForm(lang: Lang): El {
  return parse(renderToStaticMarkup(createElement(SubscribeForm, { lang, hours: EMAIL_CONFIRM_HOURS, privacy: `/privacy?lang=${lang}` }))).querySelector(testId('home-subscribe'))!;
}

function drawPage(lang: Lang, action: SubscribeAction, token: string | null): El {
  return parse(renderToStaticMarkup(createElement(SubscribePage, { lang, action, token, hours: EMAIL_CONFIRM_HOURS, contact: LEGAL_CONTACT }))).querySelector(testId('subscribe'))!;
}

describe('the sign-up form', () => {
  // The site's four languages (French and Spanish since step 84e2).
  for (const lang of LANGS) {
    it(`asks for an address in ${lang}, says what is sent and how to stop, and links the privacy policy`, () => {
      const form = drawForm(lang);
      expect(form.querySelector(tag('h2'))!.textContent).toBe(t(lang, 'sub.title'));
      expect(byId(form, 'home-subscribe-form')!.querySelector(tag('label'))!.textContent).toBe(t(lang, 'sub.email'));
      expect(form.querySelector(tag('p'))!.textContent).toBe(t(lang, 'sub.line'));
      const input = byId(form, 'home-subscribe-email')!;
      expect(form.querySelector(tag('label'))!.getAttribute('for')).toBe(input.getAttribute('id'));
      // React writes these names in camel case; HTML reads them in any case.
      expect(input.attrs).toMatchObject({ type: 'email', name: 'email', dir: 'ltr', autoComplete: 'email', inputMode: 'email', maxLength: String(EMAIL_INPUT_MAX), 'aria-describedby': 'home-subscribe-line' });
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(EMAIL_INPUT_MAX).toBe(server.EMAIL_MAX);
      // The button waits for the page's script: no form post before it runs.
      const send = byId(form, 'home-subscribe-send')!;
      expect(send.textContent).toBe(t(lang, 'sub.send'));
      expect(send.getAttribute('type')).toBe('submit');
      expect(send.getAttribute('disabled')).toBe('');
      const note = byId(form, 'home-subscribe-note')!;
      expect(note.getAttribute('role')).toBe('status');
      expect(note.getAttribute('data-note')).toBe('none');
      expect(note.textContent).toBe('');
      expect(byId(form, 'home-subscribe-privacy')!.getAttribute('href')).toBe(`/privacy?lang=${lang}`);
      expect(byId(form, 'home-subscribe-privacy')!.textContent).toBe(t(lang, 'sub.privacy'));
    });
  }

  // Changed on purpose in step 89d: the new page's sections, the form last, after the questions (docs/design/site-redesign.md).
  it('sits at the end of the landing page, after the questions, with the privacy link in the page’s language', () => {
    const root = parse(renderToStaticMarkup(createElement(HomePage, { lang: 'ar', stores: { tizen: null, webos: null, android: null }, prices: false })));
    const ids = root.querySelectorAll((e) => e.tag === 'section').map((e) => e.getAttribute('data-testid'));
    expect(ids).toEqual(['home-hero', 'home-what', 'home-features', 'home-how', 'home-privacy', 'home-questions', 'home-subscribe']);
    expect(byId(root, 'home-subscribe')!.getAttribute('id')).toBe('updates');
    expect(byId(root, 'home-subscribe-privacy')!.getAttribute('href')).toBe('/privacy?lang=ar');
    expect(byId(root, 'home-subscribe')!.querySelector(tag('h2'))!.textContent).toBe(t('ar', 'sub.title'));
  });

  it('says the link’s 48 hours, as the privacy text does', () => {
    for (const lang of LANGS) {
      expect(t(lang, 'sub.sent', { hours: EMAIL_CONFIRM_HOURS }), lang).toContain('48');
      expect(t(lang, 'sub.confirm.dead', { hours: EMAIL_CONFIRM_HOURS }), lang).toContain('48');
    }
  });
});

describe('the link pages', () => {
  for (const lang of LANGS) {
    for (const action of SUBSCRIBE_ACTIONS) {
      it(`/subscribe/${action} in ${lang}: its title, its line and one button that waits for the script; nothing done yet`, () => {
        const page = drawPage(lang, action, action === 'confirm' ? CONFIRM : STOP);
        expect(page.getAttribute('lang')).toBe(lang);
        expect(page.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
        expect(page.getAttribute('data-view')).toBe('ready');
        expect(byId(page, 'subscribe-title')!.textContent).toBe(t(lang, ACTION_WORDS[action].title));
        expect(byId(page, 'subscribe-line')!.textContent).toBe(t(lang, ACTION_WORDS[action].line));
        const press = byId(page, 'subscribe-press')!;
        expect(press.textContent).toBe(t(lang, ACTION_WORDS[action].button));
        expect(press.getAttribute('type')).toBe('button');
        expect(press.getAttribute('disabled')).toBe('');
        expect(page.querySelectorAll(tag('button'))).toHaveLength(1);
        expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
        expect(byId(page, 'subscribe-result')!.textContent).toBe('');
        expect(byId(page, 'subscribe-result')!.getAttribute('role')).toBe('status');
        expect(byId(page, 'subscribe-result')!.getAttribute('class')).toBe('home__note');
        expect(byId(page, 'subscribe-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
        expect(byId(page, 'subscribe-home')!.textContent).toBe(t(lang, 'sub.home'));
      });
    }

    it(`a confirmation link of the wrong shape (or none) says at once in ${lang} that it isn’t valid, with its hours and no button`, () => {
      for (const token of [null, 'short', STOP]) {
        const page = drawPage(lang, 'confirm', token);
        expect(page.getAttribute('data-view')).toBe('dead');
        expect(byId(page, 'subscribe-press')).toBeNull();
        expect(byId(page, 'subscribe-line')).toBeNull();
        expect(byId(page, 'subscribe-result')!.textContent).toBe(t(lang, 'sub.confirm.dead', { hours: EMAIL_CONFIRM_HOURS }));
        expect(byId(page, 'subscribe-result')!.getAttribute('class')).toBe('home__note home__note--warn');
        expect(byId(page, 'subscribe-contact')).toBeNull();
      }
    });

    it(`an unsubscribe link of the wrong shape says in ${lang} to use the latest mail, or write to support`, () => {
      const page = drawPage(lang, 'stop', CONFIRM);
      expect(page.getAttribute('data-view')).toBe('dead');
      expect(byId(page, 'subscribe-press')).toBeNull();
      const contact = byId(page, 'subscribe-contact')!;
      expect(contact.getAttribute('href')).toBe(`mailto:${LEGAL_CONTACT}`);
      expect(contact.getAttribute('dir')).toBe('ltr');
      expect(byId(page, 'subscribe-result')!.textContent).toBe(`${t(lang, 'sub.stop.dead')} ${LEGAL_CONTACT}`);
    });
  }
});
