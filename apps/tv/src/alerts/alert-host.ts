import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { Platform } from '@lablo/platform-api';
import type { FocusBinding, Navigator, ScreenSpec } from '@lablo/ui';
import { bindFocus, createNavigator, watchPointerMoves } from '@lablo/ui';
import type { AppI18n } from '../i18n';
import type { Timers } from '../live/live-state';

/**
 * The alert host (RELAY step 62a, architecture.md "Built in step 62a"): a card over any screen
 * and over the player, on its own root, for the features that must say something now (68b's
 * reminders, 69e's prayer alerts). It shows one alert at a time from a queue.
 *
 * - **The queue:** the one shown is the head: the highest `priority`, then the oldest. A higher
 *   one takes the screen at once; the one it covers goes back into the queue unanswered and shows
 *   again after it. An alert with the id of one queued takes its place (the old one ends as
 *   `replaced`).
 * - **Keys:** while an alert shows, the host takes every key on a capture listener on the window
 *   (as the gate does), so nothing under it hears one: the remote wiring, the player, the app's
 *   own keyboard (on the document, after the window). LEFT/RIGHT move between its buttons, OK
 *   answers the focused one (the first is focused), BACK the last one (the way out). The wheel is
 *   swallowed; the Magic Remote's pointer works on its buttons. Each key it takes is the viewer's
 *   (`activity`). When one first shows, the page's DOM focus is released (`release`).
 * - **An end:** once, with the answer: a button's id, `timeout` (its `until` passed, shown or
 *   waiting), `closed` (its feature's `close()`) or `replaced`. The host pauses and mutes
 *   nothing: a feature acts on the answer.
 * - **The gate first:** while `blocked` (the gate shows a view) no alert shows and the keys are
 *   the gate's; an alert on show goes back into the queue and shows again after.
 * - It shows nothing before `start()`: main.tsx starts it once its root is in the page.
 */

/** How urgent an alert is: the higher shows first. */
export const ALERT_PRIORITY = {
  /** Anything that can wait. */
  low: 0,
  /** A reminder (step 68b). */
  normal: 1,
  /** An alert that pauses or mutes (step 69e). */
  high: 2,
} as const;

/** The most buttons an alert has (they sit in one row). */
export const MAX_ACTIONS = 3;

/** The answers the host gives itself: no button may have these ids. */
export const RESERVED_ANSWERS: readonly string[] = ['timeout', 'closed', 'replaced'];

/** The alert's one zone: its buttons. */
export const ALERT_ZONE = 'buttons';

/** An alert's words in the UI's language. */
export interface AlertWords {
  readonly title: string;
  readonly message: string;
  /** A label per button, in the order of `actions`. */
  readonly labels: readonly string[];
}

export interface AlertSpec {
  /** One alert per id: a new one with this id takes the place of the one queued. */
  readonly id: string;
  /** `ALERT_PRIORITY` (default `normal`). */
  readonly priority?: number;
  /** The buttons' answers, in their order (one to `MAX_ACTIONS`): the first is focused, BACK answers the last. */
  readonly actions: readonly string[];
  /** Its words, asked at each paint in the language on screen (from the catalogs, with the feature's data as arguments). */
  readonly text: (i18n: AppI18n) => AlertWords;
  /** When it ends as `timeout`, shown or waiting (the wall clock, ms). */
  readonly until?: number;
}

/** A queued alert, as its feature holds it. */
export interface AlertHandle {
  /** The answer: a button's id, `timeout`, `closed` or `replaced`. */
  readonly answer: Promise<string>;
  /** Ends it as `closed` (nothing once it has an answer). */
  close(): void;
}

export interface AlertHostOptions {
  readonly platform: Pick<Platform, 'keyToIntent' | 'onPointer'>;
  /** Where keys, the wheel and pointer moves are heard: the window. */
  readonly target: EventTarget;
  /** The gate shows a view: no alert shows meanwhile. */
  readonly blocked: ReadonlySignal<boolean>;
  /** Default: `setTimeout`. */
  readonly timers?: Timers;
  /** The wall clock (ms): `until`. Default `Date.now`. */
  readonly clock?: () => number;
  /** A key the alert took (the viewer is there: the refresh pause, "Still watching?"'s count). */
  readonly activity?: () => void;
  /** An alert shows over the app: the page's DOM focus leaves any text field (default: the active element blurs). */
  readonly release?: () => void;
}

export interface AlertHost {
  /** The alert on show (`null`: none, the app has the keys). */
  readonly shown: ReadonlySignal<AlertSpec | null>;
  /** Every alert waiting, the next to show first (the one on show too). */
  readonly queued: ReadonlySignal<readonly AlertSpec[]>;
  /** The alert's own navigator and its focus (the root sets its direction). */
  readonly binding: FocusBinding;
  /** Queues an alert. Throws for one with no buttons, more than `MAX_ACTIONS`, a repeated id or a reserved one. */
  show(spec: AlertSpec): AlertHandle;
  /** Alerts may show from now. Only the first call counts. */
  start(): void;
  /** Ends every alert as `closed` and gives the keys back. */
  dispose(): void;
}

interface Entry {
  readonly spec: AlertSpec;
  readonly priority: number;
  /** Its place among equal priorities (kept by a replacement). */
  readonly seq: number;
  readonly resolve: (answer: string) => void;
}

const defaultTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const CAPTURE: AddEventListenerOptions = { capture: true };
const NONE: ScreenSpec = { id: 'none', zones: [{ kind: 'list', id: ALERT_ZONE, axis: 'horizontal', count: 1 }] };

/** Blurs the page's focused element (a text field being edited ends its edit on blur). */
function releaseFocus(): void {
  const active = typeof document === 'undefined' ? null : (document.activeElement as { blur?: () => void } | null);
  if (active !== null && typeof active.blur === 'function') active.blur();
}

/** Throws for an alert the host can't draw or answer. */
function check(spec: AlertSpec): void {
  const actions = spec.actions;
  if (actions.length < 1 || actions.length > MAX_ACTIONS) throw new Error(`An alert has one to ${MAX_ACTIONS} buttons: ${spec.id} has ${actions.length}`);
  for (let i = 0; i < actions.length; i++) {
    const id = actions[i]!;
    if (RESERVED_ANSWERS.indexOf(id) !== -1) throw new Error(`An alert's button can't answer "${id}": ${spec.id}`);
    if (actions.indexOf(id) !== i) throw new Error(`An alert's buttons answer differently: ${spec.id} repeats "${id}"`);
  }
}

/** Higher priority first, then the older. */
function before(a: Entry, b: Entry): number {
  return b.priority - a.priority || a.seq - b.seq;
}

export function createAlertHost(options: AlertHostOptions): AlertHost {
  const { platform, target } = options;
  const timers = options.timers ?? defaultTimers;
  const clock = options.clock ?? (() => Date.now());
  const started = signal(false);
  const entries = signal<readonly Entry[]>([]);
  let seq = 0;
  let disposed = false;

  const head = computed(() => (started.value && !options.blocked.value && entries.value.length > 0 ? entries.value[0]! : null));
  const shown = computed(() => head.value?.spec ?? null);
  const queued = computed(() => entries.value.map((entry) => entry.spec));

  let untilTimer: unknown = null;
  /** The one timer, for the earliest `until`; the alerts whose time has passed end first. */
  const arm = (): void => {
    if (untilTimer !== null) timers.clear(untilTimer);
    untilTimer = null;
    const now = clock();
    const list = entries.peek();
    const kept: Entry[] = [];
    const late: Entry[] = [];
    let next = Infinity;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]!;
      const until = entry.spec.until;
      if (until !== undefined && until <= now) late.push(entry);
      else {
        kept.push(entry);
        if (until !== undefined && until < next) next = until;
      }
    }
    if (late.length > 0) entries.value = kept;
    for (let i = 0; i < late.length; i++) late[i]!.resolve('timeout');
    if (next !== Infinity) untilTimer = timers.set(arm, next - now);
  };

  /** Ends `entry` with `answer` if it is still queued. */
  const end = (entry: Entry, answer: string): void => {
    const list = entries.peek();
    const at = list.indexOf(entry);
    if (at === -1) return;
    const rest = list.slice();
    rest.splice(at, 1);
    entries.value = rest;
    entry.resolve(answer);
    arm();
  };

  /** The shown alert's button `index` answers. */
  const act = (index: number): void => {
    const entry = head.peek();
    if (entry === null) return;
    const answer = entry.spec.actions[index];
    if (answer !== undefined) end(entry, answer);
  };

  const screenFor = (spec: AlertSpec): ScreenSpec => ({
    id: 'alert',
    zones: [{ kind: 'list', id: ALERT_ZONE, axis: 'horizontal', count: spec.actions.length }],
    // BACK answers the last button. The arrows across and OK go to the navigator; any other key
    // finds nothing to do in a one-row zone (UP/DOWN at its edge, no page for CH+/CH-).
    onIntent: (intent) => {
      if (intent !== 'BACK') return false;
      act(spec.actions.length - 1);
      return true;
    },
    onSelect: (focus) => act(focus.index),
  });

  // The root never shows: an alert's screen replaces it while one is up. BACK never reaches it.
  const nav: Navigator = createNavigator({ root: NONE, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  const binding = bindFocus(nav);

  const onKey = (event: Event): void => {
    // Nothing under the alert hears a key (immediate: not even a listener on the window itself).
    event.stopImmediatePropagation();
    const intent = platform.keyToIntent(event as KeyboardEvent);
    if (intent === null) return;
    event.preventDefault();
    options.activity?.();
    nav.handle(intent);
  };
  const onWheel = (event: Event): void => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };
  const wheelOptions: AddEventListenerOptions = { capture: true, passive: false };
  let disconnect: (() => void) | null = null;
  const connect = (): void => {
    target.addEventListener('keydown', onKey, CAPTURE);
    target.addEventListener('wheel', onWheel, wheelOptions);
    const stopMoves = watchPointerMoves(target, () => nav.pointer(true));
    const stopPointer = platform.onPointer((visible) => nav.pointer(visible));
    disconnect = () => {
      target.removeEventListener('keydown', onKey, CAPTURE);
      target.removeEventListener('wheel', onWheel, wheelOptions);
      stopMoves();
      stopPointer();
    };
  };

  let current: Entry | null = null;
  const follow = (next: Entry | null): void => {
    if (next === current) return;
    if (current === null) {
      connect();
      (options.release ?? releaseFocus)();
    }
    if (next === null) {
      disconnect?.();
      disconnect = null;
    }
    // A new screen for each alert: its first button focused.
    nav.reset(next === null ? NONE : screenFor(next.spec));
    current = next;
  };
  const unsubscribe = head.subscribe(follow);

  return {
    shown,
    queued,
    binding,
    show(spec) {
      check(spec);
      let resolve: (answer: string) => void = () => undefined;
      const answer = new Promise<string>((done) => {
        resolve = done;
      });
      if (disposed) {
        resolve('closed');
        return { answer, close: () => undefined };
      }
      // Its time has passed: it never shows, nor takes the place of one with its id.
      if (spec.until !== undefined && spec.until <= clock()) {
        resolve('timeout');
        return { answer, close: () => undefined };
      }
      const list = entries.peek().slice();
      let old: Entry | null = null;
      for (let i = 0; i < list.length; i++) {
        if (list[i]!.spec.id === spec.id) {
          old = list[i]!;
          list.splice(i, 1);
          break;
        }
      }
      const entry: Entry = { spec, priority: spec.priority ?? ALERT_PRIORITY.normal, seq: old === null ? ++seq : old.seq, resolve };
      list.push(entry);
      list.sort(before);
      entries.value = list;
      old?.resolve('replaced');
      arm();
      return { answer, close: () => end(entry, 'closed') };
    },
    start() {
      started.value = true;
    },
    dispose() {
      disposed = true;
      unsubscribe();
      disconnect?.();
      disconnect = null;
      if (untilTimer !== null) timers.clear(untilTimer);
      untilTimer = null;
      binding.dispose();
      const list = entries.peek();
      entries.value = [];
      for (let i = 0; i < list.length; i++) list[i]!.resolve('closed');
    },
  };
}
