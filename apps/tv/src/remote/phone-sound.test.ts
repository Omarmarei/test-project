import type { EngineMute } from '@lablo/player';
import type { TvVolume } from '@lablo/platform-api';
import { describe, expect, it } from 'vitest';
import type { MuteControl } from '../prayer/prayer-acts';
import { createPhoneSound } from './phone-sound';

/** The phone's sound buttons on the TV (RELAY step 96x, P4): the player's mute, the TV's volume where an app may turn it. */

/**
 * A TV: the player's mute and, with `volume`, the TV's own sound. On a Samsung (`device`) the
 * player's mute is the TV's, as `TvMute` keeps it: a TV the viewer muted is left alone, and their
 * keys bring the sound back under Lablo's mute.
 */
function tv(kind: EngineMute = 'stream', { made = true, volume = false } = {}) {
  const log: string[] = [];
  const set = { on: false, mine: false, refuses: false };
  const control: MuteControl & { muted: boolean; mutes: number } = {
    muted: false,
    mutes: 0,
    muteKind: kind,
    setMuted(on) {
      log.push(`player ${on ? 'off' : 'on'}`);
      this.muted = on;
      this.mutes += 1;
      if (kind !== 'device') return;
      if (on && !set.on) set.on = set.mine = true;
      else if (!on && set.mine) set.on = set.mine = false;
    },
  };
  const step = (way: string) => (): boolean => {
    log.push(`volume ${way}`);
    if (set.refuses) return false;
    set.on = false;
    return true;
  };
  const own: TvVolume = {
    up: step('up'),
    down: step('down'),
    muted: () => set.on,
    unmute: () => {
      log.push('tv on');
      if (set.refuses) return false;
      set.on = false;
      return true;
    },
  };
  const state = { made };
  const sound = createPhoneSound({ player: () => (state.made ? control : null), volume: volume ? own : undefined });
  return { sound, control, set, log, state };
}

describe('the buttons', () => {
  it('are Mute alone where no app may turn the volume, all three where one may', () => {
    expect(tv().sound.ops).toEqual(['mute']);
    expect(tv('device', { volume: true }).sound.ops).toEqual(['up', 'down', 'mute']);
  });
});

describe("Mute on a TV whose player has its own sound (LG)", () => {
  it('turns the sound off, then on, and says while it is off', () => {
    const t = tv();
    expect(t.sound.off.value).toBe(false);
    expect([t.sound.press('mute'), t.control.muted, t.sound.off.value]).toEqual([true, true, true]);
    expect([t.sound.press('mute'), t.control.muted, t.sound.off.value]).toEqual([true, false, false]);
    expect(t.log).toEqual(['player off', 'player on']);
  });

  it('is refused before anything played, and where nothing can mute', () => {
    const none = tv('stream', { made: false });
    expect([none.sound.press('mute'), none.sound.off.value, none.log]).toEqual([false, false, []]);
    const deaf = tv('none');
    expect([deaf.sound.press('mute'), deaf.sound.off.value, deaf.log]).toEqual([false, false, []]);
  });

  it("brings back the sound a prayer alert turned off, and leaves the alert's alone when the phone goes", () => {
    const t = tv();
    t.control.setMuted(true);
    t.sound.stop();
    expect(t.control.muted).toBe(true);
    expect([t.sound.press('mute'), t.control.muted, t.sound.off.value]).toEqual([true, false, false]);
    t.sound.stop();
    expect(t.log).toEqual(['player off', 'player on']);
  });

  it('refuses the volume: the TV has none to give', () => {
    const t = tv();
    t.control.setMuted(true);
    expect([t.sound.press('up'), t.sound.press('down'), t.control.muted]).toEqual([false, false, true]);
  });
});

describe('the sound buttons on a Samsung', () => {
  const samsung = (made = true) => tv('device', { made, volume: true });

  it("turns the TV's sound off and on through the player's mute, and says nothing: the TV's keys bring it back", () => {
    const t = samsung();
    expect([t.sound.press('mute'), t.set.on, t.sound.off.value]).toEqual([true, true, false]);
    expect([t.sound.press('mute'), t.set.on, t.control.muted]).toEqual([true, false, false]);
    expect(t.log).toEqual(['player off', 'player on']);
  });

  it("mutes again after the TV's own keys brought the sound back under the phone's mute", () => {
    const t = samsung();
    t.sound.press('mute');
    t.set.on = t.set.mine = false;
    expect([t.sound.press('mute'), t.set.on, t.control.muted]).toEqual([true, true, true]);
    expect([t.sound.press('mute'), t.set.on]).toEqual([true, false]);
  });

  it("brings back a TV the viewer muted, with nothing played too; refused when the TV won't", () => {
    for (const made of [true, false]) {
      const t = samsung(made);
      t.set.on = true;
      expect([t.sound.press('mute'), t.set.on, t.log]).toEqual([true, false, ['tv on']]);
    }
    const stuck = samsung();
    stuck.set.on = true;
    stuck.set.refuses = true;
    expect([stuck.sound.press('mute'), stuck.set.on]).toEqual([false, true]);
  });

  it("turns the TV's volume, ending a mute first, with nothing played too", () => {
    const t = samsung();
    t.sound.press('mute');
    expect([t.sound.press('up'), t.control.muted, t.set.on]).toEqual([true, false, false]);
    expect(t.sound.press('down')).toBe(true);
    expect(t.log).toEqual(['player off', 'player on', 'volume up', 'volume down']);
    const idle = samsung(false);
    expect([idle.sound.press('up'), idle.log]).toEqual([true, ['volume up']]);
    idle.set.refuses = true;
    expect([idle.sound.press('up'), idle.sound.press('down')]).toEqual([false, false]);
  });

  it('brings the sound back where the TV mutes but has no volume calls', () => {
    const t = tv('device');
    expect([t.sound.press('mute'), t.control.muted]).toEqual([true, true]);
    expect([t.sound.press('mute'), t.control.muted]).toEqual([true, false]);
  });
});

describe('the phone gone', () => {
  it('gives back the sound it turned off, once', () => {
    const t = tv();
    t.sound.press('mute');
    t.sound.stop();
    t.sound.stop();
    expect([t.control.muted, t.sound.off.value]).toEqual([false, false]);
    expect(t.log).toEqual(['player off', 'player on']);
  });

  it('turns nothing on that it had brought back itself, or that another turned off after', () => {
    const t = tv();
    t.sound.press('mute');
    t.sound.press('mute');
    t.control.setMuted(true);
    t.sound.stop();
    expect(t.control.muted).toBe(true);
    // Someone else's turn came over the phone's own mute.
    const u = tv();
    u.sound.press('mute');
    u.control.setMuted(false);
    u.control.setMuted(true);
    u.sound.stop();
    expect([u.control.muted, u.sound.off.value]).toEqual([true, false]);
  });

  it('is nothing with no player', () => {
    const t = tv();
    t.sound.press('mute');
    t.state.made = false;
    t.sound.stop();
    expect([t.sound.off.value, t.log]).toEqual([false, ['player off']]);
  });
});
