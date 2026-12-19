import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { GuideChannel, GuideSchedule, Navigator, Screen } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { Guide } from '../guide/guide-state';
import { GUIDE_GRID, GUIDE_SCREEN } from '../guide/guide-state';
import { DETAILS_SCREEN } from '../guide/programme-details';
import { NOW_SCREEN } from '../guide/now-menu';
import type { Live } from '../live/live-state';
import { onAirShare } from './touch-player';
import { TouchDetails, TouchNowMenu } from './touch-programme';

/**
 * The Guide tab on a phone (RELAY step 103e1, look A's "4 · Guide"): the guide drawn for touch over
 * the TV's guide screen, which stays under it (hidden: `html[data-touch-guide]`, ./touch-app.css)
 * for its keys, its ids and its reading of the days. One channel's day as a list: the days as
 * chips, the channels near it as a strip, then its programmes (gone by in the muted colour, the one
 * on air marked LIVE with its bar, the archive's with the catch-up mark). Everything moves the TV
 * guide's own cursor: a day's chip or a channel puts it there (the guide reads the days it rests
 * on), and a tap on a programme is OK on its cell (`Screen.click`: on air plays, or offers Start
 * over; the rest opens its details).
 */

/** A guide's times are whole minutes since the epoch. */
const MINUTE_MS = 60_000;

/** `<html>`'s attribute while the touch guide shows: the TV's guide screen hides under it. */
export const TOUCH_GUIDE_ATTR = 'data-touch-guide';

/** What is over the guide: its own details and on-air menu (step 103e2), while they show. */
export interface GuideOver {
  readonly details: boolean;
  readonly now: boolean;
}

/**
 * Whether the guide draws for touch: open, with its own screen on top or its own details or
 * on-air menu over it (step 103e2: sheets over the touch guide, `GuideOver` from their signals, so
 * another screen's details under the same id is not taken for the guide's).
 */
export function touchGuideShown(screen: string, open: boolean, over: GuideOver = { details: false, now: false }): boolean {
  if (!open) return false;
  return screen === GUIDE_SCREEN || (screen === DETAILS_SCREEN && over.details) || (screen === NOW_SCREEN && over.now);
}

/** The days of a guide's range `[from, to)` (UTC minutes, `from` a local midnight): their local midnights, in order. */
export function guideDayStarts(from: number, to: number): number[] {
  const out: number[] = [];
  const first = new Date(from * MINUTE_MS);
  // `new Date(y, m, d)` keeps each one at midnight across a change of daylight saving time (guide-state's `guideDays`).
  for (let d = 0; d < 64; d += 1) {
    const minute = Math.round(new Date(first.getFullYear(), first.getMonth(), first.getDate() + d).getTime() / MINUTE_MS);
    if (minute >= to) break;
    out.push(minute);
  }
  return out;
}

/** The day of `days` (their starts) that holds `minute`: the last one starting at or before it, else the first. */
export function dayAt(days: readonly number[], minute: number): number {
  let day = 0;
  while (day < days.length - 1 && (days[day + 1] ?? Infinity) <= minute) day += 1;
  return day;
}

/**
 * Where a day's chip puts the guide's cursor: now on today, else the same time of day on that day,
 * held inside it (a day with a change of daylight saving time is an hour shorter or longer).
 */
export function dayCursor(days: readonly number[], day: number, now: number, to: number): number {
  const today = dayAt(days, now);
  if (day === today) return now;
  const start = days[day] ?? now;
  const end = days[day + 1] ?? to;
  const at = start + (now - (days[today] ?? now));
  return Math.min(Math.max(at, start), end - 1);
}

/**
 * The programmes of `schedule` on the day `[from, to)`: their indexes, in order. One that crosses
 * midnight is in both days; one of no length is left out, as the grid leaves it.
 */
export function dayProgrammes(schedule: GuideSchedule | null, from: number, to: number): number[] {
  const out: number[] = [];
  if (schedule === null) return out;
  for (let i = 0; i < schedule.start.length; i += 1) {
    const start = schedule.start[i] ?? 0;
    const end = programmeEnd(schedule, i);
    if (end > start && start < to && end > from) out.push(i);
  }
  return out;
}

/** Programme `i`'s end, cut at the next one's start (as the grid's cells are: one programme on air at a time). */
export function programmeEnd(schedule: GuideSchedule, i: number): number {
  const end = schedule.end[i] ?? schedule.start[i] ?? 0;
  const next = schedule.start[i + 1];
  return next !== undefined && next < end ? next : end;
}

/** Whether a programme is gone by, on air or to come at `now` (minutes). */
export type ProgrammeWhen = 'past' | 'now' | 'coming';

export function programmeWhen(start: number, end: number, now: number): ProgrammeWhen {
  return end <= now ? 'past' : start <= now ? 'now' : 'coming';
}

/**
 * Whether a programme has the catch-up mark, as the grid gives it: its row's archive reaches back
 * to `archive` (the guide's `archive(row)`; `null`: none), it started then or later and is over.
 */
export function hasCatchUp(start: number, end: number, archive: number | null, now: number): boolean {
  return archive !== null && start >= archive && end <= now;
}

/** The programme to scroll to: the first that hasn't ended at `cursor` (the guide's cursor), else the last. */
export function programmeAt(schedule: GuideSchedule, shown: readonly number[], cursor: number): number {
  for (let i = 0; i < shown.length; i += 1) {
    if (programmeEnd(schedule, shown[i]!) > cursor) return i;
  }
  return shown.length - 1;
}

/** The channels the strip has either side of the one shown. */
export const STRIP_SIDE = 6;

/**
 * The strip's rows: `STRIP_SIDE` either side of `row`, `null` where the list has none, so the
 * channel shown is always in the middle.
 */
export function stripRows(row: number, count: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let r = row - STRIP_SIDE; r <= row + STRIP_SIDE; r += 1) out.push(r >= 0 && r < count ? r : null);
  return out;
}

/**
 * How the guide lays out its channels (RELAY step 103e3): on a phone a strip of plates over the
 * channel's day, on a tablet (the tab bar a rail, from 800 px) a pane of them beside it, each with
 * what is on.
 */
export type TouchGuideLayout = 'strip' | 'panes';

export function guideLayout(placement: 'bottom' | 'side'): TouchGuideLayout {
  return placement === 'side' ? 'panes' : 'strip';
}

/** The programme of `schedule` on air at `now` (minutes): its index, or -1 (none, or not read yet). */
export function onNowIndex(schedule: GuideSchedule | null, now: number): number {
  if (schedule === null) return -1;
  for (let i = 0; i < schedule.start.length; i += 1) {
    if ((schedule.start[i] ?? 0) <= now && programmeEnd(schedule, i) > now) return i;
  }
  return -1;
}

/** A channel's number as the locale writes it (a provider's text as it is), or `null` when it has none (a row not read yet). */
export function channelNumber(channel: GuideChannel, i18n: Pick<AppI18n, 'number'>): string | null {
  if (channel.number === undefined || channel.number === '') return null;
  return typeof channel.number === 'number' ? i18n.number(channel.number) : channel.number;
}

/** A tap on a programme: OK on its cell, the cursor on its start (held to the guide's range, whose first cell may cut it). */
export function pickProgramme(screen: Pick<Screen, 'click'>, row: number, start: number, from: number): void {
  screen.click(GUIDE_GRID, row, Math.max(start, from));
}

/** A tap on a day's chip or a channel: the guide's cursor there (the guide reads its days once it rests). */
export function moveCursor(screen: Pick<Screen, 'focus'>, row: number, minute: number): void {
  screen.focus(GUIDE_GRID, row, minute);
}

/** The day's list scrolled to item `index` (the programme at the cursor): near its top, one before it in view. */
function scrollList(box: HTMLElement | null, index: number): void {
  if (box === null || index < 0) return;
  const item = box.children[index] as HTMLElement | undefined;
  if (item === undefined) return;
  box.scrollTop = Math.max(0, item.offsetTop - item.offsetHeight);
}

/** The pane (a tablet) scrolled so the channel shown is in its middle. */
function centrePane(box: HTMLElement | null): void {
  const current = box?.querySelector('.is-current');
  if (current !== null && current !== undefined && typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'center' });
}

/** Marks `<html>` while the touch guide shows, so the TV's guide screen hides under it. */
function useShownMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(TOUCH_GUIDE_ATTR, 'on');
    return () => root.removeAttribute(TOUCH_GUIDE_ATTR);
  }, []);
}

export interface TouchGuideProps {
  readonly live: Pick<Live, 'clock' | 'version'>;
  readonly guide: Guide;
  readonly i18n: AppI18n;
  /** The live navigator and its top screen's id: the details or the on-air menu as a sheet over the guide (step 103e2). */
  readonly nav: Navigator;
  readonly top: string;
  /** A strip of plates over the day (a phone), or a pane of channels beside it (a tablet, step 103e3). */
  readonly layout: TouchGuideLayout;
}

/** The Guide tab's view: the title, the days, the channels near the one shown, its line, then its day's programmes. */
export function TouchGuide({ live, guide, i18n, nav, top, layout }: TouchGuideProps) {
  useShownMark();
  const { t } = i18n;
  const list = useRef<HTMLOListElement>(null);
  const screen = guide.screen.value;
  // Read so the view draws again when programmes or the channels' names arrive.
  const version = guide.version.value;
  const listVersion = live.version.value;
  const pending = guide.pending.value;
  const clock = live.clock.value;
  const now = Math.floor(clock / MINUTE_MS);
  const zone = guide.zone();
  const place = screen === null ? null : screen.position(GUIDE_GRID);
  const row = place === null ? -1 : place.index;
  const cursor = place === null || !Number.isFinite(place.time) || place.time === 0 ? now : place.time;
  const days = guideDayStarts(zone.from, zone.to);
  const today = dayAt(days, now);
  const day = dayAt(days, cursor);
  const dayFrom = days[day] ?? zone.from;
  const dayTo = days[day + 1] ?? zone.to;
  const schedule = row < 0 ? null : guide.schedule(row);
  const shown = dayProgrammes(schedule, dayFrom, dayTo);
  const archive = row < 0 ? null : guide.archive(row);
  const head = row < 0 ? null : guide.channel(row);
  const scrollTo = schedule === null || shown.length === 0 ? -1 : programmeAt(schedule, shown, cursor);
  const dayRow = useRef<HTMLDivElement>(null);

  // The day shown in the middle of its row (the range starts as far back as the archive reaches, a week).
  useLayoutEffect(() => {
    const chip = dayRow.current?.children[day]?.firstElementChild;
    if (chip !== null && chip !== undefined && typeof chip.scrollIntoView === 'function') chip.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [day, days.length]);

  // The pane (a tablet): the channel shown in its middle.
  const pane = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => centrePane(pane.current), [row, layout]);

  // A new channel or day (or its programmes arriving): the programme at the cursor near the top, one before it in view.
  // A turn of the tablet or phone (a resize) does it again, and puts the pane's channel back in its middle.
  const scrollTarget = useRef(scrollTo);
  scrollTarget.current = scrollTo;
  useLayoutEffect(() => scrollList(list.current, scrollTarget.current), [row, day, shown.length]);
  useEffect(() => {
    const resized = (): void => {
      scrollList(list.current, scrollTarget.current);
      centrePane(pane.current);
    };
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);

  return [
    <section key="guide" class={`tk-guide tk-guide--${layout}`} data-testid="touch-guide" data-layout={layout} data-row={row} data-day={day} data-today={today} data-version={version} data-list-version={listVersion} data-pending={pending}>
      <header class="tk-guide__header">
        <h1 class="tk-guide__title">{t('guide.title')}</h1>
      </header>
      <div class="tk-guide__days" role="list" data-testid="touch-guide-days" ref={dayRow}>
        {days.map((start, i) => (
          <div key={start} class="tk-guide__day-item" role="listitem">
            <button
              type="button"
              class={`tk-guide__day${i === day ? ' is-current' : ''}`}
              aria-current={i === day ? 'date' : undefined}
              data-index={i}
              onClick={() => {
                if (screen !== null && row >= 0) moveCursor(screen, row, dayCursor(days, i, now, zone.to));
              }}
            >
              {i === today ? t('home.today') : i18n.date(new Date(start * MINUTE_MS), 'day')}
            </button>
          </div>
        ))}
      </div>
      <div class="tk-guide__body">
      {layout === 'panes' ? (
        <ol class="tk-guide__channels" ref={pane} data-testid="touch-guide-channels" aria-label={t('player.channels')}>
          {stripRows(row, zone.rows).map((r) => {
            if (r === null) return null;
            const channel = guide.channel(r);
            const number = channelNumber(channel, i18n);
            const rowSchedule = guide.schedule(r);
            const onNow = onNowIndex(rowSchedule, now);
            return (
              <li key={r} class="tk-guide__pane-item">
                <button
                  type="button"
                  class={`tk-guide__pane-row${r === row ? ' is-current' : ''}`}
                  aria-current={r === row ? 'true' : undefined}
                  data-row={r}
                  onClick={() => {
                    if (screen !== null && r !== row) moveCursor(screen, r, cursor);
                  }}
                >
                  <span class="tk-guide__pane-name">
                    {number !== null && <span class="tk-guide__pane-number">{number}</span>}
                    <span dir="auto" translate={false}>
                      {channel.name}
                    </span>
                  </span>
                  <span class="tk-guide__pane-now" dir="auto" translate={false}>
                    {onNow < 0 || rowSchedule === null ? '' : (rowSchedule.title[onNow] ?? '')}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
      <div class="tk-guide__strip" data-testid="touch-guide-strip">
        {stripRows(row, zone.rows).map((r, i) => {
          if (r === null) return <span key={`gap${i}`} class="tk-guide__plate tk-guide__plate--none" aria-hidden="true" />;
          const channel = guide.channel(r);
          const mark = channelNumber(channel, i18n) ?? channel.name;
          return (
            <button
              key={r}
              type="button"
              class={`tk-guide__plate${r === row ? ' is-current' : ''}`}
              aria-label={channel.name}
              aria-current={r === row ? 'true' : undefined}
              data-row={r}
              onClick={() => {
                if (screen !== null && r !== row) moveCursor(screen, r, cursor);
              }}
            >
              <span class="tk-guide__plate-mark" dir="auto" translate={false}>
                {mark}
              </span>
            </button>
          );
        })}
      </div>
      )}
      <div class="tk-guide__column">
      {head !== null && (
        <p class="tk-guide__channel" data-testid="touch-guide-channel">
          {channelNumber(head, i18n) !== null && <span class="tk-guide__number">{`${channelNumber(head, i18n)} · `}</span>}
          <span class="tk-guide__name" dir="auto" translate={false}>
            {head.name}
          </span>
        </p>
      )}
      {shown.length === 0 || schedule === null ? (
        <p class="tk-guide__empty" data-testid="touch-guide-empty">
          {pending > 0 ? '' : t('guide.noInfo')}
        </p>
      ) : (
        <ol class="tk-guide__programmes" ref={list} data-testid="touch-guide-programmes" aria-label={head?.name}>
          {shown.map((p) => {
            const start = schedule.start[p] ?? 0;
            const end = programmeEnd(schedule, p);
            const when = programmeWhen(start, end, now);
            const catchUp = hasCatchUp(start, end, archive, now);
            const share = when === 'now' ? onAirShare({ start, end }, clock) : 0;
            return (
              <li key={`${start}:${p}`} class={`tk-guide__item is-${when}`}>
                <button type="button" class="tk-guide__programme" data-start={start} aria-current={when === 'now' ? 'time' : undefined} onClick={() => screen !== null && pickProgramme(screen, row, start, zone.from)}>
                  <span class="tk-guide__time">{i18n.time(new Date(start * MINUTE_MS))}</span>
                  <span class="tk-guide__text">
                    <span class="tk-guide__line">
                      <span class="tk-guide__what" dir="auto" translate={false}>
                        {schedule.title[p] ?? ''}
                      </span>
                      {when === 'now' && <span class="z-badge z-badge--live tk-guide__badge">{t('badge.live')}</span>}
                      {catchUp && <span class="z-badge z-badge--neutral tk-guide__badge">{t('badge.catchUp')}</span>}
                    </span>
                    {when === 'now' && (
                      <span class="z-progress z-progress--s tk-guide__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
                        <span class="z-progress__fill" style={{ width: `${share * 100}%` }} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      </div>
      </div>
    </section>,
    // Beside the view, not in it: the view's layer is under the tab bar, the sheets over both.
    top === DETAILS_SCREEN && <TouchDetails key="details" details={guide.details} nav={nav} i18n={i18n} />,
    top === NOW_SCREEN && <TouchNowMenu key="now" menu={guide.nowMenu} nav={nav} i18n={i18n} />,
  ];
}
