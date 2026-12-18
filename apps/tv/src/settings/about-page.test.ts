import type { VNode } from 'preact';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DOCS, LEGAL_DRAFT_MARK, LEGAL_FACTS, legalDoc } from '@lablo/protocol/legal';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { arabicKeys } from '@lablo/protocol/legal-key-ar';
import { englishKeys } from '@lablo/protocol/legal-key-en';
import { englishLegal } from '@lablo/protocol/legal-en';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appI18n } from '../i18n';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import { LEGAL, LOADED } from '../i18n/loaded';
import { DOC_BUTTONS, DOC_SCREEN } from '../legal/doc-page';
import { DocView, paragraphPieces } from '../legal/DocPage';
import { FILE as ARABIC } from '../legal/legal-ar';
import { FILE as SPANISH } from '../legal/legal-es';
import { loadLegal } from '../legal/legal-files';
import { FILE as FRENCH } from '../legal/legal-fr';
import { legalKeys, legalText } from '../legal/legal-text';
import { ABOUT_INFO_SCREEN, ABOUT_ROWS, ABOUT_SCREEN, createAboutPage } from './about-page';
import { AboutInfoView, AboutListView, aboutRowText } from './AboutPage';
import { SETTINGS_VISIBLE } from './settings-window';

/**
 * Settings › "About Lablo" (RELAY step 40d): the pages' state (the list, the info page, a
 * document's sections with Previous, Next and Close) and the views (the draft mark on every page,
 * the contact address left to right and never translated, en-XA's pseudo-localization).
 */

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}

const propsOf = (v: unknown): Props => ((v as VNode | undefined)?.props ?? {}) as Props;
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const xa = appI18n('en-XA', { isolate: false });
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;

function setup(version?: string) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 13, visible: 7 }] });
  return { nav, page: createAboutPage(version === undefined ? { nav } : { nav, version }) };
}

describe('the about pages (RELAY step 40d)', () => {
  it('opens a list of three rows: Lablo, the terms, the privacy policy', () => {
    const { nav, page } = setup();
    expect(ABOUT_ROWS).toEqual(['info', 'terms', 'privacy']);
    page.open();
    expect(nav.snapshot()).toMatchObject({ screen: ABOUT_SCREEN, zone: 'rows', index: 0 });
    expect(nav.top.zone('rows')).toMatchObject({ count: 3 });
    expect(ABOUT_ROWS.length).toBeLessThanOrEqual(SETTINGS_VISIBLE);
  });

  it('opens the info page with one Close; Back and OK on Close go back one page each', () => {
    const { nav, page } = setup('1.2.3');
    page.open();
    nav.handle('OK');
    expect(nav.snapshot()).toMatchObject({ screen: ABOUT_INFO_SCREEN, zone: 'actions', index: 0 });
    expect(nav.top.zone('actions')).toMatchObject({ count: 1 });
    nav.handle('OK');
    expect(nav.snapshot()).toMatchObject({ screen: ABOUT_SCREEN, index: 0 });
    nav.handle('OK');
    nav.handle('BACK');
    expect(nav.snapshot().screen).toBe(ABOUT_SCREEN);
    nav.handle('BACK');
    expect(nav.snapshot().screen).toBe('settings');
    expect(page.version).toBe('1.2.3');
    expect(setup().page.version).toBeNull();
  });

  it('opens each document on its first section with three buttons', () => {
    for (let i = 1; i <= 2; i++) {
      const { nav, page } = setup();
      page.open();
      nav.top.focus('rows', i);
      nav.handle('OK');
      // On Next, never on the dimmed Previous (step 96b, V1).
      expect(nav.snapshot()).toMatchObject({ screen: DOC_SCREEN, zone: 'actions', index: 1 });
      expect(DOC_BUTTONS[1]).toBe('next');
      expect(nav.top.zone('actions')).toMatchObject({ count: DOC_BUTTONS.length });
      expect(page.docs.doc.value).toBe(i === 1 ? 'terms' : 'privacy');
      expect(page.docs.page.value).toBe(0);
      // Privacy: 15 pages since step 87h's two on a buyer's email, 16 since step 94c6's licence check, 17 since step 94e4's
      // purchase prices, 18 since step 94f2's daily totals. Terms: 11 since step 90e's country price.
      expect(page.docs.pages(page.docs.doc.value)).toBe(i === 1 ? 11 : 18);
    }
  });

  it('turns the pages with Next and Previous, stops at both ends, and closes with Close', () => {
    const { nav, page } = setup();
    page.open();
    nav.top.focus('rows', 2);
    nav.handle('OK');
    // Previous on the first page does nothing.
    nav.top.focus('actions', 0);
    nav.handle('OK');
    expect(page.docs.page.value).toBe(0);
    nav.top.focus('actions', 1);
    for (let n = 1; n <= 17; n++) {
      nav.handle('OK');
      expect(page.docs.page.value).toBe(n);
    }
    // Next on the last page does nothing.
    nav.handle('OK');
    expect(page.docs.page.value).toBe(17);
    nav.top.focus('actions', 0);
    nav.handle('OK');
    expect(page.docs.page.value).toBe(16);
    nav.top.focus('actions', 2);
    nav.handle('OK');
    expect(nav.snapshot()).toMatchObject({ screen: ABOUT_SCREEN, index: 2 });
    // A document opened again starts on its first section.
    nav.handle('OK');
    expect(page.docs.page.value).toBe(0);
  });

  it('has the same page count in both languages', () => {
    const { page } = setup();
    expect(page.docs.pages('terms')).toBe(LEGAL_DOCS.ar.terms.sections.length);
    expect(page.docs.pages('privacy')).toBe(LEGAL_DOCS.ar.privacy.sections.length);
  });
});

describe('the about views', () => {
  const buttons = (v: unknown): string[] => walk(v).filter((n) => propsOf(n)['testId'] !== undefined).map((n) => String(propsOf(n)['testId']));

  it('draws the list with the name and the line of each row, in both languages', () => {
    const view = AboutListView({ i18n: en, item: () => idle });
    expect(byTestId(view, 'about')).toHaveLength(1);
    // Step 96d (G6): the first row's own words (the title says "About Lablo"), and no version line without a version.
    expect(textOf(byTestId(view, 'about-row-info')[0])).toBe('Version and what Lablo isThe version, what Lablo is, the terms and the privacy policy');
    expect(byTestId(view, 'about-version-line')).toHaveLength(0);
    const versioned = AboutListView({ i18n: en, item: () => idle, version: '1.2.3' });
    expect(textOf(byTestId(versioned, 'about-version-line')[0])).toBe('Version 1.2.3');
    expect(textOf(byTestId(AboutListView({ i18n: ar, item: () => idle, version: '1.2.3' }), 'about-version-line')[0])).toBe('الإصدار 1.2.3');
    expect(aboutRowText(ar, 'info').name).toBe('الإصدار وما هو لابلو');
    expect(textOf(byTestId(view, 'about-row-terms')[0])).toBe('Terms of useWhat you may and may not do with Lablo');
    expect(textOf(byTestId(view, 'about-row-privacy')[0])).toBe('Privacy policyWhat stays on your TV, what is sent, and for how long');
    expect(aboutRowText(ar, 'terms').name).toBe('شروط الاستخدام');
    expect(aboutRowText(ar, 'privacy').name).toBe('سياسة الخصوصية');
    expect(aboutRowText(xa, 'terms').name).not.toBe('Terms of use');
  });

  it('draws the info page: the draft mark, the version left to right, the disclaimer and Close', () => {
    const view = AboutInfoView({ i18n: en, version: '1.2.3', button: () => idle });
    expect(textOf(byTestId(view, 'about-draft')[0])).toBe('Draft for counsel');
    expect(textOf(byTestId(view, 'about-version')[0])).toBe('Version 1.2.3');
    const address = walk(byTestId(view, 'about-version')[0]).find((n) => propsOf(n)['dir'] === 'ltr');
    expect(propsOf(address)['translate']).toBe(false);
    expect(textOf(view)).toContain('It provides no channels, films or other content');
    expect(buttons(view)).toEqual(['about-close']);
    expect(byTestId(AboutInfoView({ i18n: en, version: null, button: () => idle }), 'about-version')).toHaveLength(0);
    const arView = AboutInfoView({ i18n: ar, version: '1.2.3', button: () => idle });
    expect(textOf(byTestId(arView, 'about-draft')[0])).toBe(LEGAL_DRAFT_MARK.ar);
    expect(textOf(arView)).toContain('لابلو مشغّل');
    // GeoNames' credit (step 69c2: cities.js ships its data), after the disclaimer.
    expect(textOf(byTestId(view, 'about-credits')[0])).toBe('City names and coordinates: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtered and changed by Lablo; provided as is.');
    expect(textOf(view).indexOf('GeoNames')).toBeGreaterThan(textOf(view).indexOf('It provides no channels'));
    expect(textOf(byTestId(arView, 'about-credits')[0])).toContain('GeoNames');
  });

  it('draws the TV ID left to right under the version once the TV has one (step 94c4)', () => {
    expect(byTestId(AboutInfoView({ i18n: en, version: '1.2.3', button: () => idle }), 'about-tv-id')).toHaveLength(0);
    const view = AboutInfoView({ i18n: en, version: '1.2.3', tvId: '7KQ-2MD-X9F', button: () => idle });
    expect(textOf(byTestId(view, 'about-tv-id')[0])).toBe('TV number 7KQ-2MD-X9F');
    const id = walk(byTestId(view, 'about-tv-id')[0]).find((n) => propsOf(n)['dir'] === 'ltr');
    expect(textOf(id)).toBe('7KQ-2MD-X9F');
    expect(propsOf(id)['translate']).toBe(false);
    const order = walk(view)
      .map((one) => propsOf(one)['data-testid'])
      .filter((one) => one === 'about-version' || one === 'about-tv-id');
    expect(order).toEqual(['about-version', 'about-tv-id']);
    expect(textOf(byTestId(AboutInfoView({ i18n: ar, version: '1.2.3', tvId: '7KQ-2MD-X9F', button: () => idle }), 'about-tv-id')[0])).toBe('رقم التلفاز 7KQ-2MD-X9F');
  });

  it('reads the TV ID from main’s licence view at each paint (step 94c4)', () => {
    const held: { id?: string } = {};
    const nav = createNavigator({ root: { id: 'settings', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 1 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined });
    const page = createAboutPage({ nav, tvId: () => held.id });
    expect(page.tvId()).toBeNull();
    held.id = '7KQ-2MD-X9F';
    expect(page.tvId()).toBe('7KQ-2MD-X9F');
    expect(createAboutPage({ nav }).tvId()).toBeNull();
  });

  it("draws a document's section: the title, the draft mark, the heading, the paragraphs, the page counter and three buttons", () => {
    const view = DocView({ i18n: en, doc: 'privacy', page: 2, pages: 7, button: () => idle });
    expect(textOf(byTestId(view, 'about-doc-title')[0])).toBe('Privacy policy');
    expect(textOf(byTestId(view, 'about-draft')[0])).toBe('Draft for counsel');
    const section = legalDoc('en', 'privacy').sections[2]!;
    expect(textOf(byTestId(view, 'about-heading')[0])).toBe(section.heading);
    expect(textOf(view)).toContain(section.paragraphs[0]!);
    expect(textOf(byTestId(view, 'about-page-of')[0])).toBe('Page 3 of 7');
    expect(buttons(view)).toEqual(['about-previous', 'about-next', 'about-close']);
    // The contact address, on the terms' infringement page, is left to right and never translated.
    const notice = DocView({ i18n: en, doc: 'terms', page: 9, pages: 11, button: () => idle });
    const addresses = walk(notice).filter((n) => String(propsOf(n)['class']) === 'help__address');
    expect(addresses.map((n) => [textOf(n), propsOf(n)['dir'], propsOf(n)['translate']])).toEqual([[LEGAL_CONTACT, 'ltr', false]]);
    const arView = DocView({ i18n: ar, doc: 'terms', page: 0, pages: 6, button: () => idle });
    expect(textOf(byTestId(arView, 'about-heading')[0])).toBe(legalDoc('ar', 'terms').sections[0]!.heading);
    expect(textOf(byTestId(arView, 'about-page-of')[0])).toBe('صفحة 1 من 6');
  });

  it('dims Previous on the first page and Next on the last', () => {
    const disabled = (view: unknown, id: string): unknown => propsOf(walk(view).find((n) => propsOf(n)['testId'] === id))['disabled'];
    const first = DocView({ i18n: en, doc: 'terms', page: 0, pages: 6, button: () => idle });
    expect(disabled(first, 'about-previous')).toBe(true);
    expect(disabled(first, 'about-next')).toBe(false);
    const last = DocView({ i18n: en, doc: 'terms', page: 5, pages: 6, button: () => idle });
    expect(disabled(last, 'about-previous')).toBe(false);
    expect(disabled(last, 'about-next')).toBe(true);
  });

  it('keeps the contact address whole in en-XA while the words around it are pseudo-localized', () => {
    const paragraph = legalDoc('en', 'terms').sections[9]!.paragraphs[0]!;
    const pieces = paragraphPieces(xa, paragraph);
    const address = pieces.filter((p) => p.address);
    expect(address).toEqual([{ text: LEGAL_CONTACT, address: true }]);
    expect(pieces.map((p) => p.text).join('')).not.toBe(paragraph);
    // The words on both sides of the address are pseudo-localized, each on its own.
    const at = paragraph.indexOf(LEGAL_CONTACT);
    expect(pieces).toHaveLength(3);
    expect(pieces[0]!.text).not.toBe(paragraph.slice(0, at));
    expect(pieces[0]!.text.length).toBeGreaterThan(at);
    expect(pieces[2]!.text).not.toBe(paragraph.slice(at + LEGAL_CONTACT.length));
    const plain = paragraphPieces(en, paragraph);
    expect(plain.map((p) => p.text).join('')).toBe(paragraph);
    // A paragraph without the address is one piece.
    expect(paragraphPieces(en, 'No address here.')).toEqual([{ text: 'No address here.', address: false }]);
    // The address at the very start and the very end.
    expect(paragraphPieces(en, LEGAL_CONTACT)).toEqual([{ text: LEGAL_CONTACT, address: true }]);
    expect(paragraphPieces(en, `Write to ${LEGAL_CONTACT}`)).toEqual([
      { text: 'Write to ', address: false },
      { text: LEGAL_CONTACT, address: true },
    ]);
    expect(paragraphPieces(en, `${LEGAL_CONTACT} now`)).toEqual([
      { text: LEGAL_CONTACT, address: true },
      { text: ' now', address: false },
    ]);
  });

  it("names its rows, its pages' buttons and the support button with the catalog's own words, in every language (step 84e3)", () => {
    LOADED.fr = FR;
    LOADED.es = ES;
    try {
      const NB = String.fromCharCode(0xa0);
      const fr = appI18n('fr-CA', { isolate: false });
      const es = appI18n('es-US', { isolate: false });
      for (const [lang, i18n] of [['en', en], ['ar', ar], ['fr', fr], ['es', es]] as const) {
        const chrome = LEGAL_CHROME[lang];
        expect(chrome.about, lang).toBe(i18n.t('settings.about'));
        expect(chrome.close, lang).toBe(i18n.t('action.close'));
      }
      expect(legalDoc('fr', 'privacy').sections[8]!.paragraphs[0]).toContain(`«${NB}${fr.t('settings.report')}${NB}»`);
      expect(legalDoc('es', 'privacy').sections[8]!.paragraphs[0]).toContain(`“${es.t('settings.report')}”`);
      // The settings each text sends the viewer to are the catalog's Settings.
      expect(legalDoc('fr', 'privacy').sections[2]!.paragraphs[1]).toContain('dans les Paramètres');
      expect(fr.t('settings.title')).toBe('Paramètres');
      expect(legalDoc('es', 'privacy').sections[2]!.paragraphs[1]).toContain('en Configuración');
      expect(es.t('settings.title')).toBe('Configuración');
    } finally {
      delete LOADED.fr;
      delete LOADED.es;
    }
  });

  it("quotes the screen's own words: the support button's name, and the consent screen's row for the policy", () => {
    expect(legalDoc('en', 'privacy').sections[8]!.paragraphs[0]).toContain(`"${en.t('settings.report')}"`);
    expect(legalDoc('ar', 'privacy').sections[8]!.paragraphs[0]).toContain(`«${ar.t('settings.report')}»`);
    expect(en.t('onboarding.policyNote')).toBe(`The privacy policy is in ${en.t('settings.title')}, under "${en.t('settings.about')}".`);
    expect(ar.t('onboarding.policyNote')).toContain(`«${ar.t('settings.about')}»`);
    expect(en.t('settings.about')).toBe('About Lablo');
  });

  // (The consent no longer names the licence ID, the trial says it: step 96y, S5. The policy still does.)
  it('names the licence ID and the setup steps in the reports in the privacy policy (step 85a2), and the policy\'s place on the consent screen', () => {
    LOADED.fr = FR;
    LOADED.es = ES;
    try {
      const fr = appI18n('fr-CA', { isolate: false });
      const es = appI18n('es-US', { isolate: false });
      // [language, the catalog, the policy's words for the licence ID, and its heading for the setup steps]
      const SAID = [
        ['en', en, 'licence ID', 'setup steps'],
        ['ar', ar, 'معرّف ترخيص', 'خطوات الإعداد'],
        ['fr', fr, 'ID de licence', 'étapes de configuration'],
        ['es', es, 'ID de licencia', 'pasos de configuración'],
      ] as const;
      for (const [lang, i18n, licenceId, heading] of SAID) {
        const privacy = legalDoc(lang, 'privacy').sections;
        expect(privacy[2]!.paragraphs[0], lang).toContain(licenceId);
        expect(i18n.t('onboarding.policyNote'), lang).toContain(i18n.t('settings.about'));
        expect(privacy[7]!.heading.toLowerCase(), lang).toContain(heading.toLowerCase());
      }
    } finally {
      delete LOADED.fr;
      delete LOADED.es;
    }
  });
});

describe("the about pages in the page's language (RELAY step 84e1: each language's text is a file of its own)", () => {
  const kept = { en: LEGAL.en, ar: LEGAL.ar };
  afterEach(() => {
    LEGAL.en = kept.en;
    LEGAL.ar = kept.ar;
    delete LEGAL.fr;
    delete LEGAL.es;
    delete LOADED.fr;
    delete LOADED.es;
  });

  it('reads French and Spanish in their own words once their files have brought them (step 84e3), the draft mark and the buttons too', () => {
    LOADED.fr = FR;
    LOADED.es = ES;
    LEGAL.fr = FRENCH;
    LEGAL.es = SPANISH;
    for (const [tag, lang] of [['fr-CA', 'fr'], ['es-US', 'es']] as const) {
      const i18n = appI18n(tag, { isolate: false });
      expect(i18n.locale.language, tag).toBe(lang);
      expect(legalText(i18n.locale.language).lang).toBe(lang);
      expect(legalText(i18n.locale.language).docs).toEqual(LEGAL_DOCS[lang]);
      const view = DocView({ i18n, doc: 'terms', page: 1, pages: 6, button: () => idle });
      expect(textOf(byTestId(view, 'about-doc-title')[0]), tag).toBe(legalDoc(lang, 'terms').title);
      expect(textOf(byTestId(view, 'about-heading')[0]), tag).toBe(legalDoc(lang, 'terms').sections[1]!.heading);
      expect(textOf(byTestId(view, 'about-draft')[0]), tag).toBe(LEGAL_DRAFT_MARK[lang]);
      expect(textOf(byTestId(view, 'about-page-of')[0]), tag).toBe(LEGAL_CHROME[lang].pageOf(2, 6));
      // The buttons are the text's own words, the catalog's in its language.
      const label = (id: string): unknown => propsOf(walk(view).find((v) => propsOf(v)['testId'] === id))['label'];
      expect(label('about-close'), tag).toBe(i18n.t('action.close'));
      expect(label('about-next'), tag).toBe(LEGAL_CHROME[lang].next);
      expect(label('about-previous'), tag).toBe(LEGAL_CHROME[lang].previous);
      expect(aboutRowText(i18n, 'privacy').name, tag).toBe(LEGAL_CHROME[lang].privacy);
      const info = AboutInfoView({ i18n, version: null, button: () => idle });
      expect(textOf(byTestId(info, 'about-draft')[0]), tag).toBe(LEGAL_DRAFT_MARK[lang]);
    }
    expect(textOf(byTestId(DocView({ i18n: appI18n('fr-CA', { isolate: false }), doc: 'privacy', page: 0, pages: 8, button: () => idle }), 'about-doc-title')[0])).toBe('Politique de confidentialité');
  });

  it('reads English in French and Spanish until their files have brought their text, the draft mark too', () => {
    LOADED.fr = FR;
    LOADED.es = ES;
    for (const tag of ['fr-CA', 'es-US']) {
      const i18n = appI18n(tag, { isolate: false });
      expect(i18n.locale.language, tag).toBe(tag.slice(0, 2));
      expect(legalText(i18n.locale.language).lang).toBe('en');
      const view = DocView({ i18n, doc: 'terms', page: 0, pages: 6, button: () => idle });
      expect(textOf(byTestId(view, 'about-doc-title')[0]), tag).toBe('Terms of use');
      expect(textOf(byTestId(view, 'about-draft')[0]), tag).toBe(LEGAL_DRAFT_MARK.en);
      expect(aboutRowText(i18n, 'privacy').name, tag).toBe('Privacy policy');
    }
  });

  it("reads a language's own text once its file has brought one, and English's until then (the draft mark follows the text)", () => {
    LOADED.fr = FR;
    const fr = appI18n('fr-CA', { isolate: false });
    LEGAL.fr = {
      keys: englishKeys,
      texts: (facts) => {
        const english = englishLegal(facts);
        return { lang: 'en', chrome: english.chrome, docs: { terms: { title: 'MARK-TERMS', sections: english.docs.terms.sections }, privacy: english.docs.privacy } };
      },
    };
    expect(textOf(byTestId(DocView({ i18n: fr, doc: 'terms', page: 0, pages: 6, button: () => idle }), 'about-doc-title')[0])).toBe('MARK-TERMS');
    // Arabic before ar.js has brought its text: English's, with English's mark.
    delete LEGAL.ar;
    const view = DocView({ i18n: ar, doc: 'privacy', page: 0, pages: 8, button: () => idle });
    expect(textOf(byTestId(view, 'about-doc-title')[0])).toBe('Privacy policy');
    expect(textOf(byTestId(view, 'about-draft')[0])).toBe('Draft for counsel');
    expect(textOf(byTestId(AboutInfoView({ i18n: ar, version: null, button: () => idle }), 'about-draft')[0])).toBe('Draft for counsel');
    LEGAL.ar = ARABIC;
    expect(textOf(byTestId(AboutInfoView({ i18n: ar, version: null, button: () => idle }), 'about-draft')[0])).toBe(LEGAL_DRAFT_MARK.ar);
  });

  it("writes each text from the facts the web's pages quote, and counts the pages from English's", () => {
    expect(legalText('en').docs).toEqual(LEGAL_DOCS.en);
    expect(legalText('ar').docs).toEqual(LEGAL_DOCS.ar);
    LEGAL.fr = FRENCH;
    LEGAL.es = SPANISH;
    expect(legalText('fr').docs).toEqual(LEGAL_DOCS.fr);
    expect(legalText('es').docs).toEqual(LEGAL_DOCS.es);
    expect(setup().page.docs.pages('privacy')).toBe(LEGAL_DOCS.en.privacy.sections.length);
    LEGAL.en = {
      keys: englishKeys,
      texts: (facts) => {
        const english = englishLegal(facts);
        return { lang: 'en', chrome: english.chrome, docs: { terms: english.docs.terms, privacy: { title: 'x', sections: english.docs.privacy.sections.slice(0, 3) } } };
      },
    };
    expect(setup().page.docs.pages('privacy')).toBe(3);
  });

  it('shows an empty page, never a crash, with no text at all (main keeps English before Settings opens, so it never happens)', () => {
    delete LEGAL.en;
    delete LEGAL.ar;
    const view = DocView({ i18n: ar, doc: 'terms', page: 0, pages: 0, button: () => idle });
    expect(textOf(byTestId(view, 'about-doc-title')[0])).toBe('');
    expect(textOf(byTestId(view, 'about-heading')[0])).toBe('');
    expect(textOf(byTestId(view, 'about-page-of')[0])).toBe('');
    expect(setup().page.docs.pages('terms')).toBe(0);
    // (The first row's name is the TV catalog's own since step 96d, G6: no legal text needed for it.)
    expect(aboutRowText(en, 'info')).toEqual({ name: 'Version and what Lablo is', hint: '' });
    expect(legalText('en').lang).toBe('en');
  });

  it("loads a language's file once, into what the pages read; the key points with it", async () => {
    delete LEGAL.ar;
    delete LEGAL.fr;
    expect(legalText('fr').lang).toBe('en');
    await loadLegal('fr');
    expect(LEGAL.fr).toBe(FRENCH);
    expect(legalText('fr').lang).toBe('fr');
    const own = { ...ARABIC };
    LEGAL.ar = own;
    await loadLegal('ar');
    expect(LEGAL.ar).toBe(own);
    expect(legalKeys('ar')!.points[0]).toBe(arabicKeys(LEGAL_FACTS).points[0]);
    delete LEGAL.ar;
    delete LEGAL.en;
    expect(legalKeys('ar')).toBeNull();
    expect(legalText('ar').docs.terms.sections).toEqual([]);
  });

  it('opens the list once the text is in: not over another screen, and not at all when it does not load', async () => {
    const { nav } = setup();
    let end: { in(): void; out(): void } | null = null;
    const page = createAboutPage({ nav, texts: () => new Promise<void>((resolve, reject) => (end = { in: resolve, out: () => reject(new Error('gone')) })), language: () => 'ar' });
    const told = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    page.open();
    expect(nav.snapshot().screen).toBe('settings');
    end!.in();
    await Promise.resolve();
    await Promise.resolve();
    expect(nav.snapshot().screen).toBe(ABOUT_SCREEN);
    nav.handle('BACK');
    page.open();
    nav.handle('BACK');
    end!.in();
    await Promise.resolve();
    await Promise.resolve();
    expect(nav.snapshot().screen).toBe('live');
    page.open();
    end!.out();
    await Promise.resolve();
    await Promise.resolve();
    expect(nav.snapshot().screen).toBe('live');
    expect(told).toHaveBeenCalledTimes(1);
    told.mockRestore();
  });
});
