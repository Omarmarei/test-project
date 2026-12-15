/**
 * Lablo's mute under AVPlay (RELAY step 69d): the TV's own. AVPlay has no mute of its own on a 2020
 * set (`disableAudioStream` came with Tizen 6.5), so the sound goes off through
 * `tizen.tvaudiocontrol.setMute`, which "simply disables any sound" the TV makes, Voice Guide's
 * too. Its privilege, `http://tizen.org/privilege/tv.audio`, "has been deprecated since 5.0": no
 * privilege on Tizen 5.5 and up (config.xml says why it lists none).
 * https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvaudiocontrol-api.html
 *
 * The TV's mute outlives Lablo, so `TvMute` gives the sound back by these rules:
 * - Lablo mutes only while it wants silence and its page shows. A mute is Lablo's own only when
 *   Lablo turned it on: a TV the viewer had muted is left alone, and stays muted after.
 * - It gives the sound back (its own mute, while the TV is still muted) when the mute ends, when
 *   the page hides (another app or input in front), when it leaves (`pagehide`) and before the
 *   app exits (`release`). On show it mutes again while the mute is still wanted.
 * - The viewer's keys win: the TV's mute or volume keys during Lablo's mute bring the sound back
 *   ("If setVolumeUp or setVolumeDown functions are used, then mute is disabled"), and Lablo
 *   doesn't mute again until the next mute.
 * - While its own mute is on, a mark sits in `localStorage`: at the next start, a mark with the
 *   TV still muted is a mute Lablo left behind (a crash, the TV switched off), and
 *   `recoverTvMute` gives the sound back.
 */
import type { TvVolume } from '@lablo/platform-api';
import type { AvplayMute } from './avplay-engine';

/** The slice of `tizen.tvaudiocontrol` the mute uses (Tizen 2.3+, public). */
export interface TvAudioControl {
  setMute(mute: boolean): void;
  isMute(): boolean;
}

/** Its volume calls (the same API, public), for the phone's sound buttons (step 96x). */
interface TvVolumeControl extends TvAudioControl {
  setVolumeUp(): void;
  setVolumeDown(): void;
}

/** Where Lablo notes that the TV's mute on now is its own. */
export interface MuteMark {
  read(): boolean;
  write(on: boolean): void;
}

/** The slice of `localStorage` the mark uses. */
export interface MarkStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The page's visibility and its leaving, as `TvMute` watches them. */
export interface MutePage {
  hidden(): boolean;
  onVisibility(listener: () => void): void;
  onLeave(listener: () => void): void;
}

export interface MuteDocument {
  readonly hidden: boolean;
  addEventListener(type: string, listener: () => void): void;
}

export interface MuteWindow {
  addEventListener(type: string, listener: () => void): void;
}

/** The mark's `localStorage` key. */
export const TV_MUTE_MARK = 'lablo.tvMuted';

/** `tizen.tvaudiocontrol` where it has both calls, else null. */
export function tvAudioControl(tizen: unknown): TvAudioControl | null {
  const api = (tizen as { tvaudiocontrol?: Partial<TvAudioControl> | null } | null | undefined)?.tvaudiocontrol;
  return api !== undefined && api !== null && typeof api.setMute === 'function' && typeof api.isMute === 'function' ? (api as TvAudioControl) : null;
}

/**
 * The TV's volume for `Platform.volume` (step 96x), where `tizen.tvaudiocontrol` has the calls, else
 * null. A step brings a muted TV's sound back by itself ("If setVolumeUp or setVolumeDown functions
 * are used, then mute is disabled"). Lablo's own mute never goes through here, but through `TvMute`:
 * `unmute` is for the viewer's.
 */
export function tvVolume(tizen: unknown): TvVolume | null {
  const api = tvAudioControl(tizen) as Partial<TvVolumeControl> & TvAudioControl | null;
  if (api === null || typeof api.setVolumeUp !== 'function' || typeof api.setVolumeDown !== 'function') return null;
  const control = api as TvVolumeControl;
  const went = (call: () => void): boolean => {
    try {
      call();
      return true;
    } catch {
      return false;
    }
  };
  return {
    up: () => went(() => control.setVolumeUp()),
    down: () => went(() => control.setVolumeDown()),
    muted: () => tvMuted(control, false),
    unmute: () => setMute(control, false),
  };
}

/** The mark in `storage`; a storage that is missing or throws holds none. */
export function storageMark(storage: MarkStorage | null): MuteMark {
  return {
    read: () => {
      try {
        return storage?.getItem(TV_MUTE_MARK) === '1';
      } catch {
        return false;
      }
    },
    write: (on) => {
      try {
        if (on) storage?.setItem(TV_MUTE_MARK, '1');
        else storage?.removeItem(TV_MUTE_MARK);
      } catch {
        // No mark: a crash during the mute then leaves the TV muted until the viewer's key.
      }
    },
  };
}

/** The document's `visibilitychange` and the window's `pagehide`; null without both (tests, workers). */
export function browserMutePage(doc: MuteDocument | undefined, win: MuteWindow | undefined): MutePage | null {
  if (doc === undefined || win === undefined) return null;
  return {
    hidden: () => doc.hidden,
    onVisibility: (listener) => doc.addEventListener('visibilitychange', listener),
    onLeave: (listener) => win.addEventListener('pagehide', listener),
  };
}

/** Whether the TV is muted; `unknown` when it can't say. */
function tvMuted(api: TvAudioControl, unknown: boolean): boolean {
  try {
    return api.isMute();
  } catch {
    return unknown;
  }
}

/** `setMute`, which may throw; whether it went through. */
function setMute(api: TvAudioControl, mute: boolean): boolean {
  try {
    api.setMute(mute);
    return true;
  } catch {
    return false;
  }
}

/** At the start: a mark with the TV still muted (or unable to say) is a mute Lablo left behind. */
export function recoverTvMute(api: TvAudioControl | null, mark: MuteMark): void {
  if (api === null || !mark.read()) return;
  mark.write(false);
  if (tvMuted(api, true)) setMute(api, false);
}

export class TvMute implements AvplayMute {
  /** Lablo wants silence. */
  private wanted = false;
  /** The TV's mute on now is Lablo's. */
  private mine = false;

  constructor(
    private readonly api: TvAudioControl,
    private readonly mark: MuteMark,
    private readonly page: MutePage | null = null,
  ) {
    if (page === null) return;
    page.onVisibility(() => {
      if (page.hidden()) this.release();
      else this.apply();
    });
    page.onLeave(() => this.release());
  }

  set(muted: boolean): void {
    this.wanted = muted;
    if (muted) this.apply();
    else this.release();
  }

  /** Gives the sound back if the mute on is Lablo's (the page hides or leaves, the app exits); a later show mutes again while it is wanted. */
  release(): void {
    if (!this.mine) return;
    this.mine = false;
    this.mark.write(false);
    // Lablo turned it on: an unreadable TV is still muted.
    if (tvMuted(this.api, true)) setMute(this.api, false);
  }

  /** Mutes the TV if Lablo wants it, the page shows, and the TV's sound is on. */
  private apply(): void {
    if (!this.wanted || this.mine || (this.page !== null && this.page.hidden())) return;
    // The viewer's own mute stays theirs.
    if (tvMuted(this.api, false)) return;
    if (!setMute(this.api, true)) return;
    this.mine = true;
    this.mark.write(true);
  }
}
