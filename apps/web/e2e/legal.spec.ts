import type { Page } from '@playwright/test';
import { LEGAL_CONTACT, LEGAL_DRAFT_MARK, LEGAL_UPDATED, legalDoc } from '@lablo/protocol/legal';
import type { LegalDocId } from '@lablo/protocol/legal';
import { misfits } from '../../../e2e/text-fit';
import type { Lang } from '../src/phone/lang';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { sharedLines, siteChrome } from './link-pages';
import { BUILT_CSP, expect, shot, test } from './support';

/**
 * The legal pages `/terms` and `/privacy` against `next start` (RELAY step 40d's "Done when"): each
 * document in each of the site's languages, from `?lang=` and from `Accept-Language`, no draft
 * mark (Omar, 2026-12-10; the TV keeps its own), the TV's own words (one source), the policy
 * headers, and nothing asked of another host (the `requests` fixture checks). Each language reads
 * its own text (French and Spanish since step 84e3; English's until then). Each page fits a Pixel
 * 7's width and a 320 px phone's (step 84e2: the switch's three links). Since step 89f, in the
 * site's new look: its header and footer, a hairline above each section.
 */

const DOCS: readonly LegalDocId[] = ['terms', 'privacy'];

/**
 * The targets on a line of their own under 48 px either way (step 89f): the other document's link,
 * the header's and the footer's links, as `testid-or-class w×h`. Not the links inside the text's
 * sentences (the contact address), which are as tall as their line.
 */
function smallTaps(page: Page): Promise<string[]> {
  return page
    .getByTestId('legal')
    .locator('.site-page__back, .site-lang, .site-header__home, .site-footer__link')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.width >= 47.5 && box.height >= 47.5) return [];
        return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/** No text out of its box, no small tap, no own-line link sharing a line and no sideways scroll at a Pixel 7's width and a 320 px phone's, with a shot of each. */
async function fits(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  const found: Record<string, unknown> = {};
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: size.height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const list = await misfits(page, '[data-testid=legal]');
    if (list.length > 0) found[`${name}-${width}`] = list;
    const small = await smallTaps(page);
    if (small.length > 0) found[`${name}-${width}-taps`] = small;
    const shared = await sharedLines(page, '[data-testid=legal]');
    if (shared.length > 0) found[`${name}-${width}-shared`] = shared;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) found[`${name}-${width}-scroll`] = wide;
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
  expect(found).toEqual({});
}

for (const id of DOCS) {
  for (const lang of LANGS) {
    test(`/${id}?lang=${lang}: the whole document, no draft mark, the direction, the headers`, async ({ page }) => {
      const answer = await page.goto(`/${id}?lang=${lang}`);
      expect(answer?.status()).toBe(200);
      expect(answer?.headers()['content-security-policy']).toBe(BUILT_CSP);
      expect(answer?.headers()['referrer-policy']).toBe('no-referrer');
      expect(answer?.headers()['x-content-type-options']).toBe('nosniff');

      // The text is in the page's own language (step 84e3).
      const text = lang;
      const root = page.getByTestId('legal');
      await expect(root).toHaveAttribute('lang', text);
      await expect(root).toHaveAttribute('data-text-lang', lang);
      await expect(root).toHaveAttribute('dir', text === 'ar' ? 'rtl' : 'ltr');
      await expect(root).toHaveAttribute('data-doc', id);
      await expect(root).toHaveAttribute('data-lang', lang);
      const doc = legalDoc(text, id);
      await expect(page.getByTestId('legal-title')).toHaveText(doc.title);
      await expect(page).toHaveTitle(`${doc.title} · Lablo`);
      // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
      await expect(page.locator('body')).not.toContainText(LEGAL_DRAFT_MARK[text]);
      await expect(root).toContainText(LEGAL_UPDATED);

      // Every section, in order, with its words.
      const sections = page.getByTestId('legal-section');
      await expect(sections).toHaveCount(doc.sections.length);
      for (let i = 0; i < doc.sections.length; i++) {
        const section = doc.sections[i]!;
        await expect(sections.nth(i).locator('h2')).toHaveText(section.heading);
        await expect(sections.nth(i).locator('p')).toHaveCount(section.paragraphs.length);
        for (const paragraph of section.paragraphs) await expect(sections.nth(i)).toContainText(paragraph);
      }

      // A hairline above each section (legal.css), in the site's line colour.
      const lines = await sections.evaluateAll((list) =>
        list.map((section) => {
          const probe = section.appendChild(document.createElement('i'));
          probe.style.color = 'var(--color-line)';
          const line = getComputedStyle(probe).color;
          probe.remove();
          const style = getComputedStyle(section);
          return `${style.borderTopStyle} ${style.borderTopWidth} ${style.borderTopColor === line}`;
        }),
      );
      expect(lines).toEqual(doc.sections.map(() => 'solid 1px true'));

      // The contact address is a left-to-right mail link, not for a translator.
      const mail = root.locator(`a[href="mailto:${LEGAL_CONTACT}"]`).first();
      await expect(mail).toHaveAttribute('dir', 'ltr');
      await expect(mail).toHaveAttribute('translate', 'no');
      await expect(mail).toHaveText(LEGAL_CONTACT);

      // The site's header and footer (step 89f): the switch keeps this document, the footer ends the page.
      await siteChrome(page, '[data-testid=legal]', { switch: 'legal-switch', foot: 'legal-foot' }, lang, `/${id}`);

      // Found and indexed: the page's own robots tag replaces the layout's noindex.
      const robots = await page.locator('meta[name="robots"]').getAttribute('content');
      expect(robots).toContain('index');
      expect(robots).not.toContain('noindex');
      await fits(page, `legal-${id}-${lang}`);
    });
  }

  test(`/${id}: the browser's language (its Accept-Language) picks the language, ?lang= overrides it, English is the default`, async ({ browser, baseURL }) => {
    const open = async (locale: string, query: string) => {
      const context = await browser.newContext({ baseURL: baseURL!, locale });
      const page = await context.newPage();
      await page.goto(`/${id}${query}`);
      const lang = await page.getByTestId('legal').getAttribute('data-lang');
      await context.close();
      return lang;
    };
    expect(await open('ar-SA', '')).toBe('ar');
    expect(await open('ar-SA', '?lang=en')).toBe('en');
    expect(await open('fr-FR', '')).toBe('fr');
    expect(await open('es-MX', '')).toBe('es');
    expect(await open('de-DE', '')).toBe('en');
    expect(await open('en-US', '?lang=ar')).toBe('ar');
    // Anything else in `?lang=` is ignored.
    expect(await open('ar', '?lang=zz')).toBe('ar');
  });

  test(`/${id}: the language switch offers the other three, each in its own name, and the link to the other document keeps the language`, async ({ page }) => {
    // The document on show, which the switch keeps.
    const switchTo = async (doc: LegalDocId, from: Lang, to: Lang): Promise<void> => {
      const group = page.getByTestId('legal-switch');
      await expect(group.locator('a')).toHaveText(otherLangs(from).map((other) => LANG_NAMES[other]));
      const link = page.getByTestId(`legal-switch-${to}`);
      await expect(link).toHaveAttribute('lang', to);
      await expect(link).toHaveAttribute('hreflang', to);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/${doc}\\?lang=${to}$`));
      await expect(page.getByTestId('legal')).toHaveAttribute('data-doc', doc);
      await expect(page.getByTestId('legal')).toHaveAttribute('data-lang', to);
      await expect(page.getByTestId('legal')).toHaveAttribute('lang', to);
      await expect(page.getByTestId('legal-title')).toHaveText(legalDoc(to, doc).title);
    };
    await page.goto(`/${id}?lang=en`);
    const other: LegalDocId = id === 'terms' ? 'privacy' : 'terms';
    await expect(page.getByTestId('legal-other')).toHaveText(legalDoc('en', other).title);
    await switchTo(id, 'en', 'ar');
    await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('ar', id).title);
    // The other document opens in the language being read.
    await page.getByTestId('legal-other').click();
    await expect(page).toHaveURL(new RegExp(`/${other}\\?lang=ar$`));
    await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('ar', other).title);
    await switchTo(other, 'ar', 'fr');
    // French reads its own text (step 84e3), and keeps French on the way to the other document.
    await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('fr', other).title);
    await expect(page.getByTestId('legal-other')).toHaveText(legalDoc('fr', id).title);
    await page.getByTestId('legal-other').click();
    await expect(page).toHaveURL(new RegExp(`/${id}\\?lang=fr$`));
    await expect(page.getByTestId('legal-title')).toHaveText(legalDoc('fr', id).title);
    await switchTo(id, 'fr', 'es');
    await switchTo(id, 'es', 'en');
  });
}

test('the pages need no script to read: the whole text is in the HTML the server sends', async ({ request }) => {
  for (const id of DOCS) {
    const html = await (await request.get(`/${id}?lang=en`)).text();
    for (const section of legalDoc('en', id).sections) {
      // (The HTML escapes quotes and apostrophes: those headings are read in the DOM test above.)
      if (section.heading.indexOf("'") === -1 && section.heading.indexOf('"') === -1) expect(html).toContain(section.heading);
    }
  }
});
