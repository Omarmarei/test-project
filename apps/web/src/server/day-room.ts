/**
 * What one UTC day may keep (RELAY step 98d2): a table's rows and their bytes, of all callers and of
 * one caller. Telemetry asks it (telemetry.ts), so that the database's size has a bound whoever sends.
 *
 * - **Of all callers:** read from the table at most once every `readEveryMs`; what this instance let
 *   in since then is added to it.
 * - **Of one caller** (its `rateKey`, never an address): counted in this instance's memory.
 *
 * It is asked before a body is read and told after the rows are written, so a day passes its bound by
 * the batches under way at most.
 */

/** Rows, and the bytes of what they hold. */
export interface Amount {
  readonly rows: number;
  readonly bytes: number;
}

export interface DayRoomOptions {
  readonly all: Amount;
  readonly caller: Amount;
  /** What the table holds since `since`, the UTC day's start. */
  readonly read: (since: Date) => Promise<Amount>;
  readonly now: () => number;
  readonly readEveryMs?: number;
  readonly callersMax?: number;
}

/** How long an instance goes on with the table's count before it reads it again. */
export const DAY_READ_MS = 60_000;
/** The callers an instance counts at most: a new one past it takes the place of the one counted longest. */
export const DAY_CALLERS_MAX = 20_000;

const DAY_MS = 86_400_000;
const NONE: Amount = { rows: 0, bytes: 0 };

const sum = (a: Amount, b: Amount): Amount => ({ rows: a.rows + b.rows, bytes: a.bytes + b.bytes });
const full = (held: Amount, most: Amount): boolean => held.rows >= most.rows || held.bytes >= most.bytes;

export class DayRoom {
  readonly #options: DayRoomOptions;
  readonly #readEveryMs: number;
  readonly #callersMax: number;
  #day = -1;
  #all: Amount = NONE;
  #readAt = -Infinity;
  readonly #callers = new Map<string, Amount>();

  constructor(options: DayRoomOptions) {
    this.#options = options;
    this.#readEveryMs = options.readEveryMs ?? DAY_READ_MS;
    this.#callersMax = options.callersMax ?? DAY_CALLERS_MAX;
  }

  /** Null while the day has room for `caller`, else how long until the next day (ms). */
  async wait(caller: string): Promise<number | null> {
    const now = this.#options.now();
    this.#turn(now);
    const left = (this.#day + 1) * DAY_MS - now;
    if (full(this.#callers.get(caller) ?? NONE, this.#options.caller)) return left;
    if (now - this.#readAt >= this.#readEveryMs) {
      this.#all = await this.#options.read(new Date(this.#day * DAY_MS));
      this.#readAt = now;
    }
    return full(this.#all, this.#options.all) ? left : null;
  }

  /** Counts what `caller`'s batch wrote. */
  add(caller: string, amount: Amount): void {
    this.#turn(this.#options.now());
    this.#all = sum(this.#all, amount);
    const held = this.#callers.get(caller);
    if (held === undefined && this.#callers.size >= this.#callersMax) this.#callers.delete(this.#callers.keys().next().value!);
    this.#callers.set(caller, sum(held ?? NONE, amount));
  }

  /** A new day starts empty, and the table is read again. */
  #turn(now: number): void {
    const day = Math.floor(now / DAY_MS);
    if (day === this.#day) return;
    this.#day = day;
    this.#all = NONE;
    this.#readAt = -Infinity;
    this.#callers.clear();
  }
}
