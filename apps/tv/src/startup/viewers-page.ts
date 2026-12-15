import type { ReadonlySignal } from '@preact/signals';
import { computed, signal } from '@preact/signals';
import type { ContentKind } from '@lablo/core';
import type { CategoryInfo, KidsAllow, LoadedProfile, LockRef, ProfileEdit, Viewer, ViewerChange, ViewerKind } from '@lablo/data';
// (startup.js's own copy of the reader: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_AVATARS, VIEWER_COLOURS, asksAtStart, parentalOf, viewersOf } from '@lablo/data/viewers';
import type { Intent, Platform } from '@lablo/platform-api';
import type { EditorBinding, Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { SCREEN, fits } from '@lablo/ui';
import { storedSources } from '../onboarding/engine-loader';
import { VIEWER_NAME, VIEWER_OK, createNameForm, freeColour, randomId } from './name-form';

/**
 * Settings › "Viewers" (RELAY step 81d1, PLAN-2 §6.9), in startup.js: the TV's viewers, and a new
 * one, on the live navigator over the settings screen.
 *
 *   rows    a viewer each (its circle, its name, "Kids", "Watching now"), the main one first, then
 *           "Add a viewer" and "Add a kids viewer" (step 96v) while the TV has fewer than
 *           `MAX_VIEWERS`
 *   menu    (`VIEWER_MENU`) OK on a viewer: "Rename", "Colour", "Picture", and for viewers 2 to 5 but the
 *           one watching "Set as kids" (an adult) or "Set as adult" (a kids viewer), for a kids
 *           viewer "What they can watch", then "Remove"
 *   name    (`VIEWER_NAME`, name-form.ts) the name form: a new viewer's, or a rename; empty is
 *           "Viewer {n}" (`null`); "Save" and "Cancel"
 *   colour  (`VIEWER_COLOUR`) the eight colours in a row, the focus on the viewer's own
 *   picture (`VIEWER_AVATAR`, step 96w) the viewer's letter (no picture), then the pictures, in rows
 *           of `AVATAR_COLUMNS`, the focus on the viewer's own
 *   remove  (`VIEWER_REMOVE`) "Remove ‹name›?": "Remove", focused, and "Cancel"
 *   allow   (`VIEWER_ALLOW`, step 81d2b) a page over the page: the kids viewer's own lists, then
 *           each source's groups (`allowRows`), each allowed or not
 *
 * - **The rows** are read at each opening (`profile()` and `viewer()`), and again after each
 *   change. A read that fails says so.
 * - **A change** is the query worker's `viewer` edit (viewers.ts' `applyViewerChange`, which
 *   refuses what the page never offers too). The dialogs close at once; one the worker refuses,
 *   or that fails, says so under the header until the next change or opening. A new viewer takes
 *   the first colour no viewer has, and a random id. Back or "Cancel" changes nothing.
 * - **Kids or adult** (step 81d2a) go through main's PIN pad (`pad`): "Set as kids" restricts, so
 *   it asks nothing while a PIN is set, and a new PIN first while none is (only the PIN leaves
 *   kids), after a source's login (`pad.check`, step 81i); "Set as adult" frees a child, so it asks
 *   the PIN first (nothing while none is set). Back on the check or the pad changes nothing.
 * - **A kids viewer in one go** (step 96v): "Add a kids viewer" is the name, then that same first PIN
 *   while none is set, then one `add` of a kids viewer; once it is kept, and after "Set as kids"
 *   too, "What they can watch" opens by itself (nothing is allowed yet), after the PIN unless it was
 *   set in this same go: a kids viewer starts with no PIN, so what it may open outlives the adult
 *   session it was made in. `open`'s `kids` (Parental control's "Kids profile") starts the focus on
 *   the first kids viewer, or on "Add a kids viewer".
 * - **What a kids viewer can watch** (step 81d2b) frees it, so it asks the PIN first (nothing while
 *   none is set). The groups are read at each opening: live, then movies, then series, each
 *   source's in its order, as parental's "Locked groups" lists them, but for the adult ones and
 *   those the user locked, which a kids viewer never sees (lock-view.ts). OK on a row writes the
 *   whole allow-list with that row allowed or not, the rest as stored (a group or list not shown
 *   stays as it is), then reads the viewers again; the page stays open, and closes if the viewer
 *   is gone or no longer kids. OK waits while a change is out. Back goes back to the viewers.
 * - **Back on the page** starts the app again when the TV went from one viewer to more, or back,
 *   since the start (`several`): the live header's button, Settings' "Who's watching?" and the
 *   start's picker are decided at the start. It waits while a change is out.
 * - `pending` counts the calls in flight: 0 means the page is settled (e2e).
 */

export const VIEWERS_SCREEN = 'viewer-list';
export const VIEWER_MENU = 'viewer-menu';
export const VIEWER_COLOUR = 'viewer-colour';
export const VIEWER_AVATAR = 'viewer-avatar';
export const VIEWER_REMOVE = 'viewer-remove';
export const VIEWER_ALLOW = 'viewer-allow';
/** The screens the page puts on the live navigator. */
export const VIEWER_SCREENS: readonly string[] = [VIEWERS_SCREEN, VIEWER_MENU, VIEWER_NAME, VIEWER_COLOUR, VIEWER_AVATAR, VIEWER_REMOVE, VIEWER_ALLOW];
/** Every row shows: four viewers and the two "Add" rows at most, or five viewers. */
export const VIEWER_ROWS = MAX_VIEWERS + 1;
/** The pictures' columns (who.css' `viewers__avatars`): four rows with the letter. */
export const AVATAR_COLUMNS = 9;
/** The allow-list's rows in sight: the safe area less the header (56 px and a 24 px gap) and the line under it (56 px), as settings/groups-state.ts' `GROUPS_VISIBLE`. */
export const ALLOW_ROWS = fits(SCREEN.height - 2 * SCREEN.safeY - 56 - 24 - 56, 88, 8);
/** The kinds in parental's "Locked groups" order (settings/parental-page.ts' `LOCK_KINDS`, which settings.js holds). */
export const ALLOW_KINDS: readonly ContentKind[] = ['live', 'movie', 'series'];

export type ViewerAction = 'rename' | 'colour' | 'avatar' | 'kids' | 'adult' | 'allowed' | 'remove';
export type ViewersStatus = 'loading' | 'ready' | 'failed';

/** A group on the allow-list: `source` its source's name when there are two sources or more (`''`: one source). */
export type AllowGroup = { readonly group: LockRef; readonly source: string };

/** A row of the allow-list: one of the kids viewer's own lists (`name` `null`: the catalog's "Favourites"), or a group. */
export type AllowRow = { readonly type: 'list'; readonly id: string; readonly name: string | null } | ({ readonly type: 'group' } & AllowGroup);

/** What the page needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface ViewersEngine {
  profile(): Promise<LoadedProfile | null>;
  viewer(): Promise<string>;
  editProfile(edit: ProfileEdit): Promise<boolean>;
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]>;
}

/** Main's PIN pad (parental.ts' `Parental.ask` and `choose`): `done` after the right PIN, or once a new one is kept; never after Back or Cancel. */
export interface ViewersPad {
  ask(done: () => void): void;
  choose(done: () => void): void;
  /**
   * The PIN's login check (step 38c2, settings.js' `PinCheck.run`) before a first PIN (step 81i):
   * `matched` once a source's login was typed again; never after Back, or when no source keeps a
   * login (its "No login to check" dialog).
   */
  check(matched: () => void): void;
}

export interface ViewersOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly engine: ViewersEngine;
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** The TV had more than one viewer at the start (main's `several`). */
  readonly several: boolean;
  /** Starts the app again on the plain address (main's `startAgain`). */
  readonly restart: () => void;
  readonly pad: ViewersPad;
  /** A viewer changed (step 96u2): the header's circle reads the one watching again. */
  readonly changed?: () => void;
  /** Finds the name's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The wall clock (epoch ms), for the editor's click pairing. */
  readonly now?: () => number;
  /** A new viewer's id (tests); default random. */
  readonly newId?: () => string;
}

export interface ViewersPage {
  /** The page while it is on the stack. */
  readonly screen: ReadonlySignal<Screen | null>;
  readonly status: ReadonlySignal<ViewersStatus>;
  /** The viewers as last read, the main one first. */
  readonly viewers: ReadonlySignal<readonly Viewer[]>;
  /** The viewer watching on this TV. */
  readonly watching: ReadonlySignal<string>;
  /** The viewer the menu and what it opened are for (`null`: none, or the new viewer's form). */
  readonly target: ReadonlySignal<Viewer | null>;
  /** The kind the new viewer's form is for (step 96v). */
  readonly adding: ReadonlySignal<ViewerKind>;
  /** The menu's actions. */
  readonly actions: ReadonlySignal<readonly ViewerAction[]>;
  /** The allow-list while it is on the stack (step 81d2b), for `target`. */
  readonly allowScreen: ReadonlySignal<Screen | null>;
  /** Its groups' read. */
  readonly allowStatus: ReadonlySignal<ViewersStatus>;
  /** Its rows once the groups are read (none before, or after a failed read): `target`'s own lists, then the groups. */
  readonly allowRows: ReadonlySignal<readonly AllowRow[]>;
  /** The name form's text as typed. */
  readonly text: ReadonlySignal<string>;
  readonly editor: EditorBinding;
  /** The last change was refused or failed. */
  readonly failed: ReadonlySignal<boolean>;
  /** Adults' starts ask the PIN (step 96u, `asksAtStart`), as last read: the page says so. */
  readonly asks: ReadonlySignal<boolean>;
  /** Calls in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  setText(value: string): void;
  /** Opens the page and reads the viewers. `kids`: from Parental control's "Kids profile" (step 96v); `closed` runs once the page closed, unless the app starts again. */
  open(kids?: { closed(): void }): void;
  dispose(): void;
}

/** `viewer`'s own lists as rows (an entry with no id left out), then `groups`. */
export function allowRows(viewer: Viewer | null, groups: readonly AllowGroup[]): AllowRow[] {
  const rows: AllowRow[] = [];
  const lists: readonly unknown[] = viewer !== null && viewer.data !== undefined && viewer.data.favouriteLists !== undefined ? viewer.data.favouriteLists : [];
  for (let i = 0; i < lists.length; i += 1) {
    const list = lists[i] as { id?: unknown; name?: unknown } | null;
    if (typeof list !== 'object' || list === null || typeof list.id !== 'string' || list.id === '') continue;
    rows.push({ type: 'list', id: list.id, name: typeof list.name === 'string' ? list.name : null });
  }
  for (let g = 0; g < groups.length; g += 1) rows.push({ type: 'group', group: groups[g]!.group, source: groups[g]!.source });
  return rows;
}

const sameGroup = (a: LockRef, b: LockRef): boolean => a.src === b.src && a.kind === b.kind && a.name === b.name;

/** Whether `kids` allows `row`. */
export function isAllowed(kids: KidsAllow, row: AllowRow): boolean {
  return row.type === 'list' ? kids.lists.indexOf(row.id) !== -1 : kids.groups.some((group) => sameGroup(group, row.group));
}

/** `kids` with `row` allowed if it wasn't, or not if it was; the rest as it is. */
export function toggled(kids: KidsAllow, row: AllowRow): KidsAllow {
  if (row.type === 'list') {
    const lists = kids.lists.filter((id) => id !== row.id);
    if (lists.length === kids.lists.length) lists.push(row.id);
    return { lists, groups: kids.groups };
  }
  const groups = kids.groups.filter((group) => !sameGroup(group, row.group));
  if (groups.length === kids.groups.length) groups.push(row.group);
  return { lists: kids.lists, groups };
}

/**
 * The groups of `found` (each source's categories of each kind, in `ALLOW_KINDS`' order inside a
 * source) that a kids viewer may see: every kind's across the sources, live first, each source's
 * in its order; none adult (`adult`: served by the query worker, its panel's mark or its name) or
 * locked by the user (`locked`, which for one not adult is the user's lock).
 */
export function allowGroups(found: readonly { readonly src: string; readonly name: string; readonly kinds: readonly (readonly CategoryInfo[])[] }[]): AllowGroup[] {
  const groups: AllowGroup[] = [];
  for (let k = 0; k < ALLOW_KINDS.length; k += 1) {
    for (let s = 0; s < found.length; s += 1) {
      const source = found[s]!;
      const infos = source.kinds[k]!;
      for (let i = 0; i < infos.length; i += 1) {
        const info = infos[i]!;
        if (info.adult === true || info.locked === true) continue;
        groups.push({ group: { src: source.src, kind: ALLOW_KINDS[k]!, name: info.name }, source: found.length > 1 ? source.name : '' });
      }
    }
  }
  return groups;
}

/** A viewer just made a kids one, and whether its allow-list asks the PIN (not one set in the same go). */
type Made = { readonly id: string; readonly ask: boolean };

export function createViewersPage(options: ViewersOptions): ViewersPage {
  const { nav, engine } = options;
  const newId = options.newId ?? randomId;
  const screen = signal<Screen | null>(null);
  const status = signal<ViewersStatus>('loading');
  const viewers = signal<readonly Viewer[]>([]);
  const watching = signal(MAIN_VIEWER);
  const target = signal<Viewer | null>(null);
  const actions = signal<readonly ViewerAction[]>([]);
  const adding = signal<ViewerKind>('adult');
  const failed = signal(false);
  const pending = signal(0);
  const asks = signal(false);
  const allowScreen = signal<Screen | null>(null);
  const allowStatus = signal<ViewersStatus>('loading');
  const groups = signal<readonly AllowGroup[]>([]);
  /** The allow-list's rows once its groups are in (none while they are read, or after the read failed). */
  const rowsAllowed = computed(() => (allowStatus.value === 'ready' ? allowRows(target.value, groups.value) : []));
  let disposed = false;
  /** Bumps at each opening, closing and disposal: an answer for an earlier opening is dropped. */
  let opening = 0;
  /** A PIN is set, as last read. */
  let pin = false;
  /** This opening is Parental control's "Kids profile" (step 96v). */
  let forKids: { closed(): void } | undefined;
  /** Its focus waits for the first read. */
  let placing = false;

  const form = createNameForm({ nav, platform: options.platform, back: () => toPage(), find: options.find, now: options.now });

  const rows = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count: count < MAX_VIEWERS ? count + 2 : count, visible: VIEWER_ROWS });
  const allowZone = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count, visible: ALLOW_ROWS });

  /** Runs `request`, counting it in `pending` until it settles either way. */
  function track<T>(request: Promise<T>): Promise<T> {
    pending.value += 1;
    const settle = (): void => {
      pending.value -= 1;
    };
    request.then(settle, settle);
    return request;
  }

  /** Where Parental control's "Kids profile" starts: the first kids viewer, else "Add a kids viewer" (the first row on a full TV). */
  const kidsRow = (list: readonly Viewer[]): number => {
    for (let i = 0; i < list.length; i += 1) if (list[i]!.kind === 'kids') return i;
    return list.length < MAX_VIEWERS ? list.length + 1 : 0;
  };

  /** Reads the viewers and the one watching for opening `mine`; the rows follow. `made`: the viewer just made a kids one, whose allow-list then opens (`ask`: after the PIN). */
  const read = (mine: number, made?: Made): void => {
    track(Promise.all([engine.profile(), engine.viewer()])).then(
      ([profile, id]) => {
        if (mine !== opening) return;
        const doc = profile === null ? null : profile.doc;
        const list = viewersOf(doc);
        pin = parentalOf(doc).pin !== null;
        asks.value = asksAtStart(doc);
        viewers.value = list;
        watching.value = id;
        status.value = 'ready';
        const at = screen.peek()!;
        at.update(rows(list.length));
        if (placing) at.focus('rows', kidsRow(list));
        placing = false;
        const allowing = allowScreen.peek();
        if (allowing === null) {
          for (let i = 0; i < list.length; i += 1) {
            if (made === undefined || list[i]!.id !== made.id || list[i]!.kind !== 'kids') continue;
            at.focus('rows', i);
            if (made.ask) allow(list[i]!);
            else openAllow(list[i]!);
          }
          return;
        }
        // The allow-list follows its viewer as read now; gone, or no longer kids, it closes.
        const shown = target.peek()!;
        const now = list.filter((v) => v.id === shown.id)[0];
        if (now === undefined || now.kind !== 'kids') {
          toPage();
          return;
        }
        target.value = now;
        allowing.update(allowZone(rowsAllowed.peek().length));
      },
      (error: unknown) => {
        if (mine !== opening) return;
        console.warn('The viewers could not be read', error);
        status.value = 'failed';
      },
    );
  };

  /** Back to the page: the editor, the allow-list and every dialog over it go. */
  const toPage = (): void => {
    form.close();
    target.value = null;
    allowScreen.value = null;
    while (nav.top.id !== VIEWERS_SCREEN && VIEWER_SCREENS.indexOf(nav.top.id) !== -1) nav.pop();
  };

  const back = (intent: Intent): boolean => {
    if (intent !== 'BACK') return false;
    toPage();
    return true;
  };

  /** Sends `change`, then reads the viewers again (`made`: as `read`'s). */
  const send = (change: ViewerChange, made?: Made): void => {
    const mine = opening;
    failed.value = false;
    track(engine.editProfile({ kind: 'viewer', change })).then(
      (ok) => {
        if (ok) options.changed?.();
        if (mine !== opening) return;
        failed.value = !ok;
        read(mine, ok ? made : undefined);
      },
      (error: unknown) => {
        if (mine !== opening) return;
        console.warn('A viewer could not be changed', error);
        failed.value = true;
      },
    );
  };

  /** Back to the page, then `change`. */
  const run = (change: ViewerChange): void => {
    toPage();
    send(change);
  };

  /** The name form for a rename of `shown`, unless it changes nothing. */
  const openRename = (shown: Viewer): void => {
    target.value = shown;
    form.open(shown.name, (name) => {
      if (name === shown.name) toPage();
      else run({ op: 'name', id: shown.id, name });
    });
  };

  /** The name form for a new viewer of `kind`. */
  const openAdd = (kind: ViewerKind): void => {
    target.value = null;
    adding.value = kind;
    form.open(null, (name) => {
      const change = { op: 'add', id: newId(), name, colour: freeColour(viewers.peek()) } as const;
      if (kind === 'kids') makeKids({ ...change, kind });
      else run(change);
    });
  };

  const openColours = (shown: Viewer): void => {
    nav
      .push({
        id: VIEWER_COLOUR,
        zones: [{ kind: 'list', id: 'colours', axis: 'horizontal', count: VIEWER_COLOURS }],
        onIntent: back,
        onSelect: (focus) => {
          if (focus.index === shown.colour) toPage();
          else run({ op: 'colour', id: shown.id, colour: focus.index });
        },
      })
      .focus('colours', shown.colour);
  };

  const openAvatars = (shown: Viewer): void => {
    const own = shown.avatar === undefined ? 0 : shown.avatar + 1;
    nav
      .push({
        id: VIEWER_AVATAR,
        zones: [{ kind: 'grid', id: 'avatars', columns: AVATAR_COLUMNS, count: VIEWER_AVATARS + 1 }],
        onIntent: back,
        onSelect: (focus) => {
          if (focus.index === own) toPage();
          else run({ op: 'avatar', id: shown.id, avatar: focus.index === 0 ? null : focus.index - 1 });
        },
      })
      .focus('avatars', own);
  };

  const openRemove = (shown: Viewer): void => {
    nav.push({
      id: VIEWER_REMOVE,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onIntent: back,
      onSelect: (focus) => {
        if (focus.index === VIEWER_OK) run({ op: 'remove', id: shown.id });
        else toPage();
      },
    });
  };

  /**
   * `change`, which makes a kids viewer ("Set as kids", "Add a kids viewer"), then its allow-list.
   * With no PIN it sets the first one before, so a source's login comes first (step 81i), as
   * Parental's "Set a PIN": whoever sets the PIN holds the adult groups.
   */
  const makeKids = (change: ViewerChange): void => {
    const mine = opening;
    const ask = pin;
    const go = (): void => {
      if (mine !== opening) return;
      toPage();
      send(change, { id: change.id, ask });
    };
    if (ask) {
      go();
      return;
    }
    toPage();
    options.pad.check(() => {
      if (mine === opening) options.pad.choose(go);
    });
  };

  /** "Set as adult": the PIN first while one is set. */
  const makeAdult = (shown: Viewer): void => {
    const mine = opening;
    const go = (): void => {
      if (mine === opening) run({ op: 'kind', id: shown.id, kind: 'adult' });
    };
    toPage();
    if (pin) options.pad.ask(go);
    else go();
  };

  /**
   * Reads the groups for the allow-list `at` (`[]` with no source); a late answer, or one for a
   * closed list, is dropped. Not counted in `pending`: Back and the viewers' OK never wait for it
   * (`allowStatus` says when it is in).
   */
  const readGroups = (at: Screen): void => {
    engine
      .profile()
      .then((profile) =>
        Promise.all(storedSources(profile).map((source) => Promise.all(ALLOW_KINDS.map((kind) => engine.categories(source.id, kind))).then((kinds) => ({ src: source.id, name: source.name, kinds })))),
      )
      .then(
        (found) => {
          if (allowScreen.peek() !== at) return;
          groups.value = allowGroups(found);
          allowStatus.value = 'ready';
          at.update(allowZone(rowsAllowed.peek().length));
        },
        (error: unknown) => {
          if (allowScreen.peek() !== at) return;
          console.warn('The groups could not be read', error);
          allowStatus.value = 'failed';
        },
      );
  };

  /** OK on the allow-list's row `index`: allowed or not, the rest as stored. Waits while anything is out. */
  const toggle = (index: number): void => {
    if (pending.peek() > 0) return;
    const shown = target.peek()!;
    send({ op: 'kids', id: shown.id, kids: toggled(shown.kids!, rowsAllowed.peek()[index]!) });
  };

  const openAllow = (shown: Viewer): void => {
    target.value = shown;
    // (The groups read last stay until this read is in: no row shows while it is `loading`.)
    allowStatus.value = 'loading';
    const at = nav.push({ id: VIEWER_ALLOW, zones: [allowZone(0)], onIntent: back, onSelect: (focus) => toggle(focus.index) });
    allowScreen.value = at;
    readGroups(at);
  };

  /** "What they can watch": the PIN first while one is set. */
  const allow = (shown: Viewer): void => {
    const mine = opening;
    toPage();
    const done = (): void => {
      if (mine === opening) openAllow(shown);
    };
    if (pin) options.pad.ask(done);
    else done();
  };

  /** OK on row `index`: a viewer's menu, or a new viewer's form. Waits while anything is out, and for a read that went through. */
  const select = (index: number): void => {
    if (pending.peek() > 0 || status.peek() !== 'ready') return;
    const list = viewers.peek();
    const shown = list[index];
    if (shown === undefined) {
      openAdd(index === list.length ? 'adult' : 'kids');
      return;
    }
    target.value = shown;
    actions.value = index === 0 || shown.id === watching.peek() ? ['rename', 'colour', 'avatar'] : shown.kind === 'kids' ? ['rename', 'colour', 'avatar', 'adult', 'allowed', 'remove'] : ['rename', 'colour', 'avatar', 'kids', 'remove'];
    nav.push({
      id: VIEWER_MENU,
      zones: [{ kind: 'list', id: 'actions', axis: 'vertical', count: actions.value.length }],
      onIntent: back,
      onSelect: (focus) => {
        const action = actions.peek()[focus.index];
        if (action === 'rename') openRename(shown);
        else if (action === 'colour') openColours(shown);
        else if (action === 'avatar') openAvatars(shown);
        else if (action === 'kids') makeKids({ op: 'kind', id: shown.id, kind: 'kids' });
        else if (action === 'adult') makeAdult(shown);
        else if (action === 'allowed') allow(shown);
        else openRemove(shown);
      },
    });
  };

  /** Back on the page: it closes, and the app starts again if one ↔ several changed since the start. */
  const close = (): void => {
    opening += 1;
    const several = status.peek() === 'ready' ? viewers.peek().length > 1 : options.several;
    screen.value = null;
    nav.pop();
    if (several !== options.several) options.restart();
    else forKids?.closed();
  };

  return {
    screen,
    status,
    viewers,
    watching,
    target,
    adding,
    actions,
    allowScreen,
    allowStatus,
    allowRows: rowsAllowed,
    text: form.text,
    editor: form.editor,
    failed,
    pending,
    asks,
    setText: form.setText,
    open(kids): void {
      if (disposed) return;
      opening += 1;
      forKids = kids;
      placing = kids !== undefined;
      viewers.value = [];
      status.value = 'loading';
      failed.value = false;
      target.value = null;
      screen.value = nav.push({
        id: VIEWERS_SCREEN,
        zones: [rows(0)],
        onSelect: (focus) => select(focus.index),
        onIntent: (intent) => {
          if (intent !== 'BACK') return false;
          if (pending.peek() === 0) close();
          return true;
        },
      });
      read(opening);
    },
    dispose(): void {
      disposed = true;
      opening += 1;
      allowScreen.value = null;
      form.close();
    },
  };
}
