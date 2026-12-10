/**
 * The website's three families (RELAY step 89a, docs/design/site-redesign.md "Type"), from woff2
 * files in `./fonts` with their SIL Open Font Licence texts beside them: Google Fonts' own subsets
 * of each, so a page asks no other host for a font and `font-src 'self'` stays as it is.
 * - Space Grotesk 700, Latin: headings.
 * - DM Sans 400 to 700 (variable), Latin: text, French and Spanish included.
 * - Readex Pro 400 to 700 (variable), Arabic: the Arabic letters of either stack.
 * Each file holds one script and says so in its `unicode-range`, so a browser fetches the one a
 * page's letters need, and an Arabic letter falls through the Latin face to Readex Pro (tokens.css'
 * stacks). Hence no metric-matched fallback either (`adjustFontFallback: false`): its local Arial
 * would take the Arabic letters before Readex Pro does.
 *
 * Only the root layout imports this module: `next/font` runs in Next's compiler, not in Vitest. The
 * families are offered as CSS variables on `<html>`, and since 89d all three are preloaded on every
 * page (the root layout's import): a page in the new look draws each one (the language switch names
 * Arabic on a Latin page and the others on the Arabic page), so a preload adds no byte there and
 * only fetches the file sooner. The pages still in the old look until 89e-89g fetch them unused.
 */
import localFont from 'next/font/local';

export const displayFace = localFont({
  src: './fonts/space-grotesk-latin.woff2',
  weight: '700',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  variable: '--font-face-display',
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

export const textFace = localFont({
  src: './fonts/dm-sans-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  variable: '--font-face-text',
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

export const arabicFace = localFont({
  src: './fonts/readex-pro-arabic.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  variable: '--font-face-arabic',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+102E0-102FB, U+10E60-10E7E, U+10EC2-10EC7, U+10EC9-10EEE, U+10EF0-10EFF, U+1EE00-1EE03, U+1EE05-1EE1F, U+1EE21-1EE22, U+1EE24, U+1EE27, U+1EE29-1EE32, U+1EE34-1EE37, U+1EE39, U+1EE3B, U+1EE42, U+1EE47, U+1EE49, U+1EE4B, U+1EE4D-1EE4F, U+1EE51-1EE52, U+1EE54, U+1EE57, U+1EE59, U+1EE5B, U+1EE5D, U+1EE5F, U+1EE61-1EE62, U+1EE64, U+1EE67-1EE6A, U+1EE6C-1EE72, U+1EE74-1EE77, U+1EE79-1EE7C, U+1EE7E, U+1EE80-1EE89, U+1EE8B-1EE9B, U+1EEA1-1EEA3, U+1EEA5-1EEA9, U+1EEAB-1EEBB, U+1EEF0-1EEF1',
    },
  ],
});

/** The three families' variables, for `<html>`'s class. */
export const FONT_VARIABLES = [displayFace.variable, textFace.variable, arabicFace.variable].join(' ');
