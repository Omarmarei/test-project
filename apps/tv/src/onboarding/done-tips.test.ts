import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { DoneTips } from './OnboardingApp';

// RELAY step 96j1 (ux-pass L1): setup's done screen ends with "Good to know", the three keys that matter on day one.

type Props = Record<string, unknown> & { children?: unknown };

/** The drawn tree, with every function component called. */
function walk(node: unknown, out: VNode[] = []): VNode[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return out;
  const v = node as VNode;
  if (typeof v.type === 'function') return walk((v.type as (p: unknown) => unknown)(v.props), out);
  out.push(v);
  walk((v.props as Props).children, out);
  return out;
}
const props = (v: VNode): Props => v.props as Props;
function walkText(node: unknown): string {
  if (Array.isArray(node)) return node.map(walkText).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node !== null && typeof node === 'object' && 'props' in node) return walkText((node as VNode<Props>).props.children);
  return '';
}

describe('DoneTips', () => {
  it('lists OK, Green and Blue, each beside what it does', () => {
    const nodes = walk(DoneTips({ i18n: appI18n('en-US', { isolate: false }) }));
    expect(props(nodes[0]!)['data-testid']).toBe('done-tips');
    const items = nodes.filter((v) => v.type === 'li');
    expect(items.map((v) => props(v)['data-key'])).toEqual(['ok', 'green', 'blue']);
    expect(items.map((v) => walkText(props(v).children))).toEqual(['OKWatch a channel', 'Open the guide', 'Search']);
    expect(walkText(nodes[0]!)).toContain('Good to know');
  });

  it('speaks the screen’s language', () => {
    const nodes = walk(DoneTips({ i18n: appI18n('ar-SA', { isolate: false }) }));
    const items = nodes.filter((v) => v.type === 'li');
    expect(items.map((v) => walkText(props(v).children))).toEqual(['موافقمشاهدة قناة','فتح دليل البرامج', 'البحث']);
  });
});
