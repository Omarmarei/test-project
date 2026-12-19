/**
 * The touch app's tab icons (RELAY step 103b1; drawn first on the kit's page, step 102e1): 24 px
 * paths, filled with the text's colour by the tabs' CSS. touch.js holds them; the desktop loop's
 * kit page (../dev/touch-kit.tsx) draws the same.
 */
function icon(path: string) {
  return (
    <svg viewBox="0 0 24 24">
      <path d={path} />
    </svg>
  );
}

export const TOUCH_ICONS = {
  home: icon('M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z'),
  live: icon('M3 6h18v12H3zm2 2v8h14V8z'),
  guide: icon('M3 5h18v2H3zm0 6h18v2H3zm0 6h12v2H3z'),
  movies: icon('M4 4h16v16H4zm2 2v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2zm10-10v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2z'),
  search: icon('M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z'),
  // The portrait player's Back (step 103c1): points to the start side, mirrored in Arabic by touch-app.css.
  back: icon('M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z'),
} as const;
