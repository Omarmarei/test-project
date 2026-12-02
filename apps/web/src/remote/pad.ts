/**
 * The remote page's pad (RELAY step 78b1): the keys a phone sends to the TV, as the TV's own remote
 * has them. Back and Play/Pause on top, the arrows around OK, the channel keys, the four colours,
 * the digits. Home is left out: on both TVs it is the system's key (it leaves Lablo), and no Intent
 * stands for it. `RemotePage.tsx` lays the pad out left to right in both languages, as the remote.
 */
import type { RelayKey } from '@lablo/protocol/relay-frames';
import type { MessageKey } from '../phone/catalog';

export const PAD_TOP = ['BACK', 'PLAY_PAUSE'] as const satisfies readonly RelayKey[];
/** The arrows and OK, placed in a 3 by 3 grid by their names. */
export const PAD_ARROWS = ['UP', 'LEFT', 'OK', 'RIGHT', 'DOWN'] as const satisfies readonly RelayKey[];
/** CH − on the left, CH + on the right. */
export const PAD_CHANNELS = ['CH_DOWN', 'CH_UP'] as const satisfies readonly RelayKey[];
/** The colour keys in the remote's order. */
export const PAD_COLOURS = ['RED', 'GREEN', 'YELLOW', 'BLUE'] as const satisfies readonly RelayKey[];
/** 1 to 9 in three rows, then 0 under 8, as on a phone's keypad and the remote. */
export const PAD_DIGITS = ['DIGIT_1', 'DIGIT_2', 'DIGIT_3', 'DIGIT_4', 'DIGIT_5', 'DIGIT_6', 'DIGIT_7', 'DIGIT_8', 'DIGIT_9', 'DIGIT_0'] as const satisfies readonly RelayKey[];

type Named = (typeof PAD_TOP)[number] | (typeof PAD_ARROWS)[number] | (typeof PAD_CHANNELS)[number] | (typeof PAD_COLOURS)[number];
export type PadKey = Named | (typeof PAD_DIGITS)[number];

/** Each key but the digits: its name in the page's language (`aria-label`). */
export const PAD_LABELS: Readonly<Record<Named, MessageKey>> = {
  BACK: 'remote.key.BACK',
  PLAY_PAUSE: 'remote.key.PLAY_PAUSE',
  UP: 'remote.key.UP',
  LEFT: 'remote.key.LEFT',
  OK: 'remote.key.OK',
  RIGHT: 'remote.key.RIGHT',
  DOWN: 'remote.key.DOWN',
  CH_DOWN: 'remote.key.CH_DOWN',
  CH_UP: 'remote.key.CH_UP',
  RED: 'remote.key.RED',
  GREEN: 'remote.key.GREEN',
  YELLOW: 'remote.key.YELLOW',
  BLUE: 'remote.key.BLUE',
};

/** A digit key's face: its digit (`DIGIT_7` → `7`). */
export function padDigit(key: (typeof PAD_DIGITS)[number]): string {
  return key.slice(6);
}
