import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import type { Fetcher } from '../src/phone/api';
import { createBuyerMailApi } from '../src/phone/api';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';
import { BUYER_STOP_TOKEN, buyerStopFits, firstStopView } from '../src/remind/flow';
import { StopPage } from '../src/remind/StopPage';
import { BUYER_STOP } from '../src/server/mail-token';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * A buyer's stop page (decision 16, RELAY step 87a2): the token's shape the page shares with the
 * server, the press's request and how each answer reads, and the page drawn to markup in each
 * language (no DOM here). `e2e/remind.spec.ts` presses it on `next start`.
 */

const TOKEN = `b${'0123456789abcdef'.repeat(2)}.${'b'.repeat(42)}_`;
const SUBSCRIBER_TOKEN = `s${'0123456789abcdef'.repeat(2)}.${'b'.repeat(42)}_`;

describe('the stop token', () => {
  it('has the server’s own shape: the server takes it from the page’s module', () => {
    expect(BUYER_STOP.shape).toBe(BUYER_STOP_TOKEN);
  });

  it('fits a buyer row’s signed id only', () => {
    expect(buyerStopFits(TOKEN)).toBe(true);
    for (const bad of [null, '', SUBSCRIBER_TOKEN, TOKEN.slice(1), TOKEN.replace('b', 'B'), TOKEN.replace('.', '_'), `${TOKEN}A`, TOKEN.replace('0123', 'ABCD'), `x${TOKEN}`, `${TOKEN}&t=x`]) {
      expect(buyerStopFits(bad), String(bad)).toBe(false);
    }
  });

  it('decides the page’s first view: the button, or at once "isn’t valid"', () => {
    expect(firstStopView(TOKEN)).toBe('ready');
    expect(firstStopView(null)).toBe('dead');
    expect(firstStopView(SUBSCRIBER_TOKEN)).toBe('dead');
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

describe('the press', () => {
  it('POSTs /v1/buyer/stop with the token, no body, privately', async () => {
    const { fetcher, calls } = answering(200, { status: 'stopped' });
    expect(await createBuyerMailApi(fetcher).stop(TOKEN)).toBe('done');
    expect(calls).toEqual([{ path: `/v1/buyer/stop?t=${TOKEN}`, init: { method: 'POST', ...PRIVATE } }]);
  });

  it.each([
    [200, { status: 'stopped' }, 'done'],
    [200, { status: 'confirmed' }, 'unavailable'],
    [200, 'not json', 'unavailable'],
    [200, null, 'unavailable'],
    [404, { error: 'not_found' }, 'dead'],
    [429, { error: 'rate_limited' }, 'limited'],
    [503, { error: 'unavailable' }, 'unavailable'],
    [202, {}, 'unavailable'],
    [500, { status: 'stopped' }, 'unavailable'],
    [null, {}, 'unavailable'],
  ] as const)('%s %j reads as %s', async (status, body, result) => {
    expect(await createBuyerMailApi(answering(status, body).fetcher).stop(TOKEN)).toBe(result);
  });

  it('never puts a token of the wrong shape in a URL', async () => {
    const { fetcher, calls } = answering(200, { status: 'stopped' });
    const api = createBuyerMailApi(fetcher);
    await expect(api.stop(SUBSCRIBER_TOKEN)).rejects.toThrow(new RangeError('not a buyer stop token'));
    await expect(api.stop(`${TOKEN}&t=x`)).rejects.toThrow(new RangeError('not a buyer stop token'));
    expect(calls).toEqual([]);
  });
});

const byId = (root: El, id: string): El | null => root.querySelector(testId(id));

function drawPage(lang: Lang, token: string | null): El {
  return parse(renderToStaticMarkup(createElement(StopPage, { lang, token, contact: LEGAL_CONTACT }))).querySelector(testId('remind-stop'))!;
}

describe('the stop page', () => {
  for (const lang of LANGS) {
    it(`/remind/stop in ${lang}: its title, what it deletes, the "Lost your code?" warning and one button that waits for the script; nothing done yet`, () => {
      const page = drawPage(lang, TOKEN);
      expect(page.getAttribute('lang')).toBe(lang);
      expect(page.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
      expect(page.getAttribute('data-view')).toBe('ready');
      expect(byId(page, 'remind-stop-title')!.textContent).toBe(t(lang, 'remind.stop.title'));
      expect(byId(page, 'remind-stop-line')!.textContent).toBe(t(lang, 'remind.stop.line'));
      expect(byId(page, 'remind-stop-lost')!.textContent).toBe(t(lang, 'remind.stop.lost'));
      expect(byId(page, 'remind-stop-lost')!.getAttribute('class')).toBe('home__note home__note--warn');
      const press = byId(page, 'remind-stop-press')!;
      expect(press.textContent).toBe(t(lang, 'remind.stop.button'));
      expect(press.getAttribute('type')).toBe('button');
      expect(press.getAttribute('disabled')).toBe('');
      expect(page.querySelectorAll(tag('button'))).toHaveLength(1);
      expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
      const result = byId(page, 'remind-stop-result')!;
      expect(result.textContent).toBe('');
      expect(result.getAttribute('role')).toBe('status');
      expect(result.getAttribute('class')).toBe('home__note');
      expect(byId(page, 'remind-stop-contact')).toBeNull();
      expect(byId(page, 'remind-stop-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
      expect(byId(page, 'remind-stop-home')!.textContent).toBe(t(lang, 'sub.home'));
    });

    it(`a link of the wrong shape (or none) says at once in ${lang} to use the latest mail, or write to support; no button`, () => {
      for (const token of [null, 'short', SUBSCRIBER_TOKEN]) {
        const page = drawPage(lang, token);
        expect(page.getAttribute('data-view')).toBe('dead');
        expect(byId(page, 'remind-stop-press')).toBeNull();
        expect(byId(page, 'remind-stop-line')).toBeNull();
        expect(byId(page, 'remind-stop-lost')).toBeNull();
        const result = byId(page, 'remind-stop-result')!;
        expect(result.textContent).toBe(`${t(lang, 'remind.stop.dead')} ${LEGAL_CONTACT}`);
        expect(result.getAttribute('class')).toBe('home__note home__note--warn');
        const contact = byId(page, 'remind-stop-contact')!;
        expect(contact.getAttribute('href')).toBe(`mailto:${LEGAL_CONTACT}`);
        expect(contact.getAttribute('dir')).toBe('ltr');
      }
    });
  }

  it('says "email" as each language does for a buyer’s mails (decision 16’s words)', () => {
    expect(t('fr', 'remind.stop.title')).toContain('courriel');
    expect(t('es', 'remind.stop.title')).toContain('correo electrónico');
    // The warning names the feature it ends by the name the buy page's link will use (steps 87b2 and 87e2).
    for (const lang of LANGS) expect(t(lang, 'remind.stop.lost'), lang).toContain(t(lang, 'lost.name'));
  });
});
