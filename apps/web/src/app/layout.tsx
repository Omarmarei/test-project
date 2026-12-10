/**
 * The web app's root layout (RELAY step 31b): the pages around the `/v1` routes. The first is the
 * phone page `/p`; the legal pages come later. `<html lang dir>` follows the browser's
 * `Accept-Language` (the phone page sets them again from its own choice once it runs).
 *
 * Since step 89a it also carries the new look's foundation: the tokens and the base styles (which
 * act only inside a page that takes the `site` class), the three font families as variables on
 * `<html>` (all three preloaded since 89d), the ground's colour, and `metadataBase` for the share
 * image's address (`opengraph-image.tsx`; the icons beside it are this folder's `icon` and
 * `apple-icon`).
 */
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { dirOf, fromAcceptLanguage } from '../phone/lang';
import { FONT_VARIABLES } from '../ui/fonts';
import { SITE_ORIGIN, THEME } from '../ui/theme';
import '../ui/tokens.css';
import '../ui/base.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  // Nothing here is for search engines: the phone page is reached from a TV's QR code.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: THEME.bg,
  colorScheme: 'dark',
};

export default async function RootLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const lang = fromAcceptLanguage((await headers()).get('accept-language')) ?? 'en';
  return (
    <html lang={lang} dir={dirOf(lang)} className={FONT_VARIABLES} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
