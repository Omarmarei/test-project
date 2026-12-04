import { relayDoorName, toBase64Url } from '@lablo/crypto';
import { RELAY_CLOSE, relayDoorNoticeSchema } from '@lablo/protocol/relay';
import { describe, expect, it } from 'vitest';
import { CLOSING, FakeSocket, FakeState, fakePair } from './fakes';
import { DoorCore, doorFetch, knockRequest, readDoorSit, readKnockDoor } from './door';
import { DOOR_KNOCKS } from './limits';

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

function sitUrl(door = DOOR, key: string | null = KEY): URL {
  return new URL(`${BASE}/v1/doors/${door}${key === null ? '' : `?key=${key}`}`);
}

class TestDoor {
  now = T0;
  readonly state = new FakeState();
  readonly core = new DoorCore(this.state, () => this.now);

  sit(url: URL = sitUrl()): FakeSocket {
    const ws = new FakeSocket();
    this.core.sit(ws, readDoorSit(url));
    return ws;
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

  it("pins the door's knock bucket by value: 10 at once, then one every 5 s", () => {
    expect(DOOR_KNOCKS).toEqual({ capacity: 10, perSecond: 0.2 });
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

  it("closes a sit that doesn't read with 4400, and seats nothing", () => {
    const d = new TestDoor();
    const wrong = d.sit(sitUrl(DOOR, OTHER_KEY));
    expect(wrong.closedWith).toBe(RELAY_CLOSE.badRequest);
    expect(wrong.sent).toEqual([]);
    expect(d.state.getWebSockets()).toEqual([]);
    expect(d.core.knock(ROOM)).toBe(404);
  });

  it('replaces the socket before with 4001 when the owner sits again, and passes knocks to the new one only', () => {
    const d = new TestDoor();
    const first = d.sit();
    const second = d.sit();
    expect(first.closedWith).toBe(RELAY_CLOSE.replaced);
    expect(second.closedWith).toBeNull();
    expect(second.notices()).toEqual([{ t: 'door' }]);
    expect(d.core.knock(ROOM)).toBe(202);
    expect(first.notices()).toEqual([{ t: 'door' }]);
    expect(second.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    // The old socket's close event comes later: it leaves the new one seated.
    d.core.closed(first);
    expect(d.core.knock(ROOM_2)).toBe(202);
    expect(second.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }, { t: 'knock', room: ROOM_2 }]);
  });

  it("closes the TV's socket with 1003 for anything it sends (the heartbeat's ping never reaches the door), and is empty after", () => {
    for (const message of ['hello', new ArrayBuffer(64)]) {
      const d = new TestDoor();
      const tv = d.sit();
      d.core.message(tv, message);
      expect(tv.closedWith).toBe(RELAY_CLOSE.unsupported);
      expect(d.core.knock(ROOM)).toBe(404);
      expect(tv.notices()).toEqual([{ t: 'door' }]);
    }
  });

  it("answers a socket's close with its own (local workerd ends the connection then), and is empty after", () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.closed(tv);
    expect(tv.closes).toEqual([{ code: 1000, reason: 'closed' }]);
    expect(d.core.knock(ROOM)).toBe(404);
  });

  it('stores nothing and sets no alarm', () => {
    const d = new TestDoor();
    const tv = d.sit();
    d.core.knock(ROOM);
    d.core.closed(tv);
    expect(d.state.storage.data.size).toBe(0);
    expect(d.state.storage.alarm).toBeNull();
  });
});

describe('a knock (step 79b1)', () => {
  it("passes the room to the TV's socket and answers 202", () => {
    const d = new TestDoor();
    const tv = d.sit();
    expect(d.core.knock(ROOM)).toBe(202);
    expect(tv.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    expect(relayDoorNoticeSchema.safeParse(tv.notices()[1]).success).toBe(true);
  });

  it('answers 404 with no TV at the door, and to a TV socket that is closing', () => {
    const d = new TestDoor();
    expect(d.core.knock(ROOM)).toBe(404);
    const tv = d.sit();
    tv.readyState = CLOSING;
    expect(d.core.knock(ROOM)).toBe(404);
    expect(tv.notices()).toEqual([{ t: 'door' }]);
  });

  it("answers 429 past the door's bucket, and passes nothing then", () => {
    const d = new TestDoor();
    const tv = d.sit();
    for (let i = 0; i < 10; i++) expect(d.core.knock(ROOM)).toBe(202);
    expect(d.core.knock(ROOM_2)).toBe(429);
    expect(tv.notices().filter((n) => (n as { t: string }).t === 'knock')).toHaveLength(10);
    d.now += 4999;
    expect(d.core.knock(ROOM_2)).toBe(429);
    d.now += 1;
    expect(d.core.knock(ROOM_2)).toBe(202);
    expect(d.core.knock(ROOM_2)).toBe(429);
    expect(tv.notices().filter((n) => (n as { t: string }).t === 'knock')).toHaveLength(11);
  });

  it("spends nothing from the bucket while no TV is there, and keeps it across the TV's sockets", () => {
    const d = new TestDoor();
    for (let i = 0; i < 20; i++) expect(d.core.knock(ROOM)).toBe(404);
    d.sit();
    for (let i = 0; i < 9; i++) expect(d.core.knock(ROOM)).toBe(202);
    const again = d.sit();
    expect(d.core.knock(ROOM)).toBe(202);
    expect(d.core.knock(ROOM)).toBe(429);
    expect(again.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
  });

  it("answers 404 when the TV's socket can't take the notice (closing already)", () => {
    const d = new TestDoor();
    const tv = d.sit();
    tv.send = () => {
      throw new Error('closing');
    };
    expect(d.core.knock(ROOM)).toBe(404);
  });
});

describe("the door's requests (step 79b1)", () => {
  it("answers the worker's knock with the door's status", async () => {
    const d = new TestDoor();
    const made: FakeSocket[] = [];
    expect((await doorFetch(d.core, knockRequest(ROOM), fakePair(made))).status).toBe(404);
    const tv = d.sit();
    expect((await doorFetch(d.core, knockRequest(ROOM), fakePair(made))).status).toBe(202);
    expect(tv.notices()).toEqual([{ t: 'door' }, { t: 'knock', room: ROOM }]);
    expect(made).toEqual([]);
  });

  it("answers 400 to a knock whose body doesn't read, and passes nothing", async () => {
    const d = new TestDoor();
    const tv = d.sit();
    for (const body of ['', 'room', JSON.stringify({ room: 'x' }), JSON.stringify({})]) {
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
    expect(wrong.headers.get('x-fake-socket')).toBe(String(made[1]!.id));
    expect(made[1]!.closedWith).toBe(RELAY_CLOSE.badRequest);
    expect(made[0]!.closedWith).toBeNull();
  });
});
