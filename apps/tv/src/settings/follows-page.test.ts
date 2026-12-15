import type { CatalogItem, EpgProgramme } from '@lablo/core';
import type { GuideScanRequest, KeyItemsRequest, LoadedProfile, ProfileDoc, ProfileEdit, ProgrammeRequest, SourceRecord } from '@lablo/data';
import { applyProfileEdit, emptyProfile } from '@lablo/data';
import type { ProgrammeMatch } from '@lablo/data/client';
import { MAX_FOLLOWS } from '@lablo/data/client';
import type { Intent, KeyLike, TextKey } from '@lablo/platform-api';
import type { EditableLike } from '@lablo/ui';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuideTextMatches } from '../data/engine';
import { KEY_BATCH } from '../live/live-state';
import { GROUPS_VISIBLE } from './groups-state';
import type { DetailsReminders, DetailsTarget } from '../guide/programme-details';
import type { FollowsEngine, FollowsHost } from './follows-page';
import { FOLLOW_ADD, FOLLOW_CANCEL, FOLLOW_DETAILS, FOLLOW_FIELD, FOLLOW_FIRST_MATCH, FOLLOW_REMIND_ROW, FOLLOW_SAVE, FOLLOW_SCREEN, FOLLOW_SCREENS, FOLLOW_STOP_ROW, FOLLOWS_SCREEN, createFollowsPage, followRows, localDay } from './follows-page';

/**
 * Settings › "My teams" (RELAY step 68d1): the followed texts with their scans, the add dialog,
 * and one text's page (its matches by day, "Stop following"), against a fake data engine that
 * applies the profile's edits for real (`applyProfileEdit`). The e2e (`follows.spec.ts`) drives
 * it in the app.
 */

const MINUTE = 60_000;
/** Now: 1 December 2026, 20:00 local time. */
const NOW = new Date(2026, 11, 1, 20, 0).getTime();
/** Local `day` of December 2026 at `hour`:`minute`, in epoch minutes. */
const at = (day: number, hour: number, minute = 0): number => new Date(2026, 11, day, hour, minute).getTime() / MINUTE;

function item(key: string, name: string): CatalogItem {
  return {
    key,
    src: 's1',
    kind: 'live',
    name,
    normName: name.toLowerCase(),
    group: 'News',
    url: `http://panel.test/${key}.ts`,
    logo: null,
    epgId: `${key}.tv`,
    tvgName: null,
    matchName: null,
    chno: null,
    tvgShift: 0,
    catchup: null,
    radio: false,
    hints: null,
  };
}

/** The live channels the worker gives (`x` is gone, or locked now); `d` has a 7-day archive (step 68d2's "Start over"). */
const ITEMS: Record<string, CatalogItem> = {
  a: item('a', 'Alpha'),
  b: item('b', 'Beta'),
  c: item('c', 'Gamma'),
  d: { ...item('d', 'Delta'), url: 'http://panel.test:8080/live/u/p/104.ts', catchup: { mode: 'xc', days: 7, source: null } },
};
const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
const S2: SourceRecord = { id: 's2', type: 'm3u', name: 'Away', url: 'http://lists.test/b.m3u', added: 2 };

const m = (key: string, start: number, length = 60, title = `${key}@${start}`): ProgrammeMatch => ({ key, start, end: start + length, title });

type Kind = 'read' | 'edit' | 'scan' | 'keys' | 'programme';

class FakeEngine implements FollowsEngine {
  doc: ProfileDoc = { ...emptyProfile(), sources: [S1, S2] } as ProfileDoc;
  readonly edits: ProfileEdit[] = [];
  readonly scans: GuideScanRequest[] = [];
  readonly keyCalls: KeyItemsRequest[] = [];
  readonly programmeCalls: ProgrammeRequest[] = [];
  /** Each text's matches as the engine answers them (none: no matches). */
  found: Record<string, { matches: ProgrammeMatch[]; capped?: boolean }> = {};
  fail = new Set<Kind>();
  /** The edit answers `false` without writing (the profile changed under the page). */
  refuse = false;
  hold = new Set<Kind>();
  private readonly held: Record<Kind, Array<() => void>> = { read: [], edit: [], scan: [], keys: [], programme: [] };

  withFollows(...texts: string[]): this {
    this.doc = { ...this.doc, follows: texts.map((text) => ({ text })) } as ProfileDoc;
    return this;
  }

  private answer<T>(kind: Kind, value: () => T): Promise<T> {
    const run = (): Promise<T> => (this.fail.has(kind) ? Promise.reject(new Error(`${kind} failed`)) : Promise.resolve().then(value));
    if (!this.hold.has(kind)) return run();
    return new Promise<T>((resolve, reject) => {
      this.held[kind].push(() => void run().then(resolve, reject));
    });
  }

  /** Lets the oldest held call of `kind` answer. */
  release(kind: Kind): void {
    this.held[kind].shift()?.();
  }

  heldCount(kind: Kind): number {
    return this.held[kind].length;
  }

  profile(): Promise<LoadedProfile | null> {
    return this.answer('read', () => ({ doc: this.doc, newer: false, migratedFrom: null }));
  }

  editProfile(edit: ProfileEdit): Promise<boolean> {
    this.edits.push(edit);
    return this.answer('edit', () => {
      if (this.refuse) return false;
      const next = applyProfileEdit(this.doc, edit);
      if (next === null) return false;
      this.doc = next;
      return true;
    });
  }

  guideMatches(request: GuideScanRequest): Promise<GuideTextMatches[]> {
    this.scans.push(request);
    return this.answer('scan', () => request.texts.map((text) => ({ text, matches: this.found[text]?.matches ?? [], capped: this.found[text]?.capped ?? false })));
  }

  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    this.keyCalls.push(req);
    return this.answer('keys', () => req.keys.filter((k) => ITEMS[k] !== undefined).map((k) => ITEMS[k]!));
  }

  programme(req: ProgrammeRequest): Promise<EpgProgramme | null> {
    this.programmeCalls.push(req);
    return this.answer('programme', () => null);
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
};

/** Main's side of a match's details (step 68d2): reminders that toggle, and Watch. */
function fakeHost() {
  const on: string[] = [];
  const id = (t: DetailsTarget): string => `${t.key}@${t.start}`;
  const toggle = vi.fn((t: DetailsTarget): 'added' | 'removed' => {
    const at = on.indexOf(id(t));
    if (at === -1) on.push(id(t));
    else on.splice(at, 1);
    return at === -1 ? 'added' : 'removed';
  });
  const reminders: DetailsReminders = { has: (t) => on.indexOf(id(t)) !== -1, toggle };
  const watch = vi.fn<FollowsHost['watch']>();
  const remindAll = vi.fn<FollowsHost['remindAll']>();
  const host: FollowsHost = { reminders, watch, remindAll };
  return { host, toggle, watch, remindAll };
}

function setup(engine = new FakeEngine(), host?: FollowsHost) {
  const nav = createNavigator({
    root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 14 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  const input: EditableLike & { focused: number } = {
    focused: 0,
    focus() {
      this.focused += 1;
    },
    blur: () => undefined,
  };
  const find = vi.fn((id: string) => (id === FOLLOW_FIELD ? input : null));
  const platform = {
    textKey: (event: KeyLike): TextKey | null => (event.key === 'Enter' ? 'done' : null),
    onSoftKeyboard: () => () => undefined,
  };
  const clock = { now: NOW };
  const page = createFollowsPage({ nav, engine, platform, find, clock: () => clock.now, ...(host === undefined ? {} : { host }) });
  const where = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  /** OK on row `row` of the screen on top. */
  const ok = async (row: number): Promise<void> => {
    nav.top.focus('rows', row);
    await press('OK');
  };
  /** The add dialog with `typed` in its field, then OK on "Follow". */
  const follow = async (typed: string): Promise<void> => {
    await ok(0);
    expect(where()).toBe(`${FOLLOW_ADD} · field 0`);
    page.setText(typed);
    nav.top.focus('actions', FOLLOW_SAVE);
    await press('OK');
  };
  const count = (): number => (nav.top.zone('rows') as { count: number }).count;
  return { nav, engine, page, find, input, where, press, ok, follow, count, clock };
}

/** The page opened and settled on `engine`. */
async function opened(engine = new FakeEngine()) {
  const t = setup(engine);
  t.page.open();
  await flush();
  return t;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('localDay and followRows (step 68d1)', () => {
  it('counts local calendar days', () => {
    expect(localDay(new Date(2026, 11, 2, 0, 0).getTime()) - localDay(new Date(2026, 11, 1, 23, 59).getTime())).toBe(1);
    expect(localDay(new Date(2026, 11, 1, 0, 0).getTime())).toBe(localDay(new Date(2026, 11, 1, 23, 59).getTime()));
    expect(localDay(new Date(2027, 0, 1, 12).getTime()) - localDay(new Date(2026, 11, 31, 12).getTime())).toBe(1);
  });

  it('keeps the matches whose channel has a name, in their order, each with its day from the scan’s and its day’s first row', () => {
    const names = new Map([
      ['a', 'Alpha'],
      ['b', 'Beta'],
    ]);
    const matches = [m('a', at(1, 19, 30)), m('x', at(1, 21)), m('b', at(1, 22)), m('a', at(2, 0, 30)), m('b', at(2, 21)), m('x', at(4, 9)), m('a', at(4, 10))];
    expect(followRows(matches, names, NOW)).toEqual([
      { match: matches[0], channel: 'Alpha', days: 0, first: true },
      { match: matches[2], channel: 'Beta', days: 0, first: false },
      { match: matches[3], channel: 'Alpha', days: 1, first: true },
      { match: matches[4], channel: 'Beta', days: 1, first: false },
      { match: matches[6], channel: 'Alpha', days: 3, first: true },
    ]);
  });

  it('starts a day’s group at its first kept row, and gives a programme on air since yesterday a day before', () => {
    const names = new Map([['a', 'Alpha']]);
    // 30 November 23:00 to 2 December 01:00: on air now.
    const matches = [m('a', at(0, 23), 26 * 60), m('x', at(2, 9)), m('a', at(2, 10))];
    const rows = followRows(matches, names, NOW);
    expect(rows.map((r) => [r.days, r.first])).toEqual([
      [-1, true],
      [1, true],
    ]);
    expect(followRows([], names, NOW)).toEqual([]);
  });
});

describe('the texts (step 68d1)', () => {
  it('reads them at the opening: "Add" then a row per text, then one scan of every text at the clock', async () => {
    const engine = new FakeEngine().withFollows('Clock', 'Bars');
    engine.found = { Clock: { matches: [m('a', at(1, 21))] }, Bars: { matches: [], capped: false } };
    engine.hold.add('read');
    const t = setup(engine);
    t.page.open();
    // (An empty zone's focus is -1.)
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows -1`);
    expect(t.page.status.value).toBe('loading');
    expect(t.count()).toBe(0);
    expect(t.page.pending.value).toBe(1);
    engine.release('read');
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.page.texts.value).toEqual([{ text: 'Clock' }, { text: 'Bars' }]);
    expect(t.count()).toBe(3);
    expect(t.nav.top.zone('rows')).toMatchObject({ visible: GROUPS_VISIBLE });
    expect(engine.scans).toEqual([{ texts: ['Clock', 'Bars'], at: NOW }]);
    expect(t.page.answers.value.get('Clock')).toEqual({ state: 'done', matches: [m('a', at(1, 21))], capped: false, at: NOW });
    expect(t.page.answers.value.get('Bars')).toEqual({ state: 'done', matches: [], capped: false, at: NOW });
    expect(t.page.pending.value).toBe(0);
  });

  it('shows the answers only once the scan is in (none yet: looking)', async () => {
    const engine = new FakeEngine().withFollows('Clock');
    engine.hold.add('scan');
    const t = await opened(engine);
    expect(t.page.answers.value.size).toBe(0);
    expect(t.page.pending.value).toBe(1);
    engine.release('scan');
    await flush();
    expect(t.page.answers.value.get('Clock')).toMatchObject({ state: 'done' });
  });

  it('scans nothing with no texts: only "Add"', async () => {
    const t = await opened();
    expect(t.page.status.value).toBe('ready');
    expect(t.count()).toBe(1);
    expect(t.engine.scans).toEqual([]);
  });

  it('says a failed read, and a failed scan for each text', async () => {
    const engine = new FakeEngine().withFollows('Clock', 'Bars');
    engine.fail.add('read');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await opened(engine);
    expect(t.page.status.value).toBe('failed');
    expect(t.count()).toBe(0);
    engine.fail.delete('read');
    engine.fail.add('scan');
    const u = await opened(engine);
    expect(u.page.answers.value.get('Clock')).toEqual({ state: 'failed' });
    expect(u.page.answers.value.get('Bars')).toEqual({ state: 'failed' });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('drops a read and a scan answered after Back, and reads again at the next opening', async () => {
    const engine = new FakeEngine().withFollows('Clock');
    engine.hold.add('read');
    const t = setup(engine);
    t.page.open();
    await t.press('BACK');
    expect(t.where()).toBe('settings · items 0');
    expect(t.page.screen.value).toBeNull();
    engine.release('read');
    await flush();
    expect(t.page.status.value).toBe('loading');
    expect(engine.scans).toEqual([]);
    engine.hold.delete('read');
    engine.hold.add('scan');
    t.page.open();
    await flush();
    await t.press('BACK');
    engine.release('scan');
    await flush();
    expect(t.page.answers.value.size).toBe(0);
    t.page.open();
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.page.answers.value.size).toBe(0);
    engine.release('scan');
    await flush();
    expect(t.page.answers.value.get('Clock')).toMatchObject({ state: 'done' });
  });

  it('keeps the answers in when a later scan fails, failing only the texts with none', async () => {
    const engine = new FakeEngine().withFollows('Clock');
    engine.found = { Clock: { matches: [m('a', at(1, 21))] } };
    const t = await opened(engine);
    engine.fail.add('scan');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await t.follow('Bars');
    expect(t.page.answers.value.get('Clock')).toMatchObject({ state: 'done', matches: [m('a', at(1, 21))] });
    expect(t.page.answers.value.get('Bars')).toEqual({ state: 'failed' });
  });

  it('stays ready when a read after a refused edit fails', async () => {
    const engine = new FakeEngine().withFollows('Bars');
    const t = await opened(engine);
    engine.refuse = true;
    engine.fail.add('read');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await t.follow('Clock');
    expect(t.page.status.value).toBe('ready');
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }]);
  });

  it('drops an earlier scan’s answer once a later one is out', async () => {
    const engine = new FakeEngine().withFollows('Clock');
    engine.hold.add('scan');
    const t = await opened(engine);
    engine.hold.delete('scan');
    engine.found = { Clock: { matches: [m('a', at(1, 21))] }, Bars: { matches: [m('b', at(1, 22))] } };
    await t.follow('Bars');
    expect(t.page.answers.value.get('Bars')).toMatchObject({ state: 'done' });
    engine.found = {};
    engine.release('scan');
    await flush();
    expect(t.page.answers.value.get('Clock')).toMatchObject({ matches: [m('a', at(1, 21))] });
  });
});

describe('the add dialog (step 68d1)', () => {
  it('opens on "Add", its field first; OK on the field opens the keyboard; Cancel and Back close it', async () => {
    const t = await opened();
    await t.ok(0);
    expect(t.where()).toBe(`${FOLLOW_ADD} · field 0`);
    expect(t.page.adding.value).toBe(true);
    expect(t.page.text.value).toBe('');
    await t.press('OK');
    expect(t.find).toHaveBeenCalledWith(FOLLOW_FIELD);
    expect(t.page.editor.editing.value).toBe(FOLLOW_FIELD);
    t.page.editor.field(FOLLOW_FIELD).onEditBlur();
    t.nav.top.focus('actions', FOLLOW_CANCEL);
    await t.press('OK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.page.adding.value).toBe(false);
    await t.ok(0);
    await t.press('BACK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.page.adding.value).toBe(false);
    expect(t.engine.edits).toEqual([]);
  });

  it(`does nothing on "Add" at ${MAX_FOLLOWS} texts`, async () => {
    const engine = new FakeEngine().withFollows(...Array.from({ length: MAX_FOLLOWS }, (_, i) => `Text ${i}`));
    const t = await opened(engine);
    expect(t.count()).toBe(MAX_FOLLOWS + 1);
    await t.ok(0);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.page.adding.value).toBe(false);
  });

  it("opens from another screen on the empty form (step 96q1, Home's tile); Back leaves the page under it", async () => {
    const t = setup(new FakeEngine().withFollows('Bars'));
    t.page.openAdd();
    // Not before the texts are read: the page alone, with no row yet.
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows -1`);
    expect(t.page.adding.value).toBe(false);
    await flush();
    expect(t.where()).toBe(`${FOLLOW_ADD} · field 0`);
    expect(t.page.text.value).toBe('');
    await t.press('BACK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    await t.press('BACK');
    expect(t.where()).toBe('settings · items 0');
  });

  it("opens filled in with a programme's title, the focus on Follow: one OK follows it (step 96q)", async () => {
    const t = setup(new FakeEngine().withFollows('Bars'));
    t.page.openAdd(' Desert  Falcons ');
    await flush();
    expect(t.where()).toBe(`${FOLLOW_ADD} · actions ${FOLLOW_SAVE}`);
    expect(t.page.text.value).toBe('Desert Falcons');
    await t.press('OK');
    expect(t.engine.doc.follows).toEqual([{ text: 'Bars' }, { text: 'Desert Falcons' }]);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 2`);
    // "Add" on the page afterwards is empty again.
    await t.ok(0);
    expect(t.page.text.value).toBe('');
    expect(t.where()).toBe(`${FOLLOW_ADD} · field 0`);
  });

  it('opens no form for a title followed already (its row focused), with no room left, or over a screen opened meanwhile', async () => {
    const followed = setup(new FakeEngine().withFollows('Bars', 'desert falcons'));
    followed.page.openAdd('Desert Falcons');
    await flush();
    expect(followed.where()).toBe(`${FOLLOWS_SCREEN} · rows 2`);
    expect(followed.page.adding.value).toBe(false);
    const full = setup(new FakeEngine().withFollows(...Array.from({ length: MAX_FOLLOWS }, (_, i) => `Text ${i}`)));
    full.page.openAdd('Desert Falcons');
    await flush();
    expect(full.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(full.page.adding.value).toBe(false);
    const early = setup();
    early.page.openAdd('Desert Falcons');
    // (A reminder's Watch, say: the player over the page.)
    early.nav.push({ id: 'player', zones: [{ kind: 'list', id: 'seek', axis: 'horizontal', count: 1 }] });
    await flush();
    expect(early.where()).toBe('player · seek 0');
    expect(early.page.adding.value).toBe(false);
    early.nav.pop();
    expect(early.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    const left = setup();
    left.page.openAdd('Desert Falcons');
    left.nav.handle('BACK');
    await flush();
    expect(left.where()).toBe('settings · items 0');
    expect(left.page.adding.value).toBe(false);
  });

  it('follows the text as followText leaves it: the new row focused, every text scanned again', async () => {
    const engine = new FakeEngine().withFollows('Bars');
    const t = await opened(engine);
    await t.follow('  Clock   and tone ');
    expect(engine.edits).toEqual([{ kind: 'follow', change: { op: 'add', text: 'Clock and tone' } }]);
    expect(engine.doc.follows).toEqual([{ text: 'Bars' }, { text: 'Clock and tone' }]);
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }, { text: 'Clock and tone' }]);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 2`);
    expect(t.page.adding.value).toBe(false);
    expect(t.count()).toBe(3);
    expect(engine.scans.map((s) => s.texts)).toEqual([['Bars'], ['Bars', 'Clock and tone']]);
    expect(t.page.answers.value.has('Clock and tone')).toBe(true);
  });

  it('says an empty text, and the next typing takes the line away', async () => {
    const t = await opened();
    await t.follow('   ');
    expect(t.page.problem.value).toBe('empty');
    expect(t.where()).toBe(`${FOLLOW_ADD} · actions 0`);
    expect(t.engine.edits).toEqual([]);
    t.page.setText('C');
    expect(t.page.problem.value).toBeNull();
  });

  it('closes on the row of a text followed already (case ignored), with no edit', async () => {
    const engine = new FakeEngine().withFollows('Bars', 'Clock', 'Tone');
    const t = await opened(engine);
    await t.follow(' clock ');
    expect(engine.edits).toEqual([]);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 2`);
    expect(t.page.adding.value).toBe(false);
  });

  it('reads the texts again and closes when the edit answers false', async () => {
    const engine = new FakeEngine().withFollows('Bars');
    const t = await opened(engine);
    engine.refuse = true;
    engine.doc = { ...engine.doc, follows: [{ text: 'Bars' }, { text: 'Elsewhere' }] } as ProfileDoc;
    await t.follow('Clock');
    expect(t.page.adding.value).toBe(false);
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }, { text: 'Elsewhere' }]);
    expect(t.count()).toBe(3);
  });

  it('says a failed edit and stays; OK while the edit is out sends nothing more', async () => {
    const t = await opened();
    t.engine.hold.add('edit');
    await t.follow('Clock');
    await t.press('OK');
    expect(t.engine.edits).toHaveLength(1);
    t.engine.fail.add('edit');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.engine.release('edit');
    await flush();
    expect(t.page.problem.value).toBe('failed');
    expect(t.where()).toBe(`${FOLLOW_ADD} · actions 0`);
    expect(t.page.texts.value).toEqual([]);
    t.engine.fail.delete('edit');
    t.engine.hold.delete('edit');
    await t.press('OK');
    expect(t.page.problem.value).toBeNull();
    expect(t.page.texts.value).toEqual([{ text: 'Clock' }]);
  });

  it('keeps the focus where Back took it when the edit lands after, and still adds the row', async () => {
    const engine = new FakeEngine().withFollows('Bars');
    const t = await opened(engine);
    engine.hold.add('edit');
    await t.follow('Clock');
    await t.press('BACK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    engine.release('edit');
    await flush();
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }, { text: 'Clock' }]);
    expect(t.count()).toBe(3);
  });
});

describe("a text's page (step 68d1)", () => {
  /** The page settled on texts Clock, Bars, Tone; Clock's matches over three days. */
  async function onText(engine = new FakeEngine()) {
    engine.withFollows('Clock', 'Bars', 'Tone');
    if (Object.keys(engine.found).length === 0) engine.found = { Clock: { matches: [m('a', at(1, 21)), m('x', at(1, 22)), m('b', at(2, 9)), m('c', at(3, 20))] } };
    return opened(engine);
  }

  it('opens on OK, reads the channels of its matches from the stored sources, and focuses the first match', async () => {
    const engine = new FakeEngine();
    engine.hold.add('keys');
    const t = await onText(engine);
    await t.ok(1);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 0`);
    expect(t.page.shown.value).toEqual({ text: 'Clock', status: 'loading' });
    expect(t.count()).toBe(2);
    expect(engine.keyCalls).toEqual([{ keys: ['a', 'x', 'b', 'c'], kind: 'live', sources: ['s1', 's2'], limit: 4 }]);
    engine.release('keys');
    await flush();
    expect(t.page.shown.value).toEqual({ text: 'Clock', status: 'ready' });
    expect(t.page.rows.value.map((r) => [r.match.key, r.channel, r.days, r.first])).toEqual([
      ['a', 'Alpha', 0, true],
      ['b', 'Beta', 1, true],
      ['c', 'Gamma', 2, true],
    ]);
    expect(t.count()).toBe(5);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    expect(t.page.pending.value).toBe(0);
  });

  it('leaves the focus alone when a key was pressed before the rows came in', async () => {
    const engine = new FakeEngine();
    engine.hold.add('keys');
    const t = await onText(engine);
    await t.ok(1);
    await t.press('DOWN');
    engine.release('keys');
    await flush();
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 1`);
  });

  it(`reads the names ${KEY_BATCH} keys a call`, async () => {
    const engine = new FakeEngine();
    const matches = Array.from({ length: KEY_BATCH + 5 }, (_, i) => m(`k${i}`, at(1, 21) + i));
    engine.found = { Clock: { matches } };
    const t = await onText(engine);
    await t.ok(1);
    expect(engine.keyCalls.map((c) => [c.keys.length, c.limit, c.keys[0]])).toEqual([
      [KEY_BATCH, KEY_BATCH, 'k0'],
      [5, 5, `k${KEY_BATCH}`],
    ]);
  });

  it('reads each channel once', async () => {
    const engine = new FakeEngine();
    engine.found = { Clock: { matches: [m('a', at(1, 21)), m('b', at(1, 22)), m('a', at(2, 21))] } };
    const t = await onText(engine);
    await t.ok(1);
    expect(engine.keyCalls.map((c) => c.keys)).toEqual([['a', 'b']]);
    expect(t.page.rows.value.map((r) => [r.channel, r.days, r.first])).toEqual([
      ['Alpha', 0, true],
      ['Beta', 0, false],
      ['Alpha', 1, true],
    ]);
  });

  it('waits for a scan still out, then reads its names', async () => {
    const engine = new FakeEngine();
    engine.hold.add('scan');
    const t = await onText(engine);
    await t.ok(1);
    expect(engine.keyCalls).toEqual([]);
    expect(t.page.shown.value).toEqual({ text: 'Clock', status: 'loading' });
    engine.release('scan');
    await flush();
    expect(engine.keyCalls).toHaveLength(1);
    expect(t.page.rows.value).toHaveLength(3);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
  });

  it('has only the switch and "Stop following" for no matches (no read), and says a failed scan or a failed read', async () => {
    const t = await onText();
    await t.ok(2);
    expect(t.page.shown.value).toEqual({ text: 'Bars', status: 'ready' });
    expect(t.engine.keyCalls).toEqual([]);
    expect(t.count()).toBe(2);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 0`);
    await t.press('BACK');

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = new FakeEngine();
    failing.fail.add('scan');
    const u = await onText(failing);
    await u.ok(1);
    expect(u.page.shown.value).toEqual({ text: 'Clock', status: 'failed' });
    expect(u.count()).toBe(2);

    const unnamed = new FakeEngine();
    unnamed.fail.add('keys');
    const v = await onText(unnamed);
    await v.ok(1);
    expect(v.page.shown.value).toEqual({ text: 'Clock', status: 'failed' });
    expect(v.page.rows.value).toEqual([]);
    expect(v.count()).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('goes back to the texts on Back, the focus on its row, and drops names read after', async () => {
    const engine = new FakeEngine();
    engine.hold.add('keys');
    const t = await onText(engine);
    await t.ok(1);
    await t.press('BACK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 1`);
    expect(t.page.shown.value).toBeNull();
    engine.release('keys');
    await flush();
    expect(t.page.rows.value).toEqual([]);
    expect(t.page.shown.value).toBeNull();
  });

  it('drops a text’s names that land on another text’s page', async () => {
    const engine = new FakeEngine();
    engine.hold.add('keys');
    const t = await onText(engine);
    await t.ok(1);
    await t.press('BACK');
    await t.ok(3);
    expect(t.page.shown.value).toEqual({ text: 'Tone', status: 'ready' });
    engine.release('keys');
    await flush();
    expect(t.page.shown.value).toEqual({ text: 'Tone', status: 'ready' });
    expect(t.page.rows.value).toEqual([]);
    expect(t.count()).toBe(2);
  });

  it('reads a newer answer’s names once the page scans again under it', async () => {
    const engine = new FakeEngine();
    const t = await onText(engine);
    await t.ok(1);
    expect(engine.keyCalls).toHaveLength(1);
    // (Another text's page later: the answers changed, this one's didn't.)
    await t.press('BACK');
    await t.follow('Dawn');
    expect(engine.keyCalls).toHaveLength(1);
    await t.ok(1);
    expect(engine.keyCalls).toHaveLength(2);
  });

  it('stops following: the text out, back on the row that takes its place', async () => {
    const t = await onText();
    await t.ok(2);
    await t.ok(1);
    expect(t.engine.edits).toEqual([{ kind: 'follow', change: { op: 'remove', text: 'Bars' } }]);
    expect(t.engine.doc.follows).toEqual([{ text: 'Clock' }, { text: 'Tone' }]);
    expect(t.page.texts.value).toEqual([{ text: 'Clock' }, { text: 'Tone' }]);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 2`);
    expect(t.page.shown.value).toBeNull();
    expect(t.count()).toBe(3);
    // The last one: the row above.
    await t.ok(2);
    await t.ok(1);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 1`);
    await t.ok(1);
    await t.ok(1);
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.count()).toBe(1);
    expect('follows' in t.engine.doc).toBe(false);
  });

  it('reads the texts again when Stop following answers false; says a failed one and stays', async () => {
    const t = await onText();
    await t.ok(1);
    t.engine.refuse = true;
    t.engine.doc = { ...t.engine.doc, follows: [{ text: 'Bars' }] } as ProfileDoc;
    await t.ok(1);
    expect(t.page.shown.value).toBeNull();
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }]);
    expect(t.count()).toBe(2);

    const u = await onText();
    u.engine.hold.add('edit');
    await u.ok(3);
    await u.ok(1);
    await u.press('OK');
    expect(u.engine.edits).toHaveLength(1);
    u.engine.fail.add('edit');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    u.engine.release('edit');
    await flush();
    expect(u.page.problem.value).toBe('failed');
    expect(u.where()).toBe(`${FOLLOW_SCREEN} · rows 1`);
    expect(u.page.texts.value).toHaveLength(3);
  });

  it('takes the text out when Back left the page before the edit landed, the texts’ focus on the row that takes its place', async () => {
    const t = await onText();
    t.engine.hold.add('edit');
    await t.ok(1);
    await t.ok(1);
    await t.press('BACK');
    await t.ok(2);
    expect(t.page.shown.value).toMatchObject({ text: 'Bars' });
    t.engine.release('edit');
    await flush();
    // (Bars' page stays open.)
    expect(t.page.shown.value).toMatchObject({ text: 'Bars' });
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 0`);
    expect(t.page.texts.value).toEqual([{ text: 'Bars' }, { text: 'Tone' }]);
    await t.press('BACK');
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 1`);
  });
});

describe('a match’s details (step 68d2)', () => {
  /** Delta's on air with its archive (19:30–20:30), Gamma's on air without one (19:45–20:15), Alpha's to come (21:00). */
  const DELTA = m('d', at(1, 19, 30), 60);
  const GAMMA = m('c', at(1, 19, 45), 30);
  const ALPHA = m('a', at(1, 21));

  /** "Clock"'s page with its three matches (rows 2–4), and main's host. */
  async function onPage(engine = new FakeEngine(), withHost = true) {
    engine.withFollows('Clock').found = { Clock: { matches: [DELTA, GAMMA, ALPHA] } };
    const h = fakeHost();
    const t = setup(engine, withHost ? h.host : undefined);
    t.page.open();
    await flush();
    await t.ok(1);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    return { ...t, ...h };
  }
  const shownTarget = (t: { page: ReturnType<typeof createFollowsPage> }): DetailsTarget | undefined => t.page.details?.shown.value?.target;

  it('opens the guide’s details over the page for a match to come: "Remind me" (focused), "Watch the channel", "Close"', async () => {
    const engine = new FakeEngine();
    engine.hold.add('programme');
    const t = await onPage(engine);
    expect(t.page.textScreen.value?.id).toBe(FOLLOW_SCREEN);
    await t.ok(4);
    expect(t.where()).toBe(`${FOLLOW_DETAILS} · actions 0`);
    const target = { key: 'a', channel: { name: 'Alpha' }, start: ALPHA.start, end: ALPHA.end, title: ALPHA.title, archive: false, coming: true, onAir: false };
    expect(t.page.details!.shown.value).toEqual({ target, status: 'reading', programme: null });
    expect(t.page.details!.actions(target)).toEqual(['remind', 'watch', 'close']);
    // Its programme's read, counted until it answers.
    expect(t.engine.programmeCalls).toEqual([{ key: 'a', start: ALPHA.start }]);
    expect(t.page.pending.value).toBe(1);
    t.engine.release('programme');
    await flush();
    expect(t.page.pending.value).toBe(0);
    expect(t.page.details!.shown.value?.status).toBe('read');
    // "Remind me": main's reminders; the dialog stays.
    await t.press('OK');
    expect(t.toggle).toHaveBeenCalledWith(target);
    expect(t.page.details!.reminded()).toBe(true);
    expect(t.where()).toBe(`${FOLLOW_DETAILS} · actions 0`);
    // "Watch the channel": the host once the dialog has closed, the text's page under it.
    await t.press('RIGHT', 'OK');
    expect(t.watch).toHaveBeenCalledWith('a', null);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 4`);
    // "Close", and Back, close it on the match.
    await t.press('OK', 'RIGHT', 'RIGHT', 'OK');
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 4`);
    await t.press('OK', 'BACK');
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 4`);
    expect(t.watch).toHaveBeenCalledTimes(1);
    expect(t.page.textScreen.value?.id).toBe(FOLLOW_SCREEN);
  });

  it('gives a match on air "Watch live", and "Start over" when its channel’s archive holds it', async () => {
    const t = await onPage();
    // Delta's archive holds it.
    await t.press('OK');
    expect(shownTarget(t)).toEqual({ key: 'd', channel: { name: 'Delta' }, start: DELTA.start, end: DELTA.end, title: DELTA.title, archive: true, coming: false, onAir: true });
    expect(t.page.details!.actions(shownTarget(t)!)).toEqual(['live', 'startOver', 'close']);
    await t.press('OK');
    expect(t.watch).toHaveBeenLastCalledWith('d', null);
    await t.press('OK', 'RIGHT', 'OK');
    expect(t.watch).toHaveBeenLastCalledWith('d', { start: DELTA.start, end: DELTA.end, title: DELTA.title });
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    // Gamma's channel has no archive: "Watch live" and "Close".
    await t.ok(3);
    expect(shownTarget(t)).toMatchObject({ key: 'c', archive: false, coming: false, onAir: true });
    expect(t.page.details!.actions(shownTarget(t)!)).toEqual(['live', 'close']);
    await t.press('BACK');
    // At its very start a programme is on air (its archive holds nothing yet).
    t.clock.now = ALPHA.start * MINUTE;
    await t.ok(4);
    expect(shownTarget(t)).toMatchObject({ key: 'a', archive: false, coming: false, onAir: true });
    expect(t.toggle).not.toHaveBeenCalled();
  });

  it('gives a match that ended while the page showed the guide’s past programme’s buttons', async () => {
    const t = await onPage();
    // At its very end Delta's programme is over: from its archive.
    t.clock.now = DELTA.end * MINUTE;
    await t.press('OK');
    expect(shownTarget(t)).toMatchObject({ key: 'd', archive: true, coming: false, onAir: false });
    expect(t.page.details!.actions(shownTarget(t)!)).toEqual(['archive', 'watch', 'close']);
    await t.press('OK');
    expect(t.watch).toHaveBeenLastCalledWith('d', { start: DELTA.start, end: DELTA.end, title: DELTA.title });
    // Gamma's, over and no archive.
    await t.ok(3);
    expect(t.page.details!.actions(shownTarget(t)!)).toEqual(['watch', 'close']);
  });

  it('does nothing without main’s host, or while "Stop following" is out', async () => {
    const bare = await onPage(new FakeEngine(), false);
    expect(bare.page.details).toBeNull();
    await bare.press('OK');
    expect(bare.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    const engine = new FakeEngine();
    const t = await onPage(engine);
    engine.hold.add('edit');
    await t.ok(1);
    await t.ok(2);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    expect(t.page.details!.shown.value).toBeNull();
    engine.release('edit');
    await flush();
    expect(t.where()).toBe(`${FOLLOWS_SCREEN} · rows 0`);
    expect(t.page.textScreen.value).toBeNull();
  });

  it('drops its read once the page is disposed', async () => {
    const engine = new FakeEngine();
    engine.hold.add('programme');
    const t = await onPage(engine);
    await t.press('OK');
    t.page.dispose();
    engine.release('programme');
    await flush();
    expect(t.page.details!.shown.value?.status).toBe('reading');
  });
});

describe('"Remind me of all": the switch on a text’s page (step 68e1)', () => {
  /** "Clock"'s page (with its matches) and Bars', with main's host. */
  async function onSwitch(engine = new FakeEngine(), withHost = true) {
    engine.withFollows('Clock', 'Bars').found = { Clock: { matches: [m('a', at(1, 21)), m('b', at(2, 9))] } };
    const h = fakeHost();
    const t = setup(engine, withHost ? h.host : undefined);
    t.page.open();
    await flush();
    await t.ok(1);
    return { ...t, ...h };
  }

  it('is row 0, "Stop following" row 1, the matches from row 2 (the first focused)', async () => {
    expect([FOLLOW_REMIND_ROW, FOLLOW_STOP_ROW, FOLLOW_FIRST_MATCH]).toEqual([0, 1, 2]);
    const t = await onSwitch();
    expect(t.count()).toBe(4);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 2`);
    expect(t.page.reminds('Clock')).toBe(false);
  });

  it('turns on with OK: the profile’s switch, the texts, then main adds the reminders; OK again turns it off and adds nothing', async () => {
    const t = await onSwitch();
    await t.ok(FOLLOW_REMIND_ROW);
    expect(t.engine.edits).toEqual([{ kind: 'follow', change: { op: 'remind', text: 'Clock', on: true } }]);
    expect(t.engine.doc.follows).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(t.page.texts.value).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(t.page.reminds('Clock')).toBe(true);
    expect(t.page.reminds('Bars')).toBe(false);
    expect(t.remindAll).toHaveBeenCalledTimes(1);
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 0`);
    expect(t.page.shown.value).toEqual({ text: 'Clock', status: 'ready' });
    await t.press('OK');
    expect(t.engine.edits[1]).toEqual({ kind: 'follow', change: { op: 'remind', text: 'Clock', on: false } });
    expect(t.page.texts.value).toEqual([{ text: 'Clock' }, { text: 'Bars' }]);
    expect(t.page.reminds('Clock')).toBe(false);
    expect(t.remindAll).toHaveBeenCalledTimes(1);
    expect(t.page.pending.value).toBe(0);
  });

  it('writes the switch without main’s host (nothing to tell)', async () => {
    const t = await onSwitch(new FakeEngine(), false);
    await t.ok(FOLLOW_REMIND_ROW);
    expect(t.engine.doc.follows).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(t.page.reminds('Clock')).toBe(true);
  });

  it('reads the texts again when the edit answers false, and stays on the page', async () => {
    const t = await onSwitch();
    t.engine.refuse = true;
    t.engine.doc = { ...t.engine.doc, follows: [{ text: 'Clock', remind: true }, { text: 'Bars' }] } as ProfileDoc;
    await t.ok(FOLLOW_REMIND_ROW);
    expect(t.page.texts.value).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
    expect(t.page.reminds('Clock')).toBe(true);
    expect(t.remindAll).not.toHaveBeenCalled();
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 0`);
    expect(t.page.shown.value).toMatchObject({ text: 'Clock' });
  });

  it('says a failed edit on its own row and stays; OK while an edit is out sends nothing more, nor does Stop', async () => {
    const t = await onSwitch();
    t.engine.hold.add('edit');
    await t.ok(FOLLOW_REMIND_ROW);
    await t.press('OK');
    await t.ok(FOLLOW_STOP_ROW);
    expect(t.engine.edits).toHaveLength(1);
    t.engine.fail.add('edit');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.engine.release('edit');
    await flush();
    expect(t.page.problem.value).toBe('remind');
    expect(t.page.reminds('Clock')).toBe(false);
    expect(t.remindAll).not.toHaveBeenCalled();
    expect(t.where()).toBe(`${FOLLOW_SCREEN} · rows 1`);
    // The next try clears it.
    t.engine.fail.delete('edit');
    t.engine.hold.delete('edit');
    await t.ok(FOLLOW_REMIND_ROW);
    expect(t.page.problem.value).toBeNull();
    expect(t.page.reminds('Clock')).toBe(true);
  });

  it('still tells main when Back left My teams before the edit landed (the switch is on)', async () => {
    const t = await onSwitch();
    t.engine.hold.add('edit');
    await t.ok(FOLLOW_REMIND_ROW);
    await t.press('BACK', 'BACK');
    expect(t.where()).toBe('settings · items 0');
    t.engine.release('edit');
    await flush();
    expect(t.remindAll).toHaveBeenCalledTimes(1);
    expect(t.engine.doc.follows).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }]);
  });

  it('keeps each text’s switch through an add and a Stop following', async () => {
    const engine = new FakeEngine();
    engine.doc = { ...engine.doc, follows: [{ text: 'Clock', remind: true }, { text: 'Bars' }] } as ProfileDoc;
    const t = setup(engine);
    t.page.open();
    await flush();
    expect(t.page.reminds('Clock')).toBe(true);
    await t.follow('Dawn');
    expect(t.page.texts.value).toEqual([{ text: 'Clock', remind: true }, { text: 'Bars' }, { text: 'Dawn' }]);
    await t.ok(2);
    await t.ok(FOLLOW_STOP_ROW);
    expect(t.page.texts.value).toEqual([{ text: 'Clock', remind: true }, { text: 'Dawn' }]);
  });
});

describe('the page’s screens and its end (step 68d1)', () => {
  it('names its screens: a match’s details too (step 68d2)', () => {
    expect(FOLLOW_SCREENS).toEqual([FOLLOWS_SCREEN, FOLLOW_ADD, FOLLOW_SCREEN, FOLLOW_DETAILS]);
    expect(FOLLOW_DETAILS).toBe('follow-programme');
  });

  it('opens nothing once disposed, and drops what lands after', async () => {
    const engine = new FakeEngine().withFollows('Clock');
    engine.hold.add('read');
    const t = setup(engine);
    t.page.open();
    t.page.dispose();
    engine.release('read');
    await flush();
    expect(t.page.status.value).toBe('loading');
    t.nav.pop();
    t.page.open();
    expect(t.where()).toBe('settings · items 0');
  });
});
