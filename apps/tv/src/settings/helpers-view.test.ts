import type { VNode } from 'preact';
import { h } from 'preact';
import type { HelperListItem } from '@lablo/data/client';
import type { ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { HelperItem, HelperRemoveView, HelpersView, helperLine } from './HelpersPage';
import { itemText } from './SettingsScreen';

/**
 * Settings › "Family helpers" as drawn (RELAY step 79a2): the Settings row's words, a row's name
 * (the phone's user typed it: data) and the day it was added, the empty, loading, failed and
 * failed-removal states, and OK's dialog.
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
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
const focused: ItemBinding = { state: 'focused', onHover: () => undefined, onPress: () => undefined };

/** 2026-12-01 20:00 UTC. */
const ADDED = Date.UTC(2026, 11, 1, 20, 0);
const ROW: HelperListItem = { id: 'AAAAAAAAAAA', name: 'هاتف هدى', added: ADDED };

describe('Settings › "Family helpers" as drawn (RELAY step 79a2)', () => {
  it('names the Settings row in both languages', () => {
    expect(itemText(en.t, 'helpers')).toEqual({ name: 'Family helpers', hint: 'Let family fix this TV from their phone' });
    expect(itemText(ar.t, 'helpers')).toEqual({ name: 'مساعدو العائلة', hint: 'دع عائلتك تضبط هذا التلفاز من هواتفها' });
  });

  it("writes a row's line: the day the TV added the phone", () => {
    expect(helperLine(en, ROW, false)).toBe(`Added ${en.date(new Date(ADDED), 'day')}`);
    expect(helperLine(ar, ROW, false)).toBe(`أُضيف في ${ar.date(new Date(ADDED), 'day')}`);
  });

  it('says "Connected now" first on a connected phone\'s line (step 79b3b)', () => {
    expect(helperLine(en, ROW, true)).toBe(`Connected now · Added ${en.date(new Date(ADDED), 'day')}`);
    expect(helperLine(ar, ROW, true)).toBe(`متصل الآن · أُضيف في ${ar.date(new Date(ADDED), 'day')}`);
    const row = HelperItem({ i18n: en, row: ROW, index: 1, item: idle, connected: true })!;
    expect(propsOf(row)).toMatchObject({ 'data-connected': 'true' });
    expect(textOf(byTestId(row, 'helpers-row-1-line')[0])).toBe(helperLine(en, ROW, true));
    expect(propsOf(HelperItem({ i18n: en, row: ROW, index: 1, item: idle, connected: false })!)).toMatchObject({ 'data-connected': 'false' });
  });

  it("draws a row as the reminders' rows: the name on top as data, the line under it", () => {
    const row = HelperItem({ i18n: en, row: ROW, index: 2, item: focused, connected: false })!;
    expect(propsOf(row)).toMatchObject({ role: 'option', 'aria-selected': 'true', 'data-testid': 'helpers-row-2', 'data-id': 'AAAAAAAAAAA', 'data-state': 'focused', class: 'groups__row is-focused' });
    const name = byTestId(row, 'helpers-row-2-name')[0];
    expect(propsOf(name)).toMatchObject({ class: 'groups__name', dir: 'auto', translate: false });
    expect(textOf(name)).toBe('هاتف هدى');
    const line = byTestId(row, 'helpers-row-2-line')[0];
    expect(propsOf(line)).toMatchObject({ class: 'groups__line' });
    expect(textOf(line)).toBe(helperLine(en, ROW, false));
    expect(propsOf(HelperItem({ i18n: en, row: ROW, index: 0, item: idle, connected: false })!)).toMatchObject({ 'aria-selected': 'false', class: 'groups__row' });
  });

  it('says so with no phones, while reading, when the read failed and after a failed removal; the list only with rows', () => {
    const list = h('div', { 'data-testid': 'the-list' });
    const none = HelpersView({ i18n: en, status: 'ready', count: 0, lead: null, removeFailed: false, list: null, dialog: null })!;
    expect(propsOf(none)).toMatchObject({ 'data-testid': 'helpers', 'data-status': 'ready', 'data-count': 0, 'data-failed': 'false' });
    expect(textOf(byTestId(none, 'helpers-title')[0])).toBe('Family helpers');
    expect(textOf(byTestId(none, 'helpers-intro')[0])).toBe(en.t('helpers.none'));
    expect(propsOf(byTestId(none, 'helpers-intro')[0]).role).toBeUndefined();
    expect(byTestId(none, 'helpers-ready')).toHaveLength(0);
    const some = HelpersView({ i18n: ar, status: 'ready', count: 3, lead: null, removeFailed: false, list, dialog: null })!;
    expect(textOf(byTestId(some, 'helpers-intro')[0])).toBe(ar.t('helpers.intro'));
    expect(textOf(byTestId(some, 'helpers-title')[0])).toBe('مساعدو العائلة');
    expect(byTestId(some, 'the-list')).toHaveLength(1);
    expect(propsOf(some)).toMatchObject({ 'data-count': 3 });
    const loading = HelpersView({ i18n: en, status: 'loading', count: 0, lead: null, removeFailed: false, list: null, dialog: null })!;
    expect(textOf(byTestId(loading, 'helpers-intro')[0])).toBe(en.t('helpers.intro'));
    expect(byTestId(loading, 'helpers-loading')).toHaveLength(1);
    const failed = HelpersView({ i18n: en, status: 'failed', count: 0, lead: null, removeFailed: false, list: null, dialog: null })!;
    expect(textOf(byTestId(failed, 'helpers-failed')[0])).toBe("Couldn't read the family helpers.");
    const removal = HelpersView({ i18n: en, status: 'ready', count: 2, lead: null, removeFailed: true, list, dialog: null })!;
    expect(propsOf(removal)).toMatchObject({ 'data-failed': 'true' });
    expect(propsOf(byTestId(removal, 'helpers-intro')[0])).toMatchObject({ role: 'alert' });
    expect(textOf(byTestId(removal, 'helpers-intro')[0])).toBe("Couldn't remove the phone. Try again.");
    // One line at Larger text (`.guides__intro` doesn't wrap; e2e's text-fit cut the longer one): the question lists what a helper can change.
    expect(en.t('helpers.intro')).toBe('These phones can help with Lablo from anywhere while it is open. Press OK on one to remove it.');
  });

  it('draws the way on under the words with no phone (step 96s), and only then', () => {
    const leads = (root: unknown): Props[] => walk(root).map((v) => v.props as Props).filter((p) => p.testId === 'helpers-lead');
    for (const i18n of [en, ar]) {
      const none = HelpersView({ i18n, status: 'ready', count: 0, lead: focused, removeFailed: false, list: null, dialog: null })!;
      expect(leads(none)).toMatchObject([{ label: i18n.t('helpers.openRemote'), variant: 'primary', state: 'focused' }]);
      expect(textOf(byTestId(none, 'helpers-intro')[0])).toBe(i18n.t('helpers.none'));
    }
    expect(en.t('helpers.openRemote')).toBe('Open Phone remote');
    expect(leads(HelpersView({ i18n: en, status: 'ready', count: 0, lead: null, removeFailed: false, list: null, dialog: null }))).toEqual([]);
    expect(leads(HelpersView({ i18n: en, status: 'ready', count: 2, lead: focused, removeFailed: false, list: null, dialog: null }))).toEqual([]);
    expect(leads(HelpersView({ i18n: en, status: 'loading', count: 0, lead: focused, removeFailed: false, list: null, dialog: null }))).toEqual([]);
  });

  it("draws OK's dialog: \"Remove ‹name›?\", what removing does, \"Remove\" then \"Cancel\"", () => {
    for (const i18n of [en, ar]) {
      const dialog = HelperRemoveView({ i18n, row: ROW, item: (i) => (i === 0 ? focused : idle) })!;
      expect(propsOf(dialog)).toMatchObject({ title: i18n.t('helpers.removeTitle', { name: 'هاتف هدى' }), message: i18n.t('helpers.removeBody'), testId: 'helper-remove' });
      const buttons = walk(dialog).filter((v) => typeof (v.props as Props).label === 'string');
      expect(buttons.map((v) => (v.props as Props).testId)).toEqual(['helper-remove-remove', 'helper-remove-cancel']);
      expect(buttons.map((v) => (v.props as Props).label)).toEqual([i18n.t('helpers.remove'), i18n.t('action.cancel')]);
      expect(propsOf(buttons[0])).toMatchObject({ variant: 'danger', state: 'focused' });
    }
    expect(en.t('helpers.removeTitle', { name: 'Mum' })).toBe('Remove Mum?');
    expect(en.t('helpers.removeBody')).toBe("It won't be able to help on this TV any more.");
    expect(ar.t('helpers.remove')).toBe('إزالة');
  });
});
