import type { ComponentChildren } from 'preact';
import type { HelperListItem } from '@lablo/data/client';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Dialog, Spinner, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { emptyPage } from './empty-page';
import { GROUPS } from './groups-state';
import type { HelpersPage, HelpersStatus } from './helpers-page';
import { HELPERS_LEAD, HELPER_CANCEL_BUTTON, HELPER_REMOVE, HELPER_REMOVE_BUTTON } from './helpers-page';

/**
 * Settings › "Family helpers" (RELAY step 79a2): a header, a line under it, then a row per phone
 * drawn as the reminders' rows are (settings.css's `groups__*`: no CSS of its own): the phone's
 * name on top as data (`dir=auto`, `translate=false`: the phone's user typed it), the day it was
 * added under it, after "Connected now" while the phone is (step 79b3b: the helper link's). OK's
 * dialog over the page asks "Remove ‹name›?" with "Remove" and "Cancel".
 */

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** The line under a phone's name: the day the TV added it, after "Connected now" while it is (step 79b3b). */
export function helperLine(i18n: AppI18n, row: HelperListItem, connected: boolean): string {
  const added = i18n.t('helpers.added', { date: i18n.date(new Date(row.added), 'day') });
  return connected ? `${i18n.t('helpers.connected')} · ${added}` : added;
}

export function HelperItem({ i18n, row, index, item, connected }: { i18n: AppI18n; row: HelperListItem; index: number; item: ItemBinding; connected: boolean }) {
  return (
    <div
      class={rowClass('groups__row', item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`helpers-row-${index}`}
      data-id={row.id}
      data-connected={String(connected)}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <div class="groups__top">
        <span class="groups__name" dir="auto" translate={false} data-testid={`helpers-row-${index}-name`}>
          {row.name}
        </span>
      </div>
      <span class="groups__line" data-testid={`helpers-row-${index}-line`}>
        {helperLine(i18n, row, connected)}
      </span>
    </div>
  );
}

/** OK's dialog as drawn: "Remove" then "Cancel". */
export function HelperRemoveView({ i18n, row, item }: { i18n: AppI18n; row: HelperListItem; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={t('helpers.removeTitle', { name: row.name })} message={t('helpers.removeBody')} testId="helper-remove">
      <div class="guides__actions">
        <Button label={t('helpers.remove')} variant="danger" {...item(HELPER_REMOVE_BUTTON)} testId="helper-remove-remove" />
        <Button label={t('action.cancel')} {...item(HELPER_CANCEL_BUTTON)} testId="helper-remove-cancel" />
      </div>
    </Dialog>
  );
}

function HelperRemoveDialog({ i18n, binding, row }: { i18n: AppI18n; binding: FocusBinding; row: HelperListItem }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <HelperRemoveView i18n={i18n} row={row} item={zone.item} />;
}

/**
 * The page as drawn: the line under the header (what the page does, or a failed removal, whose row
 * stays); a spinner while reading, or the read's failure; the list with rows. With none, how a
 * phone asks, in the page's middle, over the way to "Phone remote" (`lead`, step 96s: its button's
 * binding, `null` without one).
 */
export function HelpersView({ i18n, status, count, lead, removeFailed, list, dialog }: { i18n: AppI18n; status: HelpersStatus; count: number; lead: ItemBinding | null; removeFailed: boolean; list: ComponentChildren; dialog: ComponentChildren }) {
  const { t } = i18n;
  const none = status === 'ready' && count === 0;
  return (
    <div class="settings__page" data-testid="helpers" data-status={status} data-count={count} data-failed={String(removeFailed)}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="helpers-title">
          {t('settings.helpers')}
        </h1>
      </header>
      {none ? (
        emptyPage('helpers', t('helpers.none'), t('helpers.openRemote'), lead)
      ) : (
        <p class="guides__intro" role={removeFailed ? 'alert' : undefined} data-testid="helpers-intro">
          {t(removeFailed ? 'helpers.removeFailed' : 'helpers.intro')}
        </p>
      )}
      {status !== 'ready' && (
        <div class="settings__message" data-testid={`helpers-${status}`}>
          {status === 'loading' ? <Spinner size="l" /> : <p class="settings__text">{t('helpers.failedRead')}</p>}
        </div>
      )}
      {list}
      {dialog}
    </div>
  );
}

export function HelpersPageScreen({ i18n, binding, focus, page }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: HelpersPage }) {
  const screen = page.screen.value;
  if (screen === null) return null;
  const status = page.status.value;
  const rows = page.rows.value;
  const menu = page.menu.value;
  const connected = page.connected.value;
  const count = status === 'ready' ? rows.length : 0;
  const lead = useZone(binding, screen, HELPERS_LEAD);
  return (
    <HelpersView
      i18n={i18n}
      status={status}
      count={count}
      lead={page.lead.value ? lead.item(0) : null}
      removeFailed={page.removeFailed.value}
      list={
        count === 0 ? null : (
          <VirtualList
            binding={binding}
            screen={screen}
            zone="rows"
            itemSize={GROUPS.rowHeight}
            gap={GROUPS.rowGap}
            class="groups__list"
            testId="helpers-list"
            renderItem={(i, item) => {
              const row = rows[i];
              return row === undefined ? null : <HelperItem i18n={i18n} row={row} index={i} item={item} connected={connected.indexOf(row.id) !== -1} />;
            }}
          />
        )
      }
      dialog={focus.screen === HELPER_REMOVE && menu !== null ? <HelperRemoveDialog i18n={i18n} binding={binding} row={menu} /> : null}
    />
  );
}
