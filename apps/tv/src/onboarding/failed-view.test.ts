import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { FailedView } from './OnboardingApp';
import type { LoadState } from './onboarding-state';

// RELAY step 96g2 (S8): the failed screen says "your source" when no name was typed, and leads
// with the button the error needs: "Try again" when a second try may work, else "Edit details".

type Props = Record<string, unknown> & { children?: unknown };
type Failed = Extract<LoadState, { status: 'failed' | 'refused' }>;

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
const byTestId = (nodes: VNode[], id: string): VNode | undefined => nodes.find((v) => props(v)['data-testid'] === id);
function walkText(node: unknown): string {
  if (Array.isArray(node)) return node.map(walkText).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node !== null && typeof node === 'object' && 'props' in node) return walkText((node as VNode<Props>).props.children);
  return '';
}
const text = (v: VNode | undefined): string => (v === undefined ? '' : walkText(props(v).children));
const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };

const en = appI18n('en-US', { isolate: false });
const ar = appI18n('ar-SA', { isolate: false });

function draw(state: Failed, name = 'panel.test', named = false, i18n = en): VNode[] {
  return walk(FailedView({ i18n, state, name, named, item: () => ITEM }));
}

/** The variant of each button, by its class. */
function variants(nodes: VNode[]): string[] {
  return ['action-0', 'action-1'].map((id) => /z-button--(\w+)/.exec(String(props(byTestId(nodes, id)!).class))![1]!);
}

describe("onboarding's failed screen (step 96g2, S8)", () => {
  it('says "your source" with no name typed, and the name when one was', () => {
    expect(text(byTestId(draw({ status: 'failed', code: 'auth', httpStatus: null }), 'onboarding-title'))).toBe("Couldn't add your source");
    expect(text(byTestId(draw({ status: 'failed', code: 'auth', httpStatus: null }, 'Home', true), 'onboarding-title'))).toBe("Couldn't add Home");
    expect(text(byTestId(draw({ status: 'refused', refusal: { id: 'k', message: null } }), 'onboarding-title'))).toBe("Couldn't add your source");
    expect(text(byTestId(draw({ status: 'failed', code: 'auth', httpStatus: null }, 'panel.test', false, ar), 'onboarding-title'))).toBe('تعذّرت إضافة مصدرك');
  });

  it('tells a refused login what to check', () => {
    const nodes = draw({ status: 'failed', code: 'auth', httpStatus: null });
    expect(text(byTestId(nodes, 'load-error'))).toBe("The provider didn't accept this username and password. Check them against your provider's message; capital letters matter.");
  });

  it.each<[Failed, string[]]>([
    [{ status: 'failed', code: 'auth', httpStatus: null }, ['primary', 'secondary']],
    [{ status: 'failed', code: 'format', httpStatus: null }, ['primary', 'secondary']],
    [{ status: 'failed', code: 'expired', httpStatus: null }, ['primary', 'secondary']],
    [{ status: 'refused', refusal: { id: 'k', message: null } }, ['primary', 'secondary']],
    [{ status: 'failed', code: 'network', httpStatus: null }, ['secondary', 'primary']],
    [{ status: 'failed', code: 'http', httpStatus: 503 }, ['secondary', 'primary']],
    [{ status: 'failed', code: 'storage', httpStatus: null }, ['secondary', 'primary']],
  ])('%o: Edit details and Try again as %o', (state, expected) => {
    const nodes = draw(state);
    expect([text(byTestId(nodes, 'action-0')), text(byTestId(nodes, 'action-1'))]).toEqual(['Edit details', 'Try again']);
    expect(variants(nodes)).toEqual(expected);
  });
});
