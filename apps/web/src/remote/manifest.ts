/**
 * The phone remote as an app on the home screen (RELAY step 96x, ux-pass P3): the manifest `/r` and
 * `/h` name (`remoteApp`), served by `app/remote.webmanifest/route.ts`. It opens `/h`, this phone's
 * TVs, never the page it was added from: a QR's link (`/r#r=…&k=…`) dies with the TV's session, and
 * its fragment is a secret. Its scope is the site, so `/r`'s typed code stays in the app.
 */
import type { Metadata, MetadataRoute } from 'next';
import { t } from '../phone/catalog';
import type { Lang } from '../phone/lang';
import { dirOf } from '../phone/lang';
import { THEME } from '../ui/theme';

/** The icons' sides in pixels: the two Android asks for. */
export const REMOTE_ICON_SIZES = [192, 512] as const;

/** The manifest's address in the page's language. */
export function manifestUrl(lang: Lang): string {
  return `/remote.webmanifest?lang=${lang}`;
}

/** What `/r` and `/h` add to their metadata: the manifest, and the name iOS puts under the icon. */
export function remoteApp(lang: Lang): Pick<Metadata, 'manifest' | 'appleWebApp'> {
  return { manifest: manifestUrl(lang), appleWebApp: { capable: true, title: 'Lablo', statusBarStyle: 'black' } };
}

export function remoteManifest(lang: Lang): MetadataRoute.Manifest {
  const icon = (size: number, purpose: 'any' | 'maskable') => ({ src: `/remote-icon/${size}`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  return {
    // One app whatever its language: without an id it would be its start address, which names one.
    id: '/h',
    name: t(lang, 'install.name'),
    short_name: 'Lablo',
    description: t(lang, 'helper.meta.description'),
    lang,
    dir: dirOf(lang),
    start_url: `/h?lang=${lang}`,
    scope: '/',
    display: 'standalone',
    background_color: THEME.bg,
    theme_color: THEME.bg,
    icons: [...REMOTE_ICON_SIZES.map((size) => icon(size, 'any')), icon(512, 'maskable')],
  };
}
