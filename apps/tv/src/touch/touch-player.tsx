import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TOUCH_TARGET, fitRows, remPx, rowAt, touchRoot, touchWindow } from '@lablo/ui/touch';
import type { EpgProgramme } from '@lablo/core';
import type { Rect } from '@lablo/player';
import type { AppI18n } from '../i18n';
import type { Live } from '../live/live-state';
import type { Player, PlayerAction } from '../player/player-state';
import { TOUCH_ICONS } from './touch-icons';
import { LIVE_ROW_REM, channelRow } from './touch-live-tab';

/**
 * The player on a phone held upright (RELAY step 103c1, look A's "3 · Player"): the picture across
 * the top, the channel and what's on under it. Drawn for touch over the TV's player screen, which
 * stays under it (hidden: `html[data-touch-player]`, ./touch-app.css) for its keys and its ids, as
 * the Live tab does over the live screen. The picture plays in the box the view leaves clear
 * (`player.frame`, the page there transparent); Back is the remote's Back. Held sideways (step
 * 103d1) the picture fills the window and the rest comes over it on a tap.
 */

/** The player's screen id on the live navigator. */
const PLAYER_SCREEN = 'player';

/** `<html>`'s attribute while the portrait player shows: the TV's player screen hides under it. */
export const TOUCH_PLAYER_ATTR = 'data-touch-player';

/** The picture's shape: 16:9. */
export const PICTURE_RATIO = 9 / 16;

/**
 * Whether the player draws for touch: its own screen on top (its track menu, the favourites panel
 * and the rest over it stay the TV's for now), held upright or sideways.
 */
export function touchPlayerShown(screen: string): boolean {
  return screen === PLAYER_SCREEN;
}

/**
 * Held sideways (step 103d1): a window wider than tall. The picture fills it, and the lines and
 * buttons come over it on a tap.
 */
export function playerWide(width: number, height: number): boolean {
  return width > height;
}

/** `box`'s place on the page, as the player's rects are: its CSS pixels from the page's corner. */
export function boxRect(box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }): Rect {
  return { x: box.left, y: box.top, width: box.width, height: box.height };
}

/** Held sideways, the lines and buttons hide after this long without a touch. */
export const CONTROLS_MS = 5000;

/**
 * Held sideways: whether the lines and buttons are hidden (`quiet`), and the view's two hands on it.
 * A touch anywhere on the view starts the wait again; a tap on the picture shows or hides them.
 * Upright they always show.
 */
function useQuiet(wide: boolean): { readonly quiet: boolean; readonly touched: () => void; readonly toggle: () => void } {
  const [quiet, setQuiet] = useState(false);
  const [touches, setTouches] = useState(0);
  // Turned either way: they show again.
  useEffect(() => setQuiet(false), [wide]);
  useEffect(() => {
    if (!wide || quiet) return undefined;
    const wait = setTimeout(() => setQuiet(true), CONTROLS_MS);
    return () => clearTimeout(wait);
  }, [wide, quiet, touches]);
  return {
    quiet: wide && quiet,
    touched: () => setTouches((n) => n + 1),
    toggle: () => setQuiet((q) => !q),
  };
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

/**
 * The picture's box as `<html>`'s custom properties (step 103d3b), CSS px from the window's
 * corner, so the TV's spinner and subtitles (under the view, ./touch-app.css) sit in it.
 */
export const PICTURE_VARS = ['--tk-picture-x', '--tk-picture-y', '--tk-picture-w', '--tk-picture-h'] as const;

/** Sets `PICTURE_VARS` on `style` to `rect`, or removes them (`null`). */
export function setPictureVars(style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>, rect: Rect | null): void {
  const values = rect === null ? null : [rect.x, rect.y, rect.width, rect.height];
  PICTURE_VARS.forEach((name, i) => {
    if (values === null) style.removeProperty(name);
    else style.setProperty(name, `${values[i]}px`);
  });
}

/** Keeps the player's picture in `ref`'s box while it shows (it moves with the window), the whole screen after. */
function usePictureBox(ref: { readonly current: HTMLElement | null }, player: Pick<Player, 'frame'>): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (box === null) return undefined;
    const rootStyle = document.documentElement.style;
    const place = (): void => {
      const rect = boxRect(box.getBoundingClientRect());
      player.frame(rect);
      setPictureVars(rootStyle, rect);
    };
    place();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    watch?.observe(box);
    window.addEventListener('resize', place);
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', place);
      player.frame(null);
      setPictureVars(rootStyle, null);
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

/** Where the seek bar counts from and how long it is (ms; a movie's length may be unknown: `null`). */
export interface SeekSpan {
  readonly start: number;
  readonly length: number | null;
}

/**
 * The seek bar's span (step 103d3a), as the TV's seek bar has it: a catch-up's programme (the wall
 * clock), else a movie's or an episode's media time from 0 over its length; `null` on a channel
 * live (its bar is the programme on air's).
 */
export function seekSpan(archive: Pick<EpgProgramme, 'start' | 'end'> | null, movie: { readonly lengthMs: number | null } | null): SeekSpan | null {
  if (archive !== null) return { start: archive.start * MINUTE_MS, length: Math.max(0, (archive.end - archive.start) * MINUTE_MS) };
  if (movie !== null) return { start: 0, length: movie.lengthMs };
  return null;
}

/** The time gone by in `span` at `at` (the position's time), within the span. */
export function seekElapsed(span: SeekSpan, at: number): number {
  const elapsed = at - span.start;
  if (elapsed < 0) return 0;
  return span.length !== null && elapsed > span.length ? span.length : elapsed;
}

/**
 * The time under a finger at `x` (CSS px) on a track from `left`, `width` wide (step 103d3a): the
 * track runs left to right in every language, as the TV's does; past either end, that end.
 * `null` when the span has no length to seek in (a movie's not known yet).
 */
export function seekTimeAt(span: SeekSpan, x: number, left: number, width: number): number | null {
  if (span.length === null || span.length <= 0 || width <= 0) return null;
  const share = (x - left) / width;
  return span.start + (share < 0 ? 0 : share > 1 ? 1 : share) * span.length;
}

interface TouchSeekProps {
  readonly player: Pick<Player, 'position' | 'seek'>;
  readonly i18n: AppI18n;
  readonly span: SeekSpan;
  readonly movie: boolean;
}

/**
 * A catch-up's or a movie's seek bar (step 103d3a): the time gone by, the bar, the length (left to
 * right, as the TV's). It reads the position itself, so only it draws again as the position moves.
 * A finger down on it and dragged sets the player's waiting seek (`player.seek`, played once the
 * finger rests), which the bar shows at once.
 */
function TouchSeek({ player, i18n, span, movie }: TouchSeekProps) {
  const { t } = i18n;
  const position = player.position.value;
  const at = position === null ? span.start : position.time;
  const elapsed = seekElapsed(span, at);
  const { length } = span;
  const share = length !== null && length > 0 ? elapsed / length : 0;
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const seekTo = (x: number): void => {
    const el = track.current;
    if (el === null) return;
    const box = el.getBoundingClientRect();
    const time = seekTimeAt(span, x, box.left, box.width);
    if (time !== null) player.seek(time);
  };
  return (
    <div class="tk-player__seek" dir="ltr" data-testid="touch-player-seek" data-start={span.start} data-length={length ?? ''} data-at={at} data-seeking={String(position !== null && position.seeking)}>
      <span class="tk-player__elapsed" data-testid="touch-player-elapsed">
        {i18n.duration(elapsed / 1000)}
      </span>
      <div
        ref={track}
        class="tk-player__track"
        role="slider"
        aria-label={t(movie ? 'player.moviePosition' : 'player.position')}
        aria-valuemin={0}
        aria-valuemax={length === null ? 0 : Math.round(length / 1000)}
        aria-valuenow={Math.round(elapsed / 1000)}
        data-testid="touch-player-track"
        onPointerDown={(event) => {
          dragging.current = true;
          track.current?.setPointerCapture?.(event.pointerId);
          seekTo(event.clientX);
        }}
        onPointerMove={(event) => {
          if (dragging.current) seekTo(event.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        {/* The UI kit's small bar, its fill from the left; the thumb at the position. */}
        <div class="z-progress z-progress--s tk-player__seekbar">
          <div class="z-progress__fill" style={{ width: `${share * 100}%` }} />
        </div>
        <span class="tk-player__thumb" data-testid="touch-player-thumb" style={{ left: `${share * 100}%` }} />
      </div>
      <span class="tk-player__length" data-testid="touch-player-length">
        {length === null ? '' : i18n.duration(length / 1000)}
      </span>
    </div>
  );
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

/**
 * A tap on row `index` of the channels under the buttons (step 103c2b): the player zaps there, as
 * CH+ and CH− do (the line under the picture moves at once, the stream once `ZAP_DELAY_MS` passes),
 * so it plays through the player's own path. The channel on show already: nothing.
 */
export function pickChannel(player: Pick<Player, 'target' | 'zap'>, index: number): void {
  const delta = index - player.target.value;
  if (delta !== 0) player.zap(delta);
}

interface PlayerChannelsProps {
  readonly live: Pick<Live, 'guide' | 'list' | 'version'>;
  readonly player: Pick<Player, 'row' | 'target' | 'zap'>;
  readonly i18n: AppI18n;
}

/**
 * "Channels" and the list the player zaps through (the live screen's group on show), under the
 * buttons. The player's screen has no zone for it (a `TouchList` needs one, and main.js has no
 * room), so it windows its rows itself: the box scrolls, the rows in view (and `TOUCH_OVERSCAN`
 * on each side) are drawn. It opens on the channel playing; the one on show is marked.
 */
function PlayerChannels({ live, player, i18n }: PlayerChannelsProps) {
  const { t } = i18n;
  // Read so new rows draw as the list's chunks arrive.
  const version = live.version.value;
  const count = live.list.count();
  const target = player.target.value;
  const rowHeight = remPx(LIVE_ROW_REM, touchRoot.value, TOUCH_TARGET);
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(target);
  const [visible, setVisible] = useState(1);
  const frame = useRef(0);
  const read = (): void => {
    const el = box.current;
    if (el === null) return;
    setTop(rowAt(el.scrollTop, rowHeight));
    setVisible(fitRows(el.clientHeight, rowHeight));
  };
  const readNow = useRef(read);
  readNow.current = read;
  // Opens on the channel playing (the browser keeps the scroll inside the list).
  useLayoutEffect(() => {
    const el = box.current;
    if (el !== null) el.scrollTop = target * rowHeight;
    readNow.current();
    // Only on opening: a zap from the list leaves the list where the finger left it.
  }, []);
  useEffect(() => {
    const el = box.current;
    if (el === null || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(() => readNow.current());
    watch.observe(el);
    return () => {
      watch.disconnect();
      if (frame.current !== 0) cancelAnimationFrame(frame.current);
    };
  }, []);
  // One read a frame, however many scroll events the frame had.
  const onScroll = (): void => {
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      readNow.current();
    });
  };
  const { from, to } = touchWindow(top, count, visible);
  const rows = [];
  for (let i = from; i < to; i += 1) {
    const current = i === target;
    rows.push(
      <div key={i} class="tk-list__item" role="listitem" aria-setsize={count} aria-posinset={i + 1} style={{ top: `${i * rowHeight}px`, height: `${rowHeight}px` }}>
        <button type="button" class={`tk-list__row${current ? ' is-current' : ''}`} data-index={i} aria-current={current ? 'true' : undefined} onClick={() => pickChannel(player, i)}>
          {channelRow(player.row(i), live, i18n)}
        </button>
      </div>,
    );
  }
  return (
    <div class="tk-player__channels" data-testid="touch-player-channels" data-version={version}>
      <h3 class="tk-player__heading">{t('player.channels')}</h3>
      <div ref={box} class="tk-list tk-player__list" data-testid="touch-player-list" data-top={top} data-count={count} data-row={rowHeight} onScroll={onScroll}>
        <div class="tk-list__rows" role="list" aria-label={t('player.channels')} style={{ height: `${count * rowHeight}px` }}>
          {rows}
        </div>
      </div>
    </div>
  );
}

export interface TouchPlayerProps {
  readonly live: Pick<Live, 'guide' | 'version' | 'nav' | 'clock' | 'lists' | 'list'>;
  readonly player: Pick<Player, 'frame' | 'row' | 'target' | 'archive' | 'actions' | 'screen' | 'openMenu' | 'zap' | 'movie' | 'position' | 'seek'>;
  readonly i18n: AppI18n;
  /** Held sideways (step 103d1, `playerWide`): the picture fills the window, the rest over it on a tap. */
  readonly wide?: boolean;
}

/**
 * The touch player's view: the picture's box with Back over it, the channel and what's on, the
 * buttons, the channels. Held sideways the box is the whole window (so a mode with its own window,
 * 4:3, takes its share of the phone's screen: `placeIn`), and the lines and buttons lie over the
 * picture until they go quiet; no channels and no Next there.
 */
export function TouchPlayer({ live, player, i18n, wide = false }: TouchPlayerProps) {
  useShownMark();
  const picture = useRef<HTMLDivElement>(null);
  usePictureBox(picture, player);
  const { quiet, touched, toggle } = useQuiet(wide);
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
  // A catch-up's or a movie's seek bar (step 103d3a).
  const movie = player.movie.value;
  const span = seekSpan(archive, movie);
  const starred = row !== null && live.lists.value.some((list) => list.keys.indexOf(row.item.key) !== -1);
  return (
    <section
      class={`tk-player${wide ? ' tk-player--wide' : ''}${quiet ? ' is-quiet' : ''}`}
      data-testid="touch-player"
      data-version={version}
      data-shape={wide ? 'wide' : 'upright'}
      data-quiet={quiet ? 'true' : 'false'}
      onPointerDown={touched}
    >
      {/* Held sideways, a tap on the picture shows or hides what lies over it. */}
      <div class="tk-player__picture" ref={picture} data-testid="touch-picture" onClick={wide ? toggle : undefined}>
        <button
          type="button"
          class="tk-player__back"
          aria-label={t('movie.back')}
          data-testid="touch-player-back"
          onClick={(event) => {
            // Not a tap on the picture as well.
            event.stopPropagation();
            leavePlayer(live.nav);
          }}
        >
          {TOUCH_ICONS.back}
        </button>
      </div>
      <div class="tk-player__info">
        {/* A movie (step 103f3): its name in the programme's place (a show's name for an episode); no channel, times or next. */}
        {movie !== null && (
          <h2 class="tk-player__now" data-testid="touch-player-movie">
            <span dir="auto" translate={false}>
              {movie.episode === null ? movie.item.name : movie.episode.show.name}
            </span>
          </h2>
        )}
        {movie === null && row !== null && (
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
        {movie === null && now !== null && (
          <h2 class="tk-player__now" data-testid="touch-player-now">
            {/* Its own direction inside a line on the page's side: a Latin title stays on the right in Arabic. */}
            <span dir="auto" translate={false}>
              {now.title === '' ? t('guide.noInfo') : now.title}
            </span>
          </h2>
        )}
        {movie === null && now !== null && (
          <p class="tk-player__times" data-testid="touch-player-times">
            {times(i18n, now)}
          </p>
        )}
        {movie === null && archive === null && now !== null && (
          // The UI kit's small bar: the fill is a block from the inline start, so it needs no direction.
          <div class="z-progress z-progress--s tk-player__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(onAirShare(now, clock) * 100)} data-testid="touch-player-bar">
            <div class="z-progress__fill" style={{ width: `${onAirShare(now, clock) * 100}%` }} />
          </div>
        )}
        {span !== null && <TouchSeek player={player} i18n={i18n} span={span} movie={movie !== null} />}
        {movie === null && next !== null && !wide && (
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
      {/* A movie has no channels to zap through; held sideways the picture has the window. */}
      {movie === null && !wide && <PlayerChannels live={live} player={player} i18n={i18n} />}
      {/* Under a movie's buttons the page's colour fills the rest of the window, as the channels' do. */}
      {movie !== null && !wide && <div class="tk-player__rest" data-testid="touch-player-rest" />}
    </section>
  );
}
