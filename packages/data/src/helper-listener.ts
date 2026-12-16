/**
 * The TV's helper listener (ADR-017 "How a helper reaches the TV", RELAY step 79b2b): while Lablo
 * is open and the TV trusts a helper phone, it sits at the TV's door and joins the room of each
 * helper that knocks. It runs in the relay worker's bundle (`relay.worker.ts` serves
 * `helperListenerHandlers` beside `relayHandlers`) as an instance of its own that main starts for
 * as long as Lablo is open with a helper (step 79b3), apart from the remote's worker for each
 * opening. Main and the worker trade plain objects.
 *
 * - `listen(base, lang)`: reads the helpers record (no phone: `none`; unread: `failed`) and sits at
 *   the door with a `RelayService` (`sit`): the door key from the record's secret
 *   (`relayDoorKey`), the client's retry table, connect limit and heartbeat. A second `listen`
 *   starts over.
 * - **A knock** joins that room's `tv` seat with a `RelayService` of its own (`join`): T is the
 *   TV's helper key pair, with a new seat key. At most `RELAY_HELPER_SESSIONS_MAX` rooms at once; a
 *   knock past that, or for a room joined already, is ignored (the phone sees no TV come). A room
 *   with no helper taken in it for `RELAY_HELPER_HELLO_MS` is left and its place freed (step 98d3).
 * - **A helper's hello** is taken at once when its proof checks and its key is on a fresh read of
 *   the record (`helper`, with the phone's id and name); otherwise it is refused and its room left.
 *   A check under way when `helpersChanged` comes reads the record again. A taken helper's requests
 *   reach main (`helperRequest`), which answers each once (`answer`); its `trust` is refused. Its
 *   session ends with the phone's bye, a new open in its room, the room's end or a removal
 *   (`helperLeft`); the room is left after a bye, a refusal or a removal.
 * - `helpersChanged()`: main's word that the record changed. Read again, a session whose phone is
 *   gone gets a `bye` and its room is left; with no phone left the door closes too (false). An
 *   unread record changes nothing.
 * - **The door's end:** a 4001 (another socket sat at this door: two TVs with one record) or a
 *   4400 (our bug) stops listening: `stopped`, with every helper's room left.
 * - `stop()`: a `bye` to every helper, every socket closed. Says nothing.
 *
 * Events never hold a key: numbers, ids, names and bodies. Plain ES2017 with arrays.
 */
import type { BoxKeyPair } from '@lablo/crypto';
import { fromBase64Url, relayDoorKey } from '@lablo/crypto';
import type { HelperRecord } from './helper-record';
import { HELPERS_KEY, readHelpers } from './helper-record';
import { getValue } from './idb';
import type { RelayAnswer, RelayEndReason, RelayEvents, RelayHelperPhone, RelayRequest, RelayServiceOptions } from './relay-service';
import { REAL_RELAY_TIMERS, RelayService, checkRelayBase, checkRelayLang } from './relay-service';
import { STORE } from './schema';

/** The most helpers' rooms the TV joins at once (omar-checklist §2's "up to 3 helpers at once"). */
export const RELAY_HELPER_SESSIONS_MAX = 3;
/** How long a knocked room may hold a place with no helper taken in it: the phone's own wait after its knock (apps/web's `PHONE_KNOCK_WAIT_MS`). */
export const RELAY_HELPER_HELLO_MS = 20000;

/** What `listen` found: sitting at the door; no phone to listen for; the record unread; stopped (or started over) meanwhile. */
export type HelperListenResult = 'listening' | 'none' | 'failed' | 'closed';

/** What the listener tells main, unasked (a type, not an interface: `RpcClient`'s events are a record). */
export type HelperListenerEvents = {
  /** A helper phone is connected: `id` numbers its session here; `phone` and `name` are the phone's on this TV. */
  helper: { readonly id: number; readonly phone: string; readonly name: string; readonly lang: string };
  /** A helper's session ended. */
  helperLeft: { readonly id: number };
  /** A request of a helper's session: `answer` it once. */
  helperRequest: { readonly id: number; readonly body: RelayRequest };
  /** The door ended (`taken`: another TV sits at it): nothing listens, every helper's room was left. */
  stopped: { readonly why: RelayEndReason };
};

export type HelperListenerEmit = <K extends keyof HelperListenerEvents>(name: K, value: HelperListenerEvents[K]) => void;

/** The relay client's options with the listener's events; `openDb` reads the record (without it `listen` fails). */
export type HelperListenerOptions = Omit<RelayServiceOptions, 'emit'> & { readonly emit: HelperListenerEmit };

/** One helper's room. */
interface Slot {
  readonly room: string;
  service: RelayService | null;
  /** The listener's number for the session taken in it, or 0. */
  id: number;
  /** That session's phone id on this TV, or null. */
  phone: string | null;
  /** The timer that leaves the room, while no helper is taken in it. */
  wait: unknown;
}

function keysOf(record: HelperRecord): BoxKeyPair {
  return { publicKey: fromBase64Url(record.tv.pk)!, secretKey: fromBase64Url(record.tv.sk)! };
}

export class HelperListener {
  private door: RelayService | null = null;
  private base = '';
  private lang = '';
  /** The TV's helper key pair, T in every helper's room. */
  private keys: BoxKeyPair | null = null;
  private slots: Slot[] = [];
  private ids = 0;
  /** Bumps with each `listen` and `stop`: a `listen` still reading sits nowhere after them. */
  private epoch = 0;
  /** Bumps with each `helpersChanged`: a check that read the record before it reads again. */
  private changes = 0;

  constructor(private readonly options: HelperListenerOptions) {}

  /** Sits at the door when the record keeps a phone, ending what listened before. Throws as `RelayService.open` does. */
  async listen(base: string, lang: string): Promise<HelperListenResult> {
    checkRelayBase(base);
    checkRelayLang(lang);
    this.stop();
    const epoch = this.epoch;
    let record: HelperRecord | null;
    try {
      record = readHelpers(await this.stored());
    } catch {
      return this.epoch === epoch ? 'failed' : 'closed';
    }
    if (this.epoch !== epoch) return 'closed';
    if (record === null || record.phones.length === 0) return 'none';
    this.base = base;
    this.lang = lang;
    this.keys = keysOf(record);
    const door = this.service((name, value) => {
      if (name === 'knock') this.knock((value as RelayEvents['knock']).room);
      else if (name === 'ended') this.ended((value as RelayEvents['ended']).why);
    });
    this.door = door;
    door.sit(base, relayDoorKey(this.keys.secretKey));
    return 'listening';
  }

  /** Answers a request of the helper's session `id` once: false when it has no such request waiting. */
  answer(id: number, body: RelayAnswer): boolean {
    const slot = this.slotOf(id);
    return slot !== null && slot.service!.answer(body);
  }

  /** The record changed: a removed phone's session ends. False when nothing listens (any more). */
  async helpersChanged(): Promise<boolean> {
    this.changes++;
    const door = this.door;
    if (door === null) return false;
    let record: HelperRecord | null;
    try {
      record = readHelpers(await this.stored());
    } catch {
      return this.door !== null;
    }
    if (this.door !== door) return this.door !== null;
    const none = record === null || record.phones.length === 0;
    const slots = this.slots.slice();
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      if (slot.phone !== null && (none || !kept(record!, slot.phone))) this.end(slot);
    }
    if (!none) return true;
    this.stop();
    return false;
  }

  /** A bye to every helper, every socket closed. Says nothing. */
  stop(): void {
    this.epoch++;
    const slots = this.slots;
    this.slots = [];
    for (let i = 0; i < slots.length; i++) {
      this.unwait(slots[i]!);
      slots[i]!.service!.close();
    }
    if (this.door !== null) this.door.close();
    this.door = null;
    this.keys = null;
  }

  /** A relay client whose events go to `on`. */
  private service(on: (name: keyof RelayEvents, value: unknown) => void): RelayService {
    return new RelayService({ ...this.options, emit: on });
  }

  private knock(room: string): void {
    if (this.slots.length >= RELAY_HELPER_SESSIONS_MAX) return;
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i]!.room === room) return;
    const slot: Slot = { room, service: null, id: 0, phone: null, wait: null };
    slot.service = this.service((name, value) => this.roomEvent(slot, name, value));
    this.slots.push(slot);
    this.await(slot);
    slot.service.join(this.base, room, this.keys!, this.lang, (key) => this.phoneOf(key));
  }

  /** Leaves `slot`'s room unless a helper is taken in it in time. */
  private await(slot: Slot): void {
    this.unwait(slot);
    slot.wait = (this.options.timers ?? REAL_RELAY_TIMERS).set(() => {
      slot.wait = null;
      this.end(slot);
    }, RELAY_HELPER_HELLO_MS);
  }

  private unwait(slot: Slot): void {
    if (slot.wait !== null) (this.options.timers ?? REAL_RELAY_TIMERS).clear(slot.wait);
    slot.wait = null;
  }

  private roomEvent(slot: Slot, name: keyof RelayEvents, value: unknown): void {
    if (name === 'helper') {
      this.unwait(slot);
      const helper = value as RelayEvents['helper'];
      slot.id = ++this.ids;
      slot.phone = helper.id;
      this.options.emit('helper', { id: slot.id, phone: helper.id, name: helper.name, lang: helper.lang });
    } else if (name === 'request') {
      this.options.emit('helperRequest', { id: slot.id, body: (value as RelayEvents['request']).body });
    } else if (name === 'left') {
      this.left(slot);
      // A new open in its room: its hello has the same time.
      this.await(slot);
    } else if (name === 'ended') {
      this.drop(slot);
    }
  }

  /** The door ended: everything closes, and main hears why. */
  private ended(why: RelayEndReason): void {
    this.stop();
    this.options.emit('stopped', { why });
  }

  /** Ends a helper's room: a bye to its taken session, `helperLeft`, its place freed. */
  private end(slot: Slot): void {
    slot.service!.close();
    this.left(slot);
    this.drop(slot);
  }

  /** The session taken in `slot` ended. */
  private left(slot: Slot): void {
    if (slot.id === 0) return;
    const id = slot.id;
    slot.id = 0;
    slot.phone = null;
    this.options.emit('helperLeft', { id });
  }

  private drop(slot: Slot): void {
    this.unwait(slot);
    const i = this.slots.indexOf(slot);
    if (i >= 0) this.slots.splice(i, 1);
  }

  private slotOf(id: number): Slot | null {
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i]!.id === id) return this.slots[i]!;
    return null;
  }

  /** The phone with this helper key on a read of the record made after the last change began (a hello's check). */
  private async phoneOf(key: string): Promise<RelayHelperPhone | null> {
    for (;;) {
      const changes = this.changes;
      const record = readHelpers(await this.stored());
      if (this.changes !== changes) continue;
      if (record === null) return null;
      for (let i = 0; i < record.phones.length; i++) {
        const phone = record.phones[i]!;
        if (phone.key === key) return { id: phone.id, name: phone.name };
      }
      return null;
    }
  }

  /** The helpers record as `kv` holds it (`undefined`: none). Rejects without a database. */
  private async stored(): Promise<unknown> {
    const open = this.options.openDb;
    if (open === undefined) throw new Error('This relay worker has no database');
    const db = await open();
    try {
      return await getValue<unknown>(db, STORE.kv, HELPERS_KEY);
    } finally {
      db.close();
    }
  }
}

/** Whether the record keeps the phone `id`. */
function kept(record: HelperRecord, id: string): boolean {
  for (let i = 0; i < record.phones.length; i++) if (record.phones[i]!.id === id) return true;
  return false;
}

/** The relay worker's listener methods (step 79b2b): one `HelperListener` for the worker's life. */
export function helperListenerHandlers(options: HelperListenerOptions) {
  const listener = new HelperListener(options);
  return {
    listen: (req: { base: string; lang: string }): Promise<HelperListenResult> => listener.listen(req.base, req.lang),
    helpersChanged: (): Promise<boolean> => listener.helpersChanged(),
    answerHelper: (req: { id: number; body: RelayAnswer }): boolean => listener.answer(req.id, req.body),
    stopListening: (): void => listener.stop(),
  };
}
