import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Navigator, Screen } from '@lablo/ui';
import { ProgressBar, Spinner } from '@lablo/ui';
import { TouchButton } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import type { Home, ShelfId } from '../home/home-state';
import { HOME_COMING, HOME_DETAILS, HOME_MORE, HOME_RETRY, HOME_SCREEN, landscapeShelf } from '../home/home-state';
import { MORE_TEXT, SHELF_TITLES, comingWhen } from '../home/HomeScreen';
import { MORE_ICONS } from '../home/more-icons';
import { episodeLabel } from '../movies/movies-state';
import { TouchDetails } from './touch-programme';

/**
 * The Home tab on a phone (RELAY step 103f1): Home drawn for touch over the TV's (`HomeScreen`),
 * which stays under it (hidden: `html[data-touch-home]`, ./touch-app.css) with its zones and ids.
 * Every shelf is drawn, one under the other, and the page scrolls; each shelf's tiles are a row the
 * finger scrolls sideways. A tap on a tile is the remote's OK on it (`Screen.click`: a movie's
 * details, a series, a channel played, a programme's details), so every way in stays Home's own
 * `onSelect`. The scrolls move Home's view (`home.scrollTo` for the shelves, `Screen.scrollTo` for
 * a shelf's tiles), so its posters come for the tiles in view as the TV's do. A programme's
 * details from "Coming up for you" are the guide's sheet (103e2) over the touch Home.
 */

/** `<html>`'s attribute while the touch Home shows: the TV's Home hides under it. */
export const TOUCH_HOME_ATTR = 'data-touch-home';

/** Whether the touch Home draws: Home open with it or its programme's details on top. */
export function touchHomeShown(screen: string, open: boolean): boolean {
  return open && (screen === HOME_SCREEN || screen === HOME_DETAILS);
}

/** A box along one axis: where it starts and ends, in px. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * The first of `boxes` (in their order) mostly in `view`: more than half of it inside, else the
 * first that reaches into it at all (a box wider than the view); 0 when none does. Direction-free:
 * the boxes are screen spans, so a right-to-left row's first is its rightmost.
 */
export function firstInView(boxes: readonly Span[], view: Span): number {
  let touching = -1;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i]!;
    const inside = Math.min(box.end, view.end) - Math.max(box.start, view.start);
    if (inside <= 0) continue;
    if (inside * 2 > box.end - box.start) return i;
    if (touching === -1) touching = i;
  }
  return touching === -1 ? 0 : touching;
}

/** The children of `el` as spans along `axis`, and `el`'s own. */
function spansOf(el: HTMLElement, axis: 'x' | 'y'): { boxes: Span[]; view: Span } {
  const span = (r: DOMRect | ClientRect): Span => (axis === 'x' ? { start: r.left, end: r.right } : { start: r.top, end: r.bottom });
  const boxes: Span[] = [];
  for (let i = 0; i < el.children.length; i++) boxes.push(span(el.children[i]!.getBoundingClientRect()));
  return { boxes, view: span(el.getBoundingClientRect()) };
}

/** Calls `run` once a frame, however many scroll events the frame had. */
function useFrame(run: () => void): () => void {
  const asked = useRef(false);
  const latest = useRef(run);
  latest.current = run;
  return () => {
    if (asked.current) return;
    asked.current = true;
    requestAnimationFrame(() => {
      asked.current = false;
      latest.current();
    });
  };
}

/** The number of tiles shelf `shelf` has on `screen`. */
export function shelfCount(screen: Pick<Screen, 'zone'>, shelf: string): number {
  const zone = screen.zone(shelf) as { readonly count?: number };
  return typeof zone.count === 'number' ? zone.count : 0;
}

/** Marks `<html>` while the touch Home shows. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_HOME_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_HOME_ATTR);
  }, []);
}

interface ShelfProps {
  readonly home: Home;
  readonly screen: Screen;
  readonly shelf: ShelfId;
  readonly i18n: AppI18n;
  readonly clock: number;
}

/** A tile's picture: the poster or logo (its failure shows the words instead), else `fallback`. */
function Art({ home, src, fallback, class: extra }: { readonly home: Home; readonly src: string | undefined; readonly fallback: ComponentChildren; readonly class: string }) {
  return (
    <span class={`tk-home__art ${extra}`}>
      {src !== undefined ? <img class="tk-home__image" src={src} alt="" onLoad={() => home.posterLoaded(src)} onError={() => home.posterFailed(src)} /> : fallback}
    </span>
  );
}

/** One tile of `shelf`, as Home's TV tile has it, for touch. */
function ShelfTile({ home, screen, shelf, i18n, clock, index }: ShelfProps & { readonly index: number }) {
  const { t } = i18n;
  const press = (): void => {
    screen.click(shelf, index);
  };
  const testId = `touch-home-${shelf}-${index}`;
  if (shelf === HOME_MORE) {
    const tile = home.invite(index);
    if (tile === null) return <span class="tk-home__tile tk-home__tile--wide" />;
    return (
      <button type="button" class="tk-home__tile tk-home__tile--wide tk-home__tile--more" data-testid={testId} onClick={press}>
        <span class="tk-home__art tk-home__art--wide tk-home__art--more">{MORE_ICONS[tile]}</span>
        <span class="tk-home__name">{t(MORE_TEXT[tile])}</span>
      </button>
    );
  }
  const found = home.item(shelf, index);
  const poster = home.poster(shelf, index);
  const name = (text: string, extra = ''): JSX.Element => (
    <span class={`tk-home__name${extra}`} dir="auto" translate={false}>
      {text}
    </span>
  );
  if (shelf === HOME_COMING) {
    const programme = home.programme(index);
    return (
      <button type="button" class="tk-home__tile tk-home__tile--wide" data-testid={testId} onClick={press}>
        <Art home={home} src={poster} class="tk-home__art--wide tk-home__art--logo" fallback={found === null ? null : name(found.name, ' tk-home__art-name')} />
        {name(programme === null ? '' : programme.title === '' ? t('reminders.untitled') : programme.title)}
        {programme !== null && <span class="tk-home__sub">{comingWhen(i18n, programme.start, clock)}</span>}
      </button>
    );
  }
  if (landscapeShelf(shelf)) {
    // (No logo: the box empty, the name under it.)
    return (
      <button type="button" class="tk-home__tile tk-home__tile--wide" data-testid={testId} onClick={press}>
        <Art home={home} src={poster} class="tk-home__art--wide tk-home__art--logo" fallback={null} />
        {name(found === null ? '' : found.name)}
      </button>
    );
  }
  // A name that ends in "S01 E01" (a playlist's episode): the mark under the name.
  const label = found === null ? null : episodeLabel(found.name);
  const progress = home.progress(shelf, index);
  return (
    <button type="button" class="tk-home__tile tk-home__tile--poster" data-testid={testId} onClick={press}>
      <Art home={home} src={poster} class="tk-home__art--poster" fallback={null} />
      {progress !== undefined && <ProgressBar value={progress} size="s" class="tk-home__progress" />}
      {name(label === null ? '' : label.title)}
      {label !== null && label.mark !== null && <span class="tk-home__sub">{label.mark}</span>}
    </button>
  );
}

/** A shelf: its title over its tiles, a row the finger scrolls sideways. */
function Shelf(props: ShelfProps) {
  const { screen, shelf, i18n } = props;
  const { t } = i18n;
  const row = useRef<HTMLDivElement>(null);
  const count = shelfCount(screen, shelf);
  // The tiles in view are Home's view of the shelf, so their posters come.
  const onScroll = useFrame(() => {
    const el = row.current;
    if (el === null || !screen.open) return;
    const { boxes, view } = spansOf(el, 'x');
    const first = firstInView(boxes, view);
    if (first !== screen.position(shelf).top) screen.scrollTo(shelf, first);
  });
  const tiles: JSX.Element[] = [];
  for (let i = 0; i < count; i++) tiles.push(<ShelfTile key={i} {...props} index={i} />);
  return (
    <section class={`tk-home__shelf${landscapeShelf(shelf) ? ' tk-home__shelf--wide' : ''}`} data-testid={`touch-home-shelf-${shelf}`} data-count={count}>
      <h2 class="tk-home__shelf-title">{t(SHELF_TITLES[shelf])}</h2>
      {shelf === HOME_COMING && <p class="tk-home__shelf-note">{t('home.comingLine')}</p>}
      <div ref={row} class="tk-home__row" role="list" data-testid={`touch-home-row-${shelf}`} onScroll={onScroll}>
        {tiles}
      </div>
    </section>
  );
}

export interface TouchHomeProps {
  readonly home: Home;
  readonly i18n: AppI18n;
  readonly nav: Navigator;
  /** The screen on top of the live navigator. */
  readonly top: string;
  /** The live screen's clock at its last minute tick (ms): "Coming up for you"'s times. */
  readonly clock: number;
}

/** The Home tab's view: the title, then every shelf; a programme's details as a sheet over it. */
export function TouchHome({ home, i18n, nav, top, clock }: TouchHomeProps) {
  useShownMark();
  const { t } = i18n;
  const body = useRef<HTMLDivElement>(null);
  const screen = home.screen.value;
  const status = home.status.value;
  const shelves = home.shelves.value;
  // Read so the tiles draw again when the shelves or the posters change.
  const version = home.version.value;
  // The shelves in view are Home's view, so their posters come.
  const onScroll = useFrame(() => {
    const el = body.current;
    if (el === null) return;
    const sections = el.querySelector('.tk-home__shelves');
    if (sections === null) return;
    const { boxes } = spansOf(sections as HTMLElement, 'y');
    const first = firstInView(boxes, spansOf(el, 'y').view);
    if (first !== home.top.peek()) home.scrollTo(first);
  });
  if (screen === null) return null;
  return [
    <section key="view" class="tk-home" data-testid="touch-home" data-status={status} data-version={version} data-shelves={shelves.join(' ')}>
      <header class="tk-home__header">
        <h1 class="tk-home__title">{t('home.title')}</h1>
      </header>
      <div ref={body} class="tk-home__body" data-testid="touch-home-body" onScroll={onScroll}>
        {status === 'loading' && (
          <div class="tk-home__message">
            <Spinner size="l" label={t('home.loading')} testId="touch-home-spinner" />
          </div>
        )}
        {status === 'empty' && (
          <div class="tk-home__message" data-testid="touch-home-empty">
            <p class="tk-home__text">{t('home.empty')}</p>
          </div>
        )}
        {status === 'failed' && (
          <div class="tk-home__message" data-testid="touch-home-failed">
            <p class="tk-home__text">{t('home.failed')}</p>
            <TouchButton label={t('live.retry')} variant="primary" testId="touch-home-retry" onPress={() => screen.click(HOME_RETRY, 0)} />
          </div>
        )}
        {status === 'ready' && shelves[0] === HOME_MORE && (
          <p class="tk-home__text tk-home__text--above" data-testid="touch-home-empty">
            {t('home.empty')}
          </p>
        )}
        {status === 'ready' && (
          <div class="tk-home__shelves">
            {shelves.map((shelf) => (
              <Shelf key={shelf} home={home} screen={screen} shelf={shelf} i18n={i18n} clock={clock} />
            ))}
          </div>
        )}
      </div>
    </section>,
    // Beside the view: the sheet sits over the tab bar too.
    top === HOME_DETAILS && home.details !== null && <TouchDetails key="details" id={HOME_DETAILS} details={home.details} nav={nav} i18n={i18n} />,
  ];
}
