/**
 * A helper phone played in Node (RELAY steps 79b2b and 79b3a), as step 79c's page will speak: it
 * opens a room on the relay, takes its phone seat, knocks on a TV's door with the room's id, and
 * once the TV sits in the room opens a session to the TV's helper key T and says its hello with
 * the proof of its helper key. Shared by `test/helper-listener.relay.test.ts` (the listener under
 * `wrangler dev`) and `e2e/phone-remote-api.spec.ts` (the TV app's listener over the same relay):
 * no test framework here, a failed step throws.
 */
import type { BoxKeyPair, RelayPhoneSession } from '@lablo/crypto';
import { startRelaySession, toBase64Url, utf8 } from '@lablo/crypto';
import { RELAY_PONG, relayOpenResponseSchema } from '@lablo/protocol/relay';
import type { RelayTvBody } from '@lablo/protocol/relay-frames';
import { readTvBody } from '@lablo/protocol/relay-frames';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

/** A Node socket that plays `address` (local workerd keys its limits on `cf-connecting-ip`). */
export function socketAt(url: string, address: string): WebSocket {
  return new WebSocket(url, { headers: { 'cf-connecting-ip': address } } as unknown as string[]);
}

/** A trusted phone: its helper key pair for this TV and its place on the record. */
export interface Trusted {
  readonly keys: BoxKeyPair;
  readonly id: string;
  readonly name: string;
}

/** A helper phone at `address`: its room, its phone seat, its knocks, its session with the TV's helper key. */
export class HelperPhone {
  ws: WebSocket | null = null;
  room = '';
  readonly frames: Uint8Array[] = [];
  readonly notices: { peer: boolean }[] = [];
  readonly start: ReturnType<typeof startRelaySession>;
  session: RelayPhoneSession | null = null;
  /** The TV's hello, once its accept came. */
  tvHello: RelayTvBody | null = null;
  n = 0;
  private read = 0;

  /** `base`: the relay's http origin; `tvKey`: T, the TV's helper public key (from `trusted`). */
  constructor(
    readonly base: string,
    tvKey: Uint8Array,
    readonly phone: Trusted,
    readonly address: string,
  ) {
    this.start = startRelaySession(tvKey);
  }

  /** Opens a room and takes its phone seat (once). */
  async seat(): Promise<void> {
    if (this.ws !== null) return;
    const opened = await fetch(`${this.base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': this.address } });
    if (opened.status !== 201) throw new Error(`the room's open answered ${opened.status}`);
    this.room = relayOpenResponseSchema.parse(await opened.json()).room;
    const seat = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    const ws = socketAt(`${this.base.replace(/^http/, 'ws')}/v1/rooms/${this.room}/phone?key=${seat}`, this.address);
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') this.frames.push(new Uint8Array(event.data as ArrayBuffer));
      else if (event.data !== RELAY_PONG) this.notices.push(JSON.parse(event.data) as { peer: boolean });
    };
    await until('the phone seated', () => this.notices.length > 0);
  }

  /** Seated (the first time), knocks on `door` with the room's id: the knock's status (202: a TV sits there; 404: none). */
  async knock(door: string): Promise<number> {
    await this.seat();
    const knocked = await fetch(`${this.base}/v1/doors/${door}/knock`, {
      method: 'POST',
      body: JSON.stringify({ room: this.room }),
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'cf-connecting-ip': this.address },
    });
    return knocked.status;
  }

  /** Whether the TV holds its seat now (the last notice). */
  get tvThere(): boolean {
    const last = this.notices[this.notices.length - 1];
    return last !== undefined && last.peer;
  }

  /** Once the TV sits: the open, the TV's hello from its accept (`tvHello`), then the phone's hello with its proof: its number. */
  async hello(lang = 'ar', timeoutMs = 5000): Promise<number> {
    await until('the TV in the room', () => this.tvThere, timeoutMs);
    this.ws!.send(this.start.frame);
    await until('the accept', () => this.frames.length > this.read, timeoutMs);
    const accepted = this.start.accept(this.frames[this.read++]!);
    if (accepted === null) throw new Error("the TV's accept didn't open");
    this.session = accepted.session;
    this.tvHello = readTvBody(new TextDecoder().decode(accepted.body));
    const proof = this.session.helperProof(this.phone.keys.secretKey);
    return this.send({ k: 'hello', v: 1, lang, np: toBase64Url(this.session.reveal), helper: { key: toBase64Url(this.phone.keys.publicKey), proof: toBase64Url(proof) } });
  }

  send(body: Record<string, unknown>): number {
    const n = ++this.n;
    this.ws!.send(this.session!.seal(utf8(JSON.stringify({ ...body, n }))));
    return n;
  }

  bye(): void {
    this.ws!.send(this.session!.seal(utf8(JSON.stringify({ k: 'bye' }))));
  }

  /** The TV's next body (null: a frame that didn't open). */
  async next(timeoutMs = 5000): Promise<RelayTvBody | null> {
    await until('a TV frame', () => this.frames.length > this.read, timeoutMs);
    const body = this.session!.open(this.frames[this.read++]!);
    return body === null ? null : readTvBody(new TextDecoder().decode(body));
  }

  close(): void {
    this.ws?.close();
  }
}
