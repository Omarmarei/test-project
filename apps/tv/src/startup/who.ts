import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile, Viewer } from '@lablo/data';
import type { ViewerAnswer } from '@lablo/data/client';
// (startup.js's own copy of the reader: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, asksAtStart, viewersOf } from '@lablo/data/viewers';
import type { FocusBinding, Language, Navigator } from '@lablo/ui';
import { bindFocus, createNavigator } from '@lablo/ui';
import { startPoint } from '../onboarding/start';
import type { Parental, ParentalEngine } from '../parental/parental';
import { createParental } from '../parental/parental';

/**
 * "Who's watching?" (RELAY step 81c2, PLAN-2 §6.9), in startup.js: asked at each start that goes
 * to the live screen when the profile has more than one viewer, after the profile read and after
 * "Welcome back", before anything else is up.
 *
 * - **The tiles:** the profile's viewers (`viewersOf`), the main one first; the focus starts on
 *   the viewer stored on this TV (`viewer()`), and nothing is taken until that is known.
 * - **A pick:** the viewer stored ends the picker at once. Another one is `setViewer(id)`: `ok`
 *   reads the profile again (that viewer's view), and the start goes on with it. `pin` (leaving
 *   a kids viewer for an adult while a PIN is set) opens the PIN pad, a `createParental` of the
 *   picker's own whose check is `setViewer(id, pin)`: `wrong` and `wait` show on the pad as
 *   Settings' check does, the right PIN goes on as `ok` does, and Back or Cancel comes back to
 *   the tiles. `no-viewer` (gone since the read) and a worker that fails: the start goes on as
 *   the viewer stored.
 * - **The PIN for every adult** (step 96u, `asksAtStart`: a PIN, a kids viewer in the household,
 *   "Ask the PIN for adult profiles" on): an adult's tile opens the pad at once, the stored
 *   viewer's too, so a child can't start as the parent who watched last. Kids tiles stay free.
 *   Where the start would go on as the viewer stored without a pick (Back, a viewer gone, a
 *   failure), it does only for a kids viewer; for an adult the tiles stay. `chosen`: an adult's
 *   session has just started the app again by itself, so nothing more is asked this once.
 * - **Back:** the start goes on as the viewer stored.
 * - **One viewer readable** (the raw list had more): `done` settles at once, nothing asked.
 */

export const WHO_SCREEN = 'who';
export const WHO_ZONE = 'viewers';

/** What the picker needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface WhoEngine extends ParentalEngine {
  viewer(): Promise<string>;
  setViewer(id: string, pin?: string, chosen?: boolean): Promise<ViewerAnswer>;
  profile(): Promise<LoadedProfile | null>;
}

export interface WhoOptions {
  readonly engine: WhoEngine;
  /** The profile as the start read it: the stored viewer's view. */
  readonly profile: LoadedProfile;
  /** An adult's session started the app again by itself (`readChosen`, step 96u): no PIN for an adult, this once. */
  readonly chosen?: boolean;
  /** Where a failed call is told (default: `console.warn`). */
  readonly warn?: (message: string, detail: unknown) => void;
}

export interface Who {
  readonly nav: Navigator;
  readonly binding: FocusBinding;
  /** The tiles: the profile's viewers, the main one first. */
  readonly viewers: readonly Viewer[];
  /** The profile's language (`null`: the TV's). */
  readonly language: Language | null;
  /** The viewer stored on this TV is known: the tiles show, the focus on it. */
  readonly ready: ReadonlySignal<boolean>;
  /** The viewer stored on this TV (the main one until `ready`). */
  readonly stored: ReadonlySignal<string>;
  /** A pick is with the worker (the switch, or the profile read after it). */
  readonly busy: ReadonlySignal<boolean>;
  /** The picker's PIN pad, a screen on `nav`. */
  readonly parental: Parental;
  /** The profile the start goes on with: the picked viewer's view, or the one read. Settles once. */
  readonly done: Promise<LoadedProfile>;
  /** Ends the pad and the focus; `done` settles no more after it. */
  dispose(): void;
}

export function createWho(options: WhoOptions): Who {
  const { engine, profile } = options;
  const warn = options.warn ?? ((message: string, detail: unknown) => console.warn(message, detail));
  const viewers = viewersOf(profile.doc);
  const chosen = options.chosen === true;
  /** An adult needs the PIN here (step 96u). */
  const asks = !chosen && asksAtStart(profile.doc);
  const ready = signal(false);
  const stored = signal(MAIN_VIEWER);
  const busy = signal(false);
  let disposed = false;
  let settle: (value: LoadedProfile) => void = () => undefined;
  const done = new Promise<LoadedProfile>((resolve) => {
    settle = resolve;
  });
  /** The viewer the pad is asking the PIN for. */
  let asked = '';
  /** That viewer went while the pad was up: no PIN was checked. */
  let gone = false;

  const finish = (value: LoadedProfile): void => {
    if (!disposed) settle(value);
  };

  /** The profile as read needs no PIN: nothing asks, or it is a kids viewer's view. */
  const free = !asks || profile.kids === true;

  /** The start goes on as the viewer stored, with no pick: never as an adult that needs the PIN (the tiles stay). */
  const goOn = (): void => {
    if (free) finish(profile);
  };

  /** After a switch (or a viewer gone since): the profile as now stored, the picked viewer's view. */
  const reread = (): void => {
    busy.value = true;
    engine.profile().then(
      (read) => {
        busy.value = false;
        if (read !== null && (!asks || !gone || read.kids === true)) finish(read);
        else goOn();
      },
      (error: unknown) => {
        busy.value = false;
        warn('The profile could not be read after the viewer was picked', error);
        goOn();
      },
    );
  };

  const nav: Navigator = createNavigator({
    root: {
      id: WHO_SCREEN,
      zones: [{ kind: 'list', id: WHO_ZONE, axis: 'horizontal', count: viewers.length }],
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        // (While a switch is with the worker, its answer decides.)
        if (!busy.peek()) goOn();
        return true;
      },
      onSelect: (focus) => pick(focus.index),
    },
    rootBack: 'platform-back',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const binding = bindFocus(nav);

  const parental = createParental({
    nav,
    engine: {
      lockState: () => engine.lockState(),
      unlock: (pin) => engine.unlock(pin),
      setPin: (pin) => engine.setPin(pin),
      relock: () => engine.relock(),
      // The pad's check is the switch: `wrong` and `wait` stay on the pad; anything else goes on
      // (`ok`, or `no-viewer`: the profile read then is the stored viewer's).
      checkPin: (pin) =>
        engine.setViewer(asked, pin, chosen).then((answer) => {
          gone = answer.result === 'no-viewer';
          return { result: answer.result === 'wrong' || answer.result === 'wait' ? answer.result : 'ok', waitMs: answer.waitMs };
        }),
    },
    changed: () => undefined,
    restart: () => undefined,
  });

  const ask = (id: string): void => {
    asked = id;
    parental.ask(reread);
  };

  const pick = (index: number): void => {
    const to = viewers[index];
    if (to === undefined || !ready.peek() || busy.peek()) return;
    if (asks && to.kind !== 'kids') {
      ask(to.id);
      return;
    }
    if (to.id === stored.peek() && free) {
      finish(profile);
      return;
    }
    busy.value = true;
    engine.setViewer(to.id, undefined, chosen).then(
      (answer) => {
        busy.value = false;
        if (disposed) return;
        if (answer.result === 'pin') ask(to.id);
        else if (answer.result === 'ok') {
          gone = false;
          reread();
        } else goOn();
      },
      (error: unknown) => {
        busy.value = false;
        warn('The viewer could not be switched', error);
        goOn();
      },
    );
  };

  if (viewers.length < 2) finish(profile);
  else {
    engine
      .viewer()
      .catch((error: unknown) => {
        warn('The viewer watching could not be read', error);
        return MAIN_VIEWER;
      })
      .then((id) => {
        if (disposed) return;
        let at = 0;
        for (let i = 0; i < viewers.length; i += 1) if (viewers[i]!.id === id) at = i;
        stored.value = viewers[at]!.id;
        nav.top.focus(WHO_ZONE, at);
        ready.value = true;
      });
  }

  return {
    nav,
    binding,
    viewers,
    language: startPoint(profile).language,
    ready,
    stored,
    busy,
    parental,
    done,
    dispose() {
      disposed = true;
      parental.dispose();
      binding.dispose();
    },
  };
}
