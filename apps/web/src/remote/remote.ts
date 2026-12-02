/**
 * The remote page's controller (RELAY step 77d2): the link's fragment (or, with none, the typed
 * code's field: step 78a2a, `code-entry.ts`), the room's seat key, and the phone's client
 * (`PhoneRelay`, step 77d1) joined over the page's socket. The client's events reach the page as
 * `state.ts`'s; the seat key is dropped at the ends that leave it useless (the room's time, a room
 * gone, a seat another phone holds, a refusal). The page closes it on `pagehide` and rejoins on
 * `pageshow` from the back-forward cache. The pad's keys go through it (step 78b1), and the TV's
 * answer to each comes back as `keyAnswer`.
 */
import type { RelayKey } from '@lablo/protocol/relay-frames';
import type { PhoneEndReason, PhoneRelayEmit, PhoneSocket, PhoneTimers } from './phone-relay';
import { PhoneRelay } from './phone-relay';
import { readRemoteFragment } from './fragment';
import type { Seats } from './seats';
import type { RemoteEvent } from './state';

/** The ends after which this seat key can't be used again: the room is over, or the seat is another's. */
const DROPS_SEAT: readonly PhoneEndReason[] = ['time', 'gone', 'taken', 'refused'];

export interface RemoteDeps {
  /** The relay's http(s) origin (the build's `LABLO_RELAY_ORIGIN`). */
  readonly base: string;
  /** The page's language when it joins. */
  readonly lang: () => string;
  readonly seats: Seats;
  readonly socket: (url: string) => PhoneSocket;
  readonly dispatch: (event: RemoteEvent) => void;
  readonly timers?: PhoneTimers;
}

export interface Remote {
  /** Joins the room again with the same seat key (an end's "Use it here" or "Try again", or the page back from the cache). */
  rejoin(): void;
  /** Ends the session: a bye once the phone's hello went. */
  close(): void;
  /**
   * A pad key (step 78b1): the TV takes it (`keyAnswer` taken) or refuses it. A key with no answer
   * (`busy`, `offline`, `lost`, `timeout`, `ended`) says nothing more: the status line says the link,
   * and a key is never sent again (it could press twice).
   */
  key(key: RelayKey): void;
}

const NOTHING: Remote = { rejoin: () => undefined, close: () => undefined, key: () => undefined };

/**
 * Reads the link from `hash` and joins its room. No link at all shows the typed code's field
 * (`code`, step 78a2a); a link that doesn't work says so (`bad`). Neither opens anything.
 */
export function startRemote(hash: string, deps: RemoteDeps): Remote {
  const target = readRemoteFragment(hash);
  if (target === null) {
    deps.dispatch(hash === '' || hash === '#' ? { type: 'code' } : { type: 'bad' });
    return NOTHING;
  }
  const emit: PhoneRelayEmit = (name, value) => {
    if (name === 'link') {
      const link = value as { connected: boolean; tv: boolean };
      deps.dispatch({ type: 'link', connected: link.connected, tv: link.tv });
    } else if (name === 'hello') deps.dispatch({ type: 'hello', sas: (value as { sas: string }).sas });
    else if (name === 'taken') deps.dispatch({ type: 'taken', sas: (value as { sas: string }).sas });
    else if (name === 'ended') {
      const why = (value as { why: PhoneEndReason }).why;
      if (DROPS_SEAT.includes(why)) deps.seats.drop(target.room);
      deps.dispatch({ type: 'ended', why });
    }
    // The TV's focused field waits for the keyboard (step 78c).
  };
  const relay = new PhoneRelay({ socket: deps.socket, emit, timers: deps.timers });
  let usable = true;
  const join = (): void => {
    if (!usable) return;
    try {
      relay.join({ base: deps.base, room: target.room, key: target.key, seat: deps.seats.seatFor(target.room), lang: deps.lang() });
    } catch {
      // A key of low order, or a relay origin the build got wrong: the link can't work here, nor its seat key.
      usable = false;
      deps.seats.drop(target.room);
      deps.dispatch({ type: 'bad' });
      return;
    }
    deps.dispatch({ type: 'join' });
  };
  join();
  const key = (name: RelayKey): void => {
    void relay.request({ k: 'key', key: name }).then((outcome) => {
      if (outcome.ok && outcome.answer.k === 'ack') deps.dispatch({ type: 'keyAnswer', taken: outcome.answer.why === undefined });
    });
  };
  return { rejoin: join, close: () => relay.close(), key };
}
