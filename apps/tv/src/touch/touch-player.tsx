import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Rect } from '@lablo/player';
import type { AppI18n } from '../i18n';
import type { Live } from '../live/live-state';
import type { Player } from '../player/player-state';
import { TOUCH_ICONS } from './touch-icons';

/**
 * The player on a phone held upright (RELAY step 103c1, look A's "3 · Player"): the picture across
 * the top, the channel and what's on under it. Drawn for touch over the TV's player screen, which
 * stays under it (hidden: `html[data-touch-player]`, ./touch-app.css) for its keys and its ids, as
 * the Live tab does over the live screen. The picture plays in the box the view leaves clear
 * (`player.frame`, the page there transparent); Back is the remote's Back.
 */

/** The player's screen id on the live navigator. */
const PLAYER_SCREEN = 'player';

/** `<html>`'s attribute while the portrait player shows: the TV's player screen hides under it. */
export const TOUCH_PLAYER_ATTR = 'data-touch-player';

/** The picture's shape: 16:9. */
export const PICTURE_RATIO = 9 / 16;

/**
 * Whether the player draws for touch: its own screen on top (its track menu, the favourites panel
 * and the rest over it stay the TV's for now), in a window taller than wide (landscape: step 103d).
 */
export function touchPlayerShown(screen: string, width: number, height: number): boolean {
  return screen === PLAYER_SCREEN && height > width;
}

/** `box`'s place on the page, as the player's rects are: its CSS pixels from the page's corner. */
export function boxRect(box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }): Rect {
  return { x: box.left, y: box.top, width: box.width, height: box.height };
}

/** At most this many Backs to leave the player: the first may only hide its bar (step 96n1). */
const MAX_BACKS = 3;

/** The view's Back: the remote's Back until the player's screen is no longer on top (the bar's own Back first). */
export function leavePlayer(nav: Pick<Live['nav'], 'top' | 'handle'>): void {
  for (let backs = 0; backs < MAX_BACKS && nav.top.id === PLAYER_SCREEN; backs++) nav.handle('BACK');
}

/** Marks `<html>` while the portrait player shows, so the TV's player screen hides under it. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_PLAYER_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_PLAYER_ATTR);
  }, []);
}

/** Keeps the player's picture in `ref`'s box while it shows (it moves with the window), the whole screen after. */
function usePictureBox(ref: { readonly current: HTMLElement | null }, player: Pick<Player, 'frame'>): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (box === null) return undefined;
    const place = (): void => player.frame(boxRect(box.getBoundingClientRect()));
    place();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    watch?.observe(box);
    window.addEventListener('resize', place);
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', place);
      player.frame(null);
    };
  }, [player]);
}

export interface TouchPlayerProps {
  readonly live: Pick<Live, 'guide' | 'version' | 'nav'>;
  readonly player: Pick<Player, 'frame' | 'row' | 'target'>;
  readonly i18n: AppI18n;
}

/** The portrait player's view: the picture's box with Back over it, then the channel and what's on. */
export function TouchPlayer({ live, player, i18n }: TouchPlayerProps) {
  useShownMark();
  const picture = useRef<HTMLDivElement>(null);
  usePictureBox(picture, player);
  const { t } = i18n;
  // Read so the view draws again when now/next arrive.
  const version = live.version.value;
  const row = player.row(player.target.value);
  const now = row === null ? null : (live.guide(row.item.key)?.now ?? null);
  return (
    <section class="tk-player" data-testid="touch-player" data-version={version}>
      <div class="tk-player__picture" ref={picture} data-testid="touch-picture">
        <button type="button" class="tk-player__back" aria-label={t('movie.back')} data-testid="touch-player-back" onClick={() => leavePlayer(live.nav)}>
          {TOUCH_ICONS.back}
        </button>
      </div>
      <div class="tk-player__info">
        {row !== null && (
          <p class="tk-player__channel" data-testid="touch-player-channel">
            <span class="tk-player__number">{i18n.number(row.number)}</span>
            <span class="tk-player__name" dir="auto" translate={false}>
              {row.item.name}
            </span>
          </p>
        )}
        {now !== null && (
          <h2 class="tk-player__now" data-testid="touch-player-now">
            {/* Its own direction inside a line on the page's side: a Latin title stays on the right in Arabic. */}
            <span dir="auto" translate={false}>
              {now.title}
            </span>
          </h2>
        )}
      </div>
    </section>
  );
}
