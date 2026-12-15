import type { ReadonlySignal, Signal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { ContentKind } from '@lablo/core';
import type { CategoryInfo, FileFeed, LoadedProfile, ProfileEdit } from '@lablo/data';
import type { LockRef, ParentalChange } from '@lablo/data/client';
import { parentalOf } from '@lablo/data/client';
import type { LifecycleEvent, Platform } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { storedSources } from '../onboarding/engine-loader';
import type { PairMatch } from '../pairing/pair-state';
import { GROUPS_VISIBLE } from './groups-state';
import type { PinCheck } from './pin-check';
import { PIN_CHECK_SCREENS, createPinCheck } from './pin-check';
import { stepOf } from './player-settings';
import { SETTINGS_VISIBLE } from './settings-window';

/**
 * Settings › "Parental control" (RELAY step 38c1, architecture.md §1.4 item 10 "Built in step
 * 38c1"), pushed on the live navigator from the settings screen:
 *
 *   rows  (with a PIN: "Change the PIN", "Lock adult groups" with its value, with a kids profile
 *         "Ask the PIN for adult profiles" with its own, "Locked groups", "Kids profile", "Forgot
 *         your PIN?"; with none, "Set a PIN" and "Kids profile")
 *
 * - **The PIN, once a visit:** the first row chosen asks it on the PIN pad (`ParentalAsk.ask`:
 *   the query worker checks it, the session left as it is); the page then stays open until it
 *   closes or the app is hidden. The page itself shows nothing locked.
 * - **"Change the PIN":** the pad's new PIN, typed twice (`ParentalAsk.choose`); then the row's
 *   line says it changed.
 * - **"Lock adult groups":** OK switches it (the `parental` edit `adult`), as "Usage and crash
 *   reports" does, and so does LEFT or RIGHT towards its other value (step 96s); the screens
 *   read again (`changed`).
 * - **"Ask the PIN for adult profiles"** (step 96u, the `parental` edit `adults`): switched the
 *   same way. It is the start's rule (`asksAtStart`), so no lock moves and no screen reads again.
 * - **"Locked groups"** (`LOCKED_SCREEN`): every group of every source, live, then movies, then
 *   series, each with its lock (the worker's `categories` marks them, names included); OK switches
 *   one (the `parental` edit `group`, kept both ways), then the rows and the screens read again.
 * - **"Set a PIN" and "Forgot your PIN?"** (step 38c2) ask no PIN: one source's login typed again
 *   (`pin-check.ts`), or sent from the phone (step 38c4, `phone`), then the pad's new PIN; once
 *   kept, the page reads again and the visit counts as granted (the login was just given).
 * - **"Kids profile"** (step 96v, `kids`): Settings › "Profiles" over this page, the focus on the
 *   kids profile or on "Add a kids profile"; no PIN, as from Settings' own row. Back here, the page
 *   reads again (a first PIN, a first kids profile) with the focus still on this row.
 *
 * Main-safe as the settings are: no `trim`, `.sort(` or regex.
 */

export const PARENTAL_SCREEN = 'parental';
export const LOCKED_SCREEN = 'locked-groups';
/** The page's screens, for the settings' list of screens (the PIN's check, step 38c2, too). */
export const PARENTAL_SCREENS: readonly string[] = [PARENTAL_SCREEN, LOCKED_SCREEN].concat(PIN_CHECK_SCREENS);

export type ParentalRow = 'change' | 'adult' | 'adults' | 'groups' | 'kids' | 'forgot' | 'set';

/** The kinds in "Locked groups"' order. */
export const LOCK_KINDS: readonly ContentKind[] = ['live', 'movie', 'series'];

/** A group on "Locked groups". */
export interface LockRow {
  readonly group: LockRef;
  readonly adult: boolean;
  readonly locked: boolean;
  /** Its source's name when there are two sources or more (`''`: one source). */
  readonly source: string;
}

export type PageStatus = 'loading' | 'ready' | 'failed';

/** The PIN pad, as main.js's parental control gives it (`Parental.ask`, `Parental.choose`). */
export interface ParentalAsk {
  /** The PIN, the session left as it is: `done` after the right one. */
  ask(done: () => void): void;
  /** A new PIN typed twice: `done` once it is kept. */
  choose(done: () => void): void;
}

/** What the page needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface ParentalPageEngine {
  profile(): Promise<LoadedProfile | null>;
  /** The PIN's file proof (step 96e): whether the phone's file is one of the TV's file sources. */
  fileMatches(feed: FileFeed): Promise<boolean>;
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]>;
  editProfile(edit: ProfileEdit): Promise<boolean>;
}

export interface ParentalPageOptions {
  readonly nav: Navigator;
  readonly engine: ParentalPageEngine;
  readonly pad: ParentalAsk;
  /** The locks changed: the live, movies, series, search and Home screens read again. */
  readonly changed?: () => void;
  /** The platform's lifecycle: the page asks the PIN again after the app was hidden. */
  readonly lifecycle?: (listener: (event: LifecycleEvent) => void) => () => void;
  /** The TV's keyboard for the PIN's login check (step 38c2). */
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** The pairing screen for the check by phone (step 38c4, `Pairing.check`); without it the check is typed only. */
  readonly phone?: (matches: PairMatch, matched: () => void) => void;
  /** Opens Settings › "Profiles" on its kids profile (step 96v); `closed` once it closed. Without it there is no "Kids profile" row. */
  readonly kids?: (closed: () => void) => void;
  /** Finds a field's input (tests). */
  readonly find?: TextEditorOptions['find'];
  /** The clock (the click pairing in the editor). */
  readonly now?: () => number;
}

export interface ParentalPage {
  /** The page while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<PageStatus>;
  /** A PIN is set (`null`: not read yet). */
  readonly pin: ReadonlySignal<boolean | null>;
  /** "Lock adult groups" (`null`: not read yet). */
  readonly adult: ReadonlySignal<boolean | null>;
  /** "Ask the PIN for adult profiles" (step 96u; `null`: not read yet). */
  readonly adults: ReadonlySignal<boolean | null>;
  readonly rows: ReadonlySignal<readonly ParentalRow[]>;
  /** The last change, when it didn't take: its row (or "Locked groups") says so. */
  readonly failed: ReadonlySignal<ParentalChange['op'] | null>;
  /** The PIN was changed in this visit. */
  readonly changedPin: ReadonlySignal<boolean>;
  /** "Locked groups" while it is on the stack. */
  readonly lockedScreen: ReadonlySignal<Screen | null>;
  readonly lockedStatus: ReadonlySignal<PageStatus>;
  readonly groups: ReadonlySignal<readonly LockRow[]>;
  /** Reads and edits in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  /** The PIN's login check (step 38c2): this page's rows, and the rails' no-PIN dialog. */
  readonly check: PinCheck;
  /** Opens the page and reads it. */
  open(): void;
  dispose(): void;
}

/**
 * The page's rows: with a PIN, the three behind it and "Forgot your PIN?"; with none, "Set a PIN"
 * (step 38c2). `kids` (step 96u): the TV has a kids profile, so adults' starts can ask the PIN.
 * `profiles` (step 96v): "Kids profile" can open Settings › "Profiles".
 */
export function parentalRows(pin: boolean, kids: boolean, profiles: boolean): ParentalRow[] {
  const rows: ParentalRow[] = !pin ? ['set'] : kids ? ['change', 'adult', 'adults', 'groups'] : ['change', 'adult', 'groups'];
  if (profiles) rows.push('kids');
  if (pin) rows.push('forgot');
  return rows;
}

/** Whether `doc` has a kids profile, read raw (settings.js carries no viewers' reader); the main one is never one. */
function hasKids(doc: unknown): boolean {
  const viewers = (doc as { viewers?: unknown }).viewers;
  if (!Array.isArray(viewers)) return false;
  for (let i = 1; i < viewers.length; i += 1) {
    const viewer = viewers[i] as { kind?: unknown } | null;
    if (typeof viewer === 'object' && viewer !== null && viewer.kind === 'kids') return true;
  }
  return false;
}

/**
 * The groups of `found` (each source's categories of each kind, in `LOCK_KINDS`' order inside a
 * source) as rows: every kind's groups across the sources, live first, each source's in its order.
 */
export function lockRows(found: readonly { readonly src: string; readonly name: string; readonly kinds: readonly (readonly CategoryInfo[])[] }[]): LockRow[] {
  const rows: LockRow[] = [];
  for (let k = 0; k < LOCK_KINDS.length; k += 1) {
    for (let s = 0; s < found.length; s += 1) {
      const source = found[s]!;
      const infos = source.kinds[k] ?? [];
      for (let i = 0; i < infos.length; i += 1) {
        const info = infos[i]!;
        rows.push({
          group: { src: source.src, kind: LOCK_KINDS[k]!, name: info.name },
          adult: info.adult === true,
          locked: info.locked === true,
          source: found.length > 1 ? source.name : '',
        });
      }
    }
  }
  return rows;
}

export function createParentalPage(options: ParentalPageOptions): ParentalPage {
  const { nav, engine, pad } = options;
  const screen = signal<Screen | null>(null);
  const status = signal<PageStatus>('loading');
  const pin = signal<boolean | null>(null);
  const adult = signal<boolean | null>(null);
  const adults = signal<boolean | null>(null);
  const rows = signal<readonly ParentalRow[]>([]);
  const failed = signal<ParentalChange['op'] | null>(null);
  const changedPin = signal(false);
  const lockedScreen = signal<Screen | null>(null);
  const lockedStatus = signal<PageStatus>('loading');
  const groups = signal<readonly LockRow[]>([]);
  const pending = signal(0);
  const check = createPinCheck({ nav, engine, platform: options.platform, find: options.find, now: options.now, phone: options.phone });
  let disposed = false;
  /** The PIN was given in this visit. */
  let granted = false;
  /** Bumps on each read: an older read's answer is dropped. */
  let readSeq = 0;
  let groupsSeq = 0;

  /** Runs `request`, counting it in `pending` until it settles either way. */
  function track<T>(request: () => Promise<T>): Promise<T> {
    pending.value += 1;
    let running: Promise<T>;
    try {
      running = request();
    } catch (error) {
      running = Promise.reject(error);
    }
    const settle = (): void => {
      pending.value -= 1;
    };
    running.then(settle, settle);
    return running;
  }

  const zone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: SETTINGS_VISIBLE });
  const groupsZone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: GROUPS_VISIBLE });

  /** Reads the PIN and the switches again. `back`: from "Profiles", the focus kept on "Kids profile". */
  const read = (back = false): void => {
    readSeq += 1;
    const seq = readSeq;
    track(() => engine.profile()).then(
      (profile) => {
        if (disposed || seq !== readSeq) return;
        const doc = profile === null ? {} : profile.doc;
        const state = parentalOf(doc);
        pin.value = state.pin !== null;
        adult.value = state.adult;
        adults.value = state.adults;
        rows.value = parentalRows(state.pin !== null, hasKids(doc), options.kids !== undefined);
        status.value = 'ready';
        screen.value?.update(zone(rows.value.length));
        if (back) screen.value?.focus('rows', rows.value.indexOf('kids'));
      },
      (error: unknown) => {
        if (disposed || seq !== readSeq) return;
        console.warn('Parental control could not be read', error);
        status.value = 'failed';
      },
    );
  };

  /** Reads "Locked groups"' rows again (a lock moves no row: the focus stays on its place). */
  const readGroups = (): void => {
    groupsSeq += 1;
    const seq = groupsSeq;
    track(async () => {
      const sources = storedSources(await engine.profile());
      const found = await Promise.all(
        sources.map((source) =>
          Promise.all(LOCK_KINDS.map((kind) => engine.categories(source.id, kind))).then((kinds) => ({ src: source.id, name: source.name, kinds })),
        ),
      );
      return lockRows(found);
    }).then(
      (got) => {
        if (disposed || seq !== groupsSeq) return;
        groups.value = got;
        lockedStatus.value = 'ready';
        lockedScreen.value?.update(groupsZone(got.length));
      },
      (error: unknown) => {
        if (disposed || seq !== groupsSeq) return;
        console.warn('The groups could not be read', error);
        if (lockedStatus.value === 'loading') lockedStatus.value = 'failed';
      },
    );
  };

  /** A `parental` edit; once it went through, `after` and, where a lock moved, the screens read again; refused, its row says so. */
  const edit = (change: ParentalChange, after: () => void): void => {
    failed.value = null;
    track(() => engine.editProfile({ kind: 'parental', change })).then(
      (ok) => {
        if (disposed) return;
        if (!ok) {
          failed.value = change.op;
          return;
        }
        after();
        if (change.op !== 'adults') options.changed?.();
      },
      (error: unknown) => {
        if (disposed) return;
        failed.value = change.op;
        console.warn('Parental control was not changed', error);
      },
    );
  };

  const openGroups = (): void => {
    lockedStatus.value = 'loading';
    groups.value = [];
    lockedScreen.value = nav.push({
      id: LOCKED_SCREEN,
      zones: [groupsZone(0)],
      onSelect: (focus) => {
        const row = groups.value[focus.index];
        if (row === undefined || pending.value > 0) return;
        edit({ op: 'group', group: row.group, locked: !row.locked }, readGroups);
      },
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        groupsSeq += 1;
        lockedScreen.value = null;
        nav.pop();
        return true;
      },
    });
    readGroups();
  };

  /** A new PIN after a source's login: kept, the page reads again and the visit is granted. */
  const newPin = (): void => {
    check.run(() => {
      pad.choose(() => {
        if (disposed) return;
        granted = true;
        changedPin.value = true;
        read();
      });
    });
  };

  /** A switch's row (its value), or `null`. */
  const switchOf = (row: ParentalRow | undefined): Signal<boolean | null> | null => (row === 'adult' ? adult : row === 'adults' ? adults : null);

  /** What a row does once the PIN was given ("Set a PIN", "Kids profile" and "Forgot your PIN?" need none). */
  const act = (row: ParentalRow): void => {
    if (row === 'set' || row === 'forgot') newPin();
    else if (row === 'kids') options.kids?.(() => read(true));
    else if (row === 'change') {
      pad.choose(() => {
        if (!disposed) changedPin.value = true;
      });
    } else if (row === 'groups') openGroups();
    else {
      const value = switchOf(row)!;
      const on = value.value;
      if (on === null) return;
      edit({ op: row, on: !on }, () => {
        value.value = !on;
      });
    }
  };

  /** OK on row `index`: the PIN first, once per opening. */
  const press = (index: number): void => {
    const row = rows.value[index];
    if (row === undefined || pending.value > 0) return;
    if (granted || row === 'set' || row === 'kids' || row === 'forgot') act(row);
    else
      pad.ask(() => {
        if (disposed) return;
        granted = true;
        act(row);
      });
  };

  const stopLifecycle =
    options.lifecycle === undefined
      ? () => undefined
      : options.lifecycle((event) => {
          if (event === 'hidden') granted = false;
        });

  return {
    screen,
    status,
    pin,
    adult,
    adults,
    rows,
    failed,
    changedPin,
    lockedScreen,
    lockedStatus,
    groups,
    pending,
    check,
    open(): void {
      if (disposed || screen.value !== null) return;
      granted = false;
      failed.value = null;
      changedPin.value = false;
      status.value = 'loading';
      screen.value = nav.push({
        id: PARENTAL_SCREEN,
        zones: [zone(rows.value.length)],
        onSelect: (focus) => press(focus.index),
        onIntent: (intent, focus) => {
          const value = switchOf(rows.value[focus.index]);
          if ((intent === 'LEFT' || intent === 'RIGHT') && value !== null) {
            // The switch's other value is that way (step 96s, G3): as OK, its PIN asked too.
            if (value.value !== null && value.value !== (stepOf(intent, focus.dir) === 1)) press(focus.index);
            return true;
          }
          if (intent !== 'BACK') return false;
          readSeq += 1;
          screen.value = null;
          nav.pop();
          return true;
        },
      });
      read();
    },
    dispose(): void {
      disposed = true;
      stopLifecycle();
      check.dispose();
    },
  };
}
