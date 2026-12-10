/**
 * The Apple icon (RELAY step 89a): the provisional mark (`ui/mark-shapes.ts`) on the page's ground, full
 * bleed (iOS rounds the corners itself). A 180 px PNG drawn at build.
 */
import { ImageResponse } from 'next/og';
import { markDataUrl } from '../ui/mark-shapes';
import { THEME } from '../ui/theme';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon(): ImageResponse {
  const mark = 124;
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: THEME.bg }}>
      <img src={markDataUrl({ ink: THEME.text, accent: THEME.accent }, mark)} width={mark} height={mark} alt="" />
    </div>,
    size,
  );
}
