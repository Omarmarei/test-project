import { providerUrl } from '@lablo/core';
import type { ComponentChildren } from 'preact';
import type { FocusableProps } from './focusable';
import { focusClass } from './focusable';
import { ProgressBar } from './ProgressBar';
import './Tile.css';

export interface TileProps extends FocusableProps {
  /** The provider's title (a film, a channel): its own direction. */
  readonly title: string;
  readonly subtitle?: string;
  /**
   * The subtitle is the provider's too (a programme's title, step 82d): its own direction, never
   * translated, and cut short when long. Without it the subtitle is the app's words (a time).
   */
  readonly providerSubtitle?: boolean;
  /** A poster or logo URL; without it the tile shows its background. */
  readonly image?: string;
  /** Watched so far, 0–1 (resume). */
  readonly progress?: number;
  /** A badge in the top corner at the inline start. */
  readonly badge?: ComponentChildren;
  /** Extra classes (a background tone). */
  readonly class?: string;
  /** A portrait poster tile, `--poster-width` × `--poster-height` (RELAY step 26a), instead of a landscape one. */
  readonly poster?: boolean;
  /** The image arrived (its screen counts the posters loading). */
  readonly onImageLoad?: () => void;
  /** The image failed: its screen draws the tile without it from then on. */
  readonly onImageError?: () => void;
  /**
   * A title ending in a tag (`HD`, `FHD`, `4K`, `+1`: `splitEnd`) keeps that tag when it is cut:
   * "Lablo Sports T… HD" (step 96p2, ux-pass W7). One line only (not a poster's two).
   */
  readonly keepEnd?: boolean;
  /**
   * The title is the app's own words (step 96q1, Home's "Get more from Lablo"): the page's
   * direction and language, two lines before it is cut. No picture: the tile is a surface, the
   * focus fills it.
   */
  readonly ours?: boolean;
}

/** A tag a channel's name ends with: 1–4 capitals, digits or a plus (`HD`, `FHD`, `4K`, `+1`, `HEVC`), never a word such as "Mire". */
const END_TAG = /^[A-Z0-9+]{1,4}$/;

/**
 * A title cut before its last word when that word is a tag (`END_TAG`) and something comes before
 * it: the head and the tail (its space first), else `null`.
 */
export function splitEnd(title: string): readonly [string, string] | null {
  const at = title.lastIndexOf(' ');
  return at > 0 && END_TAG.test(title.slice(at + 1)) && title.slice(0, at).trim() !== '' ? [title.slice(0, at), title.slice(at)] : null;
}

/**
 * A channel tile, `--tile-width` × `--tile-height` (LAYOUT.tileWidth/tileHeight), or a poster
 * tile, `--poster-width` × `--poster-height` (LAYOUT.posterWidth/posterHeight).
 */
export function Tile({ title, subtitle, providerSubtitle, image, progress, badge, class: extra, poster, onImageLoad, onImageError, keepEnd, ours, state, onHover, onPress, testId }: TileProps) {
  const classes = `z-tile${poster === true ? ' z-tile--poster' : ours === true ? ' z-tile--ours' : ''}${extra === undefined ? '' : ` ${extra}`}`;
  const split = keepEnd === true ? splitEnd(title) : null;
  return (
    <div
      class={focusClass(classes, state)}
      role="button"
      data-testid={testId}
      data-state={state ?? 'idle'}
      onMouseMove={onHover}
      onClick={onPress}
    >
      {image !== undefined && <img class="z-tile__image" src={providerUrl(image)} alt="" onLoad={onImageLoad} onError={onImageError} />}
      {badge !== undefined && <span class="z-tile__badge">{badge}</span>}
      <div class="z-tile__caption">
        <span class="z-tile__title" dir={ours === true ? undefined : 'auto'} translate={ours === true ? undefined : false}>
          {split === null ? (
            title
          ) : (
            <span class="z-tile__fit">
              <span class="z-tile__head">{split[0]}</span>
              <span class="z-tile__tail">{split[1]}</span>
            </span>
          )}
        </span>
        {subtitle !== undefined &&
          (providerSubtitle === true ? (
            <span class="z-tile__subtitle" dir="auto" translate={false}>
              {subtitle}
            </span>
          ) : (
            <span class="z-tile__subtitle">{subtitle}</span>
          ))}
      </div>
      {progress !== undefined && <ProgressBar value={progress} size="s" class="z-tile__progress" />}
    </div>
  );
}
