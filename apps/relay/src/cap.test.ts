import { hmacSha256, toBase64Url, utf8 } from '@lablo/crypto';
import { describe, expect, it } from 'vitest';
import { AddressCore, addressFetch, addressName, CLAIM_PATH, DAY_MS, readClaim, RELEASE_PATH, roomCap, SPEND_PATH, spendRequest } from './cap';
import { FakeStorage } from './fakes';
import { ROOMS_PER_ADDRESS } from './limits';
import { roomShare, USE_OPEN } from './use';

const T0 = 1795000000000;
const TTL = 8000;
/** T0's UTC day, and its end. */
const DAY = 20775;
const DAY_END = 1795046400000;
/** Tickets: 16 bytes of base64url each. */
const tickets = Array.from({ length: 8 }, (_, i) => `${'abcdefgh'[i]!.repeat(21)}A`);
const [A, B, C, D] = tickets as [string, string, string, string];
const KEY = 'k'.repeat(32);

/** Counts the storage's writes (row writes on Cloudflare: each put, delete and setAlarm). */
class CountingStorage extends FakeStorage {
  writes: string[] = [];

  override async put<T>(key: string, value: T): Promise<void> {
    this.writes.push(`put ${key}`);
    await super.put(key, value);
  }

  override async deleteAll(): Promise<void> {
    this.writes.push('deleteAll');
    await super.deleteAll();
  }

  override async setAlarm(scheduledTime: number): Promise<void> {
    this.writes.push(`setAlarm ${scheduledTime - T0}`);
    await super.setAlarm(scheduledTime);
  }

  override async deleteAlarm(): Promise<void> {
    this.writes.push('deleteAlarm');
    await super.deleteAlarm();
  }
}

class TestAddress {
  now = T0;
  readonly storage = new CountingStorage();
  readonly core: AddressCore;

  constructor(cap = 3, perDay = 1000) {
    this.core = new AddressCore(this.storage, () => this.now, TTL, cap, perDay);
  }

  /** What the record keeps: its places, and the units of its day. */
  record(): unknown {
    return this.storage.data.get('rooms');
  }

  /** The runtime fires the alarm: it clears it, then calls the handler. */
  async fireAlarm(): Promise<void> {
    this.storage.alarm = null;
    await this.core.alarm();
  }

  stored(): string {
    return JSON.stringify([...this.storage.data]);
  }
}

describe("an address's live rooms (step 78y3)", () => {
  it('gives a place to each room up to the cap, then refuses, writing nothing for a refusal', async () => {
    const address = new TestAddress(3);
    expect([await address.core.claim(A), await address.core.claim(B), await address.core.claim(C)]).toEqual([true, true, true]);
    const before = address.stored();
    address.storage.writes = [];
    expect(await address.core.claim(D)).toBe(false);
    expect(address.storage.writes).toEqual([]);
    expect(address.stored()).toBe(before);
  });

  it("keeps each place until the claim's time plus the room's TTL, with the alarm at the earliest", async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    address.now = T0 + 1000;
    await address.core.claim(B);
    expect(address.storage.writes).toEqual(['put rooms', `setAlarm ${TTL}`, 'put rooms', `setAlarm ${TTL}`]);
    expect(address.record()).toEqual({ rooms: { [A]: T0 + TTL, [B]: T0 + 1000 + TTL }, told: {}, day: DAY, units: 2 * USE_OPEN });
  });

  it('frees a place when its room ends, and an unknown ticket changes nothing', async () => {
    const address = new TestAddress(2);
    await address.core.claim(A);
    await address.core.claim(B);
    expect(await address.core.claim(C)).toBe(false);
    address.storage.writes = [];
    await address.core.release(D, 0);
    expect(address.storage.writes).toEqual([]);
    await address.core.release(A, 0);
    expect(address.storage.writes).toEqual(['put rooms']);
    expect(address.record()).toEqual({ rooms: { [B]: T0 + TTL }, told: {}, day: DAY, units: 2 * USE_OPEN });
    expect(await address.core.claim(C)).toBe(true);
    // A ticket released twice frees one place, not two.
    await address.core.release(A, 0);
    expect(await address.core.claim(D)).toBe(false);
  });

  it("keeps only the day's use once the address has no live room, and nothing once that UTC day is over", async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    await address.core.claim(B);
    await address.core.release(B, 0);
    address.storage.writes = [];
    await address.core.release(A, 0);
    expect(address.storage.writes).toEqual(['put rooms', `setAlarm ${DAY_END - T0}`]);
    expect(address.record()).toEqual({ rooms: {}, told: {}, day: DAY, units: 2 * USE_OPEN });
    address.now = DAY_END - 1;
    await address.fireAlarm();
    expect([address.record(), address.storage.alarm]).toEqual([{ rooms: {}, told: {}, day: DAY, units: 2 * USE_OPEN }, DAY_END]);
    address.now = DAY_END;
    address.storage.writes = [];
    await address.fireAlarm();
    expect(address.storage.writes).toEqual(['deleteAlarm', 'deleteAll']);
    expect(address.stored()).toBe('[]');
    expect(address.storage.alarm).toBeNull();
  });

  it("drops places past their end at its alarm (a room's lost release), then sets the alarm at the next", async () => {
    const address = new TestAddress(2);
    await address.core.claim(A);
    address.now = T0 + 3000;
    await address.core.claim(B);
    expect(address.storage.alarm).toBe(T0 + TTL);
    address.now = T0 + TTL;
    address.storage.writes = [];
    await address.fireAlarm();
    expect(address.record()).toMatchObject({ rooms: { [B]: T0 + 3000 + TTL } });
    expect(Object.keys((address.record() as { rooms: object }).rooms)).toEqual([B]);
    expect(address.storage.alarm).toBe(T0 + 3000 + TTL);
    expect(await address.core.claim(C)).toBe(true);
    expect(await address.core.claim(D)).toBe(false);
  });

  it('a place lasts until the moment its end, not after it', async () => {
    const address = new TestAddress(1);
    await address.core.claim(A);
    address.now = T0 + TTL - 1;
    await address.fireAlarm();
    expect(address.record()).toMatchObject({ rooms: { [A]: T0 + TTL } });
    expect(await address.core.claim(B)).toBe(false);
    address.now = T0 + TTL;
    expect(await address.core.claim(B)).toBe(true);
  });

  it("an alarm that finds every place past its end keeps none of them, and waits for the day's end", async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    await address.core.claim(B);
    address.now = T0 + TTL + 5;
    address.storage.writes = [];
    await address.fireAlarm();
    expect(address.record()).toEqual({ rooms: {}, told: {}, day: DAY, units: 2 * USE_OPEN });
    expect(address.storage.alarm).toBe(DAY_END);
  });

  it('an alarm that comes early (its room released) keeps the live places and moves to the earliest left', async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    address.now = T0 + 2000;
    await address.core.claim(B);
    await address.core.release(A, 0);
    address.now = T0 + TTL;
    await address.fireAlarm();
    expect(address.record()).toEqual({ rooms: { [B]: T0 + 2000 + TTL }, told: {}, day: DAY, units: 2 * USE_OPEN });
    expect(address.storage.alarm).toBe(T0 + 2000 + TTL);
  });

  it('a claim counts only the places still live, so a lost release never holds a place past its end', async () => {
    const address = new TestAddress(1);
    await address.core.claim(A);
    address.now = T0 + TTL;
    expect(await address.core.claim(B)).toBe(true);
    expect(address.record()).toEqual({ rooms: { [B]: T0 + 2 * TTL }, told: {}, day: DAY, units: 2 * USE_OPEN });
    expect(address.storage.alarm).toBe(T0 + 2 * TTL);
  });

  it('an alarm with nothing stored leaves nothing stored', async () => {
    const address = new TestAddress();
    await address.fireAlarm();
    expect(address.storage.writes).toEqual(['deleteAlarm', 'deleteAll']);
    expect(address.stored()).toBe('[]');
  });
});

describe("an address's use in a UTC day (step 98d3)", () => {
  it('counts each open and what its rooms tell it, and takes no new room once the day is used up, writing nothing then', async () => {
    const address = new TestAddress(3, 100);
    expect(await address.core.claim(A)).toBe(true);
    expect(await address.core.spend(A, 99 - USE_OPEN)).toBe(true);
    expect(address.record()).toEqual({ rooms: { [A]: T0 + TTL }, told: { [A]: 99 - USE_OPEN }, day: DAY, units: 99 });
    expect(await address.core.claim(B)).toBe(true);
    expect(address.record()).toMatchObject({ units: 99 + USE_OPEN });
    address.storage.writes = [];
    expect(await address.core.claim(C)).toBe(false);
    expect(address.storage.writes).toEqual([]);
  });

  it("tells a room the day is used up, and opens no other, from the day's last unit on", async () => {
    const address = new TestAddress(3, 100);
    await address.core.claim(A);
    expect(await address.core.spend(A, 99 - USE_OPEN)).toBe(true);
    expect(await address.core.spend(A, 1)).toBe(false);
    expect(await address.core.spend(A, 0)).toBe(false);
    expect(await address.core.claim(B)).toBe(false);
    expect(address.record()).toMatchObject({ units: 100 });
  });

  it('writes one row for a room\'s use while its place holds the alarm', async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    address.storage.writes = [];
    await address.core.spend(A, 40);
    expect(address.storage.writes).toEqual(['put rooms']);
    expect(address.storage.alarm).toBe(T0 + TTL);
  });

  it("adds a room's last use with its place given back, and a ticket it doesn't know gives only its use", async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    await address.core.claim(B);
    await address.core.release(A, 30);
    await address.core.release(D, 7);
    expect(address.record()).toEqual({ rooms: { [B]: T0 + TTL }, told: {}, day: DAY, units: 2 * USE_OPEN + 37 });
  });

  it("starts the next UTC day at none, whatever the day before came to, with the rooms' places kept", async () => {
    const address = new TestAddress(3, 100);
    address.now = DAY_END - 1;
    await address.core.claim(A);
    expect(await address.core.spend(A, 500)).toBe(false);
    expect(await address.core.claim(B)).toBe(false);
    address.now = DAY_END;
    expect(await address.core.claim(B)).toBe(true);
    expect(address.record()).toEqual({ rooms: { [A]: DAY_END - 1 + TTL, [B]: DAY_END + TTL }, told: { [A]: 500 }, day: DAY + 1, units: USE_OPEN });
    expect(await address.core.spend(A, 10)).toBe(true);
    expect(DAY_MS).toBe(86_400_000);
  });

  it("keeps the use a room tells it after its place ran out, until the day's end", async () => {
    const address = new TestAddress();
    await address.core.claim(A);
    address.now = T0 + TTL;
    expect(await address.core.spend(A, 50)).toBe(true);
    expect(address.record()).toEqual({ rooms: {}, told: {}, day: DAY, units: USE_OPEN + 50 });
    expect(address.storage.alarm).toBe(DAY_END);
  });

  it('reads a record from before the use was counted as none used', async () => {
    const address = new TestAddress();
    await address.storage.put('rooms', { rooms: { [A]: T0 + TTL } });
    expect(await address.core.spend(A, 5)).toBe(true);
    expect(address.record()).toEqual({ rooms: { [A]: T0 + TTL }, told: { [A]: 5 }, day: DAY, units: 5 });
  });
});

describe("a room's own share of its address's day (step 98d4)", () => {
  it('lets a room go on past the day until it has used its own hundredth, and opens no other', async () => {
    const address = new TestAddress(3, 1000);
    await address.core.claim(A);
    await address.core.claim(B);
    expect(await address.core.spend(A, 1000)).toBe(false);
    expect(await address.core.spend(B, roomShare(1000) - 1)).toBe(true);
    expect(await address.core.claim(C)).toBe(false);
    expect(await address.core.spend(B, 1)).toBe(false);
    expect(address.record()).toMatchObject({ told: { [A]: 1000, [B]: 10 }, units: 1010 + 2 * USE_OPEN });
  });

  it('counts what a room told before the day was used up', async () => {
    const address = new TestAddress(3, 1000);
    await address.core.claim(A);
    await address.core.claim(B);
    expect(await address.core.spend(B, 10)).toBe(true);
    expect(await address.core.spend(A, 1000)).toBe(false);
    expect(await address.core.spend(B, 0)).toBe(false);
  });

  it('gives none to a room without a place, and forgets what a room told with its place', async () => {
    const address = new TestAddress(3, 1000);
    await address.core.claim(A);
    await address.core.claim(B);
    await address.core.spend(A, 1000);
    await address.core.spend(B, 4);
    expect(await address.core.spend(D, 1)).toBe(false);
    await address.core.release(A, 0);
    expect(address.record()).toMatchObject({ rooms: { [B]: T0 + TTL }, told: { [B]: 4 } });
    expect((address.record() as { told: object }).told).toEqual({ [B]: 4 });
    address.now = T0 + TTL;
    expect(await address.core.spend(B, 1)).toBe(false);
    expect((address.record() as { told: object }).told).toEqual({});
  });
});

describe('the number', () => {
  it('pins the cap at 50 live rooms per address (Omar, 2026-12-02)', () => {
    expect(ROOMS_PER_ADDRESS).toBe(50);
  });

  it('is lowered only by a whole number below it (test:relay and load:relay)', () => {
    expect(roomCap({})).toBe(50);
    expect(roomCap({ LABLO_RELAY_ROOM_CAP: '6' })).toBe(6);
    expect(roomCap({ LABLO_RELAY_ROOM_CAP: '49' })).toBe(49);
    expect(roomCap({ LABLO_RELAY_ROOM_CAP: '1' })).toBe(1);
    for (const bad of ['50', '51', '1000', '0', '-5', '1.5', '1e1', 'abc', '', ' 6', '0x10']) {
      expect(roomCap({ LABLO_RELAY_ROOM_CAP: bad }), bad).toBe(50);
    }
  });
});

describe("the address object's name", () => {
  it('is the HMAC-SHA256 of the limit key under the secret, never the address', () => {
    const name = addressName(KEY, '203.0.113.9');
    expect(name).toBe(toBase64Url(hmacSha256(utf8(KEY), utf8('203.0.113.9'))));
    expect(name).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(name).not.toContain('203');
  });

  it('differs by address and by key, and is the same for one address each time', () => {
    expect(addressName(KEY, '203.0.113.9')).toBe(addressName(KEY, '203.0.113.9'));
    expect(addressName(KEY, '203.0.113.9')).not.toBe(addressName(KEY, '203.0.113.10'));
    expect(addressName(KEY, '203.0.113.9')).not.toBe(addressName(`${KEY}x`, '203.0.113.9'));
    expect(addressName(KEY, '2001:db8:77:1::/64')).not.toBe(addressName(KEY, '2001:db8:77:2::/64'));
  });

  it('is null without a key of at least 32 characters, so nothing is named by a guessable hash', () => {
    expect(addressName(undefined, '203.0.113.9')).toBeNull();
    expect(addressName('', '203.0.113.9')).toBeNull();
    expect(addressName('k'.repeat(31), '203.0.113.9')).toBeNull();
    expect(addressName('k'.repeat(32), '203.0.113.9')).not.toBeNull();
  });
});

describe("the room's claim", () => {
  const address = 'n'.repeat(43);

  it('reads an address name and a ticket, and nothing else', () => {
    expect(readClaim({ address, ticket: A })).toEqual({ address, ticket: A });
    expect(readClaim({ address, ticket: A, more: 1 })).toEqual({ address, ticket: A });
    for (const bad of [null, undefined, 'x', 7, {}, { address }, { ticket: A }, { address: 'n'.repeat(42), ticket: A }, { address: `${'n'.repeat(42)}=`, ticket: A }, { address, ticket: `${A}A` }, { address, ticket: 'abc' }, { address, ticket: `${'a'.repeat(21)}+` }, { address: 7, ticket: A }]) {
      expect(readClaim(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("the address object's requests", () => {
  const post = (path: string, body: unknown): Request => new Request(`https://address${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

  it('claims (200), refuses at the cap (409), and releases (204)', async () => {
    const address = new TestAddress(1);
    expect((await addressFetch(address.core, post(CLAIM_PATH, { ticket: A }))).status).toBe(200);
    expect((await addressFetch(address.core, post(CLAIM_PATH, { ticket: B }))).status).toBe(409);
    expect((await addressFetch(address.core, post(RELEASE_PATH, { ticket: A, units: 3 }))).status).toBe(204);
    expect((await addressFetch(address.core, post(CLAIM_PATH, { ticket: B }))).status).toBe(200);
    expect(address.record()).toMatchObject({ units: 2 * USE_OPEN + 3 });
    expect([CLAIM_PATH, SPEND_PATH, RELEASE_PATH]).toEqual(['/claim', '/spend', '/release']);
  });

  it("adds a room's use (204), and says when the day is used up (409)", async () => {
    const address = new TestAddress(2, 1000);
    await address.core.claim(A);
    await address.core.claim(B);
    expect((await addressFetch(address.core, spendRequest(A, 600))).status).toBe(204);
    expect((await addressFetch(address.core, spendRequest(A, 400))).status).toBe(409);
    // Another room's own share isn't A's.
    expect((await addressFetch(address.core, spendRequest(B, 5))).status).toBe(204);
    expect(address.record()).toMatchObject({ units: 1005 + 2 * USE_OPEN, told: { [A]: 1000, [B]: 5 } });
  });

  it('answers 400 to a malformed ticket or use and 404 elsewhere, changing nothing', async () => {
    const address = new TestAddress(1);
    expect((await addressFetch(address.core, post(CLAIM_PATH, { ticket: 'short' }))).status).toBe(400);
    expect((await addressFetch(address.core, post(RELEASE_PATH, 'not json'))).status).toBe(400);
    expect((await addressFetch(address.core, post(SPEND_PATH, { units: 5 }))).status).toBe(400);
    for (const units of [undefined, null, '5', -1, 1.5, 1e300]) {
      expect((await addressFetch(address.core, post(SPEND_PATH, { ticket: A, units }))).status, String(units)).toBe(400);
      expect((await addressFetch(address.core, post(RELEASE_PATH, { ticket: A, units }))).status, String(units)).toBe(400);
    }
    expect((await addressFetch(address.core, post('/other', { ticket: A }))).status).toBe(404);
    expect((await addressFetch(address.core, new Request(`https://address${CLAIM_PATH}`))).status).toBe(404);
    expect(address.stored()).toBe('[]');
  });
});
