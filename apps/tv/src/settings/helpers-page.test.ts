import { signal } from '@preact/signals';
import type { HelperListItem } from '@lablo/data/client';
import { createNavigator } from '@lablo/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HELPERS_SCREEN, HELPER_CANCEL_BUTTON, HELPER_REMOVE, HELPER_REMOVE_BUTTON, createHelpersPage } from './helpers-page';

/**
 * Settings › "Trusted phones" (RELAY step 79a2) over a fake data engine and a real navigator: the
 * read at each opening and its failure, OK's dialog, a removal (read again after it, its failure
 * said, nothing on Cancel or Back), and calls answered after the page closed.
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

const phone = (n: number): HelperListItem => ({ id: `id${n}`, name: `Phone ${n}`, added: 1_000 * n });

/** The data engine's helpers calls, each held until the test answers it. */
class FakeEngine {
  readonly connected = signal<readonly string[]>([]);
  readonly reads: Held<HelperListItem[]>[] = [];
  readonly forgets: Array<{ id: string; answer: Held<boolean> }> = [];
  helpers(): Promise<HelperListItem[]> {
    const answer = held<HelperListItem[]>();
    this.reads.push(answer);
    return answer.promise;
  }
  forgetHelper(id: string): Promise<boolean> {
    const answer = held<boolean>();
    this.forgets.push({ id, answer });
    return answer.promise;
  }
  /** Answers the last read. */
  async give(list: HelperListItem[]): Promise<void> {
    this.reads[this.reads.length - 1]!.resolve(list);
    await flush();
  }
}

function setup() {
  const nav = createNavigator({ root: { id: 'settings', zones: [{ kind: 'list', id: 'items', axis: 'vertical', count: 5 }] }, rootBack: 'platform-back', exit: () => undefined, exitDialog: () => undefined });
  const engine = new FakeEngine();
  const page = createHelpersPage(nav, engine);
  /** OK on a row, then on a dialog's button. */
  const pick = (row: number): void => {
    nav.top.focus('rows', row);
    nav.handle('OK');
  };
  const button = async (index: number): Promise<void> => {
    nav.top.focus('actions', index);
    nav.handle('OK');
    await flush();
  };
  return { nav, engine, page, pick, button };
}

/** A page open on three phones, the newest first. */
async function withPhones() {
  const t = setup();
  t.page.open();
  await t.engine.give([phone(3), phone(2), phone(1)]);
  return t;
}

describe('Settings › "Trusted phones" (step 79a2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on the stack and reads the phones: loading, then the rows in the zone', async () => {
    const t = setup();
    t.page.open();
    expect(t.nav.top.id).toBe(HELPERS_SCREEN);
    const count = (): number => (t.nav.top.zone('rows') as { count: number }).count;
    expect([t.page.status.value, t.page.rows.value, t.page.pending.value, count()]).toEqual(['loading', [], 1, 0]);
    await t.engine.give([phone(2), phone(1)]);
    expect([t.page.status.value, t.page.rows.value, t.page.pending.value, count()]).toEqual(['ready', [phone(2), phone(1)], 0, 2]);
    expect(t.page.screen.value).toBe(t.nav.top);
  });

  it("knows which phones are connected now (step 79b3b): the engine's, as they come and go", async () => {
    const t = await withPhones();
    expect(t.page.connected.value).toEqual([]);
    t.engine.connected.value = ['id2'];
    expect(t.page.connected.value).toEqual(['id2']);
    t.engine.connected.value = [];
    expect(t.page.connected.value).toEqual([]);
  });

  it('reads none as ready with no rows, and says a failed read (with a warning)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = setup();
    t.page.open();
    await t.engine.give([]);
    expect([t.page.status.value, t.page.rows.value]).toEqual(['ready', []]);
    t.nav.handle('BACK');
    t.page.open();
    t.engine.reads[1]!.reject(new Error('no worker'));
    await flush();
    expect([t.page.status.value, t.page.pending.value]).toEqual(['failed', 0]);
    expect(warn).toHaveBeenCalledWith('The trusted phones could not be read', expect.any(Error));
  });

  it('opens the dialog on OK and removes the phone on "Remove": the dialog closes at once, the rows are read again, the focus stays clamped', async () => {
    const t = await withPhones();
    t.pick(2);
    expect(t.nav.top.id).toBe(HELPER_REMOVE);
    expect(t.page.menu.value).toEqual(phone(1));
    expect(t.nav.snapshot()).toMatchObject({ screen: HELPER_REMOVE, zone: 'actions', index: HELPER_REMOVE_BUTTON });
    await t.button(HELPER_REMOVE_BUTTON);
    expect([t.nav.top.id, t.page.menu.value]).toEqual([HELPERS_SCREEN, null]);
    expect(t.engine.forgets.map((f) => f.id)).toEqual(['id1']);
    expect(t.page.pending.value).toBe(1);
    t.engine.forgets[0]!.answer.resolve(true);
    await flush();
    expect(t.engine.reads).toHaveLength(2);
    await t.engine.give([phone(3), phone(2)]);
    expect([t.page.rows.value, t.page.removeFailed.value, t.page.pending.value]).toEqual([[phone(3), phone(2)], false, 0]);
    expect(t.nav.snapshot()).toMatchObject({ screen: HELPERS_SCREEN, zone: 'rows', index: 1 });
  });

  it('reads again after a phone that was already gone (no failure)', async () => {
    const t = await withPhones();
    t.pick(0);
    await t.button(HELPER_REMOVE_BUTTON);
    t.engine.forgets[0]!.answer.resolve(false);
    await flush();
    expect(t.engine.reads).toHaveLength(2);
    expect(t.page.removeFailed.value).toBe(false);
  });

  it('removes nothing on "Cancel" or Back', async () => {
    const t = await withPhones();
    t.pick(1);
    await t.button(HELPER_CANCEL_BUTTON);
    expect([t.nav.top.id, t.page.menu.value]).toEqual([HELPERS_SCREEN, null]);
    t.pick(1);
    t.nav.handle('BACK');
    await flush();
    expect([t.nav.top.id, t.page.menu.value]).toEqual([HELPERS_SCREEN, null]);
    expect([t.engine.forgets, t.engine.reads.length]).toEqual([[], 1]);
  });

  it('keeps the rows and says a failed removal (with a warning) until the next removal or opening', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await withPhones();
    t.pick(0);
    await t.button(HELPER_REMOVE_BUTTON);
    t.engine.forgets[0]!.answer.reject(new Error('no worker'));
    await flush();
    expect([t.page.removeFailed.value, t.page.rows.value.length, t.engine.reads.length, t.page.pending.value]).toEqual([true, 3, 1, 0]);
    expect(warn).toHaveBeenCalledWith('A trusted phone could not be removed', expect.any(Error));
    t.pick(0);
    await t.button(HELPER_REMOVE_BUTTON);
    expect(t.page.removeFailed.value).toBe(false);
    t.engine.forgets[1]!.answer.reject(new Error('no worker'));
    await flush();
    expect(t.page.removeFailed.value).toBe(true);
    t.nav.handle('BACK');
    t.page.open();
    expect(t.page.removeFailed.value).toBe(false);
  });

  it('closes on Back, drops what comes for an earlier opening, and opens nothing once disposed', async () => {
    const t = await withPhones();
    t.pick(0);
    await t.button(HELPER_REMOVE_BUTTON);
    t.nav.handle('BACK');
    expect([t.nav.top.id, t.page.screen.value]).toEqual(['settings', null]);
    // The removal answers after the page closed: no read for the closed page.
    t.engine.forgets[0]!.answer.resolve(true);
    await flush();
    expect(t.engine.reads).toHaveLength(1);
    t.page.open();
    const second = t.engine.reads[1]!;
    t.nav.handle('BACK');
    t.page.open();
    // The second opening's read answers late: the third opening's rows stay its own.
    second.resolve([phone(9)]);
    await flush();
    expect([t.page.status.value, t.page.rows.value]).toEqual(['loading', []]);
    await t.engine.give([phone(4)]);
    expect(t.page.rows.value).toEqual([phone(4)]);
    // A failed read for an earlier opening says nothing either.
    t.nav.handle('BACK');
    t.page.open();
    const fourth = t.engine.reads[3]!;
    t.nav.handle('BACK');
    t.page.open();
    fourth.reject(new Error('late'));
    await flush();
    expect(t.page.status.value).toBe('loading');
    // A failed removal for an earlier opening says nothing.
    t.nav.handle('BACK');
    t.page.open();
    await t.engine.give([phone(5)]);
    t.pick(0);
    await t.button(HELPER_REMOVE_BUTTON);
    t.nav.handle('BACK');
    t.page.open();
    t.engine.forgets[1]!.answer.reject(new Error('late'));
    await flush();
    expect(t.page.removeFailed.value).toBe(false);
    // Disposed with a read out (the settings screen went): the read lands on nothing.
    t.page.dispose();
    await t.engine.give([phone(6)]);
    expect([t.page.status.value, t.page.rows.value]).toEqual(['loading', []]);
    t.nav.handle('BACK');
    t.page.open();
    expect(t.nav.top.id).toBe('settings');
  });
});
