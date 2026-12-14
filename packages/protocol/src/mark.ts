/**
 * Lablo's mark, provisional (RELAY step 89a, docs/design/site-redesign.md "The mark"): a rounded TV
 * outline with a dot. No Lablo logo exists yet and the trademark check is open, so the website's
 * header, icons and share image (`apps/web/src/ui/mark-shapes.ts`) and the TV's first screen
 * (`apps/tv/src/onboarding/OnboardingApp.tsx`, step 96g4) all draw these shapes: a logo swaps in
 * here. Pure data (no colours, no DOM), so both apps may read it.
 */

/** The mark's shapes on a 28-unit square: the screen's outline, the stand under it, the dot. */
export const MARK = {
  size: 28,
  stroke: 2,
  screen: { x: 3, y: 5, width: 22, height: 15, rx: 4 },
  stand: 'M10 24h8',
  dot: { cx: 20, cy: 15, r: 2 },
} as const;

/** The product's name beside the mark: Latin in every language, never translated. */
export const MARK_NAME = 'Lablo';
