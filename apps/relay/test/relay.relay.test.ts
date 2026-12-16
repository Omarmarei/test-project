/**
 * The relay in workerd (ADR-017, RELAY step 77a): `wrangler dev` (global-setup.relay.ts) with real
 * WebSockets from Node, so the Durable Object's hibernation API, its alarm, the close codes of a
 * refused upgrade and the rate-limit binding are the runtime's own. The room's logic in detail is
 * in src/room.test.ts. Opens stay under the open limit (10 a minute) until the last test: this
 * file's 6 after the TV client's 2, the companion worker's 1 and the phone client's 1
 * (test/*.relay.test.ts, which vitest.relay.config.ts runs first).
 *
 * Local workerd finishes closing a socket that the room closed outside that socket's own event (a
 * replacement, the room's end) only when the room next hibernates, after about 10 s of quiet:
 * Node's client gets the close frame at once (CLOSING) but its close event that much later. So
 * those tests wait for CLOSING (ADR-017's consequences). A socket that has sent the heartbeat's
 * ping gets its close event at once (step 77e's test, which opens from an address of its own).
 */
import { randomBytes } from 'node:crypto';
import { connect, type Socket } from 'node:net';
import { relayDoorName, toBase64Url } from '@lablo/crypto';
import type { RelaySeat } from '@lablo/protocol/relay';
import { RELAY_CLOSE, RELAY_PING, RELAY_PONG, relayDoorNoticeSchema, relayNoticeSchema, relayOpenResponseSchema } from '@lablo/protocol/relay';
import { describe, expect, inject, it } from 'vitest';
import { TEST_IDLE_MS, TEST_ROOM_CAP, TEST_TTL_MS } from './global-setup.relay';

const base = inject('relayUrl');
/** The relay whose addresses have a short day (step 98d3). */
const dayBase = inject('relayDayUrl');

function newId(): string {
  return randomBytes(16).toString('base64url');
}

function bytes(length: number): Uint8Array {
  return new Uint8Array(randomBytes(length));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

/** Opens a room; from this machine's own address (its 10 opens a minute) unless `address` is given. */
async function openRoom(address?: string, at = base): Promise<{ room: string; exp: number }> {
  const response = await fetch(`${at}/v1/rooms`, { method: 'POST', headers: address === undefined ? {} : { 'cf-connecting-ip': address } });
  expect(response.status).toBe(201);
  return relayOpenResponseSchema.parse(await response.json());
}

class Client {
  readonly ws: WebSocket;
  readonly notices: unknown[] = [];
  readonly frames: Uint8Array[] = [];
  pongs = 0;
  closed: { code: number; reason: string } | null = null;

  /** `address` plays another client's `cf-connecting-ip` (local workerd keys the limits on it). */
  constructor(path: string, address?: string, at = base) {
    this.ws = new WebSocket(`${at.replace(/^http/, 'ws')}${path}`, { headers: address === undefined ? {} : { 'cf-connecting-ip': address } });
    this.ws.binaryType = 'arraybuffer';
    this.ws.onmessage = (event: MessageEvent) => {
      if (event.data === RELAY_PONG) this.pongs++;
      else if (typeof event.data === 'string') this.notices.push(JSON.parse(event.data) as unknown);
      else this.frames.push(new Uint8Array(event.data as ArrayBuffer));
    };
    this.ws.onclose = (event: { code: number; reason: string }) => {
      this.closed = { code: event.code, reason: event.reason };
    };
  }

  /** Waits for the notice count to reach `count`; returns the latest. */
  async notice(count: number): Promise<unknown> {
    await until(`notice ${count}`, () => this.notices.length >= count || this.closed !== null);
    expect(this.notices.length, JSON.stringify(this.closed)).toBeGreaterThanOrEqual(count);
    return this.notices[count - 1];
  }

  async closedWith(timeoutMs = 15000): Promise<number> {
    await until('the close', () => this.closed !== null, timeoutMs);
    return this.closed!.code;
  }

  /** The relay's close frame has come (the close event may come later: see the top). */
  async closing(): Promise<void> {
    await until('the close frame', () => this.ws.readyState >= WebSocket.CLOSING, 3000);
  }

  async leave(): Promise<void> {
    this.ws.close(1000, 'bye');
    await this.closedWith();
  }
}

/** A WebSocket client by hand: it hears the relay's close and leaves it unanswered, its connection open. */
class RudeClient {
  private readonly socket: Socket;
  private received = Buffer.alloc(0);
  /** The code of the close frame it got. */
  code: number | null = null;
  /** The connection itself has ended. */
  cut = false;

  constructor(path: string, address: string, at = base) {
    const { host, hostname, port } = new URL(at);
    this.socket = connect(Number(port), hostname, () => {
      this.socket.write(
        [`GET ${path} HTTP/1.1`, `Host: ${host}`, 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Version: 13', `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`, `cf-connecting-ip: ${address}`, '', ''].join('\r\n'),
      );
    });
    this.socket.on('data', (chunk: Buffer) => this.read(chunk));
    this.socket.on('error', () => (this.cut = true));
    this.socket.on('close', () => (this.cut = true));
  }

  /** One masked frame: 40 bytes of binary, or a text. */
  send(text?: string): void {
    if (this.cut) return;
    const payload = text === undefined ? Buffer.alloc(40) : Buffer.from(text);
    // Masked with zeros, so the bytes stay as they are.
    this.socket.write(Buffer.concat([Buffer.from([text === undefined ? 0x82 : 0x81, 0x80 | payload.length, 0, 0, 0, 0]), payload]));
  }

  leave(): void {
    this.socket.destroy();
  }

  /** Finds the close frame: the answer's headers end at a blank line, then come short frames. */
  private read(chunk: Buffer): void {
    this.received = Buffer.concat([this.received, chunk]);
    let at = this.received.indexOf('\r\n\r\n');
    if (at === -1) return;
    at += 4;
    while (at + 2 <= this.received.length) {
      const length = this.received[at + 1]! & 0x7f;
      if (at + 2 + length > this.received.length) return;
      if ((this.received[at]! & 0x0f) === 8) this.code = this.received.readUInt16BE(at + 2);
      at += 2 + length;
    }
  }
}

function join(room: string, seat: RelaySeat, key: string, address?: string, at = base): Client {
  return new Client(`/v1/rooms/${room}/${seat}?key=${key}`, address, at);
}

describe('the relay under wrangler dev', () => {
  it('answers its health check', async () => {
    expect((await fetch(`${base}/v1/health`)).status).toBe(200);
  });

  it('answers 426 to a join without the upgrade, and 404 elsewhere', async () => {
    expect((await fetch(`${base}/v1/rooms/${newId()}/tv?key=${newId()}`)).status).toBe(426);
    expect((await fetch(`${base}/v1/rooms/${newId()}`)).status).toBe(404);
    expect((await fetch(`${base}/open`, { method: 'POST' })).status).toBe(404);
  });

  // It opens the room whose end is at the test's time too (the phone client's file took the first test's open, step 77d1).
  it("opens a room that ends at the test's time, seats a TV and a phone, tells each, and carries binary frames both ways byte for byte", async () => {
    const before = Date.now();
    const { room, exp } = await openRoom();
    expect(exp).toBeGreaterThanOrEqual(before + TEST_TTL_MS - 1000);
    expect(exp).toBeLessThanOrEqual(Date.now() + TEST_TTL_MS + 1000);
    const tv = join(room, 'tv', newId());
    expect(await tv.notice(1)).toEqual({ t: 'state', peer: false, exp });
    const phone = join(room, 'phone', newId());
    expect(await phone.notice(1)).toEqual({ t: 'state', peer: true, exp });
    expect(await tv.notice(2)).toEqual({ t: 'state', peer: true, exp });
    for (const notice of [...tv.notices, ...phone.notices]) expect(relayNoticeSchema.safeParse(notice).success).toBe(true);

    const down = bytes(48);
    const up = bytes(65536);
    tv.ws.send(down);
    phone.ws.send(up);
    await until('both frames', () => phone.frames.length === 1 && tv.frames.length === 1);
    expect(phone.frames[0]).toEqual(down);
    expect(tv.frames[0]).toEqual(up);

    await phone.leave();
    expect(await tv.notice(3)).toEqual({ t: 'state', peer: false, exp });
    await tv.leave();
  });

  it('closes a sender of text (1003), of a short frame (1003), of an oversized one (1009) and of a burst (4008)', async () => {
    const { room } = await openRoom();
    const key = newId();
    const phone = join(room, 'phone', newId());
    await phone.notice(1);

    const text = join(room, 'tv', key);
    await text.notice(1);
    text.ws.send('hello');
    expect(await text.closedWith()).toBe(RELAY_CLOSE.unsupported);
    await until('the TV leaving', () => phone.notices.length === 3);
    expect(phone.notices[2]).toMatchObject({ peer: false });

    const short = join(room, 'tv', key);
    await short.notice(1);
    short.ws.send(bytes(39));
    expect(await short.closedWith()).toBe(RELAY_CLOSE.unsupported);

    const big = join(room, 'tv', key);
    await big.notice(1);
    big.ws.send(bytes(65537));
    expect(await big.closedWith()).toBe(RELAY_CLOSE.tooBig);

    const burst = join(room, 'tv', key);
    await burst.notice(1);
    for (let i = 0; i < 130; i++) burst.ws.send(bytes(40));
    expect(await burst.closedWith()).toBe(RELAY_CLOSE.tooFast);
    await until('the burst forwarded', () => phone.frames.length >= 100);
    expect(phone.frames.length).toBeLessThan(130);
    expect(phone.frames.every((f) => f.length === 40)).toBe(true);
    await phone.leave();
  });

  it('refuses a room it never opened (4404), a malformed join (4400), and another key on a held seat (4409)', async () => {
    expect(await join(newId(), 'tv', newId()).closedWith()).toBe(RELAY_CLOSE.noRoom);
    const { room } = await openRoom();
    expect(await new Client(`/v1/rooms/${room}/admin?key=${newId()}`).closedWith()).toBe(RELAY_CLOSE.badRequest);
    expect(await new Client(`/v1/rooms/${room}/tv`).closedWith()).toBe(RELAY_CLOSE.badRequest);

    const key = newId();
    const tv = join(room, 'tv', key);
    await tv.notice(1);
    expect(await join(room, 'tv', newId()).closedWith()).toBe(RELAY_CLOSE.seatTaken);
    expect(tv.closed).toBeNull();

    // The same key comes back: the old socket is closed, and frames go to the new one.
    const phone = join(room, 'phone', newId());
    await tv.notice(2);
    const again = join(room, 'tv', key);
    await again.notice(1);
    await tv.closing();
    const frame = bytes(40);
    phone.ws.send(frame);
    await until('the frame', () => again.frames.length === 1);
    expect(again.frames[0]).toEqual(frame);
    expect(tv.frames).toEqual([]);
    await phone.leave();
    await again.leave();
  });

  // Step 77e: its room and sockets come from an address of their own (TEST-NET-1), so it takes none
  // of this machine's 10 opens a minute.
  it('answers the heartbeat itself: a ping gets a pong, reaches nobody, costs no frame, and makes a later close prompt', async () => {
    const address = '192.0.2.77';
    const { room, exp } = await openRoom(address);
    const key = newId();
    const tv = join(room, 'tv', key, address);
    await tv.notice(1);
    const phone = join(room, 'phone', newId(), address);
    await phone.notice(1);
    await tv.notice(2);

    // More pings than a socket's frame burst: none reaches the room's buckets.
    for (let i = 0; i < 150; i++) tv.ws.send(RELAY_PING);
    phone.ws.send(RELAY_PING);
    await until('the pongs', () => tv.pongs === 150 && phone.pongs === 1);
    const frame = bytes(40);
    tv.ws.send(frame);
    await until('the frame', () => phone.frames.length === 1);
    expect(phone.frames[0]).toEqual(frame);
    expect([tv.notices.length, phone.notices.length, tv.frames.length, tv.closed, phone.closed]).toEqual([2, 1, 0, null, null]);

    // A replaced socket that has pinged gets its close event at once, not at the next hibernation.
    const replacedAt = Date.now();
    const again = join(room, 'tv', key, address);
    await again.notice(1);
    expect(await tv.closedWith()).toBe(RELAY_CLOSE.replaced);
    expect(Date.now() - replacedAt).toBeLessThan(3000);

    // At the room's end too.
    again.ws.send(RELAY_PING);
    await until('the pong', () => again.pongs === 1);
    await sleep(Math.max(0, exp - Date.now()));
    expect(await again.closedWith(4000)).toBe(RELAY_CLOSE.ended);
    expect(await phone.closedWith(4000)).toBe(RELAY_CLOSE.ended);
    expect(Date.now() - exp).toBeLessThan(3000);
  }, 30000);

  it('ends a room nobody joined, and one everybody left, after the idle time', async () => {
    const unjoined = await openRoom();
    const left = await openRoom();
    const tv = join(left.room, 'tv', newId());
    await tv.notice(1);
    await tv.leave();
    await sleep(TEST_IDLE_MS + 1500);
    expect(await join(unjoined.room, 'tv', newId()).closedWith()).toBe(RELAY_CLOSE.noRoom);
    expect(await join(left.room, 'tv', newId()).closedWith()).toBe(RELAY_CLOSE.noRoom);
  });

  it('ends a room at its time with the TV still in it (4000)', async () => {
    const { room, exp } = await openRoom();
    const tv = join(room, 'tv', newId());
    await tv.notice(1);
    await sleep(Math.max(0, exp - Date.now()));
    await tv.closing();
    expect(await join(room, 'tv', newId()).closedWith()).toBe(RELAY_CLOSE.noRoom);
    // The close event comes once the ended room hibernates (see the top).
    expect(await tv.closedWith(30000)).toBe(RELAY_CLOSE.ended);
  }, 60000);

  it('holds an address to its cap of live rooms, leaves another address alone, and frees a place when a room ends (step 78y3)', async () => {
    // Addresses of its own: none of 127.0.0.1's opens (8 of this address's 10).
    const capped = '192.0.2.78';
    const firstClaim = Date.now();
    const rooms: string[] = [];
    for (let i = 0; i < TEST_ROOM_CAP; i++) rooms.push((await openRoom(capped)).room);
    const refused = await fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': capped } });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('60');
    expect(refused.headers.get('access-control-allow-origin')).toBe('*');
    await openRoom('192.0.2.79');

    // One room joined and left, the rest never joined: each ends after the idle time and tells its
    // address. The address opens again well before any place's own end (the sweep's earliest).
    const tv = join(rooms[0]!, 'tv', newId(), capped);
    await tv.notice(1);
    await tv.leave();
    await sleep(TEST_IDLE_MS + 1500);
    expect(await join(rooms[0]!, 'tv', newId(), capped).closedWith()).toBe(RELAY_CLOSE.noRoom);
    await openRoom(capped);
    expect(Date.now() - firstClaim).toBeLessThan(TEST_TTL_MS);
  });

  it("ends an address's room once its day's use is reached, opens it no other, and leaves another address alone (step 98d3)", async () => {
    const AT = '192.0.2.120';
    const { room } = await openRoom(AT, dayBase);
    const phone = join(room, 'phone', newId(), AT, dayBase);
    await phone.notice(1);
    // The TV's seat, taken again and again with its one key: each join is counted.
    const key = newId();
    let joins = 0;
    while (phone.ws.readyState === WebSocket.OPEN && joins < 40) {
      const tv = join(room, 'tv', key, AT, dayBase);
      joins++;
      await until('the seat or a close', () => tv.notices.length > 0 || tv.ws.readyState >= WebSocket.CLOSING);
    }
    await phone.closing();
    // 100 units, 4 a join: the phone's and 24 of the TV's, and one or two more before the phone hears of it.
    expect(joins).toBeGreaterThanOrEqual(24);
    expect(joins).toBeLessThan(28);
    expect(await join(room, 'tv', key, AT, dayBase).closedWith()).toBe(RELAY_CLOSE.noRoom);
    const refused = await fetch(`${dayBase}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': AT } });
    expect([refused.status, refused.headers.get('retry-after')]).toEqual([429, '60']);
    await openRoom('192.0.2.121', dayBase);
  });

  it("cuts off a client that goes on sending after the room's close, and ends its room: at its hundredth frame, or its first once the room has slept (step 98d4)", async () => {
    const AT = '192.0.2.122';
    for (const slept of [false, true]) {
      const { room } = await openRoom(AT, dayBase);
      const tv = join(room, 'tv', newId(), AT, dayBase);
      await tv.notice(1);
      const phone = new RudeClient(`/v1/rooms/${room}/phone?key=${newId()}`, AT, dayBase);
      await tv.notice(2);
      phone.send('hello');
      await until('the close', () => phone.code !== null);
      expect(phone.code).toBe(RELAY_CLOSE.unsupported);
      if (slept) await sleep(13_000);
      else for (let i = 0; i < 99; i++) phone.send();
      await sleep(500);
      // The room is still there, and the close alone left the connection open.
      expect([phone.cut, tv.ws.readyState]).toEqual([false, WebSocket.OPEN]);
      phone.send();
      await until('the cut', () => phone.cut);
      await tv.closing();
      expect(tv.frames).toEqual([]);
      expect(await join(room, 'tv', newId(), AT, dayBase).closedWith()).toBe(RELAY_CLOSE.noRoom);
    }
  });

  it("starts a room's object again 5 s after its end when its time counted, which cuts what stayed open, and leaves the others asleep (step 98d4)", async () => {
    const AT = '192.0.2.124';
    /** A room whose phone never answers the close; its TV sends it `frames` of 64 KiB. */
    async function ending(frames: number): Promise<{ exp: number; tv: Client; phone: RudeClient }> {
      const { room, exp } = await openRoom(AT);
      const tv = join(room, 'tv', newId(), AT);
      await tv.notice(1);
      const phone = new RudeClient(`/v1/rooms/${room}/phone?key=${newId()}`, AT);
      await tv.notice(2);
      for (let i = 0; i < frames; i++) tv.ws.send(bytes(65536));
      return { exp, tv, phone };
    }
    const [counted, quiet] = await Promise.all([ending(4), ending(3)]);
    await sleep(Math.max(0, counted.exp + 3000 - Date.now()));
    await Promise.all([counted.tv.closing(), quiet.tv.closing()]);
    expect([counted.phone.cut, quiet.phone.cut]).toEqual([false, false]);
    await until('the cut', () => counted.phone.cut);
    await sleep(1000);
    expect(quiet.phone.cut).toBe(false);
    quiet.phone.leave();
  }, 60000);

  it('closes a refused join with its code, and hears nothing sent after it: the relay goes on (step 98d4)', async () => {
    const AT = '192.0.2.123';
    const stranger = new RudeClient(`/v1/rooms/${newId()}/tv?key=${newId()}`, AT);
    await until('the close', () => stranger.code !== null);
    expect(stranger.code).toBe(RELAY_CLOSE.noRoom);
    for (let i = 0; i < 200; i++) stranger.send();
    await sleep(500);
    expect(stranger.cut).toBe(false);
    stranger.leave();
    expect((await fetch(`${base}/v1/health`)).status).toBe(200);
  });

  describe("a TV's door (step 79b1)", () => {
    // Addresses of their own: the TV's (its door and its join) and the helper phone's (its open, join and knocks).
    const TV_AT = '192.0.2.97';
    const PHONE_AT = '192.0.2.98';

    function door(): { name: string; key: string } {
      const key = bytes(16);
      return { name: toBase64Url(relayDoorName(key)), key: toBase64Url(key) };
    }

    function sit(d: { name: string; key: string }, key = d.key): Client {
      return new Client(`/v1/doors/${d.name}?key=${key}`, TV_AT);
    }

    function knock(name: string, body: string, address = PHONE_AT): Promise<Response> {
      return fetch(`${base}/v1/doors/${name}/knock`, { method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'cf-connecting-ip': address } });
    }

    /** `times` knocks of `address`, each with a room of its own: their statuses. */
    async function knocks(name: string, times: number, address = PHONE_AT): Promise<number[]> {
      const statuses: number[] = [];
      for (let i = 0; i < times; i++) statuses.push((await knock(name, JSON.stringify({ room: newId() }), address)).status);
      return statuses;
    }

    it("seats the door's owner, passes a helper's knock, and the TV joins the helper's room: a frame crosses both ways", async () => {
      const d = door();
      const tv = sit(d);
      expect(await tv.notice(1)).toEqual({ t: 'door' });
      // The helper's phone: its own room, its phone seat, then the knock.
      const { room, exp } = await openRoom(PHONE_AT);
      const phone = join(room, 'phone', newId(), PHONE_AT);
      expect(await phone.notice(1)).toEqual({ t: 'state', peer: false, exp });
      const knocked = await knock(d.name, JSON.stringify({ room }));
      expect([knocked.status, knocked.headers.get('access-control-allow-origin')]).toEqual([202, '*']);
      const notice = await tv.notice(2);
      expect(notice).toEqual({ t: 'knock', room });
      expect(relayDoorNoticeSchema.safeParse(notice).success).toBe(true);
      const tvSeat = join(room, 'tv', newId(), TV_AT);
      expect(await tvSeat.notice(1)).toEqual({ t: 'state', peer: true, exp });
      const there = bytes(48);
      phone.ws.send(there);
      await until('the frame at the TV', () => tvSeat.frames.length === 1);
      expect(tvSeat.frames[0]).toEqual(there);
      const back = bytes(40);
      tvSeat.ws.send(back);
      await until('the frame at the phone', () => phone.frames.length === 1);
      expect(phone.frames[0]).toEqual(back);
      // The door answers the heartbeat as a room does, and stays.
      tv.ws.send(RELAY_PING);
      await until('the pong', () => tv.pongs === 1);
      expect(tv.closed).toBeNull();
      for (const client of [tvSeat, phone, tv]) await client.leave();
    });

    it('answers 404 with no TV at the door, closes a sit with a key not its own with 4400, and answers 400 to a knock that does not read', async () => {
      const d = door();
      const room = newId();
      expect((await knock(d.name, JSON.stringify({ room }))).status).toBe(404);
      expect(await sit(d, newId()).closedWith()).toBe(RELAY_CLOSE.badRequest);
      expect((await knock(d.name, JSON.stringify({ room }))).status).toBe(404);
      expect((await knock(d.name, 'room')).status).toBe(400);
      expect((await knock(`${d.name}x`, JSON.stringify({ room }))).status).toBe(400);
      expect((await fetch(`${base}/v1/doors/${d.name}?key=${d.key}`)).status).toBe(426);
    });

    it("replaces the TV's socket when it sits again, passes knocks to the new one, answers 429 past the knocker's bucket, and closes a socket that sends text with 1003", async () => {
      const d = door();
      const first = sit(d);
      await first.notice(1);
      const second = sit(d);
      expect(await second.notice(1)).toEqual({ t: 'door' });
      await first.closing();
      expect(await knocks(d.name, 6)).toEqual([202, 202, 202, 202, 202, 429]);
      await until('five knocks', () => second.notices.length === 6);
      expect(first.notices).toEqual([{ t: 'door' }]);
      expect(first.closed?.code ?? RELAY_CLOSE.replaced).toBe(RELAY_CLOSE.replaced);
      second.ws.send('hello');
      expect(await second.closedWith()).toBe(RELAY_CLOSE.unsupported);
      expect((await knock(d.name, JSON.stringify({ room: newId() }))).status).toBe(404);
    });

    it("holds each knocker to its own knocks, for longer than the door takes to hibernate, with as many knockers as it tells apart (step 98d3)", async () => {
      const d = door();
      const tv = sit(d);
      await tv.notice(1);
      const at = (n: number): string => `192.0.2.${130 + n}`;
      expect(await knocks(d.name, 6, at(0))).toEqual([202, 202, 202, 202, 202, 429]);
      const started = Date.now();
      for (let n = 1; n < 16; n++) expect(await knocks(d.name, 1, at(n)), at(n)).toEqual([202]);
      // Quiet past the 10 s after which workerd puts the door to sleep, under the 20 s a knock takes to come back.
      await sleep(12_000);
      const again = await knocks(d.name, 1, at(0));
      expect(Date.now() - started).toBeLessThan(19_000);
      expect(again).toEqual([429]);
      expect(await knocks(d.name, 1, at(1))).toEqual([202]);
      expect(tv.closed).toBeNull();
      await tv.leave();
    });
  });

  // Last: it uses up this address's opens for the minute.
  it('answers 429 over 10 opens a minute from one address', async () => {
    const statuses: number[] = [];
    let retryAfter: string | null = null;
    for (let i = 0; i < 25; i++) {
      const response = await fetch(`${base}/v1/rooms`, { method: 'POST' });
      statuses.push(response.status);
      if (response.status === 429) retryAfter = response.headers.get('retry-after');
    }
    expect(statuses.every((s) => s === 201 || s === 429)).toBe(true);
    expect(statuses.filter((s) => s === 201).length).toBeLessThanOrEqual(20);
    expect(statuses).toContain(429);
    expect(retryAfter).toBe('60');
  });
});
