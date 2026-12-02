import type { LocatedChannel } from '@lablo/data/client';
import type { FoundChannel } from '../live/live-state';
import type { Player } from '../player/player-state';

/** What Watch needs from the player (a `Player` fits). */
export type WatchPlayer = Pick<Player, 'open' | 'movie' | 'archive' | 'playing' | 'row' | 'close'>;

/** A located channel as the live path plays a search hit (`playFound`). */
export function foundOf(channel: LocatedChannel): FoundChannel {
  return { key: channel.item.key, src: channel.src, catIdx: channel.catIdx, chunk: channel.chunk, slot: channel.slot, item: channel.item };
}

/**
 * A reminder's Watch (RELAY step 68b1): the channel from its group, as a search hit (`playFound`:
 * its group shown, its row focused and played; a hidden one plays over the list). The player
 * closes first (its `show` does nothing while it is open: a movie's place is kept as on Back),
 * unless it already plays that channel live, when nothing changes.
 */
export function watchReminder(player: WatchPlayer, playFound: (found: FoundChannel) => void, channel: LocatedChannel): void {
  watchFound(player, playFound, foundOf(channel));
}

/**
 * A channel played as a reminder's Watch, over any screen: a phone's pick from its search (step
 * 78d) or its lineup (step 78e2 found the player open on a second tap). The player closes first,
 * unless it already plays that channel live, when nothing changes.
 */
export function watchFound(player: WatchPlayer, playFound: (found: FoundChannel) => void, found: FoundChannel): void {
  if (player.open.peek()) {
    const row = player.movie.peek() === null && player.archive.peek() === null ? player.row(player.playing.peek()) : null;
    if (row !== null && row.item.key === found.key) return;
    player.close();
  }
  playFound(found);
}
