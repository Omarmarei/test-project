/**
 * The real-time relay (ADR-017, RELAY step 77a): `apps/relay`, a Cloudflare Worker with a Durable
 * Object per room. A TV opens a room (`POST /v1/rooms`), then the TV and one phone each take a
 * seat over WebSocket (`/v1/rooms/<room>/<seat>?key=<seat key>`), and the relay forwards each
 * binary frame to the other seat without reading it: step 77b seals every frame on the device.
 *
 * The relay's own notices are text frames (`relayNoticeSchema`): the room's state, never a frame's
 * content. The only text a client sends is the heartbeat's `RELAY_PING` (step 77e).
 *
 * Its own entry point (`@lablo/protocol/relay`), so the TV's companion worker (step 77c) can take
 * the constants without the other schemas. The bodies inside the sealed frames (step 77b2) are
 * `@lablo/protocol/relay-frames`'.
 */
import * as z from 'zod/mini';
import { bytes16, epochMs, MAC_BYTES } from './wire';

/** The room's two seats: the TV that opened it, and one phone. */
export const RELAY_SEATS = ['tv', 'phone'] as const;
export type RelaySeat = (typeof RELAY_SEATS)[number];

/** A room ends this long after it was opened (`exp`), whoever is in it. */
export const RELAY_ROOM_TTL_MS = 43200000;
/** A room with no socket for this long ends (a room nobody connects to included). */
export const RELAY_ROOM_IDLE_MS = 600000;

/** The shortest frame the relay forwards: a 24-byte nonce and a Poly1305 tag (step 77b's seal). */
export const RELAY_FRAME_MIN_BYTES = 24 + MAC_BYTES;
/** The longest frame the relay forwards. */
export const RELAY_FRAME_MAX_BYTES = 65536;

/** A token bucket: `capacity` at once, refilled at `perSecond`. */
export interface RelayRate {
  readonly capacity: number;
  readonly perSecond: number;
}

/**
 * Each socket's buckets (step 77a): over either, the relay closes the socket (`tooFast`). The
 * TV's and the phone's clients pace their sends under them (steps 77c and 77d); step 77b2's page
 * sizes keep a lineup's pages inside the bursts.
 */
/** Frames: a burst of 100 (a lineup page's replies), then 20 a second. */
export const RELAY_SOCKET_FRAMES: RelayRate = { capacity: 100, perSecond: 20 };
/** Bytes: a burst of 1 MiB (16 frames at the 64 KiB limit), then 256 KiB a second. */
export const RELAY_SOCKET_BYTES: RelayRate = { capacity: 1048576, perSecond: 262144 };

/**
 * Why the relay closed a socket. A browser can't read a refused upgrade's status, so the relay
 * accepts every WebSocket upgrade and closes it with one of these: the 4xxx codes are ours
 * (RFC 6455 §7.4.2), 1003 and 1009 the standard ones for data it won't take.
 */
export const RELAY_CLOSE = {
  /** The room's time is up, or it was idle too long. */
  ended: 4000,
  /** The same seat key connected again: this socket is the old one. */
  replaced: 4001,
  /** Over the socket's frame or byte rate. */
  tooFast: 4008,
  /** A malformed room id, seat or seat key. */
  badRequest: 4400,
  /** The relay never opened this room, or it ended. */
  noRoom: 4404,
  /** Another seat key holds the seat. */
  seatTaken: 4409,
  /** Too many connections from this address. */
  tooMany: 4429,
  /** A text frame, or a binary frame too short to be sealed. */
  unsupported: 1003,
  /** A frame over `RELAY_FRAME_MAX_BYTES`. */
  tooBig: 1009,
} as const;

/**
 * The heartbeat (step 77e): a client may send the text frame `RELAY_PING`, and Cloudflare's runtime
 * answers `RELAY_PONG` on the room's behalf (the Durable Object's `setWebSocketAutoResponse`): the
 * room isn't woken, its time isn't billed, and the frame counts against none of its limits. Cloudflare
 * closes a WebSocket that carries nothing either way for a while, and a browser can't send protocol
 * pings, so the clients send this while connected (from step 78b). Any other text still closes the
 * socket (`unsupported`).
 */
export const RELAY_PING = 'ping';
export const RELAY_PONG = 'pong';

/** `POST /v1/rooms`'s answer: the new room's id and when it ends. */
export const relayOpenResponseSchema = z.object({ room: bytes16, exp: epochMs });
export type RelayOpenResponse = z.infer<typeof relayOpenResponseSchema>;

/**
 * The relay's notice (a text frame), sent when a socket joins and to the other seat each time a
 * socket takes it or the seat empties: whether the other seat is held now, and when the room
 * ends. A second `peer: true` means the other side connected again (its keys may be new).
 */
export const relayNoticeSchema = z.object({ t: z.literal('state'), peer: z.boolean(), exp: epochMs });
export type RelayNotice = z.infer<typeof relayNoticeSchema>;

/** A room id or a seat key: 16 random bytes, base64url. */
export const relayId = bytes16;
