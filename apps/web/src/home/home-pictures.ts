/**
 * The hero's pictures (RELAY step 89c, docs/design/site-redesign.md "The app on a TV"): real
 * captures of the TV app's live screen at 1920x1080, one per site language, in AVIF and WebP.
 *
 * They are files in `apps/web/public/home/`, served as they are from this site (`img-src 'self'`):
 * no image optimizer, since they are already sized and encoded. `pnpm hero:pictures`
 * (e2e/hero-shots.spec.ts) captures and encodes them again; apps/web/test/home-pictures.test.ts
 * pins each file's size, format and dimensions against the numbers here.
 */
import type { Lang } from '../phone/lang';

/** The captures' size: the TV canvas. */
export const HOME_TV_WIDTH = 1920;
export const HOME_TV_HEIGHT = 1080;
/** Each file's budget, in bytes. */
export const HOME_PICTURE_BYTES = 300_000;

export interface HomePicture {
  /** The AVIF file's address on this site. */
  readonly avif: string;
  /** The WebP file's address: the `<img>`'s own, for browsers without AVIF. */
  readonly webp: string;
  readonly width: number;
  readonly height: number;
}

/** The capture in the page's language. */
export function homeTv(lang: Lang): HomePicture {
  return { avif: `/home/tv-${lang}.avif`, webp: `/home/tv-${lang}.webp`, width: HOME_TV_WIDTH, height: HOME_TV_HEIGHT };
}
