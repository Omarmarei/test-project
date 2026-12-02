import { RELAY_ROOM_TTL_MS } from '@lablo/protocol/relay';
import { describe, expect, it } from 'vitest';
import type { SeatStorage } from '../src/remote/seats';
import { SEATS_KEY, SEATS_MAX, Seats } from '../src/remote/seats';

/**
 * The remote page's seat keys (RELAY step 77d2): one per room in the phone's `localStorage`, so a
 * reload or a rescan gets its seat back, kept for a room's life, and never more than a few.
 */

const room = (i: number): string => `R${String(i).padStart(20, '0')}A`;
const ROOM = room(1);

class FakeStorage implements SeatStorage {
  readonly items = new Map<string, string>();
  failGet = false;
  failSet = false;
  getItem(key: string): string | null {
    if (this.failGet) throw new Error('SecurityError');
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw new Error('QuotaExceededError');
    this.items.set(key, value);
  }
  stored(): Record<string, { seat: string; until: number }> {
    return JSON.parse(this.items.get(SEATS_KEY) ?? '{}') as Record<string, { seat: string; until: number }>;
  }
}

function setup(storage: SeatStorage | null = new FakeStorage()) {
  let time = 1_000_000;
  let made = 0;
  const seats = new Seats(storage, {
    now: () => time,
    newSeat: () => {
      made += 1;
      return `S${String(made).padStart(20, '0')}A`;
    },
  });
  return { seats, advance: (ms: number) => (time += ms), now: () => time, made: () => made };
}

describe('the seat keys', () => {
  it('pins the storage key, the room count and the time a seat key is kept', () => {
    expect(SEATS_KEY).toBe('lablo.remote.seats');
    expect(SEATS_MAX).toBe(16);
  });

  it('makes one per room and keeps it in storage for a room’s life', () => {
    const storage = new FakeStorage();
    const { seats, now } = setup(storage);
    const seat = seats.seatFor(ROOM);
    expect(seat).toBe(`S${'1'.padStart(20, '0')}A`);
    expect(storage.stored()).toEqual({ [ROOM]: { seat, until: now() + RELAY_ROOM_TTL_MS } });
    // The same again, and another for another room.
    expect(seats.seatFor(ROOM)).toBe(seat);
    expect(seats.seatFor(room(2))).not.toBe(seat);
  });

  it('gives a reloaded page (a new Seats on the same storage) its seat back', () => {
    const storage = new FakeStorage();
    const first = setup(storage).seats.seatFor(ROOM);
    const again = setup(storage);
    expect(again.seats.seatFor(ROOM)).toBe(first);
    expect(again.made()).toBe(0);
  });

  it('makes a new one once the room’s life is over, and prunes the old ones as it reads', () => {
    const storage = new FakeStorage();
    const { seats, advance } = setup(storage);
    const first = seats.seatFor(ROOM);
    seats.seatFor(room(2));
    advance(RELAY_ROOM_TTL_MS - 1);
    expect(seats.seatFor(ROOM)).toBe(first);
    advance(1);
    const second = seats.seatFor(ROOM);
    expect(second).not.toBe(first);
    // room 2's went with it.
    expect(Object.keys(storage.stored())).toEqual([ROOM]);
  });

  it('keeps at most SEATS_MAX rooms: the oldest go', () => {
    const storage = new FakeStorage();
    const { seats, advance } = setup(storage);
    for (let i = 1; i <= SEATS_MAX + 2; i++) {
      seats.seatFor(room(i));
      advance(1000);
    }
    expect(Object.keys(storage.stored()).sort()).toEqual(Array.from({ length: SEATS_MAX }, (_, i) => room(i + 3)).sort());
  });

  it('drops a room’s seat key', () => {
    const storage = new FakeStorage();
    const { seats } = setup(storage);
    const first = seats.seatFor(ROOM);
    seats.seatFor(room(2));
    seats.drop(ROOM);
    expect(Object.keys(storage.stored())).toEqual([room(2)]);
    expect(seats.seatFor(ROOM)).not.toBe(first);
    // Dropping a room it doesn't hold changes nothing.
    const before = storage.items.get(SEATS_KEY);
    seats.drop(room(3));
    expect(storage.items.get(SEATS_KEY)).toBe(before);
  });

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['null', 'null'],
    ['a string', '"x"'],
  ])('starts again from storage that holds %s', (_, junk) => {
    const storage = new FakeStorage();
    storage.items.set(SEATS_KEY, junk);
    const { seats, now } = setup(storage);
    const seat = seats.seatFor(ROOM);
    expect(storage.stored()).toEqual({ [ROOM]: { seat, until: now() + RELAY_ROOM_TTL_MS } });
  });

  it('drops the entries that don’t read and keeps the rest', () => {
    const storage = new FakeStorage();
    const { now } = setup(storage);
    const good = { seat: 'G'.repeat(21) + 'A', until: now() + 5000 };
    storage.items.set(
      SEATS_KEY,
      JSON.stringify({
        [room(1)]: good,
        [room(2)]: { seat: 'short', until: now() + 5000 },
        [room(3)]: { seat: 'G'.repeat(21) + 'A', until: 'later' },
        [room(4)]: { seat: 'G'.repeat(21) + 'A' },
        [room(5)]: 'G'.repeat(21) + 'A',
        [room(6)]: null,
        // A time that is text, even one that reads as a number, and one JSON reads as Infinity.
        [room(7)]: { seat: 'G'.repeat(21) + 'A', until: String(now() + 5000) },
        [room(8)]: { seat: 'G'.repeat(21) + 'A', until: 'INFINITY' },
        'not a room': good,
      }).replace('"INFINITY"', '1e400'),
    );
    const { seats } = setup(storage);
    expect(seats.seatFor(room(1))).toBe(good.seat);
    expect(storage.stored()).toEqual({ [room(1)]: good });
  });

  it('works in memory when the page has no storage, or it refuses', () => {
    for (const storage of [null, Object.assign(new FakeStorage(), { failGet: true }), Object.assign(new FakeStorage(), { failSet: true })]) {
      const { seats } = setup(storage);
      const seat = seats.seatFor(ROOM);
      expect(seats.seatFor(ROOM)).toBe(seat);
      seats.drop(ROOM);
      expect(seats.seatFor(ROOM)).not.toBe(seat);
    }
  });

  it('keeps what it had when storage starts refusing', () => {
    const storage = new FakeStorage();
    const { seats } = setup(storage);
    const seat = seats.seatFor(ROOM);
    storage.failGet = true;
    expect(seats.seatFor(ROOM)).toBe(seat);
  });

  it('makes a real seat key by default: 16 random bytes, base64url', () => {
    const storage = new FakeStorage();
    const seats = new Seats(storage);
    const seat = seats.seatFor(ROOM);
    expect(seat).toMatch(/^[A-Za-z0-9_-]{21}[AQgw]$/);
    expect(new Seats(storage).seatFor(room(2))).not.toBe(seat);
    expect(storage.stored()[ROOM]!.until).toBeGreaterThan(Date.now() + RELAY_ROOM_TTL_MS - 60000);
  });
});
