import type { RelaySoundOp } from '@lablo/protocol/relay-frames';
import type { TvVolume } from '@lablo/platform-api';
import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { MuteControl } from '../prayer/prayer-acts';

/**
 * The phone's sound buttons on the TV (RELAY step 96x, ux-pass P4), in remote.js:
 *
 * - **Volume up and down** are the TV's own steps (`Platform.volume`: Samsung), offered only where
 *   there is one. As the TV's keys, a step ends Lablo's mute too.
 * - **Mute** is the player's (`MuteControl`, the prayer alerts' too), so Samsung's `TvMute` gives the
 *   sound back when Lablo hides or exits, and LG's `<video>` alone goes quiet. Nothing has played
 *   yet, or nothing to mute with: the press is refused. A press while the TV's sound is off, by
 *   Lablo, the remote or the prayer alert, brings it back.
 * - **The phone's mute ends with the phone** (`stop`: its bye, another phone, the room's end): on an
 *   LG no key of the TV's remote would bring the player's own sound back. While it is on there,
 *   `off` has the mark say so (`HelperMark.tsx`); Samsung's own keys bring the sound back.
 */

export interface PhoneSoundOptions {
  /** The player's mute once something has played in this run, else null (as `PlayerActsOptions.controller`). */
  readonly player: () => MuteControl | null;
  /** `Platform.volume`. */
  readonly volume: TvVolume | undefined;
}

export interface PhoneSound {
  /** The buttons this TV takes, for its hello. */
  readonly ops: readonly RelaySoundOp[];
  /** The player's own sound is off by the phone. */
  readonly off: ReadonlySignal<boolean>;
  /** A phone's button: whether the TV took it. */
  press(op: RelaySoundOp): boolean;
  /** The phone is gone: the mute it turned on ends. */
  stop(): void;
}

export function createPhoneSound({ player, volume }: PhoneSoundOptions): PhoneSound {
  const off = signal(false);
  /** The phone turned the player's sound off, by this call (`MuteControl.mutes`). 0: it didn't. */
  let mine = 0;
  const loud = (control: MuteControl | null): void => {
    mine = 0;
    off.value = false;
    if (control !== null && control.muted) control.setMuted(false);
  };
  const mute = (): boolean => {
    const control = player();
    // The TV's own mute (`device`) the viewer's keys may have ended under Lablo's: the TV says, where it can.
    const quiet = control !== null && control.muted && (control.muteKind === 'stream' || volume === undefined);
    if (quiet || (volume !== undefined && volume.muted())) {
      loud(control);
      // Still off: the viewer's own mute, by the TV's remote.
      return volume === undefined || !volume.muted() || volume.unmute();
    }
    if (control === null || control.muteKind === 'none') return false;
    // Off again from the start, where the TV's keys brought the sound back.
    loud(control);
    control.setMuted(true);
    mine = control.mutes;
    off.value = control.muteKind === 'stream';
    return true;
  };
  return {
    ops: volume === undefined ? ['mute'] : ['up', 'down', 'mute'],
    off,
    press(op): boolean {
      if (op === 'mute') return mute();
      if (volume === undefined) return false;
      loud(player());
      return op === 'up' ? volume.up() : volume.down();
    },
    stop(): void {
      const control = player();
      if (mine !== 0) loud(control !== null && control.mutes === mine ? control : null);
    },
  };
}
