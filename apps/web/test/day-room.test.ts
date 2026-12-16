import { describe, expect, it } from 'vitest';
import { DAY_CALLERS_MAX, DAY_READ_MS, DayRoom, type Amount, type DayRoomOptions } from '../src/server/day-room';

/**
 * What a UTC day may keep (RELAY step 98d2): of one caller by this instance's count, of all callers
 * by the table's, read at most once a minute. Telemetry's use of it is in telemetry.web.test.ts.
 */
const DAY = 86_400_000;
const MIDNIGHT = Date.UTC(2026, 11, 16);
const T0 = MIDNIGHT + 9 * 3_600_000;
const LEFT = MIDNIGHT + DAY - T0;

/** A room over a made-up table: `table.held` is what a read finds, `table.reads` the days asked for. */
function roomOf(options: Partial<DayRoomOptions> = {}) {
  const clock = { now: T0 };
  const table = { held: { rows: 0, bytes: 0 } as Amount, reads: [] as string[] };
  const room = new DayRoom({
    all: { rows: 100, bytes: 10_000 },
    caller: { rows: 10, bytes: 1_000 },
    read: (since) => {
      table.reads.push(since.toISOString());
      return Promise.resolve(table.held);
    },
    now: () => clock.now,
    ...options,
  });
  return { clock, table, room };
}

describe('DayRoom', () => {
  it('has room for a caller until its rows or its bytes are used, then says how long the UTC day still lasts', async () => {
    const { clock, room } = roomOf();
    expect(await room.wait('a')).toBeNull();
    room.add('a', { rows: 9, bytes: 10 });
    expect(await room.wait('a')).toBeNull();
    room.add('a', { rows: 1, bytes: 10 });
    expect(await room.wait('a')).toBe(LEFT);
    clock.now += 5_000;
    expect(await room.wait('a')).toBe(LEFT - 5_000);
    // By its bytes alone, and each caller by its own.
    room.add('b', { rows: 1, bytes: 999 });
    expect(await room.wait('b')).toBeNull();
    room.add('b', { rows: 1, bytes: 1 });
    expect(await room.wait('b')).toBe(LEFT - 5_000);
    expect(await room.wait('c')).toBeNull();
  });

  it('has room for anyone until the table holds the day’s rows or its bytes', async () => {
    for (const held of [
      { rows: 100, bytes: 0 },
      { rows: 0, bytes: 10_000 },
    ]) {
      const { table, room } = roomOf();
      table.held = held;
      expect(await room.wait('a')).toBe(LEFT);
    }
    const { table, room } = roomOf();
    table.held = { rows: 99, bytes: 9_999 };
    expect(await room.wait('a')).toBeNull();
  });

  it('reads the table at most once a minute, from the UTC day’s start, and adds what it let in since', async () => {
    const { clock, table, room } = roomOf();
    table.held = { rows: 95, bytes: 0 };
    for (let i = 0; i < 20; i++) expect(await room.wait(`c${i}`)).toBeNull();
    room.add('a', { rows: 4, bytes: 0 });
    expect(await room.wait('b')).toBeNull();
    room.add('b', { rows: 1, bytes: 0 });
    expect(await room.wait('c')).toBe(LEFT);
    expect(table.reads).toStrictEqual(['2026-12-16T00:00:00.000Z']);
    // A minute later the table's own count takes the place of it: what was let in isn't added twice.
    table.held = { rows: 99, bytes: 0 };
    clock.now += DAY_READ_MS - 1;
    expect(await room.wait('c')).toBe(LEFT - DAY_READ_MS + 1);
    expect(table.reads).toHaveLength(1);
    clock.now += 1;
    expect(await room.wait('c')).toBeNull();
    expect(table.reads).toHaveLength(2);
  });

  it('never reads the table for a caller past its own share', async () => {
    const { clock, table, room } = roomOf();
    room.add('a', { rows: 10, bytes: 0 });
    for (let i = 0; i < 5; i++) {
      clock.now += DAY_READ_MS;
      expect(await room.wait('a')).not.toBeNull();
    }
    expect(table.reads).toStrictEqual([]);
  });

  it('starts each UTC day empty, for the caller and for all, and reads the table again', async () => {
    const { clock, table, room } = roomOf();
    table.held = { rows: 100, bytes: 0 };
    room.add('a', { rows: 10, bytes: 0 });
    expect(await room.wait('a')).toBe(LEFT);
    expect(await room.wait('b')).toBe(LEFT);
    clock.now = MIDNIGHT + DAY - 1;
    expect(await room.wait('a')).toBe(1);
    // Read in the day's last moment: the new day doesn't wait a minute for its own.
    expect(await room.wait('b')).toBe(1);
    expect(table.reads.at(-1)).toBe('2026-12-16T00:00:00.000Z');
    table.held = { rows: 0, bytes: 0 };
    clock.now = MIDNIGHT + DAY;
    expect(await room.wait('a')).toBeNull();
    expect(await room.wait('b')).toBeNull();
    expect(table.reads.at(-1)).toBe('2026-12-17T00:00:00.000Z');
  });

  it('counts a bounded number of callers: a new one past it takes the place of the one counted longest', async () => {
    expect(DAY_CALLERS_MAX).toBe(20_000);
    const { room } = roomOf({ callersMax: 2, all: { rows: 1_000, bytes: 1_000_000 } });
    const full = { rows: 10, bytes: 0 };
    room.add('a', full);
    room.add('b', full);
    // One it already counts takes no one's place.
    room.add('b', full);
    expect([await room.wait('a'), await room.wait('b')]).toStrictEqual([LEFT, LEFT]);
    room.add('c', full);
    expect([await room.wait('a'), await room.wait('b'), await room.wait('c')]).toStrictEqual([null, LEFT, LEFT]);
  });

  it('fails with the table, and lets no one in by that', async () => {
    const { room } = roomOf({ read: () => Promise.reject(new Error('no database')) });
    await expect(room.wait('a')).rejects.toThrow('no database');
    await expect(room.wait('a')).rejects.toThrow('no database');
  });
});
