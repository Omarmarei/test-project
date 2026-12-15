/**
 * The mark as an app's icon (RELAY steps 89a and 96x): on the page's ground, full bleed, for the
 * phones that round or mask it themselves. The mark takes 69% of the side, so all of it stays inside
 * the circle Android may cut (a `maskable` icon's safe zone: 80% across).
 */
import { ImageResponse } from 'next/og';
import { markDataUrl } from './mark-shapes';
import { THEME } from './theme';

/** A square PNG of `px` pixels, drawn at build. */
export function appIcon(px: number): ImageResponse {
  const mark = Math.round(px * 0.69);
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: THEME.bg }}>
      <img src={markDataUrl({ ink: THEME.text, accent: THEME.accent }, mark)} width={mark} height={mark} alt="" />
    </div>,
    { width: px, height: px },
  );
}
