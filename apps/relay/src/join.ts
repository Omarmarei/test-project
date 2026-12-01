/**
 * A join's URL (ADR-017): `/v1/rooms/<room>/<seat>?key=<seat key>`, the room id and the seat key
 * 16 bytes of base64url each, the seat `tv` or `phone`. The worker reads it to find the room, and
 * the room reads it again to seat the socket.
 */
import type { RelaySeat } from '@lablo/protocol/relay';
import { RELAY_SEATS, relayId } from '@lablo/protocol/relay';

export interface Join {
  readonly room: string;
  readonly seat: RelaySeat;
  readonly key: string;
}

/** A join's path: two segments after `/v1/rooms/`, whatever they hold. */
export const JOIN_PATH = /^\/v1\/rooms\/([^/]+)\/([^/]+)$/;

/** The path the worker opens a room on, inside its Durable Object (never public). */
export const OPEN_PATH = '/open';

/** The join, or null when the room id, the seat or the seat key is malformed. */
export function readJoin(url: URL): Join | null {
  const match = JOIN_PATH.exec(url.pathname);
  if (match === null) return null;
  const room = match[1]!;
  const seat = RELAY_SEATS.find((s) => s === match[2]);
  const key = url.searchParams.get('key');
  if (seat === undefined || key === null || !relayId.safeParse(room).success || !relayId.safeParse(key).success) return null;
  return { room, seat, key };
}
