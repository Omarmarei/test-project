import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT_MARK, legalDoc, LICENCE_TERMS } from '@lablo/protocol/legal';
import { HomePage, homeQuotes, splitSentence } from '../src/home/HomePage';
import { HOME_FACTS, HOME_HERO, HOME_LICENCE, HOME_NAV, HOME_PARAMS, HOME_PRICES_ENV, HOME_QUESTIONS, HOME_TILES, HOME_TILES_LARGE, homeHasPrices, homeItems } from '../src/home/home-words';
import type { MessageKey } from '../src/phone/catalog';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import type { StorePages } from '../src/server/store-pages';
import { SALE_PRICES_ENV } from '../src/server/sale';
import { STORE_ENV, storePage, storePages } from '../src/server/store-pages';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * The landing page `/` (RELAY step 83a): the stores' links from the server's env, and the page
 * drawn to markup without a browser. `e2e/home.spec.ts` checks the built page, its headers and
 * its look on `next start`.
 */

const TIZEN = 'https://store.example/apps/lablo-tizen';
const WEBOS = 'https://store.example/apps/lablo-webos';
const ANDROID = 'https://store.example/apps/lablo-android';

describe('the stores’ pages', () => {
  it('read each platform’s https address from its own env name', () => {
    expect(STORE_ENV).toEqual({ tizen: 'LABLO_STORE_TIZEN', webos: 'LABLO_STORE_WEBOS', android: 'LABLO_STORE_ANDROID' });
    expect(storePages({ LABLO_STORE_TIZEN: TIZEN, LABLO_STORE_WEBOS: WEBOS })).toEqual({ tizen: TIZEN, webos: WEBOS, android: null });
    expect(storePages({ LABLO_STORE_TIZEN: TIZEN })).toEqual({ tizen: TIZEN, webos: null, android: null });
    expect(storePages({ LABLO_STORE_WEBOS: ` ${WEBOS} ` })).toEqual({ tizen: null, webos: WEBOS, android: null });
    // Step 100b: Android's page, by its own name.
    expect(storePages({ LABLO_STORE_ANDROID: ANDROID })).toEqual({ tizen: null, webos: null, android: ANDROID });
    expect(storePages({})).toEqual({ tizen: null, webos: null, android: null });
  });

  it('take nothing but an https address with a host: anything else is no link, never an error', () => {
    for (const value of [undefined, '', '   ', 'store.example/lablo', 'http://store.example/lablo', 'javascript:alert(1)', 'data:text/html,x', 'ftp://store.example/x', 'https://', 'https://user:pw@store.example/x', 'https://store.example/a b']) {
      expect(storePage(value), String(value)).toBeNull();
    }
    expect(storePage('https://store.example')).toBe('https://store.example/');
    expect(storePage('https://store.example/app?id=1&lang=ar#top')).toBe('https://store.example/app?id=1&lang=ar#top');
  });

  it('come from the process’s env by default', () => {
    const env = process.env as Record<string, string | undefined>;
    const before = { tizen: env.LABLO_STORE_TIZEN, webos: env.LABLO_STORE_WEBOS, android: env.LABLO_STORE_ANDROID };
    try {
      env.LABLO_STORE_TIZEN = TIZEN;
      delete env.LABLO_STORE_WEBOS;
      env.LABLO_STORE_ANDROID = ANDROID;
      expect(storePages()).toEqual({ tizen: TIZEN, webos: null, android: ANDROID });
    } finally {
      if (before.tizen === undefined) delete env.LABLO_STORE_TIZEN;
      else env.LABLO_STORE_TIZEN = before.tizen;
      if (before.webos !== undefined) env.LABLO_STORE_WEBOS = before.webos;
      if (before.android === undefined) delete env.LABLO_STORE_ANDROID;
      else env.LABLO_STORE_ANDROID = before.android;
    }
  });
});

/** The page with these stores' pages (Android's none unless given, as before step 100b). */
function draw(lang: Lang, given: Omit<StorePages, 'android'> & Partial<Pick<StorePages, 'android'>>, prices = false): El {
  const stores: StorePages = { android: null, ...given };
  // (React marks the seam between two pieces of text with an empty comment, which the reader would keep as text.)
  return parse(renderToStaticMarkup(createElement(HomePage, { lang, stores, prices })).split('<!-- -->').join('')).querySelector(testId('home'))!;
}

const byId = (root: El, id: string): El => root.querySelector(testId(id))!;

describe('the landing page', () => {
  for (const lang of LANGS) {
    // Every language quotes the legal text in its own (French and Spanish since step 84e3), so no part needs a mark.
    const legal = lang;
    const legalTag = null;

    it(`says what Lablo is and how it works in ${lang}, in its own direction`, () => {
      const root = draw(lang, { tizen: null, webos: null });
      expect(root.getAttribute('lang')).toBe(lang);
      expect(root.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
      // Changed on purpose in step 89d: the `<h1>` is the listing's tagline and the paragraph under it the page's description; "Lablo" is the header's mark.
      expect(byId(root, 'home-title').textContent).toBe(t(lang, 'home.hero.title'));
      expect(root.querySelectorAll(tag('h1'))).toHaveLength(1);
      expect(byId(root, 'home-tagline').textContent).toBe(t(lang, 'home.meta.description'));
      expect(byId(root, 'site-home').textContent).toBe(t(lang, 'app.name'));
      // legal.ts's own sentences, so the page claims nothing the legal text doesn't.
      const terms = legalDoc(legal, 'terms').sections[0]!;
      expect(byId(root, 'home-what').querySelector(tag('h2'))!.textContent).toBe(terms.heading);
      expect(byId(root, 'home-what').querySelector(tag('p'))!.textContent).toBe(terms.paragraphs[0]);
      expect(byId(root, 'home-what').getAttribute('lang') ?? null).toBe(legalTag);
      expect(byId(root, 'home-how').querySelectorAll(tag('li')).map((li) => li.textContent)).toEqual([t(lang, 'home.step1'), t(lang, 'home.step2'), t(lang, 'home.step3')]);
      expect(byId(root, 'home-privacy-quote').textContent).toBe(legalDoc(legal, 'privacy').sections[0]!.paragraphs[0]);
      expect(byId(root, 'home-privacy-quote').getAttribute('lang') ?? null).toBe(legalTag);
      expect(byId(root, 'home-privacy').querySelector(tag('h2'))!.textContent).toBe(t(lang, 'home.privacyTitle'));
    });

    it(`links the legal pages, the contact and the other languages in ${lang}`, () => {
      const root = draw(lang, { tizen: null, webos: null });
      expect(byId(root, 'home-privacy-more').getAttribute('href')).toBe(`/privacy?lang=${lang}`);
      expect(byId(root, 'home-privacy-more').textContent).toBe(t(lang, 'home.privacyMore'));
      expect(byId(root, 'home-terms').getAttribute('href')).toBe(`/terms?lang=${lang}`);
      expect(byId(root, 'home-terms').textContent).toBe(legalDoc(legal, 'terms').title);
      expect(byId(root, 'home-privacy-link').getAttribute('href')).toBe(`/privacy?lang=${lang}`);
      expect(byId(root, 'home-privacy-link').textContent).toBe(legalDoc(legal, 'privacy').title);
      expect(byId(root, 'home-contact').getAttribute('href')).toBe(`mailto:${LEGAL_CONTACT}`);
      expect(byId(root, 'home-contact').getAttribute('dir')).toBe('ltr');
      // "Contact: …" with the legal text's colon (step 84e3: French's after a no-break space).
      const contactLine = root.querySelectorAll(tag('li')).find((li) => li.querySelector(testId('home-contact')) !== null)!;
      expect(contactLine.textContent).toBe(`${LEGAL_CHROME[lang].contact}${LEGAL_CHROME[lang].colon} ${LEGAL_CONTACT}`);
      if (lang === 'fr') expect(contactLine.textContent).toBe(`Contact${String.fromCharCode(0xa0)}: ${LEGAL_CONTACT}`);
      // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
      expect(root.textContent).not.toContain(LEGAL_DRAFT_MARK[legal]);
      // The switch: the other three, each a link in its own name, language and direction.
      const group = byId(root, 'home-switch');
      expect(group.getAttribute('aria-label')).toBe(t(lang, 'lang.switch'));
      const links = group.querySelectorAll(tag('a'));
      expect(links.map((a) => [a.getAttribute('href'), a.getAttribute('lang'), a.getAttribute('hreflang') ?? a.getAttribute('hrefLang'), a.getAttribute('dir'), a.textContent])).toEqual(
        otherLangs(lang).map((other) => [`/?lang=${other}`, other, other, other === 'ar' ? 'rtl' : 'ltr', LANG_NAMES[other]]),
      );
    });
  }

  it('links a store that has a page, and shows the other as coming soon', () => {
    const root = draw('en', { tizen: TIZEN, webos: null });
    const stores = root.querySelectorAll(testId('home-store'));
    expect(stores.map((store) => [store.getAttribute('data-platform'), store.getAttribute('data-soon')])).toEqual([
      ['tizen', 'false'],
      ['webos', 'true'],
    ]);
    const link = stores[0]!.querySelector(tag('a'))!;
    expect(link.getAttribute('href')).toBe(TIZEN);
    expect(link.getAttribute('rel')).toBe('noopener');
    // Changed on purpose in step 89d: the button says "Get it on Samsung TV", the listing's store button.
    expect(link.textContent).toBe(t('en', 'home.store.tizen'));
    expect(link.getAttribute('class')).toBe('landing-button');
    expect(stores[1]!.querySelector(tag('a'))).toBeNull();
    expect(stores[1]!.textContent).toBe(t('en', 'helper.tvs.webos') + t('en', 'home.storeSoon'));
    // A store has a page: "Get Lablo" leads to the hero's buttons, and no button leads to the email updates.
    expect(byId(root, 'home-get').getAttribute('href')).toBe('#get');
    expect(root.querySelector(testId('home-updates-link'))).toBeNull();
  });

  it('makes the first store with a page the main button and the next a quiet one', () => {
    const root = draw('fr', { tizen: TIZEN, webos: WEBOS });
    expect(root.querySelectorAll(testId('home-store')).map((store) => store.querySelector(tag('a'))!.getAttribute('class'))).toEqual(['landing-button', 'landing-button landing-button--quiet']);
    const onlyLg = draw('fr', { tizen: null, webos: WEBOS });
    expect(onlyLg.querySelectorAll(testId('home-store')).map((store) => store.querySelector(tag('a'))?.getAttribute('class') ?? null)).toEqual([null, 'landing-button']);
    expect(onlyLg.querySelectorAll(testId('home-store'))[1]!.textContent).toBe(t('fr', 'home.store.webos'));
  });

  // Step 100b: Android's link shows only once its address is set; the page announces nothing before it.
  it('names no Android device while its address is unset, and links it last once set, in four languages', () => {
    expect(draw('en', { tizen: TIZEN, webos: WEBOS }).querySelectorAll(testId('home-store')).map((store) => store.getAttribute('data-platform'))).toEqual(['tizen', 'webos']);
    for (const lang of ['en', 'ar', 'fr', 'es'] as const) {
      const root = draw(lang, { tizen: TIZEN, webos: null, android: ANDROID });
      const stores = root.querySelectorAll(testId('home-store'));
      expect(stores.map((store) => [store.getAttribute('data-platform'), store.getAttribute('data-soon')])).toEqual([
        ['tizen', 'false'],
        ['webos', 'true'],
        ['android', 'false'],
      ]);
      const link = stores[2]!.querySelector(tag('a'))!;
      expect([link.getAttribute('href'), link.textContent, link.getAttribute('class')]).toEqual([ANDROID, t(lang, 'home.store.android'), 'landing-button landing-button--quiet']);
    }
    // The only page there is: Android's is the main button.
    const only = draw('en', { tizen: null, webos: null, android: ANDROID });
    expect(only.querySelectorAll(testId('home-store')).map((store) => store.querySelector(tag('a'))?.getAttribute('class') ?? null)).toEqual([null, null, 'landing-button']);
  });

  it('links both stores once both have pages, in Arabic too', () => {
    const root = draw('ar', { tizen: TIZEN, webos: WEBOS });
    const links = root.querySelectorAll(testId('home-store')).map((store) => store.querySelector(tag('a')));
    expect(links.map((a) => [a?.getAttribute('href'), a?.textContent])).toEqual([
      [TIZEN, t('ar', 'home.store.tizen')],
      [WEBOS, t('ar', 'home.store.webos')],
    ]);
    expect(root.querySelector((e) => e.attrs['data-soon'] === 'true')).toBeNull();
  });

  it('names both TVs as coming soon while no store has a page (before step 34)', () => {
    const root = draw('ar', { tizen: null, webos: null });
    expect(root.querySelectorAll(testId('home-store')).map((store) => [store.getAttribute('data-platform'), store.textContent])).toEqual([
      ['tizen', t('ar', 'helper.tvs.tizen') + t('ar', 'home.storeSoon')],
      ['webos', t('ar', 'helper.tvs.webos') + t('ar', 'home.storeSoon')],
    ]);
    expect(byId(root, 'home-stores').querySelector(tag('a'))).toBeNull();
    // No store has a page: the main button and "Get Lablo" lead to the email updates, in `sub.title`'s words.
    const updates = byId(root, 'home-updates-link');
    expect([updates.getAttribute('href'), updates.getAttribute('class'), updates.textContent]).toEqual(['#updates', 'landing-button', t('ar', 'sub.title')]);
    expect(byId(root, 'home-get').getAttribute('href')).toBe('#updates');
    expect(byId(root, 'home-get').textContent).toBe(t('ar', 'home.storesTitle'));
    expect(byId(root, 'home-subscribe').getAttribute('id')).toBe('updates');
  });

  it('quotes the terms’ first section and the privacy policy’s “In short”', () => {
    expect(homeQuotes('en')).toEqual({
      what: { heading: 'What Lablo is', text: legalDoc('en', 'terms').sections[0]!.paragraphs[0] },
      privacy: legalDoc('en', 'privacy').sections[0]!.paragraphs[0],
    });
    expect(homeQuotes('en').privacy).toContain('are kept on your TV');
    expect(homeQuotes('ar').what.heading).toBe(legalDoc('ar', 'terms').sections[0]!.heading);
  });
});

/** The texts of the elements under `root` that `select` picks, in order. */
const texts = (root: El, select: (e: El) => boolean): string[] => root.querySelectorAll(select).map((e) => e.textContent);
const byClass = (name: string) => (e: El): boolean => (e.getAttribute('class') ?? '').split(' ').includes(name);

describe('the landing page in the new look (step 89d)', () => {
  for (const lang of LANGS) {
    for (const prices of [false, true]) {
      it(`draws home-words.ts' words in its order in ${lang}, ${prices ? 'with' : 'without'} prices`, () => {
        const root = draw(lang, { tizen: TIZEN, webos: null }, prices);
        const say = (key: MessageKey): string => t(lang, key, HOME_PARAMS);
        const pick = <T extends { readonly withPrices?: boolean }>(items: readonly T[]): T[] => homeItems(items, prices);
        expect(byId(root, 'home-chip').textContent).toBe(say(HOME_HERO.chip));
        expect(byId(root, 'home-note').textContent).toBe(say(HOME_HERO.note));
        expect(root.querySelector(tag('img'))!.getAttribute('alt')).toBe(say(HOME_HERO.alt));
        expect(texts(byId(root, 'home-facts'), byClass('landing-fact__title'))).toEqual(pick(HOME_FACTS).map((f) => say(f.title)));
        expect(texts(byId(root, 'home-facts'), byClass('landing-fact__text'))).toEqual(pick(HOME_FACTS).map((f) => say(f.text)));
        expect(byId(root, 'home-features').querySelector(tag('h2'))!.textContent).toBe(say('home.does.title'));
        expect(texts(root, testId('home-tile-large'))).toEqual(HOME_TILES_LARGE.map((tile) => say(tile.title) + say(tile.text)));
        expect(texts(root, testId('home-tile'))).toEqual(pick(HOME_TILES).map((tile) => say(tile.title) + say(tile.text)));
        expect(texts(root, testId('home-question'))).toEqual(pick(HOME_QUESTIONS).map((q) => say(q.title) + say(q.text)));
        // Each question opens by its <summary>, with no script.
        for (const item of root.querySelectorAll(testId('home-question'))) {
          expect(item.tag).toBe('details');
          expect(item.querySelector(tag('summary'))).not.toBeNull();
        }
        const nav = byId(root, 'home-nav');
        expect(nav.getAttribute('aria-label')).toBe(say('home.nav.label'));
        expect(nav.querySelectorAll(tag('a')).map((a) => [a.getAttribute('href'), a.textContent])).toEqual(pick(HOME_NAV).map((link) => [`#${link.section}`, say(link.label)]));
        // Every section a link leads to is on the page.
        for (const link of pick(HOME_NAV)) expect(root.querySelector((e) => e.getAttribute('id') === link.section), link.section).not.toBeNull();
        // No number typed in a sentence: each placeholder is filled.
        expect(root.textContent).not.toMatch(/\{\w+\}/);
      });
    }

    it(`shows the licence section only with prices, its numbers from LICENCE_TERMS and its link to /buy, in ${lang}`, () => {
      expect(draw(lang, { tizen: null, webos: null }, false).querySelector(testId('home-licence'))).toBeNull();
      const root = draw(lang, { tizen: null, webos: null }, true);
      const licence = byId(root, 'home-licence');
      expect(licence.getAttribute('id')).toBe('licence');
      expect(licence.querySelector(tag('h2'))!.textContent).toBe(t(lang, HOME_LICENCE.title));
      expect(licence.querySelectorAll(tag('li')).map((li) => li.textContent)).toEqual(HOME_LICENCE.lines.map((line) => t(lang, line, HOME_PARAMS)));
      expect(licence.textContent).toContain(t(lang, 'buy.refundUnknown'));
      expect(licence.textContent).toContain(String(LICENCE_TERMS.tvs));
      expect(byId(root, 'home-buy').getAttribute('href')).toBe(`/buy?lang=${lang}`);
      expect(byId(root, 'home-buy').textContent).toBe(t(lang, HOME_LICENCE.buy));
      // No price on the home page: /buy shows the visitor's.
      expect(root.querySelectorAll((e) => e.tag === 'section').map((e) => e.getAttribute('data-testid'))).toEqual(['home-hero', 'home-what', 'home-features', 'home-how', 'home-licence', 'home-privacy', 'home-questions', 'home-subscribe']);
    });

    it(`puts the skip link first, to <main>, and the TV picture in the hero, in ${lang}`, () => {
      const root = draw(lang, { tizen: null, webos: null });
      const first = root.querySelector(tag('a'))!;
      expect([first.getAttribute('data-testid'), first.getAttribute('href'), first.textContent]).toEqual(['site-skip', '#main', t(lang, 'site.skip')]);
      expect(root.querySelectorAll(tag('main')).map((m) => [m.getAttribute('id'), m.getAttribute('tabIndex') ?? m.getAttribute('tabindex')])).toEqual([['main', '-1']]);
      const hero = byId(root, 'home-hero');
      const img = hero.querySelector(tag('img'))!;
      expect([img.getAttribute('src'), img.getAttribute('class'), img.getAttribute('alt')]).toEqual([`/home/tv-${lang}.webp`, 'landing-tv__picture', t(lang, 'home.hero.alt')]);
      // The header and the footer are the site's, inside the page's root (its language and direction).
      expect(root.querySelectorAll(testId('site-header'))).toHaveLength(1);
      expect(root.querySelectorAll(testId('site-footer'))).toHaveLength(1);
      expect(root.getAttribute('class')).toBe('site landing');
    });
  }

  it('cuts a text at a sentence end for the look, keeping it whole', () => {
    expect(splitSentence('Your playlist. Your TV. Nothing in between.', true)).toEqual(['Your playlist. Your TV.', 'Nothing in between.']);
    expect(splitSentence('Your playlist. Your TV. Nothing in between.', false)).toEqual(['Your playlist.', 'Your TV. Nothing in between.']);
    expect(splitSentence('One sentence only.', true)).toEqual(['One sentence only.', '']);
    expect(splitSentence('No end', false)).toEqual(['No end', '']);
    for (const lang of LANGS) {
      const title = t(lang, 'home.hero.title');
      const [head, rest] = splitSentence(title, true);
      expect(`${head} ${rest}`, lang).toBe(title);
      expect(rest, lang).not.toBe('');
    }
  });

  it('reads the sale’s switch as /buy does: LABLO_WEB_PRICES set and not empty', () => {
    expect(HOME_PRICES_ENV).toBe(SALE_PRICES_ENV);
    expect(homeHasPrices({})).toBe(false);
    expect(homeHasPrices({ LABLO_WEB_PRICES: '' })).toBe(false);
    expect(homeHasPrices({ LABLO_WEB_PRICES: '{"*":{"currency":"USD","one":"12.99","home":"24.99"}}' })).toBe(true);
    expect(homeHasPrices({ LABLO_WEB_PRICES: 'not json' })).toBe(true);
    expect(homeHasPrices({ LABLO_STORE_TIZEN: TIZEN })).toBe(false);
  });
});
