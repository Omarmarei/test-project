import type { VNode } from 'preact';
import type { ItemBinding } from '@lablo/ui';
import { stripIsolates } from '@lablo/core';
import { describe, expect, it } from 'vitest';
import { appI18n } from '../i18n';
import { EN_VIEWERS } from '../i18n/en-viewers';
import { addEnglish } from '../i18n/loaded';
import type { AllowRow } from './viewers-page';
import { AddRow, AllowItem, AllowView, ViewersView, allowLine, viewerLine, viewersIntro } from './ViewersPage';

/**
 * A kids viewer's allow-list as drawn (RELAY step 81d2b), hook-free: each row's name, state and
 * line, and the page's line and message, which the e2e can't reach (a refused change, a failed
 * read, movies and series, two sources).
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

// (startup.js adds its words when it opens.)
addEnglish(EN_VIEWERS);
const en = appI18n('en-US', { isolate: false });
const idle: ItemBinding = { state: 'idle', onHover: () => undefined, onPress: () => undefined };
const focused: ItemBinding = { state: 'focused', onHover: () => undefined, onPress: () => undefined };
const group = (kind: 'live' | 'movie' | 'series', name: string, source = ''): AllowRow => ({ type: 'group', group: { src: 's1', kind, name }, source });

describe("Profiles' line under the header", () => {
  it("says that adults' starts ask the PIN and where that turns off (step 96u2), behind a failure and a full TV", () => {
    const asks = 'Adult profiles ask the PIN at each start. You can turn that off in Parental control.';
    const plain = 'Each profile has its own favourites, lists and where they stopped. Press OK on one to change it.';
    expect(viewersIntro(en, 'ready', 2, false, true)).toBe(asks);
    expect(viewersIntro(en, 'ready', 2, false, false)).toBe(plain);
    expect(viewersIntro(en, 'ready', 5, false, true)).toBe('A TV keeps up to 5 profiles.');
    expect(viewersIntro(en, 'ready', 2, true, true)).toBe("That change wasn't saved. Try again.");
    const drawn = (on?: boolean): string => textOf(byTestId(ViewersView({ i18n: en, status: 'ready', count: 2, failed: false, asks: on, list: null, dialog: null }), 'viewers-intro')[0]);
    expect([drawn(true), drawn(false), drawn()]).toEqual([asks, plain, plain]);
  });
});

describe("a kids viewer's allow-list as drawn (step 81d2b)", () => {
  it("says under each row whether it is the viewer's list, or a group's kind and its source with two or more", () => {
    expect(allowLine(en, { type: 'list', id: 'k1', name: null })).toBe('Their own list');
    expect([allowLine(en, group('live', 'G')), allowLine(en, group('movie', 'G')), allowLine(en, group('series', 'G'))]).toEqual(['Live TV', 'Movies', 'Series']);
    expect(allowLine(en, group('movie', 'G', 'Home'))).toBe(`Movies · ${en.t('guides.from', { name: 'Home' })}`);
  });

  it("counts what a kids viewer may open in its line, its lists and groups (step 96v), and names the two Add rows apart", () => {
    const kid = (lists: string[], groups: number): string =>
      viewerLine(en, { id: 'sam', name: 'Sam', colour: 1, kind: 'kids', kids: { lists, groups: Array.from({ length: groups }, (_, i) => ({ src: 's1', kind: 'live' as const, name: `G${i}` })) } }, false);
    expect([kid(['k1'], 2), kid([], 1), kid([], 0)].map(stripIsolates)).toEqual(['Kids · 3 groups allowed', 'Kids · 1 group allowed', 'Kids · Nothing allowed yet']);
    const add = (kids: boolean) => AddRow({ i18n: en, index: 3, kids, item: idle });
    expect([textOf(byTestId(add(false), 'viewers-add')[0]), textOf(byTestId(add(true), 'viewers-add-kids')[0])]).toEqual(['+Add a profile', '+Add a kids profile']);
  });

  it("draws a row's name as data (a list's, a group's) or the catalog's words, and whether it is allowed", () => {
    const named = AllowItem({ i18n: en, row: { type: 'list', id: 'k2', name: 'Cartoons' }, index: 2, allowed: true, item: focused });
    expect(propsOf(named)).toMatchObject({ 'data-testid': 'allow-2', 'data-type': 'list', 'data-name': 'k2', 'data-allowed': 'true', 'aria-selected': 'true', class: 'groups__row is-focused' });
    expect(propsOf(byTestId(named, 'allow-2-name')[0])).toMatchObject({ dir: 'auto', translate: false });
    expect([textOf(byTestId(named, 'allow-2-name')[0]), textOf(byTestId(named, 'allow-2-value')[0])]).toEqual(['Cartoons', 'Allowed']);
    const favourites = AllowItem({ i18n: en, row: { type: 'list', id: 'k1', name: null }, index: 0, allowed: false, item: idle });
    expect(propsOf(byTestId(favourites, 'allow-0-name')[0])).toMatchObject({ dir: undefined, translate: undefined });
    expect([textOf(byTestId(favourites, 'allow-0-name')[0]), textOf(byTestId(favourites, 'allow-0-value')[0])]).toEqual(['Favourites', 'Not allowed']);
    const news = AllowItem({ i18n: en, row: group('live', 'News'), index: 1, allowed: false, item: idle });
    expect(propsOf(news)).toMatchObject({ 'data-type': 'group', 'data-name': 'News', 'data-allowed': 'false', 'aria-selected': 'false' });
    expect(propsOf(byTestId(news, 'allow-1-name')[0])).toMatchObject({ dir: 'auto', translate: false });
    expect(textOf(byTestId(news, 'allow-1-name')[0])).toBe('News');
    const none = AllowItem({ i18n: en, row: group('live', ''), index: 4, allowed: true, item: idle });
    expect(propsOf(byTestId(none, 'allow-4-name')[0])).toMatchObject({ dir: undefined, translate: undefined });
    expect(textOf(byTestId(none, 'allow-4-name')[0])).toBe(en.t('live.noGroup'));
  });

  it('says what the page is for, or a change refused; with no rows, the read under way, failed, or nothing to allow', () => {
    const view = (status: 'loading' | 'ready' | 'failed', count: number, failed: boolean) => AllowView({ i18n: en, title: 'T', status, count, failed, list: null });
    const intro = (node: unknown) => byTestId(node, 'viewer-allow-intro')[0];
    expect([textOf(intro(view('ready', 3, false))), propsOf(intro(view('ready', 3, false))).role]).toEqual([EN_VIEWERS['viewers.allowIntro'], undefined]);
    expect([textOf(intro(view('ready', 3, true))), propsOf(intro(view('ready', 3, true))).role]).toEqual([EN_VIEWERS['viewers.failed'], 'alert']);
    expect(byTestId(view('ready', 3, false), 'viewer-allow-ready')).toEqual([]);
    expect(walk(byTestId(view('loading', 0, false), 'viewer-allow-loading')[0]).length).toBeGreaterThan(1);
    expect(textOf(byTestId(view('loading', 0, false), 'viewer-allow-loading')[0])).toBe('');
    expect(textOf(byTestId(view('failed', 0, false), 'viewer-allow-failed')[0])).toBe(EN_VIEWERS['viewers.allowReadFailed']);
    expect(textOf(byTestId(view('ready', 0, false), 'viewer-allow-ready')[0])).toBe(en.t('parental.noGroups'));
    expect(propsOf(view('ready', 3, false))).toMatchObject({ 'data-status': 'ready', 'data-count': 3, 'data-failed': 'false', 'data-pending': 0 });
    // While nothing is allowed (step 96v): what to do first; a change that failed still says so.
    const first = (failed: boolean) => textOf(intro(AllowView({ i18n: en, title: 'T', first: 'Choose', status: 'ready', count: 3, failed, list: null })));
    expect([first(false), first(true)]).toEqual(['Choose', EN_VIEWERS['viewers.failed']]);
    expect(textOf(byTestId(view('ready', 3, false), 'viewer-allow-title')[0])).toBe('T');
  });
});
