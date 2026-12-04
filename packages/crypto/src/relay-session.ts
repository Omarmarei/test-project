/**
 * The relay's sealed session (ADR-017, RELAY step 77b1): a phone and a TV talk through
 * `apps/relay`, which forwards their binary frames without reading them. This module makes the
 * frames: a three-frame handshake, then frames sealed under one key per direction, numbered, with
 * a replay guard. The relay sees only these bytes.
 *
 *   T  the TV's room key (X25519): the QR's fragment carries it, or our server on the typed-code path
 *   P  the phone's key for this session        E  the TV's key for this session
 *   Np 32 random bytes the phone commits to    C = sha256("lablo.relay.v1 commit" ‖ Np)
 *
 *   open    phone → TV   01 ‖ P ‖ C                                     65 bytes
 *   accept  TV → phone   02 ‖ E ‖ the TV's first sealed frame           73 bytes and up
 *   sealed  both ways    nonce (24) ‖ secretbox(body)                   40 bytes and up
 *
 *   es = X25519(P, T), ee = X25519(P, E)   (an all-zero result is refused: a low-order key)
 *   th = sha256("lablo.relay.v1" ‖ T ‖ P ‖ C ‖ E)
 *   phone→TV key = HKDF-SHA256(es ‖ ee, salt th, info "phone>tv"); TV→phone key with "tv>phone"
 *   the number   = HKDF-SHA256(Np, salt th, info "sas", 4) as a big-endian uint32, mod 10^6
 *
 * A sealed frame's nonce: byte 0 the type (3), bytes 1-4 the counter (uint32, little-endian, from 1
 * per direction and session), bytes 5-7 zero, bytes 8-23 random. A frame opens only with a counter
 * above the last one opened; the counter moves only once the tag checks.
 *
 * The phone reveals Np in its first sealed frame (its hello body, `@lablo/protocol`), after it has
 * seen E. The TV's `confirm(Np)` checks it against C. The phone committed before it saw E, so a
 * server in the middle of the typed-code path, which picks its own key toward the phone, can't
 * grind the six digits: one chance in a million per try. With the QR's key, nobody is in the middle.
 *
 * A family helper (step 79b2a): T is the TV's helper key, and the phone's hello carries its helper
 * public key H and a proof that it holds H's secret, bound to this session so it can't be replayed:
 *
 *   proof = HMAC-SHA256(X25519(H's secret, T), "lablo.helper.proof" ‖ th)
 *
 * The phone's `helperProof` makes it; the TV's `checkHelper(H, proof)` checks it with T's secret.
 *
 * Plain ES2017 loops: it runs on Chromium 68 (the vectors page checks it) and in Workers.
 */
import nacl from 'tweetnacl';
import { utf8 } from './bytes';
import { hkdfSha256, hmacSha256, sha256 } from './hash';
import type { BoxKeyPair } from './pairing';
import { newBoxKeyPair } from './pairing';
import { randomBytes } from './random';

/** The scheme's name, at the start of the transcript hash. */
export const RELAY_SESSION_LABEL = 'lablo.relay.v1';
/** A helper's proof's label, before th in what it MACs (step 79b2a). */
export const RELAY_HELPER_PROOF_LABEL = 'lablo.helper.proof';

const KEY_BYTES = 32;
const NONCE_BYTES = 24;
const TAG_BYTES = 16;
const SALT_BYTES = 16;
const REVEAL_BYTES = 32;

const OPEN = 1;
const ACCEPT = 2;
const SEALED = 3;

/** The open frame's length: its type byte, P and C. */
export const RELAY_OPEN_BYTES = 1 + KEY_BYTES + KEY_BYTES;
/** The shortest sealed frame: the nonce and the tag (an empty body). The relay's floor. */
export const RELAY_SEALED_MIN_BYTES = NONCE_BYTES + TAG_BYTES;
/** The longest frame the relay forwards (`@lablo/protocol`'s `RELAY_FRAME_MAX_BYTES`). */
export const RELAY_FRAME_LIMIT_BYTES = 65536;
/** The largest body a sealed frame carries. */
export const RELAY_BODY_MAX_BYTES = RELAY_FRAME_LIMIT_BYTES - RELAY_SEALED_MIN_BYTES;
/** The largest body the accept carries (its type byte and E come first). */
export const RELAY_ACCEPT_BODY_MAX_BYTES = RELAY_BODY_MAX_BYTES - 1 - KEY_BYTES;
/** The number both screens show. */
export const RELAY_SAS_DIGITS = 6;

const COUNTER_MAX = 0xffffffff;
const ACCEPT_MIN_BYTES = 1 + KEY_BYTES + RELAY_SEALED_MIN_BYTES;

export type RelayFrameType = 'open' | 'accept' | 'sealed';

/** A frame's type, from its first byte and its length; null for anything else. */
export function relayFrameType(frame: Uint8Array): RelayFrameType | null {
  const n = frame.length;
  if (n === 0 || n > RELAY_FRAME_LIMIT_BYTES) return null;
  if (frame[0] === OPEN) return n === RELAY_OPEN_BYTES ? 'open' : null;
  if (frame[0] === ACCEPT) return n >= ACCEPT_MIN_BYTES ? 'accept' : null;
  if (frame[0] === SEALED) return n >= RELAY_SEALED_MIN_BYTES ? 'sealed' : null;
  return null;
}

/** One side of a session: seals what it sends, opens what the other side sent. */
export interface RelaySession {
  /** The body as the next sealed frame. `salt` (16 bytes) is for test vectors only. */
  seal(body: Uint8Array, salt?: Uint8Array): Uint8Array;
  /**
   * The body, or null: not a sealed frame, not sealed by the other side of this session, a counter
   * not above the last one opened, or changed on the way. A refusal changes nothing.
   */
  open(frame: Uint8Array): Uint8Array | null;
}

export interface RelayPhoneSession extends RelaySession {
  /** Np: the phone's first sealed frame carries it (its hello). */
  readonly reveal: Uint8Array;
  /** The six digits to compare with the TV's. */
  readonly sas: string;
  /**
   * A helper's proof for this session (step 79b2a): HMAC-SHA256 under X25519(`helperSecretKey`, T)
   * over the label and th, 32 bytes. `helperSecretKey` is the phone's helper key for this TV (its
   * record's), T the TV's helper key; the proof holds for this session only. A RangeError for a
   * secret key that isn't 32 bytes.
   */
  helperProof(helperSecretKey: Uint8Array): Uint8Array;
}

export interface RelayTvSession extends RelaySession {
  /** The six digits when `reveal` is the one the phone committed to in its open; null otherwise. */
  confirm(reveal: Uint8Array): string | null;
  /**
   * Whether `proof` is the helper's proof for this session from the holder of `helperPublicKey`'s
   * secret (step 79b2a), checked with the room key's secret in constant time. False for a key or a
   * proof that isn't 32 bytes, and for a key of low order.
   */
  checkHelper(helperPublicKey: Uint8Array, proof: Uint8Array): boolean;
}

export interface RelayPhoneStart {
  /** The open frame to send. */
  readonly frame: Uint8Array;
  /**
   * The session and the TV's first body, from the TV's accept; null when the frame isn't an accept
   * of this open (another session's, a changed one, another TV key's). It works once; a null
   * leaves it waiting.
   */
  accept(frame: Uint8Array): { readonly session: RelayPhoneSession; readonly body: Uint8Array } | null;
}

function checkKey(key: Uint8Array, what: string): void {
  if (key.length !== KEY_BYTES) throw new RangeError(`${what} is 32 bytes`);
}

function checkPair(pair: BoxKeyPair, what: string): void {
  checkKey(pair.publicKey, `${what}'s public key`);
  checkKey(pair.secretKey, `${what}'s secret key`);
}

/** X25519, or null for an all-zero result (the other key is of low order). */
function dh(secretKey: Uint8Array, publicKey: Uint8Array): Uint8Array | null {
  const shared = nacl.scalarMult(secretKey, publicKey);
  let any = 0;
  for (let i = 0; i < shared.length; i++) any |= shared[i]!;
  return any === 0 ? null : shared;
}

/** One byte: a frame's type. */
function typeByte(type: number): Uint8Array {
  const out = new Uint8Array(1);
  out[0] = type;
  return out;
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (let i = 0; i < parts.length; i++) length += parts[i]!.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i]!, at);
    at += parts[i]!.length;
  }
  return out;
}

/** Two hashes the same, in time that doesn't depend on where they differ. */
function sameHash(a: Uint8Array, b: Uint8Array): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

function commitment(reveal: Uint8Array): Uint8Array {
  return sha256(joinBytes([utf8(`${RELAY_SESSION_LABEL} commit`), reveal]));
}

/** A helper's proof from the X25519 of its key and the TV's, over a transcript. */
function proofOf(shared: Uint8Array, th: Uint8Array): Uint8Array {
  return hmacSha256(shared, joinBytes([utf8(RELAY_HELPER_PROOF_LABEL), th]));
}

/** The six digits of a reveal under a transcript. */
function sasOf(reveal: Uint8Array, th: Uint8Array): string {
  const b = hkdfSha256(reveal, utf8('sas'), 4, th);
  const n = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
  let text = String(n % 1000000);
  while (text.length < RELAY_SAS_DIGITS) text = `0${text}`;
  return text;
}

interface SessionKeys {
  readonly th: Uint8Array;
  readonly phoneToTv: Uint8Array;
  readonly tvToPhone: Uint8Array;
}

function sessionKeys(es: Uint8Array, ee: Uint8Array, tvPk: Uint8Array, phonePk: Uint8Array, commit: Uint8Array, ephemeralPk: Uint8Array): SessionKeys {
  const th = sha256(joinBytes([utf8(RELAY_SESSION_LABEL), tvPk, phonePk, commit, ephemeralPk]));
  const ikm = joinBytes([es, ee]);
  return { th, phoneToTv: hkdfSha256(ikm, utf8('phone>tv'), KEY_BYTES, th), tvToPhone: hkdfSha256(ikm, utf8('tv>phone'), KEY_BYTES, th) };
}

/** Seals with one key and opens with the other; numbers what it seals, guards what it opens. */
class Cipher implements RelaySession {
  /** The last counter sealed. */
  private sent = 0;
  /** The last counter opened. */
  private received = 0;

  constructor(
    private readonly sendKey: Uint8Array,
    private readonly receiveKey: Uint8Array,
  ) {}

  seal(body: Uint8Array, salt: Uint8Array = randomBytes(SALT_BYTES)): Uint8Array {
    if (body.length > RELAY_BODY_MAX_BYTES) throw new RangeError(`a sealed body is at most ${RELAY_BODY_MAX_BYTES} bytes`);
    if (salt.length !== SALT_BYTES) throw new RangeError('a frame salt is 16 bytes');
    if (this.sent >= COUNTER_MAX) throw new RangeError('this session has sealed 2^32 - 1 frames: open a new one');
    const counter = this.sent + 1;
    const nonce = new Uint8Array(NONCE_BYTES);
    nonce[0] = SEALED;
    nonce[1] = counter & 255;
    nonce[2] = (counter >>> 8) & 255;
    nonce[3] = (counter >>> 16) & 255;
    nonce[4] = (counter >>> 24) & 255;
    nonce.set(salt, 8);
    const ct = nacl.secretbox(body, nonce, this.sendKey);
    this.sent = counter;
    return joinBytes([nonce, ct]);
  }

  open(frame: Uint8Array): Uint8Array | null {
    if (relayFrameType(frame) !== 'sealed') return null;
    if (frame[5] !== 0 || frame[6] !== 0 || frame[7] !== 0) return null;
    const counter = (frame[1]! | (frame[2]! << 8) | (frame[3]! << 16) | (frame[4]! << 24)) >>> 0;
    if (counter <= this.received) return null;
    const body = nacl.secretbox.open(frame.subarray(NONCE_BYTES), frame.subarray(0, NONCE_BYTES), this.receiveKey);
    if (body === null) return null;
    this.received = counter;
    return body;
  }
}

class PhoneSession extends Cipher implements RelayPhoneSession {
  private readonly th: Uint8Array;

  constructor(
    keys: SessionKeys,
    readonly reveal: Uint8Array,
    readonly sas: string,
    private readonly tvPk: Uint8Array,
  ) {
    super(keys.phoneToTv, keys.tvToPhone);
    this.th = keys.th;
  }

  helperProof(helperSecretKey: Uint8Array): Uint8Array {
    checkKey(helperSecretKey, "the helper's secret key");
    // T isn't of low order (the session started), so the X25519 is never zero.
    return proofOf(nacl.scalarMult(helperSecretKey, this.tvPk), this.th);
  }
}

class TvSession extends Cipher implements RelayTvSession {
  private readonly th: Uint8Array;

  constructor(
    keys: SessionKeys,
    private readonly commit: Uint8Array,
    private readonly tvSecretKey: Uint8Array,
  ) {
    super(keys.tvToPhone, keys.phoneToTv);
    this.th = keys.th;
  }

  confirm(reveal: Uint8Array): string | null {
    if (reveal.length !== REVEAL_BYTES || !sameHash(commitment(reveal), this.commit)) return null;
    return sasOf(reveal, this.th);
  }

  checkHelper(helperPublicKey: Uint8Array, proof: Uint8Array): boolean {
    if (helperPublicKey.length !== KEY_BYTES || proof.length !== KEY_BYTES) return false;
    const shared = dh(this.tvSecretKey, helperPublicKey);
    return shared !== null && sameHash(proofOf(shared, this.th), proof);
  }
}

/**
 * The phone starts a session with the TV's room key `tvPk`. `phone` and `reveal` are for test
 * vectors only: by default each session gets a fresh key pair and fresh bytes. Throws a RangeError
 * for a key that can't be one (the wrong length, or of low order): the phone page says the code
 * doesn't work.
 */
export function startRelaySession(tvPk: Uint8Array, phone: BoxKeyPair = newBoxKeyPair(), reveal: Uint8Array = randomBytes(REVEAL_BYTES)): RelayPhoneStart {
  checkKey(tvPk, "the TV's key");
  checkPair(phone, "the phone's key pair");
  if (reveal.length !== REVEAL_BYTES) throw new RangeError('the reveal is 32 bytes');
  const es = dh(phone.secretKey, tvPk);
  if (es === null) throw new RangeError("the TV's key is of low order");
  const commit = commitment(reveal);
  const frame = joinBytes([typeByte(OPEN), phone.publicKey, commit]);
  let accepted = false;
  return {
    frame,
    accept(acceptFrame: Uint8Array) {
      if (accepted || relayFrameType(acceptFrame) !== 'accept') return null;
      const ephemeralPk = acceptFrame.subarray(1, 1 + KEY_BYTES);
      const ee = dh(phone.secretKey, ephemeralPk);
      if (ee === null) return null;
      const keys = sessionKeys(es, ee, tvPk, phone.publicKey, commit, ephemeralPk);
      const session = new PhoneSession(keys, reveal, sasOf(reveal, keys.th), tvPk);
      const body = session.open(acceptFrame.subarray(1 + KEY_BYTES));
      if (body === null) return null;
      accepted = true;
      return { session, body };
    },
  };
}

/**
 * The TV answers a phone's open frame with its room key pair `tv`: the session, and the accept
 * frame carrying `body` (the TV's hello) as its first sealed frame. Null when `open` isn't an open
 * frame or carries a low-order key. `ephemeral` and `salt` are for test vectors only: by default
 * each session gets a fresh key pair, and the frame a fresh salt.
 */
export function acceptRelaySession(
  tv: BoxKeyPair,
  open: Uint8Array,
  body: Uint8Array,
  ephemeral: BoxKeyPair = newBoxKeyPair(),
  salt: Uint8Array = randomBytes(SALT_BYTES),
): { readonly session: RelayTvSession; readonly frame: Uint8Array } | null {
  checkPair(tv, "the TV's key pair");
  checkPair(ephemeral, "the TV's session key pair");
  if (body.length > RELAY_ACCEPT_BODY_MAX_BYTES) throw new RangeError(`the accept's body is at most ${RELAY_ACCEPT_BODY_MAX_BYTES} bytes`);
  if (relayFrameType(open) !== 'open') return null;
  const phonePk = open.subarray(1, 1 + KEY_BYTES);
  // A copy: the session keeps it, and the caller may reuse its buffer.
  const commit = new Uint8Array(open.subarray(1 + KEY_BYTES));
  const es = dh(tv.secretKey, phonePk);
  const ee = dh(ephemeral.secretKey, phonePk);
  if (es === null || ee === null) return null;
  const keys = sessionKeys(es, ee, tv.publicKey, phonePk, commit, ephemeral.publicKey);
  const session = new TvSession(keys, commit, tv.secretKey);
  const frame = joinBytes([typeByte(ACCEPT), ephemeral.publicKey, session.seal(body, salt)]);
  return { session, frame };
}
