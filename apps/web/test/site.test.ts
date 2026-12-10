import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_CHROME, LEGAL_CONTACT, LEGAL_DRAFT_MARK, legalDoc } from '@lablo/protocol/legal';
import { phoneCsp } from '../next.config';
import { t } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import { LANG_NAMES, LANGS, otherLangs } from '../src/phone/lang';
import { Mark } from '../src/ui/Mark';
import { ICON_LOOK, MARK, markSvg } from '../src/ui/mark-shapes';
import { SiteFooter } from '../src/ui/SiteFooter';
import { SiteHeader } from '../src/ui/SiteHeader';
import { SITE_ORIGIN, THEME } from '../src/ui/theme';
import type { El } from './markup';
import { parse, tag, testId } from './markup';

/**
 * The new look's foundation (RELAY step 89a, docs/design/site-redesign.md): the tokens against the
 * spec, the values code needs against the tokens, the mark drawn the same everywhere, the font
 * files with their licences, and the header and footer drawn in four languages. `e2e/site.spec.ts`
 * checks them in a browser: the fonts from this origin, the fit, the icons.
 */

const ROOT = path.join(import.meta.dirname, '..', '..', '..');
const UI = path.join(import.meta.dirname, '..', 'src', 'ui');
const read = (file: string): string => readFileSync(file, 'utf8');

/** tokens.css' `:root` declarations, by name (the first block only: the phone's changes come after). */
function rootTokens(): Map<string, string> {
  const css = read(path.join(UI, 'tokens.css'));
  const block = /:root\s*\{([^}]*)\}/.exec(css)![1]!;
  const tokens = new Map<string, string>();
  for (const [, name, value] of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(name!, value!.trim());
  return tokens;
}

/** The spec's token table: each row's names and values, from their backticks. */
function specRows(): { readonly names: string[]; readonly values: string[] }[] {
  const spec = read(path.join(ROOT, 'docs', 'design', 'site-redesign.md'));
  const table = spec.slice(spec.indexOf('## Tokens'), spec.indexOf('- **Dark only**'));
  return table
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| Token') && !line.startsWith('|---'))
    .map((line) => {
      const [, first = '', second = ''] = line.split('|');
      const ticks = (cell: string): string[] => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
      return { names: ticks(first).filter((name) => name.startsWith('--')), values: ticks(second) };
    });
}

const same = (a: string): string => a.toLowerCase().replace(/\s+/g, ' ');

describe('the tokens (tokens.css)', () => {
  it('hold every token the spec names, with its value', () => {
    const tokens = rootTokens();
    const rows = specRows();
    // The spec's table: 14 rows, 16 named tokens (and the remote's four keys).
    expect(rows.length).toBe(14);
    expect(rows.flatMap((row) => row.names).length).toBe(16);
    const values = [...tokens.values()].map(same);
    for (const row of rows) {
      row.names.forEach((name, i) => expect(same(tokens.get(name) ?? '(missing)'), name).toBe(same(row.values[i]!)));
      // A value beyond the row's names (the glass's blur, the remote's keys): some token holds it.
      for (const extra of row.values.slice(row.names.length)) {
        const value = extra.includes(':') ? extra.slice(extra.indexOf(':') + 1).trim() : extra;
        expect(values, extra).toContain(same(value));
      }
    }
  });

  it('hold the spec’s type, space, shape and motion values', () => {
    const values = [...rootTokens().values()];
    for (const value of [
      'clamp(2.125rem, 6.2vw, 4.75rem)',
      'clamp(1.875rem, 4vw, 2.75rem)',
      '1.0625rem',
      '0.9375rem',
      '1.02',
      '1.6',
      '-0.035em',
      '-0.025em',
      ...['4px', '8px', '24px', '32px', '48px', '64px', '96px', '120px'],
      ...['1200px', '880px', '44rem'],
      ...['16px', '20px', '24px', '28px', '999px'],
      '56px',
      '400ms',
      '12px',
    ]) {
      expect(values, value).toContain(value);
    }
    const css = read(path.join(UI, 'tokens.css'));
    // 64 px between sections on a phone; Arabic with no letter-spacing and a 1.7 line.
    expect(css).toMatch(/@media \(max-width: 640px\)\s*\{\s*:root\s*\{\s*--space-section: 64px;/);
    expect(css).toMatch(/\[lang\|='ar'\]\s*\{\s*--tracking-display: 0;\s*--tracking-h2: 0;[^}]*--leading-text: 1\.7;/);
    // The type: the three faces' variables, Arabic letters falling through to Readex Pro from either stack.
    expect(rootTokens().get('--font-heading')).toBe('var(--font-face-display), var(--font-face-arabic), sans-serif');
    expect(rootTokens().get('--font-text')).toBe('var(--font-face-text), var(--font-face-arabic), sans-serif');
  });

  it('are the values code draws with (theme.ts: the viewport’s colour, the icons, the share image)', () => {
    const tokens = rootTokens();
    expect(THEME).toEqual({
      bg: tokens.get('--color-bg'),
      text: tokens.get('--color-text'),
      accent: tokens.get('--color-accent'),
      glowTeal: tokens.get('--color-glow-teal'),
      glowViolet: tokens.get('--color-glow-violet'),
    });
    expect(SITE_ORIGIN).toBe('https://lablo.net');
  });

  it('touch no page that hasn’t moved to the new look: base.css acts inside `.site` only, past `html` and `body`', () => {
    const css = read(path.join(UI, 'base.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}@]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => !s.startsWith('media'));
    expect(selectors.length).toBeGreaterThan(5);
    // (A comma inside `:where(…)` doesn't part two selectors.)
    for (const list of selectors) for (const selector of list.split(/,(?![^(]*\))/).map((s) => s.trim())) expect(['html', 'body'].includes(selector) || selector.startsWith('.site'), selector).toBe(true);
  });

  it('are declared here only: no other stylesheet gives a custom property a colour of its own (step 89h)', () => {
    const src = path.join(import.meta.dirname, '..', 'src');
    const sheets = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((file) => file.split(path.sep).join('/'))
      .filter((file) => file.endsWith('.css') && file !== 'ui/tokens.css');
    // Before step 89 these four each copied a colour block of their own (`--bg: #0b0f14` and on).
    expect(sheets).toEqual(expect.arrayContaining(['buy/buy.css', 'home/landing.css', 'legal/legal.css', 'phone/phone.css']));
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
    for (const file of sheets) {
      const css = read(path.join(src, file)).replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) expect(colour.test(value!), `${file} ${name}: ${value!.trim()}`).toBe(false);
    }
  });
});

describe('the fonts', () => {
  it('are three woff2 files in apps/web, each under 60 KB, with its SIL Open Font Licence beside it', () => {
    const dir = path.join(UI, 'fonts');
    for (const [file, licence] of [
      ['space-grotesk-latin.woff2', 'OFL-SpaceGrotesk.txt'],
      ['dm-sans-latin.woff2', 'OFL-DMSans.txt'],
      ['readex-pro-arabic.woff2', 'OFL-ReadexPro.txt'],
    ] as const) {
      expect(readFileSync(path.join(dir, file)).subarray(0, 4).toString('latin1'), file).toBe('wOF2');
      expect(statSync(path.join(dir, file)).size, file).toBeLessThan(60 * 1024);
      expect(read(path.join(dir, licence)), licence).toContain('SIL Open Font License, Version 1.1');
    }
  });

  it('keep every page’s policy as it is: `font-src` and the rest name this origin only', () => {
    expect(phoneCsp(null)).toBe(
      "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
    );
  });
});

describe('the mark (mark-shapes.ts, provisional)', () => {
  const GEOMETRY = ['x', 'y', 'width', 'height', 'rx', 'd', 'cx', 'cy', 'r', 'stroke-width'];
  /** The mark's shapes in an `<svg>` (not the icon's ground, a rect with no `x`), each as its tag and geometry. */
  const shapes = (svg: El): Record<string, string>[] =>
    svg.children
      .filter((child): child is El => typeof child !== 'string')
      .filter((child) => !(child.tag === 'rect' && child.attrs.x === undefined))
      .map((child) => ({ tag: child.tag, ...Object.fromEntries(GEOMETRY.filter((name) => child.attrs[name] !== undefined).map((name) => [name, child.attrs[name]!])) }));

  it('is drawn with the same shapes in a page and in the icons', () => {
    const page = parse(renderToStaticMarkup(createElement(Mark))).querySelector(tag('svg'))!;
    const icon = parse(markSvg(ICON_LOOK)).querySelector(tag('svg'))!;
    expect(shapes(page)).toEqual(shapes(icon));
    const { screen, dot } = MARK;
    expect(shapes(page)).toEqual([
      { tag: 'rect', x: `${screen.x}`, y: `${screen.y}`, width: `${screen.width}`, height: `${screen.height}`, rx: `${screen.rx}`, 'stroke-width': '2' },
      { tag: 'path', d: MARK.stand, 'stroke-width': '2' },
      { tag: 'circle', cx: `${dot.cx}`, cy: `${dot.cy}`, r: `${dot.r}` },
    ]);
    // In a page it is decoration in the text's colour; the icon has the page's ground behind it.
    expect(page.attrs['aria-hidden']).toBe('true');
    expect(page.querySelectorAll(tag('rect')).map((rect) => rect.attrs.stroke)).toEqual(['currentColor']);
    expect(icon.querySelectorAll(tag('rect'))[0]!.attrs).toMatchObject({ width: '28', height: '28', fill: THEME.bg });
    expect(icon.querySelector(tag('circle'))!.attrs.fill).toBe(THEME.accent);
  });
});

describe('the sample page /dev/site', () => {
  it('answers 404 on Vercel, as the other /dev routes', async () => {
    const env = process.env as Record<string, string | undefined>;
    const before = env.VERCEL;
    try {
      env.VERCEL = '1';
      const { default: Page } = await import('../src/app/dev/site/page');
      await expect(Page({ searchParams: Promise.resolve({ lang: 'en' }) })).rejects.toMatchObject({ digest: expect.stringContaining('404') });
      env.VERCEL = '';
      const drawn = draw((await Page({ searchParams: Promise.resolve({ lang: 'ar' }) })) as Parameters<typeof renderToStaticMarkup>[0]);
      expect(drawn.querySelector(testId('site-sample'))!.attrs).toMatchObject({ lang: 'ar', dir: 'rtl', class: 'site' });
    } finally {
      if (before === undefined) delete env.VERCEL;
      else env.VERCEL = before;
    }
  });
});

/** The listing's "Important" paragraph's first sentence, in its language. */
function listingImportant(lang: Lang): string {
  const listing = read(path.join(ROOT, 'docs', 'store', `listing-${lang}.md`));
  const heading = { en: '### Important', fr: '### Important', es: '### Importante', ar: '### تنبيه مهم' }[lang];
  const paragraph = listing.slice(listing.indexOf(`${heading}\n`) + heading.length + 1).split('\n')[0]!;
  return paragraph.slice(0, paragraph.indexOf('.') + 1);
}

/** Typographic apostrophes are the catalogs' (step 84e2); the listings type straight ones. */
const plainQuotes = (text: string): string => text.replace(/’/g, "'");

function draw(element: Parameters<typeof renderToStaticMarkup>[0]): El {
  // (React marks the seam between two pieces of text with an empty comment, which the reader would keep as text.)
  return parse(renderToStaticMarkup(element).split('<!-- -->').join(''));
}

describe.each(LANGS)('the header and the footer in %s', (lang) => {
  it('header: the mark and the name as a link home, the page’s own part, then the other three languages as links', () => {
    const header = draw(
      createElement(SiteHeader, { lang, switchTestId: 'page-switch', switchHref: (other: Lang) => `/page?lang=${other}` }, createElement('nav', { 'data-testid': 'page-part' })),
    ).querySelector(testId('site-header'))!;
    expect(header.tag).toBe('header');
    const home = header.querySelector(testId('site-home'))!;
    expect(home.attrs.href).toBe(`/?lang=${lang}`);
    expect(home.textContent).toBe(t(lang, 'app.name'));
    expect(home.querySelector(tag('span'))!.attrs.translate).toBe('no');
    expect(home.querySelector(tag('svg'))!.attrs['aria-hidden']).toBe('true');
    // Never the page's heading: one <h1> a page, the page's own.
    expect(header.querySelectorAll((e) => /^h[1-6]$/.test(e.tag))).toEqual([]);

    const order = header.children.filter((child): child is El => typeof child !== 'string').map((child) => child.attrs['data-testid']);
    expect(order).toEqual(['site-home', 'page-part', 'page-switch']);
    const langs = header.querySelector(testId('page-switch'))!;
    expect(langs.tag).toBe('nav');
    expect(langs.attrs['aria-label']).toBe(t(lang, 'lang.switch'));
    expect(
      langs.querySelectorAll(tag('a')).map((link) => ({ id: link.attrs['data-testid'], href: link.attrs.href, hreflang: link.attrs.hrefLang ?? link.attrs.hreflang, lang: link.attrs.lang, dir: link.attrs.dir, text: link.textContent, pill: link.attrs.class })),
    ).toEqual(
      otherLangs(lang).map((other) => ({ id: `page-switch-${other}`, href: `/page?lang=${other}`, hreflang: other, lang: other, dir: other === 'ar' ? 'rtl' : 'ltr', text: LANG_NAMES[other], pill: 'site-lang' })),
    );
  });

  it('footer: the name, the listing’s "Important" sentence, the legal pages by their titles, the contact address, no draft mark', () => {
    const footer = draw(createElement(SiteFooter, { lang, testPrefix: 'page' })).querySelector(testId('site-footer'))!;
    expect(footer.tag).toBe('footer');
    expect(footer.querySelector((e) => e.attrs.translate === 'no')!.textContent).toBe(t(lang, 'app.name'));
    const important = footer.querySelector(testId('site-important'))!.textContent;
    expect(important).toBe(t(lang, 'site.important'));
    expect(plainQuotes(important)).toBe(listingImportant(lang));

    const terms = footer.querySelector(testId('page-terms'))!;
    expect([terms.attrs.href, terms.textContent]).toEqual([`/terms?lang=${lang}`, legalDoc(lang, 'terms').title]);
    const privacy = footer.querySelector(testId('page-privacy-link'))!;
    expect([privacy.attrs.href, privacy.textContent]).toEqual([`/privacy?lang=${lang}`, legalDoc(lang, 'privacy').title]);
    const contact = footer.querySelector(testId('page-contact'))!;
    expect([contact.attrs.href, contact.attrs.dir, contact.textContent]).toEqual([`mailto:${LEGAL_CONTACT}`, 'ltr', LEGAL_CONTACT]);
    expect(footer.querySelector((e) => e.tag === 'li' && e.querySelector(testId('page-contact')) !== null)!.textContent).toBe(
      `${LEGAL_CHROME[lang].contact}${LEGAL_CHROME[lang].colon} ${LEGAL_CONTACT}`,
    );
    // No "Draft for counsel" on the website (Omar, 2026-12-10), though the text is still the draft.
    expect(footer.textContent).not.toContain(LEGAL_DRAFT_MARK[lang]);
  });
});
