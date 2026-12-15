import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { ConnectedHelper } from '../lazy/helper-link';
import { HELPER_MARK_MAX, HelperMarkView, watchLang } from './HelperMark';

/**
 * The helper's mark as drawn (RELAY step 79b3b): nothing with no helper, else a line per connected
 * helper ("‹name› is connected", the name isolated as an argument), at most three, in the order
 * they came. (The live region around it is main's root, in the page from the start.)
 */

type Props = Record<string, unknown> & { children?: unknown };

function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const byTestId = (root: unknown, id: string): VNode[] => walk(root).filter((v) => (v.props as Props)['data-testid'] === id);
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || typeof node !== 'object' || !('props' in node)) return '';
  return textOf(((node as VNode).props as Props).children);
};
const propsOf = (node: VNode | undefined): Props => (node === undefined ? {} : (node.props as Props));

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });
const helper = (id: number, name: string): ConnectedHelper => ({ id, phone: `p${id}`, name });

describe("the helper's mark as drawn (RELAY step 79b3b)", () => {
  it('draws nothing with no helper', () => {
    expect(HelperMarkView({ i18n: en, helpers: [] })).toBeNull();
  });

  it('says "‹name› is connected" on a line per helper, in the order they came', () => {
    const mark = HelperMarkView({ i18n: en, helpers: [helper(4, 'Sara’s phone'), helper(2, 'هاتف هدى')] })!;
    expect(propsOf(mark)).toMatchObject({ class: 'helper-mark', 'data-testid': 'helper-mark', 'data-count': 2 });
    const lines = byTestId(mark, 'helper-mark-line');
    expect(lines.map(textOf)).toEqual(['Sara’s phone is connected', 'هاتف هدى is connected']);
    expect(lines.map((line) => propsOf(line)['data-phone'])).toEqual(['p4', 'p2']);
    expect(lines.map((line) => propsOf(line).class)).toEqual(['helper-mark__line', 'helper-mark__line']);
    // Keyed by the session, so a line that stays keeps its element when another goes.
    expect(lines.map((line) => line.key)).toEqual([4, 2]);
  });

  it('says "Type on your phone" under the helpers, or alone (step 96x)', () => {
    const alone = HelperMarkView({ i18n: en, helpers: [], typing: true })!;
    expect(byTestId(alone, 'phone-typing').map(textOf)).toEqual(['Type on your phone']);
    expect(byTestId(alone, 'helper-mark-line')).toEqual([]);
    const both = HelperMarkView({ i18n: en, helpers: [helper(4, 'Sara')], typing: true })!;
    expect([byTestId(both, 'helper-mark-line').length, byTestId(both, 'phone-typing').length]).toEqual([1, 1]);
    expect(byTestId(HelperMarkView({ i18n: en, helpers: [helper(4, 'Sara')] }), 'phone-typing')).toEqual([]);
  });

  it('says the sound is off by the phone, under the helpers or alone (step 96x)', () => {
    const alone = HelperMarkView({ i18n: en, helpers: [], muted: true })!;
    expect(byTestId(alone, 'phone-muted').map(textOf)).toEqual(['Sound turned off from the phone']);
    expect([byTestId(alone, 'helper-mark-line'), byTestId(alone, 'phone-typing')]).toEqual([[], []]);
    const all = HelperMarkView({ i18n: en, helpers: [helper(4, 'Sara')], typing: true, muted: true })!;
    expect(['helper-mark-line', 'phone-typing', 'phone-muted'].map((id) => byTestId(all, id).length)).toEqual([1, 1, 1]);
    expect(byTestId(HelperMarkView({ i18n: en, helpers: [helper(4, 'Sara')], typing: true }), 'phone-muted')).toEqual([]);
  });

  it('says it in Arabic', () => {
    const mark = HelperMarkView({ i18n: ar, helpers: [helper(1, 'Sara')] })!;
    expect(byTestId(mark, 'helper-mark-line').map(textOf)).toEqual(['Sara متصل']);
  });

  it('isolates the name in the app (an argument: core’s isolateText)', () => {
    const isolating = appI18n('ar-SA');
    const mark = HelperMarkView({ i18n: isolating, helpers: [helper(1, 'Sara 2')] })!;
    const text = textOf(byTestId(mark, 'helper-mark-line')[0]);
    expect(text).toBe(isolating.t('remote.helperConnected', { name: 'Sara 2' }));
    expect(text).not.toBe('Sara 2 متصل');
  });

  it(`draws at most ${HELPER_MARK_MAX} lines (the listener's rooms)`, () => {
    expect(HELPER_MARK_MAX).toBe(3);
    const mark = HelperMarkView({ i18n: en, helpers: [helper(1, 'A'), helper(2, 'B'), helper(3, 'C'), helper(4, 'D')] })!;
    expect(byTestId(mark, 'helper-mark-line').map(textOf)).toEqual(['A is connected', 'B is connected', 'C is connected']);
    expect(propsOf(mark)).toMatchObject({ 'data-count': 3 });
  });
});

describe("the helper's mark follows the page's language (RELAY step 79d2)", () => {
  /** A MutationObserver stand-in: what it watches, and a way to fire it. */
  function observers() {
    const made: Array<{ fire: () => void; watched: Array<[unknown, MutationObserverInit | undefined]>; stopped: number }> = [];
    class Fake {
      readonly entry: (typeof made)[number];
      constructor(callback: () => void) {
        this.entry = { fire: callback, watched: [], stopped: 0 };
        made.push(this.entry);
      }
      observe(target: unknown, init?: MutationObserverInit): void {
        this.entry.watched.push([target, init]);
      }
      disconnect(): void {
        this.entry.stopped += 1;
      }
    }
    return { made, Observer: Fake as unknown as typeof MutationObserver };
  }

  it("hears each change of the root's `lang` (a switch in Settings, or a helper's) until stopped", () => {
    const { made, Observer } = observers();
    const root = { lang: 'en-US' } as HTMLElement;
    const heard: string[] = [];
    const stop = watchLang(root, (lang) => heard.push(lang), Observer);
    expect(made).toHaveLength(1);
    expect(made[0]!.watched).toEqual([[root, { attributes: true, attributeFilter: ['lang'] }]]);
    (root as { lang: string }).lang = 'ar-US';
    made[0]!.fire();
    (root as { lang: string }).lang = 'en-US';
    made[0]!.fire();
    expect(heard).toEqual(['ar-US', 'en-US']);
    expect(made[0]!.stopped).toBe(0);
    stop();
    expect(made[0]!.stopped).toBe(1);
  });
});
