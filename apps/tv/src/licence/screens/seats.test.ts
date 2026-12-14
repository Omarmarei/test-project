import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceResult, LicenceSeat, LicenceSeatsResult, SyncRunResult } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import type { PairTimers } from '../../pairing/pair-state';
import type { LicenceCreate, LicenceView } from '../licence-schedule';
import type { HouseholdHost, HouseholdSync } from './household';
import type { LicenceAction } from './licence-page';
import { LICENCE_SCREEN, createLicencePage, licenceActions } from './licence-page';
import type { SyncLine } from './seats';
import { JOIN_FIELD, LICENCE_JOIN_SCREEN, LICENCE_REMOVE_SCREEN, LICENCE_TVS_SCREEN, SYNC_TICK_MS, joinActions, joinNotice, syncLine, syncMinutes, tvsActions } from './seats';
import { JoinScreenView, TvsScreenView, joinProblemText, seatName, syncText, syncWarns } from './SeatsScreens';

// RELAY step 73b1: "Type a Lablo code" and Your TVs, licence.js's screens over the Licence page.

const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const DAY = 86_400_000;
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const CODE = '7ABCDEFGHJKMNPQRSTVWXYZ012';
const TYPED = '7abc defg-hjkm npqr stvw xyz0 12';
/** An Arabic letter (U+0600 to U+06FF). */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined } as unknown as ItemBinding;
const editing = { editing: false, onEditStart: () => undefined, onEditEnd: () => undefined } as never;

type Props = Record<string, unknown> & { children?: unknown };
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
const propsOf = (v: unknown): Props => ((v as VNode | undefined)?.props ?? {}) as Props;
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => propsOf(v)['data-testid'] === id || propsOf(v)['testId'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as VNode).props.children);
};
const buttonsOf = (tree: unknown) =>
  walk(tree)
    .filter((v) => typeof propsOf(v)['testId'] === 'string' && typeof propsOf(v)['label'] === 'string' && propsOf(v)['name'] === undefined && propsOf(v)['id'] === undefined)
    .map((b) => [propsOf(b)['testId'], propsOf(b)['label']]);

function view(fields: Partial<LicenceView> = {}): LicenceView {
  return { state: 'trial', ends: T0 + 40 * DAY, reason: null, seats: 0, household: false, ahead: 0, ...fields };
}
const answer = (failure: LicenceResult['failure'], seats = 2): LicenceResult => ({ status: { state: 'trial', ends: null, reason: null, seats, now: T0, changesAt: null }, token: failure === null ? 'fresh' : 'none', failure, household: failure === null });

const SELF: LicenceSeat = { seat: 'AQEBAQEBAQEBAQEBAQEBAQ', label: 'LG OLED55A1PVA', addedAt: T0 - 2 * DAY, seenAt: T0, self: true , covered: false };
const DEN: LicenceSeat = { seat: 'AgICAgICAgICAgICAgICAg', label: 'Samsung UA32T5300AUXEG', addedAt: T0 - DAY, seenAt: T0, self: false , covered: false };
const LOST: LicenceSeat = { seat: 'AwMDAwMDAwMDAwMDAwMDAw', label: null, addedAt: T0, seenAt: T0, self: false , covered: false };

/** A list zone's count on the top screen. */
const countOf = (nav: { top: { zone(id: string): unknown } }, id: string): number => (nav.top.zone(id) as { count: number }).count;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

interface Pending<T> {
  readonly args: unknown[];
  resolve(value: T): void;
  reject(error: unknown): void;
}

/** The parental PIN: none, one set, or a `hasPin` that fails. */
type PinSetting = 'none' | 'set' | 'fails';

/** The PIN pad's screen in these tests (parental's own pad: parental.test.ts). */
const PIN_PAD_SCREEN = 'pin';

/** Your TVs' sync row (step 80f3): main's schedule as licence.js reads it, its answers set by hand. */
function fakeSync() {
  const last = signal<SyncRunResult | null>(null);
  const at = signal(0);
  const keeps: boolean[] = [];
  let running = false;
  let pulls = 0;
  const sync: HouseholdSync = { last, at, idle: () => !running, keep: (on) => void keeps.push(on), pull: () => void (pulls += 1) };
  return {
    sync,
    keeps,
    /** The pulls asked for (step 80g: on joining). */
    pulls: () => pulls,
    /** A run's answer at `time`: `at` first, as the schedule sets them; a copy, as each comes from the worker. */
    answer(result: SyncRunResult | null, time: number): void {
      at.value = time;
      last.value = result === null ? null : { ...result };
    },
    running(on: boolean): void {
      running = on;
    },
  };
}

const CHANGED = { sections: [], sources: { added: [], removed: [] }, guides: { added: [], removed: [] } } as const;
const SYNCED: SyncRunResult = { state: 'synced', failure: null, changed: CHANGED, newer: [] };
const NEWER: SyncRunResult = { state: 'synced', failure: null, changed: CHANGED, newer: ['settings'] };
const FAILED: SyncRunResult = { state: 'failed', failure: 'network', changed: CHANGED, newer: [] };
const TOO_LARGE: SyncRunResult = { state: 'too-large', failure: null, changed: CHANGED, newer: [] };
const OFF: SyncRunResult = { state: 'off' };

/** Timers run by hand: each set, with its delay. */
function handTimers() {
  const set: Array<{ run: () => void; ms: number }> = [];
  const timers: PairTimers = {
    set: (run, ms) => set.push({ run, ms }),
    clear: () => undefined,
  };
  return { timers, set };
}

interface SetupExtras {
  readonly sync?: HouseholdSync;
  readonly now?: () => number;
  readonly timers?: PairTimers;
}

function setup(initial: LicenceView | null = view(), pin: PinSetting = 'none', extras: SetupExtras = {}) {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 17, visible: 7 }] });
  const shown = signal<LicenceView | null>(initial);
  const asks: Array<Pending<LicenceResult | null> & { create: LicenceCreate | undefined }> = [];
  const lists: Pending<LicenceSeatsResult>[] = [];
  const removals: Pending<LicenceSeatsResult>[] = [];
  const edits: string[] = [];
  /** Each PIN asked for: what goes on after the right one. */
  const asked: Array<() => void> = [];
  const pending = <T,>(list: Pending<T>[], args: unknown[]): Promise<T> => new Promise<T>((resolve, reject) => list.push({ args, resolve, reject }));
  const host: HouseholdHost = {
    code: () => Promise.resolve(CODE),
    info: () => Promise.resolve({ platform: 'tizen', model: 'UA32T5300AUXEG' }),
    hasPin: () => (pin === 'fails' ? Promise.reject(new Error('worker')) : Promise.resolve(pin === 'set')),
    // As parental's pad: a screen of its own (Back closes it, and nothing goes on).
    ask: (done) => {
      asked.push(done);
      nav.push({ id: PIN_PAD_SCREEN, zones: [{ kind: 'grid', id: 'pad', columns: 3, count: 12 }] });
    },
    seats: (code) => pending(lists, [code]),
    remove: (seat, code) => pending(removals, [seat, code]),
    sync: extras.sync,
  };
  const licence = {
    view: shown,
    checkNow: (create?: LicenceCreate) => new Promise<LicenceResult | null>((resolve, reject) => asks.push({ args: [create], create, resolve, reject })),
  };
  const page = createLicencePage({
    nav,
    licence,
    household: host,
    now: extras.now,
    timers: extras.timers,
    editor: {
      open: (id: string) => {
        edits.push(id);
        return true;
      },
    },
  });
  const seats = page.seats!;
  /** Focuses the page's button `id` and presses OK. */
  const press = (id: LicenceAction): void => {
    nav.top.focus('actions', licenceActions(shown.peek(), true, page.buy !== null).indexOf(id));
    nav.handle('OK');
  };
  /** The right PIN on the pad asked `n`th: the pad closes, then what was asked for goes on. */
  const rightPin = (n: number): void => {
    if (nav.top.id === PIN_PAD_SCREEN) nav.pop();
    asked[n]!();
  };
  return { nav, shown, asks, lists, removals, edits, page, seats, press, asked, rightPin };
}

describe('the household’s screens: ids and buttons', () => {
  it('keeps the screens’ ids and the field’s by value', () => {
    expect([LICENCE_JOIN_SCREEN, LICENCE_TVS_SCREEN, LICENCE_REMOVE_SCREEN, JOIN_FIELD]).toEqual(['licence-join', 'licence-tvs', 'licence-remove', 'licence-join-code']);
  });

  it('offers "See the TVs" only for a full code, "Close" last (T11), and "Try again" only after a failure', () => {
    expect(joinActions(null)).toEqual(['join', 'close']);
    for (const notice of ['unknown', 'elsewhere', 'failed'] as const) expect(joinActions(notice)).toEqual(['join', 'close']);
    expect(joinActions('full')).toEqual(['join', 'see', 'close']);
    expect(tvsActions('loading')).toEqual(['close']);
    expect(tvsActions('ready')).toEqual(['close']);
    expect(tvsActions('failed')).toEqual(['retry', 'close']);
  });

  it('reads a join’s answer: worked, no household, full (no seat) or elsewhere (a seat), any other failure', () => {
    expect(joinNotice(answer(null), false)).toBeNull();
    expect(joinNotice(answer('unknown'), false)).toBe('unknown');
    expect(joinNotice(answer('conflict'), false)).toBe('full');
    expect(joinNotice(answer('conflict'), true)).toBe('elsewhere');
    for (const failure of ['network', 'timeout', 'status', 'rate', 'refused', 'too-large', 'bad-token', 'storage'] as const) expect(joinNotice(answer(failure), false)).toBe('failed');
    expect(joinNotice(null, false)).toBe('failed');
  });
});

describe('"Type a Lablo code"', () => {
  it('opens from the page with an empty field; OK on the field opens the editor; the text drawn in upper case, in groups of four', () => {
    const t = setup();
    t.page.open();
    t.press('join');
    expect(t.nav.top.id).toBe(LICENCE_JOIN_SCREEN);
    expect(t.seats.join.text.value).toBe('');
    t.nav.top.focus('field', 0);
    t.nav.handle('OK');
    expect(t.edits).toEqual([JOIN_FIELD]);
    t.seats.join.setText(TYPED);
    expect(t.seats.join.text.value).toBe('7ABC DEFG HJKM NPQR STVW XYZ0 12');
  });

  it('checks the field first: nothing typed, too short, not a code; no run starts, the focus back on the field', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    const cases: [string, string][] = [
      ['', 'required'],
      ['7ABC DEFG', 'length'],
      ['@@@@ @@@@ @@@@ @@@@ @@@@ @@@@ @@', 'invalid'],
    ];
    for (const [typed, problem] of cases) {
      t.seats.join.setText(typed);
      t.nav.top.focus('actions', 0);
      t.nav.handle('OK');
      expect(t.seats.join.problem.value, typed).toBe(problem);
      expect(t.nav.top.active, typed).toBe('field');
    }
    await settle();
    expect(t.asks).toHaveLength(0);
  });

  it('joins with the typed code and this TV’s label; "Close" while joining; it works: back to the page, whose line says so, and the field is emptied', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    t.seats.join.setText(TYPED);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.seats.join.phase.value).toBe('joining');
    expect([countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    await settle();
    expect(t.asks.map((a) => a.create)).toEqual([{ label: 'Samsung UA32T5300AUXEG', code: CODE }]);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.making.value).toBe('joined');
    expect([t.seats.join.text.value, t.seats.join.phase.value]).toEqual(['', 'typing']);
  });

  it('"Close" beside "Add this TV" (and after "See the TVs") leaves as Back does: no run starts (T11)', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    expect(countOf(t.nav, 'actions')).toBe(2);
    t.seats.join.setText(TYPED);
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    await settle();
    expect([t.nav.top.id, t.asks.length]).toEqual([LICENCE_SCREEN, 0]);
    // A full code: "Close" is third.
    t.press('join');
    t.seats.join.setText(TYPED);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('conflict'));
    await settle();
    expect([t.seats.join.notice.value, countOf(t.nav, 'actions')]).toEqual(['full', 3]);
    t.nav.top.focus('actions', 2);
    t.nav.handle('OK');
    await settle();
    expect([t.nav.top.id, t.asks.length, t.lists.length]).toEqual([LICENCE_SCREEN, 1, 0]);
  });

  it('lands on "Add this TV", not "Close", when the field\'s editor ends (Done moves Down) (T11)', () => {
    const t = setup();
    t.page.open();
    t.press('join');
    t.nav.top.focus('actions', 1);
    t.nav.handle('UP');
    t.nav.handle('OK');
    t.nav.handle('DOWN');
    expect([t.nav.top.id, t.nav.top.active, t.nav.top.position('actions').index]).toEqual([LICENCE_JOIN_SCREEN, 'actions', 0]);
  });

  it('Back or "Close" while joining leaves; the run goes on, and the page’s line says when it worked', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    t.seats.join.setText(CODE);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    // "Close" (the one button while joining).
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    t.asks[0]!.resolve(answer(null));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.making.value).toBe('joined');
    // Back too.
    t.press('join');
    t.seats.join.setText(CODE);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('says why it didn’t work, the focus on the field (no household) or the button; a full code offers its TVs for the typed code', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    const run = async (failure: LicenceResult['failure'] | 'died'): Promise<void> => {
      t.seats.join.setText(TYPED);
      t.nav.top.focus('actions', 0);
      t.nav.handle('OK');
      await settle();
      const ask = t.asks[t.asks.length - 1]!;
      if (failure === 'died') ask.reject(new Error('worker'));
      else ask.resolve(answer(failure));
      await settle();
    };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await run('unknown');
    expect([t.nav.top.id, t.seats.join.notice.value, t.seats.join.phase.value, t.nav.top.active]).toEqual([LICENCE_JOIN_SCREEN, 'unknown', 'typing', 'field']);
    await run('network');
    expect([t.seats.join.notice.value, t.nav.top.active, t.nav.top.position('actions').index]).toEqual(['failed', 'actions', 0]);
    await run('died');
    expect(t.seats.join.notice.value).toBe('failed');
    await run('conflict');
    expect([t.seats.join.notice.value, countOf(t.nav, 'actions'), t.nav.top.position('actions').index]).toEqual(['full', 3, 1]);
    // "See the TVs": the typed code's list, and a removal from it names the typed code too.
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_TVS_SCREEN);
    expect(t.lists.map((l) => l.args)).toEqual([[CODE]]);
    t.lists[0]!.resolve({ ok: true, seats: [DEN, LOST] });
    await settle();
    t.nav.handle('OK');
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    expect(t.removals.map((r) => r.args)).toEqual([[DEN.seat, CODE]]);
    t.removals[0]!.resolve({ ok: true, seats: [LOST] });
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_TVS_SCREEN);
    // Typing again clears the answer.
    t.nav.handle('BACK');
    t.seats.join.setText('7');
    expect([t.seats.join.notice.value, countOf(t.nav, 'actions')]).toEqual([null, 2]);
    // A TV with a seat (on another code) gets `elsewhere` for a 409.
    t.shown.value = view({ seats: 2 });
    await run('conflict');
    expect(t.seats.join.notice.value).toBe('elsewhere');
    expect(countOf(t.nav, 'actions')).toBe(2);
  });

  it('shows only the latest join’s failure, and a failure after the screen closed changes nothing on top', async () => {
    const t = setup();
    t.page.open();
    t.press('join');
    t.seats.join.setText(CODE);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    t.nav.handle('BACK');
    t.asks[0]!.resolve(answer('unknown'));
    await settle();
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    expect(t.page.making.value).toBe('idle');
  });

  it('asks main’s schedule for a pull once the join works, its first sync (step 80g): none while it runs, none for one that fails', async () => {
    const s = fakeSync();
    const t = setup(view(), 'none', { sync: s.sync });
    t.page.open();
    t.press('join');
    t.seats.join.setText(CODE);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('unknown'));
    await settle();
    expect(s.pulls()).toBe(0);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    expect([t.asks.length, s.pulls()]).toEqual([2, 0]);
    t.asks[1]!.resolve(answer(null));
    await settle();
    expect([t.page.making.value, s.pulls()]).toEqual(['joined', 1]);
  });
});

describe('Your TVs', () => {
  it('opens from the page on the kept code’s TVs: loading, then the list; OK on a TV asks to remove it; Cancel and Back keep it', async () => {
    const t = setup(view({ seats: 3, household: true }));
    t.page.open();
    t.press('tvs');
    // (Once `hasPin` answers: no PIN set, none asked.)
    await settle();
    expect([t.nav.top.id, t.seats.tvs.state.value, t.asked.length]).toEqual([LICENCE_TVS_SCREEN, 'loading', 0]);
    expect(t.lists.map((l) => l.args)).toEqual([[null]]);
    expect([countOf(t.nav, 'rows'), countOf(t.nav, 'actions')]).toEqual([0, 1]);
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN, LOST] });
    await settle();
    expect([t.seats.tvs.state.value, t.seats.tvs.seats.value]).toEqual(['ready', [SELF, DEN, LOST]]);
    expect(countOf(t.nav, 'rows')).toBe(3);
    t.nav.top.focus('rows', 1);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.seats.tvs.removing.value, t.seats.tvs.remove.value]).toEqual([LICENCE_REMOVE_SCREEN, DEN, 'asking']);
    // Cancel is the first button.
    t.nav.handle('OK');
    expect([t.nav.top.id, t.seats.tvs.removing.value]).toEqual([LICENCE_TVS_SCREEN, null]);
    t.nav.handle('OK');
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.seats.tvs.removing.value]).toEqual([LICENCE_TVS_SCREEN, null]);
    expect(t.removals).toHaveLength(0);
    // "Close".
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('removes a TV: the answer’s list, and a licence run so the page’s count follows', async () => {
    const t = setup(view({ seats: 3, household: true }));
    t.page.open();
    t.press('tvs');
    await settle();
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN, LOST] });
    await settle();
    t.nav.top.focus('rows', 2);
    t.nav.handle('OK');
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    expect(t.seats.tvs.remove.value).toBe('removing');
    expect(t.removals.map((r) => r.args)).toEqual([[LOST.seat, null]]);
    // A second OK while it runs sends nothing more.
    t.nav.handle('OK');
    expect(t.removals).toHaveLength(1);
    t.removals[0]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    expect([t.nav.top.id, t.seats.tvs.seats.value, countOf(t.nav, 'rows')]).toEqual([LICENCE_TVS_SCREEN, [SELF, DEN], 2]);
    expect(t.asks.map((a) => a.create)).toEqual([undefined]);
  });

  it('keeps the dialog on a failed removal (to try again); a seat gone meanwhile loads the list again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup(view({ seats: 3, household: true }));
    t.page.open();
    t.press('tvs');
    await settle();
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    t.nav.top.focus('rows', 1);
    t.nav.handle('OK');
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    t.removals[0]!.resolve({ ok: false, failure: 'network' });
    await settle();
    expect([t.nav.top.id, t.seats.tvs.remove.value]).toEqual([LICENCE_REMOVE_SCREEN, 'failed']);
    t.nav.handle('OK');
    t.removals[1]!.reject(new Error('worker'));
    await settle();
    expect(t.seats.tvs.remove.value).toBe('failed');
    t.nav.handle('OK');
    t.removals[2]!.resolve({ ok: false, failure: 'unknown' });
    await settle();
    expect([t.nav.top.id, t.seats.tvs.state.value, t.lists.length]).toEqual([LICENCE_TVS_SCREEN, 'loading', 2]);
    expect(t.asks).toHaveLength(1);
  });

  it('says when a removal past the household’s cap is allowed again (step 78x4): one button, "Close"; the next TV asks again', async () => {
    const until = Date.UTC(2026, 11, 31, 9);
    const t = setup(view({ seats: 3, household: true }));
    t.page.open();
    t.press('tvs');
    await settle();
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    t.nav.top.focus('rows', 1);
    t.nav.handle('OK');
    t.nav.handle('RIGHT');
    t.nav.handle('OK');
    t.removals[0]!.resolve({ ok: false, failure: 'conflict', until });
    await settle();
    expect([t.nav.top.id, t.seats.tvs.remove.value, t.seats.tvs.until.value, countOf(t.nav, 'buttons')]).toEqual([LICENCE_REMOVE_SCREEN, 'capped', until, 1]);
    // The one button closes: nothing more is sent, and the list stays as it was.
    t.nav.handle('OK');
    expect([t.nav.top.id, t.seats.tvs.removing.value, t.removals.length, t.lists.length, t.asks.length]).toEqual([LICENCE_TVS_SCREEN, null, 1, 1, 0]);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.seats.tvs.remove.value, countOf(t.nav, 'buttons')]).toEqual([LICENCE_REMOVE_SCREEN, 'asking', 2]);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_TVS_SCREEN);
  });

  it('says it couldn’t load the TVs, with "Try again"', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup(view({ seats: 2, household: true }));
    t.page.open();
    t.press('tvs');
    await settle();
    t.lists[0]!.resolve({ ok: false, failure: 'network' });
    await settle();
    expect([t.seats.tvs.state.value, countOf(t.nav, 'actions')]).toEqual(['failed', 2]);
    // The focus on "Try again" (no TV to focus).
    expect([t.nav.top.active, t.nav.top.position('actions').index]).toEqual(['actions', 0]);
    t.nav.handle('OK');
    expect(t.seats.tvs.state.value).toBe('loading');
    t.lists[1]!.reject(new Error('worker'));
    await settle();
    expect(t.seats.tvs.state.value).toBe('failed');
    // Two OKs on "Your TVs" before `hasPin` answers open one list (step 78y1: only over the page).
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    t.press('tvs');
    t.press('tvs');
    await settle();
    expect([t.lists.length, t.nav.top.id]).toEqual([3, LICENCE_TVS_SCREEN]);
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
  });

  it('drops an earlier load’s answer', async () => {
    const t = setup(view({ seats: 2, household: true }));
    t.page.open();
    t.press('tvs');
    await settle();
    t.nav.handle('BACK');
    t.press('tvs');
    await settle();
    t.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await settle();
    expect(t.seats.tvs.state.value).toBe('loading');
    t.lists[1]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    expect(t.seats.tvs.seats.value).toEqual([SELF, DEN]);
  });
});

describe('Your TVs behind the parental PIN (step 78y1)', () => {
  /** "Your TVs"' place among the page's buttons (show, tvs, check, close: step 96k2). */
  const TVS = 1;

  it('asks the PIN first when one is set: Back opens nothing, the focus back on "Your TVs"; the right PIN opens the kept code’s list', async () => {
    const t = setup(view({ seats: 3, household: true }), 'set');
    t.page.open();
    t.press('tvs');
    await settle();
    expect([t.nav.top.id, t.asked.length, t.lists.length]).toEqual([PIN_PAD_SCREEN, 1, 0]);
    // Back (or Cancel, or a wrong PIN, which keeps the pad): nothing goes on.
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.nav.top.active, t.nav.top.position('actions').index, t.lists.length]).toEqual([LICENCE_SCREEN, 'actions', TVS, 0]);
    t.press('tvs');
    await settle();
    expect([t.nav.top.id, t.asked.length]).toEqual([PIN_PAD_SCREEN, 2]);
    t.rightPin(1);
    expect([t.nav.top.id, t.seats.tvs.state.value, t.seats.tvs.adds.value]).toEqual([LICENCE_TVS_SCREEN, 'loading', false]);
    expect(t.lists.map((l) => l.args)).toEqual([[null]]);
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    expect(countOf(t.nav, 'rows')).toBe(2);
    // The list's own OKs ask no more: a removal's dialog at once.
    t.nav.top.focus('rows', 1);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.asked.length]).toEqual([LICENCE_REMOVE_SCREEN, 2]);
    t.nav.handle('BACK');
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.nav.top.position('actions').index]).toEqual([LICENCE_SCREEN, TVS]);
  });

  it('a PIN given once the page is gone opens nothing', async () => {
    const t = setup(view({ seats: 3, household: true }), 'set');
    t.page.open();
    t.press('tvs');
    await settle();
    // The pad closed, then the page.
    t.nav.pop();
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe('settings');
    t.rightPin(0);
    expect([t.nav.top.id, t.lists.length]).toEqual(['settings', 0]);
  });

  it('a PIN that can’t be read opens nothing, with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup(view({ seats: 3, household: true }), 'fails');
    t.page.open();
    t.press('tvs');
    await settle();
    expect([t.nav.top.id, t.asked.length, t.lists.length]).toEqual([LICENCE_SCREEN, 0, 0]);
    expect(warn).toHaveBeenCalledWith('The PIN could not be read', expect.any(Error));
  });

  it('a typed code’s list ("See the TVs" on a full code) opens at once with a PIN set: the code brings its own right', async () => {
    const t = setup(view(), 'set');
    t.page.open();
    t.press('join');
    t.seats.join.setText(TYPED);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await settle();
    t.asks[0]!.resolve(answer('conflict'));
    await settle();
    expect(t.seats.join.notice.value).toBe('full');
    t.nav.handle('OK');
    expect([t.nav.top.id, t.asked.length]).toEqual([LICENCE_TVS_SCREEN, 0]);
    expect(t.lists.map((l) => l.args)).toEqual([[CODE]]);
  });
});

describe('Your TVs’ sync row (step 80f3)', () => {
  const lineOf = (t: { seats: { tvs: { sync: { value: { line: SyncLine } | null } } } }): SyncLine | undefined => t.seats.tvs.sync.value?.line;

  it('reads its line from the last answer, and from the switch just turned over until that run answers; whole minutes', () => {
    const answers: Array<SyncRunResult | null> = [null, { state: 'none' }, { state: 'gone' }, OFF, SYNCED, NEWER, FAILED, TOO_LARGE];
    expect(answers.map((last) => syncLine(last, null))).toEqual(['waiting', 'waiting', 'gone', 'off', 'synced', 'newer', 'failed', 'too-large']);
    // A newer section's line wins over a run that stopped.
    expect([syncLine({ ...FAILED, newer: ['fav'] }, null), syncLine({ ...TOO_LARGE, newer: ['fav'] }, null)]).toEqual(['newer', 'newer']);
    expect([syncLine(SYNCED, false), syncLine(OFF, true), syncLine(null, true), syncLine(null, false)]).toEqual(['off', 'syncing', 'syncing', 'off']);
    expect([syncMinutes(T0, T0), syncMinutes(T0, T0 + 59_999), syncMinutes(T0, T0 + 60_000), syncMinutes(T0, T0 + 61 * 60_000), syncMinutes(T0, T0 - 60_000)]).toEqual([0, 0, 1, 61, 0]);
    expect(SYNC_TICK_MS).toBe(30_000);
  });

  it('is on the kept code’s list alone, with a host that syncs: between the TVs and the buttons', async () => {
    const s = fakeSync();
    const h = handTimers();
    const t = setup(view({ seats: 3, household: true }), 'none', { sync: s.sync, now: () => T0, timers: h.timers });
    t.page.open();
    t.press('tvs');
    await settle();
    // Before the first answer: On, the default, "Not synced yet".
    expect([countOf(t.nav, 'rows'), countOf(t.nav, 'sync'), countOf(t.nav, 'actions'), lineOf(t)]).toEqual([0, 1, 1, 'waiting']);
    t.lists[0]!.resolve({ ok: true, seats: [SELF, DEN] });
    await settle();
    t.nav.top.focus('rows', 1);
    t.nav.handle('DOWN');
    expect(t.nav.top.active).toBe('sync');
    t.nav.handle('DOWN');
    expect(t.nav.top.active).toBe('actions');
    t.nav.handle('UP');
    expect(t.nav.top.active).toBe('sync');
    t.nav.handle('UP');
    expect([t.nav.top.active, t.nav.top.position('rows').index]).toEqual(['rows', 1]);
    expect(s.keeps).toEqual([]);
    t.nav.handle('BACK');
    // A typed code's list: another household's, no row (and no redraws).
    const ticks = h.set.length;
    t.seats.tvs.open(CODE);
    expect([t.nav.top.id, countOf(t.nav, 'sync'), t.seats.tvs.sync.value, h.set.length]).toEqual([LICENCE_TVS_SCREEN, 0, null, ticks]);
    t.lists[1]!.resolve({ ok: true, seats: [DEN] });
    await settle();
    t.nav.top.focus('rows', 0);
    t.nav.handle('DOWN');
    expect(t.nav.top.active).toBe('actions');
    // A host without the sync: none either.
    const bare = setup(view({ seats: 3, household: true }));
    bare.page.open();
    bare.press('tvs');
    await settle();
    expect([bare.nav.top.id, countOf(bare.nav, 'sync'), bare.seats.tvs.sync.value]).toEqual([LICENCE_TVS_SCREEN, 0, null]);
  });

  it('OK turns it over at once, which the schedule keeps; it shows the new value until that run’s answer', async () => {
    const s = fakeSync();
    const t = setup(view({ seats: 3, household: true }), 'none', { sync: s.sync, now: () => T0, timers: handTimers().timers });
    s.answer(SYNCED, T0 - 30_000);
    t.page.open();
    t.press('tvs');
    await settle();
    expect(t.seats.tvs.sync.value).toEqual({ line: 'synced', minutes: 0 });
    t.nav.top.focus('sync', 0);
    t.nav.handle('OK');
    expect([s.keeps, lineOf(t)]).toEqual([[false], 'off']);
    s.answer(OFF, T0);
    expect(lineOf(t)).toBe('off');
    t.nav.handle('OK');
    expect([s.keeps, lineOf(t)]).toEqual([[false, true], 'syncing']);
    s.answer(SYNCED, T0 + 1_000);
    expect(lineOf(t)).toBe('synced');
    // A run whose worker died answers nothing: the line is the answer's own again.
    t.nav.handle('OK');
    expect(lineOf(t)).toBe('off');
    s.answer(null, T0 + 2_000);
    expect([s.keeps, lineOf(t)]).toEqual([[false, true, false], 'waiting']);
  });

  it('turned over during a run: that run’s answer (with the switch as it was) leaves it; the next one’s is the line', async () => {
    const s = fakeSync();
    const t = setup(view({ seats: 3, household: true }), 'none', { sync: s.sync, now: () => T0, timers: handTimers().timers });
    s.answer(SYNCED, T0);
    t.page.open();
    t.press('tvs');
    await settle();
    t.nav.top.focus('sync', 0);
    s.running(true);
    t.nav.handle('OK');
    s.answer(SYNCED, T0 + 1_000);
    expect(lineOf(t)).toBe('off');
    s.running(false);
    s.answer(OFF, T0 + 2_000);
    s.answer(SYNCED, T0 + 3_000);
    expect(lineOf(t)).toBe('synced');
    // Turned twice during one run: the schedule keeps the last; one answer still comes before it.
    s.running(true);
    t.nav.handle('OK');
    t.nav.handle('OK');
    expect([s.keeps, lineOf(t)]).toEqual([[false, false, true], 'syncing']);
    s.answer(SYNCED, T0 + 4_000);
    expect(lineOf(t)).toBe('syncing');
    s.answer(FAILED, T0 + 5_000);
    expect(lineOf(t)).toBe('failed');
  });

  it('draws its minutes again every 30 s while the list is open, and stops once it closes', async () => {
    const s = fakeSync();
    const h = handTimers();
    const time = { now: T0 };
    const t = setup(view({ seats: 3, household: true }), 'none', { sync: s.sync, now: () => time.now, timers: h.timers });
    s.answer(SYNCED, T0 - 10_000);
    t.page.open();
    t.press('tvs');
    await settle();
    expect([h.set.map((x) => x.ms), t.seats.tvs.sync.value!.minutes]).toEqual([[SYNC_TICK_MS], 0]);
    time.now = T0 + 55_000;
    h.set[0]!.run();
    expect([h.set.length, t.seats.tvs.sync.value!.minutes]).toEqual([2, 1]);
    // A new answer is just now: it came after the row's clock.
    s.answer(SYNCED, T0 + 90_000);
    expect(t.seats.tvs.sync.value!.minutes).toBe(0);
    // Closed ("Close"): the next one draws nothing and sets no other.
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe(LICENCE_SCREEN);
    time.now = T0 + 10 * 60_000;
    h.set[1]!.run();
    expect([h.set.length, t.seats.tvs.sync.value!.minutes]).toEqual([2, 0]);
    // Opened again: drawn at once, and every 30 s from then; the old list's redraws stop.
    t.press('tvs');
    await settle();
    expect([h.set.length, t.seats.tvs.sync.value!.minutes]).toEqual([3, 8]);
    t.nav.handle('BACK');
    t.press('tvs');
    await settle();
    h.set[2]!.run();
    expect(h.set.length).toBe(4);
  });
});

describe('the household’s screens as drawn', () => {
  it('draws the join: the field left to right, its problem, the notice, and the buttons; joining: a spinner and "Close"', () => {
    const typing = JoinScreenView({ i18n: en, phase: 'typing', text: '7ABC', problem: 'length', notice: 'full', field: idle, button: () => idle, edit: editing, onValue: () => undefined });
    expect(textOf(byTestId(typing, 'licence-join-title'))).toBe('Type your Lablo code');
    expect(textOf(byTestId(typing, 'licence-join-body'))).toBe("You'll find it on your other TVs, in Settings › Licence. It has 26 letters and digits.");
    const field = byTestId(typing, 'licence-join-field')[0];
    expect([propsOf(field)['dir'], propsOf(field)['value'], propsOf(field)['id'], propsOf(field)['error']]).toEqual(['ltr', '7ABC', JOIN_FIELD, 'A Lablo code has 26 letters and digits. Check that none is missing or extra.']);
    expect(textOf(byTestId(typing, 'licence-join-notice'))).toBe('This code has 5 TVs already. Remove one to add this TV.');
    expect(buttonsOf(typing)).toEqual([
      ['licence-join-confirm', 'Add this TV'],
      ['licence-join-see', 'See the TVs'],
      ['licence-join-close', 'Close'],
    ]);
    const joining = JoinScreenView({ i18n: en, phase: 'joining', text: '', problem: null, notice: null, field: idle, button: () => idle, edit: editing, onValue: () => undefined });
    expect(textOf(byTestId(joining, 'licence-join-title'))).toBe('Adding this TV…');
    expect(buttonsOf(joining)).toEqual([['licence-join-close', 'Close']]);
    expect(byTestId(joining, 'licence-join-field')).toHaveLength(0);
  });

  it('words every problem and notice in both languages', () => {
    for (const i18n of [en, ar]) {
      for (const problem of ['required', 'length', 'invalid'] as const) expect(joinProblemText(i18n.t, problem)).toBeTruthy();
      expect(joinProblemText(i18n.t, null)).toBeNull();
      for (const notice of ['unknown', 'full', 'elsewhere', 'failed'] as const) {
        const tree = JoinScreenView({ i18n, phase: 'typing', text: '', problem: null, notice, field: idle, button: () => idle, edit: editing, onValue: () => undefined });
        const text = textOf(byTestId(tree, 'licence-join-notice'));
        if (i18n === ar) expect(text).toMatch(ARABIC);
        else expect(text).not.toBe('');
      }
    }
    expect(joinProblemText(en.t, 'invalid')).toBe("This isn't a Lablo code. Check it against the one on your other TV.");
  });

  it('draws Your TVs: the count, a row per TV (its label as data, "A TV" for one that doesn’t open, "This TV" for its own, the date added)', () => {
    const tree = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF, DEN, LOST], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(textOf(byTestId(tree, 'licence-tvs-title'))).toBe('Your TVs');
    expect(textOf(byTestId(tree, 'licence-tvs-line'))).toBe('TVs on your Lablo code: 3 of 5');
    const rows = [0, 1, 2].map((i) => byTestId(tree, 'licence-tv-' + i)[0]);
    expect(rows.map((r) => propsOf(r)['name'])).toEqual(['LG OLED55A1PVA', 'Samsung UA32T5300AUXEG', 'A TV']);
    expect(rows.map((r) => propsOf(r)['badges'] !== undefined)).toEqual([true, false, false]);
    expect(propsOf(rows[0])['placeholder']).toBe('Added ' + en.date(new Date(SELF.addedAt), 'full'));
    expect(buttonsOf(tree)).toEqual([['licence-tvs-close', 'Close']]);
    expect(byTestId(tree, 'licence-remove')).toHaveLength(0);
    expect(seatName(en.t, LOST)).toBe('A TV');
    expect(seatName(ar.t, LOST)).toMatch(ARABIC);
    // Step 96m2 (T8): how to remove one, under the list.
    expect(textOf(byTestId(tree, 'licence-tvs-hint'))).toBe('Press OK on a TV to remove it.');
  });

  it('marks the TVs the code’s licences cover, "This TV" first in its accent; the hint only under a list with a TV (step 96m2, T8)', () => {
    const badges = (tree: unknown, i: number) =>
      walk(propsOf(byTestId(tree, 'licence-tv-' + i)[0])['badges']).filter((v) => typeof propsOf(v)['testId'] === 'string').map((v) => [propsOf(v)['testId'], propsOf(v)['label'], propsOf(v)['tone'] ?? 'neutral']);
    const tree = TvsScreenView({ i18n: en, state: 'ready', seats: [{ ...SELF, covered: true }, { ...DEN, covered: true }, LOST], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect([0, 1, 2].map((i) => badges(tree, i))).toEqual([
      [
        ['licence-tv-self', 'This TV', 'accent'],
        ['licence-tv-covered', 'Covered', 'neutral'],
      ],
      [['licence-tv-covered', 'Covered', 'neutral']],
      [],
    ]);
    // None covered (a trial's list): no badge but "This TV".
    const trial = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF, DEN], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect([badges(trial, 0), badges(trial, 1)]).toEqual([[['licence-tv-self', 'This TV', 'accent']], []]);
    const arabic = TvsScreenView({ i18n: ar, state: 'ready', seats: [{ ...DEN, covered: true }], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect([String(badges(arabic, 0)[0]?.[1]), textOf(byTestId(arabic, 'licence-tvs-hint'))]).toEqual([expect.stringMatching(ARABIC), expect.stringMatching(ARABIC)]);
    // No hint while loading, after a failure, or with no TV left.
    for (const [state, seats] of [
      ['loading', [SELF]],
      ['failed', [SELF]],
      ['ready', []],
    ] as const) {
      expect(byTestId(TvsScreenView({ i18n: en, state, seats, removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle }), 'licence-tvs-hint')).toHaveLength(0);
    }
  });

  it('draws loading and the failure with "Try again"', () => {
    const loading = TvsScreenView({ i18n: en, state: 'loading', seats: [], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(textOf(byTestId(loading, 'licence-tvs-line'))).toBe('Loading your TVs…');
    const failed = TvsScreenView({ i18n: ar, state: 'failed', seats: [], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(textOf(byTestId(failed, 'licence-tvs-line'))).toMatch(ARABIC);
    expect(buttonsOf(failed).map((b) => b[0])).toEqual(['licence-tvs-retry', 'licence-tvs-close']);
  });

  it('draws the removal’s dialog: another TV by its label, this TV in words; removing and a failure', () => {
    const other = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF, DEN], removing: DEN, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle });
    const dialog = byTestId(other, 'licence-remove')[0];
    expect([propsOf(dialog)['title'], propsOf(dialog)['message']]).toEqual(['Remove Samsung UA32T5300AUXEG?', 'It loses this licence at its next check. It can be added again with the Lablo code.']);
    expect(buttonsOf(other).slice(-2)).toEqual([
      ['licence-remove-cancel', 'Cancel'],
      ['licence-remove-confirm', 'Remove'],
    ]);
    const self = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF], removing: SELF, remove: 'removing', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect([propsOf(byTestId(self, 'licence-remove')[0])['title'], propsOf(byTestId(self, 'licence-remove')[0])['message']]).toEqual(['Remove this TV?', 'Removing…']);
    const failed = TvsScreenView({ i18n: ar, state: 'ready', seats: [SELF, LOST], removing: LOST, remove: 'failed', row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(propsOf(byTestId(failed, 'licence-remove')[0])['message']).toMatch(ARABIC);
    expect(propsOf(byTestId(failed, 'licence-remove')[0])['title']).toMatch(ARABIC);
  });

  it('draws a removal past the household’s cap (step 78x4): when one is allowed again, and "Close" alone, in en and ar', () => {
    const until = Date.UTC(2026, 11, 31, 9);
    const capped = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF, DEN], removing: DEN, remove: 'capped', until, row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(propsOf(byTestId(capped, 'licence-remove')[0])['message']).toBe(
      `Lablo allows 5 removals from a Lablo code in 30 days. You can remove a TV again on ${en.date(new Date(until), 'full')}, or send a report to support from Settings.`,
    );
    expect(buttonsOf(capped).slice(-1)).toEqual([['licence-remove-close', 'Close']]);
    expect(byTestId(capped, 'licence-remove-confirm')).toHaveLength(0);
    const arabic = TvsScreenView({ i18n: ar, state: 'ready', seats: [SELF, DEN], removing: DEN, remove: 'capped', until, row: () => idle, button: () => idle, dialogButton: () => idle });
    const message = String(propsOf(byTestId(arabic, 'licence-remove')[0])['message']);
    expect(message).toMatch(ARABIC);
    expect(message).toContain(ar.date(new Date(until), 'full'));
    // Step 96l3 (T12): the title says when, not "Remove …?" over a dialog that can't remove.
    expect(propsOf(byTestId(capped, 'licence-remove')[0])['title']).toBe(`You can't remove a TV until ${en.date(new Date(until), 'full')}`);
    const title = String(propsOf(byTestId(arabic, 'licence-remove')[0])['title']);
    expect([title, title.includes(ar.date(new Date(until), 'full'))]).toEqual([expect.stringMatching(ARABIC), true]);
    // Not capped: the question as before.
    const asking = TvsScreenView({ i18n: en, state: 'ready', seats: [SELF, DEN], removing: DEN, remove: 'asking', until: null, row: () => idle, button: () => idle, dialogButton: () => idle });
    expect(propsOf(byTestId(asking, 'licence-remove')[0])['title']).toBe('Remove Samsung UA32T5300AUXEG?');
  });

  it('draws the sync row under the TVs (step 80f3): a switch, On or Off, and its line, the warnings in their colour', () => {
    const draw = (i18n: typeof en, line: SyncLine, minutes = 0, syncItem = idle) =>
      TvsScreenView({ i18n, state: 'ready', seats: [SELF], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle, sync: { line, minutes }, syncItem });
    const synced = draw(en, 'synced');
    const row = byTestId(synced, 'licence-sync')[0];
    expect([propsOf(row)['role'], propsOf(row)['aria-checked'], propsOf(row)['data-line'], propsOf(row)['data-state'], propsOf(row)['class']]).toEqual(['switch', 'true', 'synced', 'idle', 'z-row']);
    expect(textOf(row)).toBe('Keep this TV in syncSources, favourites and settings match your other TVs.Synced just now.On');
    expect([textOf(byTestId(synced, 'licence-sync-value')), textOf(byTestId(synced, 'licence-sync-line'))]).toEqual(['On', 'Synced just now.']);
    // Step 96m2 (T8): what sync does, under its name; off, what the TV keeps instead, and no status line.
    const off = byTestId(draw(en, 'off'), 'licence-sync')[0];
    expect([propsOf(off)['aria-checked'], textOf(byTestId(off, 'licence-sync-value'))]).toEqual(['false', 'Off']);
    expect([textOf(byTestId(off, 'licence-sync-what')), byTestId(off, 'licence-sync-line').length]).toEqual(['This TV keeps its own sources, favourites and settings.', 0]);
    expect(textOf(off)).toBe('Keep this TV in syncThis TV keeps its own sources, favourites and settings.Off');
    const lines: SyncLine[] = ['off', 'syncing', 'waiting', 'gone', 'newer', 'too-large', 'failed'];
    expect(lines.map((line) => textOf(byTestId(draw(en, line), 'licence-sync-what')))).toEqual([
      'This TV keeps its own sources, favourites and settings.',
      ...lines.slice(1).map(() => 'Sources, favourites and settings match your other TVs.'),
    ]);
    expect(lines.map((line) => textOf(byTestId(draw(en, line), 'licence-sync-line')))).toEqual([
      '',
      'Syncing…',
      'Not synced yet.',
      "This TV can't sync: it's no longer on this Lablo code.",
      'Update Lablo to keep this TV in sync.',
      'Some of what this TV keeps is too large to sync.',
      "Lablo couldn't sync just now. It tries again later.",
    ]);
    expect(lines.filter((line) => propsOf(byTestId(draw(en, line), 'licence-sync-line')[0])['class'] === 'z-row__now licence__sync-warn')).toEqual(['gone', 'newer', 'too-large', 'failed']);
    expect(lines.filter((line) => syncWarns(line))).toEqual(['gone', 'newer', 'too-large', 'failed']);
    expect(propsOf(byTestId(synced, 'licence-sync-line')[0])['class']).toBe('z-row__now');
    expect([1, 5, 61].map((minutes) => syncText(en.t, { line: 'synced', minutes }))).toEqual(['Synced 1 minute ago.', 'Synced 5 minutes ago.', 'Synced 61 minutes ago.']);
    // Arabic: every line its own, the minutes in their plural forms.
    const arabic = [...lines.map((line) => syncText(ar.t, { line, minutes: 0 })), ...[0, 1, 2, 3, 11, 100].map((minutes) => syncText(ar.t, { line: 'synced', minutes }))];
    for (const text of arabic) expect(text).toMatch(ARABIC);
    expect(new Set(arabic).size).toBe(arabic.length);
    expect(syncText(ar.t, { line: 'synced', minutes: 2 })).toContain('دقيقتين');
    expect(textOf(byTestId(draw(ar, 'off'), 'licence-sync-value'))).toBe(ar.t('backup.off'));
    const whats = [textOf(byTestId(draw(ar, 'off'), 'licence-sync-what')), textOf(byTestId(draw(ar, 'synced'), 'licence-sync-what'))];
    expect([whats, whats[0] === whats[1]]).toEqual([[expect.stringMatching(ARABIC), expect.stringMatching(ARABIC)], false]);
    // Focused and remembered as the TVs' rows; none without the row.
    const focused: ItemBinding = { ...idle, state: 'focused' };
    expect(propsOf(byTestId(draw(en, 'synced', 0, focused), 'licence-sync')[0])['class']).toBe('z-row is-focused');
    expect(propsOf(byTestId(draw(en, 'synced', 0, { ...idle, state: 'memory' }), 'licence-sync')[0])['class']).toBe('z-row is-memory');
    expect(byTestId(TvsScreenView({ i18n: en, state: 'ready', seats: [SELF], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle, syncItem: idle }), 'licence-sync')).toHaveLength(0);
  });
});
