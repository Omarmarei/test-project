/**
 * The load run's bookkeeping (RELAY step 77e, `pnpm load:relay`): stamped frames, a ledger of what
 * each seat of each room must receive, and latency percentiles.
 *
 * A stamp is the frame's first 17 bytes: the room's index (uint32), the kind (a byte), a sequence
 * number (uint32) and the sender's `performance.now()` (float64), little-endian; random bytes fill
 * the rest. The sender and the receiver are the same process, so a frame's one-way time is the
 * receiver's clock minus the stamp's. The relay never reads a frame: the stamp is the test's own.
 */

export const STAMP_BYTES = 17;

export const FRAME_KINDS = ['key', 'ack', 'page'] as const;
export type FrameKind = (typeof FRAME_KINDS)[number];

export interface Stamp {
  readonly room: number;
  readonly kind: FrameKind;
  readonly seq: number;
  readonly sentAt: number;
}

/** A frame's direction: `up` from the phone to the TV, `down` from the TV to the phone. */
export type Direction = 'up' | 'down';

/** A frame of `size` bytes (the relay's floor is 40) carrying `stamp`, the rest from `fill`. */
export function stampFrame(stamp: Stamp, size: number, fill: (length: number) => Uint8Array): Uint8Array {
  if (size < STAMP_BYTES) throw new RangeError(`a stamped frame needs ${STAMP_BYTES} bytes`);
  const frame = new Uint8Array(size);
  frame.set(fill(size - STAMP_BYTES), STAMP_BYTES);
  const view = new DataView(frame.buffer);
  view.setUint32(0, stamp.room, true);
  view.setUint8(4, FRAME_KINDS.indexOf(stamp.kind));
  view.setUint32(5, stamp.seq, true);
  view.setFloat64(9, stamp.sentAt, true);
  return frame;
}

/** The frame's stamp, or null when it is too short or names no kind. */
export function readStamp(frame: Uint8Array): Stamp | null {
  if (frame.length < STAMP_BYTES) return null;
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const kind = FRAME_KINDS[view.getUint8(4)];
  if (kind === undefined) return null;
  return { room: view.getUint32(0, true), kind, seq: view.getUint32(5, true), sentAt: view.getFloat64(9, true) };
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * What was sent, room by room and direction by direction, and what arrived. A frame arrives right
 * when it is the next one its room's sender sent that way, byte for byte, at a socket of that room;
 * anything else is a problem: from another room (misrouted), unstamped, or not the next one (lost,
 * reordered or changed).
 */
export class Ledger {
  private readonly sent = new Map<string, Uint8Array[]>();
  private readonly next = new Map<string, number>();
  readonly problems: string[] = [];
  /** One-way times of the frames that arrived right (ms). */
  readonly latencies: number[] = [];

  /** `frame` was sent in `room`, going `direction`. */
  send(room: number, direction: Direction, frame: Uint8Array): void {
    const key = `${room} ${direction}`;
    const list = this.sent.get(key);
    if (list === undefined) this.sent.set(key, [frame]);
    else list.push(frame);
  }

  /** `frame` arrived at the socket of `room` that `direction` leads to, at `now`; its stamp, or null. */
  receive(room: number, direction: Direction, frame: Uint8Array, now: number): Stamp | null {
    const stamp = readStamp(frame);
    if (stamp === null) {
      this.problems.push(`room ${room} ${direction}: an unstamped frame of ${frame.length} bytes`);
      return null;
    }
    if (stamp.room !== room) {
      this.problems.push(`room ${room} ${direction}: a frame from room ${stamp.room}`);
      return null;
    }
    const key = `${room} ${direction}`;
    const list = this.sent.get(key) ?? [];
    const at = this.next.get(key) ?? 0;
    const expected = list[at];
    if (expected === undefined || !same(frame, expected)) {
      this.problems.push(`room ${room} ${direction}: ${stamp.kind} ${stamp.seq} isn't the next frame sent (number ${at + 1} of ${list.length})`);
      return null;
    }
    this.next.set(key, at + 1);
    this.latencies.push(now - stamp.sentAt);
    return stamp;
  }

  /** How many frames were sent. */
  sentCount(): number {
    let count = 0;
    for (const list of this.sent.values()) count += list.length;
    return count;
  }

  /** How many sent frames haven't arrived right yet. */
  missing(): number {
    let count = 0;
    for (const [key, list] of this.sent) count += list.length - (this.next.get(key) ?? 0);
    return count;
  }
}

/** The nearest-rank `p`th percentile (0 < p ≤ 100) of `values`; NaN for none. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil((p / 100) * sorted.length) - 1]!;
}
