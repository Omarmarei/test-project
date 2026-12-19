import { signal } from '@preact/signals';
import { render } from 'preact';
import type { Screen } from '@lablo/ui';
import { bindFocus, createNavigator, localeDir, resolveLocale, useFocus } from '@lablo/ui';
import type { TabsPlacement, TouchMetrics, TouchTab } from '@lablo/ui/touch';
import { Sheet, TouchButton, TouchField, TouchList, TouchMenu, TouchTabs, applyTouchMetrics, fieldId, tabsPlacement } from '@lablo/ui/touch';
import type { AppI18n } from '../i18n';
import { appI18n, loadLanguage } from '../i18n';
import './touch-kit.css';

/** The made-up channels on the kit's page: enough that only a window is ever drawn. */
export const KIT_CHANNELS = 5000;
/** A channel row's height in rem: 56 px at the default text size. */
export const KIT_ROW_REM = 3.5;

const ZONE = 'channels';

/** The kit page's channel `index` (made up, as the gallery's are). */
function channelName(index: number): string {
  return `Lablo Channel ${index + 1}`;
}

/**
 * What a phone's shell would hand over, from the page's address (step 102e3): `fontScale=1.3`
 * (the system's font size), `large=on` ("Larger text") and `insets=top,right,bottom,left` in px.
 */
export function kitMetrics(params: URLSearchParams): TouchMetrics {
  const sides = (params.get('insets') ?? '').split(',').map(Number);
  const side = (i: number): number => sides[i] ?? 0;
  return {
    fontScale: Number(params.get('fontScale') ?? '1'),
    largeText: params.get('large') === 'on',
    insets: { top: side(0), right: side(1), bottom: side(2), left: side(3) },
  };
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
    <div
      class={`tk-kit tk-kit--${placement}`}
      data-testid="touch-kit"
      data-focus={focus.index}
      data-picked={picked}
      data-favourite={favouriteRow.value}
      data-made={madeList.value}
    >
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
          <TouchButton
            label={t('favourites.new')}
            testId="touch-new"
            onPress={() => {
              sheetOpen.value = true;
            }}
          />
          <TouchButton label={t('action.play')} variant="primary" disabled={picked < 0} testId="touch-play" />
        </header>
        <TouchList
          binding={binding}
          screen={screen}
          zone={ZONE}
          rowRem={KIT_ROW_REM}
          label={t('player.channels')}
          testId="touch-list"
          class="tk-kit__list"
          renderRow={(index) => (
            <span class="tk-kit__row" translate={false}>
              <span class="tk-kit__number">{101 + index}</span>
              <span class="tk-kit__name">{channelName(index)}</span>
            </span>
          )}
          onLongPress={(index) => {
            menuRow.value = index;
          }}
        />
      </div>
      <TouchMenu
        open={menuRow.value >= 0}
        title={menuRow.value < 0 ? '' : channelName(menuRow.value)}
        closeLabel={t('action.close')}
        items={[
          { id: 'play', label: t('action.play') },
          { id: 'favourite', label: t('action.favourite') },
        ]}
        testId="touch-menu"
        onClose={closeMenu}
        onPick={(id) => {
          const row = shownMenu;
          if (id === 'play') screen.click(ZONE, row);
          else favouriteRow.value = row;
        }}
      />
      <Sheet open={sheetOpen.value} title={t('favourites.new')} closeLabel={t('action.close')} testId="touch-sheet" onClose={closeSheet}>
        <TouchField
          id={NAME_FIELD}
          label={t('field.name')}
          value={listName.value}
          hint={t('favourites.nameHint', { name: t('category.favourites') })}
          enterKey="done"
          testId="touch-name"
          onInput={(value) => {
            listName.value = value;
          }}
        />
        <TouchButton
          label={t('favourites.create')}
          variant="primary"
          testId="touch-create"
          onPress={() => {
            madeList.value = listName.value;
            closeSheet();
          }}
        />
      </Sheet>
    </div>
  );
}

const shownTab = signal('live');
const pickedRow = signal(-1);
const placed = signal<TabsPlacement>('bottom');
/** The row whose long-press menu is open, or -1. */
const menuRow = signal(-1);
/** The row the menu was about, kept while it closes. */
let shownMenu = -1;
const favouriteRow = signal(-1);
const sheetOpen = signal(false);
const listName = signal('');
const madeList = signal('');
const NAME_FIELD = fieldId();

function closeMenu(): void {
  if (menuRow.value >= 0) shownMenu = menuRow.value;
  menuRow.value = -1;
}

function closeSheet(): void {
  sheetOpen.value = false;
}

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
  const params = new URLSearchParams(search);
  const locale = resolveLocale(params.get('locale') ?? 'en-US');
  if (locale.language !== 'en') await loadLanguage(locale.language);
  const i18n = appI18n(locale);
  const dir = localeDir(locale.language);
  document.documentElement.dir = dir;
  document.documentElement.lang = locale.language;
  applyTouchMetrics(document.documentElement, kitMetrics(params));
  const nav = createNavigator({
    root: {
      id: 'touch-kit',
      // The list sets `visible` from its box and its rows' height (step 102e3).
      zones: [{ id: ZONE, kind: 'list', axis: 'vertical', count: KIT_CHANNELS, visible: 1 }],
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
  };
  layout();
  window.addEventListener('resize', layout);
  (window as { labloTouchKit?: { focus: (index: number) => void; metrics: (query: string) => void } }).labloTouchKit = {
    focus: (index) => {
      screen.focus(ZONE, index);
    },
    // As the shell would on a change (the font size, Larger text, the phone turned): `fontScale=…&large=…&insets=…`.
    metrics: (query) => {
      applyTouchMetrics(document.documentElement, kitMetrics(new URLSearchParams(query)));
    },
  };
  const Page = () => <KitPage kit={kit} placement={placed.value} tab={shownTab.value} picked={pickedRow.value} />;
  render(<Page />, root);
}
