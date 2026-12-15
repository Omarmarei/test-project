import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LoadedProfile, ProfileEdit, Viewer } from '@lablo/data';
import type { ViewerAnswer } from '@lablo/data/client';
// (startup.js's own copy of the reader: the build's `LAZY_COPIES`.)
import { MAIN_VIEWER, MAX_VIEWERS, asksAtStart, parentalOf, viewersOf } from '@lablo/data/viewers';
import type { Platform } from '@lablo/platform-api';
import type { FocusBinding, Language, Navigator, Screen, TextEditorOptions, ZoneSpec } from '@lablo/ui';
import { bindFocus, createNavigator } from '@lablo/ui';
import type { LazyFile } from '../lazy/lazy-file';
import { createLazyFile } from '../lazy/lazy-file';
import { startPoint } from '../onboarding/start';
import type { Parental, ParentalEngine } from '../parental/parental';
import { createParental } from '../parental/parental';
import type { StartPinCheck } from '../settings/settings';
import type { NameForm } from './name-form';
import { createNameForm, freeColour, randomId } from './name-form';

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
 *   "Ask the PIN for adult profiles" on): an adult's tile asks the worker, which answers `pin`
 *   for the stored viewer too, so a child can't start as the parent who watched last (`ok` only
 *   while nothing on the TV can play, step 96u3). Kids tiles stay free.
 *   Where the start would go on as the viewer stored without a pick (Back, a viewer gone, a
 *   failure), it does only for a kids viewer; for an adult the tiles stay. `chosen`: an adult's
 *   session has just started the app again by itself, so nothing more is asked this once.
 * - **"Forgot your PIN?"** (step 96u3, `loadCheck`): a button under the tiles where an adult may be
 *   asked the PIN, because Settings, the other way to a new one, is an adult's. It runs Settings'
 *   login check (settings.js, its screens on this navigator) and, only after its match, the pad's
 *   new PIN, kept as `proven` (the viewer stored may be a kids one). Then the tiles again, the
 *   focus on the viewer stored, and "PIN changed.".
 * - **"+ Add"** (step 96v): the last tile while the TV has fewer than `MAX_VIEWERS`: the name form,
 *   then a new adult viewer (`addViewer`), its tile in the row with the focus on it. With a PIN and a
 *   kids viewer in the household the pad asks the PIN first, `chosen` or not, and the worker checks
 *   it again at the add, so a child can't make itself an adult. A kids viewer is made in Settings.
 * - **Back:** the start goes on as the viewer stored.
 * - **One viewer readable** (the raw list had more): `done` settles at once, nothing asked.
 * - **The intro** (step 96w, ux-pass F5; `intro`, main asks for it once, as setup ends): the one
 *   viewer's tile ("Me"), "+ Add", and "Start watching" under them with the focus; it and Back go
 *   on. OK on the tile renames it. Shown, it is marked (the tip `WHO_INTRO`), so no setup shows it
 *   again. Once a second viewer is added it is the usual picker, with no "Start watching".
 */

export const WHO_SCREEN = 'who';
export const WHO_ZONE = 'viewers';
/** "Forgot your PIN?" under the tiles (step 96u3). */
export const WHO_FORGOT = 'forgot';
/** The intro's "Start watching" under the tiles (step 96w); empty once there are two viewers. */
export const WHO_START = 'start';
/** The intro's mark among the profile's tips shown (`tipsShown`). */
export const WHO_INTRO = 'who-intro';
/** The loading screen while settings.js loads for it. */
export const CHECK_LOADING = 'pin-check-loading';

/** What the picker needs from the data engine (a `DataEngine` fits; tests pass a fake). */
export interface WhoEngine extends ParentalEngine {
  viewer(): Promise<string>;
  setViewer(id: string, pin?: string, chosen?: boolean): Promise<ViewerAnswer>;
  /** A new adult viewer (step 96v): `ok`, or why not. */
  addViewer(viewer: { id: string; name: string | null; colour: number }, pin?: string): Promise<ViewerAnswer>;
  /** `proven`: the login check's match just proved an adult (step 96u3). */
  setPin(pin: string, proven?: boolean): Promise<boolean>;
  /** The intro's mark and its rename (step 96w). */
  editProfile(edit: ProfileEdit): Promise<boolean>;
  profile(): Promise<LoadedProfile | null>;
}

export interface WhoOptions {
  readonly engine: WhoEngine;
  /** The profile as the start read it: the stored viewer's view. */
  readonly profile: LoadedProfile;
  /** The TV's keyboard, for the new viewer's name (step 96v). */
  readonly platform: Pick<Platform, 'textKey' | 'onSoftKeyboard'>;
  /** An adult's session started the app again by itself (`readChosen`, step 96u): no PIN for an adult, this once. */
  readonly chosen?: boolean;
  /** Setup has just ended: the one viewer's intro (step 96w). With two or more it is the usual picker. */
  readonly intro?: boolean;
  /** settings.js' login check on the picker's navigator (step 96u3). Without it there is no "Forgot your PIN?". */
  readonly loadCheck?: (nav: Navigator) => Promise<StartPinCheck>;
  /** Where a failed call is told (default: `console.warn`). */
  readonly warn?: (message: string, detail: unknown) => void;
  /** Finds the name's input (tests); default `document.getElementById`. */
  readonly find?: TextEditorOptions['find'];
  /** A new viewer's id (tests); default random. */
  readonly newId?: () => string;
}

export interface Who {
  readonly nav: Navigator;
  readonly binding: FocusBinding;
  /** The tiles' screen, under whatever is on top. */
  readonly home: Screen;
  /** "Forgot your PIN?" and its login check, loaded when first asked for (step 96u3); `null`: no button. */
  readonly check: LazyFile<StartPinCheck> | null;
  /** A new PIN was kept here. */
  readonly changedPin: ReadonlySignal<boolean>;
  /** The tiles: the profile's viewers, the main one first (then "+ Add" while there is room). */
  readonly viewers: ReadonlySignal<readonly Viewer[]>;
  /** The new viewer's name form, a screen on `nav` (step 96v). */
  readonly form: NameForm;
  /** The form renames the intro's viewer; else it names a new one. */
  readonly renaming: ReadonlySignal<boolean>;
  /** The last new viewer was not added, or the intro's rename not kept. */
  readonly failed: ReadonlySignal<boolean>;
  /** The intro shows: one viewer, "Start watching" under its tile (step 96w). */
  readonly intro: ReadonlySignal<boolean>;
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
  const { engine } = options;
  /** The profile the start goes on with as the viewer stored: read again once a viewer was added. */
  let profile = options.profile;
  const warn = options.warn ?? ((message: string, detail: unknown) => console.warn(message, detail));
  const viewers = signal<readonly Viewer[]>(viewersOf(profile.doc));
  const chosen = options.chosen === true;
  /** An adult needs the PIN here (step 96u). */
  const asks = !chosen && asksAtStart(profile.doc);
  const ready = signal(false);
  const stored = signal(MAIN_VIEWER);
  const busy = signal(false);
  const changedPin = signal(false);
  const failed = signal(false);
  const renaming = signal(false);
  const intro = signal(options.intro === true && viewers.peek().length < 2);
  /** The stored viewer's tile. */
  let storedAt = 0;
  let disposed = false;
  let settle: (value: LoadedProfile) => void = () => undefined;
  const done = new Promise<LoadedProfile>((resolve) => {
    settle = resolve;
  });
  /** The pad's check: a switch, or the PIN for "+ Add". */
  let tried: (pin: string) => Promise<{ result: 'ok' | 'wrong' | 'wait' | 'no-pin'; waitMs: number }> = (pin) => engine.checkPin(pin);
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

  /** A PIN that a tile here can ask for: at the start, or on leaving the kids viewer stored. */
  const loadCheck = parentalOf(profile.doc).pin !== null && (asks || profile.kids === true) ? options.loadCheck : undefined;
  /** The button under the tiles: "Start watching" in the intro, "Forgot your PIN?" where one may be asked (never both: one viewer is asked none). */
  const under = intro.peek() ? WHO_START : loadCheck === undefined ? null : WHO_FORGOT;
  /** The tiles' zone: a viewer each, then "+ Add" while there is room. */
  const tiles = (): ZoneSpec => ({ kind: 'list', id: WHO_ZONE, axis: 'horizontal', count: Math.min(viewers.peek().length + 1, MAX_VIEWERS), ...(under === null ? {} : { neighbours: { down: under } }) });
  const button = (id: string, count: number): ZoneSpec => ({ kind: 'list', id, axis: 'horizontal', count, neighbours: { up: WHO_ZONE } });
  const zones: ZoneSpec[] = [tiles()];
  if (under !== null) zones.push(button(under, 1));

  const nav: Navigator = createNavigator({
    root: {
      id: WHO_SCREEN,
      zones,
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        // (While a switch is with the worker, its answer decides.)
        if (!busy.peek()) goOn();
        return true;
      },
      onSelect: (focus) => {
        if (focus.zone === WHO_FORGOT) forgot();
        else if (focus.zone === WHO_START) pick(0);
        else if (focus.index === viewers.peek().length) add();
        else if (intro.peek()) rename();
        else pick(focus.index);
      },
    },
    rootBack: 'platform-back',
    exit: () => undefined,
    exitDialog: () => undefined,
  });
  const binding = bindFocus(nav);
  const home = nav.top;
  const check = loadCheck === undefined ? null : createLazyFile<StartPinCheck>({ nav, id: CHECK_LOADING, load: () => loadCheck(nav) });

  const parental = createParental({
    nav,
    engine: {
      lockState: () => engine.lockState(),
      unlock: (pin) => engine.unlock(pin),
      // (Only `forgot` opens the pad for a new PIN, after the login check's match.)
      setPin: (pin) => engine.setPin(pin, true),
      relock: () => engine.relock(),
      checkPin: (pin) => tried(pin),
    },
    changed: () => undefined,
    restart: () => undefined,
  });

  /** The PIN for viewer `id`. The pad's check is the switch: `wrong` and `wait` stay on the pad; anything else goes on (`ok`, or `no-viewer`: the profile read then is the stored viewer's). */
  const ask = (id: string): void => {
    tried = (pin) =>
      engine.setViewer(id, pin, chosen).then((answer) => {
        gone = answer.result === 'no-viewer';
        return { result: answer.result === 'wrong' || answer.result === 'wait' ? answer.result : 'ok', waitMs: answer.waitMs };
      });
    parental.ask(reread);
  };

  const closeForm = (): void => {
    form.close();
    nav.pop();
  };
  const form = createNameForm({ nav, platform: options.platform, back: closeForm, find: options.find });

  /** A viewer's change `sent` to the worker: then the profile read again (a read that failed: `patched` makes the tiles as they were sent), the focus on the last tile. */
  const change = (sent: Promise<boolean>, patched: (list: Viewer[]) => Viewer[], message: string): void => {
    failed.value = false;
    busy.value = true;
    sent
      .then((ok) => (ok ? engine.profile().catch(() => null) : undefined))
      .then(
        (read) => {
          busy.value = false;
          if (disposed) return;
          failed.value = read === undefined;
          if (read === undefined) return;
          if (read !== null) profile = read;
          const list = patched(viewersOf(profile.doc));
          viewers.value = list;
          if (intro.peek() && list.length > 1) {
            intro.value = false;
            home.update(button(WHO_START, 0));
          }
          home.update(tiles());
          home.focus(WHO_ZONE, list.length - 1);
        },
        (error: unknown) => {
          busy.value = false;
          failed.value = true;
          warn(message, error);
        },
      );
  };

  /** The form's "Save": the viewer is added, and its tile takes the focus. */
  const send = (name: string | null, pin: string | undefined): void => {
    const added = { id: (options.newId ?? randomId)(), name, colour: freeColour(viewers.peek()) };
    change(
      engine.addViewer(added, pin).then((answer) => answer.result === 'ok'),
      (list) => (list.some((v) => v.id === added.id) ? list : list.concat({ ...added, kind: 'adult' })),
      'The viewer could not be added',
    );
  };

  /** OK on the intro's tile: its name. */
  const rename = (): void => {
    const me = viewers.peek()[0];
    if (me === undefined || !ready.peek() || busy.peek()) return;
    renaming.value = true;
    form.open(me.name, (name) => {
      closeForm();
      if (name === me.name) return;
      change(
        engine.editProfile({ kind: 'viewer', change: { op: 'name', id: me.id, name } }),
        (list) => list.map((v) => (v.id === me.id ? { ...v, name } : v)),
        'The viewer could not be renamed',
      );
    });
  };

  /** "+ Add": the PIN where the household has one and a kids viewer, then the name. */
  const add = (): void => {
    if (!ready.peek() || busy.peek()) return;
    failed.value = false;
    let given: string | undefined;
    const name = (): void => {
      renaming.value = false;
      form.open(null, (typed) => {
        closeForm();
        send(typed, given);
      });
    };
    if (parentalOf(profile.doc).pin === null || !viewers.peek().some((v) => v.kind === 'kids')) {
      name();
      return;
    }
    tried = (pin) => {
      given = pin;
      return engine.checkPin(pin);
    };
    parental.ask(name);
  };

  const forgot = (): void => {
    if (check === null || !ready.peek() || busy.peek()) return;
    check.use((file) =>
      file.check.run(() =>
        parental.choose(() => {
          changedPin.value = true;
          home.focus(WHO_ZONE, storedAt);
        }),
      ),
    );
  };

  const pick = (index: number): void => {
    const to = viewers.peek()[index];
    if (to === undefined || !ready.peek() || busy.peek()) return;
    if (to.id === stored.peek() && free && (!asks || to.kind === 'kids')) {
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

  const list = viewers.peek();
  if (list.length < 2 && !intro.peek()) finish(profile);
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
        for (let i = 0; i < list.length; i += 1) if (list[i]!.id === id) at = i;
        stored.value = list[at]!.id;
        storedAt = at;
        if (intro.peek()) {
          home.focus(WHO_START, 0);
          engine.editProfile({ kind: 'tip', id: WHO_INTRO }).catch((error: unknown) => warn('The intro could not be marked as shown', error));
        } else home.focus(WHO_ZONE, at);
        ready.value = true;
      });
  }

  return {
    nav,
    binding,
    home,
    check,
    changedPin,
    viewers,
    form,
    renaming,
    failed,
    intro,
    language: startPoint(profile).language,
    ready,
    stored,
    busy,
    parental,
    done,
    dispose() {
      disposed = true;
      form.close();
      parental.dispose();
      check?.loaded.peek()?.dispose();
      binding.dispose();
    },
  };
}
