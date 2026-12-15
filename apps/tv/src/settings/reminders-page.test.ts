import { signal } from '@preact/signals';
import type { CatalogItem } from '@lablo/core';
import type { KeyItemsRequest, LoadedProfile, ProfileDoc, SourceRecord } from '@lablo/data';
import { emptyProfile } from '@lablo/data';
import type { Reminder } from '@lablo/data/client';
import { MAX_REMINDERS } from '@lablo/data/client';
import type { Intent } from '@lablo/platform-api';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_BATCH } from '../live/live-state';
import { GROUPS_VISIBLE } from './groups-state';
import type { RemindersEngine, RemindersGuide, RemindersHost } from './reminders-page';
import { REMINDER_CANCEL, REMINDER_MENU, REMINDER_REMOVE, REMINDER_SCREENS, REMINDERS_SCREEN, createRemindersPage, reminderRows } from './reminders-page';

/**
 * Settings › "Reminders" (RELAY step 68b2): the reminders main keeps (68b1's store) as rows with
 * their channels' names, OK's dialog ("Remove reminder", "Cancel"), against a fake data engine and
 * a fake store. The e2e (`reminders-page.spec.ts`) drives it in the app.
 */

const MINUTE = 60_000;
/** Now: minute 1,000 (UTC epoch minutes), 30 s into it. */
const NOW_MINUTE = 1_000;
const NOW = NOW_MINUTE * MINUTE + 30_000;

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

/** The catalog's live channels by key, as the worker gives them (`x` is gone, or locked now). */
const ITEMS: Record<string, CatalogItem> = { a: item('a', 'Alpha'), b: item('b', 'Beta'), c: item('c', 'Gamma') };

const S1: SourceRecord = { id: 's1', type: 'm3u', name: 'Home', url: 'http://lists.test/a.m3u', added: 1 };
const S2: SourceRecord = { id: 's2', type: 'm3u', name: 'Away', url: 'http://lists.test/b.m3u', added: 2 };

function r(key: string, start: number, end: number, title = `${key}@${start}`): Reminder {
  return { key, start, end, title };
}

class FakeEngine implements RemindersEngine {
  doc: ProfileDoc = { ...emptyProfile(), sources: [S1, S2] } as ProfileDoc;
  readonly keyCalls: KeyItemsRequest[] = [];
  reads = 0;
  failRead = false;
  failKeys = false;
  hold = false;
  private readonly held: Array<() => void> = [];

  profile(): Promise<LoadedProfile | null> {
    this.reads += 1;
    if (this.failRead) return Promise.reject(new Error('no IndexedDB'));
    return Promise.resolve({ doc: this.doc, newer: false, migratedFrom: null });
  }

  itemsByKey(req: KeyItemsRequest): Promise<CatalogItem[]> {
    this.keyCalls.push(req);
    const answer = (): Promise<CatalogItem[]> => (this.failKeys ? Promise.reject(new Error('worker gone')) : Promise.resolve(req.keys.filter((k) => ITEMS[k] !== undefined).map((k) => ITEMS[k]!)));
    if (!this.hold) return answer();
    return new Promise<CatalogItem[]>((resolve, reject) => {
      this.held.push(() => void answer().then(resolve, reject));
    });
  }

  release(): void {
    for (const go of this.held.splice(0)) go();
  }
}

/** Main's store as the page sees it: its list, and `remove` taking one out of it. */
function host(list: readonly Reminder[]): RemindersHost & { list: ReturnType<typeof signal<readonly Reminder[]>>; removed: string[] } {
  const shown = signal<readonly Reminder[]>(list);
  const removed: string[] = [];
  return {
    list: shown,
    removed,
    remove(key, start): boolean {
      removed.push(`${key}@${start}`);
      const next = shown.peek().filter((x) => !(x.key === key && x.start === start));
      if (next.length === shown.peek().length) return false;
      shown.value = next;
      return true;
    },
  };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};

function setup(list: readonly Reminder[] = [r('b', 1_060, 1_120), r('a', 1_030, 1_090), r('c', 1_030, 1_060)], engine = new FakeEngine(), guide?: RemindersGuide) {
  const nav = createNavigator({
    root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 6 }] },
    rootBack: 'exit-dialog',
    exit: () => undefined,
    exitDialog: () => undefined,
    now: () => 0,
  });
  const store = host(list);
  const page = createRemindersPage({ nav, engine, reminders: store, clock: () => NOW, ...(guide === undefined ? {} : { guide }) });
  const at = (): string => {
    const f = nav.snapshot();
    return `${f.screen} · ${f.zone} ${f.index}`;
  };
  const press = async (...keys: Intent[]): Promise<void> => {
    for (const key of keys) nav.handle(key);
    await flush();
  };
  /** The rows in short: `key@start channel`. */
  const shown = (): string[] => page.rows.value.map((row) => `${row.reminder.key}@${row.reminder.start} ${row.channel}`);
  const count = (): number => (nav.top.id === REMINDERS_SCREEN ? (nav.top.zone('rows') as { count: number }).count : -1);
  return { nav, engine, store, page, at, press, shown, count };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Settings › "Reminders": the rows (RELAY step 68b2)', () => {
  const names = new Map([
    ['a', 'Alpha'],
    ['b', 'Beta'],
  ]);

  it('keeps the reminders not ended at now’s minute, by start then key, each with its channel’s name', () => {
    const rows = reminderRows([r('b', 1_060, 1_120), r('a', 1_060, 1_120), r('a', 1_030, 1_090, '')], names, NOW);
    expect(rows.map((row) => `${row.reminder.key}@${row.reminder.start} ${row.channel} "${row.reminder.title}"`)).toEqual(['a@1030 Alpha ""', 'a@1060 Alpha "a@1060"', 'b@1060 Beta "b@1060"']);
    // The reminder whole, field by field.
    expect(rows[0]!.reminder).toEqual(r('a', 1_030, 1_090, ''));
  });

  it('leaves out one ended at now’s minute, and keeps one on air or ending a minute later', () => {
    expect(reminderRows([r('a', 990, NOW_MINUTE)], names, NOW)).toEqual([]);
    expect(reminderRows([r('a', 900, 950)], names, NOW)).toEqual([]);
    expect(reminderRows([r('a', 990, NOW_MINUTE + 1)], names, NOW).map((row) => row.channel)).toEqual(['Alpha']);
    expect(reminderRows([r('b', NOW_MINUTE, NOW_MINUTE + 30)], names, NOW).map((row) => row.channel)).toEqual(['Beta']);
  });

  it('leaves out a reminder whose channel the worker doesn’t give (gone, or locked now)', () => {
    expect(reminderRows([r('x', 1_030, 1_060), r('a', 1_040, 1_060)], names, NOW).map((row) => row.reminder.key)).toEqual(['a']);
    expect(reminderRows([r('x', 1_030, 1_060)], new Map(), NOW)).toEqual([]);
  });

  it('puts its screens on the navigator, the dialog’s buttons in order', () => {
    expect(REMINDER_SCREENS).toEqual([REMINDERS_SCREEN, REMINDER_MENU]);
    expect(REMINDERS_SCREEN).toBe('reminders');
    expect(REMINDER_MENU).toBe('reminder-menu');
    expect([REMINDER_REMOVE, REMINDER_CANCEL]).toEqual([0, 1]);
    // One look-up call holds every reminder's channel.
    expect(KEY_BATCH).toBeGreaterThanOrEqual(MAX_REMINDERS);
  });
});

describe('Settings › "Reminders": the page (RELAY step 68b2)', () => {
  it('opens loading, reads the channels’ names once for the page’s keys from the stored sources, then lists the rows', async () => {
    const engine = new FakeEngine();
    engine.hold = true;
    const t = setup(undefined, engine);
    t.page.open();
    await flush();
    expect(t.nav.top.id).toBe(REMINDERS_SCREEN);
    expect(t.page.screen.value).toBe(t.nav.top);
    expect(t.page.status.value).toBe('loading');
    expect(t.page.rows.value).toEqual([]);
    expect(t.count()).toBe(0);
    expect(t.page.pending.value).toBe(1);
    // One call: each key once, in the list's order, live channels of the stored sources.
    expect(engine.keyCalls).toEqual([{ keys: ['a', 'c', 'b'], kind: 'live', sources: ['s1', 's2'], limit: 3 }]);
    engine.release();
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.page.pending.value).toBe(0);
    expect(t.shown()).toEqual(['a@1030 Alpha', 'c@1030 Gamma', 'b@1060 Beta']);
    expect(t.count()).toBe(3);
    // As the channels' page: eight rows in view.
    expect(t.nav.top.zone('rows')).toMatchObject({ kind: 'list', axis: 'vertical', visible: GROUPS_VISIBLE });
    expect(GROUPS_VISIBLE).toBe(8);
    expect(t.at()).toBe('reminders · rows 0');
  });

  it('with no reminders: ready at once, no rows and no look-up', async () => {
    const t = setup([]);
    t.page.open();
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.page.rows.value).toEqual([]);
    expect(t.count()).toBe(0);
    expect(t.engine.keyCalls).toEqual([]);
    // OK on nothing does nothing.
    await t.press('OK');
    expect(t.nav.top.id).toBe(REMINDERS_SCREEN);
    expect(t.page.menu.value).toBeNull();
  });

  it('says it failed when the profile or the names can’t be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const fail of ['read', 'keys'] as const) {
      const engine = new FakeEngine();
      if (fail === 'read') engine.failRead = true;
      else engine.failKeys = true;
      const t = setup(undefined, engine);
      t.page.open();
      await flush();
      expect(t.page.status.value).toBe('failed');
      expect(t.page.pending.value).toBe(0);
      expect(t.count()).toBe(0);
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('leaves out a channel not found, and lists it at the next opening once the worker gives it', async () => {
    const t = setup([r('x', 1_030, 1_060), r('a', 1_040, 1_060)]);
    t.page.open();
    await flush();
    expect(t.shown()).toEqual(['a@1040 Alpha']);
    expect(t.count()).toBe(1);
    await t.press('BACK');
    expect(t.page.screen.value).toBeNull();
    expect(t.nav.top.id).toBe('settings');
    ITEMS.x = item('x', 'Xenon');
    try {
      t.page.open();
      expect(t.page.status.value).toBe('loading');
      await flush();
      expect(t.engine.keyCalls).toHaveLength(2);
      expect(t.shown()).toEqual(['x@1030 Xenon', 'a@1040 Alpha']);
    } finally {
      delete ITEMS.x;
    }
  });

  it('OK on a row: the dialog on "Remove reminder"; it takes the reminder out through the store, the focus on the row taking its place', async () => {
    const t = setup();
    t.page.open();
    await flush();
    await t.press('DOWN', 'OK');
    expect(t.at()).toBe(`${REMINDER_MENU} · actions 0`);
    expect(t.nav.top.zone('actions')).toMatchObject({ kind: 'list', axis: 'horizontal', count: 2 });
    expect(t.page.menu.value).toEqual({ reminder: r('c', 1_030, 1_060), channel: 'Gamma' });
    await t.press('OK');
    expect(t.store.removed).toEqual(['c@1030']);
    expect(t.page.menu.value).toBeNull();
    expect(t.shown()).toEqual(['a@1030 Alpha', 'b@1060 Beta']);
    expect(t.count()).toBe(2);
    expect(t.at()).toBe('reminders · rows 1');
    // The last row: the focus on the one before it.
    await t.press('OK');
    expect(t.page.menu.value?.reminder.key).toBe('b');
    await t.press('OK');
    expect(t.store.removed).toEqual(['c@1030', 'b@1060']);
    expect(t.at()).toBe('reminders · rows 0');
    expect(t.count()).toBe(1);
    // The only one: no rows, still on the page.
    await t.press('OK', 'OK');
    expect(t.page.rows.value).toEqual([]);
    expect(t.count()).toBe(0);
    expect(t.nav.top.id).toBe(REMINDERS_SCREEN);
    // No look-up after a removal: the names are kept.
    expect(t.engine.keyCalls).toHaveLength(1);
  });

  it('"Cancel" or Back on the dialog keeps the reminder, the focus on its row', async () => {
    const t = setup();
    t.page.open();
    await flush();
    await t.press('DOWN', 'DOWN', 'OK');
    expect(t.page.menu.value?.reminder.key).toBe('b');
    await t.press('RIGHT');
    expect(t.at()).toBe(`${REMINDER_MENU} · actions ${REMINDER_CANCEL}`);
    await t.press('OK');
    expect(t.page.menu.value).toBeNull();
    expect(t.at()).toBe('reminders · rows 2');
    await t.press('OK', 'BACK');
    expect(t.page.menu.value).toBeNull();
    expect(t.at()).toBe('reminders · rows 2');
    expect(t.store.removed).toEqual([]);
    expect(t.shown()).toHaveLength(3);
  });

  it('follows main’s list while open: an alert answered takes a row out, the zone and the focus follow', async () => {
    const t = setup();
    t.page.open();
    await flush();
    await t.press('DOWN', 'DOWN');
    expect(t.at()).toBe('reminders · rows 2');
    t.store.list.value = t.store.list.peek().filter((x) => x.key !== 'a');
    await flush();
    expect(t.shown()).toEqual(['c@1030 Gamma', 'b@1060 Beta']);
    expect(t.count()).toBe(2);
    expect(t.at()).toBe('reminders · rows 1');
  });

  it('reads the names again for a key it hasn’t read, and only that key', async () => {
    const t = setup([r('a', 1_030, 1_090)]);
    t.page.open();
    await flush();
    t.store.list.value = [r('a', 1_030, 1_090), r('b', 1_040, 1_090)];
    await flush();
    expect(t.engine.keyCalls.map((c) => c.keys)).toEqual([['a'], ['b']]);
    expect(t.shown()).toEqual(['a@1030 Alpha', 'b@1040 Beta']);
    expect(t.count()).toBe(2);
    // A key read before (and not found) isn't asked again in this opening.
    t.store.list.value = [r('a', 1_030, 1_090), r('b', 1_040, 1_090), r('x', 1_050, 1_090)];
    await flush();
    t.store.list.value = [r('a', 1_030, 1_090), r('x', 1_050, 1_090)];
    await flush();
    expect(t.engine.keyCalls.map((c) => c.keys)).toEqual([['a'], ['b'], ['x']]);
  });

  it('a dialog whose reminder went meanwhile removes nothing more and closes', async () => {
    const t = setup();
    t.page.open();
    await flush();
    await t.press('OK');
    expect(t.page.menu.value?.reminder.key).toBe('a');
    t.store.list.value = t.store.list.peek().filter((x) => x.key !== 'a');
    await flush();
    await t.press('OK');
    expect(t.page.menu.value).toBeNull();
    expect(t.nav.top.id).toBe(REMINDERS_SCREEN);
    expect(t.shown()).toEqual(['c@1030 Gamma', 'b@1060 Beta']);
  });

  it('Back closes the page: a read landing later is dropped, and the list’s changes no longer reach the navigator', async () => {
    const engine = new FakeEngine();
    engine.hold = true;
    const t = setup(undefined, engine);
    t.page.open();
    await flush();
    await t.press('BACK');
    expect(t.nav.top.id).toBe('settings');
    expect(t.page.screen.value).toBeNull();
    engine.release();
    await flush();
    expect(t.page.rows.value).toEqual([]);
    t.store.list.value = [r('x', 1_050, 1_090)];
    await flush();
    expect(t.nav.top.id).toBe('settings');
    expect(engine.keyCalls).toHaveLength(1);
    // Opened again: read again.
    engine.hold = false;
    t.store.list.value = [r('a', 1_030, 1_090)];
    t.page.open();
    await flush();
    expect(t.shown()).toEqual(['a@1030 Alpha']);
  });

  it('a newer opening’s read wins over an older one still out', async () => {
    const engine = new FakeEngine();
    engine.hold = true;
    const t = setup([r('a', 1_030, 1_090)], engine);
    t.page.open();
    await flush();
    await t.press('BACK');
    t.page.open();
    await flush();
    expect(engine.keyCalls).toHaveLength(2);
    // Both land: the page is ready once, from the newer.
    engine.release();
    await flush();
    expect(t.page.status.value).toBe('ready');
    expect(t.shown()).toEqual(['a@1030 Alpha']);
    expect(t.page.pending.value).toBe(0);
  });

  it('once disposed: no answer lands and it opens no more', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const fail of [false, true]) {
      const engine = new FakeEngine();
      engine.hold = true;
      engine.failKeys = fail;
      const t = setup(undefined, engine);
      t.page.open();
      await flush();
      t.page.dispose();
      engine.release();
      await flush();
      expect(t.page.status.value).toBe('loading');
      expect(t.page.pending.value).toBe(0);
      await t.press('BACK');
      t.page.open();
      expect(t.nav.top.id).toBe('settings');
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('once disposed: main’s list no longer reaches the page', async () => {
    const t = setup();
    t.page.open();
    await flush();
    expect(t.count()).toBe(3);
    t.page.dispose();
    t.store.list.value = [r('a', 1_030, 1_090), r('x', 1_040, 1_090)];
    await flush();
    expect(t.count()).toBe(3);
    expect(t.shown()).toHaveLength(3);
    expect(t.engine.keyCalls).toHaveLength(1);
  });

  it('asks a channel with two reminders once', async () => {
    const t = setup([r('a', 1_060, 1_120), r('b', 1_040, 1_060), r('a', 1_030, 1_060)]);
    t.page.open();
    await flush();
    expect(t.engine.keyCalls.map((c) => c.keys)).toEqual([['a', 'b']]);
    expect(t.shown()).toEqual(['a@1030 Alpha', 'b@1040 Beta', 'a@1060 Alpha']);
  });

  it('keeps the page as it was when a later key’s read fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup([r('a', 1_030, 1_090)]);
    t.page.open();
    await flush();
    t.engine.failKeys = true;
    t.store.list.value = [r('a', 1_030, 1_090), r('b', 1_040, 1_090)];
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(t.page.status.value).toBe('ready');
    expect(t.shown()).toEqual(['a@1030 Alpha']);
    expect(t.count()).toBe(1);
  });

  it('reads the names afresh at each opening: a channel the worker no longer gives is left out', async () => {
    const t = setup([r('a', 1_030, 1_090), r('b', 1_040, 1_090)]);
    t.page.open();
    await flush();
    expect(t.shown()).toEqual(['a@1030 Alpha', 'b@1040 Beta']);
    await t.press('BACK');
    const kept = ITEMS.b!;
    delete ITEMS.b;
    try {
      t.page.open();
      await flush();
      expect(t.shown()).toEqual(['a@1030 Alpha']);
      expect(t.count()).toBe(1);
    } finally {
      ITEMS.b = kept;
    }
  });
});

describe('with no reminder, the way to the guide (RELAY step 96s, ux-pass G4)', () => {
  it('has a button, focused (nothing to read: the page is ready at once): OK closes the page, then opens the guide', async () => {
    const under: string[] = [];
    const guide = { ready: vi.fn(() => true), open: vi.fn(() => void under.push(t.nav.top.id)) };
    const t = setup([], new FakeEngine(), guide);
    expect(t.page.lead.value).toBe(false);
    t.page.open();
    expect([t.page.status.value, t.page.lead.value]).toEqual(['ready', true]);
    await flush();
    expect(t.at()).toBe(`${REMINDERS_SCREEN} · actions 0`);
    expect(guide.open).not.toHaveBeenCalled();
    await t.press('OK');
    // Settings is on top again by then: `open` closes it.
    expect(under).toEqual(['settings']);
    expect(t.page.screen.value).toBeNull();
    // The next opening has it too, and can have none: the guide is asked each time.
    t.page.open();
    await flush();
    expect(t.at()).toBe(`${REMINDERS_SCREEN} · actions 0`);
    await t.press('BACK');
    guide.ready.mockReturnValue(false);
    t.page.open();
    await flush();
    expect(t.page.lead.value).toBe(false);
  });

  it('has none without a guide to open, while the guide can’t open, with a reminder, and when the read failed', async () => {
    const none = setup([]);
    none.page.open();
    await flush();
    expect([none.page.status.value, none.page.lead.value]).toEqual(['ready', false]);
    const early = setup([], new FakeEngine(), { ready: () => false, open: vi.fn() });
    early.page.open();
    await flush();
    expect(early.page.lead.value).toBe(false);
    await early.press('OK');
    expect(early.nav.top.id).toBe(REMINDERS_SCREEN);
    const some = setup(undefined, new FakeEngine(), { ready: () => true, open: vi.fn() });
    some.page.open();
    await flush();
    expect(some.page.lead.value).toBe(false);
    expect(some.at()).toBe(`${REMINDERS_SCREEN} · rows 0`);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = new FakeEngine();
    engine.failRead = true;
    const failed = setup([r('a', 1_030, 1_090)], engine, { ready: () => true, open: vi.fn() });
    failed.page.open();
    await flush();
    failed.store.list.value = [];
    await flush();
    expect([failed.page.status.value, failed.page.lead.value]).toEqual(['failed', false]);
  });

  it('takes the focus when the last reminder goes, and gives it to the rows when one comes', async () => {
    const t = setup([r('a', 1_030, 1_090)], new FakeEngine(), { ready: () => true, open: vi.fn() });
    t.page.open();
    await flush();
    await t.press('OK');
    expect(t.nav.top.id).toBe(REMINDER_MENU);
    await t.press('OK');
    expect(t.store.removed).toEqual(['a@1030']);
    expect(t.at()).toBe(`${REMINDERS_SCREEN} · actions 0`);
    expect(t.page.lead.value).toBe(true);
    t.store.list.value = [r('a', 1_040, 1_090)];
    await flush();
    expect(t.page.lead.value).toBe(false);
    expect(t.at()).toBe(`${REMINDERS_SCREEN} · rows 0`);
    // The button is gone from the keys too.
    await t.press('DOWN', 'OK');
    expect(t.nav.top.id).toBe(REMINDER_MENU);
  });
});
