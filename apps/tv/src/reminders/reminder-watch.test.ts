import { signal } from '@preact/signals';
import type { CatalogItem } from '@lablo/core';
import type { LocatedChannel } from '@lablo/data/client';
import { describe, expect, it, vi } from 'vitest';
import type { LiveRow } from '../live/live-state';
import type { WatchPlayer } from './reminder-watch';
import { watchFound, watchReminder } from './reminder-watch';

const item = (key: string): CatalogItem => ({ key, name: `Channel ${key}` }) as unknown as CatalogItem;
const located = (key: string): LocatedChannel => ({ src: 's1', kind: 'live', gen: 3, catIdx: 2, chunk: 1, slot: 7, item: item(key) });

/** A player on `key`'s row 4, live, or none open. */
function fakePlayer(state: { open?: boolean; key?: string; movie?: boolean; archive?: boolean } = {}) {
  const close = vi.fn();
  const player: WatchPlayer = {
    open: signal(state.open === true),
    movie: signal((state.movie === true ? {} : null) as never),
    archive: signal((state.archive === true ? { start: 1, end: 2, title: 'x' } : null) as never),
    playing: signal(state.key === undefined ? -1 : 4),
    row: (index: number): LiveRow | null => (index === 4 && state.key !== undefined ? ({ item: item(state.key), number: 5 } as LiveRow) : null),
    close,
  };
  return { player, close };
}

describe("a reminder's Watch (RELAY step 68b1)", () => {
  it('plays the found channel from its group, as a search hit, with no player open', () => {
    const { player, close } = fakePlayer();
    const playFound = vi.fn();
    watchReminder(player, playFound, located('k1'));
    expect(close).not.toHaveBeenCalled();
    expect(playFound).toHaveBeenCalledWith({ key: 'k1', src: 's1', catIdx: 2, chunk: 1, slot: 7, item: item('k1') });
  });

  it('closes a player on another channel first', () => {
    const { player, close } = fakePlayer({ open: true, key: 'k2' });
    const order: string[] = [];
    close.mockImplementation(() => order.push('close'));
    watchReminder(player, () => order.push('play'), located('k1'));
    expect(order).toEqual(['close', 'play']);
  });

  it('changes nothing while the player already plays that channel live', () => {
    const { player, close } = fakePlayer({ open: true, key: 'k1' });
    const playFound = vi.fn();
    watchReminder(player, playFound, located('k1'));
    expect(close).not.toHaveBeenCalled();
    expect(playFound).not.toHaveBeenCalled();
  });

  it('closes a movie, or a catch-up of that channel, and plays it live', () => {
    for (const state of [{ movie: true }, { archive: true }]) {
      const { player, close } = fakePlayer({ open: true, key: 'k1', ...state });
      const playFound = vi.fn();
      watchReminder(player, playFound, located('k1'));
      expect(close).toHaveBeenCalledTimes(1);
      expect(playFound).toHaveBeenCalledTimes(1);
    }
  });
});

describe("a phone's channel pick (step 78e2: the player open on a second tap)", () => {
  const found = { key: 'k1', src: 's1', catIdx: 2, chunk: 1, slot: 7, item: item('k1') };

  it('plays the found channel as it is, with no player open', () => {
    const { player, close } = fakePlayer();
    const playFound = vi.fn();
    watchFound(player, playFound, found);
    expect(close).not.toHaveBeenCalled();
    expect(playFound).toHaveBeenCalledWith(found);
  });

  it("closes a player on another channel first, and changes nothing on the same one's live", () => {
    const other = fakePlayer({ open: true, key: 'k2' });
    const order: string[] = [];
    other.close.mockImplementation(() => order.push('close'));
    watchFound(other.player, () => order.push('play'), found);
    expect(order).toEqual(['close', 'play']);
    const same = fakePlayer({ open: true, key: 'k1' });
    const playFound = vi.fn();
    watchFound(same.player, playFound, found);
    expect(same.close).not.toHaveBeenCalled();
    expect(playFound).not.toHaveBeenCalled();
  });
});
