import { fromBase64Url, sha256, toBase64Url } from '@lablo/crypto';
import type { RelaySeat } from '@lablo/protocol/relay';
import { RELAY_CLOSE, relayNoticeSchema } from '@lablo/protocol/relay';
import { describe, expect, it, vi } from 'vitest';
import { CLOSED, FakeSocket, FakeState, fakePair, OPEN } from './fakes';
import type { AddressClaim } from './cap';
import type { RoomTimes } from './room';
import { RoomCore, roomFetch, roomTimes } from './room';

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
  /** Each place the room gave back, and whether its record was gone by then. */
  readonly released: Array<{ claim: AddressClaim; recordGone: boolean }> = [];
  releaseFails = false;

  constructor(times?: RoomTimes) {
    this.core = new RoomCore(this.state, () => this.now, times, async (claim) => {
      this.released.push({ claim, recordGone: this.state.storage.data.size === 0 });
      if (this.releaseFails) throw new Error('the address object is unreachable');
    });
  }

  async connect(seat: RelaySeat, key: string): Promise<FakeSocket> {
    const ws = new FakeSocket();
    await this.core.connect(ws, { room: ROOM, seat, key });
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
    const ws = await room.connect('tv', K_TV);
    expect(ws.closes).toEqual([{ code: RELAY_CLOSE.noRoom, reason: expect.any(String) }]);
    expect(room.state.getWebSockets()).toEqual([]);
    expect(room.state.storage.data.size).toBe(0);
    expect(room.state.storage.alarm).toBeNull();
  });

  it('refuses a malformed join', async () => {
    const room = await opened();
    const ws = new FakeSocket();
    await room.core.connect(ws, null);
    expect(ws.closedWith).toBe(RELAY_CLOSE.badRequest);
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
    const intruder = await room.connect('phone', K_OTHER);
    expect(intruder.closedWith).toBe(RELAY_CLOSE.seatTaken);
    expect(phone.readyState).toBe(OPEN);
    expect(tv.notices()).toEqual([alone, together]);
    await room.leave(phone);
    expect((await room.connect('phone', K_OTHER)).closedWith).toBe(RELAY_CLOSE.seatTaken);
    // The TV's seat is its key's too: a phone's key can't take it.
    expect((await room.connect('tv', K_PHONE)).closedWith).toBe(RELAY_CLOSE.seatTaken);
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
    expect((await room.connect('tv', K_TV)).closedWith).toBe(RELAY_CLOSE.noRoom);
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
    const phone = await room.connect('phone', K_PHONE);
    expect(phone.closedWith).toBe(RELAY_CLOSE.noRoom);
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
    expect((await late.connect('tv', K_TV)).closedWith).toBe(RELAY_CLOSE.noRoom);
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
    expect((await room.connect('tv', K_TV)).closedWith).toBe(RELAY_CLOSE.noRoom);
    expect((await room.connect('tv', K_TV)).closedWith).toBe(RELAY_CLOSE.noRoom);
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

describe('the logs (step 78i)', () => {
  it("writes nothing to the console through a room's whole life: seats, frames, a refusal, a text, a leave and the end", async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
    try {
      const room = await opened();
      const tv = await room.connect('tv', K_TV);
      const phone = await room.connect('phone', K_PHONE);
      await room.core.message(tv, frame(64, 3));
      await room.core.message(phone, frame(40, 7));
      await room.connect('phone', K_OTHER);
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

  it('closes a socket whose URL is malformed', async () => {
    const room = await opened();
    const made: FakeSocket[] = [];
    await roomFetch(room.core, new Request(`https://relay.example/v1/rooms/${ROOM}/admin?key=${K_PHONE}`), fakePair(made));
    await roomFetch(room.core, new Request(`https://relay.example/v1/rooms/${ROOM}/tv`), fakePair(made));
    expect(made.map((s) => s.closedWith)).toEqual([RELAY_CLOSE.badRequest, RELAY_CLOSE.badRequest]);
    expect(room.state.getWebSockets()).toEqual([]);
  });
});
