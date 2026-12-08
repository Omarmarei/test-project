import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MAIL_LINK_TOKEN } from '@lablo/protocol';
import { EMAIL_CONFIRM_HOURS } from '@lablo/protocol/legal';
import type { Fetcher } from '../src/phone/api';
import { createRemindApi } from '../src/phone/api';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS } from '../src/phone/lang';
import { ConfirmPage, confirmResultKey } from '../src/remind/ConfirmPage';
import { firstConfirmView, firstRemindNote, mailLinkFits, remindFormShown } from '../src/remind/flow';
import type { RemindNote } from '../src/remind/flow';
import { RemindFormBody, remindNote } from '../src/remind/RemindForm';
import { RemindPage } from '../src/remind/RemindPage';
import { BUYER_HOUSEHOLD, householdLink } from '../src/server/mail-token';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * A household's reminder pages (decision 16, RELAY step 87f2): the TV's link as the pages check it,
 * the ask's and the press's requests and how each answer reads. `e2e/remind.spec.ts` drives the
 * pages on `next start`.
 */

const SECRET = 'mail-secret-87f2-made-up-for-the-tests';
const HOME = 'h'.repeat(43);
const LINK = householdLink(HOME, 1_795_000_000_000, SECRET);
const CONFIRM = `${'c'.repeat(42)}_`;

describe('the TV’s link', () => {
  it('is checked with the protocol’s shape, the one the server signs', () => {
    expect(BUYER_HOUSEHOLD.shape).toBe(MAIL_LINK_TOKEN);
    expect(mailLinkFits(LINK)).toBe(true);
  });

  it('fits a household’s link only', () => {
    const stop = `b${'0123456789abcdef'.repeat(2)}.${'b'.repeat(43)}`;
    for (const bad of [null, '', stop, CONFIRM, LINK.slice(1), `${LINK}A`, LINK.replace('.1795', '.795'), `${LINK}&lang=en`, `https://lablo.example/remind?t=${LINK}`]) {
      expect(mailLinkFits(bad), String(bad)).toBe(false);
    }
  });

  it('decides the form’s first note: none, or at once "ended" for a link of the wrong shape', () => {
    expect([firstRemindNote(LINK), firstRemindNote(null), firstRemindNote('x')]).toStrictEqual(['none', 'dead', 'dead']);
  });

  it('keeps the form until an address was sent, and never for a dead link', () => {
    const notes: readonly RemindNote[] = ['none', 'sending', 'sent', 'invalid', 'limited', 'unavailable', 'dead'];
    expect(notes.filter(remindFormShown)).toStrictEqual(['none', 'sending', 'invalid', 'limited', 'unavailable']);
  });

  it('decides the confirmation page’s first view: the button for a confirm token’s shape, else "isn’t valid"', () => {
    expect([firstConfirmView(CONFIRM), firstConfirmView(null), firstConfirmView(LINK), firstConfirmView(`${CONFIRM}A`)]).toStrictEqual(['ready', 'dead', 'dead', 'dead']);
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
  it('POSTs /v1/buyer/remind with the address, the language and the link, privately', async () => {
    const { fetcher, calls } = answering(202);
    expect(await createRemindApi(fetcher).ask('buyer@example.com', 'ar', LINK)).toBe('sent');
    const body = JSON.stringify({ email: 'buyer@example.com', lang: 'ar', t: LINK });
    expect(calls).toEqual([{ path: '/v1/buyer/remind', init: { method: 'POST', ...PRIVATE, headers: { 'content-type': 'application/json' }, body } }]);
  });

  it.each([
    [202, 'sent'],
    [404, 'dead'],
    [400, 'invalid'],
    [413, 'invalid'],
    [429, 'limited'],
    [503, 'unavailable'],
    [200, 'unavailable'],
    [null, 'unavailable'],
  ] as const)('%s reads as %s', async (status, result) => {
    expect(await createRemindApi(answering(status).fetcher).ask('buyer@example.com', 'en', LINK)).toBe(result);
  });

  it('never posts a link of the wrong shape', async () => {
    const { fetcher, calls } = answering(202);
    await expect(createRemindApi(fetcher).ask('buyer@example.com', 'en', `${LINK}&lang=en`)).rejects.toThrow(new RangeError('not a mail link'));
    expect(calls).toEqual([]);
  });
});

describe('the confirmation press', () => {
  it('POSTs /v1/buyer/confirm with the token, no body, privately', async () => {
    const { fetcher, calls } = answering(200, { status: 'confirmed', lang: 'fr' });
    expect(await createRemindApi(fetcher).confirm(CONFIRM)).toBe('done');
    expect(calls).toEqual([{ path: `/v1/buyer/confirm?t=${CONFIRM}`, init: { method: 'POST', ...PRIVATE } }]);
  });

  it.each([
    [200, { status: 'confirmed', lang: 'en' }, 'done'],
    [200, { status: 'stopped' }, 'unavailable'],
    [200, 'not json', 'unavailable'],
    [404, { error: 'not_found' }, 'dead'],
    [429, { error: 'rate_limited' }, 'limited'],
    [503, { error: 'unavailable' }, 'unavailable'],
    [null, {}, 'unavailable'],
  ] as const)('%s %j reads as %s', async (status, body, result) => {
    expect(await createRemindApi(answering(status, body).fetcher).confirm(CONFIRM)).toBe(result);
  });

  it('never puts a token of the wrong shape in a URL', async () => {
    const { fetcher, calls } = answering(200, { status: 'confirmed', lang: 'en' });
    await expect(createRemindApi(fetcher).confirm(`${CONFIRM}&t=x`)).rejects.toThrow(new RangeError('not a confirm token'));
    expect(calls).toEqual([]);
  });
});

const byId = (root: El, id: string): El | null => root.querySelector(testId(id));
const draw = (element: Parameters<typeof renderToStaticMarkup>[0], id: string): El => parse(renderToStaticMarkup(element)).querySelector(testId(id))!;
const drawRemind = (lang: Lang, link: string | null, mail = true): El => draw(createElement(RemindPage, { lang, link, mail }), 'remind');
const drawConfirm = (lang: Lang, token: string | null): El => draw(createElement(ConfirmPage, { lang, token }), 'remind-confirm');
const noop = (): void => undefined;
const drawForm = (lang: Lang, note: RemindNote, prefix = 'remind'): El =>
  parse(`<div data-testid="root">${renderToStaticMarkup(createElement(RemindFormBody, { lang, prefix, note, email: '', ready: true, onEmail: noop, onSubmit: noop }))}</div>`).querySelector(testId('root'))!;

describe('the reminders page', () => {
  for (const lang of LANGS) {
    it(`/remind in ${lang}: its title, what it sends, and the address form whose button waits for the script; nothing sent yet`, () => {
      const page = drawRemind(lang, LINK);
      expect([page.getAttribute('lang'), page.getAttribute('dir')]).toStrictEqual([lang, lang === 'ar' ? 'rtl' : 'ltr']);
      expect(byId(page, 'remind-title')!.textContent).toBe(t(lang, 'remind.ask.title'));
      expect(byId(page, 'remind-line')!.textContent).toBe(t(lang, 'remind.ask.line'));
      const input = byId(page, 'remind-email')!;
      // React's static markup keeps `autoComplete` in camelCase.
      expect([input.getAttribute('type'), input.getAttribute('dir'), input.getAttribute('autoComplete'), input.getAttribute('id')]).toStrictEqual(['email', 'ltr', 'email', 'remind-email']);
      const send = byId(page, 'remind-send')!;
      expect([send.textContent, send.getAttribute('type'), send.getAttribute('disabled')]).toStrictEqual([t(lang, 'remind.ask.send'), 'submit', '']);
      const note = byId(page, 'remind-note')!;
      expect([note.textContent, note.getAttribute('role'), note.getAttribute('class')]).toStrictEqual(['', 'status', 'home__note']);
      expect(byId(page, 'remind-form')!.getAttribute('data-note')).toBe('none');
      expect(byId(page, 'remind-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
    });

    it(`says at once in ${lang} that a link of the wrong shape (or none) ended, with no form`, () => {
      for (const link of [null, 'x', CONFIRM]) {
        const page = drawRemind(lang, link);
        expect(byId(page, 'remind-form')).toBeNull();
        expect(page.querySelectorAll(tag('button'))).toHaveLength(0);
        const note = byId(page, 'remind-note')!;
        expect([note.textContent, note.getAttribute('class')]).toStrictEqual([t(lang, 'remind.ask.dead'), 'home__note home__note--warn']);
      }
    });

    it(`has no form in ${lang} where the server can't mail, and says to try later`, () => {
      const page = drawRemind(lang, LINK, false);
      expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
      expect(byId(page, 'remind-off')!.textContent).toBe(t(lang, 'sub.pressUnavailable'));
    });
  }

  it('drops the form once the address was sent, and says the confirmation link works 48 hours', () => {
    const page = drawForm('en', 'sent');
    expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
    expect(byId(page, 'remind-note')!.textContent).toBe(t('en', 'remind.ask.sent', { hours: EMAIL_CONFIRM_HOURS }));
    expect(EMAIL_CONFIRM_HOURS).toBe(48);
    for (const lang of LANGS) expect(remindNote(lang, 'sent'), lang).toContain('48');
  });

  it('keeps the form, the address marked, for an address to check; warns for a dead link and for try-later', () => {
    const bad = drawForm('en', 'invalid');
    expect(byId(bad, 'remind-email')!.getAttribute('aria-invalid')).toBe('true');
    expect(byId(bad, 'remind-email')!.getAttribute('aria-describedby')).toBe('remind-note');
    expect(byId(bad, 'remind-note')!.textContent).toBe(t('en', 'sub.invalid'));
    const classes = (['none', 'sending', 'invalid', 'limited', 'unavailable'] as const).map((note) => byId(drawForm('en', note), 'remind-note')!.getAttribute('class'));
    expect(classes).toStrictEqual(['home__note', 'home__note', 'home__note home__note--warn', 'home__note home__note--warn', 'home__note home__note--warn']);
    expect(byId(drawForm('en', 'sending'), 'remind-send')!.getAttribute('disabled')).toBe('');
  });

  it('points the field at the note line only once there is one', () => {
    expect(byId(drawForm('en', 'none'), 'remind-email')!.getAttribute('aria-describedby')).toBeNull();
    expect(byId(drawForm('en', 'sending'), 'remind-email')!.getAttribute('aria-describedby')).toBe('remind-note');
  });

  it('names its ids and test ids by the prefix (the buy page’s box draws it as `buy-remind`)', () => {
    const box = drawForm('ar', 'invalid', 'buy-remind');
    expect(box.querySelector(tag('form'))!.getAttribute('data-testid')).toBe('buy-remind-form');
    const input = byId(box, 'buy-remind-email')!;
    expect([input.getAttribute('id'), input.getAttribute('aria-describedby')]).toStrictEqual(['buy-remind-email', 'buy-remind-note']);
    expect(box.querySelector((e) => e.tag === 'label')!.getAttribute('for')).toBe('buy-remind-email');
    expect(byId(box, 'buy-remind-note')!.getAttribute('id')).toBe('buy-remind-note');
    expect(byId(box, 'buy-remind-send')).not.toBeNull();
    expect(box.querySelectorAll((e) => (e.attrs.id ?? '').startsWith('remind-') || (e.attrs['data-testid'] ?? '').startsWith('remind-'))).toEqual([]);
  });
});

describe('the confirmation page', () => {
  for (const lang of LANGS) {
    it(`/remind/confirm in ${lang}: its title, what the press starts, and one button that waits for the script; nothing done yet`, () => {
      const page = drawConfirm(lang, CONFIRM);
      expect([page.getAttribute('lang'), page.getAttribute('dir'), page.getAttribute('data-view')]).toStrictEqual([lang, lang === 'ar' ? 'rtl' : 'ltr', 'ready']);
      expect(byId(page, 'remind-confirm-title')!.textContent).toBe(t(lang, 'remind.confirm.title'));
      expect(byId(page, 'remind-confirm-line')!.textContent).toBe(t(lang, 'remind.confirm.line'));
      const press = byId(page, 'remind-confirm-press')!;
      expect([press.textContent, press.getAttribute('type'), press.getAttribute('disabled')]).toStrictEqual([t(lang, 'remind.confirm.button'), 'button', '']);
      expect(page.querySelectorAll(tag('button'))).toHaveLength(1);
      expect(page.querySelectorAll(tag('form'))).toHaveLength(0);
      const result = byId(page, 'remind-confirm-result')!;
      expect([result.textContent, result.getAttribute('role'), result.getAttribute('class')]).toStrictEqual(['', 'status', 'home__note']);
      expect(byId(page, 'remind-confirm-home')!.getAttribute('href')).toBe(`/?lang=${lang}`);
    });

    it(`says at once in ${lang} that a link of the wrong shape (or none) isn't valid; no button`, () => {
      for (const token of [null, 'short', LINK]) {
        const page = drawConfirm(lang, token);
        expect(page.getAttribute('data-view')).toBe('dead');
        expect(byId(page, 'remind-confirm-press')).toBeNull();
        const result = byId(page, 'remind-confirm-result')!;
        expect([result.textContent, result.getAttribute('class')]).toStrictEqual([t(lang, 'remind.confirm.dead'), 'home__note home__note--warn']);
      }
    });
  }

  it('says, after the press, the words of each answer (none before it)', () => {
    const keys = (['ready', 'pressing', 'done', 'dead', 'limited', 'unavailable'] as const).map(confirmResultKey);
    expect(keys).toStrictEqual([null, 'sub.pressing', 'remind.confirm.done', 'remind.confirm.dead', 'sub.pressLimited', 'sub.pressUnavailable']);
  });
});

describe('the words', () => {
  it('say "email" as each language does for a buyer’s mails, and the reminders’ 30 and 7 days', () => {
    expect(t('fr', 'remind.ask.title')).toContain('courriel');
    expect(t('es', 'remind.ask.title')).toContain('correo electrónico');
    for (const lang of LANGS) {
      for (const key of ['remind.ask.line', 'remind.confirm.line'] as const) {
        expect(t(lang, key), `${lang} ${key}`).toMatch(/30[^0-9]+7[^0-9]/);
      }
    }
  });
});
