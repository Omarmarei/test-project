import type { Lang } from '../phone/lang';
import { homeTv } from './home-pictures';

/**
 * The app on a TV (RELAY step 89c): the page language's capture, AVIF first and WebP for the
 * rest, with its dimensions so nothing moves while it loads. It is the hero's largest picture,
 * so it loads at once and early (`loading="eager"`, `fetchPriority="high"`; Next 16's image docs
 * advise these over a preload). `alt` comes from the catalog (step 89d draws it).
 */
export function HomeTv({ lang, alt, className }: { lang: Lang; alt: string; className?: string }) {
  const picture = homeTv(lang);
  return (
    <picture>
      <source type="image/avif" srcSet={picture.avif} />
      <img className={className} src={picture.webp} width={picture.width} height={picture.height} alt={alt} loading="eager" fetchPriority="high" decoding="async" />
    </picture>
  );
}
