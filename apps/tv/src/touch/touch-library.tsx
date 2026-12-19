import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Screen } from '@lablo/ui';
import { ProgressBar, Spinner } from '@lablo/ui';
import { TouchButton } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import type { Movies, PosterKind } from '../movies/movies-state';
import { MOVIES_GRID, MOVIES_HEADER, MOVIES_HEADER_SEARCH, MOVIES_RAIL, MOVIES_RETRY, MOVIES_SCREEN, SERIES_SCREEN, episodeLabel } from '../movies/movies-state';
import { POSTER_WORDS, entryLabel } from '../movies/MoviesScreen';
import { TOUCH_ICONS } from './touch-icons';

/**
 * The Library tab (RELAY step 103f2): the movies or series screen (`MoviesScreen`) drawn for touch
 * over the TV's, which stays under it (hidden: `html[data-touch-library]`, ./touch-app.css) with
 * its zones and ids. At the top, Movies and Series as two chips and the search; then the rail's
 * entries (Continue watching, Watched, Recently added, the provider's categories) as a row of chips;
 * then the posters, `libraryColumns` a row, the page scrolling. A tap is the remote's OK on the TV
 * zone's item (`Screen.click`: a category shown, a movie's details, the search), so every way in
 * stays the screen's own `onSelect`. Only the rows in view are drawn, and the scroll moves the TV
 * grid's view (`Screen.scrollTo`, in its own rows), so its windowed reads and posters follow.
 */

/** `<html>`'s attribute while the touch Library shows: the TV's movies or series screen hides under it. */
export const TOUCH_LIBRARY_ATTR = 'data-touch-library';

/** Whether the touch Library draws: the movies or series screen on top. */
export function touchLibraryShown(screen: string, open: boolean): boolean {
  return open && (screen === MOVIES_SCREEN || screen === SERIES_SCREEN);
}

/** A poster's narrowest width (px) and the gap between posters: a phone holds 2 a row, a tablet more. */
export const TILE_MIN = 144;
export const TILE_GAP = 12;

/** The posters a row of `width` px holds: at least 2. */
export function libraryColumns(width: number): number {
  if (!(width > 0)) return 2;
  return Math.max(2, Math.floor((width + TILE_GAP) / (TILE_MIN + TILE_GAP)));
}

/** The rows drawn: those in view from `first` (`visible` of them) and `overscan` more each side, inside the `rows` there are. */
export function rowWindow(first: number, visible: number, rows: number, overscan = 2): { from: number; to: number } {
  const top = Math.max(0, Math.floor(first));
  return { from: Math.max(0, Math.min(rows, top - overscan)), to: Math.max(0, Math.min(rows, top + Math.max(1, visible) + overscan)) };
}

/** The TV grid's row (of `tvColumns`) that holds the first poster of touch row `row` (of `columns`). */
export function tvRowOf(row: number, columns: number, tvColumns: number): number {
  return Math.floor((Math.max(0, row) * columns) / Math.max(1, tvColumns));
}

/** A zone's count and, for a grid, its columns. */
function zoneOf(screen: Pick<Screen, 'zone'>, id: string): { count: number; columns: number } {
  const zone = screen.zone(id) as { readonly count?: number; readonly columns?: number };
  return { count: typeof zone.count === 'number' ? zone.count : 0, columns: typeof zone.columns === 'number' ? zone.columns : 1 };
}

/** Marks `<html>` while the touch Library shows. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_LIBRARY_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_LIBRARY_ATTR);
  }, []);
}

/** A poster tile: the poster (or an empty box), the progress left part way, the name and an episode's mark. */
function Poster({ movies, screen, index }: { readonly movies: Movies; readonly screen: Screen; readonly index: number; readonly version: number }) {
  const found = movies.movie(index);
  const poster = movies.poster(index);
  const progress = movies.progress(index);
  const label = found === null ? null : episodeLabel(found.name);
  return (
    <button type="button" class="tk-library__tile" data-testid={`touch-library-tile-${index}`} data-index={index} onClick={() => screen.click(MOVIES_GRID, index)}>
      <span class="tk-home__art tk-home__art--poster">
        {poster !== undefined && <img class="tk-home__image" src={poster} alt="" onLoad={() => movies.posterLoaded(poster)} onError={() => movies.posterFailed(poster)} />}
      </span>
      {progress !== undefined && <ProgressBar value={progress} size="s" class="tk-home__progress" />}
      <span class="tk-home__name" dir="auto" translate={false}>
        {label === null ? '' : label.title}
      </span>
      <span class="tk-home__sub">{label === null || label.mark === null ? '\u00a0' : label.mark}</span>
    </button>
  );
}

interface GridProps {
  readonly movies: Movies;
  readonly screen: Screen;
  /** The rail's entry on show: a new one scrolls the grid to its top. */
  readonly category: number;
  /** `movies.version`: chunks and posters that came draw the tiles again (a component that reads signals draws again only for new props). */
  readonly version: number;
}

/** The posters, `libraryColumns` a row; only the rows in view (and two each side) drawn. */
function Grid({ movies, screen, category, version }: GridProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  /** A row's height and the gap under it (px), measured on the first row drawn. */
  const [rowHeight, setRowHeight] = useState(0);
  const [first, setFirst] = useState(0);
  const frame = useRef(0);
  const grid = zoneOf(screen, MOVIES_GRID);
  const columns = libraryColumns(width);
  const rows = Math.ceil(grid.count / columns);
  const step = rowHeight > 0 ? rowHeight : 1;
  const visible = rowHeight > 0 ? Math.ceil(height / rowHeight) : 1;

  // The box's size: on the first draw and whenever it changes (the phone turned, the text grew).
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return undefined;
    const measure = (): void => {
      setWidth(el.clientWidth);
      setHeight(el.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // A row's height, from the first row drawn (its posters 2:3 at the width the columns leave).
  useLayoutEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('.tk-library__row');
    if (row === null || row === undefined) return;
    const measured = row.offsetHeight + TILE_GAP;
    if (measured !== rowHeight) setRowHeight(measured);
  });

  // A new entry on show: the grid from its top (the TV grid's focus went to its first poster).
  useLayoutEffect(() => {
    const el = box.current;
    if (el !== null) el.scrollTop = 0;
    setFirst(0);
  }, [category, movies.kind]);

  useEffect(
    () => () => {
      if (frame.current !== 0) cancelAnimationFrame(frame.current);
    },
    [],
  );

  // One `scrollTo` a frame: the TV grid's view on the row holding the first poster in view, so its chunks and posters come.
  const onScroll = (): void => {
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = box.current;
      if (el === null || !screen.open) return;
      const row = Math.round(el.scrollTop / step);
      setFirst(row);
      const tvRow = tvRowOf(row, columns, grid.columns);
      if (tvRow !== screen.position(MOVIES_GRID).top) screen.scrollTo(MOVIES_GRID, tvRow);
    });
  };

  const { from, to } = rowWindow(first, visible, rows);
  const drawn: JSX.Element[] = [];
  for (let r = from; r < to; r += 1) {
    const tiles: JSX.Element[] = [];
    for (let c = 0; c < columns; c += 1) {
      const i = r * columns + c;
      tiles.push(i < grid.count ? <Poster key={i} movies={movies} screen={screen} index={i} version={version} /> : <span key={i} class="tk-library__tile tk-library__tile--none" />);
    }
    drawn.push(
      <div key={r} class="tk-library__row" role="presentation" style={{ top: `${r * step}px` }}>
        {tiles}
      </div>,
    );
  }
  return (
    <div ref={box} class="tk-library__grid" data-testid="touch-library-grid" data-columns={columns} data-count={grid.count} data-first={first} data-row={rowHeight} onScroll={onScroll}>
      <div class="tk-library__rows" role="list" style={{ height: `${rows * step}px` }}>
        {drawn}
      </div>
    </div>
  );
}

export interface TouchLibraryProps {
  readonly movies: Movies;
  readonly i18n: AppI18n;
  /** A tap on the Movies or Series chip: that screen instead (the tab opens the one last shown). */
  readonly onKind: (kind: PosterKind) => void;
}

/** The Library tab's view: Movies and Series and the search, the entries as chips, the posters. */
export function TouchLibrary({ movies, i18n, onKind }: TouchLibraryProps) {
  useShownMark();
  const { t } = i18n;
  const screen = movies.screen.value;
  const status = movies.status.value;
  const entries = movies.rail.value;
  const shown = movies.category.value;
  // Read so the tiles draw again when chunks or posters arrive.
  const version = movies.version.value;
  if (screen === null) return null;
  const words = POSTER_WORDS[movies.kind];
  const kinds: readonly PosterKind[] = ['movie', 'series'];
  return (
    <section class="tk-library" data-testid="touch-library" data-kind={movies.kind} data-status={status} data-category={shown} data-version={version} data-pending={movies.pending.value}>
      <header class="tk-library__header">
        <div class="tk-library__kinds" role="list">
          {kinds.map((kind) => {
            const on = kind === movies.kind;
            return (
              <div key={kind} class="tk-live__group-item" role="listitem">
                <button
                  type="button"
                  class={`tk-live__group tk-library__kind${on ? ' is-current' : ''}`}
                  aria-current={on ? 'true' : undefined}
                  data-testid={`touch-library-kind-${kind}`}
                  onClick={() => {
                    if (!on) onKind(kind);
                  }}
                >
                  <span class="tk-live__group-name">{t(POSTER_WORDS[kind].title)}</span>
                </button>
              </div>
            );
          })}
        </div>
        <TouchButton label={t('search.open')} icon={TOUCH_ICONS.search} iconOnly testId="touch-library-search" onPress={() => screen.click(MOVIES_HEADER, MOVIES_HEADER_SEARCH)} />
      </header>
      {status === 'loading' && (
        <div class="tk-home__message">
          <Spinner size="l" label={t(words.loading)} testId="touch-library-spinner" />
        </div>
      )}
      {status === 'empty' && (
        <div class="tk-home__message" data-testid="touch-library-empty">
          <p class="tk-home__text">{t(words.empty)}</p>
        </div>
      )}
      {status === 'failed' && (
        <div class="tk-home__message" data-testid="touch-library-failed">
          <p class="tk-home__text">{t(words.failed)}</p>
          <TouchButton label={t('live.retry')} variant="primary" testId="touch-library-retry" onPress={() => screen.click(MOVIES_RETRY, 0)} />
        </div>
      )}
      {status === 'ready' && [
        <div key="entries" class="tk-live__groups tk-library__entries" role="list" data-testid="touch-library-entries" data-count={zoneOf(screen, MOVIES_RAIL).count}>
          {entries.map((entry, i) => {
            const { label, data } = entryLabel(entry, t, words);
            return (
              <div key={i} class="tk-live__group-item" role="listitem">
                <button
                  type="button"
                  class={`tk-live__group${i === shown ? ' is-current' : ''}`}
                  aria-current={i === shown ? 'true' : undefined}
                  data-index={i}
                  data-testid={`touch-library-entry-${i}`}
                  onClick={() => screen.click(MOVIES_RAIL, i)}
                >
                  <span class="tk-live__group-name" dir={data ? 'auto' : undefined} translate={data ? false : undefined}>
                    {label}
                  </span>
                  {entry.kind !== 'locked' && <span class="tk-live__group-count">{i18n.number(entry.count)}</span>}
                </button>
              </div>
            );
          })}
        </div>,
        <Grid key="grid" movies={movies} screen={screen} category={shown} version={version} />,
      ]}
    </section>
  );
}
