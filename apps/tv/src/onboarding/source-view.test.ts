import type { VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { AR } from '../i18n/ar';
import { ES } from '../i18n/es';
import { FR } from '../i18n/fr';
import { EN_FORMS } from '../i18n/en-forms';
import { SERVER_EXAMPLE } from './form';
import { SourceView } from './OnboardingApp';
import { sourceRows } from './onboarding-state';

// RELAY step 96f1 (S1, S2): the source screen draws "Use your phone" first with "Easiest", and
// every row's hint under its name (no longer one line for the focused row only).

type Props = Record<string, unknown> & { children?: unknown };

/** The drawn tree, with every function component (the rows) called. */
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
const byTestId = (nodes: VNode[], id: string): VNode[] => nodes.filter((v) => props(v)['data-testid'] === id);
const text = (v: VNode | undefined): string => (v === undefined ? '' : walkText(props(v).children));
function walkText(node: unknown): string {
  if (Array.isArray(node)) return node.map(walkText).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node !== null && typeof node === 'object' && 'props' in node) return walkText((node as VNode<Props>).props.children);
  return '';
}
const ITEM = { state: 'idle' as const, onHover: () => undefined, onPress: () => undefined };
const FOCUSED = { ...ITEM, state: 'focused' as const };

const en = appI18n('en-US', { isolate: false });

describe('the source screen as drawn (step 96f1)', () => {
  it('draws the phone first, every row with its own hint, and "Easiest" on the phone row only', () => {
    const nodes = walk(SourceView({ i18n: en, rows: sourceRows(true, true), item: (i) => (i === 1 ? FOCUSED : ITEM) }));
    const rows = nodes.filter((v) => /^type-[a-z0-9]+$/.test(String(props(v)['data-testid'] ?? '')));
    expect(rows.map((v) => props(v)['data-testid'])).toEqual(['type-phone', 'type-xtream', 'type-m3u', 'type-restore']);
    // The focus is on the second row, and every row still shows its hint.
    expect(rows.map((v) => props(v)['data-state'])).toEqual(['idle', 'focused', 'idle', 'idle']);
    expect(['phone', 'xtream', 'm3u', 'restore'].map((row) => text(byTestId(nodes, `type-${row}-hint`)[0]))).toEqual([
      'Scan a code, then type the details on your phone',
      'A server address, a username and a password',
      'A link to a playlist file',
      'If Lablo backed up your sources before, type the code it showed',
    ]);
    const badges = nodes.filter((v) => /-easiest$/.test(String(props(v)['data-testid'] ?? '')));
    expect(badges.map((v) => [props(v)['data-testid'], text(v)])).toEqual([['type-phone-easiest', 'Easiest']]);
    // The one hint line under the list is gone.
    expect(byTestId(nodes, 'type-hint')).toEqual([]);
  });

  it("says what the provider's details look like", () => {
    const nodes = walk(SourceView({ i18n: en, rows: sourceRows(true, true), item: () => ITEM }));
    expect(text(byTestId(nodes, 'source-body')[0])).toBe(
      'Your provider sent you a playlist link, or a server address with a username and password, often by email or message. Lablo has no channels of its own.',
    );
  });

  it('keeps the types first without a way to pair, and no badge', () => {
    const nodes = walk(SourceView({ i18n: en, rows: sourceRows(false, true), item: () => ITEM }));
    expect(nodes.filter((v) => /^type-[a-z0-9]+$/.test(String(props(v)['data-testid'] ?? ''))).map((v) => props(v)['data-testid'])).toEqual(['type-xtream', 'type-m3u', 'type-restore']);
    expect(nodes.filter((v) => /-easiest$/.test(String(props(v)['data-testid'] ?? '')))).toEqual([]);
  });
});

describe("the server field's example (step 96f1, S2)", () => {
  it('is an argument in every language, so the Arabic isolates it', () => {
    for (const catalog of [EN_FORMS, AR, FR, ES]) {
      expect(catalog['field.serverHint']).toContain('{example}');
      expect(catalog['field.serverHint']).toContain('{scheme}');
    }
    expect(SERVER_EXAMPLE).toBe('tv.example.com:8080');
    expect(en.t('field.serverHint', { example: SERVER_EXAMPLE, scheme: 'http://' })).toBe('For example: tv.example.com:8080. http:// is added if you leave it out.');
  });
});
