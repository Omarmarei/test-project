import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { FileFeed, LoadedProfile } from '@lablo/data';
import type { Platform } from '@lablo/platform-api';
import type { Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { storedSources } from '../onboarding/engine-loader';
import type { SourceDraft } from '../onboarding/form';
import type { PairMatch } from '../pairing/pair-state';
import { GROUPS_VISIBLE } from './groups-state';
import type { CheckSource, LoginForm } from './source-login';
import { checkSources, createLoginForm, loginOnTv } from './source-login';

/**
 * The PIN's login check (RELAY step 38c2, architecture.md §1.4 item 10 "Built in step 38c2"):
 * before a first PIN ("Set a PIN") or one in place of a forgotten PIN ("Forgot your PIN?"), one
 * source's login typed again and compared with the stored one (step 38's Q2 and Q3). Settings ›
 * "Parental control" and the rails' no-PIN dialog run it.
 *
 *   pick   (`PICK_SCREEN`, with two sources or more that keep their login: each one's name and
 *          server; OK opens its form)
 *   form   (`CHECK_SCREEN`: `source-login.ts`' form in its check mode)
 *   none   (`NONE_SCREEN`, when no source keeps a login: a phone's file has none, and a source a
 *          backup brought back without its login needs it again first; a dialog with one OK.
 *          With a file source and the phone (step 96e, `noneFile`): "Send the file from your
 *          phone" (`NONE_SEND`) and Cancel)
 *
 * With one such source its form opens at once. The right login closes the form and the pick, then
 * `matched` goes on. Back on the form goes back to the pick (or out, with one source), Back on the
 * pick goes out; nothing goes on.
 *
 * **By phone** (step 38c4, when the app can pair: `phone`): the form's "Use your phone" and the
 * pick's header button open the pairing screen for the check, against every usable source (any
 * one's login will do, so no pick is needed). A match closes the pairing screen, then the form
 * and the pick, and `matched` goes on, as a typed match does; Back there returns to the form or
 * the pick. The phone may also send a file (step 96e): it proves the PIN when it is one of the
 * TV's file sources (`PinCheckEngine.fileMatches`), wherever the phone is offered.
 */

export const PICK_SCREEN = 'pin-pick';
export const CHECK_SCREEN = 'pin-check';
export const NONE_SCREEN = 'pin-none';
export const PIN_CHECK_SCREENS: readonly string[] = [PICK_SCREEN, CHECK_SCREEN, NONE_SCREEN];
export const NONE_BUTTONS = 'buttons';
/** The pick's header (step 38c4): "Use your phone". */
export const PICK_HEADER = 'header';

export interface PinCheckEngine {
  profile(): Promise<LoadedProfile | null>;
  /** The PIN's file proof (step 96e): whether the phone's file is one of the TV's file sources. */
  fileMatches(feed: FileFeed): Promise<boolean>;
}

export interface PinCheckOptions {
  readonly nav: Navigator;
  readonly engine: PinCheckEngine;
  /** The TV's keyboard for the form. */
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** Finds a field's input (tests). */
  readonly find?: TextEditorOptions['find'];
  /** The clock (the click pairing in the editor). */
  readonly now?: () => number;
  /**
   * The pairing screen for the check (step 38c4, `Pairing.check`): without it there is no "Use
   * your phone".
   */
  readonly phone?: (matches: PairMatch, matched: () => void) => void;
}

export interface PinCheck {
  readonly form: LoginForm;
  /** The pick's sources while it is on the stack. */
  readonly sources: ReadonlySignal<readonly CheckSource[]>;
  /** The pick while it is on the stack. */
  readonly pickScreen: ReadonlySignal<Screen | null>;
  /** The sources' read in flight (e2e: 0 means settled). */
  readonly pending: ReadonlySignal<number>;
  /** The form and the pick offer "Use your phone" (step 38c4). */
  readonly canUsePhone: boolean;
  /** The NONE dialog offers the file again (step 96e): a file source, and the phone. */
  readonly noneFile: ReadonlySignal<boolean>;
  /** Reads the sources, then the pick, the form or the dialog: `matched` after the right login. */
  run(matched: () => void): void;
  dispose(): void;
}

/** The NONE dialog's buttons with a file source (step 96e): "Send the file from your phone", Cancel. */
export const NONE_SEND = 0;
export const NONE_CANCEL = 1;

export function createPinCheck(options: PinCheckOptions): PinCheck {
  const { nav, engine } = options;
  const form = createLoginForm({ nav, platform: options.platform, find: options.find, now: options.now, id: CHECK_SCREEN });
  const sources = signal<readonly CheckSource[]>([]);
  const pickScreen = signal<Screen | null>(null);
  const pending = signal(0);
  const noneFile = signal(false);
  let disposed = false;

  /** The pick is on top when this runs: Back on it, or the form gone after the right login. */
  const closePick = (): void => {
    pickScreen.value = null;
    nav.pop();
  };

  /**
   * The phone's way (step 38c4), when the app can pair: the pairing screen against every usable
   * source; after a match it has closed, then the form and the pick close, and the check goes on.
   */
  /** What the phone sent proves the PIN: a file (step 96e) is read and compared with the TV's file sources; a login with `usable`'s. */
  const proves =
    (usable: readonly CheckSource[]): PairMatch =>
    (source: SourceDraft) =>
      source.type === 'm3u-file' ? source.file().then((feed) => engine.fileMatches(feed)) : loginOnTv(usable, source);

  const byPhone = (usable: readonly CheckSource[], matched: () => void): (() => void) | undefined => {
    const phone = options.phone;
    if (phone === undefined) return undefined;
    return () =>
      phone(
        proves(usable),
        () => {
          form.close();
          if (pickScreen.value !== null) closePick();
          matched();
        },
      );
  };

  const openPick = (usable: readonly CheckSource[], matched: () => void): void => {
    sources.value = usable;
    const phone = byPhone(usable, matched);
    const rows: ZoneSpec = { kind: 'list', id: 'rows', axis: 'vertical', count: usable.length, visible: GROUPS_VISIBLE };
    pickScreen.value = nav.push({
      id: PICK_SCREEN,
      zones:
        phone === undefined
          ? [rows]
          : [
              { kind: 'list', id: PICK_HEADER, axis: 'horizontal', count: 1, neighbours: { down: 'rows' } },
              { kind: 'list', id: 'rows', axis: 'vertical', count: usable.length, visible: GROUPS_VISIBLE, neighbours: { up: PICK_HEADER } },
            ],
      initial: 'rows',
      onSelect: (focus) => {
        if (focus.zone === PICK_HEADER) {
          phone?.();
          return;
        }
        const source = usable[focus.index];
        if (source === undefined) return;
        form.check(
          source,
          () => {
            closePick();
            matched();
          },
          phone,
        );
      },
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        closePick();
        return true;
      },
    });
  };

  /** No login to type: one OK, or with a file source and the phone (step 96e) the file again, then `matched`. */
  const openNone = (file: boolean, matched: () => void): void => {
    const phone = file ? options.phone : undefined;
    noneFile.value = phone !== undefined;
    const dialog = nav.push({
      id: NONE_SCREEN,
      zones: [{ kind: 'list', id: NONE_BUTTONS, axis: 'horizontal', count: phone === undefined ? 1 : 2 }],
      onSelect: (focus) => {
        if (phone === undefined || focus.index !== NONE_SEND) {
          nav.pop();
          return;
        }
        // After a match the pairing screen has closed: the dialog goes too, then the check goes on.
        phone(proves([]), () => {
          if (nav.top === dialog) nav.pop();
          matched();
        });
      },
    });
  };

  return {
    form,
    sources,
    pickScreen,
    pending,
    canUsePhone: options.phone !== undefined,
    noneFile,
    run(matched: () => void): void {
      if (disposed || pending.value > 0) return;
      // (What was on top when asked: the user may have gone Back while the sources were read.)
      const from = nav.top;
      pending.value += 1;
      engine.profile().then(
        (profile) => {
          pending.value -= 1;
          if (disposed || nav.top !== from) return;
          const stored = storedSources(profile);
          const usable = checkSources(stored);
          if (usable.length === 0) openNone(stored.some((source) => source.type === 'm3u-file'), matched);
          else if (usable.length === 1) form.check(usable[0]!, matched, byPhone(usable, matched));
          else openPick(usable, matched);
        },
        (error: unknown) => {
          pending.value -= 1;
          console.warn('The sources could not be read for the PIN', error);
        },
      );
    },
    dispose(): void {
      disposed = true;
      form.dispose();
    },
  };
}
