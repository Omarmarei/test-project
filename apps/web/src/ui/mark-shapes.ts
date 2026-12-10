/**
 * Lablo's mark, provisional (RELAY step 89a, docs/design/site-redesign.md "The mark"): a rounded TV
 * outline with a teal dot. No Lablo logo exists yet and the trademark check is open, so the
 * header's mark (`Mark.tsx`), the icon, the Apple icon and the share image all draw from this one
 * file: a logo swaps in here.
 */
import { THEME } from './theme';

/** The mark's shapes on a 28-unit square. */
export const MARK = {
  size: 28,
  stroke: 2,
  screen: { x: 3, y: 5, width: 22, height: 15, rx: 4 },
  stand: 'M10 24h8',
  dot: { cx: 20, cy: 15, r: 2 },
} as const;

export interface MarkLook {
  /** The outline's colour. */
  readonly ink: string;
  /** The dot's colour. */
  readonly accent: string;
  /** A rounded square behind the mark (the icons), or none. */
  readonly ground?: string;
}

/** The icons' look: the page's ground, its text colour and its accent. */
export const ICON_LOOK: MarkLook = { ink: THEME.text, accent: THEME.accent, ground: THEME.bg };

/** The mark as an SVG document of `px` pixels square: the icon's file, and the pictures' source. */
export function markSvg(look: MarkLook, px: number = MARK.size): string {
  const { screen, dot } = MARK;
  const ground = look.ground === undefined ? '' : `<rect width="${MARK.size}" height="${MARK.size}" rx="6" fill="${look.ground}"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${MARK.size} ${MARK.size}" fill="none">`,
    ground,
    `<rect x="${screen.x}" y="${screen.y}" width="${screen.width}" height="${screen.height}" rx="${screen.rx}" stroke="${look.ink}" stroke-width="${MARK.stroke}"/>`,
    `<path d="${MARK.stand}" stroke="${look.ink}" stroke-width="${MARK.stroke}" stroke-linecap="round"/>`,
    `<circle cx="${dot.cx}" cy="${dot.cy}" r="${dot.r}" fill="${look.accent}"/>`,
    '</svg>',
  ].join('');
}

/** The mark as a `data:` URL, for the pictures drawn at build. */
export function markDataUrl(look: MarkLook, px?: number): string {
  return `data:image/svg+xml,${encodeURIComponent(markSvg(look, px))}`;
}
