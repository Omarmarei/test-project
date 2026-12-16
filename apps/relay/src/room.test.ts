import { fromBase64Url, sha256, toBase64Url } from '@lablo/crypto';
import type { RelaySeat } from '@lablo/protocol/relay';
import { RELAY_CLOSE, relayNoticeSchema } from '@lablo/protocol/relay';
import { describe, expect, it, vi } from 'vitest';
import { CLOSED, FakeSocket, FakeState, fakePair, OPEN } from './fakes';
import type { AddressClaim } from './cap';
import { LATE_FRAMES } from './closed';
import type { JoinRefusal, RoomTimes } from './room';
import { RoomCore, roomFetch, roomTimes } from './room';
import { USE_AWAKE_MS, USE_CUT, USE_CUT_MS, USE_FRAMES, USE_JOIN, USE_OUTPUT, USE_REPORT, USE_WATCH, USE_WATCH_MS } from './use';

const T0 = 1795000000000;
const MINUTE = 60000;
const TTL = 12 * 60 * MINUTE;
const IDLE = 10 * MINUTE;
const EXP = T0 + TTL;
/** Seat keys: 16 bytes of base64url each. */
const K_TV = 'tttttttttttttttttttttg';
const K_PHONE = 'pppppppppppppppppppppw';
const K_OTHER = 'oooooooooooooooooooooA';
const ROOM = 'rrrrrrrrrrrrrrrrrrrrrQ';

/** The room's place at its address (step 78y3): the address object's name and the room's ticket. */
const CLAIM: AddressClaim = { address: 'n'.repeat(43), ticket: `${'T'.repeat(21)}A` };

class TestRoom {
  now = T0;
  readonly state = new FakeState();
  readonly core: RoomCore<FakeSocket>;
  /** The sockets made for a join. */
  made = 0;
  /** Each place the room gave back, and whether its record was gone by then. */
  readonly released: Array<{ claim: AddressClaim; recordGone: boolean }> = [];
  releaseFails = false;
  /** How long the address takes to take a place back. */
  releasing: Promise<void> = Promise.resolve();
  /** The use the room told its address as it ran, then with its place (step 98d3). */
  readonly told: number[] = [];
  readonly last: number[] = [];
  /** How the address answers a room's use: the day isn't used up. */
  spend: (units: number) => Promise<boolean> = async () => true;
  private readonly times: RoomTimes | undefined;

  constructor(times?: RoomTimes) {
    this.times = times;
    this.core = this.start();
  }

  /** The object's start: its first, or its wake from hibernation with nothing in memory. */
  start(): RoomCore<FakeSocket> {
    return new RoomCore(this.state, () => this.now, this.times, {
      spend: (claim, units) => {
        expect(claim).toEqual(CLAIM);
        this.told.push(units);
        return this.spend(units);
      },
      release: async (claim, units) => {
        this.released.push({ claim, recordGone: this.state.storage.data.size === 0 });
        this.last.push(units);
        await this.releasing;
        if (this.releaseFails) throw new Error('the address object is unreachable');
      },
    });
  }

  /** A join, seated or refused, by this start of the object or another. */
  join(seat: RelaySeat, key: string, core = this.core): Promise<JoinRefusal | FakeSocket> {
    return core.connect({ room: ROOM, seat, key }, () => {
      this.made++;
      return new FakeSocket();
    });
  }

  async connect(seat: RelaySeat, key: string, core = this.core): Promise<FakeSocket> {
    const ws = await this.join(seat, key, core);
    if (typeof ws === 'number') throw new Error(`the join was refused with ${ws}`);
    return ws;
  }

  /** The client closes: the runtime answers it, calls webSocketClose, then drops the socket. */
  async leave(ws: FakeSocket): Promise<void> {
    ws.readyState = CLOSED;
    await this.core.closed(ws);
    this.state.forget(ws);
  }

  /** The runtime fires the alarm: it clears it, then calls the handler. */
  async fireAlarm(): Promise<void> {
    this.state.storage.alarm = null;
    await this.core.alarm();
  }

  stored(): string {
    return JSON.stringify([...this.state.storage.data]);
  }
}

async function opened(times?: RoomTimes): Promise<TestRoom> {
  const room = new TestRoom(times);
  await room.core.open(CLAIM);
  return room;
}

/** `length` bytes counting up from `start`. */
function frame(length: number, start = 0): ArrayBuffer {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = (start + i) & 255;
  return bytes.buffer;
}

const alone = { t: 'state', peer: false, exp: EXP };
const together = { t: 'state', peer: true, exp: EXP };

describe('opening a room', () => {
  it('opens a room that ends 12 hours on, with an alarm at its first 10 idle minutes', async () => {
    const room = new TestRoom();
    expect(await room.core.open(CLAIM)).toBe(EXP);
    expect(room.state.storage.alarm).toBe(T0 + IDLE);
  });

  it('opens a room once', async () => {
    const room = await opened();
    room.now += MINUTE;
    expect(await room.core.open(CLAIM)).toBeNull();
    const ws = await room.connect('tv', K_TV);
    expect(ws.notices()).toEqual([alone]);
  });
});

describe('taking a seat', () => {
  it('refuses a room the relay never opened, and keeps nothing', async () => {
    const room = new TestRoom();
    expect(await room.join('tv', K_TV)).toBe(404);
    expect(room.made).toBe(0);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
  });

  it('refuses a malformed join', async () => {
    const room = await opened();
    expect(await room.core.connect(null, () => new FakeSocket())).toBe(400);
    expect(room.state.getWebSockets()).toEqual([]);
  });

  it("seats the TV with a notice that it's alone, and moves the alarm to the room's end", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    expect(tv.readyState).toBe(OPEN);
    expect(room.state.getTags(tv)).toEqual(['tv']);
    expect(tv.notices()).toEqual([alone]);
    expect(room.state.storage.alarm).toBe(EXP);
  });

  it('tells both sides when the phone joins, in notices the protocol reads', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    expect(phone.notices()).toEqual([together]);
    expect(tv.notices()).toEqual([alone, together]);
    for (const notice of [...tv.notices(), ...phone.notices()]) expect(relayNoticeSchema.safeParse(notice).success).toBe(true);
  });

  it("keeps only a hash of each seat key, and the frames nowhere", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await room.connect('phone', K_PHONE);
    await room.core.message(tv, frame(64, 200));
    const stored = room.stored();
    expect(stored).not.toContain(K_TV);
    expect(stored).not.toContain(K_PHONE);
    expect(stored).toContain(toBase64Url(sha256(fromBase64Url(K_TV)!)));
    expect(stored).toContain(toBase64Url(sha256(fromBase64Url(K_PHONE)!)));
    expect(stored).not.toContain(toBase64Url(new Uint8Array(frame(64, 200))).slice(0, 20));
  });

  it('refuses another key on a held seat, even after its socket left', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    expect(await room.join('phone', K_OTHER)).toBe(409);
    expect(room.made).toBe(2);
    expect(phone.readyState).toBe(OPEN);
    expect(tv.notices()).toEqual([alone, together]);
    await room.leave(phone);
    expect(await room.join('phone', K_OTHER)).toBe(409);
    // The TV's seat is its key's too: a phone's key can't take it.
    expect(await room.join('tv', K_PHONE)).toBe(409);
  });

  it('lets the same key back in, replacing the old socket, and tells the other seat it rejoined', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    const phone2 = await room.connect('phone', K_PHONE);
    expect(phone.closedWith).toBe(RELAY_CLOSE.replaced);
    expect(phone2.readyState).toBe(OPEN);
    expect(phone2.notices()).toEqual([together]);
    expect(tv.notices()).toEqual([alone, together, together]);
    // The runtime then closes the old socket: the seat is still held, so no "left" notice.
    await room.leave(phone);
    expect(tv.notices()).toEqual([alone, together, together]);
    await room.core.message(tv, frame(40));
    expect(phone2.frames()).toHaveLength(1);
    expect(phone.frames()).toHaveLength(0);
    // A frame the old socket sent before its close went nowhere.
    await room.core.message(phone, frame(40));
    expect(tv.frames()).toEqual([]);
  });

  it("tells nobody when a replaced socket's close comes after the room woke from hibernation", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.connect('phone', K_PHONE);
    // Local workerd finishes the old socket's close only when the room next hibernates: the
    // room wakes for it with nothing in memory.
    const woken = new RoomCore(room.state, () => room.now);
    phone.readyState = CLOSED;
    await woken.closed(phone);
    expect(tv.notices()).toEqual([alone, together, together]);
    expect(room.state.storage.alarm).toBe(EXP);
  });

  it('lets the same key back in after it left', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.leave(tv);
    expect(phone.notices()).toEqual([together, alone]);
    const tv2 = await room.connect('tv', K_TV);
    expect(tv2.notices()).toEqual([together]);
    expect(phone.notices()).toEqual([together, alone, together]);
  });
});

describe('forwarding frames', () => {
  it('forwards each binary frame, byte for byte, to the other seat only', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.core.message(tv, frame(40, 1));
    await room.core.message(phone, frame(300, 9));
    expect(phone.frames()).toEqual([new Uint8Array(frame(40, 1))]);
    expect(tv.frames()).toEqual([new Uint8Array(frame(300, 9))]);
  });

  it("never reads a frame: one that spells a notice goes through as bytes", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    const spelled = new TextEncoder().encode(JSON.stringify({ t: 'state', peer: false, exp: 0, pad: 'x'.repeat(20) }));
    await room.core.message(tv, spelled.slice().buffer);
    expect(phone.frames()).toEqual([spelled]);
    expect(phone.notices()).toEqual([together]);
  });

  it('drops a frame when the other seat is empty, and keeps the sender', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await room.core.message(tv, frame(40));
    expect(tv.closes).toEqual([]);
    expect(tv.frames()).toEqual([]);
  });

  it('closes a socket that sends text, and tells the other seat at once', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.core.message(tv, 'hello');
    expect(tv.closedWith).toBe(RELAY_CLOSE.unsupported);
    expect(phone.notices()).toEqual([together, alone]);
    expect(phone.sent.filter((m) => m === 'hello')).toEqual([]);
    // When the runtime then reports the close, nobody is told twice.
    await room.leave(tv);
    expect(phone.notices()).toEqual([together, alone]);
  });

  it('takes frames from 40 bytes to 64 KiB and closes on anything outside', async () => {
    const room = await opened();
    const phone = await room.connect('phone', K_PHONE);
    let tv = await room.connect('tv', K_TV);
    await room.core.message(tv, frame(39));
    expect(tv.closedWith).toBe(RELAY_CLOSE.unsupported);
    tv = await room.connect('tv', K_TV);
    await room.core.message(tv, frame(40));
    await room.core.message(tv, frame(65536));
    expect(tv.closes).toEqual([]);
    await room.core.message(tv, frame(65537));
    expect(tv.closedWith).toBe(RELAY_CLOSE.tooBig);
    expect(phone.frames().map((f) => f.length)).toEqual([40, 65536]);
  });

  it('closes a socket over 100 frames at once, then refills it at 20 a second', async () => {
    const room = await opened();
    const phone = await room.connect('phone', K_PHONE);
    let tv = await room.connect('tv', K_TV);
    for (let i = 0; i < 100; i++) await room.core.message(tv, frame(40));
    expect(tv.closes).toEqual([]);
    await room.core.message(tv, frame(40));
    expect(tv.closedWith).toBe(RELAY_CLOSE.tooFast);
    expect(phone.frames()).toHaveLength(100);

    tv = await room.connect('tv', K_TV);
    for (let i = 0; i < 100; i++) await room.core.message(tv, frame(40));
    room.now += 1000;
    for (let i = 0; i < 20; i++) await room.core.message(tv, frame(40));
    expect(tv.closes).toEqual([]);
    await room.core.message(tv, frame(40));
    expect(tv.closedWith).toBe(RELAY_CLOSE.tooFast);
  });

  it('closes a socket over 1 MiB at once, then refills it at 256 KiB a second', async () => {
    const room = await opened();
    await room.connect('phone', K_PHONE);
    let tv = await room.connect('tv', K_TV);
    for (let i = 0; i < 16; i++) await room.core.message(tv, frame(65536));
    expect(tv.closes).toEqual([]);
    await room.core.message(tv, frame(40));
    expect(tv.closedWith).toBe(RELAY_CLOSE.tooFast);

    tv = await room.connect('tv', K_TV);
    for (let i = 0; i < 16; i++) await room.core.message(tv, frame(65536));
    room.now += 250;
    await room.core.message(tv, frame(65536));
    expect(tv.closes).toEqual([]);
    await room.core.message(tv, frame(40));
    expect(tv.closedWith).toBe(RELAY_CLOSE.tooFast);
  });

  it('counts each socket on its own', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 100; i++) {
      await room.core.message(tv, frame(40));
      await room.core.message(phone, frame(40));
    }
    expect([tv.closes, phone.closes]).toEqual([[], []]);
  });
});

describe("leaving, and the room's end", () => {
  it("calls close on a socket the client closed, in the runtime's close event", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await room.leave(tv);
    expect(tv.closes).toEqual([{ code: 1000, reason: 'closed' }]);
  });

  it('tells the other seat when a seat empties', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.leave(phone);
    expect(tv.notices()).toEqual([alone, together, alone]);
    expect(room.state.storage.alarm).toBe(EXP);
  });

  it('starts the idle clock when the last socket leaves', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.now = T0 + 5 * MINUTE;
    await room.leave(tv);
    expect(room.state.storage.alarm).toBe(T0 + 5 * MINUTE + IDLE);
    room.now = T0 + 5 * MINUTE + IDLE - 1;
    await room.fireAlarm();
    expect(room.state.storage.alarm).toBe(T0 + 5 * MINUTE + IDLE);
    expect((await room.connect('tv', K_TV)).readyState).toBe(OPEN);
  });

  it('ends a room nobody connected to at its alarm, and the id stays dead', async () => {
    const room = await opened();
    room.now = T0 + IDLE;
    await room.fireAlarm();
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
    expect(await room.join('tv', K_TV)).toBe(404);
    expect(room.state.storage.data.size).toBe(0);
  });

  it('keeps a room whose alarm came a millisecond early', async () => {
    const room = await opened();
    room.now = T0 + IDLE - 1;
    await room.fireAlarm();
    expect(room.state.storage.alarm).toBe(T0 + IDLE);
    expect((await room.connect('tv', K_TV)).readyState).toBe(OPEN);
  });

  it('keeps a room with a socket in it past the idle limit', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.now = T0 + IDLE + MINUTE;
    await room.fireAlarm();
    expect(tv.closes).toEqual([]);
    expect(room.state.storage.alarm).toBe(EXP);
  });

  it('ends the room at its time with everyone in it', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    room.now = EXP - 1;
    await room.fireAlarm();
    expect([tv.closes, phone.closes]).toEqual([[], []]);
    room.now = EXP;
    await room.fireAlarm();
    expect([tv.closedWith, phone.closedWith]).toEqual([RELAY_CLOSE.ended, RELAY_CLOSE.ended]);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
    // Nobody is told the other left: the room is gone.
    expect(tv.notices()).toEqual([alone, together]);
  });

  it("ends a room that's past its time when someone connects before the alarm ran", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.now = EXP;
    expect(await room.join('phone', K_PHONE)).toBe(404);
    expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
  });

  it('ends an idle room when someone connects before the alarm ran, not a millisecond sooner', async () => {
    const early = await opened();
    early.now = T0 + IDLE - 1;
    expect((await early.connect('tv', K_TV)).readyState).toBe(OPEN);
    const late = await opened();
    late.now = T0 + IDLE;
    expect(await late.join('tv', K_TV)).toBe(404);
    expect(late.state.storage.data.size).toBe(0);
  });

  it('does nothing on an alarm that finds no room', async () => {
    const room = new TestRoom();
    room.state.storage.alarm = T0;
    await room.fireAlarm();
    expect(room.state.storage.alarm).toBeNull();
    expect(room.state.storage.data.size).toBe(0);
  });

  it("sets the idle alarm no later than the room's end", async () => {
    const room = await opened({ ttlMs: 8000, idleMs: 3000 });
    const tv = await room.connect('tv', K_TV);
    room.now = T0 + 6000;
    await room.leave(tv);
    expect(room.state.storage.alarm).toBe(T0 + 8000);
  });
});

describe("giving the room's place back to its address (step 78y3)", () => {
  it('keeps its claim while it lives, and gives nothing back while it lives', async () => {
    const room = await opened();
    expect(room.state.storage.data.get('room')).toMatchObject({ claim: CLAIM });
    const tv = await room.connect('tv', K_TV);
    await room.leave(tv);
    room.now = T0 + IDLE - 1;
    await room.fireAlarm();
    expect(room.released).toEqual([]);
  });

  it('gives it back once when it ends at its time, after its record is gone', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.now = EXP;
    await room.fireAlarm();
    expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(room.released).toEqual([{ claim: CLAIM, recordGone: true }]);
    await room.fireAlarm();
    expect(room.released).toHaveLength(1);
  });

  it('gives it back when it ends empty: nobody joined, or everybody left', async () => {
    const unjoined = await opened();
    unjoined.now = T0 + IDLE;
    await unjoined.fireAlarm();
    expect(unjoined.released).toEqual([{ claim: CLAIM, recordGone: true }]);

    const left = await opened();
    const tv = await left.connect('tv', K_TV);
    left.now = T0 + MINUTE;
    await left.leave(tv);
    left.now = T0 + MINUTE + IDLE;
    await left.fireAlarm();
    expect(left.released).toEqual([{ claim: CLAIM, recordGone: true }]);
  });

  it('gives it back when a join finds it over, and only once', async () => {
    const room = await opened();
    room.now = T0 + IDLE;
    expect([await room.join('tv', K_TV), await room.join('tv', K_TV)]).toEqual([404, 404]);
    expect(room.released).toEqual([{ claim: CLAIM, recordGone: true }]);
  });

  it('still ends when its address object fails (that place is swept at its end)', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.releaseFails = true;
    room.now = EXP;
    await room.fireAlarm();
    expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
    expect(room.released).toHaveLength(1);
  });
});

/** `units` units of `ws`'s frames, at the rate its socket allows: 20 a second. */
async function use(room: TestRoom, ws: FakeSocket, units: number, core = room.core): Promise<void> {
  for (let i = 0; i < units; i++) {
    room.now += 1000;
    for (let f = 0; f < USE_FRAMES; f++) await core.message(ws, frame(40));
  }
}

describe("the room's use of the day (step 98d3)", () => {
  it('gives back with its place what it used: each join, and each 20 frames of both seats', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 19; i++) await room.core.message(i % 2 === 0 ? tv : phone, frame(40));
    expect(tv.attachment).toEqual({ units: 2 * USE_JOIN, frames: 19 });
    await room.core.message(phone, frame(40));
    expect(tv.attachment).toEqual({ units: 2 * USE_JOIN + 1, frames: 0 });
    await room.leave(tv);
    await room.leave(phone);
    room.now += IDLE;
    await room.fireAlarm();
    expect(room.last).toEqual([2 * USE_JOIN + 1]);
    expect(room.told).toEqual([]);
  });

  it('uses nothing while its sockets are quiet, however long', async () => {
    const room = await opened();
    await room.connect('tv', K_TV);
    await room.connect('phone', K_PHONE);
    room.now = EXP;
    await room.fireAlarm();
    expect(room.last).toEqual([2 * USE_JOIN]);
  });

  it('uses nothing but its frames for a key now and then, however long it goes on (step 98d4)', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await room.connect('phone', K_PHONE);
    for (let i = 0; i < 20; i++) {
      room.now += 9_000;
      await room.core.message(tv, frame(40));
    }
    room.now = EXP;
    await room.fireAlarm();
    expect(room.last).toEqual([2 * USE_JOIN + 1]);
  });

  it('gives back nothing for a room nobody joined: its open is counted at the claim', async () => {
    const room = await opened();
    room.now = T0 + IDLE;
    await room.fireAlarm();
    expect(room.last).toEqual([0]);
  });

  it(`tells its address each ${USE_REPORT} units, once, and goes on`, async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await use(room, tv, 95);
    expect(room.told).toEqual([]);
    await use(room, tv, 1);
    expect(room.told).toEqual([USE_REPORT]);
    await use(room, tv, 99);
    expect(room.told).toHaveLength(1);
    await use(room, tv, 1);
    expect(room.told).toEqual([USE_REPORT, USE_REPORT]);
    expect(tv.closedWith).toBeNull();
    room.now = EXP;
    await room.fireAlarm();
    expect(room.last).toEqual([0]);
  });

  it('tells it after a join too, so joining again and again is counted', async () => {
    const room = await opened();
    for (let i = 0; i < 30; i++) await room.connect('tv', K_TV);
    expect(room.told).toEqual([25 * USE_JOIN]);
  });

  it('ends when its address says the day is used up: every socket closed with 4000, the id dead, the place given back once', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    room.spend = async () => false;
    await use(room, phone, 92);
    expect([tv.closedWith, phone.closedWith]).toEqual([RELAY_CLOSE.ended, RELAY_CLOSE.ended]);
    expect(room.released).toEqual([{ claim: CLAIM, recordGone: true }]);
    expect(room.last).toEqual([0]);
    expect(room.state.storage.alarm).toBeNull();
    expect(await room.join('tv', K_TV)).toBe(404);
    expect(room.released).toHaveLength(1);
  });

  it('goes on counting after it hibernated, by what its open sockets kept', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 9; i++) await use(room, i % 2 === 0 ? tv : phone, 10, room.start());
    expect(room.told).toEqual([]);
    await use(room, tv, 2, room.start());
    expect(room.told).toEqual([2 * USE_JOIN + 92]);
    // And what one seat counted since, when only the other is left to keep it.
    await use(room, tv, 20, room.start());
    tv.readyState = CLOSED;
    await room.start().closed(tv);
    room.state.forget(tv);
    phone.readyState = CLOSED;
    await room.start().closed(phone);
    room.state.forget(phone);
    room.now += IDLE;
    await room.start().alarm();
    expect(room.last).toEqual([20]);
  });

  it('keeps its use with the last socket that leaves, and counts on from it when someone joins again', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    await use(room, tv, 30);
    const woken = room.start();
    tv.readyState = CLOSED;
    await woken.closed(tv);
    room.state.forget(tv);
    expect(room.state.storage.data.get('room')).toMatchObject({ use: { units: USE_JOIN + 30 } });
    const again = await room.connect('tv', K_TV, room.start());
    expect(again.attachment).toEqual({ units: 2 * USE_JOIN + 30, frames: 0 });
  });

  it("adds a telling that failed to the next, a hundred units on, not to every frame's", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    let fail = true;
    room.spend = async () => {
      if (fail) throw new Error('the address object is unreachable');
      return true;
    };
    await use(room, tv, 96);
    expect(room.told).toEqual([USE_REPORT]);
    await use(room, tv, 99);
    expect(room.told).toHaveLength(1);
    fail = false;
    await use(room, tv, 1);
    expect(room.told).toEqual([USE_REPORT, 2 * USE_REPORT]);
    expect(tv.closedWith).toBeNull();
    await use(room, tv, 100);
    expect(room.told).toEqual([USE_REPORT, 2 * USE_REPORT, USE_REPORT]);
  });

  it('tells one at a time, forwards frames meanwhile, and a room that ends meanwhile gives back only the rest', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    let answer: (left: boolean) => void = () => undefined;
    room.spend = () => new Promise((resolve) => (answer = resolve));
    await use(room, tv, 91);
    for (let i = 0; i < USE_FRAMES - 1; i++) await room.core.message(tv, frame(40));
    const telling = room.core.message(tv, frame(40));
    await vi.waitFor(() => expect(room.told).toHaveLength(1));
    // Past another hundred units while the first telling waits: no second one.
    await use(room, tv, 120);
    expect(room.told).toHaveLength(1);
    expect(phone.frames()).toHaveLength(212 * USE_FRAMES);
    room.now = EXP;
    await room.fireAlarm();
    expect(room.last).toEqual([120]);
    answer(false);
    await telling;
    expect(room.released).toHaveLength(1);
  });

  it('reads a room opened before the use was counted as none used', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const { use: _, ...before } = room.state.storage.data.get('room') as { use: unknown };
    room.state.storage.data.set('room', before);
    tv.attachment = null;
    await use(room, tv, 1, room.start());
    expect(tv.attachment).toEqual({ units: 1, frames: 0 });
  });

  it('keeps every frame with its sockets, so a room that sleeps between them forgets none, and writes no row for one', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    const stored = room.stored();
    for (let wake = 0; wake < 4; wake++) {
      const core = room.start();
      for (let i = 0; i < 15; i++) await core.message(phone, frame(40));
    }
    expect([tv.attachment, phone.attachment]).toEqual([{ units: 2 * USE_JOIN + 3, frames: 0 }, { units: 2 * USE_JOIN + 3, frames: 0 }]);
    expect(room.stored()).toBe(stored);
  });
});

describe('the time a room is awake (step 98d4)', () => {
  const HALF = USE_OUTPUT / 4;

  /** A room with both seats whose phone has sent the TV as much as a room forwards before its time counts. */
  async function full(): Promise<{ room: TestRoom; tv: FakeSocket; phone: FakeSocket }> {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 4; i++) await room.core.message(phone, frame(HALF));
    return { room, tv, phone };
  }

  /** Its units then: the joins, and the rows of the alarm that looks. */
  const BEFORE = 2 * USE_JOIN + USE_WATCH;

  it('counts none until it has forwarded 256 KiB, then each 1.04 s from there, what is left of one waiting for the next', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 3; i++) await room.core.message(phone, frame(HALF));
    await room.core.message(phone, frame(HALF - 40));
    room.now += MINUTE;
    expect(room.state.storage.alarm).toBe(EXP);
    // The frame that fills it: nothing before it counts.
    await room.core.message(tv, frame(40));
    expect(room.state.storage.alarm).toBe(room.now + USE_WATCH_MS);
    room.now += USE_AWAKE_MS - 1;
    await room.leave(phone);
    expect(tv.attachment).toEqual({ units: BEFORE, frames: 5 });
    room.now += 1;
    await room.connect('phone', K_PHONE);
    expect(tv.attachment).toEqual({ units: BEFORE + USE_JOIN + 1, frames: 5 });
    room.now += 10 * USE_AWAKE_MS + 700;
    await room.core.message(tv, frame(40));
    expect(tv.attachment).toEqual({ units: BEFORE + USE_JOIN + 11, frames: 6 });
    room.now += 340;
    await room.core.message(tv, frame(40));
    expect(tv.attachment).toEqual({ units: BEFORE + USE_JOIN + 12, frames: 7 });
  });

  it('counts it by its alarm each 5 minutes when nobody speaks, and tells its address', async () => {
    const { room, tv } = await full();
    expect(room.state.storage.alarm).toBe(T0 + USE_WATCH_MS);
    room.now += USE_WATCH_MS;
    await room.fireAlarm();
    const units = Math.floor(USE_WATCH_MS / USE_AWAKE_MS);
    expect(units).toBe(288);
    expect(room.told).toEqual([BEFORE + units]);
    expect(room.state.storage.alarm).toBe(T0 + 2 * USE_WATCH_MS);
    expect(tv.closedWith).toBeNull();
  });

  it('goes on looking each 5 minutes after someone joins again', async () => {
    const { room, phone } = await full();
    await room.leave(phone);
    room.now += MINUTE;
    await room.connect('phone', K_PHONE);
    expect(room.state.storage.alarm).toBe(T0 + MINUTE + USE_WATCH_MS);
  });

  it("keeps it with the last socket that leaves, so it counts though the room sleeps after", async () => {
    const { room, tv, phone } = await full();
    await room.leave(tv);
    room.now += 3 * USE_AWAKE_MS;
    await room.leave(phone);
    room.now += IDLE;
    await room.start().alarm();
    expect(room.last).toEqual([BEFORE + 3]);
  });

  it("ends at that alarm when its address's day is used up, then starts the object again 5 s on, so nothing it held stays awake", async () => {
    const { room, tv, phone } = await full();
    room.spend = async () => false;
    room.now += USE_WATCH_MS;
    await room.fireAlarm();
    expect([tv.closedWith, phone.closedWith]).toEqual([RELAY_CLOSE.ended, RELAY_CLOSE.ended]);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBe(room.now + USE_CUT_MS);
    expect([room.released.length, room.last, room.state.aborts]).toEqual([1, [USE_CUT], []]);
    room.now += USE_CUT_MS;
    await room.fireAlarm();
    expect([room.released.length, room.state.aborts.length]).toEqual([1, 1]);
  });

  it('starts nothing again when it slept before its end, or since', async () => {
    const before = await full();
    before.room.now = EXP;
    await before.room.start().alarm();
    expect([before.room.released.length, before.room.state.storage.alarm]).toEqual([1, null]);
    const since = await full();
    since.room.now = EXP;
    await since.room.fireAlarm();
    await since.room.start().alarm();
    expect([before.room.state.aborts, since.room.state.aborts]).toEqual([[], []]);
  });

  it("counts the rows of that alarm each time its time starts to count", async () => {
    const { room, tv, phone } = await full();
    for (let wake = 1; wake <= 3; wake++) {
      const core = room.start();
      for (let i = 0; i < 4; i++) await core.message(phone, frame(HALF));
      expect(tv.attachment).toEqual({ units: BEFORE + wake * USE_WATCH, frames: 4 + 4 * wake });
    }
  });

  it('counts none once it has slept: its alarm finds nothing to count, and waits for its end', async () => {
    const { room, tv } = await full();
    room.now += USE_WATCH_MS;
    room.state.storage.alarm = null;
    const woken = room.start();
    await woken.alarm();
    expect(tv.attachment).toEqual({ units: BEFORE, frames: 4 });
    expect(room.state.storage.alarm).toBe(EXP);
    room.now += MINUTE;
    await woken.message(tv, frame(40));
    expect(room.state.storage.alarm).toBe(EXP);
    expect(room.told).toEqual([]);
  });

  it('counts no output for frames nobody was there to get', async () => {
    const room = await opened();
    const phone = await room.connect('phone', K_PHONE);
    for (let i = 0; i < 8; i++) await room.core.message(phone, frame(HALF));
    expect(phone.closedWith).toBeNull();
    expect(room.state.storage.alarm).toBe(EXP);
  });

  it("never looks later than the room's own end, or than its idle minutes'", async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    room.now = EXP - MINUTE;
    for (let i = 0; i < 4; i++) await room.core.message(phone, frame(HALF));
    expect(room.state.storage.alarm).toBe(EXP);
    const other = await full();
    await other.room.leave(other.tv);
    await other.room.leave(other.phone);
    // Still awake: its next look comes before its idle minutes are over.
    expect(other.room.state.storage.alarm).toBe(T0 + USE_WATCH_MS);
    other.room.now += USE_WATCH_MS + MINUTE;
    await other.room.fireAlarm();
    expect(other.room.state.storage.alarm).toBe(T0 + IDLE);
    expect(tv.closedWith).toBeNull();
  });

  it('gives back with its place the time it was awake until its end', async () => {
    const { room } = await full();
    room.now = EXP;
    await room.fireAlarm();
    expect(room.last).toEqual([BEFORE + Math.floor(TTL / USE_AWAKE_MS) + USE_CUT]);
  });

  it('counts none for a clock that went back', async () => {
    const { room, tv } = await full();
    room.now -= MINUTE;
    await room.core.message(tv, frame(40));
    expect(tv.attachment).toEqual({ units: BEFORE, frames: 5 });
  });
});

describe('a closed socket that goes on sending (step 98d4)', () => {
  /** A room with both seats whose phone was closed for a text. */
  async function closed(): Promise<{ room: TestRoom; tv: FakeSocket; phone: FakeSocket }> {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    const phone = await room.connect('phone', K_PHONE);
    await room.core.message(phone, 'hello');
    expect(phone.closedWith).toBe(RELAY_CLOSE.unsupported);
    return { room, tv, phone };
  }

  it('may send the frames that were on their way: they count, reach nobody, and the room goes on', async () => {
    const { room, tv, phone } = await closed();
    for (let i = 0; i < LATE_FRAMES - 1; i++) await room.core.message(phone, i % 2 === 0 ? frame(40) : 'x');
    expect(tv.attachment).toEqual({ units: 2 * USE_JOIN + 4, frames: 19 });
    expect(tv.frames()).toEqual([]);
    expect(phone.closes).toHaveLength(1);
    expect([tv.closedWith, room.state.aborts]).toEqual([null, []]);
  });

  it('tells its address what they come to', async () => {
    const { room, tv, phone } = await closed();
    await use(room, tv, 91);
    for (let i = 0; i < USE_FRAMES; i++) await room.core.message(phone, frame(40));
    expect(room.told).toEqual([USE_REPORT]);
  });

  it('ends the room at the hundredth, its use told with its place, and then starts the object again', async () => {
    const { room, tv, phone } = await closed();
    for (let i = 0; i < LATE_FRAMES - 1; i++) await room.core.message(phone, frame(40));
    const release = vi.spyOn(room.released, 'push').mockImplementation((place) => {
      expect(room.state.aborts).toEqual([]);
      room.released[0] = place;
      return 1;
    });
    await room.core.message(phone, frame(40));
    expect(release).toHaveBeenCalledTimes(1);
    expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
    expect(room.released).toEqual([{ claim: CLAIM, recordGone: true }]);
    expect(room.last).toEqual([2 * USE_JOIN + 4]);
    expect(room.state.aborts).toHaveLength(1);
    expect(room.state.getWebSockets()).toEqual([]);
  });

  it('starts the object again once, and only when the place is given back, whatever comes meanwhile', async () => {
    const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
    // The room ended by the hundredth frame, and one that was ending already when it came.
    for (const ending of [false, true]) {
      const { room, phone } = await closed();
      for (let i = 0; i < LATE_FRAMES - 1; i++) await room.core.message(phone, frame(40));
      let taken = (): void => undefined;
      room.releasing = new Promise((resolve) => (taken = resolve));
      room.now = ending ? EXP : room.now;
      const under = [ending ? room.fireAlarm() : room.core.message(phone, frame(40))];
      await settle();
      for (let i = 0; i < 3; i++) under.push(room.core.message(phone, frame(40)));
      await settle();
      expect([room.released.length, room.state.aborts], String(ending)).toEqual([1, []]);
      taken();
      await Promise.all(under);
      expect([room.released.length, room.state.aborts.length], String(ending)).toEqual([1, 1]);
    }
  });

  it('ends it at the first once the room has slept: nothing is on its way for that long', async () => {
    const { room, tv, phone } = await closed();
    await room.start().message(phone, frame(40));
    expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
    expect(room.released).toHaveLength(1);
    expect(room.state.aborts).toHaveLength(1);
  });

  it('cuts it off in a room that has ended, and one that was replaced, the same', async () => {
    const room = await opened();
    const tv = await room.connect('tv', K_TV);
    room.now = EXP;
    await room.fireAlarm();
    for (let i = 0; i < LATE_FRAMES - 1; i++) await room.core.message(tv, frame(40));
    expect(room.state.aborts).toEqual([]);
    await room.core.message(tv, frame(40));
    expect(room.state.aborts).toHaveLength(1);
    expect(room.released).toHaveLength(1);

    const other = await opened();
    const first = await other.connect('tv', K_TV);
    const second = await other.connect('tv', K_TV);
    await other.start().message(second, frame(40));
    expect(other.state.aborts).toEqual([]);
    await other.start().message(first, frame(40));
    expect(other.state.aborts).toHaveLength(1);
  });

  it('counts each socket on its own', async () => {
    const { room, tv, phone } = await closed();
    const again = await room.connect('phone', K_PHONE);
    await room.core.message(again, 'hello');
    for (const ws of [phone, again]) for (let i = 0; i < LATE_FRAMES - 1; i++) await room.core.message(ws, frame(40));
    expect([tv.closedWith, room.state.aborts]).toEqual([null, []]);
  });

  it("leaves the room's idle minutes alone when its connection goes after the room slept", async () => {
    const { room, tv, phone } = await closed();
    await room.leave(tv);
    const alarm = room.state.storage.alarm;
    room.now += MINUTE;
    phone.readyState = CLOSED;
    await room.start().closed(phone);
    expect(room.state.storage.alarm).toBe(alarm);
  });
});

describe('the logs (step 78i)', () => {
  it("writes nothing to the console through a room's whole life: seats, frames, a refusal, a text, a leave and the end", async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
    try {
      const room = await opened();
      const tv = await room.connect('tv', K_TV);
      const phone = await room.connect('phone', K_PHONE);
      await room.core.message(tv, frame(64, 3));
      await room.core.message(phone, frame(40, 7));
      await room.join('phone', K_OTHER);
      await room.core.message(phone, 'hello');
      await room.leave(phone);
      room.now = EXP;
      await room.fireAlarm();
      expect(tv.closedWith).toBe(RELAY_CLOSE.ended);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('the times', () => {
  it('are 12 hours and 10 minutes unless the environment shortens them', () => {
    expect(roomTimes({})).toEqual({ ttlMs: TTL, idleMs: IDLE });
    expect(roomTimes({ LABLO_RELAY_TTL_MS: '8000', LABLO_RELAY_IDLE_MS: '3000' })).toEqual({ ttlMs: 8000, idleMs: 3000 });
    expect(roomTimes({ LABLO_RELAY_TTL_MS: String(TTL - 1), LABLO_RELAY_IDLE_MS: String(IDLE - 1) })).toEqual({ ttlMs: TTL - 1, idleMs: IDLE - 1 });
  });

  it('never lengthen, and ignore anything but a whole positive number', () => {
    for (const bad of [String(TTL), String(TTL + 1), '0', '-5', '1.5', '1e3', 'abc', '', ' 3000', '0x10']) {
      expect(roomTimes({ LABLO_RELAY_TTL_MS: bad, LABLO_RELAY_IDLE_MS: bad }), bad).toEqual({ ttlMs: TTL, idleMs: IDLE });
    }
  });

  it("set the room's end and its idle alarm", async () => {
    const room = new TestRoom({ ttlMs: 8000, idleMs: 3000 });
    expect(await room.core.open(CLAIM)).toBe(T0 + 8000);
    expect(room.state.storage.alarm).toBe(T0 + 3000);
  });
});

describe("the room's requests", () => {
  it('opens on a POST to /open with its claim, once', async () => {
    const room = new TestRoom();
    const made: FakeSocket[] = [];
    const post = (): Request => new Request('https://room/open', { method: 'POST', body: JSON.stringify(CLAIM) });
    const first = await roomFetch(room.core, post(), fakePair(made));
    expect([first.status, await first.json()]).toEqual([200, { exp: EXP }]);
    const again = await roomFetch(room.core, post(), fakePair(made));
    expect(again.status).toBe(409);
    expect(made).toEqual([]);
  });

  it('answers 400 to an open without a well-formed claim, and keeps nothing (step 78y3)', async () => {
    for (const body of [undefined, 'not json', JSON.stringify({}), JSON.stringify({ ...CLAIM, ticket: 'short' })]) {
      const room = new TestRoom();
      const made: FakeSocket[] = [];
      const answer = await roomFetch(room.core, new Request('https://room/open', { method: 'POST', body }), fakePair(made));
      expect(answer.status, String(body)).toBe(400);
      expect(room.state.storage.data.size).toBe(0);
      expect(room.state.storage.alarm).toBeNull();
      expect(made).toEqual([]);
    }
  });

  it("seats a socket from the join's URL and answers with its client end", async () => {
    const room = await opened();
    const made: FakeSocket[] = [];
    const answer = await roomFetch(room.core, new Request(`https://relay.example/v1/rooms/${ROOM}/phone?key=${K_PHONE}`), fakePair(made));
    expect(made).toHaveLength(1);
    expect(answer.headers.get('x-fake-socket')).toBe(String(made[0]!.id));
    expect(room.state.getTags(made[0]!)).toEqual(['phone']);
    expect(made[0]!.notices()).toEqual([alone]);
  });

  it('answers a refused join with its status and no body, and makes no socket for it (step 98d4)', async () => {
    const room = await opened();
    const made: FakeSocket[] = [];
    await room.connect('phone', K_PHONE);
    const ask = async (core: RoomCore<FakeSocket>, path: string): Promise<[number, string]> => {
      const answer = await roomFetch(core, new Request(`https://relay.example/v1/rooms/${ROOM}/${path}`), fakePair(made));
      return [answer.status, await answer.text()];
    };
    expect(await ask(room.core, `admin?key=${K_PHONE}`)).toEqual([400, '']);
    expect(await ask(room.core, 'tv')).toEqual([400, '']);
    expect(await ask(room.core, `phone?key=${K_OTHER}`)).toEqual([409, '']);
    expect(await ask(new TestRoom().core, `tv?key=${K_TV}`)).toEqual([404, '']);
    expect(made).toEqual([]);
  });
});
