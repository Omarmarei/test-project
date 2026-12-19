import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Screen } from '@lablo/ui';
import { useZone } from '@lablo/ui';
import { TouchList, TouchMenu } from '@lablo/ui/touch';
import type { TabsPlacement } from '@lablo/ui/touch';
import type { CatalogItem } from '@lablo/core';
import type { AppI18n } from '../i18n';
import { entryLabel } from '../live/LiveApp';
import type { Live, LiveRow } from '../live/live-state';

/**
 * The Live tab on a phone (RELAY step 103b2): the live screen drawn for touch over the TV's, which
 * stays under it (hidden: `html[data-touch-live]`, ./touch-app.css) for its keys and its ids. The
 * groups are the rail's entries as a row of chips, the channels the live screen's own `channels`
 * zone as a `TouchList`, so a tap is the remote's OK on the row (`Screen.click`: the TV's player
 * opens) and a chip's tap is OK on the rail's entry; the focus ids stay `live/channels/N`, which
 * e2e and the phone walk read. A long press opens a menu: Play, Add to favourites (the TV's
 * favourites panel, as the red key).
 */

/** The live screen's id on the live navigator. */
const LIVE_SCREEN = 'live';

/** A channel row's height in `rem`: two lines (name, what's on), 64 px at the default text size. */
export const LIVE_ROW_REM = 4;

/** `<html>`'s attribute while the touch Live tab shows: the TV's header and list hide under it. */
export const TOUCH_LIVE_ATTR = 'data-touch-live';

/**
 * Whether the Live tab draws for touch: the live screen on top with its list ready, as rows (the
 * "Grid" channel view keeps the TV's drawing until the tablet step). Loading, empty, failed and
 * every screen over the live one (the player, the favourites panel, the exit question) stay the TV's.
 */
export function touchLiveShown(screen: string, status: string, channels: { readonly kind: string; readonly axis?: string }): boolean {
  return screen === LIVE_SCREEN && status === 'ready' && channels.kind === 'list' && channels.axis === 'vertical';
}

/** How the Live tab lays out its groups: a row of chips over the channels, or a pane beside them. */
export type LiveLayout = 'chips' | 'panes';

/**
 * The layout for where the tab bar sits (RELAY step 103b3): on a tablet (the bar a rail, from 800 px)
 * the groups are a pane beside the channels, on a phone a row of chips above them.
 */
export function liveLayout(placement: TabsPlacement): LiveLayout {
  return placement === 'side' ? 'panes' : 'chips';
}

/**
 * A channel's row, as the Live tab and the portrait player's list (step 103c2b) draw it: its
 * number, its name and what's on (`null`: a row the list hasn't read yet, drawn empty).
 */
export function channelRow(row: LiveRow | null, live: Pick<Live, 'guide'>, i18n: AppI18n) {
  if (row === null) return <span class="tk-live__row" />;
  const now = live.guide(row.item.key)?.now ?? null;
  return (
    <span class="tk-live__row">
      <span class="tk-live__number">{i18n.number(row.number)}</span>
      <span class="tk-live__text">
        <span class="tk-live__name" dir="auto" translate={false}>
          {row.item.name}
        </span>
        {now !== null && (
          <span class="tk-live__now" dir="auto" translate={false}>
            {now.title}
          </span>
        )}
      </span>
    </span>
  );
}

/** The long-press menu's items: their ids. */
export const MENU_PLAY = 'play';
export const MENU_FAVOURITE = 'favourite';

/** What the menu's items need: the live screen (Play is OK on the row) and the favourites panel. */
export interface MenuHosts {
  readonly screen: Pick<Screen, 'click'>;
  readonly row: (index: number) => LiveRow | null;
  readonly favourites: { show(item: CatalogItem): void } | null;
}

/** Item `id` of the menu on row `index`: Play as a tap on the row, Add to favourites as the red key on it. */
export function pickMenu(id: string, index: number, hosts: MenuHosts): void {
  if (id === MENU_PLAY) hosts.screen.click('channels', index);
  else if (id === MENU_FAVOURITE) {
    const row = hosts.row(index);
    if (row !== null) hosts.favourites?.show(row.item);
  }
}

/** Marks `<html>` while the Live tab shows, so the TV's header and list hide under it. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_LIVE_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_LIVE_ATTR);
  }, []);
}

export interface TouchLiveTabProps {
  readonly live: Live;
  readonly i18n: AppI18n;
  readonly favourites: { show(item: CatalogItem): void } | null;
  readonly layout: LiveLayout;
}

/** The Live tab's view: the title, then the groups (chips, or a pane on a tablet) and the channels. */
export function TouchLiveTab({ live, i18n, favourites, layout }: TouchLiveTabProps) {
  useShownMark();
  const { t } = i18n;
  const { binding, home } = live;
  const rail = useZone(binding, home, 'rail');
  const menuRow = useSignal(-1);
  const entries = live.rail.value;
  const shown = live.category.value;
  // Read so the rows draw again when chunks or now/next arrive.
  const version = live.version.value;
  const shownRow = menuRow.value;
  const menuFor = shownRow < 0 ? null : live.row(shownRow);
  return [
    <section key="view" class={`tk-live tk-live--${layout}`} data-testid="touch-live" data-layout={layout} data-category={shown} data-version={version}>
      <header class="tk-live__header">
        <h1 class="tk-live__title">{t('live.title')}</h1>
      </header>
      <div class="tk-live__body">
      <div class="tk-live__groups" role="list" data-testid="touch-groups">
        {entries.map((entry, i) => {
          const { label, data } = entryLabel(entry, t);
          const item = rail.item(i);
          return (
            <div key={i} class="tk-live__group-item" role="listitem">
              <button
                type="button"
                class={`tk-live__group${i === shown ? ' is-current' : ''}`}
                aria-current={i === shown ? 'true' : undefined}
                data-index={i}
                onClick={item.onPress}
              >
                <span class="tk-live__group-name" dir={data ? 'auto' : undefined} translate={data ? false : undefined}>
                  {label}
                </span>
                {entry.kind !== 'locked' && <span class="tk-live__group-count">{i18n.number(entry.count)}</span>}
              </button>
            </div>
          );
        })}
      </div>
      <TouchList
        binding={binding}
        screen={home}
        zone="channels"
        rowRem={LIVE_ROW_REM}
        label={t('player.channels')}
        testId="touch-channels"
        class="tk-live__channels"
        renderRow={(i) => channelRow(live.row(i), live, i18n)}
        onLongPress={(i) => {
          menuRow.value = i;
        }}
      />
      </div>
    </section>,
    // Beside the view, not in it: the view's layer is under the tab bar, the menu over both.
    <TouchMenu
      key="menu"
        open={menuFor !== null}
        title={menuFor === null ? '' : menuFor.item.name}
        closeLabel={t('action.close')}
        items={[
          { id: MENU_PLAY, label: t('action.play') },
          { id: MENU_FAVOURITE, label: t('action.favourite') },
        ]}
        testId="touch-live-menu"
        onClose={() => {
          menuRow.value = -1;
        }}
        onPick={(id) => pickMenu(id, shownRow, { screen: home, row: live.row, favourites })}
      />
  ];
}
