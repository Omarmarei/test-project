// @lablo/protocol against what the rest of the code makes (RELAY step 29b2a): the two packages
// import nothing internal, so this root test holds them together. The protocol's base64url
// accepts exactly what @lablo/crypto's strict decoder accepts; crypto's wire values (the shared
// vectors' envelopes, sealed payloads, ids, hashes, signatures) parse; the size limits hold for
// real ciphertexts; the licence's vectors make requests and tokens the protocol accepts (steps 70b
// and 70c: the TV's keys, the token, the household and its sealed seat labels);
// the relay session's frames fit the relay's frame sizes (step 77b1), and the relay's bodies go
// through a real session as JSON in UTF-8 (step 77b2);
// and the telemetry schema's lists are the app's own types.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DeviceTier } from '@lablo/core';
import type { CryptoVectors } from '@lablo/crypto/check-vectors';
import { SAMPLES } from '@lablo/protocol/check-samples';
import type { RelayRow } from '@lablo/protocol/relay-frames';
import * as frames from '@lablo/protocol/relay-frames';
import { SYNC_CT_MAX_BYTES, SYNC_ENVELOPE_MAX_BYTES, SYNC_SECTIONS, syncEnvelopeSchema, syncPullRequestSchema, syncPushRequestSchema, syncSlotId } from '@lablo/protocol/sync';
import {
  BACKUP_KDF,
  RELAY_ACCEPT_BODY_MAX_BYTES,
  RELAY_BODY_MAX_BYTES,
  RELAY_FRAME_LIMIT_BYTES,
  RELAY_OPEN_BYTES,
  RELAY_SEALED_MIN_BYTES,
  acceptRelaySession,
  startRelaySession,
  blocklistHash,
  fromBase64Url,
  newBoxKeyPair,
  randomBytes,
  sealBackup,
  sealPairPayload,
  sealSeatLabel,
  signDetached,
  sha256,
  signKeyPairFromSeed,
  newListId,
  sealSection,
  sourceSid,
  syncKeys,
  toBase64Url,
  tokenHash,
  utf8,
  verifyLicenceToken,
} from '@lablo/crypto';
import { isSourceId, parseContentKey } from '@lablo/core';
import type { Container, PlaybackErrorKind, PlayerEngine, PlayMode } from '@lablo/player';
import type { TelemetryEvent } from '@lablo/protocol';
import {
  BACKUP_CT_MAX_BYTES,
  BACKUP_KDF_NAME,
  backupEnvelopeSchema,
  base64UrlRange,
  bytes16,
  bytes32,
  householdSeatRequestSchema,
  LICENCE_DEV_SEED_LABEL,
  licenceCheckRequestSchema,
  licenceTokenDocSchema,
  licenceTokenResponseSchema,
  lookupIdSchema,
  nonce24,
  PAIR_PAYLOAD_MAX_BYTES,
  pairCreateRequestSchema,
  RELAY_FRAME_MAX_BYTES,
  RELAY_FRAME_MIN_BYTES,
  SEAT_LABEL_MAX_BYTES,
  sealedLabelSchema,
  sealedPayloadSchema,
  signature64,
  writeTokenSchema,
} from '@lablo/protocol';
import { describe, expect, it } from 'vitest';

const VECTORS = JSON.parse(readFileSync(join(import.meta.dirname, '../packages/crypto/test/vectors.json'), 'utf8')) as CryptoVectors & {
  readonly ed25519: ReadonlyArray<{ readonly signature: string }>;
  readonly blocklist: ReadonlyArray<{ readonly hash: string }>;
};

const fromHex = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const anyLength = base64UrlRange(0, 4096);

/** A small deterministic generator: the cases are the same on every run. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('base64url: protocol and crypto agree', () => {
  it("accepts crypto's encoding of every length, and the fixed sizes only at their length", () => {
    for (let length = 0; length <= 100; length++) {
      const text = toBase64Url(randomBytes(length));
      expect([length, anyLength.safeParse(text).success]).toEqual([length, true]);
      expect([length, bytes16.safeParse(text).success]).toEqual([length, length === 16]);
      expect([length, nonce24.safeParse(text).success]).toEqual([length, length === 24]);
      expect([length, bytes32.safeParse(text).success]).toEqual([length, length === 32]);
      expect([length, signature64.safeParse(text).success]).toEqual([length, length === 64]);
    }
  });

  it("takes at each fixed size exactly the last characters crypto's decoder takes", () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (const [schema, bytes] of [
      [bytes16, 16],
      [nonce24, 24],
      [bytes32, 32],
      [signature64, 64],
    ] as const) {
      const chars = Math.ceil((bytes * 4) / 3);
      let taken = 0;
      for (const last of alphabet) {
        const text = 'A'.repeat(chars - 1) + last;
        const decoded = fromBase64Url(text);
        expect([bytes, last, schema.safeParse(text).success]).toEqual([bytes, last, decoded !== null && decoded.length === bytes]);
        if (decoded !== null) taken++;
      }
      // 64 when no bits are unused, 16 with 2 unused bits, 4 with 4.
      expect([bytes, taken]).toEqual([bytes, { 16: 4, 24: 64, 32: 16, 64: 4 }[bytes]]);
    }
  });

  it("refuses every string crypto's vectors refuse", () => {
    expect(VECTORS.base64urlInvalid.length).toBeGreaterThan(10);
    for (const text of VECTORS.base64urlInvalid) expect([text, anyLength.safeParse(text).success]).toEqual([text, false]);
  });

  it('gives the same verdict as fromBase64Url on 20,000 short strings', () => {
    const alphabet = 'AQgwBEcd09-_+/= ';
    const random = generator(29);
    let accepted = 0;
    for (let i = 0; i < 20000; i++) {
      let text = '';
      const length = Math.floor(random() * 10);
      for (let j = 0; j < length; j++) text += alphabet[Math.floor(random() * alphabet.length)];
      const crypto = fromBase64Url(text) !== null;
      expect([text, anyLength.safeParse(text).success]).toEqual([text, crypto]);
      if (crypto) accepted++;
    }
    // Both verdicts came up often enough to mean something.
    expect(accepted).toBeGreaterThan(1000);
    expect(accepted).toBeLessThan(19000);
  });
});

describe("crypto's wire values parse", () => {
  it('the backup chain: lookup id, write token and its hash, the envelope', () => {
    expect(BACKUP_KDF).toBe(BACKUP_KDF_NAME);
    for (const backup of VECTORS.backup) {
      expect(lookupIdSchema.safeParse(backup.lookupId).success).toBe(true);
      expect(writeTokenSchema.safeParse(backup.writeToken).success).toBe(true);
      expect(bytes32.safeParse(backup.writeTokenHash).success).toBe(true);
      expect(backupEnvelopeSchema.parse(backup.envelope)).toEqual(backup.envelope);
    }
  });

  it("the pairing payload and the TV's key", () => {
    for (const pairing of VECTORS.pairing) {
      expect(sealedPayloadSchema.parse(pairing.sealed)).toEqual(pairing.sealed);
      expect(pairCreateRequestSchema.safeParse({ tvPk: toBase64Url(fromHex(pairing.tvPublicKey)) }).success).toBe(true);
    }
  });

  it('signatures, blocklist hashes and token hashes', () => {
    for (const { signature } of VECTORS.ed25519) expect(signature64.safeParse(toBase64Url(fromHex(signature))).success).toBe(true);
    for (const { hash } of VECTORS.blocklist) expect(bytes32.safeParse(hash).success).toBe(true);
    const keys = signKeyPairFromSeed(randomBytes(32));
    expect(signature64.safeParse(toBase64Url(signDetached(utf8('{"v":1}'), keys.secretKey))).success).toBe(true);
    expect(bytes32.safeParse(blocklistHash('salt-of-sixteen-', 'example.test')).success).toBe(true);
    expect(bytes32.safeParse(tokenHash(toBase64Url(randomBytes(32)))).success).toBe(true);
  });
});

describe("the licence's vectors speak the protocol (ADR-016, step 70b)", () => {
  it("each TV's tvId and secret make a check request; the hashes are the server's bytes32", () => {
    expect(VECTORS.licence.length).toBeGreaterThan(1);
    for (const licence of VECTORS.licence) {
      const request = { tvId: licence.tvId, secret: licence.secret, platform: 'tizen', appVersion: '1.1.0' };
      expect(licenceCheckRequestSchema.parse(request)).toEqual(request);
      expect(bytes32.safeParse(licence.tvIdHash).success).toBe(true);
      expect(bytes32.safeParse(licence.secretHash).success).toBe(true);
    }
  });

  it("each token is an answer the TV takes: a signed doc for one of the vectors' TVs", () => {
    const tvIdHashes = VECTORS.licence.map((licence) => licence.tvIdHash);
    const states: string[] = [];
    for (const token of VECTORS.licenceToken) {
      const answer = licenceTokenResponseSchema.parse({ doc: token.doc, sig: token.sig });
      expect(verifyLicenceToken(answer, [token.publicKey])).toBe(true);
      const doc = licenceTokenDocSchema.parse(JSON.parse(token.doc));
      expect(tvIdHashes).toContain(doc.tvIdHash);
      expect(bytes32.safeParse(token.publicKey).success).toBe(true);
      states.push(doc.state);
    }
    // The first token is for the chain's TV (the backup vector's master).
    expect(JSON.parse(VECTORS.licenceToken[0]!.doc).tvIdHash).toBe(VECTORS.licence[0]!.tvIdHash);
    expect(states).toEqual(['trial', 'licensed']);
  });

  it("the second signer is the dev licence key: its seed is SHA-256 of the protocol's label", () => {
    const dev = VECTORS.licenceToken[1]!;
    expect(dev.seed).toBe(toHex(sha256(utf8(LICENCE_DEV_SEED_LABEL))));
    expect(dev.publicKey).toBe(toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey));
  });
});

describe("the household's vectors speak the protocol (ADR-016 §B, step 70c)", () => {
  it('each household with a TV makes a create or join request; the auth hash is bytes32', () => {
    expect(VECTORS.household.length).toBeGreaterThan(1);
    const tv = VECTORS.licence[0]!;
    for (const household of VECTORS.household) {
      const request = { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', householdId: household.householdId, auth: household.auth, label: household.sealedLabel };
      expect(householdSeatRequestSchema.parse(request)).toEqual(request);
      expect(bytes32.safeParse(household.authHash).success).toBe(true);
    }
  });

  it("the link envelope is a pairing payload the server takes", () => {
    for (const link of VECTORS.householdLink) expect(sealedPayloadSchema.parse(link.sealed)).toEqual(link.sealed);
  });

  it("a label of the protocol's largest size seals into an accepted label; one byte more does not", () => {
    const labelKey = randomBytes(32);
    // 40 Arabic letters of 4 bytes would be the same 160; here 160 one-byte characters.
    expect(sealedLabelSchema.safeParse(sealSeatLabel('a'.repeat(SEAT_LABEL_MAX_BYTES), labelKey)).success).toBe(true);
    const over = sealedLabelSchema.safeParse(sealSeatLabel('a'.repeat(SEAT_LABEL_MAX_BYTES + 1), labelKey));
    expect(over.error?.issues.map((i) => `${i.code}@${i.path.join('.')}`)).toEqual(['too_big@ct']);
  });
});

describe("sync's vectors speak the protocol (ADR-018, step 80b1)", () => {
  it("crypto's syncKeys takes every protocol section, and the vectors' sections are the protocol's", () => {
    const keys = syncKeys(randomBytes(32), SYNC_SECTIONS);
    expect(Object.keys(keys.slots)).toEqual([...SYNC_SECTIONS]);
    for (const v of VECTORS.sync) expect(v.sections).toEqual([...SYNC_SECTIONS]);
  });

  it('each slot is a slot id, each sealed section an envelope, and they make a pull and a push the server takes', () => {
    const tv = VECTORS.licence[0]!;
    for (let i = 0; i < VECTORS.sync.length; i++) {
      const v = VECTORS.sync[i]!;
      const household = VECTORS.household[i]!;
      for (const slot of Object.values(v.slots)) expect(syncSlotId.safeParse(slot).success).toBe(true);
      const proof = { tvId: tv.tvId, secret: tv.secret, householdId: household.householdId, auth: household.auth };
      const have: Record<string, number> = {};
      const pushed: Record<string, { base: number; envelope: unknown }> = {};
      for (const sealed of v.sealed) {
        expect(syncEnvelopeSchema.parse(sealed.envelope)).toEqual(sealed.envelope);
        have[v.slots[sealed.section]!] = 1;
        pushed[v.slots[sealed.section]!] = { base: 1, envelope: sealed.envelope };
      }
      expect(syncPullRequestSchema.parse({ ...proof, have })).toEqual({ ...proof, have });
      expect(syncPushRequestSchema.parse({ ...proof, slots: pushed })).toEqual({ ...proof, slots: pushed });
    }
  });

  it("a source's and a list's household ids are source ids, and content keys carry them", () => {
    const ids = [...VECTORS.sync.flatMap((v) => [...v.sources, ...v.guides].map((s) => s.sid)), newListId(), sourceSid(randomBytes(32), 'http://list.example.test/a.m3u')];
    for (const id of ids) {
      expect(isSourceId(id)).toBe(true);
      expect(frames.relaySourceId.safeParse(id).success).toBe(true);
      expect(parseContentKey(`x:${id}:live:123`)).not.toBeNull();
    }
  });
});

describe('the size limits hold for real ciphertexts', () => {
  it('the largest section seals into an accepted envelope that fits 512 KB; one byte more does not', () => {
    const key = randomBytes(32);
    const plainMax = SYNC_CT_MAX_BYTES - 16;
    const largest = sealSection(new Uint8Array(plainMax), key);
    expect(syncEnvelopeSchema.safeParse(largest).success).toBe(true);
    expect(JSON.stringify(largest).length).toBeLessThanOrEqual(SYNC_ENVELOPE_MAX_BYTES);
    const over = syncEnvelopeSchema.safeParse(sealSection(new Uint8Array(plainMax + 1), key));
    expect(over.error?.issues.map((i) => `${i.code}@${i.path.join('.')}`)).toEqual(['too_big@ct']);
  });

  it('the largest pairing payload seals into an accepted body; one byte more does not', () => {
    const tv = newBoxKeyPair();
    const largest = sealPairPayload(new Uint8Array(PAIR_PAYLOAD_MAX_BYTES), tv.publicKey);
    expect(sealedPayloadSchema.safeParse(largest).success).toBe(true);
    const over = sealPairPayload(new Uint8Array(PAIR_PAYLOAD_MAX_BYTES + 1), tv.publicKey);
    expect(sealedPayloadSchema.safeParse(over).error?.issues.map((i) => `${i.code}@${i.path.join('.')}`)).toEqual(['too_big@ct']);
  });

  it('the largest backup seals into an accepted envelope; one byte more does not', () => {
    const encKey = randomBytes(32);
    const plainMax = BACKUP_CT_MAX_BYTES - 16;
    expect(backupEnvelopeSchema.safeParse(sealBackup(new Uint8Array(plainMax), encKey)).success).toBe(true);
    const over = backupEnvelopeSchema.safeParse(sealBackup(new Uint8Array(plainMax + 1), encKey));
    expect(over.error?.issues.map((i) => `${i.code}@${i.path.join('.')}`)).toEqual(['too_big@ct']);
    // And the whole envelope fits the route's 512 KB body.
    expect(JSON.stringify(sealBackup(new Uint8Array(plainMax), encKey)).length).toBeLessThanOrEqual(524288);
  });
});

/** True only when A and B are the same set of values. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Play = Extract<TelemetryEvent, { kind: 'play_result' }>;
type AppStart = Extract<TelemetryEvent, { kind: 'app_start' }>;

describe("the relay session's frames fit the relay (ADR-017, step 77b1)", () => {
  it("crypto's sizes are the relay's: the floor is an empty sealed frame, the limit the same number", () => {
    expect(RELAY_SEALED_MIN_BYTES).toBe(RELAY_FRAME_MIN_BYTES);
    expect(RELAY_FRAME_LIMIT_BYTES).toBe(RELAY_FRAME_MAX_BYTES);
    expect(RELAY_OPEN_BYTES).toBeGreaterThanOrEqual(RELAY_FRAME_MIN_BYTES);
  });

  it('every frame a session makes is one the relay forwards: from the empty body to the largest', () => {
    const tv = newBoxKeyPair();
    const start = startRelaySession(tv.publicKey);
    const inRange = (frame: Uint8Array): boolean => frame.length >= RELAY_FRAME_MIN_BYTES && frame.length <= RELAY_FRAME_MAX_BYTES;
    expect(inRange(start.frame)).toBe(true);
    const small = acceptRelaySession(tv, start.frame, new Uint8Array(0))!;
    const large = acceptRelaySession(tv, start.frame, new Uint8Array(RELAY_ACCEPT_BODY_MAX_BYTES))!;
    expect(inRange(small.frame) && inRange(large.frame)).toBe(true);
    expect(large.frame).toHaveLength(RELAY_FRAME_MAX_BYTES);
    const empty = small.session.seal(new Uint8Array(0));
    const full = small.session.seal(new Uint8Array(RELAY_BODY_MAX_BYTES));
    expect(empty).toHaveLength(RELAY_FRAME_MIN_BYTES);
    expect(full).toHaveLength(RELAY_FRAME_MAX_BYTES);
  });
});

describe("the relay's bodies over a real session (ADR-017, step 77b2)", () => {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  const encode = (body: unknown): Uint8Array => utf8(JSON.stringify(body));
  const valid = (schema: string): typeof SAMPLES => SAMPLES.filter((s) => s.schema === schema && s.issues.length === 0);
  /** A phone and a TV joined, the TV's hello in the accept. */
  function joined(hello: unknown = { k: 'hello', v: 1, lang: 'ar' }) {
    const tv = newBoxKeyPair();
    const start = startRelaySession(tv.publicKey);
    const accepted = acceptRelaySession(tv, start.frame, encode(hello))!;
    const phone = start.accept(accepted.frame)!;
    return { tv: accepted.session, phone: phone.session, hello: phone.body };
  }
  /** Where `needle` starts in `haystack`, or -1. */
  function find(haystack: Uint8Array, needle: Uint8Array): number {
    for (let i = 0; i + needle.length <= haystack.length; i++) {
      let j = 0;
      while (j < needle.length && haystack[i + j] === needle[j]) j++;
      if (j === needle.length) return i;
    }
    return -1;
  }

  it("protocol's body sizes are crypto's", () => {
    expect(frames.RELAY_BODY_MAX_BYTES).toBe(RELAY_BODY_MAX_BYTES);
    expect(frames.RELAY_ACCEPT_BODY_MAX_BYTES).toBe(RELAY_ACCEPT_BODY_MAX_BYTES);
  });

  it('every valid body of each direction goes object, JSON, UTF-8, sealed, opened, text, read', () => {
    const { tv, phone, hello } = joined();
    expect(frames.readTvBody(decoder.decode(hello))).toEqual({ k: 'hello', v: 1, lang: 'ar' });
    const phoneBodies = valid('relayPhoneBody');
    const tvBodies = valid('relayTvBody');
    expect(phoneBodies.length).toBeGreaterThan(15);
    expect(tvBodies.length).toBeGreaterThan(10);
    for (const sample of phoneBodies) {
      const body = tv.open(phone.seal(encode(sample.input)));
      expect([sample.name, frames.readPhoneBody(decoder.decode(body!))]).toEqual([sample.name, sample.output ?? sample.input]);
      // The other direction's reader refuses it, but for `bye` (the same both ways) and the hello,
      // whose TV reading drops `n` and `np`: harmless, since each direction has its own key.
      const k = (sample.input as { k: string }).k;
      if (k !== 'bye' && k !== 'hello') expect([sample.name, frames.readTvBody(decoder.decode(body!))]).toEqual([sample.name, null]);
    }
    for (const sample of tvBodies) {
      const body = phone.open(tv.seal(encode(sample.input)));
      expect([sample.name, frames.readTvBody(decoder.decode(body!))]).toEqual([sample.name, sample.output ?? sample.input]);
      if ((sample.input as { k: string }).k !== 'bye') expect([sample.name, frames.readPhoneBody(decoder.decode(body!))]).toEqual([sample.name, null]);
    }
  });

  it("the phone's hello reveals the bytes the TV confirms: the same six digits on both screens", () => {
    const { tv, phone } = joined();
    const body = frames.readPhoneBody(decoder.decode(tv.open(phone.seal(encode({ k: 'hello', n: 1, v: 1, lang: 'en', np: toBase64Url(phone.reveal) })))!));
    if (body === null || body.k !== 'hello') throw new Error('no hello');
    expect(tv.confirm(fromBase64Url(body.np)!)).toBe(phone.sas);
    expect(tv.confirm(randomBytes(32))).toBeNull();
  });

  it('the largest page relayPageRows cuts seals into a frame the relay forwards, and no name shows in it', () => {
    const { tv, phone } = joined();
    const marker = `${String.fromCharCode(0x0642, 0x0646, 0x0627, 0x0629)} 7`;
    const worst = String.fromCharCode(1).repeat(frames.RELAY_NAME_MAX_CHARS);
    const rows: RelayRow[] = [];
    for (let i = 0; i < 400; i++) rows.push({ t: 'item', key: `x:src1:live:${i}`, kind: 'live', name: i === 3 ? marker : i % 2 === 0 ? worst : `${marker} ${i}`, num: i + 1, fav: true });
    const head = frames.relayUtf8Bytes(JSON.stringify({ k: 'lineup', re: 4294967295, total: 400, from: 0, rows: [] }));
    const count = frames.relayPageRows(
      rows.map((row) => frames.relayUtf8Bytes(JSON.stringify(row))),
      head,
    );
    const page = { k: 'lineup', re: 4294967295, total: 400, from: 0, rows: rows.slice(0, count) };
    const plain = encode(page);
    expect(plain.length).toBeLessThanOrEqual(RELAY_BODY_MAX_BYTES);
    expect(encode({ ...page, rows: rows.slice(0, count + 1) }).length).toBeGreaterThan(RELAY_BODY_MAX_BYTES);
    const frame = tv.seal(plain);
    expect(frame.length).toBeLessThanOrEqual(RELAY_FRAME_MAX_BYTES);
    expect(frame.length).toBeGreaterThan(RELAY_FRAME_MAX_BYTES - 2600);
    expect(find(plain, utf8(marker))).toBeGreaterThan(-1);
    expect(find(frame, utf8(marker))).toBe(-1);
    expect(find(frame, utf8('x:src1:live:3'))).toBe(-1);
    expect(frames.readTvBody(decoder.decode(phone.open(frame)!))).toEqual(page);
  });
});

describe("telemetry speaks the app's own vocabulary", () => {
  it('engines, containers, modes, error kinds and tiers are the app types (checked by tsc)', () => {
    const same: [
      Same<Play['engine'], PlayerEngine['kind']>,
      Same<Play['container'], Container>,
      Same<Play['mode'], PlayMode>,
      Same<NonNullable<Play['error']>['kind'], PlaybackErrorKind>,
      Same<AppStart['tier'], DeviceTier>,
    ] = [true, true, true, true, true];
    expect(same).toEqual([true, true, true, true, true]);
  });
});
