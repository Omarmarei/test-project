/**
 * The remote page's seat keys (RELAY step 77d2, ADR-017's "Seats"): a seat belongs to the first key
 * that takes it, for the room's life, so the phone keeps its key per room in `localStorage`: a
 * reload or a rescan on the same phone gets its seat back, and another phone gets `taken`.
 *
 * One entry, `lablo.remote.seats`: a map of room id to `{seat, until}`, kept a room's whole life
 * (`RELAY_ROOM_TTL_MS`) from the key's first use, expired entries pruned at each read, at most
 * `SEATS_MAX` rooms (the oldest go). Entries that don't read are dropped. A page whose storage is
 * missing or refuses keeps its keys in memory for its own life (a reload then reads `taken`).
 */
import { RELAY_ROOM_TTL_MS, relayId } from '@lablo/protocol/relay';
import { newPhoneSeatKey } from './phone-relay';

export const SEATS_KEY = 'lablo.remote.seats';
/** The most rooms kept. */
export const SEATS_MAX = 16;

/** What the seats use of `localStorage`. */
export interface SeatStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Entry {
  readonly seat: string;
  readonly until: number;
}

export interface SeatsOptions {
  readonly now?: () => number;
  readonly newSeat?: () => string;
}

/** The entries that read, from the stored text. */
function parse(text: string | null): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '{}');
  } catch {
    return entries;
  }
  // An array's keys are no room ids; a string's or a number's entries read as nothing.
  if (typeof stored !== 'object' || stored === null) return entries;
  for (const [room, value] of Object.entries(stored as Record<string, unknown>)) {
    const entry = value as Partial<Entry> | null;
    if (!relayId.safeParse(room).success || entry === null) continue;
    // Number.isFinite takes numbers only: a time held as text, or one JSON read as Infinity, doesn't read.
    if (!relayId.safeParse(entry.seat).success || !Number.isFinite(entry.until)) continue;
    entries.set(room, { seat: entry.seat!, until: entry.until! });
  }
  return entries;
}

export class Seats {
  private storage: SeatStorage | null;
  private memory = new Map<string, Entry>();
  private readonly now: () => number;
  private readonly newSeat: () => string;

  constructor(storage: SeatStorage | null, options: SeatsOptions = {}) {
    this.storage = storage;
    this.now = options.now ?? Date.now;
    this.newSeat = options.newSeat ?? (() => newPhoneSeatKey());
  }

  /** This room's seat key: the one kept, or a new one, kept from now on. */
  seatFor(room: string): string {
    const now = this.now();
    const entries = this.read(now);
    const kept = entries.get(room);
    if (kept !== undefined) {
      this.write(entries);
      return kept.seat;
    }
    const seat = this.newSeat();
    entries.set(room, { seat, until: now + RELAY_ROOM_TTL_MS });
    // The oldest go past SEATS_MAX (Map keeps the order of first use; sort by end to be sure).
    const oldestFirst = [...entries.entries()].sort((a, b) => a[1].until - b[1].until);
    for (const [old] of oldestFirst.slice(0, Math.max(0, entries.size - SEATS_MAX))) entries.delete(old);
    this.write(entries);
    return seat;
  }

  /** Forgets this room's seat key. */
  drop(room: string): void {
    const entries = this.read(this.now());
    if (entries.delete(room)) this.write(entries);
  }

  /** The entries still in their room's life. */
  private read(now: number): Map<string, Entry> {
    let entries = this.memory;
    if (this.storage !== null) {
      try {
        entries = parse(this.storage.getItem(SEATS_KEY));
      } catch {
        this.storage = null;
      }
    }
    const live = new Map<string, Entry>();
    for (const [room, entry] of entries) if (entry.until > now) live.set(room, entry);
    return live;
  }

  private write(entries: Map<string, Entry>): void {
    this.memory = entries;
    if (this.storage === null) return;
    const stored: Record<string, Entry> = {};
    for (const [room, entry] of entries) stored[room] = entry;
    try {
      this.storage.setItem(SEATS_KEY, JSON.stringify(stored));
    } catch {
      this.storage = null;
    }
  }
}
