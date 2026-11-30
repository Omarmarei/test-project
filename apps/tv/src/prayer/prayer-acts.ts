import type { ScreenReaderState } from '@lablo/platform-api';
import type { EngineMute } from '@lablo/player';
import type { Player } from '../player/player-state';
import type { PrayerActs } from './prayer-clock';

/**
 * The prayer clock's Pause and Mute on main's player (RELAY step 69e2b, architecture.md "Built in
 * step 69e2b"):
 *
 * - **Pause** is the player's (`pauseForAlert`, `resumeAfterAlert`): a movie, an episode or a
 *   catch-up pauses, live is held (66d), the live list's preview ends and comes back at the end.
 * - **Mute** is the controller's (69d's `setMuted`), shared by the player and the preview: only
 *   while a stream sounds (opening or playing, the player's or the preview's), and not when the
 *   sound is off already. The end gives back only the sound the alert took.
 * - **The mute's kind** is the controller's (`none` before anything played: nothing to mute).
 * - **The screen reader** is the platform's (`on`; a refusal is `null`).
 */

/** The controller's mute (step 69d). */
export interface MuteControl {
  readonly muted: boolean;
  readonly muteKind: EngineMute;
  setMuted(muted: boolean): void;
}

export interface PlayerActsOptions {
  readonly player: Pick<Player, 'open' | 'previewing' | 'status' | 'pauseForAlert' | 'resumeAfterAlert'>;
  /** The player's controller once made (`null`: nothing has played in this run). */
  readonly controller: () => MuteControl | null;
  readonly screenReader: () => Promise<ScreenReaderState>;
}

/** The states in which a stream sounds, or is about to. */
const SOUNDING: readonly string[] = ['opening', 'playing', 'buffering', 'reconnecting'];

export function playerActs(options: PlayerActsOptions): PrayerActs {
  const { player } = options;
  /** The alert turned the sound off: its end turns it on again. */
  let took = false;
  const sounding = (): boolean => (player.open.peek() || player.previewing.peek() !== -1) && SOUNDING.indexOf(player.status.peek().state) !== -1;
  return {
    pause: () => player.pauseForAlert(),
    resume: () => player.resumeAfterAlert(),
    mute(): boolean {
      const control = options.controller();
      if (control === null || control.muted || !sounding()) return false;
      control.setMuted(true);
      took = true;
      return true;
    },
    unmute(): void {
      if (!took) return;
      took = false;
      const control = options.controller();
      if (control !== null && control.muted) control.setMuted(false);
    },
    muteKind: () => options.controller()?.muteKind ?? 'none',
    screenReader: () =>
      options.screenReader().then(
        (state) => state.on,
        () => null,
      ),
  };
}
