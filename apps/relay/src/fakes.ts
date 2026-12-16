/**
 * The Durable Object's runtime, faked for the unit tests (never imported by the worker): a socket
 * that records what it was sent and how it was closed, storage with an alarm, and a state that
 * keeps accepted sockets with their tags. Stricter than workerd where it can be: sending on a
 * socket that isn't open throws, and a closed socket stays in `getWebSockets` until the test
 * forgets it, so the room must tell open sockets from closing ones itself.
 */
import type { RoomSocket, RoomState, RoomStorage, SocketPair } from './room';

/** WebSocket's ready states. */
export const CONNECTING = 0;
export const OPEN = 1;
export const CLOSING = 2;
export const CLOSED = 3;

let nextId = 0;

export class FakeSocket implements RoomSocket {
  readonly id = ++nextId;
  readyState = CONNECTING;
  readonly sent: Array<string | ArrayBuffer> = [];
  /** Every close call, in order (the room may answer a client's close after its own). */
  readonly closes: Array<{ code: number; reason: string }> = [];
  /** What the room or the door keeps with this socket through hibernation, and how often it wrote it. */
  attachment: unknown = null;
  attached = 0;

  accept(): void {
    if (this.readyState !== CONNECTING) throw new Error(`socket ${this.id} accepted twice`);
    this.readyState = OPEN;
  }

  send(message: string | ArrayBuffer): void {
    if (this.readyState !== OPEN) throw new Error(`socket ${this.id} sent to in state ${this.readyState}`);
    this.sent.push(message);
  }

  /** As in workerd, closing a socket that's closed already doesn't throw (webSocketClose gets one CLOSED). */
  close(code: number, reason: string): void {
    this.closes.push({ code, reason });
    if (this.readyState !== CLOSED) this.readyState = CLOSING;
  }

  /** The runtime takes 2,048 bytes at most; JSON is longer than its own form for what is kept here. */
  serializeAttachment(value: unknown): void {
    if (this.readyState === CLOSED) throw new Error(`socket ${this.id}: nothing to keep it with`);
    if (JSON.stringify(value).length > 2048) throw new Error(`socket ${this.id}: the attachment is too big`);
    this.attachment = structuredClone(value);
    this.attached++;
  }

  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }

  /** The first close code the room gave this socket, or null. */
  get closedWith(): number | null {
    return this.closes[0]?.code ?? null;
  }

  /** The relay's text notices, parsed. */
  notices(): unknown[] {
    return this.sent.filter((m): m is string => typeof m === 'string').map((m) => JSON.parse(m) as unknown);
  }

  /** The binary frames it was sent. */
  frames(): Uint8Array[] {
    return this.sent.filter((m): m is ArrayBuffer => typeof m !== 'string').map((m) => new Uint8Array(m));
  }
}

export class FakeStorage implements RoomStorage {
  readonly data = new Map<string, unknown>();
  alarm: number | null = null;

  async get<T>(key: string): Promise<T | undefined> {
    const value = this.data.get(key);
    return value === undefined ? undefined : (structuredClone(value) as T);
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value));
  }

  async deleteAll(): Promise<void> {
    this.data.clear();
  }

  async setAlarm(scheduledTime: number): Promise<void> {
    this.alarm = scheduledTime;
  }

  async deleteAlarm(): Promise<void> {
    this.alarm = null;
  }
}

export class FakeState implements RoomState<FakeSocket> {
  readonly storage = new FakeStorage();
  private accepted: Array<{ ws: FakeSocket; tags: string[] }> = [];
  /** Why the object started again, each time it did. */
  readonly aborts: string[] = [];

  acceptWebSocket(ws: FakeSocket, tags: string[]): void {
    ws.accept();
    this.accepted.push({ ws, tags: [...tags] });
  }

  getWebSockets(tag?: string): FakeSocket[] {
    return this.accepted.filter((a) => tag === undefined || a.tags.indexOf(tag) !== -1).map((a) => a.ws);
  }

  getTags(ws: FakeSocket): string[] {
    const found = this.accepted.find((a) => a.ws === ws);
    if (found === undefined) throw new Error(`socket ${ws.id} was never accepted`);
    return [...found.tags];
  }

  /** As in workerd: every connection is cut, and only the storage is left. */
  abort(reason: string): void {
    this.aborts.push(reason);
    for (const { ws } of this.accepted) ws.readyState = CLOSED;
    this.accepted = [];
  }

  /** The runtime has finished closing `ws`: it leaves the room's list. */
  forget(ws: FakeSocket): void {
    this.accepted = this.accepted.filter((a) => a.ws !== ws);
  }
}

/** A socket pair whose "101" is a 200 naming the client end (Node's Response refuses 101). */
export function fakePair(made: FakeSocket[]): () => SocketPair<FakeSocket> {
  return () => {
    const server = new FakeSocket();
    made.push(server);
    return { server, answer: () => new Response(null, { status: 200, headers: { 'x-fake-socket': String(server.id) } }) };
  };
}
