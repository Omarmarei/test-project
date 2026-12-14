import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { TipBudgetOptions } from './tip-budget';
import { createTipBudget } from './tip-budget';

function setup(over: Partial<TipBudgetOptions> = {}, shown: readonly string[] = []) {
  const playerOpen = signal(false);
  const infoBar = signal(false);
  const marks: string[] = [];
  let reads = 0;
  const budget = createTipBudget({
    shown: () => {
      reads += 1;
      return Promise.resolve(shown);
    },
    kids: false,
    playerOpen,
    infoBar,
    mark: (id) => marks.push(id),
    ...over,
  });
  return { budget, playerOpen, infoBar, marks, reads: () => reads };
}

/** Lets the profile's read answer. */
const read = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the start\'s one tip (RELAY step 96i1, ux-pass L2)', () => {
  it('gives the first tip of a start, then refuses a second', async () => {
    const t = setup();
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(true);
    expect(t.budget.offer('keyboard-phone')).toBe(false);
    t.budget.painted('follow-after-reminder');
    expect(t.budget.offer('keyboard-phone')).toBe(false);
    expect(t.reads()).toBe(1);
  });

  it('refuses until the profile\'s list is read, and after a failed read', async () => {
    const t = setup();
    expect(t.budget.offer('follow-after-reminder')).toBe(false);
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(true);
    const failed = setup({ shown: () => Promise.reject(new Error('no profile')) });
    await read();
    expect(failed.budget.offer('follow-after-reminder')).toBe(false);
  });

  it('refuses a kids viewer, and reads nothing for one', async () => {
    const t = setup({ kids: true });
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(false);
    expect(t.reads()).toBe(0);
  });

  it('refuses an id shown already, or not an id', async () => {
    const t = setup({}, ['follow-after-reminder']);
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(false);
    expect(t.budget.offer('Not An Id')).toBe(false);
    expect(t.budget.offer('')).toBe(false);
    expect(t.budget.offer('keyboard-phone')).toBe(true);
  });

  it('refuses a tip while the player is open, and a player tip unless its info bar is up', async () => {
    const t = setup();
    await read();
    t.playerOpen.value = true;
    expect(t.budget.offer('follow-after-reminder')).toBe(false);
    t.infoBar.value = true;
    expect(t.budget.offer('follow-after-reminder')).toBe(false);
    t.infoBar.value = false;
    expect(t.budget.offer('catchup-keys', true)).toBe(false);
    t.playerOpen.value = false;
    t.infoBar.value = true;
    expect(t.budget.offer('catchup-keys', true)).toBe(false);
    t.playerOpen.value = true;
    expect(t.budget.offer('catchup-keys', true)).toBe(true);
  });

  it("spends the start on the trial's warning: a claim never refuses and marks nothing", async () => {
    const t = setup({ kids: true });
    t.budget.claim('trial');
    const adult = setup();
    adult.budget.claim('trial');
    await read();
    expect(adult.budget.offer('follow-after-reminder')).toBe(false);
    // A claim after a tip took the start still answers nothing, and the tip keeps it.
    const late = setup();
    await read();
    expect(late.budget.offer('follow-after-reminder')).toBe(true);
    late.budget.claim('trial');
    late.budget.release('trial');
    expect(late.budget.offer('keyboard-phone')).toBe(false);
    expect(t.marks).toEqual([]);
    expect(adult.marks).toEqual([]);
  });

  it('writes a painted tip once, and never offers it again', async () => {
    const t = setup();
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(true);
    t.budget.painted('follow-after-reminder');
    t.budget.painted('follow-after-reminder');
    expect(t.marks).toEqual(['follow-after-reminder']);
    // Painted: a release keeps the start spent.
    t.budget.release('follow-after-reminder');
    expect(t.budget.offer('keyboard-phone')).toBe(false);
  });

  it('gives the start back to a tip that never painted', async () => {
    const t = setup();
    await read();
    expect(t.budget.offer('follow-after-reminder')).toBe(true);
    t.budget.release('keyboard-phone');
    expect(t.budget.offer('keyboard-phone')).toBe(false);
    t.budget.release('follow-after-reminder');
    expect(t.budget.offer('keyboard-phone')).toBe(true);
    expect(t.marks).toEqual([]);
    // The one released may come again in a later moment of the same start.
    t.budget.release('keyboard-phone');
    expect(t.budget.offer('follow-after-reminder')).toBe(true);
  });

  it('writes a mark once, with no card: it takes no start; none for a kids viewer, an id read already or not an id (step 96i3)', async () => {
    const t = setup({}, ['kids-after-pin']);
    // Before the read answers: written (the profile's edit writes an id once anyway).
    t.budget.note('remote-used');
    await read();
    t.budget.note('remote-used');
    t.budget.note('kids-after-pin');
    t.budget.note('Not an id');
    expect(t.marks).toEqual(['remote-used']);
    // A mark takes no start.
    expect(t.budget.offer('helper-after-remote')).toBe(true);
    const kids = setup({ kids: true });
    kids.budget.note('remote-used');
    expect(kids.marks).toEqual([]);
    expect(kids.reads()).toBe(0);
  });

  it('never offers a mark written in this start', async () => {
    const t = setup();
    await read();
    t.budget.note('remote-used');
    expect(t.budget.offer('remote-used')).toBe(false);
    expect(t.budget.offer('helper-after-remote')).toBe(true);
  });
});
