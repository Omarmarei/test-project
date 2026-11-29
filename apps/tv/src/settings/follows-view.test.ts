import type { VNode } from 'preact';
import { h } from 'preact';
import { signal } from '@preact/signals';
import { FOLLOW_TEXT_MAX, MAX_FOLLOWS } from '@lablo/data/client';
import type { EditorBinding, ItemBinding } from '@lablo/ui';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { FollowAnswer, FollowRow, FollowsPage } from './follows-page';
import { FOLLOW_FIELD } from './follows-page';
import { AddDialogView, AddItem, FollowView, FollowsView, MatchItem, RemindItem, StopItem, TextItem, dayName, followLine, matchLine, rowDay } from './FollowsPage';
import { itemText } from './SettingsScreen';

/**
 * Settings › "My teams" as drawn (RELAY step 68d1): the Settings row's words, the texts' rows and
 * their lines, the add dialog, a text's page with its day column, and the empty, loading and
 * failed states.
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

/** The scan's time: 1 December 2026, 20:00 local. */
const AT = new Date(2026, 11, 1, 20, 0).getTime();
/** Local `day` of December 2026 at `hour`:00, in epoch minutes. */
const at = (day: number, hour: number): number => new Date(2026, 11, day, hour).getTime() / MINUTE;
const done = (starts: number[], capped = false): FollowAnswer => ({ state: 'done', matches: starts.map((start, i) => ({ key: `k${i}`, start, end: start + 90, title: `Show ${i}` })), capped, at: AT });
const ROW: FollowRow = { match: { key: 'k1', start: at(3, 21), end: at(3, 21) + 90, title: 'Clock and Tone' }, channel: 'Lablo One', days: 2, first: true };

describe('Settings › "My teams" as drawn (RELAY step 68d1)', () => {
  it('names the Settings row in both languages', () => {
    expect(itemText(en.t, 'follows')).toEqual({ name: 'My teams', hint: 'The programmes to come whose titles hold your words' });
    expect(itemText(ar.t, 'follows')).toEqual({ name: 'فرقي', hint: 'البرامج القادمة التي تحمل عناوينها كلماتك' });
  });

  it('names a day "Today", "Tomorrow", else as the details write it', () => {
    for (const i18n of [en, ar]) {
      expect(dayName(i18n, at(1, 23), AT)).toBe(i18n.t('follows.today'));
      expect(dayName(i18n, at(2, 0), AT)).toBe(i18n.t('follows.tomorrow'));
      expect(dayName(i18n, at(3, 9), AT)).toBe(i18n.date(new Date(at(3, 9) * MINUTE), 'day'));
      expect(dayName(i18n, at(0, 23), AT)).toBe(i18n.date(new Date(at(0, 23) * MINUTE), 'day'));
    }
    expect([en.t('follows.today'), en.t('follows.tomorrow')]).toEqual(['Today', 'Tomorrow']);
    expect([ar.t('follows.today'), ar.t('follows.tomorrow')]).toEqual(['اليوم', 'غدًا']);
  });

  it('writes a text’s line: looking, the count and the next, one on now, none, too many, a failed scan', () => {
    expect(followLine(en, undefined)).toBe('Looking in the guides…');
    expect(followLine(en, { state: 'failed' })).toBe("Couldn't look in the guides");
    expect(followLine(en, done([]))).toBe('Nothing coming up in the guides');
    expect(followLine(en, done([at(1, 21), at(2, 9)]))).toBe(`2 coming up · next: Today ${en.time(new Date(at(1, 21) * MINUTE))}`);
    expect(followLine(en, done([at(2, 9)]))).toBe(`1 coming up · next: Tomorrow ${en.time(new Date(at(2, 9) * MINUTE))}`);
    // The first one started at the scan or before: on air.
    expect(followLine(en, done([AT / MINUTE, at(2, 9)]))).toBe('2 coming up · one is on now');
    expect(followLine(en, done([at(1, 19), at(2, 9)]))).toBe('2 coming up · one is on now');
    expect(followLine(en, done([at(1, 21), at(1, 22), at(1, 23)], true))).toBe('Over 3 coming up: add a word');
    expect(followLine(ar, done([at(1, 21), at(2, 9), at(2, 10)]))).toBe(`3 برامج قادمة · التالي: اليوم ${ar.time(new Date(at(1, 21) * MINUTE))}`);
    expect(followLine(ar, done([at(1, 21)]))).toBe(`برنامج واحد قادم · التالي: اليوم ${ar.time(new Date(at(1, 21) * MINUTE))}`);
  });

  it('draws "Add" with the cap, or that it is reached', () => {
    const add = AddItem({ i18n: en, count: MAX_FOLLOWS - 1, item: focused })!;
    expect(propsOf(add)).toMatchObject({ 'data-testid': 'follows-row-0', 'data-full': 'false', class: 'groups__row is-focused', 'aria-selected': 'true' });
    expect(textOf(byTestId(add, 'follows-add')[0])).toBe('Add a team or show');
    expect(textOf(byTestId(add, 'follows-add-line')[0])).toBe('You can follow up to 10');
    const full = AddItem({ i18n: en, count: MAX_FOLLOWS, item: idle })!;
    expect(propsOf(full)).toMatchObject({ 'data-full': 'true', class: 'groups__row' });
    expect(textOf(byTestId(full, 'follows-add-line')[0])).toBe('You follow 10. Stop following one to add another.');
    expect(textOf(byTestId(AddItem({ i18n: ar, count: MAX_FOLLOWS, item: idle })!, 'follows-add-line')[0])).toBe('تتابع 10. أوقف متابعة أحدها لإضافة آخر.');
  });

  it('draws a text as data with its line, and its scan’s state', () => {
    const answer = done([at(1, 21)]);
    const row = TextItem({ i18n: en, text: 'Clock', answer, index: 2, item: focused })!;
    expect(propsOf(row)).toMatchObject({ 'data-testid': 'follows-row-2', 'data-scan': 'done', 'data-count': 1, class: 'groups__row is-focused' });
    expect(propsOf(byTestId(row, 'follows-row-2-text')[0])).toMatchObject({ class: 'groups__name', dir: 'auto', translate: false });
    expect(textOf(byTestId(row, 'follows-row-2-text')[0])).toBe('Clock');
    expect(textOf(byTestId(row, 'follows-row-2-line')[0])).toBe(followLine(en, answer));
    expect(propsOf(TextItem({ i18n: en, text: 'Clock', answer: undefined, index: 1, item: idle })!)).toMatchObject({ 'data-scan': 'looking', 'data-count': undefined, class: 'groups__row' });
    expect(propsOf(TextItem({ i18n: en, text: 'Clock', answer: { state: 'failed' }, index: 1, item: idle })!)).toMatchObject({ 'data-scan': 'failed', 'data-count': undefined });
  });

  it('says how to start with no texts, the spinner while reading, a failed read; the list only once read', () => {
    const list = h('div', { 'data-testid': 'the-list' });
    const none = FollowsView({ i18n: en, status: 'ready', count: 0, list, dialog: null })!;
    expect(propsOf(none)).toMatchObject({ 'data-testid': 'follows', 'data-status': 'ready', 'data-count': 0 });
    expect(textOf(byTestId(none, 'follows-title')[0])).toBe('My teams');
    expect(textOf(byTestId(none, 'follows-intro')[0])).toBe('Add a team, a show or any words: Lablo lists the programmes to come that hold them.');
    expect(byTestId(none, 'the-list')).toHaveLength(1);
    const some = FollowsView({ i18n: ar, status: 'ready', count: 2, list, dialog: null })!;
    expect(textOf(byTestId(some, 'follows-intro')[0])).toBe(ar.t('follows.intro'));
    const loading = FollowsView({ i18n: en, status: 'loading', count: 0, list: null, dialog: null })!;
    expect(textOf(byTestId(loading, 'follows-intro')[0])).toBe('Lablo looks in the TV guides for programmes whose titles hold your words.');
    expect(byTestId(loading, 'follows-loading')).toHaveLength(1);
    const failed = FollowsView({ i18n: en, status: 'failed', count: 0, list: null, dialog: null })!;
    expect(textOf(byTestId(failed, 'follows-failed')[0])).toBe("Couldn't read your teams.");
  });

  it('draws the add dialog: the field with its cap, "Follow" then "Cancel", and each problem', () => {
    const page = (problem: 'empty' | 'failed' | null): FollowsPage =>
      ({
        problem: signal(problem),
        text: signal('Clo'),
        editor: { field: () => ({ editing: false, onEditKey: () => undefined, onEditInput: () => undefined, onEditFocus: () => undefined, onEditBlur: () => undefined }) } as unknown as EditorBinding,
        setText: () => undefined,
      }) as unknown as FollowsPage;
    for (const i18n of [en, ar]) {
      const dialog = AddDialogView({ i18n, page: page(null), field: focused, action: () => idle })!;
      expect(propsOf(dialog)).toMatchObject({ title: i18n.t('follows.addTitle'), message: i18n.t('follows.addBody'), testId: 'follow-add' });
      const field = walk(dialog).find((v) => (v.props as Props).testId === 'follow-add-field');
      expect(propsOf(field)).toMatchObject({ id: FOLLOW_FIELD, label: i18n.t('follows.field'), hint: i18n.t('follows.fieldHint'), value: 'Clo', maxLength: FOLLOW_TEXT_MAX, error: null, state: 'focused' });
      const buttons = walk(dialog).filter((v) => typeof (v.props as Props).label === 'string' && (v.props as Props).testId !== 'follow-add-field');
      expect(buttons.map((v) => [(v.props as Props).label, (v.props as Props).testId, (v.props as Props).variant])).toEqual([
        [i18n.t('follows.follow'), 'follow-add-save', 'primary'],
        [i18n.t('action.cancel'), 'follow-add-cancel', undefined],
      ]);
    }
    const empty = walk(AddDialogView({ i18n: en, page: page('empty'), field: idle, action: () => idle })!).find((v) => (v.props as Props).testId === 'follow-add-field');
    expect(propsOf(empty).error).toBe('Type a word or a name.');
    const failed = walk(AddDialogView({ i18n: en, page: page('failed'), field: idle, action: () => idle })!).find((v) => (v.props as Props).testId === 'follow-add-field');
    expect(propsOf(failed).error).toBe("Couldn't save it. Try again.");
    expect([en.t('follows.follow'), ar.t('follows.follow')]).toEqual(['Follow', 'متابعة']);
  });

  it('draws "Stop following" with what it does, or its failure', () => {
    const stop = StopItem({ i18n: en, failed: false, item: focused })!;
    expect(propsOf(stop)).toMatchObject({ 'data-testid': 'follow-row-1', class: 'groups__row is-focused' });
    expect(textOf(byTestId(stop, 'follow-stop')[0])).toBe('Stop following');
    expect(textOf(byTestId(stop, 'follow-stop-line')[0])).toBe('Lablo stops looking for these words');
    expect(textOf(byTestId(StopItem({ i18n: en, failed: true, item: idle })!, 'follow-stop-line')[0])).toBe("Couldn't save it. Try again.");
    expect(ar.t('follows.stop')).toBe('إيقاف المتابعة');
  });

  it('draws "Remind me of all" with its value and what it does, or its failure (step 68e1)', () => {
    const off = RemindItem({ i18n: en, on: false, failed: false, item: focused })!;
    expect(propsOf(off)).toMatchObject({ 'data-testid': 'follow-row-0', 'data-value': 'off', class: 'groups__row is-focused' });
    expect(textOf(byTestId(off, 'follow-remind')[0])).toBe('Remind me of all');
    expect(propsOf(byTestId(off, 'follow-remind-value')[0])).toMatchObject({ class: 'settings__value' });
    expect(textOf(byTestId(off, 'follow-remind-value')[0])).toBe('Off');
    expect(textOf(byTestId(off, 'follow-remind-line')[0])).toBe('Sets a reminder for each programme here, and for new ones');
    const on = RemindItem({ i18n: en, on: true, failed: false, item: idle })!;
    expect(propsOf(on)).toMatchObject({ 'data-value': 'on', class: 'groups__row' });
    expect(textOf(byTestId(on, 'follow-remind-value')[0])).toBe('On');
    expect(textOf(byTestId(on, 'follow-remind-line')[0])).toBe('Lablo adds the new ones each time it reads the guides');
    expect(textOf(byTestId(RemindItem({ i18n: en, on: true, failed: true, item: idle })!, 'follow-remind-line')[0])).toBe("Couldn't save it. Try again.");
    const arabic = RemindItem({ i18n: ar, on: true, failed: false, item: idle })!;
    expect(textOf(byTestId(arabic, 'follow-remind')[0])).toBe('ذكّرني بها كلها');
    expect(textOf(byTestId(arabic, 'follow-remind-value')[0])).toBe('مفعّل');
    expect(ar.t('follows.off')).toBe('متوقف');
  });

  it('draws a match with its day on its day’s first row only, the title as data, the channel and times', () => {
    for (const i18n of [en, ar]) {
      const start = i18n.time(new Date(ROW.match.start * MINUTE));
      const end = i18n.time(new Date(ROW.match.end * MINUTE));
      expect(matchLine(i18n, ROW)).toBe(i18n === en ? `Lablo One · ${start} – ${end}` : `Lablo One · من ${start} إلى ${end}`);
      expect(rowDay(i18n, ROW, AT)).toBe(i18n.date(new Date(ROW.match.start * MINUTE), 'day'));
      expect(rowDay(i18n, { ...ROW, first: false }, AT)).toBe('');
    }
    const row = MatchItem({ i18n: en, row: ROW, at: AT, index: 3, item: focused })!;
    expect(propsOf(row)).toMatchObject({ 'data-testid': 'follow-row-3', 'data-key': 'k1', 'data-start': ROW.match.start, 'data-days': 2, 'data-first': 'true', class: 'groups__row follows__match is-focused' });
    expect(propsOf(byTestId(row, 'follow-row-3-day')[0])).toMatchObject({ class: 'follows__day' });
    expect(textOf(byTestId(row, 'follow-row-3-day')[0])).toBe(rowDay(en, ROW, AT));
    expect(propsOf(byTestId(row, 'follow-row-3-title')[0])).toMatchObject({ class: 'groups__name', dir: 'auto', translate: false });
    expect(textOf(byTestId(row, 'follow-row-3-title')[0])).toBe('Clock and Tone');
    expect(textOf(byTestId(row, 'follow-row-3-line')[0])).toBe(matchLine(en, ROW));
    const untitled = MatchItem({ i18n: en, row: { ...ROW, first: false, match: { ...ROW.match, title: '' } }, at: AT, index: 4, item: idle })!;
    expect(propsOf(untitled)).toMatchObject({ 'data-first': 'false', class: 'groups__row follows__match' });
    expect(textOf(byTestId(untitled, 'follow-row-4-day')[0])).toBe('');
    expect(textOf(byTestId(untitled, 'follow-row-4-title')[0])).toBe('No title');
  });

  it('heads a text’s page with the text as data and its count, none, too many, looking or a failure', () => {
    const list = h('div', { 'data-testid': 'the-list' });
    const ready = FollowView({ i18n: en, text: 'Clock', status: 'ready', answer: done([at(1, 21), at(2, 9)]), rows: 2, list })!;
    expect(propsOf(ready)).toMatchObject({ 'data-testid': 'follow', 'data-status': 'ready', 'data-count': 2 });
    expect(propsOf(byTestId(ready, 'follow-title')[0])).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(byTestId(ready, 'follow-title')[0])).toBe('Clock');
    expect(textOf(byTestId(ready, 'follow-intro')[0])).toBe('2 programmes coming up');
    expect(byTestId(ready, 'the-list')).toHaveLength(1);
    expect(byTestId(ready, 'follow-loading')).toHaveLength(0);
    expect(textOf(byTestId(FollowView({ i18n: en, text: 'Clock', status: 'ready', answer: done([]), rows: 0, list })!, 'follow-intro')[0])).toBe('Nothing coming up in the guides for these words.');
    // Too many: the scan's count, not the rows named.
    expect(textOf(byTestId(FollowView({ i18n: en, text: 'Clock', status: 'ready', answer: done([at(1, 21), at(1, 22), at(1, 23)], true), rows: 2, list })!, 'follow-intro')[0])).toBe('Over 3 coming up. Add a word to narrow it.');
    const loading = FollowView({ i18n: en, text: 'Clock', status: 'loading', answer: undefined, rows: 0, list })!;
    expect(textOf(byTestId(loading, 'follow-intro')[0])).toBe('Looking in the guides…');
    expect(byTestId(loading, 'follow-loading')).toHaveLength(1);
    expect(textOf(byTestId(FollowView({ i18n: en, text: 'Clock', status: 'failed', answer: { state: 'failed' }, rows: 0, list })!, 'follow-intro')[0])).toBe("Couldn't look in the guides");
    expect(textOf(byTestId(FollowView({ i18n: ar, text: 'Clock', status: 'ready', answer: done([at(1, 21)]), rows: 1, list })!, 'follow-intro')[0])).toBe('برنامج واحد قادم');
    // A match's details (step 68d2) over the page, after its list.
    const dialog = h('div', { 'data-testid': 'the-dialog' });
    const over = FollowView({ i18n: en, text: 'Clock', status: 'ready', answer: done([at(1, 21)]), rows: 1, list, dialog })!;
    const order = walk(over).map((v) => (v.props as Props)['data-testid']).filter((id) => id === 'the-list' || id === 'the-dialog');
    expect(order).toEqual(['the-list', 'the-dialog']);
    expect(byTestId(ready, 'the-dialog')).toHaveLength(0);
  });
});
