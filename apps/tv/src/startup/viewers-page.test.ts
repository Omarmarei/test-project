import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LoadedProfile, ProfileEdit, Viewer, ViewerChange } from '@lablo/data';
import { isViewerId } from '@lablo/data/viewers';
import type { KeyLike, TextKey } from '@lablo/platform-api';
import { createNavigator } from '@lablo/ui';
import type { ViewersOptions } from './viewers-page';
import { VIEWERS_SCREEN, VIEWER_CANCEL, VIEWER_COLOUR, VIEWER_MENU, VIEWER_NAME, VIEWER_OK, VIEWER_REMOVE, createViewersPage } from './viewers-page';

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

/** The engine's calls: reads answer at once from `viewers`, `pin` and `watching` (or fail with `failRead`); edits are held. */
class FakeEngine {
  viewers: Viewer[] = [main, zed, kid];
  watching = 'main';
  /** A PIN is set (the profile's `parental` has a salt and a hash). */
  pin = true;
  failRead = false;
  reads = 0;
  readonly edits: Array<{ change: ViewerChange; answer: Held<boolean> }> = [];
  profile(): Promise<LoadedProfile | null> {
    this.reads += 1;
    const parental = this.pin ? { salt: 's', hash: 'h' } : { adult: true };
    return this.failRead ? Promise.reject(new Error('no')) : Promise.resolve({ doc: { v: 10, viewers: this.viewers, parental } as unknown as LoadedProfile['doc'], newer: false, migratedFrom: null });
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
  /** The pad's calls, by purpose, each with its `done`. */
  const asked: Array<{ purpose: 'ask' | 'choose'; done: () => void }> = [];
  let ids = 0;
  const page = createViewersPage({
    nav,
    engine,
    platform: { textKey: (event: KeyLike): TextKey | null => (event.key === 'Enter' ? 'done' : null), onSoftKeyboard: () => () => undefined },
    find: () => null,
    several: true,
    restart,
    pad: { ask: (done) => void asked.push({ purpose: 'ask', done }), choose: (done) => void asked.push({ purpose: 'choose', done }) },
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
    expect([t.page.status.value, t.page.viewers.value, t.page.watching.value, t.page.pending.value, t.count()]).toEqual(['ready', [main, zed, kid].map(read), 'zed', 0, 4]);
    expect(t.page.screen.value).toBe(t.nav.top);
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

  it("offers Rename and Colour for the main viewer and the one watching, and kids or adult then Remove for the others", async () => {
    const t = await opened({});
    t.engine.watching = 'zed';
    t.page.open();
    await flush();
    t.pick(0);
    expect([t.nav.top.id, t.page.target.value, t.page.actions.value]).toEqual([VIEWER_MENU, main, ['rename', 'colour']]);
    await t.back();
    t.pick(1);
    expect(t.page.actions.value).toEqual(['rename', 'colour']);
    await t.back();
    t.pick(2);
    expect([t.page.target.value!.id, t.page.actions.value]).toEqual(['kid', ['rename', 'colour', 'adult', 'remove']]);
    expect((t.nav.top.zone('actions') as { count: number }).count).toBe(4);
    await t.back();
    expect([t.nav.top.id, t.page.target.value]).toEqual([VIEWERS_SCREEN, null]);
    t.engine.watching = 'kid';
    t.page.open();
    await flush();
    t.pick(1);
    expect([t.page.target.value!.id, t.page.actions.value]).toEqual(['zed', ['rename', 'colour', 'kids', 'remove']]);
  });

  it('"Set as kids" while a PIN is set: the edit at once, then a read; refused, it says so', async () => {
    const t = await opened();
    t.pick(1);
    await t.press('actions', 2);
    expect([t.nav.top.id, t.asked, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [], [{ op: 'kind', id: 'zed', kind: 'kids' }]]);
    await t.engine.answer(false);
    expect([t.page.failed.value, t.engine.reads]).toEqual([true, 2]);
  });

  it('"Set as kids" while no PIN is set: a new PIN first; kept, the edit; Back on the pad, nothing', async () => {
    const t = setup();
    t.engine.pin = false;
    t.page.open();
    await flush();
    t.pick(1);
    await t.press('actions', 2);
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([VIEWERS_SCREEN, ['choose'], 0]);
    // (Back on the pad: `done` never comes, and the page is as it was.)
    t.pick(1);
    await t.press('actions', 2);
    t.asked[1]!.done();
    expect([t.nav.top.id, t.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [{ op: 'kind', id: 'zed', kind: 'kids' }]]);
    // The PIN is set now: the read after the change says so, and kids asks nothing more.
    t.engine.pin = true;
    await t.engine.answer(false);
    t.pick(1);
    await t.press('actions', 2);
    expect([t.asked.length, t.engine.edits.length]).toEqual([2, 2]);
  });

  it('"Set as adult" asks the PIN first while one is set (nothing until it is right), and nothing while none is', async () => {
    const t = await opened();
    t.pick(2);
    await t.press('actions', 2);
    expect([t.nav.top.id, t.asked.map((a) => a.purpose), t.engine.edits.length]).toEqual([VIEWERS_SCREEN, ['ask'], 0]);
    t.asked[0]!.done();
    expect(t.engine.edits.map((e) => e.change)).toEqual([{ op: 'kind', id: 'kid', kind: 'adult' }]);
    await t.engine.answer(true);
    const u = setup();
    u.engine.pin = false;
    u.page.open();
    await flush();
    u.pick(2);
    await u.press('actions', 2);
    expect([u.nav.top.id, u.asked, u.engine.edits.map((e) => e.change)]).toEqual([VIEWERS_SCREEN, [], [{ op: 'kind', id: 'kid', kind: 'adult' }]]);
  });

  it("drops the pad's answer once the page closed or was disposed", async () => {
    for (const end of ['close', 'dispose'] as const) {
      const t = await opened();
      t.pick(2);
      await t.press('actions', 2);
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
    expect([t.engine.reads, t.page.viewers.value.length, t.page.failed.value, t.page.pending.value, t.count()]).toEqual([reads + 1, 4, false, 0, 5]);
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

  it('removes after the question; Cancel and Back remove nothing', async () => {
    const t = await opened();
    t.pick(2);
    await t.press('actions', 3);
    expect(t.nav.top.id).toBe(VIEWER_REMOVE);
    await t.press('actions', VIEWER_CANCEL);
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 3);
    await t.back();
    expect([t.nav.top.id, t.engine.edits.length]).toEqual([VIEWERS_SCREEN, 0]);
    t.pick(2);
    await t.press('actions', 3);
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
    await u.press('actions', 3);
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
