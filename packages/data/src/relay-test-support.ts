// The relay client's fakes (imported by *.test.ts only; never by package code): timers the test
// drives, and a socket the test plays the relay's side of (a room's seat or a door, step 79b2b).
import { RELAY_PING, RELAY_PONG } from '@lablo/protocol/relay';
import type { RelaySocket, RelayTimers } from './relay-service';

/** The room's end in `FakeSocket.notice`'s default. */
export const FAKE_ROOM_EXP = 1_800_000_000_000;

export class FakeTimers implements RelayTimers {
  private time = 1_000_000;
  private seq = 0;
  private due: { id: number; at: number; run: () => void }[] = [];
  now = (): number => this.time;
  set = (run: () => void, ms: number): number => {
    const id = ++this.seq;
    this.due.push({ id, at: this.time + ms, run });
    return id;
  };
  clear = (handle: unknown): void => {
    this.due = this.due.filter((d) => d.id !== handle);
  };
  /** How long until each timer set now runs. */
  waits(): number[] {
    return this.due.map((d) => d.at - this.time).sort((a, b) => a - b);
  }
  /** Moves the clock without running any timer (a worker that slept); the next `advance` runs the overdue ones then. */
  jump(ms: number): void {
    this.time += ms;
  }
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      this.due.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.due[0];
      if (next === undefined || next.at > end) break;
      this.due.shift();
      this.time = Math.max(this.time, next.at);
      next.run();
    }
    this.time = end;
  }
}

export class FakeSocket implements RelaySocket {
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: Uint8Array[] = [];
  /** The text frames sent (the heartbeat's pings), apart from `sent`. */
  readonly texts: string[] = [];
  readonly closes: (number | undefined)[] = [];
  /** `autoPong`: the relay's runtime answers each ping at once (step 78b2); without it the test answers with `pong()`. */
  constructor(
    readonly url: string,
    public autoPong = true,
  ) {}
  send(data: Uint8Array | string): void {
    if (typeof data === 'string') {
      this.texts.push(data);
      if (this.autoPong && data === RELAY_PING) this.pong();
      return;
    }
    this.sent.push(new Uint8Array(data));
  }
  close(code?: number): void {
    this.closes.push(code);
  }
  /** The relay's side. */
  open(): void {
    this.onopen?.({});
  }
  notice(peer: boolean, exp = FAKE_ROOM_EXP): void {
    this.onmessage?.({ data: JSON.stringify({ t: 'state', peer, exp }) });
  }
  /** A door's notice that the TV sits there (step 79b2b). */
  seated(): void {
    this.onmessage?.({ data: JSON.stringify({ t: 'door' }) });
  }
  /** A door's knock with a helper's room (step 79b2b). */
  knock(room: string): void {
    this.onmessage?.({ data: JSON.stringify({ t: 'knock', room }) });
  }
  frame(bytes: Uint8Array): void {
    this.onmessage?.({ data: bytes.slice().buffer });
  }
  pong(): void {
    this.onmessage?.({ data: RELAY_PONG });
  }
  drop(code: number): void {
    this.onclose?.({ code });
  }
  get detached(): boolean {
    return this.onopen === null && this.onmessage === null && this.onclose === null && this.onerror === null;
  }
}
