/**
 * The relay under load and abuse (RELAY step 77e, docs/runbooks/relay.md "Abuse and load"):
 * `pnpm load:relay`, against a `wrangler dev` of its own (global-setup.load.ts: 12 h rooms, 5 s idle).
 *
 * Every client gives its address in `cf-connecting-ip`, which local workerd passes to the worker as
 * it came (on Cloudflare the edge sets it), so the run plays many addresses, each with its own
 * 10 opens and 60 connections a minute: households from TEST-NET-2, everyone else from TEST-NET-3
 * and 2001:db8::/32 (RFC 5737, RFC 3849).
 *
 * 1. Load: 100 rooms of 20 households, each a TV and a phone; the phone sends 10 key frames a second,
 *    the TV acks each and sends a lineup page (4 frames of 16 KiB) every 2 s, for 10 s, and both
 *    send the heartbeat's ping every 2 s. Meanwhile flooders in rooms of their own break each socket
 *    limit, and one goes on past its close until its room ends (step 98d4). Every good frame must arrive exactly once, in order, byte for byte, in its own room;
 *    every ping gets its pong; no good socket may close.
 * 2. The per-address limits and the cap of live rooms (step 78y3, lowered to 8 here) under a
 *    flood of concurrent opens, and IPv6 addresses counted by their /64.
 * 3. Every room ends after the idle time: the ones everybody left and the ones nobody joined; an
 *    address at its cap opens again once its rooms ended.
 *
 * Local numbers measure the relay on this machine's workerd, not Cloudflare's network: step 34
 * checks a deployed relay.
 */
import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { RelaySeat } from '@lablo/protocol/relay';
import { RELAY_CLOSE, RELAY_PING, RELAY_PONG, RELAY_SOCKET_BYTES, RELAY_SOCKET_FRAMES, relayOpenResponseSchema } from '@lablo/protocol/relay';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { LOAD_IDLE_MS, LOAD_ROOM_CAP } from './global-setup.load';
import type { Direction, Stamp } from './load-ledger';
import { Ledger, percentile, stampFrame } from './load-ledger';

const base = inject('relayUrl');
const wsBase = base.replace(/^http/, 'ws');

const ROOMS = 100;
/** 5 rooms each: under load:relay's cap of live rooms per address (global-setup.load.ts). */
const HOUSEHOLDS = 20;
const LOAD_MS = 10_000;
/** A phone's key presses: 10 a second. */
const KEY_EVERY_MS = 100;
const KEY_BYTES = 64;
/** A TV's lineup page: 4 frames of 16 KiB every 2 s (with the acks, 12 frames a second, under the 20). */
const PAGE_EVERY_MS = 2000;
const PAGE_FRAMES = 4;
const PAGE_BYTES = 16384;
/** Each good socket's heartbeat. */
const PING_EVERY_MS = 2000;
/** When the flooders start, into the load. */
const FLOOD_AT_MS = 3000;
/**
 * The bytes flooders' 64 KiB frames: 3 MiB, 2 MiB over the bucket, so they trip it unless the
 * room reads them over 8 s (20 frames, 256 KiB over, let a slow room's refill hide them).
 */
const BYTES_FLOOD_FRAMES = 48;
/**
 * The slowest 1 % of key round trips (phone → TV → phone) must stay under this (ms). It catches a
 * relay that holds frames back (seconds), not tuning: five runs here gave p99s of 265 to 756 ms,
 * and CI's runners are slower.
 */
const ROUND_TRIP_P99_MS = 2500;

/** The ids of every room the run opened, which must all have ended by its last test. */
const opened: string[] = [];
/** Every socket the run made: those still open after a test are closed, so a failure can't spill into the next. */
const made: Peer[] = [];

/** A household's address (TEST-NET-2). */
const household = (n: number): string => `198.51.100.${n + 1}`;
/** Any other client's address (TEST-NET-3). */
const other = (n: number): string => `203.0.113.${n + 1}`;

const newId = (): string => randomBytes(16).toString('base64url');
const fill = (length: number): Uint8Array => new Uint8Array(randomBytes(length));
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what: string, check: () => boolean, timeoutMs = 10_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

async function openRoom(address: string): Promise<{ room: string; exp: number }> {
  const response = await fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': address } });
  expect(response.status).toBe(201);
  const room = relayOpenResponseSchema.parse(await response.json());
  opened.push(room.room);
  return room;
}

class Peer {
  readonly ws: WebSocket;
  readonly notices: unknown[] = [];
  closed: { code: number; reason: string } | null = null;
  frames = 0;
  bytes = 0;
  pongs = 0;
  onFrame: ((frame: Uint8Array) => void) | null = null;

  constructor(room: string, seat: RelaySeat, address: string, key = newId()) {
    made.push(this);
    this.ws = new WebSocket(`${wsBase}/v1/rooms/${room}/${seat}?key=${key}`, { headers: { 'cf-connecting-ip': address } });
    this.ws.binaryType = 'arraybuffer';
    this.ws.onmessage = (event: MessageEvent) => {
      if (event.data === RELAY_PONG) {
        this.pongs++;
        return;
      }
      if (typeof event.data === 'string') {
        this.notices.push(JSON.parse(event.data) as unknown);
        return;
      }
      const frame = new Uint8Array(event.data as ArrayBuffer);
      this.frames++;
      this.bytes += frame.length;
      this.onFrame?.(frame);
    };
    this.ws.onclose = (event: { code: number; reason: string }) => {
      this.closed = { code: event.code, reason: event.reason };
    };
  }

  /** Waits for the notice count to reach `count`, or a close. */
  async notice(count: number): Promise<void> {
    await until(`notice ${count}`, () => this.notices.length >= count || this.closed !== null);
    expect(this.notices.length, JSON.stringify(this.closed)).toBeGreaterThanOrEqual(count);
  }

  /** Waits for a notice or a close: what a join came to. */
  async settled(): Promise<'seated' | number> {
    await until('a notice or a close', () => this.notices.length > 0 || this.closed !== null);
    return this.closed === null ? 'seated' : this.closed.code;
  }

  async closedWith(timeoutMs = 15_000): Promise<number> {
    await until('the close', () => this.closed !== null, timeoutMs);
    return this.closed!.code;
  }

  async leave(): Promise<void> {
    if (this.closed === null) this.ws.close(1000, 'bye');
    await this.closedWith();
  }
}

function tally(values: readonly (string | number)[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[String(value)] = (counts[String(value)] ?? 0) + 1;
  return counts;
}

const ms = (value: number): string => `${value.toFixed(1)} ms`;

describe('the relay under load and abuse (wrangler dev)', () => {
  afterEach(() => {
    for (const peer of made.splice(0)) if (peer.closed === null && peer.ws.readyState <= WebSocket.OPEN) peer.ws.close(1000, 'test over');
  });

  it('carries 100 rooms at once with no frame lost, misrouted, reordered or changed, while flooders in rooms of their own are closed', async () => {
    const setupFrom = performance.now();
    const rooms = await Promise.all(Array.from({ length: ROOMS }, (_, i) => openRoom(household(i % HOUSEHOLDS))));
    const tvs = rooms.map(({ room }, i) => new Peer(room, 'tv', household(i % HOUSEHOLDS)));
    await Promise.all(tvs.map((tv) => tv.notice(1)));
    const phones = rooms.map(({ room }, i) => new Peer(room, 'phone', household(i % HOUSEHOLDS)));
    await Promise.all(phones.map((phone) => phone.notice(1)));
    await Promise.all(tvs.map((tv) => tv.notice(2)));
    const setupMs = performance.now() - setupFrom;
    rooms.forEach(({ exp }, i) => {
      expect(tvs[i]!.notices).toEqual([
        { t: 'state', peer: false, exp },
        { t: 'state', peer: true, exp },
      ]);
      expect(phones[i]!.notices).toEqual([{ t: 'state', peer: true, exp }]);
    });

    // The flooders' rooms, from one address: each socket limit broken once, by the phone.
    const abuser = other(0);
    const floodKinds = ['burst', 'burst', 'frames', 'bytes', 'bytes', 'text', 'big'] as const;
    const floods = [];
    for (const kind of floodKinds) {
      const { room } = await openRoom(abuser);
      const tv = new Peer(room, 'tv', abuser);
      await tv.notice(1);
      const phone = new Peer(room, 'phone', abuser);
      await phone.notice(1);
      floods.push({ kind, tv, phone });
    }

    const ledger = new Ledger();
    const roundTrips: number[] = [];
    let keys = 0;
    const send = (peer: Peer, room: number, direction: Direction, stamp: Stamp, size: number): void => {
      const frame = stampFrame(stamp, size, fill);
      ledger.send(room, direction, frame);
      peer.ws.send(frame);
    };
    const timers: ReturnType<typeof setTimeout>[] = [];
    let pings = 0;
    rooms.forEach((_, i) => {
      const tv = tvs[i]!;
      const phone = phones[i]!;
      const keySentAt = new Map<number, number>();
      let keySeq = 0;
      let pageSeq = 0;
      tv.onFrame = (frame) => {
        const stamp = ledger.receive(i, 'up', frame, performance.now());
        if (stamp?.kind === 'key') send(tv, i, 'down', { room: i, kind: 'ack', seq: stamp.seq, sentAt: performance.now() }, KEY_BYTES);
      };
      phone.onFrame = (frame) => {
        const now = performance.now();
        const stamp = ledger.receive(i, 'down', frame, now);
        const at = stamp?.kind === 'ack' ? keySentAt.get(stamp.seq) : undefined;
        if (at !== undefined) roundTrips.push(now - at);
      };
      // Staggered, as real households are.
      timers.push(
        setTimeout(() => {
          timers.push(
            setInterval(() => {
              const now = performance.now();
              keySeq++;
              keys++;
              keySentAt.set(keySeq, now);
              send(phone, i, 'up', { room: i, kind: 'key', seq: keySeq, sentAt: now }, KEY_BYTES);
            }, KEY_EVERY_MS),
          );
        }, i % KEY_EVERY_MS),
        setTimeout(
          () => {
            timers.push(
              setInterval(() => {
                for (let f = 0; f < PAGE_FRAMES; f++) send(tv, i, 'down', { room: i, kind: 'page', seq: ++pageSeq, sentAt: performance.now() }, PAGE_BYTES);
              }, PAGE_EVERY_MS),
            );
          },
          (i * 20) % PAGE_EVERY_MS,
        ),
        setTimeout(
          () => {
            timers.push(
              setInterval(() => {
                pings += 2;
                tv.ws.send(RELAY_PING);
                phone.ws.send(RELAY_PING);
              }, PING_EVERY_MS),
            );
          },
          (i * 17) % PING_EVERY_MS,
        ),
      );
    });

    await sleep(FLOOD_AT_MS);
    for (const { kind, phone } of floods) {
      if (kind === 'burst') for (let f = 0; f < 1.5 * RELAY_SOCKET_FRAMES.capacity; f++) phone.ws.send(fill(40));
      if (kind === 'frames') for (let f = 0; f < 3 * RELAY_SOCKET_FRAMES.capacity; f++) phone.ws.send(fill(40));
      if (kind === 'bytes') for (let f = 0; f < BYTES_FLOOD_FRAMES; f++) phone.ws.send(fill(65536));
      if (kind === 'text') phone.ws.send('hello');
      if (kind === 'big') phone.ws.send(fill(65537));
    }
    const floodCodes = await Promise.all(floods.map(({ phone }) => phone.closedWith()));
    await sleep(Math.max(0, LOAD_MS - FLOOD_AT_MS - 200));
    for (const timer of timers) clearInterval(timer);
    const pongs = (): number => [...tvs, ...phones].reduce((sum, peer) => sum + peer.pongs, 0);
    await until('every frame and pong', () => (ledger.missing() === 0 && pongs() === pings) || ledger.problems.length > 0, 15_000).catch(() => undefined);

    expect(ledger.problems.slice(0, 10)).toEqual([]);
    expect(ledger.missing()).toBe(0);
    expect([...tvs, ...phones].filter((peer) => peer.closed !== null).map((peer) => peer.closed)).toEqual([]);
    for (let i = 0; i < ROOMS; i++) {
      expect(tvs[i]!.notices).toHaveLength(2);
      expect(phones[i]!.notices).toHaveLength(1);
    }
    expect(roundTrips).toHaveLength(keys);
    expect(pongs()).toBe(pings);
    expect(pings).toBeGreaterThanOrEqual(2 * ROOMS * (LOAD_MS / PING_EVERY_MS - 1));
    expect(keys).toBeGreaterThan(ROOMS * (LOAD_MS / KEY_EVERY_MS) * 0.8);

    expect(floodCodes).toEqual(floodKinds.map((kind) => ({ burst: RELAY_CLOSE.tooFast, frames: RELAY_CLOSE.tooFast, bytes: RELAY_CLOSE.tooFast, text: RELAY_CLOSE.unsupported, big: RELAY_CLOSE.tooBig })[kind]));
    for (const { kind, tv } of floods) {
      if (kind === 'frames') {
        // Its phone went on for a hundred frames after the close: the room ended, its connections cut.
        await until('the room cut', () => tv.closed !== null);
        expect([RELAY_CLOSE.ended, 1006]).toContain(tv.closed!.code);
        continue;
      }
      // Alone, then the phone, then the phone gone.
      await tv.notice(3);
      expect(tv.notices[2]).toMatchObject({ peer: false });
      if (kind === 'burst') {
        expect(tv.frames).toBeGreaterThanOrEqual(RELAY_SOCKET_FRAMES.capacity);
        expect(tv.frames).toBeLessThan(1.5 * RELAY_SOCKET_FRAMES.capacity);
      }
      if (kind === 'bytes') {
        expect(tv.bytes).toBeGreaterThanOrEqual(RELAY_SOCKET_BYTES.capacity);
        expect(tv.bytes).toBeLessThan(BYTES_FLOOD_FRAMES * 65536);
      }
      if (kind === 'text' || kind === 'big') expect(tv.frames).toBe(0);
    }

    const oneWay = ledger.latencies;
    console.log(
      `load: ${ROOMS} rooms (${2 * ROOMS} sockets) seated in ${ms(setupMs)}; ${ledger.sentCount()} frames in ${LOAD_MS / 1000} s, ` +
        `${keys} keys, ${pings} pings; one-way p50 ${ms(percentile(oneWay, 50))}, p95 ${ms(percentile(oneWay, 95))}, p99 ${ms(percentile(oneWay, 99))}, max ${ms(percentile(oneWay, 100))}; ` +
        `key round trip p50 ${ms(percentile(roundTrips, 50))}, p95 ${ms(percentile(roundTrips, 95))}, p99 ${ms(percentile(roundTrips, 99))}, max ${ms(percentile(roundTrips, 100))}`,
    );
    expect(percentile(roundTrips, 99)).toBeLessThan(ROUND_TRIP_P99_MS);

    await Promise.all([...tvs, ...phones, ...floods.map(({ tv }) => tv)].map((peer) => peer.leave()));
  });

  it('holds the per-address limits and the cap of live rooms under concurrent requests, counting IPv6 addresses by their /64', async () => {
    // The local limiter counts by the wall clock's minute: all of this belongs in one (it takes 3 to 6 s).
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 15_000) await sleep(left + 50);
    // A flood of 30 opens at once from one address: 10 pass the open limit, and of those the
    // address's object (step 78y3) gives places to exactly its cap; the other 22 are 429.
    const answers = await Promise.all(Array.from({ length: 30 }, () => fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': other(1) } })));
    for (const answer of answers) if (answer.status === 201) opened.push(relayOpenResponseSchema.parse(await answer.json()).room);
    expect(tally(answers.map((answer) => answer.status))).toEqual({ 201: LOAD_ROOM_CAP, 429: 30 - LOAD_ROOM_CAP });
    for (const answer of answers) if (answer.status === 429) expect(answer.headers.get('retry-after')).toBe('60');

    // 75 phones at once from one address, each with its own key: 60 reach the room (one seated, 59
    // told the seat is taken), 15 are refused by the limit.
    const { room } = await openRoom(other(2));
    const tv = new Peer(room, 'tv', other(2));
    await tv.notice(1);
    const phones = Array.from({ length: 75 }, () => new Peer(room, 'phone', other(3)));
    const outcomes = await Promise.all(phones.map((phone) => phone.settled()));
    expect(tally(outcomes)).toEqual({ seated: 1, [RELAY_CLOSE.seatTaken]: 59, [RELAY_CLOSE.tooMany]: 15 });
    await Promise.all([tv, ...phones].map((peer) => peer.leave()));

    // An IPv6 client changing the last 64 bits of its address is still one address, in the cap
    // (the first refusals) and in the open limit (the last two).
    const v6 = Array.from({ length: 12 }, (_, i) => `2001:db8:77:1:${(i + 1).toString(16)}::${i + 1}`);
    const v6Statuses: number[] = [];
    for (const address of v6) {
      const answer = await fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': address } });
      v6Statuses.push(answer.status);
      if (answer.status === 201) opened.push(relayOpenResponseSchema.parse(await answer.json()).room);
    }
    expect(v6Statuses).toEqual([...Array<number>(LOAD_ROOM_CAP).fill(201), ...Array<number>(12 - LOAD_ROOM_CAP).fill(429)]);
    await openRoom('2001:db8:77:2::1');
  });

  it('ends every room after the idle time: the ones everybody left and the ones nobody joined; and an address at its cap opens again', async () => {
    for (let i = 0; i < 20; i++) await openRoom(other(4 + (i % 4)));
    // An address at its cap (step 78y3): its places come back as its rooms end, not at their 12 h.
    const capped = other(8);
    for (let i = 0; i < LOAD_ROOM_CAP; i++) await openRoom(capped);
    expect((await fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': capped } })).status).toBe(429);
    await sleep(LOAD_IDLE_MS + 2500);
    // One check per room, at most 50 from an address (its limit is 60 a minute).
    const checks = opened.map((room, i) => new Peer(room, 'tv', other(10 + Math.floor(i / 50))));
    const codes = await Promise.all(checks.map((check) => check.settled()));
    expect(opened.length).toBeGreaterThan(ROOMS + 30);
    expect(tally(codes)).toEqual({ [RELAY_CLOSE.noRoom]: opened.length });
    // Its 10th open of the minute: the open limit's last.
    expect((await fetch(`${base}/v1/rooms`, { method: 'POST', headers: { 'cf-connecting-ip': capped } })).status).toBe(201);
  });
});
