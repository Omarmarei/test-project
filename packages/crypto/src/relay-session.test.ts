import { createHmac } from 'node:crypto';
import nacl from 'tweetnacl';
import { describe, expect, it } from 'vitest';
import { utf8 } from './bytes';
import * as index from './index';
import { hkdfSha256, sha256 } from './hash';
import type { BoxKeyPair } from './pairing';
import { boxKeyPairFromSecretKey, newBoxKeyPair } from './pairing';
import {
  RELAY_ACCEPT_BODY_MAX_BYTES,
  RELAY_BODY_MAX_BYTES,
  RELAY_FRAME_LIMIT_BYTES,
  RELAY_OPEN_BYTES,
  RELAY_SAS_DIGITS,
  RELAY_HELPER_PROOF_LABEL,
  RELAY_SEALED_MIN_BYTES,
  RELAY_SESSION_LABEL,
  acceptRelaySession,
  relayFrameType,
  startRelaySession,
} from './relay-session';
import type { RelayPhoneSession, RelayTvSession } from './relay-session';
import { flip, patternBytes, sameBytes, toHex } from './test-support';

/** The small-order points of Curve25519 (and 0): X25519 with any of them gives 32 zero bytes. */
const LOW_ORDER: Uint8Array[] = [
  new Uint8Array(32),
  (() => {
    const one = new Uint8Array(32);
    one[0] = 1;
    return one;
  })(),
  Uint8Array.from([
    0xe0, 0xeb, 0x7a, 0x7c, 0x3b, 0x41, 0xb8, 0xae, 0x16, 0x56, 0xe3, 0xfa, 0xf1, 0x9f, 0xc4, 0x6a, 0xda, 0x09, 0x8d, 0xeb, 0x9c, 0x32, 0xb1, 0xfd, 0x86, 0x62, 0x05, 0x16, 0x5f, 0x49, 0xb8, 0x00,
  ]),
  Uint8Array.from([
    0x5f, 0x9c, 0x95, 0xbc, 0xa3, 0x50, 0x8c, 0x24, 0xb1, 0xd0, 0xb1, 0x55, 0x9c, 0x83, 0xef, 0x5b, 0x04, 0x44, 0x5c, 0xc4, 0x58, 0x1c, 0x8e, 0x86, 0xd8, 0x22, 0x4e, 0xdd, 0xd0, 0x9f, 0x11, 0x57,
  ]),
];

const tv = boxKeyPairFromSecretKey(patternBytes(32, 41));
const phoneKeys = boxKeyPairFromSecretKey(patternBytes(32, 42));
const tvEphemeral = boxKeyPairFromSecretKey(patternBytes(32, 43));
const reveal = patternBytes(32, 44);
const helloBody = utf8('{"k":"hello","v":1}');

const join = (...parts: Uint8Array[]): Uint8Array => {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** The scheme computed by hand from the secret keys (the refinement in RELAY 77b), not through the module. */
function handKeys(phone: BoxKeyPair = phoneKeys, ephemeral: BoxKeyPair = tvEphemeral, np: Uint8Array = reveal): { th: Uint8Array; phoneToTv: Uint8Array; tvToPhone: Uint8Array; commit: Uint8Array; sas: string } {
  const commit = sha256(join(utf8('lablo.relay.v1 commit'), np));
  const es = nacl.scalarMult(phone.secretKey, tv.publicKey);
  const ee = nacl.scalarMult(phone.secretKey, ephemeral.publicKey);
  const th = sha256(join(utf8('lablo.relay.v1'), tv.publicKey, phone.publicKey, commit, ephemeral.publicKey));
  const ikm = join(es, ee);
  const b = hkdfSha256(np, utf8('sas'), 4, th);
  const n = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
  return { th, phoneToTv: hkdfSha256(ikm, utf8('phone>tv'), 32, th), tvToPhone: hkdfSha256(ikm, utf8('tv>phone'), 32, th), commit, sas: String(n % 1000000).padStart(6, '0') };
}

/** A sealed frame made by hand: type byte, counter (uint32 LE), three bytes, the salt, then secretbox. */
function handFrame(key: Uint8Array, counter: number, body: Uint8Array, salt: Uint8Array = patternBytes(16, 9), type = 3, reserved = [0, 0, 0]): Uint8Array {
  const nonce = new Uint8Array(24);
  nonce[0] = type;
  nonce[1] = counter & 255;
  nonce[2] = (counter >>> 8) & 255;
  nonce[3] = (counter >>> 16) & 255;
  nonce[4] = (counter >>> 24) & 255;
  nonce[5] = reserved[0]!;
  nonce[6] = reserved[1]!;
  nonce[7] = reserved[2]!;
  nonce.set(salt, 8);
  return join(nonce, nacl.secretbox(body, nonce, key));
}

interface Pair {
  readonly phone: RelayPhoneSession;
  readonly tv: RelayTvSession;
  readonly open: Uint8Array;
  readonly accept: Uint8Array;
}

/** A whole handshake with the fixed keys, or fresh ones. */
function handshake(fixed = true, body: Uint8Array = helloBody): Pair {
  const start = fixed ? startRelaySession(tv.publicKey, phoneKeys, reveal) : startRelaySession(tv.publicKey);
  const accepted = fixed ? acceptRelaySession(tv, start.frame, body, tvEphemeral, patternBytes(16, 7)) : acceptRelaySession(tv, start.frame, body);
  if (accepted === null) throw new Error('the TV refused the open');
  const opened = start.accept(accepted.frame);
  if (opened === null) throw new Error('the phone refused the accept');
  return { phone: opened.session, tv: accepted.session, open: start.frame, accept: accepted.frame };
}

const counterOf = (frame: Uint8Array): number => (frame[1]! | (frame[2]! << 8) | (frame[3]! << 16) | (frame[4]! << 24)) >>> 0;

describe('the relay session (step 77b1)', () => {
  it('pins its label, sizes and number of digits by value', () => {
    expect(RELAY_SESSION_LABEL).toBe('lablo.relay.v1');
    expect(RELAY_OPEN_BYTES).toBe(65);
    expect(RELAY_SEALED_MIN_BYTES).toBe(40);
    expect(RELAY_FRAME_LIMIT_BYTES).toBe(65536);
    expect(RELAY_BODY_MAX_BYTES).toBe(65536 - 24 - 16);
    expect(RELAY_ACCEPT_BODY_MAX_BYTES).toBe(65536 - 1 - 32 - 24 - 16);
    expect(RELAY_SAS_DIGITS).toBe(6);
  });

  it('carries bodies both ways after the three handshake frames, and both sides show the same number', () => {
    const start = startRelaySession(tv.publicKey);
    const accepted = acceptRelaySession(tv, start.frame, helloBody);
    expect(accepted).not.toBeNull();
    const opened = start.accept(accepted!.frame);
    expect(opened).not.toBeNull();
    expect(opened!.body).toEqual(helloBody);
    const phone = opened!.session;
    const tvSide = accepted!.session;
    // The phone's first frame reveals its committed bytes; the TV's check gives the same number.
    expect(phone.reveal).toHaveLength(32);
    expect(phone.sas).toMatch(/^\d{6}$/);
    expect(tvSide.confirm(phone.reveal)).toBe(phone.sas);
    const up = utf8('{"k":"key","key":"OK"}');
    expect(tvSide.open(phone.seal(up))).toEqual(up);
    const down = utf8('{"k":"ack"}');
    expect(phone.open(tvSide.seal(down))).toEqual(down);
  });

  it('lays out the open frame: type 1, the phone key, the commitment to the reveal', () => {
    const start = startRelaySession(tv.publicKey, phoneKeys, reveal);
    expect(start.frame).toHaveLength(65);
    expect(start.frame[0]).toBe(1);
    expect(toHex(start.frame.subarray(1, 33))).toBe(toHex(phoneKeys.publicKey));
    expect(toHex(start.frame.subarray(33))).toBe(toHex(handKeys().commit));
  });

  it("lays out the accept frame: type 2, the TV's session key, then its first sealed frame", () => {
    const { accept } = handshake();
    const want = join(Uint8Array.of(2), tvEphemeral.publicKey, handFrame(handKeys().tvToPhone, 1, helloBody, patternBytes(16, 7)));
    expect(toHex(accept)).toBe(toHex(want));
  });

  it('derives the two keys and the number as the refinement says (the frames match a hand-made seal)', () => {
    const { phone, tv: tvSide } = handshake();
    const hand = handKeys();
    const body = utf8('{"k":"text","text":"abc"}');
    expect(toHex(phone.seal(body, patternBytes(16, 1)))).toBe(toHex(handFrame(hand.phoneToTv, 1, body, patternBytes(16, 1))));
    expect(toHex(tvSide.seal(body, patternBytes(16, 2)))).toBe(toHex(handFrame(hand.tvToPhone, 2, body, patternBytes(16, 2))));
    expect(phone.sas).toBe(hand.sas);
    expect(tvSide.confirm(reveal)).toBe(hand.sas);
    // The two directions' keys differ.
    expect(toHex(hand.phoneToTv)).not.toBe(toHex(hand.tvToPhone));
  });

  it('opens hand-made frames under each direction key, and its own under neither', () => {
    const { phone, tv: tvSide } = handshake();
    const hand = handKeys();
    const body = utf8('x');
    expect(tvSide.open(handFrame(hand.phoneToTv, 1, body))).toEqual(body);
    expect(phone.open(handFrame(hand.tvToPhone, 2, body))).toEqual(body);
    // A frame sealed toward the TV, sent back to the phone (a reflection), doesn't open.
    expect(phone.open(handFrame(hand.phoneToTv, 3, body))).toBeNull();
    expect(tvSide.open(handFrame(hand.tvToPhone, 3, body))).toBeNull();
    expect(phone.open(phone.seal(body))).toBeNull();
    expect(tvSide.open(tvSide.seal(body))).toBeNull();
  });

  it("numbers sealed frames from 1 per direction (the accept is the TV's first), with three zero bytes and a fresh salt", () => {
    const { phone, tv: tvSide, accept } = handshake();
    expect(counterOf(accept.subarray(33))).toBe(1);
    const a = phone.seal(utf8('a'));
    const b = phone.seal(utf8('b'));
    const c = tvSide.seal(utf8('c'));
    expect([a[0], b[0], c[0]]).toEqual([3, 3, 3]);
    expect([counterOf(a), counterOf(b), counterOf(c)]).toEqual([1, 2, 2]);
    for (const frame of [a, b, c]) expect([frame[5], frame[6], frame[7]]).toEqual([0, 0, 0]);
    expect(toHex(a.subarray(8, 24))).not.toBe(toHex(b.subarray(8, 24)));
    expect(a).toHaveLength(40 + 1);
    // The salt given is the salt used.
    expect(toHex(phone.seal(utf8('d'), patternBytes(16, 5)).subarray(8, 24))).toBe(toHex(patternBytes(16, 5)));
  });

  it('counts past one byte: counters 255, 256 and 65536 go little-endian into bytes 1-4, and open in that order', () => {
    const { phone, tv: tvSide } = handshake();
    const frames: Uint8Array[] = [];
    for (let i = 0; i < 65536; i++) frames.push(phone.seal(new Uint8Array(0), patternBytes(16, 3)));
    expect(toHex(frames[254]!.subarray(0, 8))).toBe('03ff000000000000');
    expect(toHex(frames[255]!.subarray(0, 8))).toBe('0300010000000000');
    expect(toHex(frames[65535]!.subarray(0, 8))).toBe('0300000100000000');
    expect(tvSide.open(frames[254]!)).toEqual(new Uint8Array(0));
    expect(tvSide.open(frames[255]!)).toEqual(new Uint8Array(0));
    expect(tvSide.open(frames[65535]!)).toEqual(new Uint8Array(0));
    expect(tvSide.open(frames[65534]!)).toBeNull();
  });

  it('opens a counter at the top of the range, and never one at 0', () => {
    const hand = handKeys();
    const { tv: tvSide } = handshake();
    expect(tvSide.open(handFrame(hand.phoneToTv, 0, utf8('zero')))).toBeNull();
    expect(tvSide.open(handFrame(hand.phoneToTv, 0xffffffff, utf8('top')))).toEqual(utf8('top'));
    expect(tvSide.open(handFrame(hand.phoneToTv, 0xfffffffe, utf8('below')))).toBeNull();
  });

  it('refuses to seal past 2^32 - 1 frames', () => {
    const { phone } = handshake();
    (phone as unknown as { sent: number }).sent = 0xfffffffe;
    expect(counterOf(phone.seal(utf8('last')))).toBe(0xffffffff);
    expect(() => phone.seal(utf8('one more'))).toThrow(RangeError);
  });

  describe('the replay guard', () => {
    it('drops a frame seen before, and one older than the last opened', () => {
      const { phone, tv: tvSide } = handshake();
      const one = phone.seal(utf8('1'));
      const two = phone.seal(utf8('2'));
      const three = phone.seal(utf8('3'));
      expect(tvSide.open(one)).toEqual(utf8('1'));
      expect(tvSide.open(one)).toBeNull();
      expect(tvSide.open(three)).toEqual(utf8('3'));
      // Two came late, after three: the counter has passed it.
      expect(tvSide.open(two)).toBeNull();
      expect(tvSide.open(three)).toBeNull();
      expect(tvSide.open(phone.seal(utf8('4')))).toEqual(utf8('4'));
    });

    it('allows gaps (the relay drops frames while a seat is empty)', () => {
      const { phone, tv: tvSide } = handshake();
      phone.seal(utf8('lost'));
      phone.seal(utf8('lost too'));
      expect(tvSide.open(phone.seal(utf8('3')))).toEqual(utf8('3'));
    });

    it('moves the counter only after the tag checks', () => {
      const { phone, tv: tvSide } = handshake();
      const hand = handKeys();
      // A forged frame with a high counter and a bad tag...
      const forged = handFrame(hand.phoneToTv, 1000, utf8('forged'));
      flip(forged, forged.length - 1, 1);
      expect(tvSide.open(forged)).toBeNull();
      // ...leaves the real frame 1 openable.
      expect(tvSide.open(phone.seal(utf8('real')))).toEqual(utf8('real'));
    });

    it("keeps the phone's guard on the TV's frames too: the accept's frame 1 can't come again", () => {
      const { phone, accept } = handshake();
      expect(phone.open(accept.subarray(33))).toBeNull();
    });
  });

  describe('tampering', () => {
    const cases: Array<[string, number]> = [
      ['the type byte', 0],
      ['the counter', 1],
      ['the counter high byte', 4],
      ['the salt', 8],
      ['the salt end', 23],
      ['the tag', 24],
      ['the tag end', 39],
      ['the ciphertext', 40],
    ];
    it.each(cases)('refuses a frame with %s changed', (_label, index) => {
      const { phone, tv: tvSide } = handshake();
      const frame = phone.seal(utf8('one'));
      const copy = frame.slice();
      flip(copy, index, 4);
      expect(tvSide.open(copy)).toBeNull();
      // The untouched frame still opens: a refusal moves nothing.
      expect(tvSide.open(frame)).toEqual(utf8('one'));
    });

    it('refuses a well-sealed frame of another type, or with the three bytes after the counter set', () => {
      const { tv: tvSide } = handshake();
      const hand = handKeys();
      // Sized so the length alone passes as that type: an accept of 73 bytes and up, an open of 65.
      const asAccept = handFrame(hand.phoneToTv, 1, new Uint8Array(40), patternBytes(16, 9), 2);
      const asOpen = handFrame(hand.phoneToTv, 2, new Uint8Array(25), patternBytes(16, 9), 1);
      expect([relayFrameType(asAccept), relayFrameType(asOpen)]).toEqual(['accept', 'open']);
      expect(tvSide.open(asAccept)).toBeNull();
      expect(tvSide.open(asOpen)).toBeNull();
      expect(tvSide.open(handFrame(hand.phoneToTv, 3, utf8('t'), patternBytes(16, 9), 3, [1, 0, 0]))).toBeNull();
      expect(tvSide.open(handFrame(hand.phoneToTv, 4, utf8('t'), patternBytes(16, 9), 3, [0, 7, 0]))).toBeNull();
      expect(tvSide.open(handFrame(hand.phoneToTv, 5, utf8('t'), patternBytes(16, 9), 3, [0, 0, 128]))).toBeNull();
      // The same counters, well formed, still open: the refusals moved nothing.
      expect(tvSide.open(handFrame(hand.phoneToTv, 1, utf8('t')))).toEqual(utf8('t'));
    });

    it('refuses frames too short to be sealed or over the relay limit', () => {
      const { phone, tv: tvSide } = handshake();
      expect(tvSide.open(phone.seal(new Uint8Array(0)).subarray(0, 39))).toBeNull();
      expect(tvSide.open(new Uint8Array(0))).toBeNull();
      const big = phone.seal(new Uint8Array(RELAY_BODY_MAX_BYTES));
      expect(big).toHaveLength(65536);
      expect(tvSide.open(join(big, Uint8Array.of(0)))).toBeNull();
      expect(tvSide.open(big)).toHaveLength(RELAY_BODY_MAX_BYTES);
    });
  });

  describe('sizes', () => {
    it('seals an empty body as a 40-byte frame, and the largest body as 65,536 bytes', () => {
      const { phone, tv: tvSide } = handshake();
      const empty = phone.seal(new Uint8Array(0));
      expect(empty).toHaveLength(40);
      expect(tvSide.open(empty)).toEqual(new Uint8Array(0));
      expect(() => phone.seal(new Uint8Array(RELAY_BODY_MAX_BYTES + 1))).toThrow(RangeError);
    });

    it("takes an accept body up to the accept's own limit", () => {
      const start = startRelaySession(tv.publicKey);
      const accepted = acceptRelaySession(tv, start.frame, new Uint8Array(RELAY_ACCEPT_BODY_MAX_BYTES));
      expect(accepted!.frame).toHaveLength(65536);
      expect(start.accept(accepted!.frame)!.body).toHaveLength(RELAY_ACCEPT_BODY_MAX_BYTES);
      expect(() => acceptRelaySession(tv, startRelaySession(tv.publicKey).frame, new Uint8Array(RELAY_ACCEPT_BODY_MAX_BYTES + 1))).toThrow(RangeError);
    });

    it('takes a salt of 16 bytes only', () => {
      const { phone } = handshake();
      expect(() => phone.seal(utf8('x'), new Uint8Array(15))).toThrow(RangeError);
      expect(() => phone.seal(utf8('x'), new Uint8Array(17))).toThrow(RangeError);
      expect(() => acceptRelaySession(tv, startRelaySession(tv.publicKey).frame, helloBody, newBoxKeyPair(), new Uint8Array(8))).toThrow(RangeError);
    });
  });

  describe('the handshake', () => {
    it('makes a fresh phone key, reveal and TV session key each time, or takes the ones given', () => {
      const one = startRelaySession(tv.publicKey);
      const two = startRelaySession(tv.publicKey);
      expect(toHex(one.frame.subarray(1, 33))).not.toBe(toHex(two.frame.subarray(1, 33)));
      expect(toHex(one.frame.subarray(33))).not.toBe(toHex(two.frame.subarray(33)));
      const a = acceptRelaySession(tv, one.frame, helloBody)!;
      const b = acceptRelaySession(tv, one.frame, helloBody)!;
      expect(toHex(a.frame.subarray(1, 33))).not.toBe(toHex(b.frame.subarray(1, 33)));
      expect(sameBytes(startRelaySession(tv.publicKey, phoneKeys, reveal).frame, startRelaySession(tv.publicKey, phoneKeys, reveal).frame)).toBe(true);
    });

    it("accepts once: a second accept, the same or another, gives nothing", () => {
      const start = startRelaySession(tv.publicKey);
      const accepted = acceptRelaySession(tv, start.frame, helloBody)!;
      expect(start.accept(accepted.frame)).not.toBeNull();
      expect(start.accept(accepted.frame)).toBeNull();
      expect(start.accept(acceptRelaySession(tv, start.frame, helloBody)!.frame)).toBeNull();
    });

    it("isn't used up by an accept that doesn't open (another phone's, or a stale one)", () => {
      const start = startRelaySession(tv.publicKey);
      const other = startRelaySession(tv.publicKey);
      expect(start.accept(acceptRelaySession(tv, other.frame, helloBody)!.frame)).toBeNull();
      const stale = acceptRelaySession(tv, start.frame, helloBody)!.frame.slice();
      flip(stale, stale.length - 1, 1);
      expect(start.accept(stale)).toBeNull();
      expect(start.accept(acceptRelaySession(tv, start.frame, helloBody)!.frame)).not.toBeNull();
    });

    it("binds the accept to the TV's session key: a changed key doesn't open", () => {
      const start = startRelaySession(tv.publicKey);
      const frame = acceptRelaySession(tv, start.frame, helloBody)!.frame.slice();
      flip(frame, 5, 2);
      expect(start.accept(frame)).toBeNull();
    });

    it('binds the session to the open: a changed commitment or phone key gives other keys', () => {
      const start = startRelaySession(tv.publicKey, phoneKeys, reveal);
      for (const index of [1, 20, 33, 64]) {
        const open = start.frame.slice();
        flip(open, index, 1);
        const accepted = acceptRelaySession(tv, open, helloBody);
        if (accepted !== null) expect(start.accept(accepted.frame)).toBeNull();
      }
      expect(start.accept(acceptRelaySession(tv, start.frame, helloBody)!.frame)).not.toBeNull();
    });

    it("needs the TV's secret key: an accept from another TV key doesn't open", () => {
      const start = startRelaySession(tv.publicKey);
      expect(start.accept(acceptRelaySession(newBoxKeyPair(), start.frame, helloBody)!.frame)).toBeNull();
    });

    it("keeps a replayed open from bringing back the old session's frames", () => {
      const first = handshake();
      const recorded = first.phone.seal(utf8('{"k":"edit"}'));
      // The relay sends the recorded open again: the TV answers with a new session key...
      const again = acceptRelaySession(tv, first.open, helloBody)!;
      // ...so the recorded frame doesn't open in the new session.
      expect(again.session.open(recorded)).toBeNull();
      expect(first.tv.open(recorded)).toEqual(utf8('{"k":"edit"}'));
    });

    it("keeps sessions apart: one phone's frame doesn't open in another's session", () => {
      const a = handshake(false);
      const b = handshake(false);
      expect(b.tv.open(a.phone.seal(utf8('a')))).toBeNull();
      expect(b.phone.open(a.tv.seal(utf8('a')))).toBeNull();
    });

    it.each(LOW_ORDER.map((key, i) => [i, key] as const))('refuses low-order key %i: as the phone key, the TV session key and the TV key', (_i, key) => {
      const open = join(Uint8Array.of(1), key, sha256(reveal));
      expect(acceptRelaySession(tv, open, helloBody)).toBeNull();
      const start = startRelaySession(tv.publicKey);
      const good = acceptRelaySession(tv, start.frame, helloBody)!.frame;
      expect(start.accept(join(Uint8Array.of(2), key, good.subarray(33)))).toBeNull();
      expect(start.accept(good)).not.toBeNull();
      expect(() => startRelaySession(key)).toThrow(RangeError);
    });

    it('refuses an accept with a low-order session key even when its frame was sealed for it (whoever holds the room key)', () => {
      const start = startRelaySession(tv.publicKey, phoneKeys, reveal);
      const es = nacl.scalarMult(tv.secretKey, phoneKeys.publicKey);
      const acceptWith = (ephemeralPk: Uint8Array, ee: Uint8Array): Uint8Array => {
        const th = sha256(join(utf8('lablo.relay.v1'), tv.publicKey, phoneKeys.publicKey, handKeys().commit, ephemeralPk));
        const tvToPhone = hkdfSha256(join(es, ee), utf8('tv>phone'), 32, th);
        return join(Uint8Array.of(2), ephemeralPk, handFrame(tvToPhone, 1, helloBody));
      };
      for (const key of LOW_ORDER) expect(start.accept(acceptWith(key, new Uint8Array(32)))).toBeNull();
      // The same construction with a real session key opens (so the refusals above are the key's).
      expect(start.accept(acceptWith(tvEphemeral.publicKey, nacl.scalarMult(tvEphemeral.secretKey, phoneKeys.publicKey)))!.body).toEqual(helloBody);
    });

    it('takes a shared secret that only starts with zero bytes (only all zeros is refused)', () => {
      let seed = 1;
      while (nacl.scalarMult(patternBytes(32, seed), tv.publicKey)[0] !== 0) seed++;
      const phone = boxKeyPairFromSecretKey(patternBytes(32, seed));
      const start = startRelaySession(tv.publicKey, phone, reveal);
      const accepted = acceptRelaySession(tv, start.frame, helloBody)!;
      expect(start.accept(accepted.frame)!.body).toEqual(helloBody);
    });

    it("keeps its own copy of the commitment: the caller may reuse the open's buffer", () => {
      const start = startRelaySession(tv.publicKey, phoneKeys, reveal);
      const open = start.frame.slice();
      const accepted = acceptRelaySession(tv, open, helloBody)!;
      open.fill(0);
      expect(accepted.session.confirm(reveal)).toBe(start.accept(accepted.frame)!.session.sas);
    });

    it('refuses an open of the wrong type or length', () => {
      const start = startRelaySession(tv.publicKey);
      const wrongType = start.frame.slice();
      wrongType[0] = 3;
      expect(acceptRelaySession(tv, wrongType, helloBody)).toBeNull();
      expect(acceptRelaySession(tv, start.frame.subarray(0, 64), helloBody)).toBeNull();
      expect(acceptRelaySession(tv, join(start.frame, Uint8Array.of(0)), helloBody)).toBeNull();
    });

    it('refuses an accept of the wrong type or too short', () => {
      const start = startRelaySession(tv.publicKey);
      const frame = acceptRelaySession(tv, start.frame, helloBody)!.frame;
      const wrongType = frame.slice();
      wrongType[0] = 1;
      expect(start.accept(wrongType)).toBeNull();
      expect(start.accept(frame.subarray(0, 72))).toBeNull();
      expect(start.accept(frame)).not.toBeNull();
    });

    it('checks key and reveal lengths', () => {
      expect(() => startRelaySession(new Uint8Array(31))).toThrow(RangeError);
      expect(() => startRelaySession(tv.publicKey, phoneKeys, new Uint8Array(31))).toThrow(RangeError);
      expect(() => startRelaySession(tv.publicKey, { publicKey: phoneKeys.publicKey, secretKey: new Uint8Array(31) })).toThrow(RangeError);
      const open = startRelaySession(tv.publicKey).frame;
      expect(() => acceptRelaySession({ publicKey: tv.publicKey, secretKey: new Uint8Array(31) }, open, helloBody)).toThrow(RangeError);
      expect(() => acceptRelaySession(tv, open, helloBody, { publicKey: tvEphemeral.publicKey, secretKey: new Uint8Array(33) })).toThrow(RangeError);
    });
  });

  describe('the number', () => {
    it("is the TV's only for the reveal the phone committed to", () => {
      const { tv: tvSide, phone } = handshake();
      expect(tvSide.confirm(reveal)).toBe(phone.sas);
      const wrong = reveal.slice();
      flip(wrong, 31, 1);
      expect(tvSide.confirm(wrong)).toBeNull();
      flip(wrong, 31, 1);
      flip(wrong, 0, 128);
      expect(tvSide.confirm(wrong)).toBeNull();
      expect(tvSide.confirm(reveal.subarray(0, 31))).toBeNull();
      expect(tvSide.confirm(join(reveal, Uint8Array.of(0)))).toBeNull();
      // Asking again with the right bytes still answers.
      expect(tvSide.confirm(reveal)).toBe(phone.sas);
    });

    it('compares the whole commitment: a reveal whose commitment matches C in its first or last byte only is refused', () => {
      const { tv: tvSide } = handshake();
      const commit = handKeys().commit;
      const commitOf = (np: Uint8Array): Uint8Array => sha256(join(utf8('lablo.relay.v1 commit'), np));
      // (patternBytes repeats every 256 seeds: the candidates are hashes of a count.)
      for (const at of [0, 31]) {
        let seed = 0;
        while (commitOf(sha256(utf8(`near ${seed}`)))[at] !== commit[at]) seed++;
        const near = sha256(utf8(`near ${seed}`));
        expect(toHex(commitOf(near))).not.toBe(toHex(commit));
        expect(tvSide.confirm(near)).toBeNull();
      }
    });

    it('keeps six digits when it starts with zeros', () => {
      let found = '';
      for (let seed = 100; seed < 400 && found === ''; seed++) {
        const np = patternBytes(32, seed);
        const start = startRelaySession(tv.publicKey, phoneKeys, np);
        const accepted = acceptRelaySession(tv, start.frame, helloBody, tvEphemeral)!;
        const opened = start.accept(accepted.frame)!;
        expect(opened.session.sas).toBe(handKeys(phoneKeys, tvEphemeral, np).sas);
        expect(accepted.session.confirm(np)).toBe(opened.session.sas);
        if (opened.session.sas.startsWith('0')) found = opened.session.sas;
      }
      expect(found).toMatch(/^0\d{5}$/);
    });

    it('differs between sessions (a fresh TV session key changes it)', () => {
      const seen = new Set<string>();
      for (let i = 0; i < 8; i++) seen.add(handshake(false).phone.sas);
      expect(seen.size).toBeGreaterThan(4);
    });

    it("tells a server in the middle apart: its own TV key gives the phone another number", () => {
      // The typed-code path: the server gives the phone its own key, and talks to the real TV itself.
      const middle = boxKeyPairFromSecretKey(patternBytes(32, 45));
      const phoneStart = startRelaySession(middle.publicKey, phoneKeys, reveal);
      const towardPhone = acceptRelaySession(middle, phoneStart.frame, helloBody, tvEphemeral)!;
      const phone = phoneStart.accept(towardPhone.frame)!.session;
      const towardTv = startRelaySession(tv.publicKey, boxKeyPairFromSecretKey(patternBytes(32, 46)), reveal);
      const tvSide = acceptRelaySession(tv, towardTv.frame, helloBody, tvEphemeral)!.session;
      expect(tvSide.confirm(reveal)).not.toBe(phone.sas);
    });
  });

  describe('relayFrameType', () => {
    it('names our three frames by their first byte and size', () => {
      const { open, accept, phone } = handshake();
      expect(relayFrameType(open)).toBe('open');
      expect(relayFrameType(accept)).toBe('accept');
      expect(relayFrameType(phone.seal(new Uint8Array(0)))).toBe('sealed');
    });

    it('names nothing else', () => {
      const { open, accept, phone } = handshake();
      const sealed = phone.seal(new Uint8Array(0));
      expect(relayFrameType(open.subarray(0, 64))).toBeNull();
      expect(relayFrameType(join(open, Uint8Array.of(0)))).toBeNull();
      expect(relayFrameType(accept.subarray(0, 72))).toBe(null);
      expect(relayFrameType(accept.subarray(0, 73))).toBe('accept');
      expect(relayFrameType(sealed.subarray(0, 39))).toBeNull();
      expect(relayFrameType(join(sealed, new Uint8Array(65536 - 40)))).toBe('sealed');
      expect(relayFrameType(join(sealed, new Uint8Array(65536 - 39)))).toBeNull();
      expect(relayFrameType(join(accept, new Uint8Array(65536 - accept.length + 1)))).toBeNull();
      expect(relayFrameType(new Uint8Array(0))).toBeNull();
      for (const type of [0, 4, 255]) {
        const frame = sealed.slice();
        frame[0] = type;
        expect(relayFrameType(frame)).toBeNull();
      }
    });
  });
});

describe("a helper's proof (step 79b2a)", () => {
  /** The phone's helper key pair for this TV (79a3's record), not its key for the session. */
  const helper = boxKeyPairFromSecretKey(patternBytes(32, 45));
  const other = boxKeyPairFromSecretKey(patternBytes(32, 46));

  /** HMAC-SHA256 under X25519(helper secret, T) over the label and th, with Node's HMAC: never through the module. */
  function handProof(helperSecret: Uint8Array, th: Uint8Array): Uint8Array {
    const shared = nacl.scalarMult(helperSecret, tv.publicKey);
    return new Uint8Array(createHmac('sha256', shared).update(join(utf8('lablo.helper.proof'), th)).digest());
  }

  it('pins its label by value', () => {
    expect(RELAY_HELPER_PROOF_LABEL).toBe('lablo.helper.proof');
  });

  it("is HMAC-SHA256 under X25519(the helper's secret, T) over the label and the session's th, on both sides", () => {
    const { phone, tv: tvSide } = handshake();
    const proof = phone.helperProof(helper.secretKey);
    expect(toHex(proof)).toBe(toHex(handProof(helper.secretKey, handKeys().th)));
    expect(proof.length).toBe(32);
    expect(tvSide.checkHelper(helper.publicKey, proof)).toBe(true);
  });

  it('holds for fresh keys too', () => {
    const fresh = newBoxKeyPair();
    const { phone, tv: tvSide } = handshake(false);
    expect(tvSide.checkHelper(fresh.publicKey, phone.helperProof(fresh.secretKey))).toBe(true);
  });

  it("can't be carried into another session: each session's th makes its own", () => {
    const first = handshake(false);
    const second = handshake(false);
    const proof = first.phone.helperProof(helper.secretKey);
    expect(toHex(second.phone.helperProof(helper.secretKey))).not.toBe(toHex(proof));
    expect(second.tv.checkHelper(helper.publicKey, proof)).toBe(false);
    expect(first.tv.checkHelper(helper.publicKey, proof)).toBe(true);
  });

  it("refuses another helper's proof for this key, and this proof for another key", () => {
    const { phone, tv: tvSide } = handshake();
    expect(tvSide.checkHelper(helper.publicKey, phone.helperProof(other.secretKey))).toBe(false);
    expect(tvSide.checkHelper(other.publicKey, phone.helperProof(helper.secretKey))).toBe(false);
    expect(tvSide.checkHelper(other.publicKey, phone.helperProof(other.secretKey))).toBe(true);
  });

  it('refuses a proof with any bit changed, and one of the wrong length, without throwing', () => {
    const { phone, tv: tvSide } = handshake();
    const proof = phone.helperProof(helper.secretKey);
    for (const [index, mask] of [
      [0, 1],
      [15, 0x80],
      [31, 1],
      [31, 0x80],
    ] as const) {
      const changed = proof.slice();
      flip(changed, index, mask);
      expect(tvSide.checkHelper(helper.publicKey, changed)).toBe(false);
    }
    expect(tvSide.checkHelper(helper.publicKey, proof.subarray(0, 31))).toBe(false);
    expect(tvSide.checkHelper(helper.publicKey, join(proof, Uint8Array.of(0)))).toBe(false);
    expect(tvSide.checkHelper(helper.publicKey, new Uint8Array(0))).toBe(false);
    expect(tvSide.checkHelper(helper.publicKey, proof)).toBe(true);
  });

  it("refuses a helper key of the wrong length, and one of low order even with the proof anyone could make for it", () => {
    const { tv: tvSide } = handshake();
    const th = handKeys().th;
    // X25519 with a low-order key is all zeros, so this proof needs no secret.
    const zeroProof = new Uint8Array(createHmac('sha256', new Uint8Array(32)).update(join(utf8('lablo.helper.proof'), th)).digest());
    for (const key of LOW_ORDER) expect(tvSide.checkHelper(key, zeroProof)).toBe(false);
    expect(tvSide.checkHelper(helper.publicKey.subarray(0, 31), handProof(helper.secretKey, th))).toBe(false);
    expect(tvSide.checkHelper(join(helper.publicKey, Uint8Array.of(0)), handProof(helper.secretKey, th))).toBe(false);
  });

  it("isn't the session's own keys or number", () => {
    const { phone } = handshake();
    const proof = toHex(phone.helperProof(helper.secretKey));
    const keys = handKeys();
    expect([toHex(keys.phoneToTv), toHex(keys.tvToPhone), toHex(keys.th)]).not.toContain(proof);
  });

  it("takes a helper secret of 32 bytes only", () => {
    const { phone } = handshake();
    expect(() => phone.helperProof(new Uint8Array(31))).toThrow(RangeError);
    expect(() => phone.helperProof(new Uint8Array(33))).toThrow(RangeError);
  });

  it("is in crypto's index", () => {
    expect(index.RELAY_HELPER_PROOF_LABEL).toBe(RELAY_HELPER_PROOF_LABEL);
  });
});
