import type { ComponentChildren } from 'preact';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Dialog, Spinner, VirtualList, useZone } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import { emptyPage } from './empty-page';
import { GROUPS } from './groups-state';
import type { ReminderRow, RemindersPage, RemindersStatus } from './reminders-page';
import { REMINDERS_LEAD, REMINDER_CANCEL, REMINDER_MENU, REMINDER_REMOVE } from './reminders-page';

/**
 * Settings › "Reminders" (RELAY step 68b2): a header, a line under it, then a row per reminder
 * drawn as the channels' rows are (settings.css's `groups__*`: no CSS of its own): the title on
 * top as data (`dir=auto`, `translate=false`), the channel, day and times under it. OK's dialog
 * over the page holds the title, the row's line, "Remove reminder" and "Cancel".
 */

type Translate = AppI18n['t'];

const MINUTE_MS = 60_000;

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** A reminder's title, or "No title". */
export function reminderTitle(t: Translate, row: ReminderRow): string {
  return row.reminder.title === '' ? t('reminders.untitled') : row.reminder.title;
}

/** The line under a reminder's title: its channel, the day as the details write it, and its times. */
export function reminderLine(i18n: AppI18n, row: ReminderRow): string {
  const { start, end } = row.reminder;
  return i18n.t('reminders.line', {
    channel: row.channel,
    day: i18n.date(new Date(start * MINUTE_MS), 'day'),
    start: i18n.time(new Date(start * MINUTE_MS)),
    end: i18n.time(new Date(end * MINUTE_MS)),
  });
}

export function ReminderItem({ i18n, row, index, item }: { i18n: AppI18n; row: ReminderRow; index: number; item: ItemBinding }) {
  return (
    <div
      class={rowClass('groups__row', item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`reminders-row-${index}`}
      data-key={row.reminder.key}
      data-start={row.reminder.start}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <div class="groups__top">
        <span class="groups__name" dir="auto" translate={false} data-testid={`reminders-row-${index}-title`}>
          {reminderTitle(i18n.t, row)}
        </span>
      </div>
      <span class="groups__line" data-testid={`reminders-row-${index}-line`}>
        {reminderLine(i18n, row)}
      </span>
    </div>
  );
}

/** OK's dialog as drawn: "Remove reminder" then "Cancel". */
export function ReminderMenuView({ i18n, row, item }: { i18n: AppI18n; row: ReminderRow; item: (index: number) => ItemBinding }) {
  const { t } = i18n;
  return (
    <Dialog title={reminderTitle(t, row)} message={reminderLine(i18n, row)} testId="reminder-menu">
      <div class="guides__actions">
        <Button label={t('reminders.remove')} variant="danger" {...item(REMINDER_REMOVE)} testId="reminder-menu-remove" />
        <Button label={t('action.cancel')} {...item(REMINDER_CANCEL)} testId="reminder-menu-cancel" />
      </div>
    </Dialog>
  );
}

function ReminderMenuDialog({ i18n, binding, row }: { i18n: AppI18n; binding: FocusBinding; row: ReminderRow }) {
  const zone = useZone(binding, binding.nav.top, 'actions');
  return <ReminderMenuView i18n={i18n} row={row} item={zone.item} />;
}

/**
 * The page as drawn: the line under the header says what to do; a spinner while reading; the list
 * with rows. With none, that they are none and how to set one, in the page's middle, over the way
 * to the guide (`lead`, step 96s: its button's binding, `null` without one).
 */
export function RemindersView({ i18n, status, count, lead, list, dialog }: { i18n: AppI18n; status: RemindersStatus; count: number; lead: ItemBinding | null; list: ComponentChildren; dialog: ComponentChildren }) {
  const { t } = i18n;
  const none = status === 'ready' && count === 0;
  return (
    <div class="settings__page" data-testid="reminders" data-status={status} data-count={count}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="reminders-title">
          {t('reminders.title')}
        </h1>
      </header>
      {none ? (
        emptyPage('reminders', t('reminders.none'), t('reminders.openGuide'), lead)
      ) : (
        <p class="guides__intro" data-testid="reminders-intro">
          {t('reminders.intro')}
        </p>
      )}
      {status !== 'ready' && (
        <div class="settings__message" data-testid={`reminders-${status}`}>
          {status === 'loading' ? <Spinner size="l" /> : <p class="settings__text">{t('reminders.failedRead')}</p>}
        </div>
      )}
      {list}
      {dialog}
    </div>
  );
}

export function RemindersPageScreen({ i18n, binding, focus, page }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: RemindersPage }) {
  const screen = page.screen.value;
  if (screen === null) return null;
  const status = page.status.value;
  const rows = page.rows.value;
  const menu = page.menu.value;
  const count = status === 'ready' ? rows.length : 0;
  const lead = useZone(binding, screen, REMINDERS_LEAD);
  return (
    <RemindersView
      i18n={i18n}
      status={status}
      count={count}
      lead={page.lead.value ? lead.item(0) : null}
      list={
        count === 0 ? null : (
          <VirtualList
            binding={binding}
            screen={screen}
            zone="rows"
            itemSize={GROUPS.rowHeight}
            gap={GROUPS.rowGap}
            class="groups__list"
            testId="reminders-list"
            renderItem={(i, item) => {
              const row = rows[i];
              return row === undefined ? null : <ReminderItem i18n={i18n} row={row} index={i} item={item} />;
            }}
          />
        )
      }
      dialog={focus.screen === REMINDER_MENU && menu !== null ? <ReminderMenuDialog i18n={i18n} binding={binding} row={menu} /> : null}
    />
  );
}
