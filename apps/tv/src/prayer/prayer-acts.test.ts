import { signal } from '@preact/signals';
import type { EngineMute, PlayerState, PlayerStatus } from '@lablo/player';
import { NO_TRACKS } from '@lablo/player';
import { describe, expect, it } from 'vitest';
import type { MuteControl } from './prayer-acts';
import { playerActs } from './prayer-acts';

/**
 * The prayer clock's acts on main's player (RELAY step 69e2b): Pause is the player's, Mute the
 * controller's while a stream sounds, the mute's kind the controller's, the reader the platform's.
 */

const status = (state: PlayerState): PlayerStatus => ({ state, session: 1, key: null, container: null, attempt: 0, failure: null, tracks: NO_TRACKS });

function setup(made = true, kind: EngineMute = 'stream') {
  const log: string[] = [];
  const open = signal(false);
  const previewing = signal(-1);
  const state = signal<PlayerStatus>(status('idle'));
  const control: MuteControl & { muted: boolean; mutes: number } = {
    muted: false,
    mutes: 0,
    muteKind: kind,
    setMuted(on) {
      log.push(`muted ${String(on)}`);
      this.muted = on;
      this.mutes += 1;
    },
  };
  let reader: Promise<{ on: boolean | null; detail: string }> = Promise.resolve({ on: false, detail: '' });
  const acts = playerActs({
    player: {
      open,
      previewing,
      status: state,
      pauseForAlert: () => {
        log.push('pause');
        return true;
      },
      resumeAfterAlert: () => {
        log.push('resume');
      },
    },
    controller: () => (made ? control : null),
    screenReader: () => reader,
  });
  return {
    acts,
    log,
    open,
    previewing,
    control,
    play: (s: PlayerState) => {
      state.value = status(s);
    },
    answer: (next: Promise<{ on: boolean | null; detail: string }>) => {
      reader = next;
    },
  };
}

describe("the prayer clock's acts on main's player (RELAY step 69e2b)", () => {
  it("pauses and plays on through the player's own alert pause", () => {
    const t = setup();
    expect(t.acts.pause()).toBe(true);
    t.acts.resume();
    expect(t.log).toEqual(['pause', 'resume']);
  });

  it("mutes the controller while the player's stream or the preview's sounds, opening or playing", () => {
    for (const s of ['opening', 'playing', 'buffering', 'reconnecting'] as const) {
      const t = setup();
      t.open.value = true;
      t.play(s);
      expect(t.acts.mute()).toBe(true);
      expect(t.log).toEqual(['muted true']);
    }
    const preview = setup();
    preview.previewing.value = 3;
    preview.play('playing');
    expect(preview.acts.mute()).toBe(true);
  });

  it('mutes nothing that doesn’t sound: nothing open, paused, failed, ended, or nothing made', () => {
    const closed = setup();
    closed.play('playing');
    expect(closed.acts.mute()).toBe(false);
    for (const s of ['idle', 'paused', 'failed', 'ended'] as const) {
      const t = setup();
      t.open.value = true;
      t.play(s);
      expect(t.acts.mute()).toBe(false);
      expect(t.log).toEqual([]);
    }
    const none = setup(false);
    none.open.value = true;
    none.play('playing');
    expect(none.acts.mute()).toBe(false);
  });

  it('leaves a sound already off, and its end turns nothing on', () => {
    const t = setup();
    t.open.value = true;
    t.play('playing');
    t.control.muted = true;
    expect(t.acts.mute()).toBe(false);
    t.acts.unmute();
    expect(t.log).toEqual([]);
    expect(t.control.muted).toBe(true);
  });

  it('gives back only the sound it took, once, while it is still off', () => {
    const t = setup();
    t.acts.unmute();
    expect(t.log).toEqual([]);
    t.open.value = true;
    t.play('playing');
    expect(t.acts.mute()).toBe(true);
    t.acts.unmute();
    t.acts.unmute();
    expect(t.log).toEqual(['muted true', 'muted false']);
    // Turned on by something else meanwhile: nothing to give back.
    expect(t.acts.mute()).toBe(true);
    t.control.muted = false;
    t.acts.unmute();
    expect(t.log).toEqual(['muted true', 'muted false', 'muted true']);
    // Its end came; the sound turned off by something else afterwards stays off at a second end.
    const u = setup();
    u.open.value = true;
    u.play('playing');
    expect(u.acts.mute()).toBe(true);
    u.acts.unmute();
    u.control.muted = true;
    u.acts.unmute();
    expect(u.log).toEqual(['muted true', 'muted false']);
    expect(u.control.muted).toBe(true);
  });

  it("leaves a phone's mute on at its end: the phone turned its sound on, then off again (step 96x)", () => {
    const t = setup();
    t.open.value = true;
    t.play('playing');
    expect(t.acts.mute()).toBe(true);
    t.control.setMuted(false);
    t.control.setMuted(true);
    t.acts.unmute();
    expect(t.control.muted).toBe(true);
    expect(t.log).toEqual(['muted true', 'muted false', 'muted true']);
  });

  it("answers the controller's mute kind, none before anything played", () => {
    expect(setup(true, 'device').acts.muteKind()).toBe('device');
    expect(setup(true, 'stream').acts.muteKind()).toBe('stream');
    expect(setup(false, 'device').acts.muteKind()).toBe('none');
  });

  it("answers the platform's screen reader: on, off, unknown, and a refusal as unknown", async () => {
    const t = setup();
    for (const on of [true, false, null]) {
      t.answer(Promise.resolve({ on, detail: '' }));
      await expect(t.acts.screenReader()).resolves.toBe(on);
    }
    t.answer(Promise.reject(new Error('refused')));
    await expect(t.acts.screenReader()).resolves.toBeNull();
  });
});
