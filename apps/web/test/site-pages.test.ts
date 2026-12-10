import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT } from '@lablo/protocol/legal';
import { BuyPage } from '../src/buy/BuyPage';
import { LostNewPage } from '../src/lost/LostNewPage';
import { LostPage } from '../src/lost/LostPage';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANGS, otherLangs } from '../src/phone/lang';
import { ConfirmPage } from '../src/remind/ConfirmPage';
import { RemindPage } from '../src/remind/RemindPage';
import { StopPage } from '../src/remind/StopPage';
import { SubscribePage } from '../src/subscribe/SubscribePage';
import { switchHref } from '../src/ui/switch-href';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * The buy, lost-code and mail-link pages in the new look (RELAY step 89e): each page's root keeps
 * its test id, `lang` and `dir` and takes the `site` class; inside it the site's header (its
 * language links keep the page's token), one `<main>` holding the page's one `<h1>`, then the
 * footer the server draws and passes in (so the legal text stays out of the page's script).
 */

/** A token with characters a query value must escape, as no real token has: the links must encode it. */
const TOKEN = 'a+b/c=d&e';
const FOOTER = 'the-footer';
const footer: ReactNode = createElement('footer', { 'data-testid': FOOTER });

interface Case {
  readonly id: string;
  readonly switchId: string;
  /** The page drawn in `lang`, with the footer node. */
  readonly draw: (lang: Lang) => ReactNode;
  /** The header's link to `other`. */
  readonly href: (other: Lang) => string;
}

const CASES: readonly Case[] = [
  {
    id: 'subscribe',
    switchId: 'subscribe-switch',
    draw: (lang) => createElement(SubscribePage, { lang, action: 'confirm', token: TOKEN, hours: 48, contact: LEGAL_CONTACT, footer }),
    href: (other) => `/subscribe/confirm?lang=${other}&t=${encodeURIComponent(TOKEN)}`,
  },
  {
    id: 'subscribe',
    switchId: 'subscribe-switch',
    draw: (lang) => createElement(SubscribePage, { lang, action: 'stop', token: null, hours: 48, contact: LEGAL_CONTACT, footer }),
    href: (other) => `/subscribe/stop?lang=${other}`,
  },
  {
    id: 'remind',
    switchId: 'remind-switch',
    draw: (lang) => createElement(RemindPage, { lang, link: TOKEN, mail: true, footer }),
    href: (other) => `/remind?lang=${other}&t=${encodeURIComponent(TOKEN)}`,
  },
  {
    id: 'remind-confirm',
    switchId: 'remind-confirm-switch',
    draw: (lang) => createElement(ConfirmPage, { lang, token: TOKEN, footer }),
    href: (other) => `/remind/confirm?lang=${other}&t=${encodeURIComponent(TOKEN)}`,
  },
  {
    id: 'remind-stop',
    switchId: 'remind-stop-switch',
    draw: (lang) => createElement(StopPage, { lang, token: TOKEN, contact: LEGAL_CONTACT, footer }),
    href: (other) => `/remind/stop?lang=${other}&t=${encodeURIComponent(TOKEN)}`,
  },
  {
    id: 'lost',
    switchId: 'lost-switch',
    draw: (lang) => createElement(LostPage, { lang, mail: true, contact: LEGAL_CONTACT, minutes: 60, footer }),
    href: (other) => `/buy/lost?lang=${other}`,
  },
  {
    id: 'lost-new',
    switchId: 'lost-new-switch',
    draw: (lang) => createElement(LostNewPage, { lang, token: TOKEN, footer }),
    href: (other) => `/buy/lost/new?lang=${other}&t=${encodeURIComponent(TOKEN)}`,
  },
  {
    id: 'buy',
    switchId: 'buy-switch',
    draw: (lang) => createElement(BuyPage, { lang, model: { kind: 'open', offers: [{ product: 'one', amount: '12.99', currency: 'USD' }, { product: 'home', amount: '24.99', currency: 'USD' }] }, order: null, contact: LEGAL_CONTACT, footer }),
    href: (other) => `/buy?lang=${other}`,
  },
];

/** The root's children that are elements, by tag or test id, in order. */
function layout(root: El): string[] {
  return root.children.flatMap((child) => (typeof child === 'string' ? [] : [child.attrs['data-testid'] ?? child.tag]));
}

describe('the reading pages’ frame (step 89e)', () => {
  for (const { id, switchId, draw, href } of CASES) {
    it.each(LANGS)(`${id} → ${href('en' as Lang).split('?')[0]!} in %s: the site's header, one <main> with the one <h1>, the footer it was given, in that order`, (lang) => {
      const root = parse(renderToStaticMarkup(draw(lang))).querySelector(testId(id))!;
      expect(root).not.toBeNull();
      expect(root.getAttribute('class')!.split(' ').slice(0, 2)).toEqual(['site', 'site-page']);
      expect([root.getAttribute('lang'), root.getAttribute('dir')]).toEqual([lang, lang === 'ar' ? 'rtl' : 'ltr']);
      expect(layout(root)).toEqual(['site-header', 'main', FOOTER]);
      const main = root.querySelector(tag('main'))!;
      expect(main.getAttribute('class')).toBe('site-page__main');
      expect(root.querySelectorAll(tag('h1'))).toHaveLength(1);
      expect(main.querySelectorAll(tag('h1'))).toHaveLength(1);
      const header = root.querySelector(testId('site-header'))!;
      expect(header.querySelector(testId('site-home'))!.getAttribute('href')).toBe(`/?lang=${lang}`);
      expect(header.querySelector(testId('site-home'))!.textContent).toBe(t(lang, 'app.name'));
      const links = header.querySelector(testId(switchId))!.querySelectorAll(tag('a'));
      expect(links.map((link) => link.getAttribute('href'))).toEqual(otherLangs(lang).map(href));
      expect(links.map((link) => link.getAttribute('class'))).toEqual(otherLangs(lang).map(() => 'site-lang'));
    });
  }

  it('without a footer given (as the unit tests draw a page), nothing stands in its place', () => {
    const root = parse(renderToStaticMarkup(createElement(ConfirmPage, { lang: 'en', token: TOKEN }))).querySelector(testId('remind-confirm'))!;
    expect(layout(root)).toEqual(['site-header', 'main']);
  });
});

describe('switchHref, the header’s links on a page whose address carries more than the language', () => {
  it('keeps each value given, encoded, after the language, and leaves a null one out', () => {
    expect(switchHref('/remind/stop', { t: TOKEN })('ar')).toBe('/remind/stop?lang=ar&t=a%2Bb%2Fc%3Dd%26e');
    expect(switchHref('/remind/stop', { t: null })('fr')).toBe('/remind/stop?lang=fr');
    expect(switchHref('/buy/lost')('es')).toBe('/buy/lost?lang=es');
    expect(switchHref('/x', { a: '1', b: null, c: 'é' })('en')).toBe('/x?lang=en&a=1&c=%C3%A9');
  });
});
