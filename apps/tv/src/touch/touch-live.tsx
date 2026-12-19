import type { ComponentType } from 'preact';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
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
import type { Movies } from '../movies/movies-state';
import { MOVIES_SCREEN, SERIES_SCREEN } from '../movies/movies-state';
import { MOVIE_SCREEN } from '../movies/movie-details';
import { SHOW_SCREEN } from '../shows/show-details';
import { TOUCH_ICONS } from './touch-icons';

/**
 * The touch app's live view (RELAY step 103b1): the TV's (`LiveApp`, handed in by main) with the
 * tab bar, along the bottom on a phone and a rail down the start side from 800 px (`tabsPlacement`).
 * The TV's screens stay inside for now (103b2 on draw them for touch). A Fragment, so the live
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
  readonly searchPage?: Pick<SearchHost, 'open'> | null;
}

/** A tap on tab `id` while `current` is shown: back to the live screen, then the tab's screen (the Live tab's is the live screen). */
export function pickTab(id: string, current: TouchTabId, hosts: TabHosts): void {
  if (id === current && id !== 'live') return;
  const { live } = hosts;
  if (!backToLive(live.nav)) return;
  if (id === 'home') hosts.home?.open();
  else if (id === 'guide') live.openGuide();
  else if (id === 'library') hosts.movies?.open();
  else if (id === 'search') hosts.searchPage?.open(searchFrom('live', live.rail.value[live.category.value]));
}

/** The tabs in `i18n`'s words. */
export function touchTabs(i18n: AppI18n): TouchTab[] {
  const t = i18n.t;
  return [
    { id: 'home', label: t('home.title'), icon: TOUCH_ICONS.home },
    { id: 'live', label: t('live.title'), icon: TOUCH_ICONS.live },
    { id: 'guide', label: t('guide.title'), icon: TOUCH_ICONS.guide },
    { id: 'library', label: t('touch.library'), icon: TOUCH_ICONS.movies },
    { id: 'search', label: t('search.open'), icon: TOUCH_ICONS.search },
  ];
}

/** The touch app's live view around the TV's `Live`. */
export function touchLive(Live: ComponentType<LiveAppProps>): ComponentType<LiveAppProps> {
  return function TouchLive(props: LiveAppProps) {
    const { live, home = null, movies = null, searchPage = null, onLanguage } = props;
    // The tabs' words: the page's language once the live view has set it (`LiveApp`'s `onLanguage`).
    const words = useSignal<AppI18n | null>(null);
    const width = useSignal(window.innerWidth);
    useEffect(() => {
      const resized = (): void => {
        width.value = window.innerWidth;
      };
      window.addEventListener('resize', resized);
      return () => window.removeEventListener('resize', resized);
    }, []);
    const screen = useFocus(live.binding).screen;
    const current = tabOf(screen, [...(searchPage?.file.loaded.value?.screens ?? [])]);
    const languageIn = (): void => {
      words.value = appI18n(document.documentElement.lang);
      onLanguage?.();
    };
    return (
      <>
        <Live {...props} onLanguage={languageIn} />
        {words.value !== null && (
          <TouchTabs
            tabs={touchTabs(words.value)}
            current={current}
            placement={tabsPlacement(width.value)}
            testId="touch-tabs"
            onPick={(id) => pickTab(id, current, { live, home, movies, searchPage })}
          />
        )}
      </>
    );
  };
}
