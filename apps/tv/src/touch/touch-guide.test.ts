import { describe, expect, it, vi } from 'vitest';
import { NOW_SCREEN } from '../guide/now-menu';
import { DETAILS_SCREEN } from '../guide/programme-details';
import {
  STRIP_SIDE,
  channelNumber,
  dayAt,
  dayCursor,
  dayProgrammes,
  guideDayStarts,
  guideLayout,
  hasCatchUp,
  moveCursor,
  onNowIndex,
  pickProgramme,
  programmeAt,
  programmeEnd,
  programmeWhen,
  stripRows,
  touchGuideShown,
} from './touch-guide';

const MINUTE_MS = 60_000;
/** A local midnight, in UTC minutes. */
const midnight = (y: number, m: number, d: number): number => Math.round(new Date(y, m, d).getTime() / MINUTE_MS);

describe('the Guide tab on a phone (step 103e1)', () => {
  it("draws for touch on the guide screen while it is open, and leaves every other screen to the TV's", () => {
    expect(touchGuideShown('guide', true)).toBe(true);
    expect(touchGuideShown('guide', false)).toBe(false);
    for (const screen of [DETAILS_SCREEN, NOW_SCREEN, 'live', 'player']) expect(touchGuideShown(screen, true)).toBe(false);
  });

  it('stays drawn under its own details and on-air menu (step 103e2), not under another screen of the same id', () => {
    expect(touchGuideShown(DETAILS_SCREEN, true, { details: true, now: false })).toBe(true);
    expect(touchGuideShown(NOW_SCREEN, true, { details: false, now: true })).toBe(true);
    // Home's details are a 'programme' screen too: the guide's own are not showing.
    expect(touchGuideShown(DETAILS_SCREEN, true, { details: false, now: true })).toBe(false);
    expect(touchGuideShown(NOW_SCREEN, true, { details: true, now: false })).toBe(false);
    expect(touchGuideShown(DETAILS_SCREEN, false, { details: true, now: true })).toBe(false);
    expect(touchGuideShown('player', true, { details: true, now: true })).toBe(false);
  });

  it("gives the range's days by their local midnights", () => {
    const from = midnight(2026, 11, 18);
    const to = midnight(2026, 11, 27);
    const days = guideDayStarts(from, to);
    expect(days).toHaveLength(9);
    expect(days[0]).toBe(from);
    expect(days[1]).toBe(midnight(2026, 11, 19));
    expect(days[8]).toBe(midnight(2026, 11, 26));
  });

  it('finds the day that holds a minute, held to the first and the last', () => {
    const days = [1000, 2440, 3880];
    expect(dayAt(days, 1000)).toBe(0);
    expect(dayAt(days, 2439)).toBe(0);
    expect(dayAt(days, 2440)).toBe(1);
    expect(dayAt(days, 9000)).toBe(2);
    expect(dayAt(days, 10)).toBe(0);
  });

  it("puts the cursor on now for today's chip, on the same time of day for another, held inside that day", () => {
    const days = [0, 1440, 2880, 4320];
    const now = 1440 + 1170; // today (day 1) at 19:30
    expect(dayCursor(days, 1, now, 5760)).toBe(now);
    expect(dayCursor(days, 2, now, 5760)).toBe(2880 + 1170);
    expect(dayCursor(days, 0, now, 5760)).toBe(1170);
    // A day an hour shorter (daylight saving): held to its last minute.
    expect(dayCursor([0, 1440, 2880, 4260], 2, 1440 + 1430, 5700)).toBe(4259);
    expect(dayCursor([0, 1440, 2880], 2, 1440 + 1430, 4260)).toBe(4259);
    // An hour longer: the same time of day fits.
    expect(dayCursor([0, 1440, 2880, 4380], 2, 1440 + 1430, 5800)).toBe(2880 + 1430);
  });

  const schedule = {
    start: [1380, 1430, 1500, 1500, 1560, 2900],
    end: [1440, 1500, 1500, 1560, 1620, 2960],
    title: ['Across midnight', 'Early', 'None long', 'Morning', 'Later', 'Tomorrow'],
  };

  it("lists a day's programmes in order: one across midnight in both days, none of no length", () => {
    expect(dayProgrammes(schedule, 1440, 2880)).toEqual([1, 3, 4]);
    expect(dayProgrammes(schedule, 0, 1440)).toEqual([0, 1]);
    expect(dayProgrammes(schedule, 2880, 4320)).toEqual([5]);
    expect(dayProgrammes(null, 0, 1440)).toEqual([]);
  });

  it("cuts a programme's end at the next start, so one is on air at a time", () => {
    expect(programmeEnd({ start: [0, 30], end: [60, 90], title: ['a', 'b'] }, 0)).toBe(30);
    expect(programmeEnd({ start: [0, 30], end: [60, 90], title: ['a', 'b'] }, 1)).toBe(90);
    expect(programmeEnd({ start: [0, 30], end: [20, 90], title: ['a', 'b'] }, 0)).toBe(20);
  });

  it('says whether a programme is gone by, on air or to come', () => {
    expect(programmeWhen(10, 20, 20)).toBe('past');
    expect(programmeWhen(10, 20, 10)).toBe('now');
    expect(programmeWhen(10, 20, 19)).toBe('now');
    expect(programmeWhen(10, 20, 9)).toBe('coming');
  });

  it("marks catch-up as the grid does: in the row's archive and over", () => {
    expect(hasCatchUp(100, 160, 100, 200)).toBe(true);
    expect(hasCatchUp(100, 160, -Infinity, 160)).toBe(true);
    expect(hasCatchUp(99, 160, 100, 200)).toBe(false);
    expect(hasCatchUp(100, 201, 100, 200)).toBe(false);
    expect(hasCatchUp(100, 160, null, 200)).toBe(false);
  });

  it("scrolls to the first programme not over at the cursor, else the day's last", () => {
    const shown = [1, 3, 4];
    expect(programmeAt(schedule, shown, 1440)).toBe(0);
    expect(programmeAt(schedule, shown, 1500)).toBe(1);
    expect(programmeAt(schedule, shown, 1600)).toBe(2);
    expect(programmeAt(schedule, shown, 2000)).toBe(2);
  });

  it('keeps the channel shown in the middle of the strip, with gaps past the ends of the list', () => {
    const middle = stripRows(10, 100);
    expect(middle).toHaveLength(2 * STRIP_SIDE + 1);
    expect(middle[STRIP_SIDE]).toBe(10);
    expect(middle[0]).toBe(10 - STRIP_SIDE);
    const first = stripRows(0, 3);
    expect(first[STRIP_SIDE]).toBe(0);
    expect(first.slice(0, STRIP_SIDE).every((r) => r === null)).toBe(true);
    expect(first.slice(STRIP_SIDE)).toEqual([0, 1, 2, null, null, null, null]);
  });

  it("writes a channel's number in the locale's digits, a provider's text as it is, none for a row not read", () => {
    const i18n = { number: (n: number) => `#${n}` };
    expect(channelNumber({ number: 101, name: 'A' }, i18n)).toBe('#101');
    expect(channelNumber({ number: '7a', name: 'A' }, i18n)).toBe('7a');
    expect(channelNumber({ name: '' }, i18n)).toBeNull();
  });

  it("taps a programme as OK on its cell, the cursor on its start held to the guide's range", () => {
    const click = vi.fn(() => true);
    pickProgramme({ click }, 4, 1500, 1440);
    pickProgramme({ click }, 4, 1380, 1440);
    expect(click.mock.calls).toEqual([
      ['grid', 4, 1500],
      ['grid', 4, 1440],
    ]);
  });

  it("moves the guide's cursor for a day's chip or a channel, selecting nothing", () => {
    const focus = vi.fn();
    moveCursor({ focus }, 7, 2000);
    expect(focus).toHaveBeenCalledWith('grid', 7, 2000);
  });
});

describe('the Guide tab on a tablet (step 103e3)', () => {
  it('lays the channels out as a pane beside the day where the tab bar is a rail, else as a strip', () => {
    expect(guideLayout('side')).toBe('panes');
    expect(guideLayout('bottom')).toBe('strip');
  });

  it("finds the programme on air for a channel's line in the pane, cut at the next start, none in a gap or unread", () => {
    const schedule = { start: [0, 30, 100], end: [60, 90, 120], title: ['a', 'b', 'c'] };
    expect(onNowIndex(schedule, 0)).toBe(0);
    expect(onNowIndex(schedule, 29)).toBe(0);
    // The first runs to 60, but the second starts at 30.
    expect(onNowIndex(schedule, 30)).toBe(1);
    expect(onNowIndex(schedule, 90)).toBe(-1);
    expect(onNowIndex(schedule, 119)).toBe(2);
    expect(onNowIndex(schedule, 120)).toBe(-1);
    expect(onNowIndex(null, 10)).toBe(-1);
  });
});
