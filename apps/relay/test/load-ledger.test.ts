/**
 * The load run's oracle (RELAY step 77e): the ledger must catch every way a relay could get a frame
 * wrong, or `pnpm load:relay` would pass a broken relay.
 */
import { describe, expect, it } from 'vitest';
import { Ledger, percentile, readStamp, STAMP_BYTES, stampFrame } from './load-ledger';

const fill = (length: number): Uint8Array => new Uint8Array(length).map((_, i) => (i * 7 + 3) & 0xff);

describe('stamped frames', () => {
  it('carry the room, kind, sequence and time in their first 17 bytes, little-endian', () => {
    const frame = stampFrame({ room: 0x01020304, kind: 'page', seq: 0x0a0b0c0d, sentAt: 1234.5 }, 40, fill);
    expect(frame.length).toBe(40);
    expect([...frame.subarray(0, 9)]).toEqual([4, 3, 2, 1, 2, 0x0d, 0x0c, 0x0b, 0x0a]);
    expect(new DataView(frame.buffer).getFloat64(9, true)).toBe(1234.5);
    expect([...frame.subarray(STAMP_BYTES)]).toEqual([...fill(40 - STAMP_BYTES)]);
    expect(readStamp(frame)).toEqual({ room: 0x01020304, kind: 'page', seq: 0x0a0b0c0d, sentAt: 1234.5 });
  });

  it('read each kind back, and nothing from a short frame or an unknown kind', () => {
    for (const kind of ['key', 'ack', 'page'] as const) expect(readStamp(stampFrame({ room: 1, kind, seq: 2, sentAt: 3 }, 17, fill))?.kind).toBe(kind);
    expect(readStamp(new Uint8Array(16))).toBeNull();
    const odd = stampFrame({ room: 1, kind: 'key', seq: 2, sentAt: 3 }, 40, fill);
    odd[4] = 3;
    expect(readStamp(odd)).toBeNull();
    expect(() => stampFrame({ room: 1, kind: 'key', seq: 1, sentAt: 0 }, 16, fill)).toThrow(RangeError);
  });

  it('read a stamp inside a larger buffer', () => {
    const frame = stampFrame({ room: 9, kind: 'ack', seq: 8, sentAt: 7 }, 40, fill);
    const outer = new Uint8Array(50);
    outer.set(frame, 10);
    expect(readStamp(outer.subarray(10))).toEqual({ room: 9, kind: 'ack', seq: 8, sentAt: 7 });
  });
});

describe('the ledger', () => {
  const frame = (room: number, seq: number, sentAt = 100, size = 40): Uint8Array => stampFrame({ room, kind: 'key', seq, sentAt }, size, fill);

  it('takes frames that arrive in order, byte for byte, in their room, and times each', () => {
    const ledger = new Ledger();
    const a = frame(1, 1, 100);
    const b = frame(1, 2, 110);
    ledger.send(1, 'up', a);
    ledger.send(1, 'up', b);
    expect(ledger.sentCount()).toBe(2);
    expect(ledger.missing()).toBe(2);
    expect(ledger.receive(1, 'up', a, 103)).toMatchObject({ seq: 1 });
    expect(ledger.missing()).toBe(1);
    expect(ledger.receive(1, 'up', b, 120)).toMatchObject({ seq: 2 });
    expect(ledger.missing()).toBe(0);
    expect(ledger.latencies).toEqual([3, 10]);
    expect(ledger.problems).toEqual([]);
  });

  it('keeps each room and direction apart', () => {
    const ledger = new Ledger();
    const up = frame(1, 1);
    const down = frame(1, 1, 200);
    const other = frame(2, 1);
    ledger.send(1, 'up', up);
    ledger.send(1, 'down', down);
    ledger.send(2, 'up', other);
    expect(ledger.receive(1, 'down', down, 201)).not.toBeNull();
    expect(ledger.receive(2, 'up', other, 101)).not.toBeNull();
    expect(ledger.receive(1, 'up', up, 101)).not.toBeNull();
    expect(ledger.problems).toEqual([]);
    expect(ledger.missing()).toBe(0);
  });

  it('calls a frame from another room misrouted', () => {
    const ledger = new Ledger();
    const other = frame(2, 1);
    ledger.send(2, 'up', other);
    expect(ledger.receive(1, 'up', other, 101)).toBeNull();
    expect(ledger.problems).toEqual(['room 1 up: a frame from room 2']);
    expect(ledger.missing()).toBe(1);
    expect(ledger.latencies).toEqual([]);
  });

  it('calls a frame that went the wrong way, or came back to its sender, a problem', () => {
    const ledger = new Ledger();
    const up = frame(1, 1);
    ledger.send(1, 'up', up);
    expect(ledger.receive(1, 'down', up, 101)).toBeNull();
    expect(ledger.problems).toEqual(['room 1 down: key 1 isn\'t the next frame sent (number 1 of 0)']);
  });

  it('calls a skipped, repeated, reordered or changed frame a problem, and an unstamped one', () => {
    const ledger = new Ledger();
    const frames = [frame(1, 1), frame(1, 2), frame(1, 3)];
    for (const f of frames) ledger.send(1, 'up', f);
    expect(ledger.receive(1, 'up', frames[1]!, 101)).toBeNull();
    expect(ledger.receive(1, 'up', frames[0]!, 101)).not.toBeNull();
    expect(ledger.receive(1, 'up', frames[0]!, 101)).toBeNull();
    const changed = frames[1]!.slice();
    changed[39] = changed[39]! ^ 1;
    expect(ledger.receive(1, 'up', changed, 101)).toBeNull();
    expect(ledger.receive(1, 'up', frames[1]!.subarray(0, 39), 101)).toBeNull();
    expect(ledger.receive(1, 'up', new Uint8Array(8), 101)).toBeNull();
    expect(ledger.problems).toEqual([
      "room 1 up: key 2 isn't the next frame sent (number 1 of 3)",
      "room 1 up: key 1 isn't the next frame sent (number 2 of 3)",
      "room 1 up: key 2 isn't the next frame sent (number 2 of 3)",
      "room 1 up: key 2 isn't the next frame sent (number 2 of 3)",
      'room 1 up: an unstamped frame of 8 bytes',
    ]);
    expect(ledger.missing()).toBe(2);
    expect(ledger.latencies).toHaveLength(1);
  });
});

describe('percentile', () => {
  it('is the nearest rank', () => {
    const values = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    expect(percentile(values, 50)).toBe(5);
    expect(percentile(values, 95)).toBe(10);
    expect(percentile(values, 90)).toBe(9);
    expect(percentile(values, 100)).toBe(10);
    expect(percentile(values, 1)).toBe(1);
    expect(percentile([7], 99)).toBe(7);
    expect(percentile([], 50)).toBeNaN();
    expect(values).toEqual([5, 1, 4, 2, 3, 10, 9, 8, 7, 6]);
  });
});
