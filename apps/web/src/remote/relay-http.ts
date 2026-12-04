/**
 * The helper's page's two requests to the relay (RELAY step 79c1, ADR-017 "The family helper"):
 * a helper's phone opens a room of its own (`POST /v1/rooms`, counted at the phone's address) and,
 * once it holds that room's phone seat, knocks on its TV's door with the room's id
 * (`POST /v1/doors/<door>/knock`). The TV's listener then takes the room's `tv` seat.
 *
 * This is the one file under `apps/web/src/remote` allowed `fetch` (eslint.config.js,
 * FETCH_ALLOWED_RULES): only the build's relay origin (`LABLO_RELAY_ORIGIN`), which `/h`'s policy
 * alone allows, and only a door's and a room's 16 bytes reach a URL. Both requests are simple (no
 * preflight), and the relay answers them with `Access-Control-Allow-Origin: *`. Its `Retry-After`
 * isn't readable across origins, so a 429 says only `limited` (the relay's minute).
 */
import { relayId, relayOpenResponseSchema } from '@lablo/protocol/relay';

/** `fetch`, narrowed to what these requests use. */
export type RelayFetcher = (url: string, init: RequestInit) => Promise<Response>;

/** A room of the phone's own, or why there is none: too many from this network, or no answer that reads. */
export type RelayRoomOpen = { readonly ok: true; readonly room: string } | { readonly ok: false; readonly why: 'limited' | 'unreachable' };

/** What a knock found: the TV's socket got it, no TV sits at the door (Lablo isn't open there), too many knocks, or no answer that reads. */
export type RelayKnock = 'knocked' | 'closed' | 'limited' | 'unreachable';

const ORIGIN = /^https?:\/\/[^/?#\s]+$/i;

/** What every request sets: nothing cached, no cookies, no redirect followed, no referrer. */
const PRIVATE: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };

const browserFetch: RelayFetcher = (url, init) => fetch(url, init);

/** Opens a room on the relay at `base` (its http(s) origin): the room's id, or why not. */
export async function openRelayRoom(base: string, fetcher: RelayFetcher = browserFetch): Promise<RelayRoomOpen> {
  if (!ORIGIN.test(base)) return { ok: false, why: 'unreachable' };
  try {
    const response = await fetcher(`${base}/v1/rooms`, { method: 'POST', ...PRIVATE });
    if (response.status === 429) return { ok: false, why: 'limited' };
    if (response.status !== 201) return { ok: false, why: 'unreachable' };
    const opened = relayOpenResponseSchema.safeParse(await response.json());
    return opened.success ? { ok: true, room: opened.data.room } : { ok: false, why: 'unreachable' };
  } catch {
    return { ok: false, why: 'unreachable' };
  }
}

/** Knocks on `door` with `room` (the phone holds its seat): what the relay answered. */
export async function knockOnDoor(base: string, door: string, room: string, fetcher: RelayFetcher = browserFetch): Promise<RelayKnock> {
  if (!ORIGIN.test(base) || !relayId.safeParse(door).success || !relayId.safeParse(room).success) return 'unreachable';
  try {
    // Text, not JSON, so the request stays simple: the relay reads the body whatever its type.
    const response = await fetcher(`${base}/v1/doors/${door}/knock`, {
      method: 'POST',
      ...PRIVATE,
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ room }),
    });
    if (response.status === 202) return 'knocked';
    if (response.status === 404) return 'closed';
    return response.status === 429 ? 'limited' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}
