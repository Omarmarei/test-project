import { createHash, hkdfSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RELAY_DOOR_KEY_BYTES, RELAY_DOOR_KEY_INFO, RELAY_DOOR_LABEL, RELAY_DOOR_NAME_BYTES, relayDoorKey, relayDoorName } from './relay-door';
import * as index from './index';

/** The name made with Node's own SHA-256, never through the module. */
function nodeName(key: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha256').update('lablo.relay.door', 'utf8').update(key).digest()).slice(0, 16);
}

describe("a door's name (RELAY step 79b1)", () => {
  it('pins the label and the sizes by value', () => {
    expect([RELAY_DOOR_LABEL, RELAY_DOOR_KEY_BYTES, RELAY_DOOR_NAME_BYTES]).toEqual(['lablo.relay.door', 16, 16]);
  });

  it('is the first 16 bytes of sha256(label ‖ key), checked against Node', () => {
    const keys = [new Uint8Array(16), Uint8Array.from({ length: 16 }, (_, i) => i * 13 + 1), new Uint8Array(16).fill(255)];
    for (const key of keys) expect(relayDoorName(key)).toEqual(nodeName(key));
    // A pinned value, so a change to the scheme can't pass by changing both sides.
    expect(Buffer.from(relayDoorName(new Uint8Array(16))).toString('base64url')).toBe('hLKcbjuY716aiGQXmTZjuw');
  });

  it('differs with the key', () => {
    const a = relayDoorName(new Uint8Array(16));
    const b = relayDoorName(Uint8Array.from({ length: 16 }, (_, i) => (i === 15 ? 1 : 0)));
    expect(a).not.toEqual(b);
  });

  it('takes a key of 16 bytes only', () => {
    expect(() => relayDoorName(new Uint8Array(15))).toThrow(RangeError);
    expect(() => relayDoorName(new Uint8Array(17))).toThrow(RangeError);
    expect(() => relayDoorName(new Uint8Array(32))).toThrow(RangeError);
  });

  it("is in crypto's index", () => {
    expect(index.relayDoorName).toBe(relayDoorName);
    expect(index.RELAY_DOOR_KEY_BYTES).toBe(RELAY_DOOR_KEY_BYTES);
  });
});

/** The key made with Node's own HKDF (no salt), never through the module. */
function nodeDoorKey(helperSecret: Uint8Array): Uint8Array {
  return new Uint8Array(hkdfSync('sha256', helperSecret, new Uint8Array(0), Buffer.from('lablo.helper.door', 'utf8'), 16));
}

describe("the TV's door key (RELAY step 79b2a)", () => {
  it('pins its info by value', () => {
    expect(RELAY_DOOR_KEY_INFO).toBe('lablo.helper.door');
  });

  it("is HKDF-SHA256 of the TV's helper secret key, no salt, 16 bytes, checked against Node", () => {
    const secrets = [new Uint8Array(32), Uint8Array.from({ length: 32 }, (_, i) => i * 7 + 3), new Uint8Array(32).fill(255)];
    for (const secret of secrets) {
      const key = relayDoorKey(secret);
      expect(key.length).toBe(RELAY_DOOR_KEY_BYTES);
      expect(key).toEqual(nodeDoorKey(secret));
    }
    // A pinned value, so a change to the scheme can't pass by changing both sides.
    expect(Buffer.from(relayDoorKey(new Uint8Array(32))).toString('base64url')).toBe('_bKqgyibgEmhyvF175uRUQ');
  });

  it('differs with the secret, and its name is a door name', () => {
    const a = relayDoorKey(new Uint8Array(32));
    const b = relayDoorKey(Uint8Array.from({ length: 32 }, (_, i) => (i === 31 ? 1 : 0)));
    expect(a).not.toEqual(b);
    expect(relayDoorName(a)).toEqual(nodeName(a));
  });

  it('takes a secret key of 32 bytes only', () => {
    expect(() => relayDoorKey(new Uint8Array(31))).toThrow(RangeError);
    expect(() => relayDoorKey(new Uint8Array(33))).toThrow(RangeError);
    expect(() => relayDoorKey(new Uint8Array(16))).toThrow(RangeError);
  });

  it("is in crypto's index", () => {
    expect(index.relayDoorKey).toBe(relayDoorKey);
    expect(index.RELAY_DOOR_KEY_INFO).toBe(RELAY_DOOR_KEY_INFO);
  });
});
