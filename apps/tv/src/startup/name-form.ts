import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Viewer } from '@lablo/data';
import type { Intent, Platform } from '@lablo/platform-api';
import type { EditorBinding, Navigator, TextEditorOptions } from '@lablo/ui';
import { bindEditor, createTextEditor } from '@lablo/ui';
import { blank } from '../player/favourite-menu';

/**
 * A viewer's name form (RELAY step 81d1), a dialog on a navigator: the field, then "Save" and
 * "Cancel"; empty is `null` (the UI's "Profile {n}"). Settings › "Profiles" opens it for a new
 * viewer and a rename, and the start's picker for its "+ Add" (step 96v). The new viewer's id and
 * colour are made here too, the same for both. `ViewerNameView` (ViewersPage.tsx) draws it.
 */

export const VIEWER_NAME = 'viewer-name';
/** The DOM id of the name form's input (the text editor finds it by this). */
export const VIEWER_NAME_FIELD = 'viewer-name-input';
/** The name form's buttons, and the removal's: "Save" or "Remove", then "Cancel". */
export const VIEWER_OK = 0;
export const VIEWER_CANCEL = 1;

export interface NameFormOptions {
  readonly nav: Navigator;
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** "Cancel" and Back: the opener takes the form off the stack. */
  readonly back: () => void;
  /** Finds the name's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** The wall clock (epoch ms), for the editor's click pairing. */
  readonly now?: () => number;
}

export interface NameForm {
  /** The text as typed. */
  readonly text: ReadonlySignal<string>;
  readonly editor: EditorBinding;
  setText(value: string): void;
  /** Opens it with `name`; "Save" gives the name typed (`null`: blank). The opener takes the form off the stack. */
  open(name: string | null, save: (name: string | null) => void): void;
  /** Ends the editing. */
  close(): void;
}

export function createNameForm(options: NameFormOptions): NameForm {
  const { nav } = options;
  const text = signal('');
  const editor = createTextEditor({ platform: options.platform, nav, find: options.find, now: options.now });
  return {
    text,
    editor: bindEditor(editor),
    setText(value): void {
      text.value = value;
    },
    open(name, save): void {
      text.value = name === null ? '' : name;
      nav.push({
        id: VIEWER_NAME,
        zones: [
          { kind: 'list', id: 'field', axis: 'vertical', count: 1, neighbours: { down: 'actions' } },
          { kind: 'list', id: 'actions', axis: 'horizontal', count: 2, neighbours: { up: 'field' } },
        ],
        initial: 'field',
        onIntent: (intent: Intent) => {
          if (intent !== 'BACK') return false;
          options.back();
          return true;
        },
        onSelect: (focus) => {
          if (focus.zone === 'field') editor.open(VIEWER_NAME_FIELD);
          else if (focus.index === VIEWER_OK) save(blank(text.peek()) ? null : text.peek());
          else options.back();
        },
      });
    },
    close: () => editor.close(),
  };
}

/** A new viewer's id: "v" and up to eight base-36 letters (viewers.ts' `isViewerId`). */
export const randomId = (): string => `v${Math.random().toString(36).slice(2, 10)}`;

/** The first colour none of `viewers` has (never all taken: one is added at four viewers at most, `viewersOf` reads five at most). */
export function freeColour(viewers: readonly Viewer[]): number {
  let c = 0;
  while (viewers.some((v) => v.colour === c)) c += 1;
  return c;
}
