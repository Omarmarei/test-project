import { signal } from '@preact/signals';
import { render } from 'preact';
import type { Screen } from '@lablo/ui';
import { bindFocus, createNavigator, localeDir, resolveLocale, useFocus } from '@lablo/ui';
import type { TabsPlacement, TouchTab } from '@lablo/ui/touch';
import { TouchButton, TouchList, TouchTabs, tabsPlacement } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage } from '../i18n';
import './touch-kit.css';

/** The made-up channels on the kit's page: enough that only a window is ever drawn. */
export const KIT_CHANNELS = 5000;
/** A channel row's height in px. */
export const KIT_ROW = 56;
/** The header's height (its buttons) and the bottom tabs' (56 px and their 1 px border). */
const HEADER = 64;
const TABS = 57;

const ZONE = 'channels';

/** The kit page's channel `index` (made up, as the gallery's are). */
function channelName(index: number): string {
  return `Lablo Channel ${index + 1}`;
}

/** The rows the list shows on a window `height` px tall with the tabs `placement`. */
export function kitRows(height: number, placement: TabsPlacement): number {
  return Math.max(1, Math.floor((height - HEADER - (placement === 'bottom' ? TABS : 0)) / KIT_ROW));
}

function icon(path: string) {
  return (
    <svg viewBox="0 0 24 24">
      <path d={path} />
    </svg>
  );
}

const ICONS = {
  home: icon('M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z'),
  live: icon('M3 6h18v12H3zm2 2v8h14V8z'),
  guide: icon('M3 5h18v2H3zm0 6h18v2H3zm0 6h12v2H3z'),
  movies: icon('M4 4h16v16H4zm2 2v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2zm10-10v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2z'),
  search: icon('M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z'),
} as const;

interface Kit {
  readonly i18n: AppI18n;
  readonly screen: Screen;
  readonly binding: ReturnType<typeof bindFocus>;
}

function KitPage({ kit, placement, tab, picked }: { kit: Kit; placement: TabsPlacement; tab: string; picked: number }) {
  const { i18n, screen, binding } = kit;
  const t = i18n.t;
  const focus = useFocus(binding);
  const tabs: TouchTab[] = [
    { id: 'home', label: t('home.title'), icon: ICONS.home },
    { id: 'live', label: t('live.title'), icon: ICONS.live },
    { id: 'guide', label: t('guide.title'), icon: ICONS.guide },
    { id: 'movies', label: t('movies.title'), icon: ICONS.movies },
    { id: 'search', label: t('search.open'), icon: ICONS.search },
  ];
  return (
    <div class={`tk-kit tk-kit--${placement}`} data-testid="touch-kit" data-focus={focus.index} data-picked={picked}>
      <TouchTabs
        tabs={tabs}
        current={tab}
        placement={placement}
        testId="touch-tabs"
        onPick={(id) => {
          shownTab.value = id;
        }}
      />
      <div class="tk-kit__main">
        <header class="tk-kit__header">
          <p class="tk-kit__picked" translate={false} data-testid="touch-picked">
            {picked < 0 ? '' : channelName(picked)}
          </p>
          <TouchButton label={t('search.open')} icon={ICONS.search} iconOnly testId="touch-search" />
          <TouchButton label={t('action.close')} testId="touch-close" />
          <TouchButton label={t('action.play')} variant="primary" disabled={picked < 0} testId="touch-play" />
        </header>
        <TouchList
          binding={binding}
          screen={screen}
          zone={ZONE}
          rowHeight={KIT_ROW}
          label={t('player.channels')}
          testId="touch-list"
          class="tk-kit__list"
          renderRow={(index) => (
            <span class="tk-kit__row" translate={false}>
              <span class="tk-kit__number">{101 + index}</span>
              <span class="tk-kit__name">{channelName(index)}</span>
            </span>
          )}
        />
      </div>
    </div>
  );
}

const shownTab = signal('live');
const pickedRow = signal(-1);
const placed = signal<TabsPlacement>('bottom');

/**
 * The touch kit's page (RELAY step 102e1): `pnpm dev` with `?ui=touch` (main.tsx, behind
 * `__PLATFORM__ === 'browser'`, so no TV build holds it). Look A's tabs (bottom; a side rail from
 * 800 px wide), header buttons, and a list of 5,000 made-up channels over a real `Screen`: a
 * scroll moves the zone's view, a tap selects. `?locale=ar-SA` lays it out right to left. The
 * `touch` Playwright project drives it (e2e/touch-kit.touch.ts); `window.labloTouchKit.focus(i)`
 * moves the focus from code, as an app would.
 */
export async function showTouchKit(search: string): Promise<void> {
  const root = document.getElementById('app');
  if (root === null) throw new Error('#app element missing from index.html');
  const locale = resolveLocale(new URLSearchParams(search).get('locale') ?? 'en-US');
  if (locale.language !== 'en') await loadLanguage(locale.language);
  const i18n = appI18n(locale);
  const dir = localeDir(locale.language);
  document.documentElement.dir = dir;
  document.documentElement.lang = locale.language;
  const rows = (): number => kitRows(window.innerHeight, tabsPlacement(window.innerWidth));
  const nav = createNavigator({
    root: {
      id: 'touch-kit',
      zones: [{ id: ZONE, kind: 'list', axis: 'vertical', count: KIT_CHANNELS, visible: rows() }],
      onSelect: (focus) => {
        pickedRow.value = focus.index;
      },
    },
    dir,
    rootBack: 'platform-back',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const screen = nav.top;
  const kit: Kit = { i18n, screen, binding: bindFocus(nav) };
  const layout = (): void => {
    placed.value = tabsPlacement(window.innerWidth);
    const zone = screen.zone(ZONE);
    if (zone.kind === 'list') screen.update({ ...zone, visible: rows() });
  };
  layout();
  window.addEventListener('resize', layout);
  (window as { labloTouchKit?: { focus: (index: number) => void } }).labloTouchKit = {
    focus: (index) => {
      screen.focus(ZONE, index);
    },
  };
  const Page = () => <KitPage kit={kit} placement={placed.value} tab={shownTab.value} picked={pickedRow.value} />;
  render(<Page />, root);
}
