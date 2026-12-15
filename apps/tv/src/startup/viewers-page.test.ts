import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContentKind } from '@lablo/core';
import type { CategoryInfo, LoadedProfile, ProfileEdit, Viewer, ViewerChange } from '@lablo/data';
import { isViewerId } from '@lablo/data/viewers';
import type { KeyLike, TextKey } from '@lablo/platform-api';
import { createNavigator } from '@lablo/ui';
import { GROUPS_VISIBLE } from '../settings/groups-state';
import { LOCK_KINDS } from '../settings/parental-page';
import type { AllowRow, ViewersOptions } from './viewers-page';
import { VIEWER_CANCEL, VIEWER_NAME, VIEWER_OK } from './name-form';
import { ALLOW_KINDS, ALLOW_ROWS, VIEWERS_SCREEN, VIEWER_ALLOW, VIEWER_AVATAR, VIEWER_COLOUR, VIEWER_MENU, VIEWER_REMOVE, VIEWER_ROWS, allowRows, createViewersPage, isAllowed, toggled } from './viewers-page';

/**
 * Settings › "Viewers" (RELAY step 81d1) over a fake data engine and a real navigator: the read at
 * each opening and its failure, the rows and "Add a viewer", the menu per viewer, the name form,
 * the colours, the removal, a change refused or failed, and the restart on Back when the TV went
 * from one viewer to more or back.
 */

interface Held<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function held<T>(): Held<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

const main: Viewer = { id: 'main', name: 'Quill', colour: 0, kind: 'adult' };
const zed: Viewer = { id: 'zed', name: 'Zed', colour: 1, kind: 'adult' };
const kid: Viewer = { id: 'kid', name: null, colour: 3, kind: 'kids', kids: { lists: [], groups: [] } };
/** As `viewersOf` reads viewers 2 to 5: with their data. */
const read = (v: Viewer): Viewer => (v.id === 'main' ? v : { ...v, data: { favourites: [], progress: {}, shows: {}, channels: [] } });

/** A category as the query worker serves it. */
const cat = (name: string, mark: Partial<CategoryInfo> = {}): CategoryInfo => ({ catIdx: 0, name, count: 1, chunks: [1], ...mark });

/** The engine's calls: reads answer at once from `viewers`, `pin`, `watching`, `sources` and `cats` (or fail with `failRead`, `failCats`); edits are held, and categories with `holdCats`. */
class FakeEngine {
  viewers: Viewer[] = [main, zed, kid];
  watching = 'main';
  /** A PIN is set (the profile's `parental` has a salt and a hash). */
  pin = true;
  failRead = false;
  reads = 0;
  sources: Array<{ id: string; name: string }> = [{ id: 's1', name: 'Home' }];
  /** Each source's categories, by `src|kind`. */
  cats: Record<string, CategoryInfo[]> = {};
  failCats = false;
  holdCats = false;
  readonly catCalls: string[] = [];
  readonly heldCats: Array<Held<CategoryInfo[]>> = [];
  readonly edits: Array<{ change: ViewerChange; answer: Held<boolean> }> = [];
  profile(): Promise<LoadedProfile | null> {
    this.reads += 1;
    const parental = this.pin ? { salt: 's', hash: 'h' } : { adult: true };
    return this.failRead ? Promise.reject(new Error('no')) : Promise.resolve({ doc: { v: 10, viewers: this.viewers, parental, sources: this.sources } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });
  }
  categories(src: string, kind: ContentKind): Promise<CategoryInfo[]> {
    this.catCalls.push(`${src}|${kind}`);
    if (this.holdCats) {
      const answer = held<CategoryInfo[]>();
      this.heldCats.push(answer);
      return answer.promise;
    }
    return this.failCats ? Promise.reject(new Error('no')) : Promise.resolve(this.cats[`${src}|${kind}`] ?? []);
  }
  viewer(): Promise<string> {
    return Promise.resolve(this.watching);
  }
  editProfile(edit: ProfileEdit): Promise<boolean> {
    if (edit.kind !== 'viewer') throw new Error('not a viewer edit');
    const answer = held<boolean>();
    this.edits.push({ change: edit.change, answer });
    return answer.promise;
  }
  /** Answers the last edit, with the viewers as they are then. */
  async answer(ok: boolean, viewers?: Viewer[]): Promise<void> {
    if (viewers !== undefined) this.viewers = viewers;
    this.edits[this.edits.length - 1]!.answer.resolve(ok);
    await flush();
  }
}

function setup(options: Partial<ViewersOptions> = {}) {
  const nav = createNavigator({ root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 5 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  const engine = new FakeEngine();
  const restart = vi.fn();
  /** The pad's calls (and the login check's), by purpose, each with its `done`. */
  const asked: Array<{ purpose: 'ask' | 'choose' | 'check'; done: () => void }> = [];
  let ids = 0;
  const page = createViewersPage({
    nav,
    engine,
    platform: { textKey: (event: KeyLike): TextKey | null => (event.key === 'Enter' ? 'done' : null), onSoftKeyboard: () => () => undefined },
    find: () => null,
    several: true,
    restart,
    pad: {
      ask: (done) => void asked.push({ purpose: 'ask', done }),
      choose: (done) => void asked.push({ purpose: 'choose', done }),
      check: (matched) => void asked.push({ purpose: 'check', done: matched }),
    },
    newId: () => `new${(ids += 1)}`,
    ...options,
  });
  const count = (): number => (nav.top.zone('rows') as { count: number }).count;
  /** OK on a row of the page. */
  const pick = (row: number): void => {
    nav.top.focus('rows', row);
    nav.handle('OK');
  };
  /** OK on an item of the dialog on top. */
  const press = async (zone: string, index: number): Promise<void> => {
    nav.top.focus(zone, index);
    nav.handle('OK');
    await flush();
  };
  const back = async (): Promise<void> => {
    nav.handle('BACK');
    await flush();
  };
  return { nav, engine, page, restart, asked, count, pick, press, back };
}

async function opened(options: Partial<ViewersOptions> = {}) {
  const t = setup(options);
  t.page.open();
  await flush();
  return t;
}

describe('Settings › "Viewers" (step 81d1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on the stack, reads the viewers and the one watching: a row each, then "Add a viewer"', async () => {
    const t = setup();
    t.engine.watching = 'zed';
    t.page.open();
    expect(t.nav.top.id).toBe(VIEWERS_SCREEN);
    expect([t.page.status.value, t.page.pending.value]).toEqual(['loading', 1]);
    await flush();
    expect([t.page.status.value, t.page.viewers.value, t.page.watching.value, t.page.pending.value, t.count()]).toEqual(['ready', [main, zed, kid].map(read), 'zed', 0, 5]);
    expect(t.page.screen.value).toBe(t.nav.top);
  });

  it("knows that adults' starts ask the PIN (step 96u2), as each read finds it: a PIN and a kids profile", async () => {
    const t = setup();
    expect(t.page.asks.value).toBe(false);
    t.page.open();
    await flush();
    expect(t.page.asks.value).toBe(true);
    // The kids profile set as adult: the page's next read finds none.
    t.pick(1);
    await t.press('actions', 1);
    await t.press('colours', 5);
    await t.engine.answer(true, [main, zed]);
    expect(t.page.asks.value).toBe(false);
    const bare = setup();
    bare.engine.pin = false;
    bare.page.open();
    await flush();
    expect(bare.page.asks.value).toBe(false);
  });

  it('tells of each change that went through (step 96u2), the page closed since too; not of one refused or failed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const changed = vi.fn();
    const t = await opened({ changed });
    const recolour = async (colour: number): Promise<void> => {
      t.pick(1);
      await t.press('actions', 1);
      await t.press('colours', colour);
    };
    await recolour(5);
    expect(changed).not.toHaveBeenCalled();
    await t.engine.answer(false);
    expect(changed).not.toHaveBeenCalled();
    await recolour(6);
    await t.engine.answer(true);
    expect(changed).toHaveBeenCalledTimes(1);
    await recolour(7);
    t.engine.edits[2]!.answer.reject(new Error('gone'));
    await flush();
    expect(changed).toHaveBeenCalledTimes(1);
    await recolour(4);
    t.page.dispose();
    await t.engine.answer(true);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('has no "Add a viewer" row at five viewers', async () => {
    const t = setup();
    t.engine.viewers = [main, zed, kid, { ...zed, id: 'b' }, { ...zed, id: 'c' }];
    t.page.open();
    await flush();
    expect(t.count()).toBe(5);
  });

  it('says a failed read (with a warning), and OK then does nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    t.engine.failRead = true;
    t.page.open();
    await flush();
    expect(t.page.status.value).toBe('failed');
    expect(warn).toHaveBeenCalledWith('The viewers could not be read', expect.any(Error));
    t.pick(0);
    expect(t.nav.top.id).toBe(VIEWERS_SCREEN);
  });

  it("offers Rename, Colour and Picture for the main viewer and the one watching, and kids or adult then Remove for the others", async () => {
    const t = await opened({});
    t.engine.watching = 'zed';
    t.page.open();
    await flush();
    t.pick(0);
    expect([t.nav.top.id, t.page.target.value, t.page.actions.value]).toEqual([VIEWER_MENU, main, ['rename', 'colour', 'avatar']]);
    await t.back();
    t.pick(1);
    expect(t.page.actions.value).toEqual(['rename', 'colour', 'avatar']);
    await t.back();
    t.pick(2);
    expect([t.page.target.value!.id, t.page.actions.value]).toEqual(['kid', ['rename', 'colour', 'avatar', 'adult', 'allowed', 'remove']]);
    expect((t.nav.top.zone('actions') as { count: number }).count).toBe(6);
    await t.back();
    expect([t.nav.top.id, t.page.target.value]).toEqual([VIEWERS_SCREEN, null]);
    t.engine.watching = 'kid';
    t.page.open();
    await flush();
    t.pick(1);
    expect([t.page.target.value!.id, t.page.actions.value]).toEqual(['zed', ['rename', 'colour', 'avatar', 'kids', 'remove']]);
  });

  it('"Add a kids viewer" with a PIN: the name, one `add` of a kids viewer, then the PIN before what they can watch (step 96v)', async () => {
    const t = await opened();
    // The row after "Add a viewer".
    expect(t.count()).toBe(5);
    t.pick(4);
    expect([t.nav.top.id, t.page.target.value, t.page.adding.value]).toEqual([VIEWER_NAME, null, 'kids']);
    t.page.setText('Sam');
    await t.press('actions', VIEWER_OK);
    expect([t.nav.top.id, t.asked, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [], [{ op: 'add', id: 'new1', name: 'Sam', colour: 2, kind: 'kids' }]]);
    const sam = read({ id: 'new1', name: 'Sam', colour: 2, kind: 'kids', kids: { lists: [], groups: [] } });
    await t.engine.answer(true, [main, zed, kid, sam]);
    // It starts with no PIN, so what it may open outlives this adult's session: nothing opens until the PIN.
    expect([t.nav.top.id, t.page.target.value, t.asked.map((a) => a.purpose)]).toEqual([VIEWERS_SCREEN, null, ['ask']]);
    t.asked[0]!.done();
    await flush();
    expect([t.nav.top.id, t.page.target.value, t.page.allowStatus.value, t.asked.length]).toEqual([VIEWER_ALLOW, sam, 'ready', 1]);
    // Back on the viewers, the focus is on the new one, whose row is above the one chosen.
    await t.back();
    expect([t.nav.top.id, t.nav.snapshot().index]).toEqual([VIEWERS_SCREEN, 3]);
    // The other "Add" is an adult's, with no kind.
    t.pick(4);
    expect(t.page.adding.value).toBe('adult');
  });

  it('"Add a kids viewer" refused, or with no PIN given after all: nothing opens (step 96v)', async () => {
    const t = setup();
    t.engine.pin = false;
    t.page.open();
    await flush();
    t.pick(4);
    await t.press('actions', VIEWER_OK);
    // No PIN yet: a source's login, then the new PIN, then the one edit.
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([VIEWERS_SCREEN, ['check'], 0]);
    t.asked[0]!.done();
    expect([t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([['check', 'choose'], 0]);
    t.asked[1]!.done();
    expect(t.engine.edits.map((e) => e.change)).toEqual([{ op: 'add', id: 'new1', name: null, colour: 2, kind: 'kids' }]);
    await t.engine.answer(false);
    expect([t.nav.top.id, t.page.failed.value]).toEqual([VIEWERS_SCREEN, true]);
  });

  it('"Add a kids viewer" with a first PIN set in the same go: what they can watch opens with no second ask (step 96v)', async () => {
    const t = setup();
    t.engine.pin = false;
    t.page.open();
    await flush();
    t.pick(4);
    await t.press('actions', VIEWER_OK);
    t.asked[0]!.done();
    t.asked[1]!.done();
    t.engine.pin = true;
    await t.engine.answer(true, [main, zed, kid, read({ id: 'new1', name: null, colour: 2, kind: 'kids', kids: { lists: [], groups: [] } })]);
    expect([t.nav.top.id, t.page.target.value?.id, t.asked.length]).toEqual([VIEWER_ALLOW, 'new1', 2]);
  });

  it('"Set as kids" opens what they can watch once it took, after the PIN (step 96v)', async () => {
    const t = await opened();
    t.pick(1);
    await t.press('actions', 3);
    await t.engine.answer(true, [main, { ...zed, kind: 'kids', kids: { lists: [], groups: [] } }, kid]);
    expect([t.nav.top.id, t.asked.map((a) => a.purpose)]).toEqual([VIEWERS_SCREEN, ['ask']]);
    t.asked[0]!.done();
    expect([t.nav.top.id, t.page.target.value?.id, t.asked.length]).toEqual([VIEWER_ALLOW, 'zed', 1]);
  });

  it("starts on the kids viewer, or on \"Add a kids viewer\", from Parental control, and tells it once it closed (step 96v)", async () => {
    const starts = async (viewers: Viewer[]): Promise<number> => {
      const t = setup();
      t.engine.viewers = viewers;
      const closed = vi.fn();
      t.page.open({ closed });
      await flush();
      const at = t.nav.snapshot().index;
      // A later read leaves the focus where the user put it.
      t.pick(0);
      await t.press('actions', 1);
      await t.press('colours', 7);
      await t.engine.answer(true);
      expect(t.nav.snapshot().index).toBe(0);
      expect(closed).not.toHaveBeenCalled();
      await t.back();
      expect([closed.mock.calls.length, t.restart.mock.calls.length]).toEqual(viewers.length > 1 ? [1, 0] : [0, 1]);
      // Opened from Settings' own row after it: on the first row, and Parental control hears nothing.
      t.page.open();
      await flush();
      expect(t.nav.snapshot().index).toBe(0);
      await t.back();
      expect(closed).toHaveBeenCalledTimes(viewers.length > 1 ? 1 : 0);
      return at;
    };
    expect(await starts([main, zed, kid])).toBe(2);
    expect(await starts([main, zed])).toBe(3);
    expect(await starts([main])).toBe(2);
    const grown = ['a', 'b', 'c', 'd'].map((id) => ({ ...zed, id }));
    expect(await starts([main, ...grown])).toBe(0);
    // Opened from Settings' own row, it starts on the first one.
    const t = await opened();
    expect([t.nav.snapshot().index, VIEWER_ROWS]).toEqual([0, 6]);
  });

  it('"Set as kids" while a PIN is set: the edit at once, then a read; refused, it says so', async () => {
    const t = await opened();
    t.pick(1);
    await t.press('actions', 3);
    expect([t.nav.top.id, t.asked, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [], [{ op: 'kind', id: 'zed', kind: 'kids' }]]);
    await t.engine.answer(false);
    expect([t.page.failed.value, t.engine.reads]).toEqual([true, 2]);
  });

  it('"Set as kids" while no PIN is set: a source\'s login first, then a new PIN; kept, the edit; Back on either, nothing (step 81i)', async () => {
    const t = setup();
    t.engine.pin = false;
    t.page.open();
    await flush();
    t.pick(1);
    await t.press('actions', 3);
    // The login check alone: no pad before it matched.
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([VIEWERS_SCREEN, ['check'], 0]);
    // (A failed check, or Back on it, or "No login to check": `matched` never comes, the viewer stays adult with no PIN.)
    t.pick(1);
    await t.press('actions', 3);
    t.asked[1]!.done();
    expect([t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([['check', 'check', 'choose'], 0]);
    // (Back on the pad: `done` never comes, and the page is as it was.)
    t.pick(1);
    await t.press('actions', 3);
    t.asked[3]!.done();
    t.asked[4]!.done();
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, ['check', 'check', 'choose', 'check', 'choose'], [{ op: 'kind', id: 'zed', kind: 'kids' }]]);
    // The PIN is set now: the read after the change says so, and kids asks nothing more.
    t.engine.pin = true;
    await t.engine.answer(false);
    t.pick(1);
    await t.press('actions', 3);
    expect([t.asked.length, t.engine.edits.length]).toEqual([5, 2]);
  });

  it("drops the login check's answer once the page closed or was disposed (step 81i)", async () => {
    for (const end of ['close', 'dispose'] as const) {
      const t = setup();
      t.engine.pin = false;
      t.page.open();
      await flush();
      t.pick(1);
      await t.press('actions', 3);
      if (end === 'close') await t.back();
      else t.page.dispose();
      t.asked[0]!.done();
      await flush();
      expect([t.asked.map((a) => a.purpose), t.engine.edits]).toEqual([['check'], []]);
      // So is a first PIN kept since: it makes nobody a kids viewer.
      const u = setup();
      u.engine.pin = false;
      u.page.open();
      await flush();
      u.pick(1);
      await u.press('actions', 3);
      u.asked[0]!.done();
      if (end === 'close') await u.back();
      else u.page.dispose();
      u.asked[1]!.done();
      await flush();
      expect([u.asked.map((a) => a.purpose), u.engine.edits]).toEqual([['check', 'choose'], []]);
    }
  });

  it('"Set as adult" asks the PIN first while one is set (nothing until it is right), and nothing while none is', async () => {
    const t = await opened();
    t.pick(2);
    await t.press('actions', 3);
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([VIEWERS_SCREEN, ['ask'], 0]);
    t.asked[0]!.done();
    expect(t.engine.edits.map((e) => e.change)).toEqual([{ op: 'kind', id: 'kid', kind: 'adult' }]);
    await t.engine.answer(true);
    const u = setup();
    u.engine.pin = false;
    u.page.open();
    await flush();
    u.pick(2);
    await u.press('actions', 3);
    expect([u.nav.top.id, u.asked, u.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [], [{ op: 'kind', id: 'kid', kind: 'adult' }]]);
  });

  it("drops the pad's answer once the page closed or was disposed", async () => {
    for (const end of ['close', 'dispose'] as const) {
      const t = await opened();
      t.pick(2);
      await t.press('actions', 3);
      if (end === 'close') await t.back();
      else t.page.dispose();
      t.asked[0]!.done();
      await flush();
      expect(t.engine.edits).toEqual([]);
    }
  });

  it('adds a viewer: an empty form, the name (blank is none), the first colour free, a new id; then reads again', async () => {
    const t = await opened();
    t.pick(3);
    expect([t.nav.top.id, t.page.target.value, t.page.text.value]).toEqual([VIEWER_NAME, null, '']);
    t.page.setText('  ');
    await t.press('actions', VIEWER_OK);
    expect(t.nav.top.id).toBe(VIEWERS_SCREEN);
    expect(t.engine.edits.map((e) => e.change)).toEqual([{ op: 'add', id: 'new1', name: null, colour: 2 }]);
    expect(t.page.pending.value).toBe(1);
    const reads = t.engine.reads;
    await t.engine.answer(true, [main, zed, kid, { id: 'new1', name: null, colour: 2, kind: 'adult' }]);
    expect([t.engine.reads, t.page.viewers.value.length, t.page.failed.value, t.page.pending.value, t.count()]).toEqual([reads + 1, 4, false, 0, 6]);
    t.pick(4);
    t.page.setText('Nour');
    await t.press('actions', VIEWER_OK);
    expect(t.engine.edits[1]!.change).toEqual({ op: 'add', id: 'new2', name: 'Nour', colour: 4 });
  });

  it('waits while a change is out: OK and Back do nothing', async () => {
    const t = await opened();
    t.pick(3);
    await t.press('actions', VIEWER_OK);
    t.pick(1);
    expect(t.nav.top.id).toBe(VIEWERS_SCREEN);
    await t.back();
    expect([t.nav.top.id, t.restart.mock.calls.length]).toEqual([VIEWERS_SCREEN, 0]);
    await t.engine.answer(true);
    await t.back();
    expect(t.nav.top.id).toBe('settings');
  });

  it("renames from the menu: the form starts with the name, the same name changes nothing, Cancel and Back close it", async () => {
    const t = await opened();
    t.pick(1);
    await t.press('actions', 0);
    expect([t.nav.top.id, t.page.target.value, t.page.text.value]).toEqual([VIEWER_NAME, read(zed), 'Zed']);
    await t.press('actions', VIEWER_OK);
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(1);
    await t.press('actions', 0);
    t.page.setText('Zed 2');
    await t.press('actions', VIEWER_CANCEL);
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 0);
    expect(t.page.text.value).toBe('');
    t.page.setText('Kid');
    await t.press('actions', VIEWER_OK);
    expect([t.nav.top.id, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [{ op: 'name', id: 'kid', name: 'Kid' }]]);
    await t.engine.answer(true);
    t.pick(0);
    await t.press('actions', 0);
    t.page.setText('');
    await t.back();
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 1]);
  });

  it("picks a colour: the focus starts on the viewer's own, which changes nothing", async () => {
    const t = await opened();
    t.pick(2);
    await t.press('actions', 1);
    expect([t.nav.top.id, t.nav.top.position('colours').index]).toEqual([VIEWER_COLOUR, 3]);
    await t.press('colours', 3);
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 1);
    await t.press('colours', 6);
    expect([t.nav.top.id, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [{ op: 'colour', id: 'kid', colour: 6 }]]);
  });

  it("picks a picture, or none: the focus starts on the viewer's own, which changes nothing (step 96w)", async () => {
    const t = await opened();
    const changes = (): unknown[] => t.engine.edits.map((e) => e.change);
    // No picture yet: the letter, first.
    t.pick(2);
    await t.press('actions', 2);
    expect([t.nav.top.id, t.nav.top.position('avatars').index]).toEqual([VIEWER_AVATAR, 0]);
    // (Nine to a row, as who.css draws them: DOWN goes to the one under it.)
    expect(t.nav.top.zone('avatars')).toMatchObject({ count: 33, columns: 9 });
    await t.press('avatars', 0);
    expect([t.nav.top.id, t.page.target.value, changes()]).toEqual([VIEWERS_SCREEN, null, []]);
    t.pick(2);
    await t.press('actions', 2);
    await t.back();
    expect([t.nav.top.id, changes()]).toEqual([VIEWERS_SCREEN, []]);
    t.pick(2);
    await t.press('actions', 2);
    await t.press('avatars', 2);
    expect([t.nav.top.id, changes()]).toEqual([VIEWERS_SCREEN, [{ op: 'avatar', id: 'kid', avatar: 1 }]]);
    // The main viewer, with the last one: its own again changes nothing, the letter takes it off.
    await t.engine.answer(true, [{ ...main, avatar: 31 }, zed, { ...kid, avatar: 1 }]);
    t.pick(0);
    await t.press('actions', 2);
    expect(t.nav.top.position('avatars').index).toBe(32);
    await t.press('avatars', 32);
    expect(changes()).toHaveLength(1);
    t.pick(0);
    await t.press('actions', 2);
    await t.press('avatars', 0);
    expect(changes().slice(1)).toEqual([{ op: 'avatar', id: 'main', avatar: null }]);
  });

  it('removes after the question; Cancel and Back remove nothing', async () => {
    const t = await opened();
    t.pick(2);
    await t.press('actions', 5);
    expect(t.nav.top.id).toBe(VIEWER_REMOVE);
    await t.press('actions', VIEWER_CANCEL);
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 5);
    await t.back();
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 5);
    await t.press('actions', VIEWER_OK);
    expect([t.nav.top.id, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [{ op: 'remove', id: 'kid' }]]);
  });

  it("says a change refused (and reads again) or failed (with a warning), until the next change or opening", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await opened();
    t.pick(1);
    await t.press('actions', 1);
    await t.press('colours', 5);
    const reads = t.engine.reads;
    await t.engine.answer(false);
    expect([t.page.failed.value, t.engine.reads]).toEqual([true, reads + 1]);
    t.pick(1);
    await t.press('actions', 1);
    await t.press('colours', 6);
    expect(t.page.failed.value).toBe(false);
    t.engine.edits[1]!.answer.reject(new Error('gone'));
    await flush();
    expect([t.page.failed.value, t.engine.reads, t.page.pending.value]).toEqual([true, reads + 1, 0]);
    expect(warn).toHaveBeenCalledWith('A viewer could not be changed', expect.any(Error));
    t.page.open();
    expect(t.page.failed.value).toBe(false);
  });

  it('starts the app again on Back when one viewer became more, or more became one, and not otherwise', async () => {
    const t = await opened({ several: false });
    t.engine.viewers = [main];
    t.page.open();
    await flush();
    await t.back();
    await t.back();
    expect(t.restart).not.toHaveBeenCalled();
    t.page.open();
    await flush();
    t.pick(1);
    await t.press('actions', VIEWER_OK);
    await t.engine.answer(true, [main, zed]);
    await t.back();
    expect([t.nav.top.id, t.restart.mock.calls.length]).toEqual(['settings', 1]);

    const u = await opened({ several: true });
    u.pick(2);
    await u.press('actions', 5);
    await u.press('actions', VIEWER_OK);
    await u.engine.answer(true, [main]);
    await u.back();
    expect(u.restart).toHaveBeenCalledTimes(1);
    // Still several, or a read that failed: no restart.
    const v = await opened({ several: true });
    await v.back();
    v.engine.failRead = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    v.page.open();
    await flush();
    await v.back();
    expect(v.restart).not.toHaveBeenCalled();
  });

  it('drops answers that come after the page closed or was disposed', async () => {
    const t = await opened();
    t.pick(1);
    await t.press('actions', 1);
    await t.press('colours', 5);
    t.page.dispose();
    await t.engine.answer(false);
    expect([t.page.failed.value, t.engine.reads]).toEqual([false, 1]);
    const top = t.nav.top;
    t.page.open();
    expect([t.nav.top, t.engine.reads]).toEqual([top, 1]);
  });

  it('drops a read, its failure, or a change failing that comes after the page was disposed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const fails of [false, true]) {
      const t = setup();
      const reading = held<LoadedProfile | null>();
      t.engine.profile = () => reading.promise;
      t.page.open();
      t.page.dispose();
      if (fails) reading.reject(new Error('no'));
      else reading.resolve({ doc: { v: 10, viewers: [main, zed] } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });
      await flush();
      expect([t.page.status.value, t.page.viewers.value]).toEqual(['loading', []]);
    }
    const t = await opened();
    t.pick(1);
    await t.press('actions', 1);
    await t.press('colours', 5);
    t.page.dispose();
    t.engine.edits[0]!.answer.reject(new Error('no'));
    await flush();
    expect(t.page.failed.value).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("makes ids viewers.ts takes by default", async () => {
    for (let i = 0; i < 50; i += 1) {
      const t = await opened({ newId: undefined });
      t.pick(3);
      await t.press('actions', VIEWER_OK);
      const change = t.engine.edits[0]!.change as { id: string };
      expect(isViewerId(change.id)).toBe(true);
      expect(change.id.charAt(0)).toBe('v');
    }
  });
});

describe("a kids viewer's allow-list (step 81d2b)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A kids viewer with lists of its own (and entries that are no list), a group allowed. */
  const lister: Viewer = {
    id: 'kid',
    name: 'Kid',
    colour: 3,
    kind: 'kids',
    kids: { lists: ['gone'], groups: [{ src: 's9', kind: 'live', name: 'Elsewhere' }] },
    data: { favourites: [], favouriteLists: [{ id: 'k1', name: null, keys: [] }, null, undefined, 'k0', { id: '', name: 'x' }, { id: 7 }, { id: 'k2', name: 'Cartoons' }, { id: 'k3', name: 5 }] as unknown as [], progress: {}, shows: {}, channels: [] },
  };
  const CATS = { 's1|live': [cat('News'), cat('Late', { adult: true }), cat('Mine', { locked: true }), cat('')],'s1|movie': [cat('Films')], 's2|live': [cat('Sport')], 's2|series': [cat('Shows')] };
  const LISTS: AllowRow[] = [
    { type: 'list', id: 'k1', name: null },
    { type: 'list', id: 'k2', name: 'Cartoons' },
    { type: 'list', id: 'k3', name: null },
  ];
  const group = (src: string, kind: ContentKind, name: string, source = ''): AllowRow => ({ type: 'group', group: { src, kind, name }, source });

  /** The page open with `lister` third, on its allow-list (after the PIN while one is set). */
  async function allowing(options: { pin?: boolean; sources?: Array<{ id: string; name: string }>; hold?: boolean } = {}) {
    const t = setup();
    t.engine.viewers = [main, zed, lister];
    t.engine.cats = CATS;
    t.engine.pin = options.pin ?? true;
    if (options.sources !== undefined) t.engine.sources = options.sources;
    t.engine.holdCats = options.hold === true;
    t.page.open();
    await flush();
    t.pick(2);
    await t.press('actions', 4);
    if (t.engine.pin) t.asked[t.asked.length - 1]!.done();
    await flush();
    return t;
  }
  const zone = (t: ReturnType<typeof setup>) => t.nav.top.zone('rows') as { count: number; visible: number };

  it('the kinds and rows in sight are parental\'s "Locked groups"\'', () => {
    expect([ALLOW_KINDS, ALLOW_ROWS]).toEqual([LOCK_KINDS, GROUPS_VISIBLE]);
  });

  it('asks the PIN first while one is set (nothing until it is right), and opens at once while none is', async () => {
    const t = setup();
    t.engine.viewers = [main, zed, lister];
    t.page.open();
    await flush();
    t.pick(2);
    await t.press('actions', 4);
    expect([t.nav.top.id, t.page.target.value, t.asked.map((a) => a.purpose), t.engine.catCalls]).toEqual([VIEWERS_SCREEN, null, ['ask'], []]);
    t.asked[0]!.done();
    expect([t.nav.top.id, t.page.target.value!.id, t.page.allowScreen.value]).toEqual([VIEWER_ALLOW, 'kid', t.nav.top]);
    const u = await allowing({ pin: false });
    expect([u.nav.top.id, u.asked]).toEqual([VIEWER_ALLOW, []]);
  });

  it("drops the pad's answer once the page closed or was disposed", async () => {
    for (const end of ['close', 'dispose'] as const) {
      const t = setup();
      t.engine.viewers = [main, zed, lister];
      t.page.open();
      await flush();
      t.pick(2);
      await t.press('actions', 4);
      if (end === 'close') await t.back();
      else t.page.dispose();
      t.asked[0]!.done();
      await flush();
      expect([t.page.allowScreen.value, t.engine.catCalls]).toEqual([null, []]);
    }
  });

  it("lists the viewer's own lists, then the groups: live, movies, series, adult and locked ones left out", async () => {
    const t = await allowing({ hold: true });
    expect([t.page.allowStatus.value, t.page.allowRows.value, zone(t).count, zone(t).visible]).toEqual(['loading', [], 0, ALLOW_ROWS]);
    expect(t.engine.catCalls).toEqual(['s1|live', 's1|movie', 's1|series']);
    t.engine.heldCats[0]!.resolve(CATS['s1|live']);
    t.engine.heldCats[1]!.resolve(CATS['s1|movie']);
    t.engine.heldCats[2]!.resolve([]);
    await flush();
    const rows = [...LISTS, group('s1', 'live', 'News'), group('s1', 'live', ''), group('s1', 'movie', 'Films')];
    expect([t.page.allowStatus.value, t.page.allowRows.value, zone(t).count, t.page.pending.value]).toEqual(['ready', rows, rows.length, 0]);
  });

  it("names each group's source with two sources or more, live first across them", async () => {
    const t = await allowing({ sources: [{ id: 's1', name: 'Home' }, { id: 's2', name: 'Away' }] });
    expect(t.page.allowRows.value.slice(3)).toEqual([group('s1', 'live', 'News', 'Home'), group('s1', 'live', '', 'Home'), group('s2', 'live', 'Sport', 'Away'), group('s1', 'movie', 'Films', 'Home'), group('s2', 'series', 'Shows', 'Away')]);
  });

  it('has only the lists with no source, and nothing with no lists either', async () => {
    const t = await allowing({ sources: [] });
    expect([t.page.allowStatus.value, t.page.allowRows.value, zone(t).count, t.engine.catCalls]).toEqual(['ready', LISTS, 3, []]);
    expect(allowRows(null, [])).toEqual([]);
    expect(allowRows({ ...lister, data: undefined }, [])).toEqual([]);
    expect(allowRows({ ...lister, data: { ...lister.data!, favouriteLists: undefined } }, [])).toEqual([]);
  });

  it('says a failed read of the groups (with a warning)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    t.engine.viewers = [main, zed, lister];
    t.engine.failCats = true;
    t.page.open();
    await flush();
    t.pick(2);
    await t.press('actions', 4);
    t.asked[0]!.done();
    await flush();
    expect([t.page.allowStatus.value, t.page.allowRows.value, zone(t).count, t.page.pending.value]).toEqual(['failed', [], 0, 0]);
    expect(warn).toHaveBeenCalledWith('The groups could not be read', expect.any(Error));
  });

  it("OK allows a list or a group, or no longer: the whole allow-list written, the page open, the viewers read again", async () => {
    const t = await allowing();
    const reads = t.engine.reads;
    await t.press('rows', 1);
    expect([t.nav.top.id, t.engine.edits.map((e) => e.change), t.page.pending.value]).toEqual([VIEWER_ALLOW, [{ op: 'kids', id: 'kid', kids: { lists: ['gone', 'k2'], groups: lister.kids!.groups } }], 1]);
    const allowed: Viewer = { ...lister, kids: { lists: ['gone', 'k2'], groups: lister.kids!.groups } };
    await t.engine.answer(true, [main, zed, allowed]);
    expect([t.engine.reads, t.page.failed.value, t.page.target.value!.kids, t.page.allowScreen.value]).toEqual([reads + 1, false, allowed.kids, t.nav.top]);
    expect(isAllowed(t.page.target.value!.kids!, t.page.allowRows.value[1]!)).toBe(true);
    await t.press('rows', 3);
    expect(t.engine.edits[1]!.change).toEqual({ op: 'kids', id: 'kid', kids: { lists: ['gone', 'k2'], groups: [lister.kids!.groups[0], { src: 's1', kind: 'live', name: 'News' }] } });
    await t.engine.answer(true, [main, zed, { ...lister, kids: { lists: ['k2'], groups: [{ src: 's1', kind: 'live', name: 'News' }] } }]);
    await t.press('rows', 1);
    await t.press('rows', 3);
    expect(t.engine.edits[2]!.change).toEqual({ op: 'kids', id: 'kid', kids: { lists: [], groups: [{ src: 's1', kind: 'live', name: 'News' }] } });
    expect(t.engine.edits.length).toBe(3);
  });

  it('follows the viewer as read: its lists count, and the page closes when it is gone or no longer kids', async () => {
    const t = await allowing({ sources: [] });
    await t.press('rows', 0);
    await t.engine.answer(true, [main, zed, { ...lister, data: { ...lister.data!, favouriteLists: [{ id: 'k1', name: null, keys: [] }] } }]);
    expect([t.nav.top.id, zone(t).count]).toEqual([VIEWER_ALLOW, 1]);
    for (const after of [[main, zed], [main, zed, { ...lister, kind: 'adult' as const }]]) {
      const u = await allowing();
      await u.press('rows', 0);
      await u.engine.answer(true, after);
      expect([u.nav.top.id, u.page.target.value, u.page.allowScreen.value, u.page.viewers.value.length]).toEqual([VIEWERS_SCREEN, null, null, after.length]);
    }
  });

  it('waits while a change is out: OK does nothing', async () => {
    const t = await allowing();
    await t.press('rows', 0);
    await t.press('rows', 1);
    expect(t.engine.edits.length).toBe(1);
  });

  it('says a change refused (and reads again) or failed (with a warning), the page open', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await allowing();
    const reads = t.engine.reads;
    await t.press('rows', 0);
    await t.engine.answer(false);
    expect([t.page.failed.value, t.engine.reads, t.nav.top.id]).toEqual([true, reads + 1, VIEWER_ALLOW]);
    await t.press('rows', 0);
    expect(t.page.failed.value).toBe(false);
    t.engine.edits[1]!.answer.reject(new Error('no'));
    await flush();
    expect([t.page.failed.value, t.engine.reads, t.nav.top.id]).toEqual([true, reads + 1, VIEWER_ALLOW]);
    expect(warn).toHaveBeenCalledWith('A viewer could not be changed', expect.any(Error));
  });

  it('Back goes back to the viewers; opened again, it reads the groups again from nothing', async () => {
    const t = await allowing();
    await t.back();
    expect([t.nav.top.id, t.page.target.value, t.page.allowScreen.value, t.restart.mock.calls.length]).toEqual([VIEWERS_SCREEN, null, null, 0]);
    t.engine.holdCats = true;
    t.pick(2);
    await t.press('actions', 4);
    t.asked[t.asked.length - 1]!.done();
    await flush();
    expect([t.nav.top.id, t.page.allowStatus.value, t.page.allowRows.value, zone(t).count]).toEqual([VIEWER_ALLOW, 'loading', [], 0]);
    for (const answer of t.engine.heldCats) answer.resolve([]);
    await flush();
    expect([t.page.allowStatus.value, t.page.allowRows.value]).toEqual(['ready', LISTS]);
  });

  it('drops a groups read, or its failure, for an allow-list closed, opened again or disposed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const fails of [false, true]) {
      const t = await allowing({ hold: true });
      await t.back();
      t.pick(2);
      await t.press('actions', 4);
      t.asked[t.asked.length - 1]!.done();
      const first = t.engine.heldCats.slice(0, 3);
      for (const answer of first) {
        if (fails) answer.reject(new Error('no'));
        else answer.resolve([cat('Old')]);
      }
      await flush();
      expect([t.page.allowStatus.value, t.page.allowRows.value]).toEqual(['loading', []]);
      for (const answer of t.engine.heldCats.slice(3)) answer.resolve([]);
      await flush();
      expect([t.page.allowStatus.value, t.page.allowRows.value]).toEqual(['ready', LISTS]);
      const u = await allowing({ hold: true });
      u.page.dispose();
      for (const answer of u.engine.heldCats) {
        if (fails) answer.reject(new Error('no'));
        else answer.resolve([cat('Old')]);
      }
      await flush();
      expect(u.page.allowStatus.value).toBe('loading');
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('toggles one row of a list or group, keeping the rest as it is', () => {
    const kids = { lists: ['a', 'b'], groups: [{ src: 's', kind: 'live' as const, name: 'G' }, { src: 's', kind: 'movie' as const, name: 'G' }] };
    expect(toggled(kids, { type: 'list', id: 'a', name: null })).toEqual({ lists: ['b'], groups: kids.groups });
    expect(toggled(kids, { type: 'list', id: 'c', name: null })).toEqual({ lists: ['a', 'b', 'c'], groups: kids.groups });
    for (const other of [{ src: 't', kind: 'live' as const, name: 'G' }, { src: 's', kind: 'series' as const, name: 'G' }, { src: 's', kind: 'live' as const, name: 'H' }]) {
      expect(toggled(kids, { type: 'group', group: other, source: '' })).toEqual({ lists: kids.lists, groups: [...kids.groups, other] });
      expect(isAllowed(kids, { type: 'group', group: other, source: '' })).toBe(false);
    }
    expect(toggled(kids, { type: 'group', group: { src: 's', kind: 'live', name: 'G' }, source: '' })).toEqual({ lists: kids.lists, groups: [kids.groups[1]] });
    expect([isAllowed(kids, { type: 'list', id: 'a', name: null }), isAllowed(kids, { type: 'list', id: 'b', name: null }), isAllowed(kids, { type: 'list', id: 'c', name: null }), isAllowed(kids, { type: 'group', group: { src: 's', kind: 'movie', name: 'G' }, source: '' })]).toEqual([true, true, false, true]);
    // Nothing given is changed.
    expect(kids).toEqual({ lists: ['a', 'b'], groups: [{ src: 's', kind: 'live', name: 'G' }, { src: 's', kind: 'movie', name: 'G' }] });
  });
});
