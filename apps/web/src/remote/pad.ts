/**
 * The remote page's pad (RELAY step 78b1): the keys a phone sends to the TV, as the TV's own remote
 * has them. Back and Play/Pause on top, the arrows around OK, the channel keys, the four colours,
 * the digits. Home is left out: on both TVs it is the system's key (it leaves Lablo), and no Intent
 * stands for it. The sound buttons (step 96x) come after the channel keys, those the TV's hello
 * lists: no Intents either, but Lablo's own requests. `RemotePage.tsx` lays the pad out left to right in both languages, as the remote.
 */
import type { RelayKey, RelaySoundOp } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../phone/catalog';

export const PAD_TOP = ['BACK', 'PLAY_PAUSE'] as const satisfies readonly RelayKey[];
/** The arrows and OK, placed in a 3 by 3 grid by their names. */
export const PAD_ARROWS = ['UP', 'LEFT', 'OK', 'RIGHT', 'DOWN'] as const satisfies readonly RelayKey[];
/** CH − on the left, CH + on the right. */
export const PAD_CHANNELS = ['CH_DOWN', 'CH_UP'] as const satisfies readonly RelayKey[];
/** Volume down on the left, up on the right, Mute between (step 96x). */
export const PAD_SOUND = ['VOL_DOWN', 'MUTE', 'VOL_UP'] as const;
export type PadSound = (typeof PAD_SOUND)[number];
/** What each asks of the TV. */
export const SOUND_OPS: Readonly<Record<PadSound, RelaySoundOp>> = { VOL_DOWN: 'down', MUTE: 'mute', VOL_UP: 'up' };
/** The colour keys in the remote's order. */
export const PAD_COLOURS = ['RED', 'GREEN', 'YELLOW', 'BLUE'] as const satisfies readonly RelayKey[];
/** 1 to 9 in three rows, then 0 under 8, as on a phone's keypad and the remote. */
export const PAD_DIGITS = ['DIGIT_1', 'DIGIT_2', 'DIGIT_3', 'DIGIT_4', 'DIGIT_5', 'DIGIT_6', 'DIGIT_7', 'DIGIT_8', 'DIGIT_9', 'DIGIT_0'] as const satisfies readonly RelayKey[];

type Named = (typeof PAD_TOP)[number] | (typeof PAD_ARROWS)[number] | (typeof PAD_CHANNELS)[number] | (typeof PAD_COLOURS)[number];
/** A key sent as the remote's. */
export type PadKey = Named | (typeof PAD_DIGITS)[number];
/** Any of the pad's buttons. */
export type PadPress = PadKey | PadSound;

export function isPadSound(press: PadPress): press is PadSound {
  return (PAD_SOUND as readonly PadPress[]).includes(press);
}

/** Each key but the digits: its name in the page's language (`aria-label`). */
export const PAD_LABELS: Readonly<Record<Named | PadSound, MessageKey>> = {
  BACK: 'remote.key.BACK',
  PLAY_PAUSE: 'remote.key.PLAY_PAUSE',
  UP: 'remote.key.UP',
  LEFT: 'remote.key.LEFT',
  OK: 'remote.key.OK',
  RIGHT: 'remote.key.RIGHT',
  DOWN: 'remote.key.DOWN',
  CH_DOWN: 'remote.key.CH_DOWN',
  CH_UP: 'remote.key.CH_UP',
  VOL_DOWN: 'remote.key.VOL_DOWN',
  MUTE: 'remote.key.MUTE',
  VOL_UP: 'remote.key.VOL_UP',
  RED: 'remote.key.RED',
  GREEN: 'remote.key.GREEN',
  YELLOW: 'remote.key.YELLOW',
  BLUE: 'remote.key.BLUE',
};

/** A digit key's face: its digit (`DIGIT_7` → `7`). */
export function padDigit(key: (typeof PAD_DIGITS)[number]): string {
  return key.slice(6);
}

/** The keys a hold repeats (step 78h2), as on the remotes: the arrows, the channel keys and the volume (step 96x). */
export const PAD_REPEATS = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'CH_UP', 'CH_DOWN', 'VOL_UP', 'VOL_DOWN'] as const satisfies readonly PadPress[];
/** A press still held after this long sends its key, then repeats it. */
export const REPEAT_DELAY_MS = 400;
/** A held key's next goes this long after the last, once the last one's answer came. */
export const REPEAT_EVERY_MS = 150;

/** The timers a hold runs on (the page's own; fakes in tests). */
export interface RepeatTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

/** A pad's presses (step 78h2): a tap's key on its click, a held arrow's or channel key's repeated. */
export interface KeyRepeat {
  /** A pointer down on `key`'s button: a hold of a key that repeats starts. */
  down(key: PadPress): void;
  /** The hold ends: the pointer's up, cancel or leave; the link down; the page hidden or the pad gone. */
  stop(): void;
  /**
   * The button's click (`pointer`: a pointer's, not the keyboard's): the key, unless it ends a hold
   * that repeated (its keys went already).
   */
  click(key: PadPress, pointer: boolean): void;
}

/**
 * Presses for `send`, which settles on the TV's answer or the key's loss. A hold sends its key at
 * REPEAT_DELAY_MS, then again every REPEAT_EVERY_MS while held, each once the last one's answer came:
 * a slow TV gets no backlog, and its focus doesn't run on after the release.
 */
export function createKeyRepeat(send: (key: PadPress) => Promise<void>, timers: RepeatTimers): KeyRepeat {
  const repeats: ReadonlySet<PadPress> = new Set(PAD_REPEATS);
  interface Hold {
    readonly key: PadPress;
    timer: unknown;
    repeated: boolean;
    due: boolean;
    answered: boolean;
  }
  let hold: Hold | null = null;
  // The click that ends a hold that repeated sends nothing.
  let quiet = false;
  const fire = (h: Hold): void => {
    if (hold !== h) return;
    h.repeated = true;
    h.due = false;
    h.answered = false;
    h.timer = timers.set(() => {
      h.timer = null;
      h.due = true;
      if (h.answered) fire(h);
    }, REPEAT_EVERY_MS);
    const answered = (): void => {
      h.answered = true;
      if (h.due) fire(h);
    };
    send(h.key).then(answered, answered);
  };
  const stop = (): void => {
    const h = hold;
    if (h === null) return;
    hold = null;
    if (h.timer !== null) timers.clear(h.timer);
    quiet = h.repeated;
  };
  return {
    down(key) {
      stop();
      quiet = false;
      if (!repeats.has(key)) return;
      const h: Hold = { key, timer: null, repeated: false, due: false, answered: false };
      hold = h;
      h.timer = timers.set(() => {
        h.timer = null;
        fire(h);
      }, REPEAT_DELAY_MS);
    },
    stop,
    click(key, pointer) {
      stop();
      const skip = pointer && quiet;
      quiet = false;
      if (!skip) send(key).catch(() => undefined);
    },
  };
}
