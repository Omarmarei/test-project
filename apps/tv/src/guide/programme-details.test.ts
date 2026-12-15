import type { VNode } from 'preact';
import type { EpgProgramme } from '@lablo/core';
import type { ProgrammeRequest } from '@lablo/data';
import type { Intent } from '@lablo/platform-api';
import { bindFocus, createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@preact/signals';
import type { DetailsFollow, DetailsReminders, DetailsShown, DetailsTarget } from './programme-details';
import { DETAILS_ACTIONS, DETAILS_SCREEN, createDetails, detailsActions } from './programme-details';
import { appI18n } from '../i18n';
import { ProgrammeDialog, detailsLines } from './ProgrammeDialog';

const target = (start: number, title = `At ${start}`): DetailsTarget => ({ key: 'x:s1:live:0-1', channel: { number: 2, name: 'Channel 1' }, start, end: start + 30, title });
/** A programme in the channel's archive (step 25a). */
const archived = (start: number): DetailsTarget => ({ ...target(start), archive: true });
/** A programme to come (step 68b1): "Remind me" first when the dialog has reminders. */
const coming = (start: number, title?: string): DetailsTarget => ({ ...target(start, title), coming: true });
/** The buttons of a dialog without "Watch from the start". */
const DETAILS_WATCH = 0;
const DETAILS_MAP = 1;
const DETAILS_CLOSE = 2;
const programme = (start: number, desc = `About ${start}`): EpgProgramme => ({ start, end: start + 30, title: `At ${start}`, sub: ' Part one ', desc, category: 'News', episode: 'S1 E2', flags: 0 });

interface Held {
  readonly req: ProgrammeRequest;
  resolve(p: EpgProgramme | null): void;
  reject(error: unknown): void;
}

/** Reminders as main keeps them (step 68b1): a signal of the programmes reminded, at most `cap`. */
function fakeReminders(cap = 100) {
  const on = signal<readonly string[]>([]);
  const id = (t: DetailsTarget): string => `${t.key}@${t.start}`;
  const toggle = vi.fn((t: DetailsTarget): 'added' | 'removed' | 'full' => {
    const list = on.value;
    if (list.indexOf(id(t)) !== -1) {
      on.value = list.filter((x) => x !== id(t));
      return 'removed';
    }
    if (list.length >= cap) return 'full';
    on.value = list.concat([id(t)]);
    return 'added';
  });
  const reminders: DetailsReminders = { has: (t) => on.value.indexOf(id(t)) !== -1, toggle };
  return { on, toggle, reminders };
}

function setup(options: { reminders?: DetailsReminders; follow?: DetailsFollow } = {}) {
  const held: Held[] = [];
  const engine = {
    programme: (req: ProgrammeRequest): Promise<EpgProgramme | null> => new Promise((resolve, reject) => held.push({ req, resolve, reject })),
  };
  const nav = createNavigator({
    root: { id: 'guide', zones: [{ kind: 'list', id: 'grid', axis: 'vertical', count: 10 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  const watch = vi.fn();
  const map = vi.fn();
  const fromStart = vi.fn();
  let tracked = 0;
  const details = createDetails({
    nav,
    engine,
    watch,
    map,
    fromStart,
    track: (request) => {
      tracked += 1;
      return request();
    },
    ...(options.reminders === undefined ? {} : { reminders: options.reminders }),
    follow: options.follow,
  });
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await Promise.resolve();
  };
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  return { held, nav, watch, map, fromStart, details, press, at, tracked: () => tracked };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the programme details (RELAY step 24a)', () => {
  it('opens over the guide on "Watch the channel" with what the grid has, and reads the rest', async () => {
    const t = setup();
    t.details.open(target(600));
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} ${DETAILS_WATCH}`);
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ kind: 'list', axis: 'horizontal', count: 3 });
    expect(detailsActions(false)).toEqual(['watch', 'map', 'close']);
    expect(t.details.shown.value).toEqual({ target: target(600), status: 'reading', programme: null });
    expect(t.held.map((h) => h.req)).toEqual([{ key: 'x:s1:live:0-1', start: 600 }]);
    expect(t.tracked()).toBe(1);
    t.held[0]!.resolve(programme(600));
    await settle();
    expect(t.details.shown.value).toEqual({ target: target(600), status: 'read', programme: programme(600) });
    // A second open while it shows does nothing.
    t.details.open(target(900));
    expect(t.held).toHaveLength(1);
    expect(t.details.shown.value?.target.start).toBe(600);
  });

  it('shows a read that found nothing, and a failed read', async () => {
    const t = setup();
    t.details.open(target(600));
    t.held[0]!.resolve(null);
    await settle();
    expect(t.details.shown.value).toMatchObject({ status: 'read', programme: null });
    await t.press('BACK');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.details.open(target(630));
    t.held[1]!.reject(new Error('gone'));
    await settle();
    expect(t.details.shown.value).toEqual({ target: target(630), status: 'failed', programme: null });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('closes on Back and on "Close", and plays from "Watch the channel" once it has closed', async () => {
    const t = setup();
    t.details.open(target(600));
    await t.press('BACK');
    expect(t.at()).toBe('guide · grid 0');
    expect(t.details.shown.value).toBeNull();
    t.details.open(target(600));
    await t.press('RIGHT', 'RIGHT');
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} ${DETAILS_CLOSE}`);
    await t.press('OK');
    expect(t.at()).toBe('guide · grid 0');
    expect(t.watch).not.toHaveBeenCalled();
    expect(t.map).not.toHaveBeenCalled();
    t.details.open(target(660));
    let top = '';
    let shown: DetailsShown | null | undefined;
    t.watch.mockImplementation(() => {
      top = t.nav.top.id;
      shown = t.details.shown.value;
    });
    await t.press('OK');
    expect(t.watch).toHaveBeenCalledWith(target(660));
    expect([top, shown]).toEqual(['guide', null]);
    expect(t.map).not.toHaveBeenCalled();
    // Other keys are the dialog's own: they don't reach the guide.
    t.details.open(target(690));
    await t.press('DOWN', 'UP');
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} ${DETAILS_WATCH}`);
  });

  it('hands the programme to "Guide channel" once it has closed (step 24e), and to nothing without one', async () => {
    const t = setup();
    t.details.open(target(600));
    let top = '';
    let shown: DetailsShown | null | undefined;
    t.map.mockImplementation(() => {
      top = t.nav.top.id;
      shown = t.details.shown.value;
    });
    await t.press('RIGHT');
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} ${DETAILS_MAP}`);
    await t.press('OK');
    expect(t.map).toHaveBeenCalledTimes(1);
    expect(t.map).toHaveBeenCalledWith(target(600));
    expect([top, shown]).toEqual(['guide', null]);
    expect(t.watch).not.toHaveBeenCalled();
    // A dialog with no `map` has no "Guide channel" (step 68d2): its second button is "Close".
    const nav = createNavigator({ root: { id: 'guide', zones: [{ kind: 'list', id: 'grid', axis: 'vertical', count: 1 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined, now: () => 0 });
    const watch = vi.fn();
    const bare = createDetails({ nav, engine: { programme: () => Promise.resolve(null) }, watch });
    bare.open(target(1));
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(nav.top.id).toBe('guide');
    expect(bare.shown.value).toBeNull();
    expect(watch).not.toHaveBeenCalled();
  });

  it('drops an answer for a dialog that closed, or that opened again since', async () => {
    const t = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.details.open(target(600));
    await t.press('BACK');
    t.held[0]!.resolve(programme(600));
    await settle();
    expect(t.details.shown.value).toBeNull();
    // Opened again on another programme while the first read is out.
    t.details.open(target(700));
    await t.press('BACK');
    t.details.open(target(800));
    t.held[1]!.reject(new Error('late'));
    t.held[2]!.resolve(programme(800));
    await settle();
    expect(t.details.shown.value).toEqual({ target: target(800), status: 'read', programme: programme(800) });
    expect(warn).not.toHaveBeenCalled();
    // After dispose, nothing changes.
    await t.press('BACK');
    t.details.open(target(900));
    t.details.dispose();
    t.held[3]!.reject(new Error('disposed'));
    await settle();
    expect(t.details.shown.value?.status).toBe('reading');
    expect(warn).not.toHaveBeenCalled();
  });

  it('runs its read untracked when no tracker is given', async () => {
    const nav = createNavigator({ root: { id: 'guide', zones: [{ kind: 'list', id: 'grid', axis: 'vertical', count: 1 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined, now: () => 0 });
    const details = createDetails({ nav, engine: { programme: () => Promise.resolve(programme(1)) }, watch: () => undefined });
    details.open(target(1));
    await settle();
    expect(details.shown.value).toMatchObject({ status: 'read', programme: programme(1) });
  });
});

describe('"Watch from the start" in the details (RELAY step 25a)', () => {
  it('comes first, focused, for a programme in the archive, and hands it over once the dialog has closed', async () => {
    expect(detailsActions(true)).toEqual(['archive', 'watch', 'map', 'close']);
    const t = setup();
    t.details.open(archived(600));
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 0`);
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ kind: 'list', axis: 'horizontal', count: 4 });
    let top = '';
    let shown: DetailsShown | null | undefined;
    t.fromStart.mockImplementation(() => {
      top = t.nav.top.id;
      shown = t.details.shown.value;
    });
    await t.press('OK');
    expect(t.fromStart).toHaveBeenCalledTimes(1);
    expect(t.fromStart).toHaveBeenCalledWith(archived(600));
    expect([top, shown]).toEqual(['guide', null]);
    expect(t.watch).not.toHaveBeenCalled();
    expect(t.map).not.toHaveBeenCalled();
  });

  it('moves the other buttons one on: "Watch the channel", "Guide channel" and "Close"', async () => {
    const t = setup();
    t.details.open(archived(600));
    await t.press('RIGHT', 'OK');
    expect(t.watch).toHaveBeenCalledWith(archived(600));
    t.details.open(archived(630));
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(t.map).toHaveBeenCalledWith(archived(630));
    t.details.open(archived(660));
    await t.press('RIGHT', 'RIGHT', 'RIGHT');
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 3`);
    await t.press('OK');
    expect(t.at()).toBe('guide · grid 0');
    expect([t.watch.mock.calls.length, t.map.mock.calls.length, t.fromStart.mock.calls.length]).toEqual([1, 1, 0]);
    // A target that says it isn't in the archive gets the three buttons.
    t.details.open({ ...target(690), archive: false });
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 3 });
    await t.press('OK');
    expect(t.watch).toHaveBeenCalledTimes(2);
    expect(t.fromStart).not.toHaveBeenCalled();
  });

  it('closes on it all the same without a `fromStart`', () => {
    const nav = createNavigator({ root: { id: 'guide', zones: [{ kind: 'list', id: 'grid', axis: 'vertical', count: 1 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined, now: () => 0 });
    const watch = vi.fn();
    const bare = createDetails({ nav, engine: { programme: () => Promise.resolve(null) }, watch });
    bare.open(archived(1));
    nav.handle('OK');
    expect(nav.top.id).toBe('guide');
    expect(bare.shown.value).toBeNull();
    expect(watch).not.toHaveBeenCalled();
  });
});

describe('"Remind me" in the details (RELAY step 68b1)', () => {
  it('comes first, focused, for a programme to come, and moves the other buttons one on', async () => {
    expect(detailsActions(false, true)).toEqual(['remind', 'watch', 'map', 'close']);
    expect(detailsActions(false, false)).toEqual(['watch', 'map', 'close']);
    // (A programme in the archive has ended: it is never to come.)
    expect(detailsActions(true, true)).toEqual(['archive', 'watch', 'map', 'close']);
    const r = fakeReminders();
    const t = setup({ reminders: r.reminders });
    t.details.open(coming(600));
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 0`);
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 4 });
    expect(t.details.actions(coming(600))).toEqual(['remind', 'watch', 'map', 'close']);
    await t.press('RIGHT', 'OK');
    expect(t.watch).toHaveBeenCalledWith(coming(600));
    t.details.open(coming(630));
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(t.map).toHaveBeenCalledWith(coming(630));
    t.details.open(coming(660));
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.at()).toBe('guide · grid 0');
    expect(r.toggle).not.toHaveBeenCalled();
    // One gone by, or on air, has no "Remind me".
    t.details.open(target(690));
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 3 });
    expect(t.details.actions(target(690))).toEqual(['watch', 'map', 'close']);
  });

  it('adds the reminder on OK and takes it out on the next, the dialog open and its focus kept', async () => {
    const r = fakeReminders();
    const t = setup({ reminders: r.reminders });
    t.details.open(coming(600));
    expect(t.details.reminded()).toBe(false);
    await t.press('OK');
    expect(r.toggle).toHaveBeenCalledTimes(1);
    expect(r.toggle).toHaveBeenCalledWith(coming(600));
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 0`);
    expect(t.details.shown.value?.target).toEqual(coming(600));
    expect(t.details.reminded()).toBe(true);
    expect(t.details.full.value).toBe(false);
    await t.press('OK');
    expect(r.toggle).toHaveBeenCalledTimes(2);
    expect(t.details.reminded()).toBe(false);
    expect(r.on.value).toEqual([]);
    // Back still closes it; nothing else was called.
    await t.press('BACK');
    expect(t.at()).toBe('guide · grid 0');
    expect([t.watch.mock.calls.length, t.map.mock.calls.length, t.fromStart.mock.calls.length]).toEqual([0, 0, 0]);
    // Closed, it says no reminder.
    expect(t.details.reminded()).toBe(false);
  });

  it('says so when an add is refused at the cap, until an add or a removal goes through or it opens again', async () => {
    const r = fakeReminders(1);
    const t = setup({ reminders: r.reminders });
    t.details.open(coming(600));
    await t.press('OK');
    await t.press('BACK');
    t.details.open(coming(630));
    expect(t.details.full.value).toBe(false);
    await t.press('OK');
    expect(r.toggle).toHaveBeenCalledTimes(2);
    expect(t.details.full.value).toBe(true);
    expect(t.details.reminded()).toBe(false);
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 0`);
    // Closed and opened again: no line.
    await t.press('BACK');
    t.details.open(coming(630));
    expect(t.details.full.value).toBe(false);
    await t.press('OK');
    expect(t.details.full.value).toBe(true);
    // Room made meanwhile (another dialog's removal): the next OK adds it, and the line goes.
    r.on.value = [];
    await t.press('OK');
    expect(t.details.full.value).toBe(false);
    expect(t.details.reminded()).toBe(true);
    // A close takes the line too.
    r.on.value = ['x'];
    await t.press('OK', 'OK');
    expect(t.details.full.value).toBe(true);
    await t.press('BACK');
    expect(t.details.full.value).toBe(false);
  });

  it('gives a programme to come the plain buttons when the dialog has no reminders', async () => {
    const t = setup();
    t.details.open(coming(600));
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 3 });
    expect(t.details.actions(coming(600))).toEqual(['watch', 'map', 'close']);
    expect(t.details.reminded()).toBe(false);
    await t.press('OK');
    expect(t.watch).toHaveBeenCalledWith(coming(600));
  });
});

describe('"Follow" in the details (RELAY step 96q2)', () => {
  /** Main's "My teams": each title's answer held until the test gives it. */
  function fakeFollow() {
    const asked: { readonly title: string; readonly answer: (on: boolean) => void; readonly fail: (error: unknown) => void }[] = [];
    const open = vi.fn();
    const follow: DetailsFollow = { has: (title) => new Promise((resolve, reject) => asked.push({ title, answer: resolve, fail: reject })), open };
    return { asked, open, follow };
  }

  it('is second in every list, never first', () => {
    expect(detailsActions(false, true, true, false, true)).toEqual(['remind', 'follow', 'watch', 'map', 'close']);
    expect(detailsActions(true, false, true, false, true)).toEqual(['archive', 'follow', 'watch', 'map', 'close']);
    expect(detailsActions(false, false, true, false, true)).toEqual(['watch', 'follow', 'map', 'close']);
    expect(detailsActions(true, false, false, true, true)).toEqual(['live', 'follow', 'startOver', 'close']);
    expect(detailsActions(false, false, false, true, true)).toEqual(['live', 'follow', 'close']);
    expect(detailsActions(false, true, false, false, true)).toEqual(['remind', 'follow', 'watch', 'close']);
  });

  it('closes the dialog, then hands the title over', async () => {
    const f = fakeFollow();
    const t = setup({ reminders: fakeReminders().reminders, follow: f.follow });
    t.details.open(coming(600, 'Desert Falcons'));
    // The focus still starts on "Remind me".
    expect(t.at()).toBe(`${DETAILS_SCREEN} · ${DETAILS_ACTIONS} 0`);
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 5 });
    let top = '';
    let shown: DetailsShown | null | undefined;
    f.open.mockImplementation(() => {
      top = t.nav.top.id;
      shown = t.details.shown.value;
    });
    await t.press('RIGHT', 'OK');
    expect(f.open.mock.calls).toEqual([['Desert Falcons']]);
    expect([top, shown]).toEqual(['guide', null]);
    expect([t.watch.mock.calls.length, t.map.mock.calls.length]).toEqual([0, 0]);
    // The buttons after it still do their own.
    t.details.open(coming(630));
    await t.press('RIGHT', 'RIGHT', 'OK');
    expect(t.watch).toHaveBeenCalledWith(coming(630));
    t.details.open(coming(660));
    await t.press('RIGHT', 'RIGHT', 'RIGHT', 'OK');
    expect(t.map).toHaveBeenCalledWith(coming(660));
    expect(f.open).toHaveBeenCalledTimes(1);
  });

  it('says a title is followed once the profile is read, for the programme on show only', async () => {
    const f = fakeFollow();
    const t = setup({ follow: f.follow });
    t.details.open(target(600, 'Desert Falcons'));
    expect(f.asked.map((a) => a.title)).toEqual(['Desert Falcons']);
    expect(t.details.followed.value).toBe(false);
    f.asked[0]!.answer(true);
    await settle();
    expect(t.details.followed.value).toBe(true);
    // Closed and opened on another programme: not followed until its own answer.
    await t.press('BACK');
    expect(t.details.followed.value).toBe(false);
    t.details.open(target(630));
    await t.press('BACK');
    t.details.open(target(660));
    f.asked[1]!.answer(true);
    await settle();
    expect(t.details.followed.value).toBe(false);
    f.asked[2]!.answer(false);
    await settle();
    expect(t.details.followed.value).toBe(false);
  });

  it('stays "Follow" when the profile cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const f = fakeFollow();
    const t = setup({ follow: f.follow });
    t.details.open(target(600));
    f.asked[0]!.fail(new Error('no profile'));
    await settle();
    expect(t.details.followed.value).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    await t.press('RIGHT', 'OK');
    expect(f.open).toHaveBeenCalledWith('At 600');
  });

  it('is absent for a programme with no title, and asks nothing', () => {
    const f = fakeFollow();
    const t = setup({ follow: f.follow });
    t.details.open(target(600, ' '));
    expect(t.details.actions(target(600, ' '))).toEqual(['watch', 'map', 'close']);
    expect(t.nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 3 });
    expect(f.asked).toEqual([]);
  });
});

describe('the details over "My teams" (RELAY step 68d2)', () => {
  /** A programme on air; `archive`: its archive holds it from its start. */
  const onAir = (start: number, archive: boolean): DetailsTarget => ({ ...target(start), onAir: true, archive });
  const follow = () => createNavigator({ root: { id: 'follow', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 3 }] }, rootBack: 'exit-dialog', exit: () => undefined, exitDialog: () => undefined, now: () => 0 });

  it('has no "Guide channel" without a `map`, and "Watch live" then "Start over" on air', () => {
    expect(detailsActions(false, false, false)).toEqual(['watch', 'close']);
    expect(detailsActions(false, true, false)).toEqual(['remind', 'watch', 'close']);
    expect(detailsActions(true, false, false)).toEqual(['archive', 'watch', 'close']);
    expect(detailsActions(true, false, true, true)).toEqual(['live', 'startOver', 'close']);
    expect(detailsActions(true, true, false, true)).toEqual(['live', 'startOver', 'close']);
    expect(detailsActions(false, false, true, true)).toEqual(['live', 'close']);
    // The guide's, with its map, as before.
    expect(detailsActions(false, true, true)).toEqual(['remind', 'watch', 'map', 'close']);
    expect(detailsActions(true, false, true)).toEqual(['archive', 'watch', 'map', 'close']);
  });

  it('opens under its own id, and hands "Watch live" to `watch` and "Start over" to `fromStart` once it has closed', () => {
    const nav = follow();
    const tops: string[] = [];
    const watch = vi.fn(() => tops.push(nav.top.id));
    const fromStart = vi.fn(() => tops.push(nav.top.id));
    const r = fakeReminders();
    const details = createDetails({ nav, id: 'follow-programme', engine: { programme: () => Promise.resolve(null) }, watch, fromStart, reminders: r.reminders });
    details.open(onAir(600, true));
    expect(nav.snapshot()).toMatchObject({ screen: 'follow-programme', zone: DETAILS_ACTIONS, index: 0 });
    expect(nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 3 });
    expect(details.actions(onAir(600, true))).toEqual(['live', 'startOver', 'close']);
    nav.handle('OK');
    expect(watch).toHaveBeenCalledWith(onAir(600, true));
    expect(fromStart).not.toHaveBeenCalled();
    details.open(onAir(600, true));
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(fromStart).toHaveBeenCalledWith(onAir(600, true));
    expect(tops).toEqual(['follow', 'follow']);
    expect(details.shown.value).toBeNull();
    // On air with no archive: "Watch live" and "Close".
    details.open(onAir(600, false));
    expect(nav.top.zone(DETAILS_ACTIONS)).toMatchObject({ count: 2 });
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(nav.top.id).toBe('follow');
    // To come: "Remind me", "Watch the channel", "Close" (no map).
    details.open(coming(700));
    expect(details.actions(coming(700))).toEqual(['remind', 'watch', 'close']);
    nav.handle('OK');
    expect(r.toggle).toHaveBeenCalledWith(coming(700));
    expect(nav.top.id).toBe('follow-programme');
    nav.handle('RIGHT');
    nav.handle('RIGHT');
    nav.handle('OK');
    expect(nav.top.id).toBe('follow');
    expect([watch.mock.calls.length, fromStart.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('the details’ lines', () => {
  it('are the read programme’s texts, trimmed, and empty before it is read', () => {
    expect(detailsLines({ target: target(1), status: 'reading', programme: null })).toEqual({ sub: '', category: '', episode: '', desc: '' });
    expect(detailsLines({ target: target(1), status: 'read', programme: { ...programme(1, '  Two lines\nof text \n'), category: ' ', episode: ' E5 ' } })).toEqual({
      sub: 'Part one',
      category: '',
      episode: 'E5',
      desc: 'Two lines\nof text',
    });
  });
});

describe('the details dialog as drawn', () => {
  type Props = Record<string, unknown> & { children?: unknown };
  /** Every element under `node` (components not expanded), depth first. */
  function walk(node: unknown, out: VNode[] = []): VNode[] {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, out);
      return out;
    }
    if (node === null || typeof node !== 'object' || !('props' in node)) return out;
    const v = node as VNode;
    out.push(v);
    walk((v.props as Props).children, out);
    return out;
  }
  const byClass = (root: unknown, cls: string): VNode[] => walk(root).filter((v) => String((v.props as Props).class ?? '').split(' ').indexOf(cls) !== -1);
  const textOf = (v: VNode | undefined): string => walk(v)
    .flatMap((n) => {
      const c = (n.props as Props).children;
      return (Array.isArray(c) ? c : [c]).filter((x): x is string | number => typeof x === 'string' || typeof x === 'number');
    })
    .join('');

  /** The dialog drawn over a real navigator, at `status` with `p` read. */
  async function draw(p: EpgProgramme | null, status: 'read' | 'failed' | 'reading', locale = 'en-US') {
    const t = setup();
    t.details.open(target(600, 'Evening News'));
    if (status === 'read') t.held[0]!.resolve(p);
    if (status === 'failed') {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      t.held[0]!.reject(new Error('x'));
    }
    await settle();
    const i18n = appI18n(locale, { isolate: false });
    const dialog = ProgrammeDialog({ details: t.details, i18n, binding: bindFocus(t.nav) })!;
    return { dialog, props: dialog.props as Props & { body: unknown } };
  }

  it('draws the grid’s title, channel and times, the read programme’s lines, and the buttons', async () => {
    const { props } = await draw(programme(600), 'read');
    expect(props).toMatchObject({ title: 'Evening News', data: true, wide: true, testId: 'programme' });
    const body = props.body;
    expect(textOf(byClass(body, 'details__channel')[0])).toBe('2Channel 1');
    expect(byClass(body, 'details__name')[0]!.props).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(byClass(body, 'details__sub')[0])).toBe('Part one');
    expect(byClass(body, 'details__sub')[0]!.props).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(byClass(body, 'details__length')[0])).toBe('30 minutes');
    expect(byClass(body, 'details__length')[0]!.props).toMatchObject({ 'data-n': 30 });
    expect(byClass(body, 'details__tag').map(textOf)).toEqual(['News', 'S1 E2']);
    expect(byClass(body, 'details__tag').every((v) => (v.props as Props).dir === 'auto' && (v.props as Props).translate === false)).toBe(true);
    expect(textOf(byClass(body, 'details__desc')[0])).toBe('About 600');
    expect(byClass(body, 'details__desc')[0]!.props).toMatchObject({ dir: 'auto', translate: false });
    expect(byClass(body, 'details__note')).toEqual([]);
    expect(byClass(body, 'details__reading')).toEqual([]);
    const buttons = walk(props.children).filter((v) => typeof v.type === 'function');
    expect(buttons.map((b) => [(b.props as Props).label, (b.props as Props).testId, (b.props as Props).variant])).toEqual([
      ['Watch the channel', 'programme-watch', 'primary'],
      ['Wrong guide?', 'programme-map', 'secondary'],
      ['Close', 'programme-close', 'secondary'],
    ]);
  });

  it('draws "Watch from the start" first, as the primary, for a programme in the archive (step 25a)', () => {
    const t = setup();
    t.details.open(archived(600));
    const draw = (locale: string) => {
      const dialog = ProgrammeDialog({ details: t.details, i18n: appI18n(locale, { isolate: false }), binding: bindFocus(t.nav) })!;
      return walk((dialog.props as Props).children).filter((v) => typeof v.type === 'function').map((b) => [(b.props as Props).label, (b.props as Props).testId, (b.props as Props).variant, (b.props as Props).state]);
    };
    expect(draw('en-US')).toEqual([
      // (Step 96c, V2: the player's and the movie's "Start over"; V3: "Wrong guide?".)
      ['Start over', 'programme-archive', 'primary', 'focused'],
      ['Watch the channel', 'programme-watch', 'secondary', 'idle'],
      ['Wrong guide?', 'programme-map', 'secondary', 'idle'],
      ['Close', 'programme-close', 'secondary', 'idle'],
    ]);
    expect(draw('ar-SA').map((b) => b[0])).toEqual(['ابدأ من البداية', 'شاهد القناة', 'الدليل غير صحيح؟', 'إغلاق']);
  });

  it('draws "Watch live" and "Start over" for a programme on air (step 68d2)', () => {
    const t = setup();
    t.details.open({ ...target(600), onAir: true, archive: true });
    const draw = (locale: string) => {
      const dialog = ProgrammeDialog({ details: t.details, i18n: appI18n(locale, { isolate: false }), binding: bindFocus(t.nav) })!;
      return walk((dialog.props as Props).children).filter((v) => typeof v.type === 'function').map((b) => [(b.props as Props).label, (b.props as Props).testId, (b.props as Props).variant]);
    };
    expect(draw('en-US')).toEqual([
      ['Watch live', 'programme-live', 'primary'],
      ['Start over', 'programme-start-over', 'secondary'],
      ['Close', 'programme-close', 'secondary'],
    ]);
    expect(draw('ar-SA').map((b) => b[0])).toEqual(['شاهد البث المباشر', 'ابدأ من البداية', 'إغلاق']);
  });

  it('draws "Follow" second, "Following" once the title is followed (step 96q2)', async () => {
    const t = setup({ follow: { has: () => Promise.resolve(true), open: vi.fn() } });
    t.details.open(target(600));
    const draw = (locale: string) => {
      const dialog = ProgrammeDialog({ details: t.details, i18n: appI18n(locale, { isolate: false }), binding: bindFocus(t.nav) })!;
      return walk((dialog.props as Props).children).filter((v) => typeof v.type === 'function').map((b) => [(b.props as Props).label, (b.props as Props).testId, (b.props as Props).variant]);
    };
    expect(draw('en-US')).toEqual([
      ['Watch the channel', 'programme-watch', 'primary'],
      ['Follow', 'programme-follow', 'secondary'],
      ['Wrong guide?', 'programme-map', 'secondary'],
      ['Close', 'programme-close', 'secondary'],
    ]);
    expect(draw('ar-SA')[1]).toEqual(['متابعة', 'programme-follow', 'secondary']);
    await settle();
    expect(draw('en-US').map((b) => b[0])).toEqual(['Watch the channel', 'Following', 'Wrong guide?', 'Close']);
    expect(draw('ar-SA')[1]).toEqual(['تتابعه', 'programme-follow', 'secondary']);
  });

  it('says how many days a programme in the archive has left (step 25c), and nothing without them', () => {
    const left = (shown: DetailsTarget, locale = 'en-US'): Array<[string, unknown]> => {
      const t = setup();
      t.details.open(shown);
      const dialog = ProgrammeDialog({ details: t.details, i18n: appI18n(locale, { isolate: false }), binding: bindFocus(t.nav) })!;
      return byClass((dialog.props as Props & { body: unknown }).body, 'details__left').map((v) => [textOf(v), (v.props as Props)['data-days']]);
    };
    expect(left({ ...archived(600), daysLeft: 6 })).toEqual([['Expires in 6 days', 6]]);
    expect(left({ ...archived(600), daysLeft: 1 })).toEqual([['Expires in 1 day', 1]]);
    expect(left({ ...archived(600), daysLeft: 0 })).toEqual([['Expires today', 0]]);
    expect(left({ ...archived(600), daysLeft: 6 }, 'ar-SA')).toEqual([['ينتهي خلال 6 أيام', 6]]);
    expect(left({ ...archived(600), daysLeft: 0 }, 'ar-SA')).toEqual([['ينتهي اليوم', 0]]);
    // A channel that states no days, and a programme not in the archive.
    expect(left(archived(600))).toEqual([]);
    expect(left({ ...target(600), daysLeft: 3 })).toEqual([]);
  });

  it('leaves out the lines the guide doesn’t have, and says so for the description', async () => {
    const { props } = await draw({ ...programme(600, ' '), sub: '', category: '', episode: '' }, 'read');
    expect(byClass(props.body, 'details__sub')).toEqual([]);
    expect(byClass(props.body, 'details__tags')).toEqual([]);
    expect(byClass(props.body, 'details__desc')).toEqual([]);
    expect(byClass(props.body, 'details__note').map(textOf)).toEqual(['No description']);
    // Only an episode: one tag.
    const one = await draw({ ...programme(600), category: '' }, 'read');
    expect(byClass(one.props.body, 'details__tag').map(textOf)).toEqual(['S1 E2']);
  });

  it('shows a spinner while it reads, and a note when the read failed', async () => {
    const reading = await draw(null, 'reading');
    expect(byClass(reading.props.body, 'details__reading')).toHaveLength(1);
    expect(byClass(reading.props.body, 'details__note')).toEqual([]);
    const failed = await draw(null, 'failed', 'ar-SA');
    expect(byClass(failed.props.body, 'details__reading')).toEqual([]);
    expect(byClass(failed.props.body, 'details__note').map(textOf)).toEqual(['تعذّرت قراءة التفاصيل.']);
    // A read that found nothing says there is no description.
    const none = await draw(null, 'read');
    expect(byClass(none.props.body, 'details__note').map(textOf)).toEqual(['No description']);
  });

  it('draws "Remind me" first, as the primary, for a programme to come, and once it has one "Remove reminder" under a "Reminder set" line (steps 68b1, 96c)', async () => {
    const r = fakeReminders(1);
    const t = setup({ reminders: r.reminders });
    t.details.open(coming(600));
    const drawn = (locale: string) => {
      const dialog = ProgrammeDialog({ details: t.details, i18n: appI18n(locale, { isolate: false }), binding: bindFocus(t.nav) })!;
      const props = dialog.props as Props & { body: unknown };
      return {
        buttons: walk(props.children).filter((v) => typeof v.type === 'function').map((b) => [(b.props as Props).label, (b.props as Props).testId, (b.props as Props).variant, (b.props as Props).state]),
        reminded: (walk(props.body)[0]!.props as Props)['data-reminded'],
        full: byClass(props.body, 'details__full').map((v) => [textOf(v), (v.props as Props)['data-testid']]),
        // The state's own line (step 96c, V4): a check and "Reminder set", under the times.
        line: walk(props.body)
          .filter((v) => (v.props as Props)['data-testid'] === 'programme-reminded')
          .map((v) => [textOf(v), walk(v).some((n) => n.type === 'svg' && (n.props as Props)['aria-hidden'] === 'true')]),
      };
    };
    expect(drawn('en-US')).toEqual({
      buttons: [
        ['Remind me', 'programme-remind', 'primary', 'focused'],
        ['Watch the channel', 'programme-watch', 'secondary', 'idle'],
        ['Wrong guide?', 'programme-map', 'secondary', 'idle'],
        ['Close', 'programme-close', 'secondary', 'idle'],
      ],
      reminded: 'false',
      full: [],
      line: [],
    });
    expect(drawn('ar-SA').buttons.map((b) => b[0])).toEqual(['ذكّرني', 'شاهد القناة', 'الدليل غير صحيح؟', 'إغلاق']);
    await t.press('OK');
    // The button says what OK does now; the line says the state (step 96c, V4).
    expect(drawn('en-US').buttons[0]).toEqual(['Remove reminder', 'programme-remind', 'primary', 'focused']);
    expect(drawn('en-US').reminded).toBe('true');
    expect(drawn('en-US').line).toEqual([['Reminder set', true]]);
    expect(drawn('ar-SA').buttons[0]![0]).toBe('إزالة التذكير');
    expect(drawn('ar-SA').line).toEqual([['تم ضبط التذكير', true]]);
    // OK again takes it out: "Remind me", no line.
    await t.press('OK');
    expect(drawn('en-US').buttons[0]![0]).toBe('Remind me');
    expect(drawn('en-US').line).toEqual([]);
    await t.press('OK');
    // The cap's line (step 68a's 100: `MAX_REMINDERS`).
    await t.press('BACK');
    t.details.open(coming(630));
    await t.press('OK');
    expect(drawn('en-US').full).toEqual([['You have 100 reminders. Remove one to add another.', 'programme-full']]);
    expect(drawn('ar-SA').full).toEqual([['لديك 100 تذكير. احذف واحدًا منها لإضافة آخر.', 'programme-full']]);
    // A programme gone by: no `data-reminded`.
    await t.press('BACK');
    t.details.open(target(400));
    expect(drawn('en-US').reminded).toBeUndefined();
  });

  it('titles a programme with no title with our words, and draws nothing once closed', async () => {
    const t = setup();
    t.details.open(target(600, ''));
    const i18n = appI18n('en-US', { isolate: false });
    const binding = bindFocus(t.nav);
    expect((ProgrammeDialog({ details: t.details, i18n, binding })!.props as Props)).toMatchObject({ title: 'No information', data: false });
    await t.press('BACK');
    expect(ProgrammeDialog({ details: t.details, i18n, binding })).toBeNull();
  });
});
