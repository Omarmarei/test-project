import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { EMAIL_INPUT_MAX } from '../src/home/SubscribeForm';
import type { LostNewView } from '../src/lost/flow';
import { firstLostNewView, LOST_LINK_HOURS, LOST_TOKEN, lostPressShown, lostTokenFits } from '../src/lost/flow';
import type { MadeCode } from '../src/lost/LostNewPage';
import { LostNewBody, LostNewPage, resultKey } from '../src/lost/LostNewPage';
import { lostNote, lostNoteWarns, LostPage } from '../src/lost/LostPage';
import type { Fetcher } from '../src/phone/api';
import { createLostApi } from '../src/phone/api';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';
import * as server from '../src/server/lost-code';
import type { SignupNote } from '../src/subscribe/flow';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * "Lost your code?"'s two pages (decision 16, RELAY step 87e2): the link's token shape the pages
 * share with the server, both requests and how each answer reads, and each page and view drawn to
 * markup in each language (no DOM here). `e2e/lost-code.spec.ts` asks, follows the mail and presses
 * on `next start`.
 */

const TOKEN = `${'Ab0_-'.repeat(8)}xyz`;
const CODE = 'ABCD2345EFGH';
const VIEWS: readonly LostNewView[] = ['ready', 'pressing', 'code', 'used', 'refunded', 'dead', 'limited', 'unavailable'];

describe('the lost-code link', () => {
  it('has the server’s own shape and life: the server takes both from the pages’ module', () => {
    expect(TOKEN).toHaveLength(43);
    expect(server.LOST_TOKEN).toBe(LOST_TOKEN);
    expect(server.LOST_LINK_HOURS).toBe(LOST_LINK_HOURS);
    expect(LOST_LINK_HOURS).toBe(24);
  });

  it('fits 43 base64url characters only', () => {
    expect(lostTokenFits(TOKEN)).toBe(true);
    for (const bad of [null, '', TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}=`, `${TOKEN.slice(1)}+`, `${TOKEN.slice(1)}/`, `x${TOKEN}`, `${TOKEN}&t=x`, `${TOKEN.slice(1)} `]) {
      expect(lostTokenFits(bad), String(bad)).toBe(false);
    }
  });

  it('decides the new-code page’s first view: the button, or at once "expired"', () => {
    expect(firstLostNewView(TOKEN)).toBe('ready');
    expect(firstLostNewView(null)).toBe('dead');
    expect(firstLostNewView('short')).toBe('dead');
  });

  it('shows the button before an answer and after one that asks to try later; never with a code or a reason there is none', () => {
    expect(VIEWS.filter(lostPressShown)).toEqual(['ready', 'pressing', 'limited', 'unavailable']);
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

describe('the ask', () => {
  it('POSTs /v1/licence/lost with the address and the page’s language, privately', async () => {
    const { fetcher, calls } = answering(202);
    expect(await createLostApi(fetcher).ask('buyer@example.com', 'ar')).toBe('sent');
    expect(calls).toEqual([
      { path: '/v1/licence/lost', init: { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'buyer@example.com', lang: 'ar' }) } },
    ]);
  });

  it.each([
    [202, 'sent'],
    [400, 'invalid'],
    [413, 'invalid'],
    [429, 'limited'],
    [503, 'unavailable'],
    [200, 'unavailable'],
    [404, 'unavailable'],
    [null, 'unavailable'],
  ] as const)('%s reads as %s', async (status, result) => {
    expect(await createLostApi(answering(status).fetcher).ask('buyer@example.com', 'en')).toBe(result);
  });
});

describe('the press', () => {
  it('POSTs /v1/licence/lost/new with the token, no body, privately', async () => {
    const { fetcher, calls } = answering(200, { code: CODE, product: 'one' });
    expect(await createLostApi(fetcher).press(TOKEN)).toEqual({ view: 'code', code: CODE, product: 'one' });
    expect(calls).toEqual([{ path: `/v1/licence/lost/new?t=${TOKEN}`, init: { method: 'POST', ...PRIVATE } }]);
  });

  it.each([
    [200, { code: CODE, product: 'home' }, { view: 'code', code: CODE, product: 'home' }],
    [200, { code: 'ABCD2345EFGI', product: 'one' }, { view: 'unavailable' }],
    [200, { code: CODE.slice(1), product: 'one' }, { view: 'unavailable' }],
    [200, { code: CODE, product: 'month' }, { view: 'unavailable' }],
    // Decision 20: the old products, and the upgrade, which a website code never is.
    [200, { code: CODE, product: 'pass' }, { view: 'unavailable' }],
    [200, { code: CODE, product: 'lifetime' }, { view: 'unavailable' }],
    [200, { code: CODE, product: 'upgrade' }, { view: 'unavailable' }],
    [200, { code: CODE }, { view: 'unavailable' }],
    [200, 'not json', { view: 'unavailable' }],
    [200, null, { view: 'unavailable' }],
    [409, { error: 'conflict', reason: 'used' }, { view: 'used' }],
    [409, { error: 'conflict', reason: 'refunded' }, { view: 'refunded' }],
    [409, { error: 'conflict', reason: 'unpaid' }, { view: 'unavailable' }],
    [409, { error: 'other', reason: 'used' }, { view: 'unavailable' }],
    [409, { reason: 'used' }, { view: 'unavailable' }],
    [409, 'not json', { view: 'unavailable' }],
    [409, { code: CODE, product: 'one' }, { view: 'unavailable' }],
    [404, { error: 'not_found' }, { view: 'dead' }],
    [429, { error: 'rate_limited' }, { view: 'limited' }],
    [503, { error: 'unavailable' }, { view: 'unavailable' }],
    [201, { code: CODE, product: 'one' }, { view: 'unavailable' }],
    [500, { error: 'conflict', reason: 'used' }, { view: 'unavailable' }],
    [null, {}, { view: 'unavailable' }],
  ] as const)('%s %j reads as %j', async (status, body, result) => {
    expect(await createLostApi(answering(status, body).fetcher).press(TOKEN)).toEqual(result);
  });

  it('never puts a token of the wrong shape in a URL', async () => {
    const { fetcher, calls } = answering(200, { code: CODE, product: 'one' });
    const api = createLostApi(fetcher);
    await expect(api.press(TOKEN.slice(1))).rejects.toThrow(new RangeError('not a lost-code token'));
    await expect(api.press(`${TOKEN}&t=x`)).rejects.toThrow(new RangeError('not a lost-code token'));
    expect(calls).toEqual([]);
  });
});

const byId = (root: El, id: string): El | null => root.querySelector(testId(id));

function drawAsk(lang: Lang, mail: boolean): El {
  return parse(renderToStaticMarkup(createElement(LostPage, { lang, mail, contact: LEGAL_CONTACT, hours: LOST_LINK_HOURS }))).querySelector(testId('lost'))!;
}

describe('the asking page', () => {
  for (const lang of LANGS) {
    it(`/buy/lost in ${lang}: the feature’s name, what it does, the address box and one button that waits for the script; then "write to us"`, () => {
      const page = drawAsk(lang, true);
      expect(page.getAttribute('lang')).toBe(lang);
      expect(page.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
      expect(page.getAttribute('data-note')).toBe('none');
      expect(byId(page, 'lost-title')!.textContent).toBe(t(lang, 'lost.name'));
      expect(byId(page, 'lost-line')!.textContent).toBe(t(lang, 'lost.ask.line'));
      expect(page.querySelector(tag('label'))!.textContent).toBe(t(lang, 'sub.email'));
      const input = byId(page, 'lost-email')!;
      // React's markup keeps these names' capitals.
      expect(input.attrs).toMatchObject({ type: 'email', name: 'email', dir: 'ltr', autoComplete: 'email', inputMode: 'email', maxLength: String(EMAIL_INPUT_MAX), 'aria-describedby': 'lost-line', id: 'lost-email' });
      expect(input.getAttribute('aria-invalid')).toBeNull();
      const send = byId(page, 'lost-send')!;
      expect(send.textContent).toBe(t(lang, 'lost.ask.send'));
      expect(send.getAttribute('type')).toBe('submit');
      expect(send.getAttribute('disabled')).toBe('');
      expect(page.querySelectorAll(tag('button'))).toHaveLength(1);
      expect(page.querySelectorAll(tag('form'))).toHaveLength(1);
      const note = byId(page, 'lost-note')!;
      expect([note.textContent, note.getAttribute('role'), note.getAttribute('class')]).toEqual(['', 'status', 'home__note']);
      expect(byId(page, 'lost-write')!.textContent).toBe(t(lang, 'lost.ask.write'));
      const contact = byId(page, 'lost-contact')!;
      expect([contact.getAttribute('href'), contact.getAttribute('dir'), contact.textContent]).toEqual([`mailto:${LEGAL_CONTACT}`, 'ltr', LEGAL_CONTACT]);
      expect(byId(page, 'lost-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
      expect(byId(page, 'lost-home')!.textContent).toBe(t(lang, 'sub.home'));
    });

    it(`where this server can't mail, says only "write to us" in ${lang}: no form`, () => {
      const page = drawAsk(lang, false);
      expect(byId(page, 'lost-title')!.textContent).toBe(t(lang, 'lost.name'));
      expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
      expect(page.querySelectorAll(tag('button'))).toHaveLength(0);
      expect(byId(page, 'lost-line')).toBeNull();
      expect(byId(page, 'lost-write')!.textContent).toBe(t(lang, 'buy.lostWrite'));
      expect(byId(page, 'lost-contact')!.getAttribute('href')).toBe(`mailto:${LEGAL_CONTACT}`);
      expect(byId(page, 'lost-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
    });
  }

  it('says the same "a mail is on its way, if…" whoever bought, with the link’s hours; the sign-up’s words for the rest', () => {
    const NOTES: Readonly<Record<SignupNote, string>> = {
      none: '',
      sending: t('en', 'sub.pressing'),
      sent: t('en', 'lost.ask.sent', { hours: 24 }),
      invalid: t('en', 'sub.invalid'),
      limited: t('en', 'sub.pressLimited'),
      unavailable: t('en', 'sub.pressUnavailable'),
    };
    for (const [note, text] of Object.entries(NOTES)) expect(lostNote('en', note as SignupNote, 24), note).toBe(text);
    expect(lostNote('ar', 'sent', 24)).toBe(t('ar', 'lost.ask.sent', { hours: 24 }));
    expect(lostNote('en', 'sent', 45)).toMatch(/45\D{0,2} hours/);
    for (const lang of LANGS) expect(t(lang, 'lost.ask.sent', { hours: 24 }), lang).toMatch(/(^|\D)24(\D|$)/);
    expect((Object.keys(NOTES) as SignupNote[]).filter(lostNoteWarns)).toEqual(['invalid', 'limited', 'unavailable']);
  });
});

const ONE: MadeCode = { code: CODE, product: 'one' };
const HOME: MadeCode = { code: CODE, product: 'home' };

function drawNew(lang: Lang, view: LostNewView, made: MadeCode | null = null, ready = true): El {
  return parse(renderToStaticMarkup(createElement(LostNewBody, { lang, view, made, ready, onPress: () => undefined }))).querySelector(testId('lost-new'))!;
}

describe('the new-code page', () => {
  for (const lang of LANGS) {
    it(`/buy/lost/new in ${lang}: its title, what the press does and one button that waits for the script; nothing done yet`, () => {
      const page = parse(renderToStaticMarkup(createElement(LostNewPage, { lang, token: TOKEN }))).querySelector(testId('lost-new'))!;
      expect(page.getAttribute('lang')).toBe(lang);
      expect(page.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
      expect(page.getAttribute('data-view')).toBe('ready');
      expect(byId(page, 'lost-new-title')!.textContent).toBe(t(lang, 'lost.new.title'));
      expect(byId(page, 'lost-new-line')!.textContent).toBe(t(lang, 'lost.new.line'));
      const press = byId(page, 'lost-new-press')!;
      expect([press.textContent, press.getAttribute('type'), press.getAttribute('disabled')]).toEqual([t(lang, 'lost.new.button'), 'button', '']);
      expect(page.querySelectorAll(tag('button'))).toHaveLength(1);
      expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
      const result = byId(page, 'lost-new-result')!;
      expect([result.textContent, result.getAttribute('role'), result.getAttribute('class'), result.getAttribute('tabindex')]).toEqual(['', 'status', 'home__note', '-1']);
      expect(byId(page, 'lost-new-code')).toBeNull();
      expect(byId(page, 'lost-new-again')).toBeNull();
      expect(byId(page, 'lost-new-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
      expect(byId(page, 'lost-new-home')!.textContent).toBe(t(lang, 'sub.home'));
    });

    it(`a link of the wrong shape (or none) says at once in ${lang} it expired, with the way back to "Lost your code?"; no button`, () => {
      for (const token of [null, 'short', `${TOKEN}=`]) {
        const page = parse(renderToStaticMarkup(createElement(LostNewPage, { lang, token }))).querySelector(testId('lost-new'))!;
        expect(page.getAttribute('data-view')).toBe('dead');
        expect(byId(page, 'lost-new-press')).toBeNull();
        expect(byId(page, 'lost-new-line')).toBeNull();
        const result = byId(page, 'lost-new-result')!;
        expect(result.textContent).toBe(`${t(lang, 'lost.new.dead')} ${t(lang, 'lost.name')}`);
        expect(result.getAttribute('class')).toBe('home__note home__note--warn');
        const again = byId(page, 'lost-new-again')!;
        expect([again.getAttribute('href'), again.textContent]).toEqual([`/buy/lost?lang=${lang}`, t(lang, 'lost.name')]);
      }
    });

    it(`the new code in ${lang}: shown once in three groups, left to right, with the product, "mailed too" and the TV’s steps; no button`, () => {
      const page = drawNew(lang, 'code', ONE);
      expect(page.getAttribute('data-view')).toBe('code');
      expect(byId(page, 'lost-new-title')!.textContent).toBe(t(lang, 'lost.new.doneTitle'));
      expect(byId(page, 'lost-new-press')).toBeNull();
      expect(byId(page, 'lost-new-line')).toBeNull();
      const result = byId(page, 'lost-new-result')!;
      expect([result.textContent, result.getAttribute('class')]).toEqual([t(lang, 'lost.new.done'), 'home__note']);
      expect(byId(page, 'lost-new-product')!.textContent).toBe(t(lang, 'buy.one'));
      const code = byId(page, 'lost-new-code')!;
      // The code reads left to right and isn't translated; its box is a group named by the label (a paragraph can't be named).
      expect([code.textContent, code.getAttribute('dir'), code.getAttribute('translate'), code.getAttribute('aria-labelledby')]).toEqual(['ABCD 2345 EFGH', 'ltr', 'no', null]);
      const box = byId(page, 'lost-new-code-box')!;
      expect([box.getAttribute('role'), box.getAttribute('aria-labelledby')]).toEqual(['group', 'lost-new-code-label']);
      expect(page.querySelector((e) => e.attrs.id === 'lost-new-code-label')!.textContent).toBe(t(lang, 'buy.codeLabel'));
      expect(byId(page, 'lost-new-use')!.textContent).toBe(t(lang, 'buy.use'));
      expect(page.querySelectorAll((e) => e.textContent === t(lang, 'buy.useLocked'))).toHaveLength(1);
      expect(byId(page, 'lost-new-again')).toBeNull();
      // Decision 20: neither product ends, so no "your year starts" line for either.
      expect(byId(page, 'lost-new-pass')).toBeNull();
      const home = drawNew(lang, 'code', HOME);
      expect(byId(home, 'lost-new-product')!.textContent).toBe(t(lang, 'buy.home'));
      expect(byId(home, 'lost-new-code')!.textContent).toBe('ABCD 2345 EFGH');
      expect(byId(home, 'lost-new-pass')).toBeNull();
    });
  }

  it.each([
    ['used', 'lost.new.used', false],
    ['refunded', 'lost.new.refunded', false],
    ['limited', 'sub.pressLimited', true],
    ['unavailable', 'sub.pressUnavailable', true],
  ] as const)('%s: says %s as a warning; the button again only to try later', (view, key, again) => {
    const page = drawNew('en', view);
    expect(page.getAttribute('data-view')).toBe(view);
    const result = byId(page, 'lost-new-result')!;
    expect([result.textContent, result.getAttribute('class')]).toEqual([t('en', key), 'home__note home__note--warn']);
    expect(byId(page, 'lost-new-press') !== null).toBe(again);
    expect(byId(page, 'lost-new-title')!.textContent).toBe(t('en', 'lost.new.title'));
    expect(byId(page, 'lost-new-code')).toBeNull();
    expect(byId(page, 'lost-new-again')).toBeNull();
  });

  it('while the press is on its way: "one moment", the button held; with the script not yet run, held too', () => {
    const page = drawNew('en', 'pressing');
    expect(byId(page, 'lost-new-result')!.textContent).toBe(t('en', 'sub.pressing'));
    expect(byId(page, 'lost-new-result')!.getAttribute('class')).toBe('home__note');
    expect(byId(page, 'lost-new-press')!.getAttribute('disabled')).toBe('');
    expect(byId(drawNew('en', 'ready'), 'lost-new-press')!.getAttribute('disabled')).toBeNull();
    expect(byId(drawNew('en', 'ready', null, false), 'lost-new-press')!.getAttribute('disabled')).toBe('');
    // The code view without a code (it can't happen) draws no box.
    expect(byId(drawNew('en', 'code'), 'lost-new-code')).toBeNull();
  });

  it('has words for each view after the press, and none before it', () => {
    expect(VIEWS.map(resultKey)).toEqual([null, 'sub.pressing', 'lost.new.done', 'lost.new.used', 'lost.new.refunded', 'lost.new.dead', 'sub.pressLimited', 'sub.pressUnavailable']);
  });
});

describe('the words', () => {
  it('say "email" as each language does for a buyer’s mails (decision 16’s words)', () => {
    expect(t('fr', 'lost.ask.line')).toContain('courriel');
    expect(t('es', 'lost.ask.line')).toContain('correo electrónico');
  });

  it('name where a used code’s licence shows as the lost-code mail does (the TV’s own words)', () => {
    const where = (text: string): string => text.slice(text.lastIndexOf(':') + 1).trim();
    for (const lang of LANGS) expect(where(t(lang, 'lost.new.used')), lang).toBe(where(server.LOST_WORDS[lang].used));
  });

  it('give each page a title of its own in the tab', () => {
    for (const lang of LANGS) {
      expect(t(lang, 'lost.ask.meta'), lang).toContain(t(lang, 'lost.name'));
      expect(t(lang, 'lost.new.meta'), lang).toContain(t(lang, 'lost.new.title'));
    }
  });
});
