import type { VNode } from 'preact';
import { signal } from '@preact/signals';
import { stripIsolates } from '@lablo/core';
import type { Focus, FocusBinding, ItemBinding } from '@lablo/ui';
import { LARGE_TEXT_ROWS, setRowScale } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import type { LockRow, PageStatus, ParentalPage, ParentalRow } from './parental-page';
import { LOCKED_SCREEN } from './parental-page';
import type { ParentalShown } from './ParentalPage';
import { LockItem, ParentalPageScreen, ParentalView, lockLine, parentalText } from './ParentalPage';
import { SettingsView, itemText } from './SettingsScreen';
import type { SettingsItem } from './settings-state';
import { SETTINGS_ITEMS } from './settings-state';
import { settingsOrder } from './settings-items';

/**
 * Settings' list window and "Parental control" as drawn (RELAY step 38c1): the seven rows in view
 * from the focus engine's top, the page's rows and their values, and "Locked groups"' rows.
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
const ar = appI18n('ar-SA');
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
const focused: ItemBinding = { state: 'focused', onHover: () => undefined, onPress: () => undefined };

function page(patch: { rows?: ParentalRow[]; status?: PageStatus; pin?: boolean | null; adult?: boolean | null; adults?: boolean | null; failed?: 'adult' | 'adults' | 'group'; changedPin?: boolean }): ParentalPage {
  return {
    rows: signal(patch.rows ?? ['change', 'adult', 'groups']),
    status: signal(patch.status ?? 'ready'),
    pin: signal(patch.pin === undefined ? true : patch.pin),
    adult: signal(patch.adult === undefined ? true : patch.adult),
    adults: signal(patch.adults === undefined ? true : patch.adults),
    failed: signal(patch.failed ?? null),
    changedPin: signal(patch.changedPin ?? false),
  } as unknown as ParentalPage;
}

describe("the settings list's window (RELAY step 38c1)", () => {
  const rowIds = (root: unknown): string[] =>
    walk(root)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id): id is string => typeof id === 'string' && id.indexOf('settings-') === 0 && id.split('-').length === 2);

  // Step 96d (G1): the section headings drawn among the rows, and the chevrons while rows lie beyond the window.
  const headingIds = (root: unknown): string[] =>
    walk(root)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id): id is string => typeof id === 'string' && id.indexOf('settings-section-') === 0);
  const more = (root: unknown): string[] =>
    walk(root)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id): id is string => typeof id === 'string' && id.indexOf('settings-more-') === 0);

  it('draws the six rows from the top the focus engine gives, in their sections, each with its own binding', () => {
    const list: readonly SettingsItem[] = SETTINGS_ITEMS;
    const asked: number[] = [];
    const first = SettingsView({ i18n: en, list, item: (i) => (asked.push(i), i === 0 ? focused : idle), telemetry: null });
    expect(rowIds(first)).toEqual(['settings-sources', 'settings-guides', 'settings-groups', 'settings-channels', 'settings-player', 'settings-appearance']);
    expect(headingIds(first)).toEqual(['settings-section-channels', 'settings-section-watching']);
    expect(textOf(byTestId(first, 'settings-section-watching')[0])).toBe('Watching');
    expect(more(first)).toEqual(['settings-more-down']);
    expect(asked).toEqual([0, 1, 2, 3, 4, 5]);
    expect(propsOf(walk(first).find((v) => propsOf(v)['role'] === 'menu'))).toMatchObject({ 'data-top': 0, 'data-count': 23, 'data-items': SETTINGS_ITEMS.join(' ') });
    // Each heading sits right above its section's first row.
    const order = walk(first)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id): id is string => typeof id === 'string' && id.indexOf('settings-') === 0 && id.indexOf('settings-more-') !== 0);
    expect(order.slice(0, 2)).toEqual(['settings-section-channels', 'settings-sources']);
    expect(order.indexOf('settings-section-watching')).toBe(order.indexOf('settings-player') - 1);
    asked.length = 0;
    // The last window: "Help and support" kept in sight above its rows from the window's top, then "This TV" with "Licence" (bought: no longer on top) and "About".
    const last = SettingsView({ i18n: en, list, item: (i) => (asked.push(i), idle), telemetry: null, top: 17 });
    expect(rowIds(last)).toEqual(['settings-report', 'settings-backup', 'settings-telemetry', 'settings-licence', 'settings-yourData', 'settings-about']);
    expect(headingIds(last)).toEqual(['settings-section-help', 'settings-section-tv']);
    expect(more(last)).toEqual(['settings-more-up']);
    expect(asked).toEqual([17, 18, 19, 20, 21, 22]);
    const middle = SettingsView({ i18n: en, list, item: (i) => (asked.push(i), idle), telemetry: null, top: 7 });
    expect(rowIds(middle)).toEqual(['settings-viewerList', 'settings-viewers', 'settings-parental', 'settings-reminders', 'settings-follows', 'settings-prayer']);
    expect(headingIds(middle)).toEqual(['settings-section-family', 'settings-section-extras']);
    expect(more(middle)).toEqual(['settings-more-up', 'settings-more-down']);
    expect(textOf(byTestId(middle, 'settings-viewers')[0])).toBe("Who's watching?Switch to another profile. Lablo starts again.");
    expect(textOf(byTestId(middle, 'settings-viewerList')[0])).toBe('ProfilesFamily members, and a kids profile');
    const extras = SettingsView({ i18n: en, list, item: () => idle, telemetry: null, top: 10 });
    expect(rowIds(extras)).toEqual(['settings-reminders', 'settings-follows', 'settings-prayer', 'settings-remote', 'settings-helpers', 'settings-help']);
    expect(textOf(byTestId(first, 'settings-appearance')[0])).toBe('AppearanceTheme, larger text, density, logos and channel view');
    expect(textOf(byTestId(extras, 'settings-remote')[0])).toBe('Phone remoteA remote and keyboard on your phone');
    expect(textOf(byTestId(extras, 'settings-helpers')[0])).toBe('Family helpersLet family fix this TV from their phone');
    expect(textOf(byTestId(last, 'settings-licence')[0])).toBe('LicenceYour trial or licence, your TVs, and keeping them in sync');
    const help = SettingsView({ i18n: en, list, item: () => idle, telemetry: null, top: 16 });
    expect(textOf(byTestId(help, 'settings-connection')[0])).toBe('Check the connectionIs it the app or your provider? And your internet speed');
    expect(textOf(byTestId(last, 'settings-yourData')[0])).toBe('Your dataWhat Lablo keeps here and with us, and how to erase it');
    expect(textOf(byTestId(extras, 'settings-help')[0])).toBe("HelpWhat Lablo can do, the remote's keys, error codes and support");
    expect(textOf(byTestId(last, 'settings-about')[0])).toBe('About LabloThe version, the terms of use and the privacy policy');
  });

  it('draws "Licence" on top with no heading in the trial (step 96d, T3), and the headings in Arabic', () => {
    const list = settingsOrder(() => true, true);
    const root = SettingsView({ i18n: ar, list, item: () => idle, telemetry: null });
    expect(rowIds(root).slice(0, 2)).toEqual(['settings-licence', 'settings-sources']);
    expect(headingIds(root)).toEqual(['settings-section-channels', 'settings-section-watching']);
    expect(textOf(byTestId(root, 'settings-section-channels')[0])).toBe('القنوات');
    const order = walk(root)
      .map((v) => propsOf(v)['data-testid'])
      .filter((id): id is string => typeof id === 'string' && id.indexOf('settings-') === 0);
    expect(order.slice(0, 3)).toEqual(['settings-licence', 'settings-section-channels', 'settings-sources']);
  });

  it('keeps a short list whole', () => {
    const root = SettingsView({ i18n: en, list: ['guides', 'parental'], item: () => idle, telemetry: null, top: 3 });
    expect(rowIds(root)).toEqual([]);
    const whole = SettingsView({ i18n: en, list: ['guides', 'parental'], item: () => idle, telemetry: null });
    expect(rowIds(whole)).toEqual(['settings-guides', 'settings-parental']);
  });

  it('names the row in Arabic', () => {
    expect(itemText(ar.t, 'parental')).toEqual({ name: 'الرقابة الأبوية', hint: 'رمزك السري، والمجموعات والقنوات التي يقفلها' });
    expect(itemText(ar.t, 'player')).toEqual({ name: 'المشغّل', hint: 'اللغات، وشكل الترجمة، والصورة وشريط المعلومات والساعة ومؤقّت النوم والتخزين المؤقت' });
    expect(itemText(ar.t, 'connection')).toEqual({ name: 'فحص الاتصال', hint: 'هل المشكلة في التطبيق أم لدى مزوّد الخدمة؟ وسرعة الإنترنت لديك' });
    expect(itemText(ar.t, 'help')).toEqual({ name: 'المساعدة', hint: 'ما يقدّمه لابلو وأزرار جهاز التحكم ورموز الأخطاء والدعم' });
  });
});

describe('"Parental control" as drawn (RELAY step 38c1)', () => {
  afterEach(() => setRowScale(1));

  it('writes each row: the PIN, "Lock adult groups" with its value, "Locked groups"', () => {
    const state: ParentalShown = { adult: true, adults: true, failed: null, changedPin: false };
    expect(parentalText(en.t, 'change', state)).toEqual({ name: 'Change the PIN', value: '', hint: 'Your PIN opens locked groups and this page', warn: false });
    expect(parentalText(en.t, 'change', { ...state, changedPin: true }).hint).toBe('PIN changed.');
    expect(parentalText(en.t, 'adult', state)).toEqual({ name: 'Lock adult groups', value: 'On', hint: 'Groups with adult names, or that your provider marks as adult', warn: false });
    expect(parentalText(en.t, 'adult', { ...state, adult: false }).value).toBe('Off');
    expect(parentalText(en.t, 'adult', { ...state, adult: null }).value).toBe('');
    expect(parentalText(en.t, 'adult', { ...state, failed: 'adult' })).toMatchObject({ hint: "Couldn't change it. Try again.", warn: true });
    expect(parentalText(en.t, 'groups', state)).toEqual({ name: 'Locked groups', value: '', hint: 'Lock or open any group', warn: false });
    expect(parentalText(ar.t, 'adult', state)).toMatchObject({ name: 'إقفال مجموعات البالغين', value: 'مفعّل' });
    expect(parentalText(ar.t, 'adult', { ...state, adult: false }).value).toBe('متوقف');
  });

  it('writes "Ask the PIN for adult profiles" (step 96u2) with its own value, and a refusal on the switch refused only', () => {
    const state: ParentalShown = { adult: false, adults: true, failed: null, changedPin: false };
    expect(parentalText(en.t, 'adults', state)).toEqual({ name: 'Ask the PIN for adult profiles', value: 'On', hint: 'At each start, so a child can only open a kids profile', warn: false });
    expect(parentalText(en.t, 'adults', { ...state, adult: true, adults: false }).value).toBe('Off');
    expect(parentalText(en.t, 'adults', { ...state, adults: null }).value).toBe('');
    expect(parentalText(ar.t, 'adults', state)).toMatchObject({ name: 'طلب الرمز السري لملفات البالغين', value: 'مفعّل' });
    const said = { hint: "Couldn't change it. Try again.", warn: true };
    expect(parentalText(en.t, 'adults', { ...state, failed: 'adults' })).toMatchObject(said);
    expect(parentalText(en.t, 'adult', { ...state, failed: 'adults' }).warn).toBe(false);
    expect(parentalText(en.t, 'adults', { ...state, failed: 'adult' }).warn).toBe(false);
    expect([parentalText(en.t, 'adult', { ...state, failed: 'group' }).warn, parentalText(en.t, 'adults', { ...state, failed: 'group' }).warn]).toEqual([false, false]);
    // Drawn: the row's own value, chevrons and end.
    const root = ParentalView({ i18n: en, page: page({ rows: ['change', 'adult', 'adults', 'groups', 'forgot'], adult: true, adults: false }), item: (i) => (i === 2 ? focused : idle) });
    expect(propsOf(byTestId(root, 'parental-adults')[0])['data-value']).toBe('false');
    expect(propsOf(byTestId(root, 'parental-adult')[0])['data-value']).toBe('true');
    expect(textOf(byTestId(root, 'parental-adults-value')[0])).toBe('Off');
    expect(propsOf(byTestId(root, 'parental-adults-value-back')[0])['class']).toBe('settings__step settings__step--back is-end');
  });

  it('lists "Kids profile" (step 96v) with what it opens', () => {
    const root = ParentalView({ i18n: en, page: page({ rows: ['set', 'kids'], pin: false }), item: (i) => (i === 1 ? focused : idle) });
    expect(textOf(byTestId(root, 'parental-kids')[0])).toBe('Kids profileAdd one, or choose what they can watch');
  });

  it('draws all six rows at the normal size, and with "Larger text" five of them from the top the focus engine gives (step 96v)', () => {
    const six: ParentalRow[] = ['change', 'adult', 'adults', 'groups', 'kids', 'forgot'];
    const asked: number[] = [];
    const drawn = (top?: number, at?: number): string[] => {
      asked.length = 0;
      const root = ParentalView({ i18n: en, page: page({ rows: six }), item: (i) => (asked.push(i), idle), top, at });
      return walk(root)
        .filter((v) => propsOf(v)['role'] === 'menuitem')
        .map((v) => String(propsOf(v)['data-testid']));
    };
    expect(drawn(0, 5)).toEqual(six.map((row) => `parental-${row}`));
    setRowScale(LARGE_TEXT_ROWS);
    expect(drawn()).toEqual(['parental-change', 'parental-adult', 'parental-adults', 'parental-groups', 'parental-kids']);
    expect(drawn(1, 5)).toEqual(['parental-adult', 'parental-adults', 'parental-groups', 'parental-kids', 'parental-forgot']);
    expect(asked).toEqual([1, 2, 3, 4, 5]);
    // "Larger text" turned on over a window from the normal size: the focused row stays drawn.
    expect(drawn(0, 5)).toContain('parental-forgot');
  });

  it('writes "Set a PIN" and "Forgot your PIN?" (step 38c2), in both languages', () => {
    const state: ParentalShown = { adult: true, adults: true, failed: null, changedPin: false };
    expect(parentalText(en.t, 'set', state)).toEqual({ name: 'Set a PIN', value: '', hint: "Keeps locked groups out of sight. An adult confirms it with a source's login", warn: false });
    expect(parentalText(en.t, 'forgot', state)).toEqual({ name: 'Forgot your PIN?', value: '', hint: "Set a new one with one of your sources' logins", warn: false });
    expect(parentalText(ar.t, 'set', state)).toMatchObject({ name: 'تعيين رمز سري' });
    expect(parentalText(ar.t, 'forgot', state)).toMatchObject({ name: 'هل نسيت رمزك السري؟' });
  });

  it('gives the focused "Lock adult groups" a chevron on each side of its value, the one towards its end dimmed (step 96s)', () => {
    const steps = (adult: boolean, at: number): unknown[] => {
      const root = ParentalView({ i18n: en, page: page({ adult }), item: (i) => (i === at ? focused : idle) });
      return ['back', 'on'].map((side) => propsOf(byTestId(root, `parental-adult-value-${side}`)[0])['class']);
    };
    expect(steps(true, 1)).toEqual(['settings__step settings__step--back', 'settings__step settings__step--on is-end']);
    expect(steps(false, 1)).toEqual(['settings__step settings__step--back is-end', 'settings__step settings__step--on']);
    expect(steps(true, 0)).toEqual([undefined, undefined]);
  });

  it('draws the rows with their bindings, the value beside its name, the warning in its colour', () => {
    const bindings = [idle, focused, idle];
    const root = ParentalView({ i18n: en, page: page({ failed: 'adult', adult: false }), item: (i) => bindings[i]! });
    expect(propsOf(byTestId(root, 'parental')[0])).toMatchObject({ 'data-status': 'ready', 'data-pin': 'true' });
    expect(textOf(byTestId(root, 'parental-change')[0])).toBe('Change the PINYour PIN opens locked groups and this page');
    const adult = byTestId(root, 'parental-adult')[0]!;
    expect(propsOf(adult)).toMatchObject({ 'data-state': 'focused', 'data-value': 'false', class: 'settings__row settings__switch is-focused' });
    expect(textOf(byTestId(root, 'parental-adult-value')[0])).toBe('Off');
    expect(propsOf(byTestId(root, 'parental-adult-hint')[0])['class']).toBe('settings__hint settings__warn');
    expect(byTestId(root, 'parental-change-value')).toHaveLength(0);
    expect(propsOf(byTestId(root, 'parental-change')[0])['data-value']).toBe('');
  });

  it('says why there are no rows: loading, a failed read; with no PIN, its one row', () => {
    expect(byTestId(ParentalView({ i18n: en, page: page({ rows: [], status: 'loading', pin: null }), item: () => idle }), 'parental-loading')).toHaveLength(1);
    const none = ParentalView({ i18n: en, page: page({ rows: ['set'], pin: false }), item: () => focused });
    expect(textOf(byTestId(none, 'parental-set')[0])).toBe("Set a PINKeeps locked groups out of sight. An adult confirms it with a source's login");
    expect(propsOf(byTestId(none, 'parental')[0])['data-pin']).toBe('false');
    expect(textOf(byTestId(ParentalView({ i18n: en, page: page({ rows: [], status: 'failed', pin: null }), item: () => idle }), 'parental-failed')[0])).toBe("Couldn't read parental control.");
    expect(propsOf(byTestId(ParentalView({ i18n: en, page: page({ rows: [], pin: null }), item: () => idle }), 'parental')[0])['data-pin']).toBe('');
  });
});

describe('"Locked groups" as drawn (RELAY step 38c1)', () => {
  const row = (patch: Partial<LockRow> & { name?: string; kind?: LockRow['group']['kind'] }): LockRow => ({
    group: { src: 's1', kind: patch.kind ?? 'live', name: patch.name ?? 'XXX Night' },
    adult: patch.adult ?? false,
    locked: patch.locked ?? false,
    source: patch.source ?? '',
  });

  it('writes the line: the kind, "Adult" when it is, the source with two or more', () => {
    expect(lockLine(en.t, row({}))).toBe('Live TV');
    expect(lockLine(en.t, row({ kind: 'movie', adult: true }))).toBe('Movies · Adult');
    expect(stripIsolates(lockLine(en.t, row({ kind: 'series', source: 'Panel' })))).toBe('Series · From Panel');
    expect(stripIsolates(lockLine(ar.t, row({ adult: true })))).toBe('البث المباشر · للبالغين');
  });

  it('says over the groups that one did not change, and not that a switch on the page before did not (step 96u2)', () => {
    const intro = (failed?: 'adult' | 'adults' | 'group'): [string, boolean] => {
      const shown = { ...page({ failed }), lockedScreen: signal({}), lockedStatus: signal('ready'), groups: signal([]) } as unknown as ParentalPage;
      const root = ParentalPageScreen({ i18n: en, binding: {} as FocusBinding, focus: { screen: LOCKED_SCREEN } as Focus, page: shown }) as VNode;
      const line = byTestId((root.type as (props: unknown) => unknown)(root.props), 'locked-groups-intro')[0];
      return [textOf(line), String(propsOf(line)['class']).indexOf('settings__warn') !== -1];
    };
    expect(intro('group')).toEqual([en.t('parental.refused'), true]);
    for (const other of ['adult', 'adults', undefined] as const) expect(intro(other)).toEqual([en.t('parental.groupsIntro'), false]);
  });

  it('draws a group: its name as data, its lock beside it, its line', () => {
    const locked = LockItem({ i18n: en, row: row({ locked: true, adult: true }), index: 3, item: focused });
    expect(propsOf(locked)).toMatchObject({ 'data-testid': 'locked-3', 'data-kind': 'live', 'data-name': 'XXX Night', 'data-locked': 'true', 'data-adult': 'true', 'aria-selected': 'true', class: 'groups__row is-focused' });
    expect(propsOf(byTestId(locked, 'locked-3-name')[0])).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(byTestId(locked, 'locked-3-name')[0])).toBe('XXX Night');
    expect(textOf(byTestId(locked, 'locked-3-value')[0])).toBe('Locked');
    expect(textOf(byTestId(locked, 'locked-3-line')[0])).toBe('Live TV · Adult');
    const open = LockItem({ i18n: ar, row: row({ name: '' }), index: 0, item: idle });
    expect(textOf(byTestId(open, 'locked-0-value')[0])).toBe('مفتوحة');
    // A group without a name: the catalog's words, not data.
    expect(propsOf(byTestId(open, 'locked-0-name')[0])).toMatchObject({ dir: undefined, translate: undefined });
    expect(textOf(byTestId(open, 'locked-0-name')[0])).toBe(ar.t('live.noGroup'));
    expect(textOf(byTestId(LockItem({ i18n: ar, row: row({ locked: true }), index: 0, item: idle }), 'locked-0-value')[0])).toBe('مقفلة');
  });
});
