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
import { bytes16, bytes32, epochMs, MAC_BYTES, pairCode } from './wire';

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

/**
 * The clients' heartbeat (step 78b2): each socket pings as it opens, then `RELAY_PING_MS` after
 * each pong. A pong missing `RELAY_PONG_TIMEOUT_MS` after its ping means a dead link: the client
 * drops the socket and reconnects as for a drop. A pong wait whose timer ran that long past its
 * time (a phone page in the background, a throttled worker) means the client slept, not the link:
 * it pings again instead.
 */
export const RELAY_PING_MS = 30000;
export const RELAY_PONG_TIMEOUT_MS = 10000;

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

/**
 * A door (ADR-017 "The family helper", step 79b1): the socket a TV with helpers holds while Lablo
 * is open, at `GET /v1/doors/<door>?key=<door key>` (crypto's `relayDoorName` makes the name from
 * the key, and the relay checks it). A helper's phone opens a room, takes its phone seat, and
 * knocks: `POST /v1/doors/<door>/knock` with `relayKnockSchema`'s body as text (a simple request:
 * no preflight). The relay passes the room to the TV's socket, which joins its `tv` seat.
 *
 * Answers: 202 the TV's socket got it, 404 no TV at the door, 429 too many knocks (the knocker's
 * address, or the door's own), 400 malformed.
 */
export const relayKnockSchema = z.object({ room: relayId });
export type RelayKnock = z.infer<typeof relayKnockSchema>;

/** The longest knock body the relay reads, in bytes; `{"room":"<22 characters>"}` is 33. */
export const RELAY_KNOCK_MAX_BYTES = 256;

/**
 * The door's notices to the TV (text frames): `door` once it sits down (the socket is the
 * door's now), then `knock` with each helper's room.
 */
export const relayDoorNoticeSchema = z.union([z.object({ t: z.literal('door') }), z.object({ t: z.literal('knock'), room: relayId })]);
export type RelayDoorNotice = z.infer<typeof relayDoorNoticeSchema>;

/**
 * The phone remote's typed code (ADR-017 "The typed code", RELAY step 78a2a): the TV gives our
 * server (`apps/web`, not the relay) a room and a public key of that room's, and shows the short
 * code it gets back; a phone that types the code on `/r` reads the room and the key and joins as
 * a QR's phone would. The server keeps the code's hash, the room and the key for the code's life.
 * The TV asks its user before it lets in a phone that came this way (the six digits, step 78a2b).
 */
/** How long a typed code works; the TV asks for a new one before then (step 78a2b). */
export const REMOTE_CODE_TTL_MS = 600000;

/** `POST /v1/remote`: the room and the TV's key for the typed code's path (step 78a2b's T2). */
export const remoteCodeRequestSchema = z.object({ room: relayId, tvPk: bytes32 });
export type RemoteCodeRequest = z.infer<typeof remoteCodeRequestSchema>;

/** `POST /v1/remote`'s answer: the code to show, and when it ends (on the server's clock). */
export const remoteCodeResponseSchema = z.object({ code: pairCode, exp: epochMs });
export type RemoteCodeResponse = z.infer<typeof remoteCodeResponseSchema>;

/** `GET /v1/remote/:code`'s answer: what the QR's link would carry, and when the code ends. */
export const remoteTargetResponseSchema = z.object({ room: relayId, tvPk: bytes32, exp: epochMs });
export type RemoteTargetResponse = z.infer<typeof remoteTargetResponseSchema>;
