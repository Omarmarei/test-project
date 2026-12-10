/**
 * The share image (RELAY step 89a): what a link to the site shows in a chat or a post. The
 * provisional mark (`ui/mark-shapes.ts`) on the page's ground with the hero's teal and violet glow, and no
 * words (the page's title travels beside it, in its own language). A 1200x630 PNG drawn at build.
 */
import { ImageResponse } from 'next/og';
import { markDataUrl } from '../ui/mark-shapes';
import { THEME } from '../ui/theme';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Lablo';

export default function OpenGraphImage(): ImageResponse {
  const mark = 260;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: THEME.bg,
        backgroundImage: `radial-gradient(circle at 38% 55%, ${THEME.glowTeal}, transparent 42%), radial-gradient(circle at 62% 45%, ${THEME.glowViolet}, transparent 42%)`,
      }}
    >
      <img src={markDataUrl({ ink: THEME.text, accent: THEME.accent }, mark)} width={mark} height={mark} alt="" />
    </div>,
    size,
  );
}
