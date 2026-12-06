import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile, ProfileEdit, Viewer, ViewerChange, ViewerKind } from '@lablo/data';
// (startup.js's own copy of the reader: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, MAX_VIEWERS, VIEWER_COLOURS, parentalOf, viewersOf } from '@lablo/data/viewers';
import type { Intent, Platform } from '@lablo/platform-api';
import type { EditorBinding, Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { bindEditor, createTextEditor } from '@lablo/ui';
import { blank } from '../player/favourite-menu';

/**
 * Settings › "Viewers" (RELAY step 81d1, PLAN-2 §6.9), in startup.js: the TV's viewers, and a new
 * one, on the live navigator over the settings screen.
 *
 *   rows    a viewer each (its circle, its name, "Kids", "Watching now"), the main one first, then
 *           "Add a viewer" while the TV has fewer than `MAX_VIEWERS`
 *   menu    (`VIEWER_MENU`) OK on a viewer: "Rename", "Colour", and for viewers 2 to 5 but the
 *           one watching "Set as kids" (an adult) or "Set as adult" (a kids viewer), then "Remove"
 *   name    (`VIEWER_NAME`) the name form: a new viewer's ("Add a viewer"), or a rename; empty is
 *           "Viewer {n}" (`null`); "Save" and "Cancel"
 *   colour  (`VIEWER_COLOUR`) the eight colours in a row, the focus on the viewer's own
 *   remove  (`VIEWER_REMOVE`) "Remove ‹name›?": "Remove", focused, and "Cancel"
 *
 * - **The rows** are read at each opening (`profile()` and `viewer()`), and again after each
 *   change. A read that fails says so.
 * - **A change** is the query worker's `viewer` edit (viewers.ts' `applyViewerChange`, which
 *   refuses what the page never offers too). The dialogs close at once; one the worker refuses,
 *   or that fails, says so under the header until the next change or opening. A new viewer takes
 *   the first colour no viewer has, and a random id. Back or "Cancel" changes nothing.
 * - **Kids or adult** (step 81d2a) go through main's PIN pad (`pad`): "Set as kids" restricts, so
 *   it asks nothing while a PIN is set, and a new PIN first while none is (only the PIN leaves
 *   kids); "Set as adult" frees a child, so it asks the PIN first (nothing while none is set). Back
 *   on the pad changes nothing.
 * - **Back on the page** starts the app again when the TV went from one viewer to more, or back,
 *   since the start (`several`): the live header's button, Settings' "Who's watching?" and the
 *   start's picker are decided at the start. It waits while a change is out.
 * - `pending` counts the calls in flight: 0 means the page is settled (e2e).
 */

export const VIEWERS_SCREEN = 'viewer-list';
export const VIEWER_MENU = 'viewer-menu';
export const VIEWER_NAME = 'viewer-name';
export const VIEWER_COLOUR = 'viewer-colour';
export const VIEWER_REMOVE = 'viewer-remove';
/** The screens the page puts on the live navigator. */
export const VIEWER_SCREENS: readonly string[] = [VIEWERS_SCREEN, VIEWER_MENU, VIEWER_NAME, VIEWER_COLOUR, VIEWER_REMOVE];
/** The DOM id of the name form's input (the text editor finds it by this). */
export const VIEWER_NAME_FIELD = 'viewer-name-input';
/** The name form's buttons, and the removal's: "Save" or "Remove", then "Cancel". */
export const VIEWER_OK = 0;
export const VIEWER_CANCEL = 1;
/** Every row shows: the viewers and "Add a viewer". */
export const VIEWER_ROWS = MAX_VIEWERS + 1;

export type ViewerAction = 'rename' | 'colour' | 'kids' | 'adult' | 'remove';
export type ViewersStatus = 'loading' | 'ready' | 'failed';

/** What the page needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface ViewersEngine {
  profile(): Promise<LoadedProfile | null>;
  viewer(): Promise<string>;
  editProfile(edit: ProfileEdit): Promise<boolean>;
}

/** Main's PIN pad (parental.ts' `Parental.ask` and `choose`): `done` after the right PIN, or once a new one is kept; never after Back or Cancel. */
export interface ViewersPad {
  ask(done: () => void): void;
  choose(done: () => void): void;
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
  /** The menu's actions. */
  readonly actions: ReadonlySignal<readonly ViewerAction[]>;
  /** The name form's text as typed. */
  readonly text: ReadonlySignal<string>;
  readonly editor: EditorBinding;
  /** The last change was refused or failed. */
  readonly failed: ReadonlySignal<boolean>;
  /** Calls in flight: 0 means settled (e2e). */
  readonly pending: ReadonlySignal<number>;
  setText(value: string): void;
  /** Opens the page and reads the viewers. */
  open(): void;
  dispose(): void;
}

/** A new viewer's id: "v" and up to eight base-36 letters (viewers.ts' `isViewerId`). */
const randomId = (): string => `v${Math.random().toString(36).slice(2, 10)}`;

export function createViewersPage(options: ViewersOptions): ViewersPage {
  const { nav, engine } = options;
  const newId = options.newId ?? randomId;
  const screen = signal<Screen | null>(null);
  const status = signal<ViewersStatus>('loading');
  const viewers = signal<readonly Viewer[]>([]);
  const watching = signal(MAIN_VIEWER);
  const target = signal<Viewer | null>(null);
  const actions = signal<readonly ViewerAction[]>([]);
  const text = signal('');
  const failed = signal(false);
  const pending = signal(0);
  let disposed = false;
  /** Bumps at each opening, closing and disposal: an answer for an earlier opening is dropped. */
  let opening = 0;
  /** A PIN is set, as last read. */
  let pin = false;

  const textEditor = createTextEditor({ platform: options.platform, nav, find: options.find, now: options.now });
  const editor = bindEditor(textEditor);

  const rows = (count: number): ZoneSpec => ({ kind: 'list', id: 'rows', axis: 'vertical', count: count < MAX_VIEWERS ? count + 1 : count, visible: VIEWER_ROWS });

  /** Runs `request`, counting it in `pending` until it settles either way. */
  function track<T>(request: Promise<T>): Promise<T> {
    pending.value += 1;
    const settle = (): void => {
      pending.value -= 1;
    };
    request.then(settle, settle);
    return request;
  }

  /** Reads the viewers and the one watching for opening `mine`; the rows follow. */
  const read = (mine: number): void => {
    track(Promise.all([engine.profile(), engine.viewer()])).then(
      ([profile, id]) => {
        if (mine !== opening) return;
        const doc = profile === null ? null : profile.doc;
        const list = viewersOf(doc);
        pin = parentalOf(doc).pin !== null;
        viewers.value = list;
        watching.value = id;
        status.value = 'ready';
        screen.peek()?.update(rows(list.length));
      },
      (error: unknown) => {
        if (mine !== opening) return;
        console.warn('The viewers could not be read', error);
        status.value = 'failed';
      },
    );
  };

  /** Back to the page: the editor and every dialog over it go. */
  const toPage = (): void => {
    textEditor.close();
    target.value = null;
    while (nav.top.id !== VIEWERS_SCREEN && VIEWER_SCREENS.indexOf(nav.top.id) !== -1) nav.pop();
  };

  const back = (intent: Intent): boolean => {
    if (intent !== 'BACK') return false;
    toPage();
    return true;
  };

  /** Sends `change`, then reads the viewers again. */
  const run = (change: ViewerChange): void => {
    const mine = opening;
    failed.value = false;
    toPage();
    track(engine.editProfile({ kind: 'viewer', change })).then(
      (ok) => {
        if (mine !== opening) return;
        failed.value = !ok;
        read(mine);
      },
      (error: unknown) => {
        if (mine !== opening) return;
        console.warn('A viewer could not be changed', error);
        failed.value = true;
      },
    );
  };

  /** The first colour no viewer has (never all taken: "Add a viewer" shows at four viewers at most, `viewersOf` reads five at most). */
  const freeColour = (): number => {
    const list = viewers.peek();
    let c = 0;
    while (list.some((v) => v.colour === c)) c += 1;
    return c;
  };

  /** The name form's "Save": a new viewer, or the rename unless it changes nothing. */
  const save = (): void => {
    const shown = target.peek();
    const name = blank(text.peek()) ? null : text.peek();
    if (shown === null) run({ op: 'add', id: newId(), name, colour: freeColour() });
    else if (name === shown.name) toPage();
    else run({ op: 'name', id: shown.id, name });
  };

  /** The name form for `shown` (`null`: a new viewer). */
  const openName = (shown: Viewer | null): void => {
    target.value = shown;
    text.value = shown === null || shown.name === null ? '' : shown.name;
    nav.push({
      id: VIEWER_NAME,
      zones: [
        { kind: 'list', id: 'field', axis: 'vertical', count: 1, neighbours: { down: 'actions' } },
        { kind: 'list', id: 'actions', axis: 'horizontal', count: 2, neighbours: { up: 'field' } },
      ],
      initial: 'field',
      onIntent: back,
      onSelect: (focus) => {
        if (focus.zone === 'field') textEditor.open(VIEWER_NAME_FIELD);
        else if (focus.index === VIEWER_OK) save();
        else toPage();
      },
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

  /** "Set as kids" or "Set as adult": through the pad unless kids while a PIN is set, or adult while none is. */
  const setKind = (shown: Viewer, kind: ViewerKind): void => {
    const change: ViewerChange = { op: 'kind', id: shown.id, kind };
    if (pin === (kind === 'kids')) {
      run(change);
      return;
    }
    const mine = opening;
    toPage();
    const done = (): void => {
      if (mine === opening) run(change);
    };
    if (kind === 'kids') options.pad.choose(done);
    else options.pad.ask(done);
  };

  /** OK on row `index`: a viewer's menu, or the new viewer's form. Waits while anything is out, and for a read that went through. */
  const select = (index: number): void => {
    if (pending.peek() > 0 || status.peek() !== 'ready') return;
    const list = viewers.peek();
    const shown = list[index];
    if (shown === undefined) {
      openName(null);
      return;
    }
    target.value = shown;
    actions.value = index === 0 || shown.id === watching.peek() ? ['rename', 'colour'] : ['rename', 'colour', shown.kind === 'kids' ? 'adult' : 'kids', 'remove'];
    nav.push({
      id: VIEWER_MENU,
      zones: [{ kind: 'list', id: 'actions', axis: 'vertical', count: actions.value.length }],
      onIntent: back,
      onSelect: (focus) => {
        const action = actions.peek()[focus.index];
        if (action === 'rename') openName(shown);
        else if (action === 'colour') openColours(shown);
        else if (action === 'kids' || action === 'adult') setKind(shown, action);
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
  };

  return {
    screen,
    status,
    viewers,
    watching,
    target,
    actions,
    text,
    editor,
    failed,
    pending,
    setText(value: string): void {
      text.value = value;
    },
    open(): void {
      if (disposed) return;
      opening += 1;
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
      textEditor.close();
    },
  };
}
