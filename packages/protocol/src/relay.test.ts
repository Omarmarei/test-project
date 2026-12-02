import { describe, expect, it } from 'vitest';
import * as index from './index';
import {
  RELAY_CLOSE,
  RELAY_FRAME_MAX_BYTES,
  RELAY_FRAME_MIN_BYTES,
  RELAY_PING,
  RELAY_PING_MS,
  RELAY_PONG,
  RELAY_PONG_TIMEOUT_MS,
  RELAY_ROOM_IDLE_MS,
  RELAY_ROOM_TTL_MS,
  RELAY_SEATS,
  relayId,
  relayNoticeSchema,
  relayOpenResponseSchema,
} from './relay';

describe('the relay (step 77a)', () => {
  it('pins its seats, times and frame sizes by value', () => {
    expect(RELAY_SEATS).toEqual(['tv', 'phone']);
    expect(RELAY_ROOM_TTL_MS).toBe(12 * 60 * 60 * 1000);
    expect(RELAY_ROOM_IDLE_MS).toBe(10 * 60 * 1000);
    // A secretbox frame's nonce and tag: nothing shorter can be sealed.
    expect(RELAY_FRAME_MIN_BYTES).toBe(40);
    expect(RELAY_FRAME_MAX_BYTES).toBe(65536);
  });

  it("pins the heartbeat by value (steps 77e and 78b2): the text frames, a ping every 30 s, a pong's 10 s", () => {
    expect([RELAY_PING, RELAY_PONG]).toEqual(['ping', 'pong']);
    expect(RELAY_PING_MS).toBe(30 * 1000);
    expect(RELAY_PONG_TIMEOUT_MS).toBe(10 * 1000);
  });

  it('pins its close codes: ours in 4000-4999, the standard ones for data it refuses', () => {
    expect(RELAY_CLOSE).toEqual({ ended: 4000, replaced: 4001, tooFast: 4008, badRequest: 4400, noRoom: 4404, seatTaken: 4409, tooMany: 4429, unsupported: 1003, tooBig: 1009 });
    expect(new Set(Object.values(RELAY_CLOSE)).size).toBe(Object.keys(RELAY_CLOSE).length);
  });

  it('takes a room id and a seat key as 16 bytes of base64url only', () => {
    expect(relayId.safeParse('kkkkkkkkkkkkkkkkkkkkkg').success).toBe(true);
    expect(relayId.safeParse('kkkkkkkkkkkkkkkkkkkkkk').success).toBe(false); // unused bits set
    expect(relayId.safeParse('kkkkkkkkkkkkkkkkkkkkk').success).toBe(false);
    expect(relayId.safeParse('kkkkkkkkkkkkkkkkkkkkkg=').success).toBe(false);
  });

  it('reads the open answer and the notice, and nothing else as a notice', () => {
    expect(relayOpenResponseSchema.parse({ room: 'kkkkkkkkkkkkkkkkkkkkkg', exp: 5 })).toEqual({ room: 'kkkkkkkkkkkkkkkkkkkkkg', exp: 5 });
    expect(relayNoticeSchema.safeParse({ t: 'state', peer: true, exp: 5 }).success).toBe(true);
    expect(relayNoticeSchema.safeParse({ t: 'state', peer: true }).success).toBe(false);
    expect(relayNoticeSchema.safeParse({ t: 'state', exp: 5 }).success).toBe(false);
    expect(relayNoticeSchema.safeParse('state').success).toBe(false);
  });

  it("is in protocol's index too", () => {
    expect(index.RELAY_CLOSE).toBe(RELAY_CLOSE);
    expect(index.relayNoticeSchema).toBe(relayNoticeSchema);
    expect(index.RELAY_SEATS).toBe(RELAY_SEATS);
  });
});
