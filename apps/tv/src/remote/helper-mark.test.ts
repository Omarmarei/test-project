import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { ConnectedHelper } from '../lazy/helper-link';
import { HELPER_MARK_MAX, HelperMarkView } from './HelperMark';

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
