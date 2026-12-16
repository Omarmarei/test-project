import { relayDoorName, toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE, relayDoorNoticeSchema } from '@lablo/protocol/relay';
import { describe, expect, it } from 'vitest';
import { CLOSING, FakeSocket, FakeState, fakePair } from './fakes';
import { LATE_FRAMES } from './closed';
import { DoorCore, doorFetch, knockRequest, readDoorSit, readKnockDoor } from './door';
import { DOOR_KNOCKERS, DOOR_KNOCKS, KNOCKER_KNOCKS } from './limits';

const T0 = 1795000000000;
const BASE = 'https://relay.example';
/** A door key and the door's name made from it. */
const KEY_BYTES = Uint8Array.from({ length: 16 }, (_, i) => i * 11 + 3);
const KEY = toBase64Url(KEY_BYTES);
const DOOR = toBase64Url(relayDoorName(KEY_BYTES));
/** Another key: a name that isn't its own. */
const OTHER_KEY = toBase64Url(new Uint8Array(16).fill(9));
const ROOM = 'rrrrrrrrrrrrrrrrrrrrrQ';
const ROOM_2 = 'qqqqqqqqqqqqqqqqqqqqqg';
/** Knockers: the keyed hash of each one's address, as the worker gives it. */
const who = (n: number): string => `${String(n).padStart(3, '0')}${'w'.repeat(40)}`;
const ME = who(0);

function sitUrl(door = DOOR, key: string | null = KEY): URL {
  return new URL(`${BASE}/v1/doors/${door}${key === null ? '' : `?key=${key}`}`);
}

class TestDoor {
  now = T0;
  readonly state = new FakeState();
  readonly core = new DoorCore(this.state, () => this.now);

  sit(): FakeSocket {
    const ws = new FakeSocket();
    this.core.sit(ws);
    return ws;
  }

  /** How many of `times` knocks of `from` the door passed on. */
  passes(from: string, times: number): number {
    let passed = 0;
    for (let i = 0; i < times; i++) if (this.core.knock(ROOM, from) === 202) passed++;
    return passed;
  }
}

describe("a door's address (step 79b1)", () => {
  it('reads a sit whose name is made from its key', () => {
    expect(readDoorSit(sitUrl())).toEqual({ door: DOOR, key: KEY });
  });

  it("refuses a key that isn't the name's, a missing or malformed key or name, and any other path", () => {
    expect(readDoorSit(sitUrl(DOOR, OTHER_KEY))).toBeNull();
    expect(readDoorSit(sitUrl(DOOR, null))).toBeNull();
    expect(readDoorSit(sitUrl(DOOR, `${KEY}A`))).toBeNull();
    expect(readDoorSit(sitUrl(`${DOOR}A`, KEY))).toBeNull();
    expect(readDoorSit(sitUrl(KEY, KEY))).toBeNull();
    expect(readDoorSit(new URL(`${BASE}/v1/doors/${DOOR}/knock?key=${KEY}`))).toBeNull();
    expect(readDoorSit(new URL(`${BASE}/v1/rooms/${DOOR}?key=${KEY}`))).toBeNull();
  });

  it("reads a knock's door by its shape only (the knocker doesn't hold the key)", () => {
    expect(readKnockDoor(new URL(`${BASE}/v1/doors/${DOOR}/knock`))).toBe(DOOR);
    expect(readKnockDoor(new URL(`${BASE}/v1/doors/${ROOM}/knock`))).toBe(ROOM);
    expect(readKnockDoor(new URL(`${BASE}/v1/doors/${DOOR}A/knock`))).toBeNull();
    expect(readKnockDoor(new URL(`${BASE}/v1/doors/${DOOR}`))).toBeNull();
    expect(readKnockDoor(new URL(`${BASE}/v1/doors/${DOOR}/knock/more`))).toBeNull();
  });

  it("pins the knock buckets by value: an address 5 at once, then one every 20 s; a door 30 at once, then one a second", () => {
    expect(KNOCKER_KNOCKS).toEqual({ capacity: 5, perSecond: 0.05 });
    expect(DOOR_KNOCKS).toEqual({ capacity: 30, perSecond: 1 });
    expect(DOOR_KNOCKERS).toBe(16);
  });
});

describe('a TV at its door (step 79b1)', () => {
  it("seats the door's owner and tells it so", () => {
    const d = new TestDoor();
    const tv = d.sit();
    expect(tv.closedWith).toBeNull();
    expect(tv.notices()).toEqual([{ t: 'door' }]);
    expect(relayDoorNoticeSchema.safeParse(tv.notices()[0]).success).toBe(true);
    expect(d.state.getWebSockets('tv')).toEqual([tv]);
  });

  it('replaces the socket before with 4001 when the owner sits again, and passes knocks to the new one only', () => {
    const d = new TestDoor();
    const first = d.sit();
    const second = d.sit();
    expect(first.closedWith).toBe(RELAY_CLOSE.replaced);
    expect(second.closedWith).toBeNull();
    expect(second.notices()).toEqual([{ t: 'door' }]);
    expect(d.core.knock(ROOM, ME)).toBe(202);
    expect(first.notices()).toEqual([{ t: 'door' }]);
    expect(second.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    // The old socket's close event comes later: it leaves the new one seated.
    d.core.closed(first);
    expect(d.core.knock(ROOM_2, ME)).toBe(202);
    expect(second.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }, { t: 'knock', room: ROOM_2 }]);
  });

  it("closes the TV's socket with 1003 for anything it sends (the heartbeat's ping never reaches the door), and is empty after", () => {
    for (const message of ['hello', new ArrayBuffer(64)]) {
      const d = new TestDoor();
      const tv = d.sit();
      d.core.message(tv, message);
      expect(tv.closedWith).toBe(RELAY_CLOSE.unsupported);
      expect(d.core.knock(ROOM, ME)).toBe(404);
      expect(tv.notices()).toEqual([{ t: 'door' }]);
    }
  });

  it('cuts off a socket it has closed that goes on sending: at its hundredth, or its first after the door slept (step 98d4)', () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.message(tv, 'hello');
    for (let i = 0; i < LATE_FRAMES - 1; i++) d.core.message(tv, new ArrayBuffer(40));
    expect([tv.closes.length, d.state.aborts]).toEqual([1, []]);
    d.core.message(tv, 'again');
    expect(d.state.aborts).toHaveLength(1);

    const slept = new TestDoor();
    const first = slept.sit();
    const second = slept.sit();
    const woken = new DoorCore(slept.state, () => slept.now);
    woken.message(first, 'hello');
    expect(slept.state.aborts).toHaveLength(1);
    expect(second.closes).toEqual([]);
  });

  it("answers a socket's close with its own (local workerd ends the connection then), and is empty after", () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.closed(tv);
    expect(tv.closes).toEqual([{ code: 1000, reason: 'closed' }]);
    expect(d.core.knock(ROOM, ME)).toBe(404);
  });

  it('stores nothing and sets no alarm', () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.knock(ROOM, ME);
    d.core.closed(tv);
    expect(d.state.storage.data.size).toBe(0);
    expect(d.state.storage.alarm).toBeNull();
  });
});

describe('a knock (step 79b1)', () => {
  it("passes the room to the TV's socket and answers 202", () => {
    const d = new TestDoor();
    const tv = d.sit();
    expect(d.core.knock(ROOM, ME)).toBe(202);
    expect(tv.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    expect(relayDoorNoticeSchema.safeParse(tv.notices()[1]).success).toBe(true);
  });

  it('answers 404 with no TV at the door, and to a TV socket that is closing', () => {
    const d = new TestDoor();
    expect(d.core.knock(ROOM, ME)).toBe(404);
    const tv = d.sit();
    tv.readyState = CLOSING;
    expect(d.core.knock(ROOM, ME)).toBe(404);
    expect(tv.notices()).toEqual([{ t: 'door' }]);
  });

  it("answers 429 past the knocker's own bucket, and passes nothing then", () => {
    const d = new TestDoor();
    const tv = d.sit();
    expect(d.passes(ME, 5)).toBe(5);
    expect(d.core.knock(ROOM_2, ME)).toBe(429);
    expect(tv.notices().filter((n) => (n as { t: string }).t === 'knock')).toHaveLength(5);
    d.now += 19_999;
    expect(d.core.knock(ROOM_2, ME)).toBe(429);
    d.now += 1;
    expect(d.core.knock(ROOM_2, ME)).toBe(202);
    expect(d.core.knock(ROOM_2, ME)).toBe(429);
    expect(tv.notices().filter((n) => (n as { t: string }).t === 'knock')).toHaveLength(6);
  });

  it("leaves every other knocker theirs when one knocks without end (step 98d3)", () => {
    const d = new TestDoor();
    d.sit();
    expect(d.passes(who(1), 200)).toBe(5);
    expect([d.passes(who(2), 5), d.passes(who(3), 5)]).toEqual([5, 5]);
  });

  it("holds all the knockers together to the door's bucket: 30, then one a second (step 98d3)", () => {
    const d = new TestDoor();
    d.sit();
    let passed = 0;
    for (let n = 0; n < 12; n++) passed += d.passes(who(n), 5);
    expect(passed).toBe(30);
    d.now += 999;
    expect(d.core.knock(ROOM, who(20))).toBe(429);
    d.now += 1;
    expect(d.core.knock(ROOM, who(21))).toBe(202);
    expect(d.core.knock(ROOM, who(22))).toBe(429);
  });

  it('tells the last 16 knockers apart, and forgets the one it heard longest ago (step 98d3)', () => {
    const d = new TestDoor();
    d.sit();
    expect(d.passes(who(0), 5)).toBe(5);
    expect(d.passes(who(1), 5)).toBe(5);
    for (let n = 2; n < DOOR_KNOCKERS; n++) d.core.knock(ROOM, who(n));
    // Heard again, so the next new one takes the place of knocker 1, not of this one.
    expect(d.core.knock(ROOM, who(0))).toBe(429);
    expect(d.core.knock(ROOM, who(99))).toBe(202);
    expect(d.core.knock(ROOM, who(0))).toBe(429);
    expect(d.core.knock(ROOM, who(1))).toBe(202);
  });

  it("goes on counting after the door hibernated, by what the TV's socket kept (step 98d3)", () => {
    const d = new TestDoor();
    d.sit();
    expect(d.passes(ME, 5)).toBe(5);
    for (let n = 1; n < 6; n++) expect(d.passes(who(n), 5)).toBe(5);
    d.now += 500;
    const woken = new DoorCore(d.state, () => d.now);
    expect(woken.knock(ROOM, ME)).toBe(429);
    expect(woken.knock(ROOM, who(9))).toBe(429);
    // And when the TV sits again at the door that woke for it.
    const again = new DoorCore(d.state, () => d.now);
    again.sit(new FakeSocket());
    const last = new DoorCore(d.state, () => d.now);
    expect(last.knock(ROOM, who(10))).toBe(429);
    d.now += 20_000;
    expect([last.knock(ROOM, ME), last.knock(ROOM, ME)]).toEqual([202, 429]);
  });

  it("keeps nothing of a knocker but a few characters of its keyed hash and its bucket", () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.knock(ROOM, ME);
    expect(tv.attachment).toEqual({ all: { level: 29, at: T0 }, from: [{ who: ME.slice(0, 8), bucket: { level: 4, at: T0 } }] });
  });

  it("spends nothing from a bucket while no TV is there, and keeps them across the TV's sockets", () => {
    const d = new TestDoor();
    for (let i = 0; i < 20; i++) expect(d.core.knock(ROOM, ME)).toBe(404);
    d.sit();
    expect(d.passes(ME, 4)).toBe(4);
    const again = d.sit();
    expect(d.core.knock(ROOM, ME)).toBe(202);
    expect(d.core.knock(ROOM, ME)).toBe(429);
    expect(again.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
  });

  it("answers 404 when the TV's socket can't take the notice (closing already)", () => {
    const d = new TestDoor();
    const tv = d.sit();
    tv.send = () => {
      throw new Error('closing');
    };
    expect(d.core.knock(ROOM, ME)).toBe(404);
  });
});

describe("the door's requests (step 79b1)", () => {
  it("answers the worker's knock with the door's status", async () => {
    const d = new TestDoor();
    const made: FakeSocket[] = [];
    expect((await doorFetch(d.core, knockRequest(ROOM, ME), fakePair(made))).status).toBe(404);
    const tv = d.sit();
    expect((await doorFetch(d.core, knockRequest(ROOM, ME), fakePair(made))).status).toBe(202);
    expect(tv.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    expect(made).toEqual([]);
  });

  it("answers 400 to a knock whose body doesn't read, and passes nothing", async () => {
    const d = new TestDoor();
    const tv = d.sit();
    for (const body of ['', 'room', JSON.stringify({ room: 'x', from: ME }), JSON.stringify({}), JSON.stringify({ room: ROOM }), JSON.stringify({ room: ROOM, from: 'x' }), JSON.stringify({ room: ROOM, from: `${ME}w` })]) {
      const response = await doorFetch(d.core, new Request('https://door/knock', { method: 'POST', body }), fakePair([]));
      expect(response.status).toBe(400);
    }
    expect(tv.notices()).toEqual([{ t: 'door' }]);
  });

  it("seats an upgrade on a new socket pair, reading the sit from the request's own address", async () => {
    const d = new TestDoor();
    const made: FakeSocket[] = [];
    const response = await doorFetch(d.core, new Request(sitUrl().href, { headers: { Upgrade: 'websocket' } }), fakePair(made));
    expect(response.headers.get('x-fake-socket')).toBe(String(made[0]!.id));
    expect(made[0]!.notices()).toEqual([{ t: 'door' }]);
    const wrong = await doorFetch(d.core, new Request(sitUrl(DOOR, OTHER_KEY).href, { headers: { Upgrade: 'websocket' } }), fakePair(made));
    // Refused with a status and no socket: the worker makes the one that carries the code (step 98d4).
    expect([wrong.status, await wrong.text()]).toEqual([400, '']);
    expect(made).toHaveLength(1);
    expect(made[0]!.closedWith).toBeNull();
  });
});
