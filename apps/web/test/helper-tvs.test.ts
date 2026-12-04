import type { ReactNode } from 'react';
import { createElement, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RelayPrefs, RelayPrefsSet, RelayRow } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../src/phone/catalog';
import { t as translate } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import type { HelperActs } from '../src/remote/HelperTvs';
import { helperView, tvName } from '../src/remote/HelperTvs';
import type { Editing, Lining } from '../src/remote/RemotePage';
import { LineupPanel } from '../src/remote/RemotePage';
import type { HelperEnd, HelperTvRow, HelperTvsForm, LineupView, RemoteLineup, RemoteLink, RemotePrefs, RemoteTab, RemoteView } from '../src/remote/state';
import { EMPTY_LINEUP, EMPTY_PREFS, NO_EDIT, scopesOf } from '../src/remote/state';

/**
 * The helper's page's views (RELAY step 79c2, `HelperTvs.tsx`), drawn to markup without a browser:
 * what each says and which ways on it offers. The page's e2e (`e2e/phone-remote-api.spec.ts`, "the
 * helper's page (step 79c2)") drives what a real TV reaches, with the focus moves; these cover the
 * rest: a removed TV's Forget on its way or failed, the TV's bye, a newer TV, a TV the relay never
 * sat, a connect's way, a store that won't open, a form while its write goes. Step 79d1 adds the
 * TV's lineup on the connected card, its channels no play buttons; step 79d2 its tabs and the
 * TV's settings.
 */

const DEN: HelperTvRow = { id: 'den', name: 'Den', tv: 'tizen', added: Date.UTC(2026, 11, 4, 12) };
const LG: HelperTvRow = { id: 'lg', name: null, tv: 'webos', added: Date.UTC(2026, 0, 15, 12) };
const nothing = (): void => undefined;
const ACTS: HelperActs = { list: nothing, connect: nothing, disconnect: nothing, rename: nothing, forget: nothing, form: nothing, input: nothing, reload: nothing, tab: nothing, prefs: nothing };
/** The lineup's place on the card: the connected view's lineup and whether it is enabled, as the page's panel gets them. */
const SLOT = (lineup: RemoteLineup, enabled: boolean): ReactNode => createElement('i', { 'data-testid': 'lineup-slot', 'data-view': lineup.view.t, 'data-enabled': String(enabled) });

/** The view as the helper's page builds it (undefined: one it leaves to `/r`'s). */
function build(view: RemoteView, row: HelperTvRow | null = DEN, lang: Lang = 'en', acts: HelperActs = ACTS): ReactNode | undefined {
  return helperView(view, (key, values) => translate(lang, key, values), { current: null }, { lang, row, acts, lineup: SLOT });
}

/** The view as the helper's page draws it, or null for one it leaves to `/r`'s (`helperView`'s undefined). */
function draw(view: RemoteView, row: HelperTvRow | null = DEN, lang: Lang = 'en'): string | null {
  const node = build(view, row, lang);
  return node === undefined ? null : renderToStaticMarkup(node);
}

/**
 * The props of each element with `data-testid="id"` in `node`, its components called on the way
 * (the connected card's use no hooks): how a test presses what the card draws, with no browser.
 */
function pressable(node: ReactNode, id: string, into: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) pressable(child, id, into);
    return into;
  }
  if (!isValidElement(node)) return into;
  const props = node.props as Record<string, unknown> & { readonly children?: ReactNode };
  if (typeof node.type === 'function') return pressable((node.type as (p: unknown) => ReactNode)(props), id, into);
  if (props['data-testid'] === id) into.push(props);
  return pressable(props.children, id, into);
}

/** A text as React writes it in markup. */
function html(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

const say = (key: MessageKey, values?: Readonly<Record<string, string | number>>, lang: Lang = 'en'): string => html(translate(lang, key, values));

/** The heading's text. */
function title(markup: string | null): string | undefined {
  return /<h1[^>]*>([^<]*)<\/h1>/.exec(markup ?? '')?.[1];
}

/** Each element with `data-testid="id"`: its opening tag, and its text up to the next tag. */
function all(markup: string | null, id: string): Array<{ readonly tag: string; readonly text: string }> {
  const found: Array<{ readonly tag: string; readonly text: string }> = [];
  const page = markup ?? '';
  let at = page.indexOf(`data-testid="${id}"`);
  while (at >= 0) {
    const start = page.lastIndexOf('<', at);
    const close = page.indexOf('>', at);
    found.push({ tag: page.slice(start, close + 1), text: page.slice(close + 1, page.indexOf('<', close)) });
    at = page.indexOf(`data-testid="${id}"`, close);
  }
  return found;
}

function one(markup: string | null, id: string): { readonly tag: string; readonly text: string } {
  const found = all(markup, id);
  expect(found, id).toHaveLength(1);
  return found[0]!;
}

const GROUPS: LineupView = { t: 'groups', src: 's', source: 'Home' };
const connected = (link: RemoteLink, tab: RemoteTab = 'pad', prefs: RemotePrefs = EMPTY_PREFS): RemoteView =>
  // The link's state, the tab, the lineup and the settings reach the helper's card; the rest is /r's.
  ({ kind: 'connected', sas: '', link, refused: null, field: null, typed: '', tab, search: null, lineup: { ...EMPTY_LINEUP, view: GROUPS }, helper: null, prefs }) as unknown as RemoteView;
const ended = (why: HelperEnd, forget?: 'busy' | 'failed'): RemoteView => (forget === undefined ? { kind: 'helperEnded', why } : { kind: 'helperEnded', why, forget });
const tvs = (rows: readonly HelperTvRow[], form: HelperTvsForm | null = null, note: 'storage' | 'failed' | null = null): RemoteView => ({ kind: 'tvs', rows, form, note });

describe("the helper's page's views (step 79c2)", () => {
  it("leaves `starting` to /r's views, and draws a connect's views only with the TV it is with", () => {
    expect(draw({ kind: 'starting' })).toBeNull();
    for (const view of [{ kind: 'connecting' }, { kind: 'waiting' }, { kind: 'pairing', sas: '1234' }, connected('up'), ended('over')] as RemoteView[]) {
      expect(draw(view, null), view.kind).toBeNull();
      expect(draw(view), view.kind).not.toBeNull();
    }
    expect(draw(tvs([]), null)).not.toBeNull();
  });

  it("names a TV by this phone's name for it, else by its platform's", () => {
    const en = (key: MessageKey): string => translate('en', key);
    expect(tvName(en, DEN)).toBe('Den');
    expect(tvName(en, LG)).toBe('LG TV');
    expect(tvName(en, { ...DEN, name: null })).toBe('Samsung TV');
    expect(tvName((key) => translate('ar', key), LG)).toBe(translate('ar', 'helper.tvs.webos'));
  });

  it("says a connect's way with the TV's name and no digits, and a way back", () => {
    for (const view of [{ kind: 'connecting' }, { kind: 'waiting' }, { kind: 'pairing', sas: '1234' }] as RemoteView[]) {
      const page = draw(view, LG);
      expect(title(page), view.kind).toBe(say('helper.tvs.connectingTitle', { name: 'LG TV' }));
      expect(one(page, 'status').text).toBe(say('remote.connecting'));
      expect(one(page, 'tv-back').text).toBe(say('helper.tvs.back'));
      expect(page).not.toContain('1234');
      expect(all(page, 'sas')).toEqual([]);
    }
  });

  it("says the link's state on the connected card, that the TV shows it while up, and Disconnect", () => {
    const up = draw(connected('up'));
    expect(title(up)).toBe(say('helper.tvs.connectedTitle', { name: 'Den' }));
    expect(one(up, 'status')).toEqual({ tag: expect.stringContaining('class="phone__result"') as string, text: say('remote.up') });
    expect(one(up, 'status').tag).toContain('data-link="up"');
    expect(up).toContain(say('helper.tvs.shown'));
    expect(one(up, 'tv-disconnect').text).toBe(say('helper.tvs.disconnect'));
    expect(up).toContain(say('remote.private'));
    for (const link of ['down', 'away'] as const) {
      const page = draw(connected(link));
      expect(one(page, 'status').text, link).toBe(say(link === 'down' ? 'remote.down' : 'remote.away'));
      expect(one(page, 'status').tag).toContain('class="phone__muted"');
      expect(page).not.toContain(say('helper.tvs.shown'));
      expect(all(page, 'tv-disconnect')).toHaveLength(1);
    }
  });

  it("draws the TV's lineup under the link's line, enabled while the link is up, and Disconnect after it (step 79d1)", () => {
    const up = draw(connected('up'))!;
    const slot = one(up, 'lineup-slot').tag;
    expect(slot).toContain('data-view="groups"');
    expect(slot).toContain('data-enabled="true"');
    const at = (id: string): number => up.indexOf(`data-testid="${id}"`);
    expect(at('status')).toBeLessThan(at('lineup-slot'));
    expect(at('lineup-slot')).toBeLessThan(at('tv-disconnect'));
    for (const link of ['down', 'away'] as const) expect(one(draw(connected(link)), 'lineup-slot').tag, link).toContain('data-enabled="false"');
  });

  it.each([
    ['closed', 'helper.tvs.failedTitle', 'helper.tvs.closed', 'tv-again', 'helper.tvs.again'],
    ['limited', 'helper.tvs.failedTitle', 'helper.tvs.limited', 'tv-again', 'helper.tvs.again'],
    ['unreachable', 'helper.tvs.failedTitle', 'helper.tvs.unreachable', 'tv-again', 'helper.tvs.again'],
    ['silent', 'helper.tvs.failedTitle', 'helper.tvs.silent', 'tv-again', 'helper.tvs.again'],
    ['over', 'helper.tvs.overTitle', 'helper.tvs.over', 'tv-again', 'helper.tvs.connectAgain'],
    ['removed', 'helper.tvs.failedTitle', 'helper.tvs.removed', 'tv-forget-this', 'helper.tvs.forgetThis'],
    ['version', 'remote.versionTitle', 'remote.version', 'tv-reload', 'remote.versionAction'],
  ] as const)('ends a connect as %s: its title, why, one way on, and Back to your TVs', (why, heading, body, button, text) => {
    const page = draw(ended(why));
    expect(title(page)).toBe(say(heading, { name: 'Den' }));
    expect(one(page, 'status')).toEqual({ tag: expect.stringContaining(`data-why="${why}"`) as string, text: say(body) });
    const ways = ['tv-again', 'tv-forget-this', 'tv-reload'].flatMap((id) => all(page, id).map((found) => ({ id, ...found })));
    expect(ways.map(({ id, text: said }) => [id, said])).toEqual([[button, say(text)]]);
    expect(ways[0]!.tag).not.toContain('disabled');
    expect(one(page, 'tv-back').text).toBe(say('helper.tvs.back'));
    expect(all(page, 'tvs-note')).toEqual([]);
  });

  it("waits on a removed TV's Forget while the store writes, and says a write that failed", () => {
    const busy = one(draw(ended('removed', 'busy')), 'tv-forget-this');
    expect(busy.tag).toContain('disabled=""');
    expect(busy.text).toBe(say('helper.tvs.saving'));
    expect(all(draw(ended('removed', 'busy')), 'tvs-note')).toEqual([]);
    const failed = draw(ended('removed', 'failed'));
    expect(one(failed, 'tvs-note')).toEqual({ tag: expect.stringContaining('data-note="failed"') as string, text: say('helper.tvs.failed') });
    expect(one(failed, 'tv-forget-this').tag).not.toContain('disabled');
    expect(one(failed, 'tv-forget-this').text).toBe(say('helper.tvs.forgetThis'));
  });

  it("lists the TVs: each one's name, the day it was kept, Connect, Rename and Forget", () => {
    const page = draw(tvs([DEN, LG]));
    expect(title(page)).toBe(say('helper.tvs.title'));
    expect(page).toContain(say('helper.tvs.body'));
    expect(page).toContain(say('remote.private'));
    expect(all(page, 'tv-name').map((found) => found.text)).toEqual(['Den', 'LG TV']);
    expect(all(page, 'tv-name').map((found) => /id="([^"]+)"/.exec(found.tag)?.[1])).toEqual(['tv-0-name', 'tv-1-name']);
    expect(all(page, 'tv-added').map((found) => found.text)).toEqual([say('helper.tvs.added', { day: 'December 4, 2026' }), say('helper.tvs.added', { day: 'January 15, 2026' })]);
    for (const id of ['tv-connect', 'tv-rename', 'tv-forget']) {
      const buttons = all(page, id);
      expect(buttons.map((found) => found.tag.includes('disabled')), id).toEqual([false, false]);
      expect(buttons.map((found) => /aria-describedby="([^"]+)"/.exec(found.tag)?.[1]), id).toEqual(['tv-0-name', 'tv-1-name']);
    }
    expect(all(page, 'tvs-note')).toEqual([]);
    expect(all(page, 'tvs-empty')).toEqual([]);
  });

  it('writes the day in Arabic with Latin digits', () => {
    const day = one(draw(tvs([DEN]), DEN, 'ar'), 'tv-added').text;
    expect(day).toContain('2026');
    expect(day).toContain('ديسمبر');
    expect(day).not.toMatch(new RegExp(`[${String.fromCharCode(0x660)}-${String.fromCharCode(0x669)}]`));
  });

  it('says an empty list and how to add a TV, a store that will not open, and a write that failed', () => {
    const empty = draw(tvs([]));
    expect(one(empty, 'tvs-empty').text).toBe(say('helper.tvs.empty'));
    expect(empty).toContain(say('helper.tvs.emptyHow'));
    expect(all(empty, 'tvs')).toEqual([]);
    const storage = draw(tvs([], null, 'storage'));
    expect(one(storage, 'tvs-note')).toEqual({ tag: expect.stringContaining('data-note="storage"') as string, text: say('helper.tvs.storage') });
    expect(all(storage, 'tvs-empty')).toEqual([]);
    expect(title(storage)).toBe(say('helper.tvs.title'));
    const failed = draw(tvs([DEN], null, 'failed'));
    expect(one(failed, 'tvs-note')).toEqual({ tag: expect.stringContaining('data-note="failed"') as string, text: say('helper.tvs.failed') });
    expect(all(failed, 'tv')).toHaveLength(1);
  });

  it("opens one form at a time, in its TV's place: the others' Rename and Forget wait, Connect doesn't", () => {
    const form: HelperTvsForm = { t: 'rename', id: 'lg', text: 'LG TV', bad: false, busy: false };
    const page = draw(tvs([DEN, LG], form));
    const rows = all(page, 'tv');
    expect(rows.map((row) => /data-form="([^"]+)"/.exec(row.tag)?.[1] ?? null)).toEqual([null, 'rename']);
    expect(one(page, 'tv-rename').tag).toContain('disabled=""');
    expect(one(page, 'tv-forget').tag).toContain('disabled=""');
    expect(one(page, 'tv-connect').tag).not.toContain('disabled');
    expect(one(page, 'tv-form').tag).toContain('data-form="rename"');
    const field = one(page, 'tv-name-input').tag;
    expect(field).toContain('value="LG TV"');
    expect(field).toContain('id="tv-1-input"');
    expect(field).toContain('maxLength="30"');
    expect(field).not.toContain('readOnly');
    expect(field).not.toContain('aria-invalid');
    expect(one(page, 'tv-name-hint').text).toBe(say('helper.tvs.nameHint'));
    expect(one(page, 'tv-save').text).toBe(say('remote.editSave'));
    expect(page).toContain('for="tv-1-input"');
  });

  it("says a blank name under the field, and waits while a rename or a forget writes", () => {
    const bad = draw(tvs([DEN], { t: 'rename', id: 'den', text: ' ', bad: true, busy: false }));
    expect(one(bad, 'tv-name-input').tag).toContain('aria-invalid="true"');
    expect(one(bad, 'tv-name-hint')).toEqual({ tag: expect.stringContaining('role="alert"') as string, text: say('helper.tvs.nameError') });
    const renaming = draw(tvs([DEN], { t: 'rename', id: 'den', text: 'Den 2', bad: false, busy: true }));
    expect(one(renaming, 'tv-name-input').tag).toContain('readOnly=""');
    expect(one(renaming, 'tv-save')).toEqual({ tag: expect.stringContaining('disabled=""') as string, text: say('helper.tvs.saving') });
    expect(one(renaming, 'tv-cancel').tag).toContain('disabled=""');
    const asking = draw(tvs([DEN], { t: 'forget', id: 'den', text: '', bad: false, busy: false }));
    expect(one(asking, 'tv-form').tag).toContain('data-form="forget"');
    expect(asking).toContain(say('helper.tvs.forgetTitle', { name: 'Den' }));
    expect(asking).toContain(say('helper.tvs.forgetBody'));
    expect(one(asking, 'tv-forget-confirm')).toEqual({ tag: expect.not.stringContaining('disabled') as string, text: say('helper.tvs.forget') });
    const forgetting = draw(tvs([DEN], { t: 'forget', id: 'den', text: '', bad: false, busy: true }));
    expect(one(forgetting, 'tv-forget-confirm')).toEqual({ tag: expect.stringContaining('disabled=""') as string, text: say('helper.tvs.saving') });
    expect(one(forgetting, 'tv-cancel').tag).toContain('disabled=""');
  });
});

describe("the helper's lineup (step 79d1)", () => {
  const EDITING: Editing = { row: nothing, act: nothing, form: nothing, input: nothing, save: nothing, pick: nothing, confirm: nothing, fresh: nothing };
  const CHANNELS: RelayRow[] = [
    { t: 'item', key: 'x:s:live:1', kind: 'live', name: 'One', num: 1 },
    { t: 'item', key: 'x:s:live:2', kind: 'live', name: 'Two', num: 2, hidden: true },
  ];
  const GROUP_ROWS: RelayRow[] = [{ t: 'group', src: 's', name: 'News', count: 2 }];

  /** `view`'s one shelf answered with `rows`. */
  const lineupOf = (view: LineupView, rows: readonly RelayRow[]): RemoteLineup => ({
    view,
    shelves: [{ of: scopesOf(view)[0]!, rows, total: rows.length, loading: false, answered: true, end: true, redo: null }],
    note: null,
    edit: NO_EDIT,
    saved: false,
  });
  /** The lineup panel as a page draws it: `/r`'s plays a channel, the helper's (`play` null) doesn't. */
  const panel = (lineup: RemoteLineup, play: Lining['play']): string =>
    renderToStaticMarkup(createElement(LineupPanel, { t: (key, values) => translate('en', key, values), lineup, enabled: true, lining: { open: nothing, more: nothing, play }, editing: EDITING }));
  const tagName = (tag: string): string | undefined => /^<(\w+)/.exec(tag)?.[1];

  it.each([
    ['group', { t: 'group', src: 's', name: 'News', source: 'Home' }],
    ['list', { t: 'list', id: 'kids', name: 'Kids' }],
  ] as const)("draws a %s's channels as rows that play nothing, each with its Edit", (_, view) => {
    const page = panel(lineupOf(view, CHANNELS), null);
    const rows = all(page, 'lineup-row');
    expect(rows.map((row) => tagName(row.tag))).toEqual(['div', 'div']);
    expect(rows.map((row) => /data-key="([^"]+)"/.exec(row.tag)?.[1])).toEqual(['x:s:live:1', 'x:s:live:2']);
    expect(rows.every((row) => row.tag.includes('data-t="item"'))).toBe(true);
    expect(page).toContain('>One<');
    expect(page).toContain('>Two<');
    expect(all(page, 'lineup-num').map((num) => num.text)).toEqual(['1', '2']);
    expect(all(page, 'lineup-edit').map((edit) => tagName(edit.tag))).toEqual(['button', 'button']);
    // `/r`'s rows are the channels' play buttons.
    expect(all(panel(lineupOf(view, CHANNELS), nothing), 'lineup-row').map((row) => tagName(row.tag))).toEqual(['button', 'button']);
  });

  it('keeps the way into a group a button', () => {
    const rows = all(panel(lineupOf({ t: 'groups', src: 's', source: 'Home' }, GROUP_ROWS), null), 'lineup-row');
    expect(rows.map((row) => tagName(row.tag))).toEqual(['button']);
    expect(rows[0]!.tag).toContain('data-t="group"');
  });
});

describe("the helper's tabs and the TV's settings (step 79d2)", () => {
  const PREFS: RelayPrefs = { lang: 'en', large: false, subs: null, size: 'm', bg: 'dark', color: 'white' };
  const read = (values: RelayPrefs | null, extra: Partial<RemotePrefs> = {}): RemotePrefs => ({ ...EMPTY_PREFS, values, ...extra });
  /** Each setting's choices, in the panel's order: its buttons' ids by group. */
  const CHOICES = {
    lang: ['en', 'ar'],
    large: ['off', 'on'],
    subs: ['off', 'ar', 'en'],
    size: ['s', 'm', 'l'],
    bg: ['dark', 'none', 'solid'],
    color: ['white', 'yellow', 'cyan', 'green'],
  } as const;
  const CONTROLS = Object.entries(CHOICES).flatMap(([group, values]) => values.map((value) => `pref-${group}-${value}`));
  const checked = (page: string | null): string[] => CONTROLS.filter((id) => all(page, id)[0]?.tag.includes('aria-pressed="true"') === true);
  const disabled = (page: string | null): boolean[] => CONTROLS.map((id) => one(page, id).tag.includes('disabled=""'));
  const DEFAULTS = ['pref-lang-en', 'pref-large-off', 'pref-subs-off', 'pref-size-m', 'pref-bg-dark', 'pref-color-white'];

  it('draws two tabs, Channels and Settings: Channels until Settings is chosen, each panel under its tab', () => {
    for (const tab of ['pad', 'search', 'lineup', 'settings'] as const) {
      const page = draw(connected('up', tab, read(PREFS)))!;
      const on = tab === 'settings' ? 'settings' : 'lineup';
      expect(one(page, 'tabs').tag, tab).toContain('role="tablist"');
      expect(one(page, 'tab-lineup'), tab).toEqual({ tag: expect.stringContaining(`aria-selected="${String(on === 'lineup')}"`) as string, text: say('remote.tabLineup') });
      expect(one(page, 'tab-settings'), tab).toEqual({ tag: expect.stringContaining(`aria-selected="${String(on === 'settings')}"`) as string, text: say('helper.tabSettings') });
      expect(one(page, 'tab-lineup').tag).toContain('aria-controls="panel-lineup"');
      expect(one(page, 'tab-settings').tag).toContain('aria-controls="panel-settings"');
      const panel = one(page, `panel-${on}`).tag;
      expect(panel).toContain('role="tabpanel"');
      expect(panel).toContain(`aria-labelledby="tab-${on}"`);
      expect(all(page, `panel-${on === 'lineup' ? 'settings' : 'lineup'}`), tab).toEqual([]);
      expect(all(page, 'lineup-slot').length, tab).toBe(on === 'lineup' ? 1 : 0);
      expect(all(page, 'pref-large-on').length, tab).toBe(on === 'settings' ? 1 : 0);
      const at = (id: string): number => page.indexOf(`data-testid="${id}"`);
      expect(at('status')).toBeLessThan(at('tabs'));
      expect(at('tabs')).toBeLessThan(at(`panel-${on}`));
      expect(at(`panel-${on}`)).toBeLessThan(at('tv-disconnect'));
    }
  });

  it('says it is reading the TV until the first answer, with no control', () => {
    for (const prefs of [EMPTY_PREFS, read(null, { busy: true })]) {
      const page = draw(connected('up', 'settings', prefs));
      expect(one(page, 'prefs-reading')).toEqual({ tag: expect.stringContaining('role="status"') as string, text: say('helper.prefs.reading') });
      for (const id of CONTROLS) expect(all(page, id), id).toEqual([]);
      expect(all(page, 'prefs-note')).toEqual([]);
    }
    expect(draw(connected('up', 'settings'))).toContain(say('helper.prefs.body'));
  });

  it("shows the TV's six as its answer gave them, each choice in the TV's words, all enabled while the link is up", () => {
    const page = draw(connected('up', 'settings', read(PREFS)))!;
    expect(all(page, 'prefs-reading')).toEqual([]);
    expect(checked(page)).toEqual(DEFAULTS);
    expect(disabled(page)).toEqual(CONTROLS.map(() => false));
    for (const [group, values] of Object.entries(CHOICES)) {
      expect(one(page, `prefs-${group}`).tag, group).toMatch(/^<fieldset/);
      for (const value of values) {
        const tag = one(page, `pref-${group}-${value}`).tag;
        expect(tag).toMatch(/^<button type="button"/);
        expect(tag).toMatch(/aria-pressed="(true|false)"/);
      }
    }
    const legends = [...page.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)].map((found) => found[1]);
    expect(legends).toEqual(['helper.prefs.lang', 'helper.prefs.large', 'helper.prefs.subs', 'helper.prefs.size', 'helper.prefs.bg', 'helper.prefs.color'].map((key) => say(key as MessageKey)));
    const labels = CONTROLS.map((id) => one(page, id).text);
    expect(labels).toEqual(
      (
        [
          'helper.prefs.en',
          'helper.prefs.ar',
          'helper.prefs.largeOff',
          'helper.prefs.largeOn',
          'helper.prefs.subsOff',
          'helper.prefs.ar',
          'helper.prefs.en',
          'helper.prefs.size.s',
          'helper.prefs.size.m',
          'helper.prefs.size.l',
          'helper.prefs.bg.dark',
          'helper.prefs.bg.none',
          'helper.prefs.bg.solid',
          'helper.prefs.color.white',
          'helper.prefs.color.yellow',
          'helper.prefs.color.cyan',
          'helper.prefs.color.green',
        ] as const
      ).map((key) => say(key)),
    );
    expect(one(page, 'pref-large-hint').text).toBe(say('helper.prefs.largeHint'));
    expect(one(page, 'prefs-large').tag).toContain('aria-describedby="pref-large-hint"');
    expect(one(page, 'prefs-lang').tag).not.toContain('aria-describedby');
    const other = draw(connected('up', 'settings', read({ lang: 'ar', large: true, subs: 'en', size: 'l', bg: 'solid', color: 'green' })));
    expect(checked(other)).toEqual(['pref-lang-ar', 'pref-large-on', 'pref-subs-en', 'pref-size-l', 'pref-bg-solid', 'pref-color-green']);
    expect(checked(draw(connected('up', 'settings', read({ ...PREFS, subs: 'ar' }))))).toContain('pref-subs-ar');
  });

  it('shows what a change asks while it goes, every control waiting, and none while the link is down', () => {
    const busy = draw(connected('up', 'settings', read(PREFS, { busy: true, asked: { color: 'yellow', large: true } })));
    expect(checked(busy)).toEqual(['pref-lang-en', 'pref-large-on', 'pref-subs-off', 'pref-size-m', 'pref-bg-dark', 'pref-color-yellow']);
    expect(disabled(busy)).toEqual(CONTROLS.map(() => true));
    expect(one(busy, 'panel-settings').tag).toContain('aria-busy="true"');
    expect(one(draw(connected('up', 'settings', read(PREFS))), 'panel-settings').tag).toContain('aria-busy="false"');
    for (const link of ['down', 'away'] as const) {
      const page = draw(connected(link, 'settings', read(PREFS)));
      expect(disabled(page), link).toEqual(CONTROLS.map(() => true));
      expect(checked(page), link).toEqual(DEFAULTS);
    }
  });

  it.each([
    ['refused', 'helper.prefs.refused'],
    ['failed', 'helper.prefs.failed'],
  ] as const)('says a change or a read the TV %s, with Try again, before the first answer too', (note, key) => {
    for (const values of [null, PREFS]) {
      const page = draw(connected('up', 'settings', read(values, { note })));
      expect(one(page, 'prefs-note')).toEqual({ tag: expect.stringContaining(`data-note="${note}"`) as string, text: say(key) });
      expect(one(page, 'prefs-note').tag).toContain('role="alert"');
      expect(one(page, 'prefs-retry')).toEqual({ tag: expect.not.stringContaining('disabled') as string, text: say('helper.tvs.again') });
      expect(all(page, 'prefs-reading')).toEqual([]);
      expect(all(page, 'pref-large-on').length).toBe(values === null ? 0 : 1);
      expect(one(draw(connected('down', 'settings', read(values, { note }))), 'prefs-retry').tag).toContain('disabled=""');
    }
  });

  it('sends each change at once, one value each; Try again reads; a tab says which', () => {
    const sent: Array<RelayPrefsSet | undefined> = [];
    const tabs: RemoteTab[] = [];
    const acts: HelperActs = { ...ACTS, prefs: (set) => sent.push(set), tab: (tab) => tabs.push(tab) };
    const press = (view: RemoteView, id: string, how: 'onChange' | 'onClick'): void => {
      const found = pressable(build(view, DEN, 'en', acts), id);
      expect(found, id).toHaveLength(1);
      (found[0]![how] as () => void)();
    };
    const settled = connected('up', 'settings', read(PREFS));
    for (const id of CONTROLS) press(settled, id, 'onClick');
    expect(sent).toEqual([
      { lang: 'en' },
      { lang: 'ar' },
      { large: false },
      { large: true },
      { subs: null },
      { subs: 'ar' },
      { subs: 'en' },
      { size: 's' },
      { size: 'm' },
      { size: 'l' },
      { bg: 'dark' },
      { bg: 'none' },
      { bg: 'solid' },
      { color: 'white' },
      { color: 'yellow' },
      { color: 'cyan' },
      { color: 'green' },
    ]);
    sent.length = 0;
    press(connected('up', 'settings', read(PREFS, { note: 'failed' })), 'prefs-retry', 'onClick');
    expect(sent).toEqual([undefined]);
    press(settled, 'tab-lineup', 'onClick');
    press(connected('up'), 'tab-settings', 'onClick');
    expect(tabs).toEqual(['lineup', 'settings']);
  });

  it('draws the tabs and the settings in Arabic', () => {
    const page = draw(connected('up', 'settings', read(PREFS)), DEN, 'ar');
    expect(one(page, 'tab-settings').text).toBe(say('helper.tabSettings', undefined, 'ar'));
    expect(one(page, 'tab-lineup').text).toBe(say('remote.tabLineup', undefined, 'ar'));
    expect(page).toContain(say('helper.prefs.color.cyan', undefined, 'ar'));
    expect(page).toContain(say('helper.prefs.largeHint', undefined, 'ar'));
  });
});
