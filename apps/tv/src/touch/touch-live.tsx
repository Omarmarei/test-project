import type { ComponentType } from 'preact';
import { useSignal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Navigator } from '@lablo/ui';
import { useFocus } from '@lablo/ui';
import type { TouchTab } from '@lablo/ui/touch';
import { TouchTabs, tabsPlacement } from '@lablo/ui/touch';
import { GUIDE_SCREEN } from '../guide/guide-state';
import { NOW_SCREEN } from '../guide/now-menu';
import { DETAILS_SCREEN } from '../guide/programme-details';
import type { Home } from '../home/home-state';
import { HOME_DETAILS, HOME_SCREEN } from '../home/home-state';
import type { AppI18n } from '../i18n';
import { appI18n } from '../i18n';
import type { SearchHost } from '../lazy/search-file';
import { SEARCH_LOADING } from '../lazy/search-file';
import type { LiveAppProps } from '../live/LiveApp';
import type { Live } from '../live/live-state';
import { searchFrom } from '../live/live-state';
import type { Movies, PosterKind } from '../movies/movies-state';
import { MOVIES_SCREEN, SERIES_SCREEN } from '../movies/movies-state';
import { MOVIE_SCREEN } from '../movies/movie-details';
import { SHOW_SCREEN } from '../shows/show-details';
import { TouchGuide, guideLayout, touchGuideShown } from './touch-guide';
import { TouchHome, touchHomeShown } from './touch-home';
import { TouchLibrary, touchLibraryShown } from './touch-library';
import { TOUCH_ICONS } from './touch-icons';
import { TouchLiveTab, liveLayout, touchLiveShown } from './touch-live-tab';
import { TouchMovie, touchMovieShown } from './touch-movie';
import { TouchPlayer, playerWide, touchPlayerShown } from './touch-player';

/**
 * The touch app's live view (RELAY step 103b1): the TV's (`LiveApp`, handed in by main) with the
 * tab bar, along the bottom on a phone and a rail down the start side from 800 px (`tabsPlacement`).
 * The TV's screens stay inside for now; the live screen draws for touch over the TV's (step 103b2, ./touch-live-tab.tsx), the guide over the TV's guide (103e1, ./touch-guide.tsx). A Fragment, so the live
 * screen's `<main data-screen>` stays a child of `#app`, where e2e and the phone walk read it.
 */

/** The tabs, in their order. */
export const TOUCH_TABS = ['home', 'live', 'guide', 'library', 'search'] as const;
export type TouchTabId = (typeof TOUCH_TABS)[number];

/** The live screen's id on the live navigator, the root under every tab's screen. */
const LIVE_SCREEN = 'live';

/** At most this many Backs to reach the live screen: no screen stack is deeper. */
const MAX_BACKS = 12;

/** The tab a screen on the live navigator belongs to: search's are `searchScreens` (search.js's, and its loading screen). */
export function tabOf(screen: string, searchScreens: readonly string[]): TouchTabId {
  if (screen === HOME_SCREEN || screen === HOME_DETAILS) return 'home';
  if (screen === GUIDE_SCREEN || screen === DETAILS_SCREEN || screen === NOW_SCREEN) return 'guide';
  if (screen === MOVIES_SCREEN || screen === SERIES_SCREEN || screen === MOVIE_SCREEN || screen === SHOW_SCREEN) return 'library';
  if (screen === SEARCH_LOADING || searchScreens.indexOf(screen) !== -1) return 'search';
  return 'live';
}

/**
 * Back to the live screen, as the remote's Back would go, a screen at a time, so each closes its
 * own way (home and movies clear what they hold on their close; `nav.back()` would skip that).
 * A Back may first move the focus inside its screen (the movies' grid to their rail), so it stops
 * only when a Back changes nothing: the same screen on top, the focus where it was. True once the
 * live screen is on top.
 */
export function backToLive(nav: Pick<Navigator, 'top' | 'handle' | 'snapshot'>): boolean {
  for (let backs = 0; backs < MAX_BACKS && nav.top.id !== LIVE_SCREEN; backs++) {
    const top = nav.top;
    const focus = nav.snapshot();
    nav.handle('BACK');
    const now = nav.snapshot();
    if (nav.top === top && now.zone === focus.zone && now.index === focus.index) break;
  }
  return nav.top.id === LIVE_SCREEN;
}

/** What a tab opens: the live state's and its neighbours' own openings, as the TV's header buttons. */
export interface TabHosts {
  readonly live: Pick<Live, 'nav' | 'openGuide' | 'rail' | 'category'>;
  readonly home?: Pick<Home, 'open'> | null;
  readonly movies?: Pick<Movies, 'open'> | null;
  readonly series?: Pick<Movies, 'open'> | null;
  /** The poster screen the Library tab opens: the one last shown (movies at first). */
  readonly library?: PosterKind;
  readonly searchPage?: Pick<SearchHost, 'open'> | null;
}

/** A tap on tab `id` while `current` is shown: back to the live screen, then the tab's screen (the Live tab's is the live screen). */
export function pickTab(id: string, current: TouchTabId, hosts: TabHosts): void {
  if (id === current && id !== 'live') return;
  const { live } = hosts;
  if (!backToLive(live.nav)) return;
  if (id === 'home') hosts.home?.open();
  else if (id === 'guide') live.openGuide();
  else if (id === 'library') (hosts.library === 'series' ? hosts.series : hosts.movies)?.open();
  else if (id === 'search') hosts.searchPage?.open(searchFrom('live', live.rail.value[live.category.value]));
}

/** The Library's Movies or Series chip (step 103f2): back to the live screen, then that poster screen. */
export function openLibrary(kind: PosterKind, hosts: TabHosts): void {
  pickTab('library', 'live', { ...hosts, library: kind });
}

/** The poster kind of `screen` when it is one of the Library's (movies or series), else `null`. */
export function libraryKindOf(screen: string): PosterKind | null {
  return screen === MOVIES_SCREEN ? 'movie' : screen === SERIES_SCREEN ? 'series' : null;
}

/** The tabs in `i18n`'s words. */
export function touchTabs(i18n: AppI18n): TouchTab[] {
  const t = i18n.t;
  return [
    { id: 'home', label: t('home.title'), icon: TOUCH_ICONS.home },
    { id: 'live', label: t('live.title'), icon: TOUCH_ICONS.live },
    { id: 'guide', label: t('guide.title'), icon: TOUCH_ICONS.guide },
    { id: 'library', label: t('touch.library'), icon: TOUCH_ICONS.movies },
    { id: 'search', label: t('touch.search'), icon: TOUCH_ICONS.search },
  ];
}

/** `<html>`'s properties the tab bar's size goes in, for the views beside it (./touch-app.css). */
export const TABS_BOTTOM = '--tk-tabs-bottom';
export const TABS_SIDE = '--tk-tabs-side';

/** The room the tab bar `box` takes: its height along the bottom, or its width as a side rail. */
export function tabsInset(box: { readonly offsetHeight: number; readonly offsetWidth: number } | null, side: boolean): { bottom: number; side: number } {
  if (box === null) return { bottom: 0, side: 0 };
  return side ? { bottom: 0, side: box.offsetWidth } : { bottom: box.offsetHeight, side: 0 };
}

/** Keeps `TABS_BOTTOM` and `TABS_SIDE` on the tab bar's size: it grows with the text and the system bar's inset. */
function useTabsInset(side: boolean): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const box = document.querySelector<HTMLElement>('#app > .tk-tabs');
    const apply = (): void => {
      const inset = tabsInset(box, side);
      root.style.setProperty(TABS_BOTTOM, `${inset.bottom}px`);
      root.style.setProperty(TABS_SIDE, `${inset.side}px`);
    };
    apply();
    if (box === null || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(apply);
    watch.observe(box);
    return () => watch.disconnect();
  });
}

/** The touch app's live view around the TV's `Live`. */
export function touchLive(Live: ComponentType<LiveAppProps>): ComponentType<LiveAppProps> {
  return function TouchLive(props: LiveAppProps) {
    const { live, player = null, home = null, movies = null, series = null, details = null, searchPage = null, favourites = null, guide = null, onLanguage } = props;
    // The tabs' words: the page's language once the live view has set it (`LiveApp`'s `onLanguage`).
    const words = useSignal<AppI18n | null>(null);
    const width = useSignal(window.innerWidth);
    const height = useSignal(window.innerHeight);
    useEffect(() => {
      const resized = (): void => {
        width.value = window.innerWidth;
        height.value = window.innerHeight;
      };
      window.addEventListener('resize', resized);
      return () => window.removeEventListener('resize', resized);
    }, []);
    const screen = useFocus(live.binding).screen;
    // The Library tab opens the poster screen last shown (step 103f2).
    const library = useRef<PosterKind>('movie');
    library.current = libraryKindOf(screen) ?? library.current;
    const shelf = library.current === 'series' ? series : movies;
    const current = tabOf(screen, [...(searchPage?.file.loaded.value?.screens ?? [])]);
    const placement = tabsPlacement(width.value);
    useTabsInset(placement === 'side');
    const shown = words.value !== null && touchLiveShown(screen, live.status.value, live.home.zone('channels'));
    // The guide (step 103e1): over the TV's guide screen, beside the tab bar; its details and on-air menu as sheets (103e2).
    const guideShown = words.value !== null && guide !== null && touchGuideShown(screen, guide.screen.value !== null, { details: guide.details.shown.value !== null, now: guide.nowMenu.shown.value !== null });
    // Home (step 103f1): over the TV's Home, beside the tab bar; a programme's details as a sheet.
    const homeShown = words.value !== null && home !== null && touchHomeShown(screen, home.screen.value !== null);
    // The Library (step 103f2): over the TV's movies or series screen, beside the tab bar.
    const libraryShown = words.value !== null && shelf !== null && touchLibraryShown(screen, shelf.screen.value !== null);
    // A movie's details (step 103f3): over the TV's details, from the Library, Home or the search, beside the tab bar.
    const movieShown = words.value !== null && details !== null && touchMovieShown(screen, details.screen.value !== null);
    const hosts: TabHosts = { live, home, movies, series, library: library.current, searchPage };
    // The player, upright (step 103c1) or sideways (103d1): over the TV's, with no tab bar.
    const playing = words.value !== null && player !== null && touchPlayerShown(screen);
    const languageIn = (): void => {
      words.value = appI18n(document.documentElement.lang);
      onLanguage?.();
    };
    return (
      <>
        <Live {...props} onLanguage={languageIn} />
        {shown && words.value !== null && <TouchLiveTab live={live} i18n={words.value} favourites={favourites} layout={liveLayout(placement)} />}
        {guideShown && guide !== null && words.value !== null && <TouchGuide live={live} guide={guide} i18n={words.value} nav={live.binding.nav} top={screen} layout={guideLayout(placement)} />}
        {homeShown && home !== null && words.value !== null && <TouchHome home={home} i18n={words.value} nav={live.binding.nav} top={screen} clock={live.clock.value} />}
        {libraryShown && shelf !== null && words.value !== null && <TouchLibrary movies={shelf} i18n={words.value} onKind={(kind) => openLibrary(kind, hosts)} />}
        {movieShown && details !== null && words.value !== null && <TouchMovie details={details} i18n={words.value} />}
        {playing && player !== null && words.value !== null && <TouchPlayer live={live} player={player} i18n={words.value} wide={playerWide(width.value, height.value)} />}
        {words.value !== null && !playing && (
          <TouchTabs
            tabs={touchTabs(words.value)}
            current={current}
            placement={placement}
            testId="touch-tabs"
            onPick={(id) => pickTab(id, current, hosts)}
          />
        )}
      </>
    );
  };
}
