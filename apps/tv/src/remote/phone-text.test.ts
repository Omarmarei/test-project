import type { VNode } from 'preact';
import type { RelayField } from '@lablo/data/client';
import type { RelayFieldInput } from '@lablo/protocol/relay-frames';
import { RELAY_FIELD_INPUTS, RELAY_NAME_MAX_CHARS, RELAY_TEXT_MAX_CHARS } from '@lablo/protocol/relay-frames';
import type { Intent } from '@lablo/platform-api';
import type { TextFieldKind } from '@lablo/ui';
import { KIND_ATTRIBUTE, TextField } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import type { FieldDocument, FieldNode } from './phone-text';
import { FIELD_CLASS, FIELD_INPUT_CLASS, FIELD_KIND_ATTRIBUTE, FIELD_LABEL_CLASS, FOCUSED_CLASS, PHONE_LABEL_MAX, PHONE_TEXT_MAX, createPhoneText, findField } from './phone-text';

/**
 * A phone's typing on the TV (RELAY step 78c) over a fake document and navigator: the field found by
 * `TextField`'s classes, what the phone is told and when, and where its text goes.
 */

type Props = Record<string, unknown> & { children?: unknown };
function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  out.push(node as VNode);
  walk(((node as VNode).props as Props).children, out);
  return out;
}
const classOf = (v: VNode): string => String((v.props as Props)['class'] ?? '');

/** Exactly equal types (both ways). */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

describe("the TV's field, as ui draws it", () => {
  it("the field inputs are 'none' and ui's TextFieldKind, the caps protocol's", () => {
    const pinned: Same<Exclude<RelayFieldInput, 'none'>, TextFieldKind> = true;
    expect(pinned).toBe(true);
    const kinds: readonly TextFieldKind[] = ['text', 'url', 'password', 'tel'];
    expect(RELAY_FIELD_INPUTS).toEqual(['none', ...kinds]);
    expect(PHONE_TEXT_MAX).toBe(RELAY_TEXT_MAX_CHARS);
    expect(PHONE_LABEL_MAX).toBe(RELAY_NAME_MAX_CHARS);
  });

  it("finds TextField's box by its focus class, and its input and label inside", () => {
    const drawn = (state: 'focused' | 'memory' | 'idle'): VNode[] => walk(TextField({ id: 'server', label: 'Server address', value: 'http://', kind: 'url', maxLength: 40, state }));
    const focused = drawn('focused');
    const box = focused.filter((v) => classOf(v).split(' ').includes(FIELD_CLASS));
    expect(box).toHaveLength(1);
    expect(classOf(box[0]!).split(' ')).toContain(FOCUSED_CLASS);
    const inside = walk((box[0]!.props as Props).children);
    const input = inside.filter((v) => classOf(v) === FIELD_INPUT_CLASS);
    expect(input.map((v) => [v.type, (v.props as Props)['type'], (v.props as Props)['maxLength'], (v.props as Props)['value']])).toEqual([['input', 'url', 40, 'http://']]);
    const label = inside.filter((v) => classOf(v) === FIELD_LABEL_CLASS);
    expect(label.map((v) => (v.props as Props).children)).toEqual(['Server address']);
    for (const state of ['memory', 'idle'] as const) expect(drawn(state).some((v) => classOf(v).split(' ').includes(FOCUSED_CLASS))).toBe(false);
  });
});

/** The parts of an `<input>` the router touches. */
class FakeInput implements FieldNode {
  readonly textContent = null;
  value: string;
  events: Array<{ type: string; bubbles: boolean }> = [];
  blurs = 0;
  /** What the document hears of an event (its capture listeners). */
  doc: FakeDocument | null = null;
  constructor(
    readonly type = 'text',
    value = '',
    readonly maxLength = -1,
  ) {
    this.value = value;
  }
  querySelector(): FieldNode | null {
    return null;
  }
  dispatchEvent(event: Event): boolean {
    this.events.push({ type: event.type, bubbles: event.bubbles });
    this.doc?.hear(event.type);
    return true;
  }
  blur(): void {
    this.blurs += 1;
  }
}

/** A password shown as text (TextField's `revealed`, step 96f2): `type="text"`, `data-kind="password"`. */
class ShownPassword extends FakeInput {
  constructor(value: string, maxLength: number) {
    super('text', value, maxLength);
  }
  getAttribute(name: string): string | null {
    return name === FIELD_KIND_ATTRIBUTE ? 'password' : null;
  }
}

/** A `TextField`'s box: its input and its label. */
class FakeBox implements FieldNode {
  readonly textContent = null;
  constructor(
    readonly input: FakeInput,
    readonly label: string | null = 'Name',
  ) {}
  querySelector(selector: string): FieldNode | null {
    if (selector === '.z-field__input') return this.input;
    if (selector === '.z-field__label') return this.label === null ? null : { textContent: this.label, querySelector: () => null };
    return null;
  }
}

class FakeDocument implements FieldDocument {
  focused: FakeBox | null = null;
  activeElement: unknown = null;
  listeners: Array<() => void> = [];
  querySelector(selector: string): FieldNode | null {
    return selector === '.z-field.is-focused' ? this.focused : null;
  }
  addEventListener(type: 'input', listener: () => void, capture: boolean): void {
    expect([type, capture]).toEqual(['input', true]);
    this.listeners.push(listener);
  }
  removeEventListener(type: 'input', listener: () => void, capture: boolean): void {
    expect([type, capture]).toEqual(['input', true]);
    this.listeners = this.listeners.filter((l) => l !== listener);
  }
  hear(type: string): void {
    if (type === 'input') for (const l of this.listeners.slice()) l();
  }
  /** Focuses a new field: its box and input. */
  focus(input: FakeInput, label: string | null = 'Name'): FakeInput {
    input.doc = this;
    this.focused = new FakeBox(input, label);
    return input;
  }
}

class FakeTimers {
  private seq = 0;
  due: Array<{ id: number; ms: number; run: () => void }> = [];
  set = (run: () => void, ms: number): number => {
    const id = ++this.seq;
    this.due.push({ id, ms, run });
    return id;
  };
  clear = (handle: unknown): void => {
    this.due = this.due.filter((d) => d.id !== handle);
  };
  fire(): void {
    const now = this.due;
    this.due = [];
    for (const d of now) d.run();
  }
}

function setup() {
  const doc = new FakeDocument();
  const timers = new FakeTimers();
  const navListeners: Array<() => void> = [];
  const moves: Intent[] = [];
  const order: string[] = [];
  const keyboard = { isOpen: false, dismissed: 0, dismiss: () => undefined as void };
  keyboard.dismiss = () => {
    keyboard.dismissed += 1;
    keyboard.isOpen = false;
  };
  const state = { free: true };
  const text = createPhoneText({
    nav: {
      subscribe: (listener) => {
        const l = listener as () => void;
        navListeners.push(l);
        return () => navListeners.splice(navListeners.indexOf(l), 1);
      },
      handle: (intent) => {
        moves.push(intent);
        order.push('move');
        return 'moved';
      },
    },
    free: () => state.free,
    keyboard: () => keyboard,
    activity: () => order.push('activity'),
    doc: () => doc,
    timers,
  });
  const sent: RelayField[] = [];
  const navMoved = (): void => {
    for (const l of navListeners.slice()) l();
  };
  const start = (): void => text.start((field) => sent.push(field));
  return { doc, timers, text, sent, start, navMoved, navListeners, moves, order, keyboard, state };
}

describe('the field the phone hears', () => {
  it('is said at the start: the kind, the label, the value and the max (2048 for none)', () => {
    const t = setup();
    t.doc.focus(new FakeInput('url', 'http://a.example', -1), 'Server address');
    t.start();
    expect(t.sent).toEqual([{ f: 1, input: 'url', label: 'Server address', value: 'http://a.example', max: 2048 }]);
  });

  it("is 'none' with nothing focused, a field without an input or a label reading as such", () => {
    const t = setup();
    t.start();
    expect(t.sent).toEqual([{ f: 1, input: 'none', label: '', value: '', max: 0 }]);
    expect(findField({ ...t.doc, querySelector: () => ({ querySelector: () => null, textContent: null }) } as unknown as FieldDocument).kind).toBe('none');
    t.doc.focus(new FakeInput('text', 'a', 10), null);
    expect(findField(t.doc)).toMatchObject({ kind: 'text', label: '', value: 'a', max: 10 });
  });

  it('reads an unknown input type as text, and cuts a label at 256 and a value at 2048', () => {
    const t = setup();
    t.doc.focus(new FakeInput('search', 'v'.repeat(3000), 5000), 'l'.repeat(300));
    t.start();
    expect(t.sent[0]).toEqual({ f: 1, input: 'text', label: 'l'.repeat(256), value: 'v'.repeat(2048), max: 2048 });
  });

  it("never sends a password's value, but says when it changed", () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('password', 'secret', 64), 'Password');
    t.start();
    input.value = 'secret2';
    t.doc.hear('input');
    t.timers.fire();
    expect(t.sent).toEqual([
      { f: 1, input: 'password', label: 'Password', value: '', max: 64 },
      { f: 2, input: 'password', label: 'Password', value: '', max: 64 },
    ]);
  });

  it("never sends a password shown as text either: its data-kind says password (step 96f2, S4)", () => {
    // The attribute TextField writes is the one read here (remote.js keeps its own copy).
    expect(FIELD_KIND_ATTRIBUTE).toBe(KIND_ATTRIBUTE);
    const drawn = walk(TextField({ id: 'p', label: 'Password', value: 'Pa55', kind: 'password', revealed: true, state: 'focused' }));
    const input = drawn.find((v) => classOf(v) === FIELD_INPUT_CLASS)!;
    expect([(input.props as Props)['type'], (input.props as Props)[FIELD_KIND_ATTRIBUTE]]).toEqual(['text', 'password']);
    const t = setup();
    const shown = t.doc.focus(new ShownPassword('Pa55', 64), 'Password');
    t.start();
    shown.value = 'Pa556';
    t.doc.hear('input');
    t.timers.fire();
    expect(t.sent).toEqual([
      { f: 1, input: 'password', label: 'Password', value: '', max: 64 },
      { f: 2, input: 'password', label: 'Password', value: '', max: 64 },
    ]);
  });

  it('after a focus change, on the next task (once painted), once for many, and only when it changed', () => {
    const t = setup();
    t.start();
    t.doc.focus(new FakeInput('text', 'x', 40), 'Search');
    t.navMoved();
    t.navMoved();
    expect(t.sent).toHaveLength(1);
    expect(t.timers.due.map((d) => d.ms)).toEqual([0]);
    t.timers.fire();
    expect(t.sent[1]).toEqual({ f: 2, input: 'text', label: 'Search', value: 'x', max: 40 });
    t.navMoved();
    t.timers.fire();
    expect(t.sent).toHaveLength(2);
    t.doc.focused = null;
    t.navMoved();
    t.timers.fire();
    expect(t.sent[2]).toEqual({ f: 3, input: 'none', label: '', value: '', max: 0 });
  });

  it('takes another input like the last, a new label or a new max as a new field', () => {
    const t = setup();
    t.start();
    t.doc.focus(new FakeInput('text', '', 40), 'Server');
    t.navMoved();
    t.timers.fire();
    expect(t.sent.at(-1)).toEqual({ f: 2, input: 'text', label: 'Server', value: '', max: 40 });
    // A form's next field, all else the same: a text for field 2 must not land in it.
    const next = t.doc.focus(new FakeInput('text', '', 40), 'Server');
    t.navMoved();
    t.timers.fire();
    expect(t.sent.at(-1)).toEqual({ f: 3, input: 'text', label: 'Server', value: '', max: 40 });
    expect(t.text.type(2, 'a', false)).toBe('missing');
    // The same input under a new label, then with a new max.
    t.doc.focused = new FakeBox(next, 'Address');
    t.navMoved();
    t.timers.fire();
    expect(t.sent.at(-1)).toEqual({ f: 4, input: 'text', label: 'Address', value: '', max: 40 });
    (next as { maxLength: number }).maxLength = 20;
    t.navMoved();
    t.timers.fire();
    expect(t.sent.at(-1)).toEqual({ f: 5, input: 'text', label: 'Address', value: '', max: 20 });
    expect(t.sent).toHaveLength(5);
  });

  it("after the TV's keyboard types (an input event), with the new value", () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', 'ne', 40), 'Search');
    t.start();
    input.value = 'new';
    t.doc.hear('input');
    expect(t.sent).toHaveLength(1);
    t.timers.fire();
    expect(t.sent[1]).toEqual({ f: 2, input: 'text', label: 'Search', value: 'new', max: 40 });
  });

  it('again when the phone comes back, as a new field, and never once stopped', () => {
    const t = setup();
    t.doc.focus(new FakeInput('text', 'a', 40));
    t.text.again();
    expect(t.sent).toEqual([]);
    t.start();
    t.text.again();
    expect(t.sent.map((s) => s.f)).toEqual([1, 2]);
    t.text.stop();
    t.text.again();
    expect(t.sent).toHaveLength(2);
  });

  it('stops: the navigator and the document unheard, the waiting check dropped', () => {
    const t = setup();
    t.start();
    expect([t.navListeners.length, t.doc.listeners.length]).toEqual([1, 1]);
    t.navMoved();
    t.text.stop();
    expect([t.navListeners.length, t.doc.listeners.length, t.timers.due.length]).toEqual([0, 0, 0]);
    t.text.stop();
    expect(t.text.type(1, 'a', false)).toBe('refused');
  });

  it('a new start stops the one before: one listener each, the numbers going on', () => {
    const t = setup();
    t.start();
    t.start();
    expect([t.navListeners.length, t.doc.listeners.length]).toEqual([1, 1]);
    expect(t.sent.map((s) => s.f)).toEqual([1, 2]);
  });
});

describe("a phone's text", () => {
  it('goes into the field as typed: its value, one input event that bubbles, the activity; the phone not told', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', 'ne', 40), 'Search');
    t.start();
    expect(t.text.type(1, 'news', false)).toBeNull();
    expect(input.value).toBe('news');
    expect(input.events).toEqual([{ type: 'input', bubbles: true }]);
    expect(t.order).toEqual(['activity']);
    expect(t.moves).toEqual([]);
    t.timers.fire();
    expect(t.sent).toHaveLength(1);
    expect(t.text.type(1, 'news!', false)).toBeNull();
  });

  it('tells the phone when the screen rewrote what was typed', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', '', 40));
    t.start();
    t.text.type(1, 'abc', false);
    input.value = 'ABC';
    t.timers.fire();
    expect(t.sent[1]).toMatchObject({ f: 2, value: 'ABC' });
  });

  it('sends no event for the same text, and keeps the text for null', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('password', 'secret', 64));
    t.start();
    expect(t.text.type(1, null, false)).toBeNull();
    expect(t.text.type(1, 'secret', false)).toBeNull();
    expect([input.value, input.events.length]).toEqual(['secret', 0]);
    expect(t.order).toEqual(['activity', 'activity']);
  });

  it('is cut to the field\'s max', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('tel', '', 4));
    t.start();
    t.text.type(1, '123456', false);
    expect(input.value).toBe('1234');
  });

  it('moves the focus down on done, after the activity, as the keyboard\'s Done does', () => {
    const t = setup();
    t.doc.focus(new FakeInput('text', '', 40));
    t.start();
    expect(t.text.type(1, 'a', true)).toBeNull();
    expect(t.moves).toEqual(['DOWN']);
    expect(t.order).toEqual(['activity', 'move']);
    expect(t.text.type(1, null, true)).toBeNull();
    expect(t.moves).toEqual(['DOWN', 'DOWN']);
  });

  it("closes the app's keyboard on the field as Back does, or takes the DOM focus from the TV's own", () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', '', 40));
    t.start();
    t.keyboard.isOpen = true;
    t.doc.activeElement = input;
    t.text.type(1, 'a', false);
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 0]);
    t.text.type(1, 'ab', false);
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 1]);
    t.doc.activeElement = null;
    t.text.type(1, 'abc', false);
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 1]);
  });

  it("closeKeyboard closes the keyboard the same way for a phone's pick (step 78d), with no phone taken too", () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', '', 40));
    t.keyboard.isOpen = true;
    t.doc.activeElement = input;
    t.text.closeKeyboard();
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 0]);
    t.text.closeKeyboard();
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 1]);
    // The DOM focus elsewhere, or no field focused: nothing to close.
    t.doc.activeElement = {};
    t.text.closeKeyboard();
    t.doc.activeElement = input;
    t.doc.focused = null;
    t.text.closeKeyboard();
    expect([t.keyboard.dismissed, input.blurs]).toEqual([1, 1]);
    expect(t.sent).toEqual([]);
  });

  it('is refused under the gate, an alert or while hidden: nothing changes', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', '', 40));
    t.start();
    t.state.free = false;
    t.keyboard.isOpen = true;
    expect(t.text.type(1, 'a', true)).toBe('refused');
    expect([input.value, t.keyboard.dismissed, t.order.length]).toEqual(['', 0, 0]);
  });

  it('is missing for an older field, or with no field: nothing changes', () => {
    const t = setup();
    const input = t.doc.focus(new FakeInput('text', '', 40));
    t.start();
    t.text.again();
    expect(t.text.type(1, 'a', true)).toBe('missing');
    expect(t.text.type(3, 'a', true)).toBe('missing');
    expect([input.value, t.order.length]).toEqual(['', 0]);
    t.doc.focused = null;
    t.navMoved();
    t.timers.fire();
    expect(t.text.type(3, 'a', true)).toBe('missing');
    expect(t.order.length).toBe(0);
  });

  it('is missing when the field changed before the TV said so, and the TV says so then', () => {
    const t = setup();
    const first = t.doc.focus(new FakeInput('text', '', 40), 'Server');
    t.start();
    const next = t.doc.focus(new FakeInput('text', 'me', 40), 'User');
    expect(t.text.type(1, 'a', false)).toBe('missing');
    expect([first.value, next.value]).toEqual(['', 'me']);
    expect(t.sent[1]).toEqual({ f: 2, input: 'text', label: 'User', value: 'me', max: 40 });
    expect(t.text.type(2, 'mel', false)).toBeNull();
    expect(next.value).toBe('mel');
  });
});
