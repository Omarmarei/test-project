/**
 * The Apple icon (RELAY step 89a): the provisional mark (`ui/mark-shapes.ts`) on the page's ground, full
 * bleed (iOS rounds the corners itself). A 180 px PNG drawn at build.
 */
import type { ImageResponse } from 'next/og';
import { appIcon } from '../ui/app-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon(): ImageResponse {
  return appIcon(size.width);
}
