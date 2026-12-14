import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import type { LicenceLinkFailure, LicenceLinkProgress, LicenceLinkResult, LicenceResult, LicenceSeat, LicenceSeatsResult } from '@lablo/data/client';
import { PAIR_POLL_MS } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { PairStatus } from '@lablo/protocol';
import { pairCode } from '@lablo/protocol/pairing';
import type { ItemBinding } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appI18n } from '../../i18n';
import { EN_LICENCE } from '../../i18n/en-licence';
import type { LicenceCreate, LicenceView } from '../licence-schedule';
import type { AddTvCover, AddTvNotice, AddTvPhase } from './add-tv';
import { ADD_TV_FIELD, LICENCE_ADD_TV_SCREEN, LINK_CODE_LENGTH, addTvActions, addedCover, createAddTv, doneNotice, linkCodeProblem, readLinkCode, sendNotice } from './add-tv';
import { ADD_TV_COVERS, ADD_TV_NOTICES, AddTvScreenView, addTvProblemText } from './AddTvScreen';
import type { HouseholdHost } from './household';
import { LICENCE_SCREEN, createLicencePage } from './licence-page';
import { LICENCE_TVS_SCREEN, tvsActions } from './seats';
import { TvsScreenView } from './SeatsScreens';

// RELAY step 73b2b2: Your TVs › "Add a TV", licence.js's screen that sends the kept Lablo code to a
// new TV's link code (the licence worker's `link`) and waits for the new TV's status (`linkProgress`).

const T0 = Date.UTC(2027, 0, 12, 9, 0, 0);
const DAY = 86_400_000;
const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
/** An Arabic letter (U+0600 to U+06FF); a Latin one. */
const ARABIC = new RegExp('[' + String.fromCharCode(0x600) + '-' + String.fromCharCode(0x6ff) + ']');
const LATIN = /[A-Za-z]/;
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

interface Held<T> {
  readonly args: unknown[];
  resolve(value: T): void;
  reject(error: unknown): void;
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

interface Timer {
  readonly run: () => void;
  readonly ms: number;
  cleared: boolean;
}

/** A list zone's count on the top screen. */
const countOf = (nav: { top: { zone(id: string): unknown } }, id: string): number => (nav.top.zone(id) as { count: number }).count;
/** The top screen's focus as `screen/zone/index`. */
const focusOf = (nav: { top: { id: string; active: string; position(zone: string): { index: number } } }): string => `${nav.top.id}/${nav.top.active}/${nav.top.position(nav.top.active).index}`;

function setup() {
  const nav = createNavigator({
    root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  nav.push({ id: 'licence-tvs', zones: [{ kind: 'list', id: 'rows', axis: 'vertical', count: 2 }] });
  const links: Held<LicenceLinkResult>[] = [];
  const progress: Held<LicenceLinkProgress>[] = [];
  const timers: Timer[] = [];
  const edits: string[] = [];
  const listeners: Array<(event: LifecycleEvent) => void> = [];
  let added = 0;
  const covers: Held<AddTvCover | null>[] = [];
  const pending = <T,>(list: Held<T>[], args: unknown[]): Promise<T> => new Promise<T>((resolve, reject) => list.push({ args, resolve, reject }));
  const add = createAddTv({
    nav,
    host: { link: (code) => pending(links, [code]), linkProgress: (code) => pending(progress, [code]) },
    editor: {
      open: (id: string) => {
        edits.push(id);
        return true;
      },
    },
    lifecycle: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
    timers: {
      set: (run, ms) => {
        const timer: Timer = { run, ms, cleared: false };
        timers.push(timer);
        return timer;
      },
      clear: (handle) => {
        (handle as Timer).cleared = true;
      },
    },
    added: () => {
      added += 1;
      return pending(covers, []);
    },
  });
  /** The timers set and not cleared nor run. */
  const live = (): Timer[] => timers.filter((t) => !t.cleared);
  /** Runs the one live timer. */
  const tick = (): void => {
    const now = live();
    expect(now).toHaveLength(1);
    now[0]!.cleared = true;
    now[0]!.run();
  };
  const emit = (event: LifecycleEvent): void => {
    for (const listener of listeners.slice()) listener(event);
  };
  /** Types `value` and presses "Send". */
  const send = (value: string): void => {
    add.setText(value);
    nav.top.focus('actions', 0);
    nav.handle('OK');
  };
  /** Sends a code that the worker sends: the screen waits, a poll set. */
  const waiting = async (value = 'abcd-efgh'): Promise<void> => {
    send(value);
    links[links.length - 1]!.resolve({ ok: true });
    await flush();
    expect(add.phase.value).toBe('waiting');
  };
  return { nav, add, links, progress, timers, live, tick, edits, listeners, emit, send, waiting, added: () => added, covers };
}

describe('"Add a TV": the code and its readings', () => {
  it('keeps the screen’s id, the field’s and the code’s length by value', () => {
    expect([LICENCE_ADD_TV_SCREEN, ADD_TV_FIELD, LINK_CODE_LENGTH]).toEqual(['licence-add-tv', 'licence-add-tv-code', 8]);
  });

  it('reads a typed code as the phone does: separators dropped, upper case, I and L as 1, O as 0', () => {
    expect(readLinkCode('abcd-efgh')).toBe('ABCDEFGH');
    expect(readLinkCode(' ABCD  EFGH ')).toBe('ABCDEFGH');
    expect(readLinkCode('ilo0 1234')).toBe('11001234');
    expect(readLinkCode('Lo9z-xyw2')).toBe('109ZXYW2');
    for (const text of ['', 'ABCDEFG', 'ABCDEFGHJ', 'ABCU1234', 'ABC$1234', 'ABCD_EFG', 'ÀBCDEFGH']) expect(readLinkCode(text), text).toBeNull();
  });

  it('reads exactly the codes the protocol’s `pairCode` takes, after the phone’s reading', () => {
    const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$-';
    let seed = 7;
    for (let n = 0; n < 400; n += 1) {
      let text = '';
      const length = 6 + (n % 5);
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        text += alphabet.charAt((seed >>> 16) % alphabet.length);
      }
      const read = readLinkCode(text);
      const phone = text.replace(/-/g, '').toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
      expect(read, text).toBe(pairCode.safeParse(phone).success ? phone : null);
    }
  });

  it('says why typed text can’t be a code: nothing, a length, or a character no code has', () => {
    expect(linkCodeProblem('')).toBe('required');
    expect(linkCodeProblem(' - ')).toBe('required');
    expect(linkCodeProblem('ABC')).toBe('length');
    expect(linkCodeProblem('ABCD EFGH J')).toBe('length');
    expect(linkCodeProblem('ABCU 1234')).toBe('invalid');
    expect(linkCodeProblem('ABC$1234')).toBe('invalid');
    expect(linkCodeProblem('abcd-efgh')).toBeNull();
  });

  it('words a send’s failure: no such code, a code used, too many tries, the rest', () => {
    const cases: Array<[LicenceLinkFailure, AddTvNotice]> = [
      ['unknown', 'unknown'],
      ['used', 'new-code'],
      ['rate', 'rate'],
      ['refused', 'failed'],
      ['network', 'failed'],
      ['timeout', 'failed'],
      ['status', 'failed'],
      ['too-large', 'failed'],
    ];
    for (const [failure, notice] of cases) expect(sendNotice(failure), failure).toBe(notice);
  });

  it('words the new TV’s status: joined, full, on another code, anything else', () => {
    const cases: Array<[PairStatus, AddTvNotice | null]> = [
      ['joined', null],
      ['full', 'full'],
      ['elsewhere', 'elsewhere'],
      ['join_failed', 'join-failed'],
      ['unknown_code', 'join-failed'],
      ['ok', 'join-failed'],
    ];
    for (const [status, notice] of cases) expect(doneNotice(status), status).toBe(notice);
  });

  it('has "Send" then "Close" while typing (T11), "Close" while sending or waiting, "Done" once added', () => {
    const cases: Array<[AddTvPhase, string[]]> = [
      ['typing', ['send', 'close']],
      ['sending', ['close']],
      ['waiting', ['close']],
      ['added', ['done']],
    ];
    for (const [phase, actions] of cases) expect(addTvActions(phase), phase).toEqual(actions);
  });
});

describe('"Add a TV": sending and waiting', () => {
  it('opens on the field; OK there opens the editor; the text drawn in upper case, in groups of four', () => {
    const t = setup();
    t.add.open();
    expect(focusOf(t.nav)).toBe('licence-add-tv/field/0');
    expect([countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual([1, 2]);
    t.nav.handle('OK');
    expect(t.edits).toEqual([ADD_TV_FIELD]);
    t.add.setText('abcd-efgh');
    expect(t.add.text.value).toBe('ABCD EFGH');
    expect(t.add.phase.value).toBe('typing');
  });

  it('"Close" beside "Send" leaves as Back does: no poll, no listener, nothing sent (T11)', async () => {
    const t = setup();
    t.add.open();
    // A wait that ended puts the field back with both buttons.
    await t.waiting();
    t.tick();
    t.progress[0]!.resolve({ state: 'ended' });
    await flush();
    expect([t.add.phase.value, t.add.notice.value, countOf(t.nav, 'actions')]).toEqual(['typing', 'new-code', 2]);
    t.nav.top.focus('actions', 1);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.live().length, t.listeners.length, t.links.length]).toEqual(['licence-tvs', 0, 0, 1]);
    t.emit('visible');
    expect([t.live().length, t.progress.length]).toEqual([0, 1]);
  });

  it('lands on "Send", not "Close", when the field\'s editor ends (Done moves Down) (T11)', () => {
    const t = setup();
    t.add.open();
    t.nav.top.focus('actions', 1);
    t.nav.handle('UP');
    t.nav.handle('OK');
    expect(t.edits).toEqual([ADD_TV_FIELD]);
    t.nav.handle('DOWN');
    expect(focusOf(t.nav)).toBe('licence-add-tv/actions/0');
  });

  it('checks the field first: nothing typed, a length, not a code; nothing sent, the focus back on the field', () => {
    const t = setup();
    t.add.open();
    for (const [typed, problem] of [
      ['', 'required'],
      ['abc', 'length'],
      ['abcu-1234', 'invalid'],
    ] as const) {
      t.send(typed);
      expect([t.add.problem.value, focusOf(t.nav)], typed).toEqual([problem, 'licence-add-tv/field/0']);
    }
    expect(t.links).toHaveLength(0);
    // A change of the field clears its problem.
    t.add.setText('abcd');
    expect(t.add.problem.value).toBeNull();
  });

  it('sends the code read (I, L and O as digits); "Close" while sending; then waits, polling every PAIR_POLL_MS', async () => {
    const t = setup();
    t.add.open();
    t.send('abcd-iLo9');
    expect(t.links.map((l) => l.args)).toEqual([['ABCD1109']]);
    expect([t.add.phase.value, focusOf(t.nav), countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual(['sending', 'licence-add-tv/actions/0', 0, 1]);
    t.links[0]!.resolve({ ok: true });
    await flush();
    expect([t.add.phase.value, t.add.received.value, t.add.trouble.value]).toEqual(['waiting', false, false]);
    expect(t.live().map((timer) => timer.ms)).toEqual([PAIR_POLL_MS]);
    t.tick();
    expect(t.progress.map((p) => p.args)).toEqual([['ABCD1109']]);
    // One poll at a time: none set while it runs.
    expect(t.live()).toHaveLength(0);
    t.progress[0]!.resolve({ state: 'sent' });
    await flush();
    expect([t.add.received.value, t.live().map((timer) => timer.ms)]).toEqual([false, [PAIR_POLL_MS]]);
    t.tick();
    t.progress[1]!.resolve({ state: 'received' });
    await flush();
    expect(t.add.received.value).toBe(true);
    // A poll that couldn't read: "still trying" (what was received stays), and the poll goes on.
    t.tick();
    t.progress[2]!.resolve({ state: 'failed', failure: 'network' });
    await flush();
    expect([t.add.trouble.value, t.add.received.value, t.add.phase.value]).toEqual([true, true, 'waiting']);
    t.tick();
    t.progress[3]!.resolve({ state: 'open' });
    await flush();
    expect([t.add.trouble.value, t.add.received.value]).toEqual([false, false]);
    // A worker that died: "still trying" too, and the poll goes on.
    t.tick();
    t.progress[4]!.reject(new Error('the worker died'));
    await flush();
    expect([t.add.trouble.value, t.add.phase.value]).toEqual([true, 'waiting']);
    expect(t.live().map((timer) => timer.ms)).toEqual([PAIR_POLL_MS]);
    expect(t.added()).toBe(0);
  });

  it('the new TV joined: "TV added", `added()` once, no more polls; "Done" goes back', async () => {
    const t = setup();
    t.add.open();
    await t.waiting();
    t.tick();
    t.progress[0]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    expect([t.add.phase.value, t.add.notice.value, focusOf(t.nav), countOf(t.nav, 'field'), countOf(t.nav, 'actions')]).toEqual(['added', null, 'licence-add-tv/actions/0', 0, 1]);
    expect(t.added()).toBe(1);
    expect(t.live()).toHaveLength(0);
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe('licence-tvs');
    expect(t.added()).toBe(1);
  });

  it('"TV added" takes what covers the new TV from `added()`’s answer (step 96m3, T7); dropped once the screen left, cleared on the next opening', async () => {
    const t = setup();
    t.add.open();
    await t.waiting();
    t.tick();
    t.progress[0]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    expect([t.add.phase.value, t.add.cover.value]).toEqual(['added', null]);
    t.covers[0]!.resolve('upgrade');
    await flush();
    expect(t.add.cover.value).toBe('upgrade');
    // Opened again: no cover until the next add answers.
    t.nav.handle('OK');
    t.add.open();
    expect(t.add.cover.value).toBeNull();
    await t.waiting();
    t.tick();
    t.progress[1]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    // "Done" before the list answers: its answer is dropped.
    t.nav.handle('OK');
    t.covers[1]!.resolve('home');
    await flush();
    expect(t.add.cover.value).toBeNull();
    // A list that fails to answer keeps the plain line.
    t.add.open();
    await t.waiting();
    t.tick();
    t.progress[2]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    t.covers[2]!.reject(new Error('gone'));
    await flush();
    expect([t.add.phase.value, t.add.cover.value]).toEqual(['added', null]);
  });

  it('says why a send didn’t work, the focus on the field (a new code is needed) or the button (try again)', async () => {
    const cases: Array<[LicenceLinkFailure | 'rejected', AddTvNotice, string]> = [
      ['unknown', 'unknown', 'field'],
      ['used', 'new-code', 'field'],
      ['rate', 'rate', 'actions'],
      ['network', 'failed', 'actions'],
      ['rejected', 'failed', 'actions'],
    ];
    for (const [failure, notice, zone] of cases) {
      const t = setup();
      t.add.open();
      t.send('abcd efgh');
      if (failure === 'rejected') t.links[0]!.reject(new Error('the worker died'));
      else t.links[0]!.resolve({ ok: false, failure });
      await flush();
      expect([t.add.phase.value, t.add.notice.value, focusOf(t.nav), countOf(t.nav, 'field')], failure).toEqual(['typing', notice, `licence-add-tv/${zone}/0`, 1]);
      // The typed code stays; no poll.
      expect([t.add.text.value, t.live().length, t.progress.length]).toEqual(['ABCD EFGH', 0, 0]);
      // A change of the field clears the notice.
      t.add.setText('ABCD EFG');
      expect(t.add.notice.value).toBeNull();
    }
  });

  it('says why the new TV didn’t join, or that the code ended; the focus on the field', async () => {
    const cases: Array<[LicenceLinkProgress, AddTvNotice]> = [
      [{ state: 'ended' }, 'new-code'],
      [{ state: 'done', status: 'full' }, 'full'],
      [{ state: 'done', status: 'elsewhere' }, 'elsewhere'],
      [{ state: 'done', status: 'join_failed' }, 'join-failed'],
      [{ state: 'done', status: 'unknown_code' }, 'join-failed'],
    ];
    for (const [answer, notice] of cases) {
      const t = setup();
      t.add.open();
      await t.waiting();
      t.tick();
      t.progress[0]!.resolve(answer);
      await flush();
      expect([t.add.phase.value, t.add.notice.value, focusOf(t.nav), t.live().length, t.added()], notice).toEqual(['typing', notice, 'licence-add-tv/field/0', 0, 0]);
    }
  });

  it('Back while sending or waiting leaves: the answer and the polls stop there', async () => {
    const t = setup();
    t.add.open();
    t.send('abcd efgh');
    t.nav.handle('BACK');
    expect(t.nav.top.id).toBe('licence-tvs');
    t.links[0]!.resolve({ ok: true });
    await flush();
    expect([t.add.phase.value, t.live().length, t.progress.length]).toEqual(['sending', 0, 0]);
    t.add.open();
    t.send('abcd efgh');
    t.nav.handle('BACK');
    t.links[1]!.reject(new Error('the worker died'));
    await flush();
    expect([t.add.phase.value, t.add.notice.value]).toEqual(['sending', null]);

    t.add.open();
    await t.waiting();
    // "Close" (the one button while waiting).
    t.nav.handle('OK');
    expect(t.nav.top.id).toBe('licence-tvs');
    expect(t.live()).toHaveLength(0);

    t.add.open();
    await t.waiting();
    t.tick();
    t.nav.handle('BACK');
    t.progress[0]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    // Dropped: no "TV added", no reload.
    expect([t.add.phase.value, t.added(), t.live().length]).toEqual(['waiting', 0, 0]);
    t.add.open();
    await t.waiting();
    t.tick();
    t.nav.handle('BACK');
    t.progress[1]!.reject(new Error('the worker died'));
    await flush();
    expect([t.add.trouble.value, t.live().length]).toEqual([false, 0]);
  });

  it('starts each send clean: no notice, nothing received, no trouble; an opening after one that waited starts typing', async () => {
    const t = setup();
    t.add.open();
    t.send('abcd efgh');
    t.links[0]!.resolve({ ok: false, failure: 'rate' });
    await flush();
    expect([t.add.notice.value, focusOf(t.nav)]).toEqual(['rate', 'licence-add-tv/actions/0']);
    // "Send" again, the field as it was.
    t.nav.handle('OK');
    expect([t.add.phase.value, t.add.notice.value, t.links.length]).toEqual(['sending', null, 2]);
    t.links[1]!.resolve({ ok: true });
    await flush();
    t.tick();
    t.progress[0]!.resolve({ state: 'received' });
    await flush();
    t.tick();
    t.progress[1]!.resolve({ state: 'failed', failure: 'timeout' });
    await flush();
    expect([t.add.received.value, t.add.trouble.value]).toEqual([true, true]);
    t.tick();
    t.progress[2]!.resolve({ state: 'done', status: 'join_failed' });
    await flush();
    expect([t.add.phase.value, t.add.notice.value]).toEqual(['typing', 'join-failed']);
    expect([t.add.received.value, t.add.trouble.value]).toEqual([true, true]);
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect([t.add.phase.value, t.add.notice.value, t.add.received.value, t.add.trouble.value]).toEqual(['sending', null, false, false]);
    t.links[2]!.resolve({ ok: true });
    await flush();
    t.tick();
    t.progress[3]!.resolve({ state: 'received' });
    await flush();
    t.tick();
    t.progress[4]!.resolve({ state: 'failed', failure: 'timeout' });
    await flush();
    // Left while waiting, the new TV's code read and the server out of reach: the next opening starts typing.
    t.nav.handle('BACK');
    t.add.open();
    expect([t.add.phase.value, t.add.received.value, t.add.trouble.value, focusOf(t.nav)]).toEqual(['typing', false, false, 'licence-add-tv/field/0']);
  });

  it('opens again empty: no text, problem or notice; a send from before it is dropped', async () => {
    const t = setup();
    t.add.open();
    t.send('abc');
    t.send('abcd efgh');
    t.links[0]!.resolve({ ok: false, failure: 'unknown' });
    await flush();
    expect(t.add.notice.value).toBe('unknown');
    t.nav.handle('BACK');
    t.add.open();
    expect([t.add.text.value, t.add.problem.value, t.add.notice.value, t.add.phase.value]).toEqual(['', null, null, 'typing']);
    t.send('abcd efgh');
    // A second opening over the first, while it sends: the first's answer is dropped.
    t.add.open();
    t.links[1]!.resolve({ ok: true });
    await flush();
    expect([t.add.phase.value, t.live().length]).toEqual(['typing', 0]);
  });

  it('stops polling while the app is hidden, and asks at once when it shows', async () => {
    const t = setup();
    t.add.open();
    await t.waiting();
    t.emit('hidden');
    expect(t.live()).toHaveLength(0);
    t.emit('visible');
    expect(t.progress).toHaveLength(1);
    // Shown again while that poll runs: no second one.
    t.emit('hidden');
    t.emit('visible');
    expect(t.progress).toHaveLength(1);
    // Hidden while it runs: its answer sets no timer until shown.
    t.emit('hidden');
    t.progress[0]!.resolve({ state: 'sent' });
    await flush();
    expect(t.live()).toHaveLength(0);
    t.emit('visible');
    expect(t.progress).toHaveLength(2);
    t.progress[1]!.resolve({ state: 'sent' });
    await flush();
    expect(t.live().map((timer) => timer.ms)).toEqual([PAIR_POLL_MS]);
    // Shown while a timer waits (a second "visible"): nothing more until it runs.
    t.emit('visible');
    expect([t.progress.length, t.live().length]).toEqual([2, 1]);
  });

  it('shown while not waiting asks nothing; the screen closed stops listening', async () => {
    const t = setup();
    t.add.open();
    t.emit('hidden');
    t.emit('visible');
    expect(t.progress).toHaveLength(0);
    expect(t.listeners).toHaveLength(1);
    t.nav.handle('BACK');
    expect(t.listeners).toHaveLength(0);
  });
});

describe('"Add a TV" as drawn', () => {
  const draw = (fields: Partial<Parameters<typeof AddTvScreenView>[0]> = {}) =>
    AddTvScreenView({ i18n: en, phase: 'typing', text: '', problem: null, notice: null, received: false, trouble: false, field: idle, button: () => idle, edit: editing, onValue: () => undefined, ...fields });

  it('draws the field left to right, its words, a problem and a notice, and "Add TV"', () => {
    const tree = draw({ text: 'ABCD EFGH', notice: 'unknown' });
    expect(textOf(byTestId(tree, 'licence-add-tv-title'))).toBe('Add a TV');
    expect(textOf(byTestId(tree, 'licence-add-tv-body'))).toBe(en.t('licence.addTvBody'));
    const field = byTestId(tree, 'licence-add-tv-field')[0];
    expect([propsOf(field)['id'], propsOf(field)['dir'], propsOf(field)['label'], propsOf(field)['value']]).toEqual([ADD_TV_FIELD, 'ltr', 'Link code on the new TV', 'ABCD EFGH']);
    const notice = byTestId(tree, 'licence-add-tv-notice')[0];
    expect([propsOf(notice)['role'], textOf(notice)]).toEqual(['alert', en.t('licence.addTvUnknown')]);
    expect(buttonsOf(tree)).toEqual([
      // Step 96l3 (T12): the button says what it does.
      ['licence-add-tv-send', 'Add TV'],
      ['licence-add-tv-close', 'Close'],
    ]);
    expect(propsOf(byTestId(tree, 'licence-add-tv')[0])['data-notice']).toBe('unknown');
    expect(propsOf(byTestId(draw({ problem: 'length' }), 'licence-add-tv-field')[0])['error']).toBe('The link code has 8 letters and digits. Check that none is missing or extra.');
    expect(byTestId(draw(), 'licence-add-tv-notice')).toHaveLength(0);
  });

  it('draws sending and waiting with a spinner and "Close": the new TV has it, or "still trying"', () => {
    const line = (fields: Partial<Parameters<typeof AddTvScreenView>[0]>) => textOf(byTestId(draw(fields), 'licence-add-tv-state'));
    expect(line({ phase: 'sending' })).toBe('Sending your Lablo code…');
    expect(line({ phase: 'waiting' })).toBe('Waiting for the new TV…');
    expect(line({ phase: 'waiting', received: true })).toBe(en.t('licence.addTvReceived'));
    expect(line({ phase: 'waiting', received: true, trouble: true })).toBe(en.t('pair.trouble'));
    const tree = draw({ phase: 'waiting', received: true });
    expect(propsOf(byTestId(tree, 'licence-add-tv')[0])['data-progress']).toBe('received');
    expect(propsOf(byTestId(draw({ phase: 'waiting', trouble: true }), 'licence-add-tv')[0])['data-progress']).toBe('trouble');
    expect(propsOf(byTestId(draw({ phase: 'waiting' }), 'licence-add-tv')[0])['data-progress']).toBe('waiting');
    expect(buttonsOf(tree)).toEqual([['licence-add-tv-close', 'Close']]);
    expect(byTestId(tree, 'licence-add-tv-field')).toHaveLength(0);
    expect(walk(tree).some((v) => propsOf(v)['size'] === 'm')).toBe(true);
  });

  it('draws "TV added" with "Done"', () => {
    const tree = draw({ phase: 'added' });
    expect(textOf(byTestId(tree, 'licence-add-tv-title'))).toBe('TV added');
    expect(textOf(byTestId(tree, 'licence-add-tv-state'))).toBe('The new TV is on your Lablo code now.');
    expect(buttonsOf(tree)).toEqual([['licence-add-tv-done', 'Done']]);
    expect(walk(tree).some((v) => propsOf(v)['size'] === 'm')).toBe(false);
  });

  it('says what covers the new TV once known (step 96m3, T7): the Home, a One, or the upgrade; in Arabic too', () => {
    const line = (cover: AddTvCover | null, i18n = en) => textOf(byTestId(AddTvScreenView({ i18n, phase: 'added', text: '', problem: null, notice: null, received: false, trouble: false, cover, field: idle, button: () => idle, edit: editing, onValue: () => undefined }), 'licence-add-tv-state'));
    expect(line('home')).toBe('Your Home licence covers it.');
    expect(line('one')).toBe('A One licence on your Lablo code covers it.');
    expect(line('upgrade')).toBe('Your One licence still covers one TV. Upgrade to Home to watch on the new TV too.');
    expect(line(null)).toBe('The new TV is on your Lablo code now.');
    // Only "TV added" says it.
    expect(textOf(byTestId(draw({ phase: 'waiting', cover: 'home' }), 'licence-add-tv-state'))).toBe('Waiting for the new TV…');
    const arabic = (['home', 'one', 'upgrade'] as const).map((cover) => line(cover, ar));
    expect(new Set(arabic).size).toBe(3);
    for (const text of arabic) expect([text, ARABIC.test(text), LATIN.test(text)]).toEqual([text, true, false]);
    expect(Object.keys(ADD_TV_COVERS).sort()).toEqual(['home', 'one', 'upgrade']);
  });

  it('words every problem and notice in both languages, the Arabic with no Latin letter', () => {
    for (const i18n of [en, ar]) {
      const words = [
        ...(['required', 'length', 'invalid'] as const).map((p) => addTvProblemText(i18n.t, p)!),
        ...Object.values(ADD_TV_NOTICES).map((key) => i18n.t(key)),
        i18n.t('licence.addTv'),
        i18n.t('licence.addTvBody'),
        i18n.t('licence.addTvWaiting'),
        i18n.t('licence.addTvReceived'),
        i18n.t('licence.addTvField'),
        i18n.t('licence.linkStep1', { n: 1 }),
        i18n.t('licence.newLinkCode'),
      ];
      expect(new Set(words).size).toBe(words.length);
      for (const text of words) {
        expect(text).not.toMatch(/\{|\}/);
        if (i18n === ar) {
          expect(text).toMatch(ARABIC);
          expect(text).not.toMatch(LATIN);
        }
      }
    }
    expect(addTvProblemText(en.t, null)).toBeNull();
    expect(Object.keys(ADD_TV_NOTICES).sort()).toEqual(['elsewhere', 'failed', 'full', 'join-failed', 'new-code', 'rate', 'unknown']);
  });

  it('names the new TV’s 8-character code "link code" in every English "Add a TV" word (step 96l2, T6)', () => {
    // "Lablo code" is the 26-character code alone: no word here says a bare "code" ("that code"
    // points back to a "Lablo code" in its own sentence).
    const words = Object.entries(EN_LICENCE).filter(([key]) => key.startsWith('licence.addTv'));
    expect(words.length).toBeGreaterThan(15);
    for (const [key, text] of words) {
      const codes = text.match(/(\S+ )?codes?\b/gi) ?? [];
      for (const code of codes) expect([key, code.replace(/s$/, '')]).toEqual([key, expect.stringMatching(/^(link|Lablo|that) code$/i)]);
    }
    const link = ['licence.addTvBody', 'licence.addTvField', 'licence.addTvRequired', 'licence.addTvLength', 'licence.addTvInvalid', 'licence.addTvUnknown', 'licence.addTvNewCode', 'licence.addTvJoinFailed'] as const;
    for (const key of link) expect([key, EN_LICENCE[key]]).toEqual([key, expect.stringMatching(/link code/i)]);
    expect(en.t('licence.addTvFailed')).toMatch(/Lablo code/);
  });

  it('draws Your TVs with "Add a TV" before "Close" when it adds', () => {
    const tree = TvsScreenView({ i18n: en, state: 'ready', seats: [], removing: null, remove: 'asking', row: () => idle, button: () => idle, dialogButton: () => idle, adds: true });
    expect(buttonsOf(tree)).toEqual([
      ['licence-tvs-add', 'Add a TV'],
      ['licence-tvs-close', 'Close'],
    ]);
    expect(tvsActions('failed', true)).toEqual(['retry', 'add', 'close']);
    expect(tvsActions('loading', true)).toEqual(['add', 'close']);
    expect(tvsActions('ready')).toEqual(['close']);
  });
});

describe('Your TVs › "Add a TV"', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const SELF: LicenceSeat = { seat: 'AQEBAQEBAQEBAQEBAQEBAQ', label: 'LG OLED55A1PVA', addedAt: T0 - 2 * DAY, seenAt: T0, self: true , covered: false };

  function page(options: { pin?: boolean; links?: boolean } = {}) {
    const nav = createNavigator({
      root: { id: 'live', zones: [{ kind: 'list', id: 'channels', axis: 'vertical', count: 3 }] },
      rootBack: 'exit-dialog',
      exit: () => undefined,
      exitDialog: () => undefined,
    });
    const shown = signal<LicenceView | null>({ state: 'trial', ends: T0 + 40 * DAY, reason: null, seats: 2, household: true, ahead: 0 });
    const runs: Array<LicenceCreate | undefined> = [];
    const lists: Held<LicenceSeatsResult>[] = [];
    const links: Held<LicenceLinkResult>[] = [];
    const progress: Held<LicenceLinkProgress>[] = [];
    const asked: Array<() => void> = [];
    const pending = <T,>(list: Held<T>[], args: unknown[]): Promise<T> => new Promise<T>((resolve, reject) => list.push({ args, resolve, reject }));
    const host: HouseholdHost = {
      code: () => Promise.resolve(null),
      info: () => Promise.resolve({ platform: 'webos', model: 'OLED55A1PVA' }),
      hasPin: () => Promise.resolve(options.pin === true),
      ask: (done) => {
        asked.push(done);
      },
      seats: (code) => pending(lists, [code]),
      remove: () => Promise.reject(new Error('not here')),
      ...(options.links === false ? {} : { link: (code: string) => pending(links, [code]), linkProgress: (code: string) => pending(progress, [code]) }),
    };
    const licence = {
      view: shown,
      checkNow: (create?: LicenceCreate) => {
        runs.push(create);
        return Promise.resolve<LicenceResult | null>(null);
      },
    };
    const made = createLicencePage({ nav, licence, household: host, editor: { open: () => true } });
    made.open();
    return { nav, made, runs, lists, links, progress, asked, shown };
  }

  it('offers "Add a TV" before "Close" on the kept code’s list; not on a typed code’s, nor without a host that links', async () => {
    const t = page();
    const tvs = t.made.seats!.tvs;
    // (The kept code's list opens once `hasPin` answers, step 78y1.)
    tvs.open(null);
    await flush();
    expect([tvs.adds.value, countOf(t.nav, 'actions')]).toEqual([true, 2]);
    t.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await flush();
    expect(countOf(t.nav, 'actions')).toBe(2);
    t.nav.handle('BACK');
    tvs.open('7ABCDEFGHJKMNPQRSTVWXYZ012');
    expect([tvs.adds.value, countOf(t.nav, 'actions')]).toEqual([false, 1]);
    t.lists[1]!.resolve({ ok: false, failure: 'network' });
    await flush();
    expect(countOf(t.nav, 'actions')).toBe(2);

    const none = page({ links: false });
    expect(none.made.seats!.add).toBeNull();
    none.made.seats!.tvs.open(null);
    await flush();
    expect([none.made.seats!.tvs.adds.value, countOf(none.nav, 'actions')]).toEqual([false, 1]);
  });

  it('opens the screen at once, with no PIN set and with one (step 78y1: the list it sits on came after the PIN)', async () => {
    const t = page();
    t.made.seats!.tvs.open(null);
    await flush();
    t.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await flush();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    expect([t.nav.top.id, t.asked.length]).toEqual([LICENCE_ADD_TV_SCREEN, 0]);

    const p = page({ pin: true });
    p.made.seats!.tvs.open(null);
    await flush();
    expect([p.nav.top.id, p.asked.length]).toEqual([LICENCE_SCREEN, 1]);
    p.asked[0]!();
    expect(p.nav.top.id).toBe(LICENCE_TVS_SCREEN);
    p.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await flush();
    p.nav.top.focus('actions', 0);
    p.nav.handle('OK');
    expect([p.nav.top.id, p.asked.length]).toEqual([LICENCE_ADD_TV_SCREEN, 1]);
  });

  /** Opens Your TVs on `[SELF]`, adds a TV and lets the new TV join. */
  async function addOne(t: ReturnType<typeof page>) {
    t.made.seats!.tvs.open(null);
    await flush();
    t.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await flush();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await flush();
    const add = t.made.seats!.add!;
    add.setText('abcd efgh');
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    t.links[0]!.resolve({ ok: true });
    await flush();
    vi.advanceTimersByTime(PAIR_POLL_MS);
    t.progress[0]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    return add;
  }

  it('"TV added" says what covers the new TV once the list answers (step 96m3, T7): its seat’s `covered` and the code’s holding', async () => {
    vi.useFakeTimers();
    const NEW: LicenceSeat = { seat: 'AgICAgICAgICAgICAgICAg', label: 'Samsung QE55', addedAt: T0, seenAt: T0, self: false, covered: false };
    const cases: Array<[LicenceView['code'], boolean, AddTvCover | null]> = [
      [{ kind: 'one', ones: 1 }, false, 'upgrade'],
      [{ kind: 'one', ones: 2 }, true, 'one'],
      [{ kind: 'home' }, true, 'home'],
      [undefined, false, null],
    ];
    for (const [code, covered, cover] of cases) {
      const t = page();
      t.shown.value = { ...t.shown.peek()!, code };
      const add = await addOne(t);
      expect([add.phase.value, add.cover.value]).toEqual(['added', null]);
      t.lists[1]!.resolve({ ok: true, seats: [SELF, { ...NEW, covered }] });
      await flush();
      expect([JSON.stringify(code), add.cover.value]).toEqual([JSON.stringify(code), cover]);
    }
    // A reload that fails: the plain line.
    const failed = page();
    failed.shown.value = { ...failed.shown.peek()!, code: { kind: 'one', ones: 1 } };
    const add = await addOne(failed);
    failed.lists[1]!.resolve({ ok: false, failure: 'network' });
    await flush();
    expect([add.phase.value, add.cover.value]).toEqual(['added', null]);
  });

  it('a TV added: the list loads again and the licence runs (the page’s count)', async () => {
    vi.useFakeTimers();
    const t = page();
    t.made.seats!.tvs.open(null);
    await flush();
    t.lists[0]!.resolve({ ok: true, seats: [SELF] });
    await flush();
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    await flush();
    const add = t.made.seats!.add!;
    add.setText('abcd efgh');
    t.nav.top.focus('actions', 0);
    t.nav.handle('OK');
    t.links[0]!.resolve({ ok: true });
    await flush();
    vi.advanceTimersByTime(PAIR_POLL_MS);
    expect(t.progress).toHaveLength(1);
    t.progress[0]!.resolve({ state: 'done', status: 'joined' });
    await flush();
    expect(add.phase.value).toBe('added');
    expect([t.lists.length, t.lists[1]!.args, t.runs]).toEqual([2, [null], [undefined]]);
    expect(t.made.seats!.tvs.state.value).toBe('loading');
  });
});

describe('what covers the TV just added (`addedCover`, step 96m3, T7)', () => {
  const seat = (id: string, covered: boolean, self = false): LicenceSeat => ({ seat: id, label: null, addedAt: T0, seenAt: T0, self, covered });
  const BEFORE = [seat('A', true, true), seat('B', true)];
  const ONE = { kind: 'one', ones: 1 } as const;

  it('reads the one new seat: covered on a Home or a One, the upgrade when a One’s code leaves it out', () => {
    expect(addedCover(BEFORE, { ok: true, seats: [...BEFORE, seat('C', true)] }, { kind: 'home' })).toBe('home');
    expect(addedCover(BEFORE, { ok: true, seats: [...BEFORE, seat('C', true)] }, { kind: 'one', ones: 2 })).toBe('one');
    expect(addedCover(BEFORE, { ok: true, seats: [seat('C', false), ...BEFORE] }, ONE)).toBe('upgrade');
    // Another seat's `covered` changes nothing: only the new one's counts.
    expect(addedCover(BEFORE, { ok: true, seats: [seat('A', false, true), seat('B', false), seat('C', true)] }, ONE)).toBe('one');
  });

  it('says nothing it can’t tell: no list before, a failed or late reload, no new seat or two, a pass, nothing known, a Home that leaves it out', () => {
    const after: LicenceSeatsResult = { ok: true, seats: [...BEFORE, seat('C', false)] };
    expect(addedCover(null, after, ONE)).toBeNull();
    expect(addedCover(BEFORE, null, ONE)).toBeNull();
    expect(addedCover(BEFORE, { ok: false, failure: 'network' }, ONE)).toBeNull();
    expect(addedCover(BEFORE, { ok: true, seats: BEFORE }, ONE)).toBeNull();
    expect(addedCover(BEFORE, { ok: true, seats: [...BEFORE, seat('C', false), seat('D', false)] }, ONE)).toBeNull();
    expect(addedCover(BEFORE, after, { kind: 'pass', until: T0 + DAY })).toBeNull();
    expect(addedCover(BEFORE, { ok: true, seats: [...BEFORE, seat('C', true)] }, { kind: 'pass', until: T0 + DAY })).toBeNull();
    expect(addedCover(BEFORE, after, undefined)).toBeNull();
    expect(addedCover(BEFORE, after, { kind: 'home' })).toBeNull();
  });
});
