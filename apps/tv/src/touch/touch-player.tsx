import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { EpgProgramme } from '@lablo/core';
import type { Rect } from '@lablo/player';
import type { AppI18n } from '../i18n';
import type { Live } from '../live/live-state';
import type { Player, PlayerAction } from '../player/player-state';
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

/** A guide's times are whole minutes since the epoch. */
const MINUTE_MS = 60_000;

/** How much of `programme` has gone by at `clock` (ms), 0 to 1: the bar under the times. */
export function onAirShare(programme: Pick<EpgProgramme, 'start' | 'end'>, clock: number): number {
  if (programme.end <= programme.start) return 0;
  const share = (clock - programme.start * MINUTE_MS) / ((programme.end - programme.start) * MINUTE_MS);
  return share < 0 ? 0 : share > 1 ? 1 : share;
}

/** A programme's start and end in the locale's time, as the TV's info bar writes them. */
function times(i18n: AppI18n, programme: Pick<EpgProgramme, 'start' | 'end'>): string {
  return `${i18n.time(new Date(programme.start * MINUTE_MS))} – ${i18n.time(new Date(programme.end * MINUTE_MS))}`;
}

/** A button in the portrait player's row. */
export interface TouchPlayerButton {
  readonly id: 'audio' | 'subtitles' | 'startOver' | 'goLive' | 'favourite';
  /** The TV bar's action it presses (its index in `player.actions`); none for the track menu's two. */
  readonly action: number | null;
}

/**
 * The row of buttons (look A: Audio, Subtitles, Start over, Favourite): the track menu at either
 * section (the TV's one "Audio and subtitles" split in two, as the remote's AUDIO and SUBTITLES
 * keys open it), then the info bar's own actions while it has them: "Start over" (the programme on
 * air can start over) or "Go live" (a catch-up from live; never both), and the star (a channel).
 */
export function touchPlayerButtons(actions: readonly PlayerAction[]): readonly TouchPlayerButton[] {
  const buttons: TouchPlayerButton[] = [
    { id: 'audio', action: null },
    { id: 'subtitles', action: null },
  ];
  for (const id of ['startOver', 'goLive', 'favourite'] as const) {
    const action = actions.indexOf(id);
    if (action !== -1) buttons.push({ id, action });
  }
  return buttons;
}

/** Each button's word: the TV's. */
const BUTTON_WORDS = {
  audio: 'tracks.audio',
  subtitles: 'tracks.subtitles',
  startOver: 'player.startOver',
  goLive: 'player.goLive',
  favourite: 'player.favourites',
} as const;

/** Presses `button`: the track menu at its section, or the info bar's action as a tap on it (the remote's OK). */
export function pressButton(player: Pick<Player, 'openMenu' | 'screen'>, button: TouchPlayerButton): void {
  if (button.action === null) player.openMenu(button.id === 'audio' ? 'audio' : 'text');
  else player.screen.value?.click('actions', button.action);
}

export interface TouchPlayerProps {
  readonly live: Pick<Live, 'guide' | 'version' | 'nav' | 'clock' | 'lists'>;
  readonly player: Pick<Player, 'frame' | 'row' | 'target' | 'archive' | 'actions' | 'screen' | 'openMenu'>;
  readonly i18n: AppI18n;
}

/** The portrait player's view: the picture's box with Back over it, the channel and what's on, the buttons. */
export function TouchPlayer({ live, player, i18n }: TouchPlayerProps) {
  useShownMark();
  const picture = useRef<HTMLDivElement>(null);
  usePictureBox(picture, player);
  const { t } = i18n;
  // Read so the view draws again when now/next arrive.
  const version = live.version.value;
  const clock = live.clock.value;
  const row = player.row(player.target.value);
  const guide = row === null ? undefined : live.guide(row.item.key);
  // A catch-up (Start over, or one from the guide) shows its own programme, with no bar and no next.
  const archive = player.archive.value;
  const now = archive ?? guide?.now ?? null;
  const next = archive === null ? (guide?.next ?? null) : null;
  const starred = row !== null && live.lists.value.some((list) => list.keys.indexOf(row.item.key) !== -1);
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
            {/* The UI kit's badge (no main.js export for touch.js): live, or a catch-up's "Replay". */}
            <span class={`z-badge z-badge--${archive === null ? 'live' : 'neutral'} tk-player__badge`} data-testid="touch-player-badge">
              {t(archive === null ? 'badge.live' : 'badge.catchUp')}
            </span>
          </p>
        )}
        {now !== null && (
          <h2 class="tk-player__now" data-testid="touch-player-now">
            {/* Its own direction inside a line on the page's side: a Latin title stays on the right in Arabic. */}
            <span dir="auto" translate={false}>
              {now.title === '' ? t('guide.noInfo') : now.title}
            </span>
          </h2>
        )}
        {now !== null && (
          <p class="tk-player__times" data-testid="touch-player-times">
            {times(i18n, now)}
          </p>
        )}
        {archive === null && now !== null && (
          // The UI kit's small bar: the fill is a block from the inline start, so it needs no direction.
          <div class="z-progress z-progress--s tk-player__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(onAirShare(now, clock) * 100)} data-testid="touch-player-bar">
            <div class="z-progress__fill" style={{ width: `${onAirShare(now, clock) * 100}%` }} />
          </div>
        )}
        {next !== null && (
          <p class="tk-player__next" data-testid="touch-player-next">
            {t('guide.next')} · {i18n.time(new Date(next.start * MINUTE_MS))}{' '}
            <span dir="auto" translate={false}>
              {next.title}
            </span>
          </p>
        )}
      </div>
      <div class="tk-player__buttons" data-testid="touch-player-buttons">
        {touchPlayerButtons(player.actions.value).map((button) => (
          <button
            key={button.id}
            type="button"
            class={`tk-player__button${button.id === 'favourite' && starred ? ' is-on' : ''}`}
            aria-pressed={button.id === 'favourite' ? starred : undefined}
            data-testid={`touch-player-${button.id}`}
            onClick={() => pressButton(player, button)}
          >
            {TOUCH_ICONS[button.id]}
            <span>{t(BUTTON_WORDS[button.id])}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
