import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RelayRow } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../src/phone/catalog';
import { t as translate } from '../src/phone/catalog';
import type { Lang } from '../src/phone/lang';
import type { HelperActs } from '../src/remote/HelperTvs';
import { helperView, tvName } from '../src/remote/HelperTvs';
import type { Editing, Lining } from '../src/remote/RemotePage';
import { LineupPanel } from '../src/remote/RemotePage';
import type { HelperEnd, HelperTvRow, HelperTvsForm, LineupView, RemoteLineup, RemoteLink, RemoteView } from '../src/remote/state';
import { EMPTY_LINEUP, NO_EDIT, scopesOf } from '../src/remote/state';

/**
 * The helper's page's views (RELAY step 79c2, `HelperTvs.tsx`), drawn to markup without a browser:
 * what each says and which ways on it offers. The page's e2e (`e2e/phone-remote-api.spec.ts`, "the
 * helper's page (step 79c2)") drives what a real TV reaches, with the focus moves; these cover the
 * rest: a removed TV's Forget on its way or failed, the TV's bye, a newer TV, a TV the relay never
 * sat, a connect's way, a store that won't open, a form while its write goes. Step 79d1 adds the
 * TV's lineup on the connected card, its channels no play buttons.
 */

const DEN: HelperTvRow = { id: 'den', name: 'Den', tv: 'tizen', added: Date.UTC(2026, 11, 4, 12) };
const LG: HelperTvRow = { id: 'lg', name: null, tv: 'webos', added: Date.UTC(2026, 0, 15, 12) };
const nothing = (): void => undefined;
const ACTS: HelperActs = { list: nothing, connect: nothing, disconnect: nothing, rename: nothing, forget: nothing, form: nothing, input: nothing, reload: nothing };
/** The lineup's place on the card: the connected view's lineup and whether it is enabled, as the page's panel gets them. */
const SLOT = (lineup: RemoteLineup, enabled: boolean): ReactNode => createElement('i', { 'data-testid': 'lineup-slot', 'data-view': lineup.view.t, 'data-enabled': String(enabled) });

/** The view as the helper's page draws it, or null for one it leaves to `/r`'s (`helperView`'s undefined). */
function draw(view: RemoteView, row: HelperTvRow | null = DEN, lang: Lang = 'en'): string | null {
  const node: ReactNode | undefined = helperView(view, (key, values) => translate(lang, key, values), { current: null }, { lang, row, acts: ACTS, lineup: SLOT });
  return node === undefined ? null : renderToStaticMarkup(node);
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
const connected = (link: RemoteLink): RemoteView =>
  // The link's state and the lineup reach the helper's card (no tabs until step 79d2); the rest is /r's.
  ({ kind: 'connected', sas: '', link, refused: null, field: null, typed: '', tab: 'pad', search: null, lineup: { ...EMPTY_LINEUP, view: GROUPS }, helper: null }) as unknown as RemoteView;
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

  it("says the link's state on the connected card, that the TV shows it while up, and Disconnect; no tabs", () => {
    const up = draw(connected('up'));
    expect(title(up)).toBe(say('helper.tvs.connectedTitle', { name: 'Den' }));
    expect(one(up, 'status')).toEqual({ tag: expect.stringContaining('class="phone__result"') as string, text: say('remote.up') });
    expect(one(up, 'status').tag).toContain('data-link="up"');
    expect(up).toContain(say('helper.tvs.shown'));
    expect(one(up, 'tv-disconnect').text).toBe(say('helper.tvs.disconnect'));
    expect(up).toContain(say('remote.private'));
    expect(all(up, 'tabs')).toEqual([]);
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
