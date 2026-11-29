import type { ComponentChildren } from 'preact';
import { MAX_FOLLOWS, FOLLOW_TEXT_MAX } from '@lablo/data/client';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { Button, Dialog, Spinner, TextField, VirtualList, useZone } from '@lablo/ui';
import { ProgrammeDialog } from '../guide/ProgrammeDialog';
import type { AppI18n } from '../i18n';
import { GROUPS } from './groups-state';
import type { FollowAnswer, FollowRow, FollowsPage, FollowsStatus } from './follows-page';
import { FOLLOW_ADD, FOLLOW_CANCEL, FOLLOW_DETAILS, FOLLOW_FIELD, FOLLOW_FIRST_MATCH, FOLLOW_REMIND_ROW, FOLLOW_SAVE, FOLLOW_SCREEN, FOLLOW_STOP_ROW, localDay } from './follows-page';

/**
 * Settings › "My teams" (RELAY step 68d1): the texts' page (a header, a line under it, "Add a team
 * or show", then a row per text with what the guides hold for it), the add dialog over it, and one
 * text's page ("Remind me of all" with its value, step 68e1; "Stop following"; then its matches by
 * day). The rows are drawn as the channels'
 * rows are (settings.css's `groups__*`); a match row has a day column (`follows__*`) naming its
 * day on the day's first row only. The texts and the titles are data (`dir=auto`,
 * `translate=false`). A match's details (step 68d2) are the guide's dialog over the text's page.
 */

const MINUTE_MS = 60_000;

function rowClass(base: string, item: ItemBinding): string {
  return item.state === 'focused' ? `${base} is-focused` : item.state === 'memory' ? `${base} is-memory` : base;
}

/** The line under a text: looking, how many are to come and the next, none, too many, or a failed scan. */
export function followLine(i18n: AppI18n, answer: FollowAnswer | undefined): string {
  const { t } = i18n;
  if (answer === undefined) return t('follows.looking');
  if (answer.state === 'failed') return t('follows.failed');
  const n = answer.matches.length;
  if (n === 0) return t('follows.nothing');
  if (answer.capped) return t('follows.capped', { n });
  const next = answer.matches[0]!;
  const when = next.start * MINUTE_MS <= answer.at ? t('follows.onNow') : t('follows.next', { day: dayName(i18n, next.start, answer.at), time: i18n.time(new Date(next.start * MINUTE_MS)) });
  return `${t('follows.count', { n })} · ${when}`;
}

/** A day as the page names it: "Today", "Tomorrow", else the date as the details write it. */
export function dayName(i18n: AppI18n, start: number, at: number): string {
  const days = localDay(start * MINUTE_MS) - localDay(at);
  if (days === 0) return i18n.t('follows.today');
  if (days === 1) return i18n.t('follows.tomorrow');
  return i18n.date(new Date(start * MINUTE_MS), 'day');
}

/** The day column's text for a row: the day on its day's first row, else nothing. */
export function rowDay(i18n: AppI18n, row: FollowRow, at: number): string {
  return row.first ? dayName(i18n, row.match.start, at) : '';
}

/** The line under a match's title: its channel and times. */
export function matchLine(i18n: AppI18n, row: FollowRow): string {
  const { start, end } = row.match;
  return i18n.t('follows.line', { channel: row.channel, start: i18n.time(new Date(start * MINUTE_MS)), end: i18n.time(new Date(end * MINUTE_MS)) });
}

/** "Add a team or show", and under it the cap, or that it is reached. */
export function AddItem({ i18n, count, item }: { i18n: AppI18n; count: number; item: ItemBinding }) {
  const { t } = i18n;
  const full = count >= MAX_FOLLOWS;
  return (
    <div class={rowClass('groups__row', item)} role="option" aria-selected={item.state === 'focused' ? 'true' : 'false'} data-testid="follows-row-0" data-full={String(full)} data-state={item.state} onMouseMove={item.onHover} onClick={item.onPress}>
      <div class="groups__top">
        <span class="groups__name" data-testid="follows-add">
          {t('follows.add')}
        </span>
      </div>
      <span class="groups__line" data-testid="follows-add-line">
        {full ? t('follows.full', { n: MAX_FOLLOWS }) : t('follows.upTo', { n: MAX_FOLLOWS })}
      </span>
    </div>
  );
}

/** A followed text, and the line under it. */
export function TextItem({ i18n, text, answer, index, item }: { i18n: AppI18n; text: string; answer: FollowAnswer | undefined; index: number; item: ItemBinding }) {
  const state = answer === undefined ? 'looking' : answer.state;
  return (
    <div class={rowClass('groups__row', item)} role="option" aria-selected={item.state === 'focused' ? 'true' : 'false'} data-testid={`follows-row-${index}`} data-scan={state} data-count={answer !== undefined && answer.state === 'done' ? answer.matches.length : undefined} data-state={item.state} onMouseMove={item.onHover} onClick={item.onPress}>
      <div class="groups__top">
        <span class="groups__name" dir="auto" translate={false} data-testid={`follows-row-${index}-text`}>
          {text}
        </span>
      </div>
      <span class="groups__line" data-testid={`follows-row-${index}-line`}>
        {followLine(i18n, answer)}
      </span>
    </div>
  );
}

/** The add dialog as drawn, hook-free: the field, then "Follow" and "Cancel", and its problem. */
export function AddDialogView({ i18n, page, field, action }: { i18n: AppI18n; page: FollowsPage; field: ItemBinding; action: (index: number) => ItemBinding }) {
  const { t } = i18n;
  const problem = page.problem.value;
  return (
    <Dialog title={t('follows.addTitle')} message={t('follows.addBody')} testId="follow-add">
      <div class="guides__form" data-problem={problem ?? ''}>
        <TextField
          id={FOLLOW_FIELD}
          label={t('follows.field')}
          value={page.text.value}
          hint={t('follows.fieldHint')}
          error={problem === 'empty' ? t('follows.empty') : problem === 'failed' ? t('follows.saveFailed') : null}
          maxLength={FOLLOW_TEXT_MAX}
          onValue={(value) => page.setText(value)}
          edit={page.editor.field(FOLLOW_FIELD)}
          {...field}
          testId="follow-add-field"
        />
        <div class="guides__actions">
          <Button label={t('follows.follow')} variant="primary" {...action(FOLLOW_SAVE)} testId="follow-add-save" />
          <Button label={t('action.cancel')} {...action(FOLLOW_CANCEL)} testId="follow-add-cancel" />
        </div>
      </div>
    </Dialog>
  );
}

function AddDialog({ i18n, binding, page }: { i18n: AppI18n; binding: FocusBinding; page: FollowsPage }) {
  const screen = binding.nav.top;
  const field = useZone(binding, screen, 'field');
  const actions = useZone(binding, screen, 'actions');
  return <AddDialogView i18n={i18n} page={page} field={field.item(0)} action={(i) => actions.item(i)} />;
}

/** The texts' page as drawn: the line under the header says what the page does, or how to start; a spinner while reading; the list. */
export function FollowsView({ i18n, status, count, list, dialog }: { i18n: AppI18n; status: FollowsStatus; count: number; list: ComponentChildren; dialog: ComponentChildren }) {
  const { t } = i18n;
  return (
    <div class="settings__page" data-testid="follows" data-status={status} data-count={count}>
      <header class="settings__header">
        <h1 class="settings__title" data-testid="follows-title">
          {t('follows.title')}
        </h1>
      </header>
      <p class="guides__intro" data-testid="follows-intro">
        {status === 'ready' && count === 0 ? t('follows.none') : t('follows.intro')}
      </p>
      {status !== 'ready' && (
        <div class="settings__message" data-testid={`follows-${status}`}>
          {status === 'loading' ? <Spinner size="l" /> : <p class="settings__text">{t('follows.failedRead')}</p>}
        </div>
      )}
      {list}
      {dialog}
    </div>
  );
}

/** "Remind me of all" (step 68e1): its value beside it, and under it what it does or its failure. */
export function RemindItem({ i18n, on, failed, item }: { i18n: AppI18n; on: boolean; failed: boolean; item: ItemBinding }) {
  const { t } = i18n;
  return (
    <div
      class={rowClass('groups__row', item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`follow-row-${FOLLOW_REMIND_ROW}`}
      data-value={on ? 'on' : 'off'}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <div class="groups__top">
        <span class="groups__name" data-testid="follow-remind">
          {t('follows.remind')}
        </span>
        <span class="settings__value" data-testid="follow-remind-value">
          {t(on ? 'follows.on' : 'follows.off')}
        </span>
      </div>
      <span class="groups__line" data-testid="follow-remind-line">
        {failed ? t('follows.saveFailed') : t(on ? 'follows.remindOnHint' : 'follows.remindOffHint')}
      </span>
    </div>
  );
}

/** "Stop following", and under it what it does or its failure. */
export function StopItem({ i18n, failed, item }: { i18n: AppI18n; failed: boolean; item: ItemBinding }) {
  const { t } = i18n;
  return (
    <div class={rowClass('groups__row', item)} role="option" aria-selected={item.state === 'focused' ? 'true' : 'false'} data-testid={`follow-row-${FOLLOW_STOP_ROW}`} data-state={item.state} onMouseMove={item.onHover} onClick={item.onPress}>
      <div class="groups__top">
        <span class="groups__name" data-testid="follow-stop">
          {t('follows.stop')}
        </span>
      </div>
      <span class="groups__line" data-testid="follow-stop-line">
        {failed ? t('follows.saveFailed') : t('follows.stopHint')}
      </span>
    </div>
  );
}

/** A match: the day column (its day on the day's first row), the title, the channel and times. */
export function MatchItem({ i18n, row, at, index, item }: { i18n: AppI18n; row: FollowRow; at: number; index: number; item: ItemBinding }) {
  return (
    <div
      class={rowClass('groups__row follows__match', item)}
      role="option"
      aria-selected={item.state === 'focused' ? 'true' : 'false'}
      data-testid={`follow-row-${index}`}
      data-key={row.match.key}
      data-start={row.match.start}
      data-days={row.days}
      data-first={String(row.first)}
      data-state={item.state}
      onMouseMove={item.onHover}
      onClick={item.onPress}
    >
      <span class="follows__day" data-testid={`follow-row-${index}-day`}>
        {rowDay(i18n, row, at)}
      </span>
      <div class="follows__body">
        <div class="groups__top">
          <span class="groups__name" dir="auto" translate={false} data-testid={`follow-row-${index}-title`}>
            {row.match.title === '' ? i18n.t('reminders.untitled') : row.match.title}
          </span>
        </div>
        <span class="groups__line" data-testid={`follow-row-${index}-line`}>
          {matchLine(i18n, row)}
        </span>
      </div>
    </div>
  );
}

/** A text's page as drawn: the text as the header, the count (or none, too many, a failure), a spinner while reading, the list, a match's details over it. */
export function FollowView({ i18n, text, status, answer, rows, list, dialog }: { i18n: AppI18n; text: string; status: FollowsStatus; answer: FollowAnswer | undefined; rows: number; list: ComponentChildren; dialog?: ComponentChildren }) {
  const { t } = i18n;
  const capped = answer !== undefined && answer.state === 'done' && answer.capped ? answer.matches.length : null;
  const line = status === 'failed' ? t('follows.failed') : status === 'loading' ? t('follows.looking') : capped !== null ? t('follows.tooMany', { n: capped }) : rows === 0 ? t('follows.noMatches') : t('follows.matches', { n: rows });
  return (
    <div class="settings__page" data-testid="follow" data-status={status} data-count={rows}>
      <header class="settings__header">
        <h1 class="settings__title" dir="auto" translate={false} data-testid="follow-title">
          {text}
        </h1>
      </header>
      <p class="guides__intro" data-testid="follow-intro">
        {line}
      </p>
      {list}
      {status === 'loading' && (
        <div class="settings__message" data-testid="follow-loading">
          <Spinner size="l" />
        </div>
      )}
      {dialog}
    </div>
  );
}

function TextPage({ i18n, binding, focus, page }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: FollowsPage }) {
  const shown = page.shown.value;
  const screen = page.textScreen.value;
  if (shown === null || screen === null) return null;
  const rows = page.rows.value;
  const answer = page.answers.value.get(shown.text);
  const at = answer !== undefined && answer.state === 'done' ? answer.at : 0;
  const problem = page.problem.value;
  const on = page.reminds(shown.text);
  return (
    <FollowView
      i18n={i18n}
      text={shown.text}
      status={shown.status}
      answer={answer}
      rows={rows.length}
      list={
        <VirtualList
          binding={binding}
          screen={screen}
          zone="rows"
          itemSize={GROUPS.rowHeight}
          gap={GROUPS.rowGap}
          class="groups__list"
          testId="follow-list"
          renderItem={(i, item) => {
            if (i === FOLLOW_REMIND_ROW) return <RemindItem i18n={i18n} on={on} failed={problem === 'remind'} item={item} />;
            if (i === FOLLOW_STOP_ROW) return <StopItem i18n={i18n} failed={problem === 'failed'} item={item} />;
            const row = rows[i - FOLLOW_FIRST_MATCH];
            return row === undefined ? null : <MatchItem i18n={i18n} row={row} at={at} index={i} item={item} />;
          }}
        />
      }
      dialog={focus.screen === FOLLOW_DETAILS && page.details !== null ? <ProgrammeDialog details={page.details} i18n={i18n} binding={binding} /> : null}
    />
  );
}

export function FollowsPageScreen({ i18n, binding, focus, page }: { i18n: AppI18n; binding: FocusBinding; focus: Focus; page: FollowsPage }) {
  if (focus.screen === FOLLOW_SCREEN || focus.screen === FOLLOW_DETAILS) return <TextPage i18n={i18n} binding={binding} focus={focus} page={page} />;
  const screen = page.screen.value;
  if (screen === null) return null;
  const status = page.status.value;
  const texts = page.texts.value;
  const answers = page.answers.value;
  const count = status === 'ready' ? texts.length : 0;
  return (
    <FollowsView
      i18n={i18n}
      status={status}
      count={count}
      list={
        status !== 'ready' ? null : (
          <VirtualList
            binding={binding}
            screen={screen}
            zone="rows"
            itemSize={GROUPS.rowHeight}
            gap={GROUPS.rowGap}
            class="groups__list"
            testId="follows-list"
            renderItem={(i, item) => {
              if (i === 0) return <AddItem i18n={i18n} count={texts.length} item={item} />;
              const followed = texts[i - 1];
              return followed === undefined ? null : <TextItem i18n={i18n} text={followed.text} answer={answers.get(followed.text)} index={i} item={item} />;
            }}
          />
        )
      }
      dialog={focus.screen === FOLLOW_ADD && page.adding.value ? <AddDialog i18n={i18n} binding={binding} page={page} /> : null}
    />
  );
}
