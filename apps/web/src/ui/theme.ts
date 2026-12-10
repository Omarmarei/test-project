/**
 * The website's colours that code needs as values (RELAY step 89a, docs/design/site-redesign.md
 * "Tokens"): the viewport's `themeColor` and the pictures drawn at build (the icon, the Apple
 * icon, the share image). `tokens.css` holds the same values for the pages; `test/site.test.ts`
 * keeps the two equal.
 */
export const THEME = {
  bg: '#07090D',
  text: '#EEF2F7',
  accent: '#3FD0C2',
  glowTeal: 'rgba(63, 208, 194, 0.5)',
  glowViolet: 'rgba(124, 108, 255, 0.45)',
} as const;

/** The site's own address: the share image's absolute URL (`metadataBase`), on previews too. */
export const SITE_ORIGIN = 'https://lablo.net';
