/**
 * The sockets a room or a door has closed (RELAY step 98d4). A close doesn't end the connection: the
 * client's end may keep it open and go on sending, and each frame still wakes the object. So a
 * closed socket is remembered, in memory and with the socket itself, which outlives hibernation,
 * and its frames are counted: a client that was sending as the close went out has a few on their
 * way, so `LATE_FRAMES` of them, or one after the object has slept, are time to cut it off. Only
 * the object's restart (`abort`) does that.
 */
import type { RoomSocket } from './room';

/** The frames a closed socket may still send: a socket's whole burst (`SOCKET_FRAMES`). */
export const LATE_FRAMES = 100;

/** What a closed socket keeps through hibernation, in place of what it kept before. */
interface Closed {
  readonly closed: true;
}

export class ClosedSockets<S extends RoomSocket> {
  /** Each one this start of the object closed, with the frames it sent since. */
  private readonly late = new WeakMap<S, number>();

  add(ws: S): void {
    this.late.set(ws, 0);
    const kept: Closed = { closed: true };
    try {
      ws.serializeAttachment(kept);
    } catch {
      // The connection has gone: nothing more comes from it.
    }
  }

  has(ws: S): boolean {
    return this.late.has(ws) || (ws.deserializeAttachment() as Partial<Closed> | null)?.closed === true;
  }

  /** A frame from `ws`, which `has` knows: true when it is time to cut it off. */
  heard(ws: S): boolean {
    const frames = (this.late.get(ws) ?? LATE_FRAMES - 1) + 1;
    this.late.set(ws, frames);
    return frames >= LATE_FRAMES;
  }
}
