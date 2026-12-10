/**
 * The site's icon (RELAY step 89a): the provisional mark (`ui/mark-shapes.ts`) on the page's ground, as
 * SVG, so it stays sharp at any size and reads on a light tab as on a dark one. Drawn at build.
 */
import { ICON_LOOK, markSvg } from '../ui/mark-shapes';

export const contentType = 'image/svg+xml';

export default function Icon(): Response {
  return new Response(markSvg(ICON_LOOK), { headers: { 'content-type': contentType } });
}
