import type { RelayField } from '@lablo/data/client';
import type { RelayAckReason, RelayFieldInput } from '@lablo/protocol/relay-frames';
import type { Navigator } from '@lablo/ui';
import type { SchedulerTimers } from '../data/refresh-scheduler';

/**
 * A phone's typing on the TV (RELAY step 78c, ADR-017 "A phone's text"): the phone gets the field the
 * TV's focus is on, and its text goes into that field as the app's own keyboard types.
 *
 * - **The TV's field** is the text field (ui's `TextField`) the focus engine draws focused: only the
 *   top screen's active zone is `focused`, so there is at most one. It is found in the DOM, so main.js
 *   needs no watcher; phone-text.test.ts holds the class names to `TextField`'s.
 * - **What the phone is told** (`field`): at the take, after each focus change of the live
 *   navigator (on the next task, once Preact has painted), after each `input` event the phone's own
 *   text didn't cause (the TV's keyboard typing), and again when the phone comes back to the room
 *   (the relay drops a frame to an empty seat). Each `field` has a new number `f`. A password's value
 *   never goes: the QR's phone is anyone who saw the TV's screen, and the TV never shows a stored one.
 * - **A phone's text** is refused where a key would be (the gate, the app hidden) and under an
 *   alert; it is `missing` when no field has the focus or the field changed since `f` (it would land
 *   in another field). Otherwise the TV's keyboard on the field closes as Back closes it (the edit
 *   ends, its text kept), the text goes in (the input's value, then an `input` event the field's
 *   `onInput` reads), and `done` moves the focus down, as the keyboard's Done does.
 */

/** ui's `TextField`: the field's box, its focus class, its input and its label (phone-text.test.ts pins them). */
export const FIELD_CLASS = 'z-field';
export const FOCUSED_CLASS = 'is-focused';
export const FIELD_INPUT_CLASS = 'z-field__input';
export const FIELD_LABEL_CLASS = 'z-field__label';
/** protocol's `RELAY_TEXT_MAX_CHARS` and `RELAY_NAME_MAX_CHARS` (zod stays out of remote.js; the test pins them). */
export const PHONE_TEXT_MAX = 2048;
export const PHONE_LABEL_MAX = 256;

/** The parts of the field's `<input>` read and written here. */
export interface FieldInput {
  value: string;
  readonly type: string;
  /** `data-kind`: a password shown as text at first start is still a password here (step 96f2). */
  getAttribute?(name: string): string | null;
  /** -1 when the field has none. */
  readonly maxLength: number;
  dispatchEvent(event: Event): boolean;
  blur(): void;
}

/** The parts of an element the field is found with. */
export interface FieldNode {
  querySelector(selector: string): FieldNode | null;
  readonly textContent: string | null;
}

/** The parts of the document read here. */
export interface FieldDocument {
  querySelector(selector: string): FieldNode | null;
  readonly activeElement: unknown;
  addEventListener(type: 'input', listener: () => void, capture: boolean): void;
  removeEventListener(type: 'input', listener: () => void, capture: boolean): void;
}

/** The TV's own keyboard (ui's shared one). */
export interface TvKeyboard {
  readonly isOpen: boolean;
  /** Ends the edit as Back does (the text kept). */
  dismiss(): void;
}

export interface PhoneTextOptions {
  readonly nav: Pick<Navigator, 'subscribe' | 'handle'>;
  /** Nothing is in a phone's way: no gate, no alert, the app not hidden (`PhoneKeys.free`). */
  readonly free: () => boolean;
  readonly keyboard: () => TvKeyboard;
  /** What a remote key tells the live screen and the player. */
  readonly activity: () => void;
  readonly doc: () => FieldDocument;
  readonly timers: SchedulerTimers;
}

export interface PhoneText {
  /** A phone was taken: it hears the field now and after each change. */
  start(send: (field: RelayField) => void): void;
  /** The phone is back in the room: the field again, as a new one. */
  again(): void;
  /** No phone any more. */
  stop(): void;
  /** A phone's `text` for field `f`: null when it went in, else why not. */
  type(f: number, text: string | null, done: boolean): RelayAckReason | null;
  /** Closes the TV's keyboard on the focused field as Back does, its text kept (a phone's pick, step 78d). */
  closeKeyboard(): void;
}

/** The field as found: its input (null: no field), and what the phone is told of it. */
export interface FoundField {
  readonly input: FieldInput | null;
  readonly kind: RelayFieldInput;
  readonly label: string;
  /** The input's own value (a password's too: it is compared, never sent). */
  readonly value: string;
  readonly max: number;
}

const NONE: FoundField = { input: null, kind: 'none', label: '', value: '', max: 0 };

/**
 * The attribute a shown password names its kind with (`@lablo/ui`'s `KIND_ATTRIBUTE`, step 96f2;
 * a copy, as remote.js takes nothing from main's modules; phone-text.test.ts pins the two equal).
 */
export const FIELD_KIND_ATTRIBUTE = 'data-kind';

function kindOf(input: FieldInput): RelayFieldInput {
  const named = input.getAttribute?.(FIELD_KIND_ATTRIBUTE);
  const type = named !== undefined && named !== null && named !== '' ? named : input.type;
  return type === 'url' || type === 'password' || type === 'tel' ? type : 'text';
}

/** The field the TV's focus is on, as the DOM has it now. */
export function findField(doc: FieldDocument): FoundField {
  const box = doc.querySelector('.' + FIELD_CLASS + '.' + FOCUSED_CLASS);
  const input = box === null ? null : (box.querySelector('.' + FIELD_INPUT_CLASS) as unknown as FieldInput | null);
  if (box === null || input === null) return NONE;
  const label = box.querySelector('.' + FIELD_LABEL_CLASS);
  const max = input.maxLength >= 0 && input.maxLength < PHONE_TEXT_MAX ? input.maxLength : PHONE_TEXT_MAX;
  return { input, kind: kindOf(input), label: (label?.textContent ?? '').slice(0, PHONE_LABEL_MAX), value: input.value, max };
}

function same(a: FoundField, b: FoundField): boolean {
  return a.input === b.input && a.kind === b.kind && a.label === b.label && a.value === b.value && a.max === b.max;
}

export function createPhoneText(options: PhoneTextOptions): PhoneText {
  const { timers } = options;
  let send: ((field: RelayField) => void) | null = null;
  let known: FoundField = NONE;
  /** The last field's number. */
  let f = 0;
  let pending: unknown = null;
  let stopNav: (() => void) | null = null;

  const announce = (seen: FoundField): void => {
    known = seen;
    f += 1;
    send?.({ f, input: seen.kind, label: seen.label, value: seen.kind === 'password' ? '' : seen.value.slice(0, PHONE_TEXT_MAX), max: seen.max });
  };

  const check = (): void => {
    const seen = findField(options.doc());
    if (!same(seen, known)) announce(seen);
  };

  /** A check on the next task: Preact paints a focus change after the navigator's listeners. */
  const later = (): void => {
    if (send === null || pending !== null) return;
    pending = timers.set(() => {
      pending = null;
      check();
    }, 0);
  };

  /** The TV's keyboard gives way to the phone: the app's own ends its edit as Back does, the TV's own loses the DOM focus. */
  const closeKeyboard = (input: FieldInput | null): void => {
    const keyboard = options.keyboard();
    if (keyboard.isOpen) keyboard.dismiss();
    else if (input !== null && options.doc().activeElement === input) input.blur();
  };

  const stop = (): void => {
    if (send === null) return;
    send = null;
    stopNav?.();
    stopNav = null;
    options.doc().removeEventListener('input', later, true);
    if (pending !== null) timers.clear(pending);
    pending = null;
  };

  return {
    start(next: (field: RelayField) => void): void {
      stop();
      send = next;
      stopNav = options.nav.subscribe(later);
      // An input event (the TV's keyboard, or the phone's own text going in) is checked as a focus change is.
      options.doc().addEventListener('input', later, true);
      announce(findField(options.doc()));
    },
    again(): void {
      if (send !== null) announce(findField(options.doc()));
    },
    stop,
    type(asked: number, text: string | null, done: boolean): RelayAckReason | null {
      if (send === null || !options.free()) return 'refused';
      const seen = findField(options.doc());
      if (!same(seen, known)) {
        // The field changed before the TV said so: say it now.
        announce(seen);
        return 'missing';
      }
      const input = seen.input;
      if (input === null || asked !== f) return 'missing';
      closeKeyboard(input);
      if (text !== null) {
        const cut = text.length > seen.max ? text.slice(0, seen.max) : text;
        if (input.value !== cut) {
          input.value = cut;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        // Known as typed: the check the event brings is quiet, unless the screen rewrote it.
        known = { input, kind: seen.kind, label: seen.label, value: input.value, max: seen.max };
      }
      options.activity();
      if (done) options.nav.handle('DOWN');
      return null;
    },
    closeKeyboard(): void {
      closeKeyboard(findField(options.doc()).input);
    },
  };
}
