import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LangButtons, LangLinks } from '../src/phone/LangSwitch';
import { dirOf, LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { parse, tag, testId } from './markup';

/**
 * The language switch (RELAY step 84e2): on a page in each language, the other three in `LANGS`'
 * order, each in its own name, language and direction, as links (home, buy, legal) or as buttons
 * that switch in place (phone, remote). The pages' e2e specs press them.
 */
describe('the language switch', () => {
  for (const lang of LANGS) {
    it(`on a page in ${lang}: a named <nav> of links to the other three, each in its own name, language and direction`, () => {
      const root = parse(
        renderToStaticMarkup(createElement(LangLinks, { lang, label: 'Language', className: 'x__langs', itemClassName: 'x__switch', testId: 'x-switch', href: (other) => `/x?lang=${other}` })),
      );
      const nav = root.querySelector(testId('x-switch'))!;
      expect([nav.tag, nav.getAttribute('aria-label'), nav.getAttribute('class')]).toStrictEqual(['nav', 'Language', 'x__langs']);
      expect(
        nav.querySelectorAll(tag('a')).map((link) => [link.attrs['data-testid'], link.textContent, link.attrs.href, link.attrs.hrefLang, link.attrs.lang, link.attrs.dir, link.attrs.class]),
      ).toStrictEqual(otherLangs(lang).map((other) => [`x-switch-${other}`, LANG_NAMES[other], `/x?lang=${other}`, other, other, dirOf(other), 'x__switch']));
    });

    it(`on a page in ${lang}: a named group of buttons for the other three, each in its own name, language and direction`, () => {
      const root = parse(renderToStaticMarkup(createElement(LangButtons, { lang, label: 'Language', className: 'x__langs', itemClassName: 'x__link', testId: 'lang', onPick: () => undefined })));
      const group = root.querySelector(testId('lang'))!;
      expect([group.tag, group.getAttribute('role'), group.getAttribute('aria-label'), group.getAttribute('class')]).toStrictEqual(['div', 'group', 'Language', 'x__langs']);
      expect(
        group.querySelectorAll(tag('button')).map((button) => [button.attrs['data-testid'], button.textContent, button.attrs.type, button.attrs.lang, button.attrs.dir, button.attrs.class]),
      ).toStrictEqual(otherLangs(lang).map((other) => [`lang-${other}`, LANG_NAMES[other], 'button', other, dirOf(other), 'x__link']));
    });
  }
});
