import type { VNode } from 'preact';
import { h } from 'preact';
import type { ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { ReminderRow } from './reminders-page';
import { ReminderItem, ReminderMenuView, RemindersView, reminderLine, reminderTitle } from './RemindersPage';
import { itemText } from './SettingsScreen';

/**
 * Settings › "Reminders" as drawn (RELAY step 68b2): the Settings row's words, a row's title and
 * line (the channel, the day as the details write it, the times as the alert does), the empty,
 * loading and failed states, and OK's dialog.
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
const MINUTE = 60_000;

/** 2026-12-01 20:00 to 21:30 UTC, in minutes. */
const START = Date.UTC(2026, 11, 1, 20, 0) / MINUTE;
const ROW: ReminderRow = { reminder: { key: 'k1', start: START, end: START + 90, title: 'Evening News' }, channel: 'Lablo One' };

describe('Settings › "Reminders" as drawn (RELAY step 68b2)', () => {
  it('names the Settings row in both languages', () => {
    expect(itemText(en.t, 'reminders')).toEqual({ name: 'Reminders', hint: 'The programmes Lablo reminds you of, a minute before they start' });
    expect(itemText(ar.t, 'reminders')).toEqual({ name: 'التذكيرات', hint: 'البرامج التي يذكّرك بها لابلو قبل بدئها بدقيقة' });
  });

  it('writes a row’s title (or "No title") and its line: the channel, the day and the times', () => {
    for (const i18n of [en, ar]) {
      const day = i18n.date(new Date(START * MINUTE), 'day');
      const start = i18n.time(new Date(START * MINUTE));
      const end = i18n.time(new Date((START + 90) * MINUTE));
      // (Arabic: "from … to …".)
      expect(reminderLine(i18n, ROW)).toBe(i18n === en ? `Lablo One · ${day} · ${start} – ${end}` : `Lablo One · ${day} · من ${start} إلى ${end}`);
      expect(reminderTitle(i18n.t, ROW)).toBe('Evening News');
      expect(reminderTitle(i18n.t, { ...ROW, reminder: { ...ROW.reminder, title: '' } })).toBe(i18n.t('reminders.untitled'));
    }
    expect(en.t('reminders.untitled')).toBe('No title');
    expect(ar.t('reminders.untitled')).toBe('بلا عنوان');
  });

  it('draws a row as the channels’ rows: the title on top as data, the line under it', () => {
    const row = ReminderItem({ i18n: en, row: ROW, index: 2, item: focused })!;
    expect(propsOf(row)).toMatchObject({ role: 'option', 'aria-selected': 'true', 'data-testid': 'reminders-row-2', 'data-key': 'k1', 'data-start': START, 'data-state': 'focused', class: 'groups__row is-focused' });
    const title = byTestId(row, 'reminders-row-2-title')[0];
    expect(propsOf(title)).toMatchObject({ class: 'groups__name', dir: 'auto', translate: false });
    expect(textOf(title)).toBe('Evening News');
    const line = byTestId(row, 'reminders-row-2-line')[0];
    expect(propsOf(line)).toMatchObject({ class: 'groups__line' });
    expect(textOf(line)).toBe(reminderLine(en, ROW));
    expect(propsOf(ReminderItem({ i18n: en, row: ROW, index: 0, item: idle })!)).toMatchObject({ 'aria-selected': 'false', class: 'groups__row' });
  });

  it('says so with no reminders, while reading, and when the read failed; the list only with rows', () => {
    const list = h('div', { 'data-testid': 'the-list' });
    const none = RemindersView({ i18n: en, status: 'ready', count: 0, lead: null, list: null, dialog: null })!;
    expect(propsOf(none)).toMatchObject({ 'data-testid': 'reminders', 'data-status': 'ready', 'data-count': 0 });
    expect(textOf(byTestId(none, 'reminders-title')[0])).toBe('Reminders');
    expect(textOf(byTestId(none, 'reminders-intro')[0])).toBe('You have no reminders. In the guide, open a programme to come and choose "Remind me".');
    expect(byTestId(none, 'reminders-ready')).toHaveLength(0);
    const some = RemindersView({ i18n: ar, status: 'ready', count: 3, lead: null, list, dialog: null })!;
    expect(textOf(byTestId(some, 'reminders-intro')[0])).toBe(ar.t('reminders.intro'));
    expect(byTestId(some, 'the-list')).toHaveLength(1);
    expect(propsOf(some)).toMatchObject({ 'data-count': 3 });
    const loading = RemindersView({ i18n: en, status: 'loading', count: 0, lead: null, list: null, dialog: null })!;
    expect(textOf(byTestId(loading, 'reminders-intro')[0])).toBe(en.t('reminders.intro'));
    expect(byTestId(loading, 'reminders-loading')).toHaveLength(1);
    const failed = RemindersView({ i18n: en, status: 'failed', count: 0, lead: null, list: null, dialog: null })!;
    expect(textOf(byTestId(failed, 'reminders-failed')[0])).toBe("Couldn't read your reminders.");
    expect(en.t('reminders.intro')).toBe('Lablo reminds you a minute before each programme, while it is open. Press OK on one to remove it.');
  });

  it('draws the way on under the words with no reminder (step 96s), and only then', () => {
    const leads = (root: unknown): Props[] => walk(root).map((v) => v.props as Props).filter((p) => p.testId === 'reminders-lead');
    for (const i18n of [en, ar]) {
      const none = RemindersView({ i18n, status: 'ready', count: 0, lead: focused, list: null, dialog: null })!;
      expect(leads(none)).toMatchObject([{ label: i18n.t('reminders.openGuide'), variant: 'primary', state: 'focused' }]);
      expect(textOf(byTestId(none, 'reminders-intro')[0])).toBe(i18n.t('reminders.none'));
    }
    expect(en.t('reminders.openGuide')).toBe('Open the guide');
    expect(leads(RemindersView({ i18n: en, status: 'ready', count: 0, lead: null, list: null, dialog: null }))).toEqual([]);
    expect(leads(RemindersView({ i18n: en, status: 'ready', count: 2, lead: focused, list: null, dialog: null }))).toEqual([]);
    expect(leads(RemindersView({ i18n: en, status: 'loading', count: 0, lead: focused, list: null, dialog: null }))).toEqual([]);
  });

  it('draws OK’s dialog: the title, the row’s line, "Remove reminder" then "Cancel"', () => {
    for (const i18n of [en, ar]) {
      const dialog = ReminderMenuView({ i18n, row: ROW, item: (i) => (i === 0 ? focused : idle) })!;
      expect(propsOf(dialog)).toMatchObject({ title: 'Evening News', message: reminderLine(i18n, ROW), testId: 'reminder-menu' });
      expect(walk(dialog).filter((v) => (v.props as Props).testId !== undefined && (v.props as Props).testId !== 'reminder-menu').map((v) => (v.props as Props).testId)).toEqual(['reminder-menu-remove', 'reminder-menu-cancel']);
      const buttons = walk(dialog).filter((v) => typeof (v.props as Props).label === 'string');
      expect(buttons.map((v) => (v.props as Props).label)).toEqual([i18n.t('reminders.remove'), i18n.t('action.cancel')]);
      expect(propsOf(buttons[0])).toMatchObject({ variant: 'danger', state: 'focused' });
    }
    expect(en.t('reminders.remove')).toBe('Remove reminder');
    expect(ar.t('reminders.remove')).toBe('حذف التذكير');
    // No title: the dialog's says "No title".
    expect(propsOf(ReminderMenuView({ i18n: en, row: { ...ROW, reminder: { ...ROW.reminder, title: '' } }, item: () => idle })!)).toMatchObject({ title: 'No title' });
  });
});
