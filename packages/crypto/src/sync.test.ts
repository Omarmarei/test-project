import nacl from 'tweetnacl';
import { describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { hkdfSha256, hmacSha256 } from './hash';
import { householdKeys } from './household';
import * as index from './index';
import { SYNC_ID_CHARS, SYNC_LIST_ID_BYTES, guideSid, newListId, openSection, sealSection, sourceSid, syncKeys } from './sync';
import { flip, patternBytes } from './test-support';

/** ADR-018 §A's seven sections and step 81g4's `viewers` (the protocol's `SYNC_SECTIONS`; test/protocol-crypto.test.ts holds them equal). */
const SECTIONS = ['fav', 'lineup', 'watch', 'recent', 'settings', 'parental', 'sources', 'viewers'];
const hk = patternBytes(32, 61);
const NL = String.fromCharCode(10);

describe('syncKeys (ADR-018 §B)', () => {
  it('derives each slot by HMAC, each section key and the id key by HKDF, all from the household key', () => {
    const keys = syncKeys(hk, SECTIONS);
    expect(Object.keys(keys.slots)).toEqual(SECTIONS);
    expect(Object.keys(keys.keys)).toEqual(SECTIONS);
    for (const section of SECTIONS) {
      expect(keys.slots[section]).toBe(toBase64Url(hmacSha256(hk, utf8(`sync.slot.${section}`))));
      expect(keys.keys[section]).toEqual(hkdfSha256(hk, utf8(`sync.${section}`)));
    }
    expect(keys.idKey).toEqual(hkdfSha256(hk, utf8('sync.id')));
  });

  it('gives 32-byte values, all different, and none the household keys of the same bytes give', () => {
    const keys = syncKeys(hk, SECTIONS);
    const household = householdKeys(hk);
    const seen = new Set<string>([household.householdId, household.auth, toBase64Url(household.labelKey), toBase64Url(hk)]);
    const values = [...Object.values(keys.slots).map((slot) => fromBase64Url(slot)!), ...Object.values(keys.keys), keys.idKey];
    for (const value of values) {
      expect(value.length).toBe(32);
      seen.add(toBase64Url(value));
    }
    expect(seen.size).toBe(4 + 2 * SECTIONS.length + 1);
  });

  it('is the same for one key and differs for another', () => {
    expect(syncKeys(hk, SECTIONS)).toEqual(syncKeys(new Uint8Array(hk), SECTIONS));
    const other = syncKeys(patternBytes(32, 62), SECTIONS);
    expect(other.slots.fav).not.toBe(syncKeys(hk, SECTIONS).slots.fav);
    expect(other.idKey).not.toEqual(syncKeys(hk, SECTIONS).idKey);
  });

  it("gives a section the same slot and key whatever the list around it (a later step's sections add slots)", () => {
    const all = syncKeys(hk, SECTIONS);
    const one = syncKeys(hk, ['parental']);
    expect(one.slots).toEqual({ parental: all.slots.parental });
    expect(one.keys).toEqual({ parental: all.keys.parental });
    expect(syncKeys(hk, []).idKey).toEqual(all.idKey);
  });

  it('refuses a key that is not 32 bytes', () => {
    expect(() => syncKeys(new Uint8Array(31), SECTIONS)).toThrow(RangeError);
    expect(() => syncKeys(new Uint8Array(33), SECTIONS)).toThrow('the household key is 32 bytes');
  });

  it("refuses a section named id (its key would be the id key) and names that aren't lower-case words", () => {
    for (const name of ['id', '', 'Fav', '1fav', 'fav list', 'fav.v2', 'a'.repeat(17)]) {
      expect(() => syncKeys(hk, ['fav', name]), name).toThrow(RangeError);
    }
    expect(Object.keys(syncKeys(hk, ['a', `f${'0'.repeat(15)}`]).slots)).toEqual(['a', `f${'0'.repeat(15)}`]);
  });
});

describe('household ids', () => {
  const { idKey } = syncKeys(hk, SECTIONS);
  const xtream = `http://tv.example.test:8080${NL}viewer1`;

  it("are HMAC-SHA256 under the id key of the kind, a newline and the identity, cut to 22 characters", () => {
    expect(sourceSid(idKey, xtream)).toBe(toBase64Url(hmacSha256(idKey, utf8(`source${NL}${xtream}`))).slice(0, 22));
    expect(guideSid(idKey, 'https://guide.example.test/epg.xml')).toBe(toBase64Url(hmacSha256(idKey, utf8(`guide${NL}https://guide.example.test/epg.xml`))).slice(0, 22));
    expect(SYNC_ID_CHARS).toBe(22);
  });

  it('are valid source ids: 22 base64url characters', () => {
    for (const identity of [xtream, 'http://list.example.test/a.m3u', `file${NL}${String.fromCharCode(0x642, 0x646, 0x648, 0x627, 0x62a)}.m3u`]) {
      expect(sourceSid(idKey, identity)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  it("are the same on every TV of the household and differ by identity, kind and household", () => {
    expect(sourceSid(syncKeys(new Uint8Array(hk), []).idKey, xtream)).toBe(sourceSid(idKey, xtream));
    expect(sourceSid(idKey, `${xtream}2`)).not.toBe(sourceSid(idKey, xtream));
    expect(guideSid(idKey, xtream)).not.toBe(sourceSid(idKey, xtream));
    expect(sourceSid(syncKeys(patternBytes(32, 62), []).idKey, xtream)).not.toBe(sourceSid(idKey, xtream));
  });

  it('refuse an empty identity and an id key that is not 32 bytes', () => {
    expect(() => sourceSid(idKey, '')).toThrow(RangeError);
    expect(() => guideSid(idKey, '')).toThrow(RangeError);
    expect(() => sourceSid(new Uint8Array(31), xtream)).toThrow(RangeError);
  });

  it("a list's id is 16 fresh random bytes, 22 characters", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const lid = newListId();
      expect(lid).toHaveLength(22);
      expect(fromBase64Url(lid)?.length).toBe(SYNC_LIST_ID_BYTES);
      seen.add(lid);
    }
    expect(seen.size).toBe(50);
    expect(SYNC_LIST_ID_BYTES).toBe(16);
  });
});

describe("a section's envelope", () => {
  const { keys } = syncKeys(hk, SECTIONS);
  const plain = utf8('{"v":1,"section":"fav","rev":1}');
  const nonce = patternBytes(24, 63);

  it('is {v: 1, nonce, secretbox(plain, nonce, key)}, base64url, and opens to the plain', () => {
    const envelope = sealSection(plain, keys.fav!, nonce);
    expect(envelope).toEqual({ v: 1, nonce: toBase64Url(nonce), ct: toBase64Url(nacl.secretbox(plain, nonce, keys.fav!)) });
    expect(openSection(envelope, keys.fav!)).toEqual(plain);
    expect(openSection(sealSection(new Uint8Array(0), keys.fav!), keys.fav!)).toEqual(new Uint8Array(0));
  });

  it('takes a fresh nonce each time by default', () => {
    expect(sealSection(plain, keys.fav!).nonce).not.toBe(sealSection(plain, keys.fav!).nonce);
  });

  it("doesn't open under another section's key, the id key or the household key", () => {
    const envelope = sealSection(plain, keys.fav!);
    for (const other of SECTIONS.filter((s) => s !== 'fav')) expect(openSection(envelope, keys[other]!), other).toBeNull();
    expect(openSection(envelope, syncKeys(hk, []).idKey)).toBeNull();
    expect(openSection(envelope, hk)).toBeNull();
  });

  it('answers null for another format, a changed ciphertext, a bad nonce or a short ciphertext', () => {
    const envelope = sealSection(plain, keys.fav!);
    expect(openSection({ ...envelope, v: 2 as 1 }, keys.fav!)).toBeNull();
    const ct = fromBase64Url(envelope.ct)!;
    flip(ct, 3, 1);
    expect(openSection({ ...envelope, ct: toBase64Url(ct) }, keys.fav!)).toBeNull();
    expect(openSection({ ...envelope, nonce: envelope.nonce.slice(0, 31) }, keys.fav!)).toBeNull();
    expect(openSection({ ...envelope, nonce: toBase64Url(new Uint8Array(23)) }, keys.fav!)).toBeNull();
    expect(openSection({ ...envelope, ct: toBase64Url(new Uint8Array(15)) }, keys.fav!)).toBeNull();
    expect(openSection({ ...envelope, ct: 'not base64url!' }, keys.fav!)).toBeNull();
  });

  it('refuses a key or nonce of the wrong length', () => {
    expect(() => sealSection(plain, new Uint8Array(31))).toThrow(RangeError);
    expect(() => sealSection(plain, keys.fav!, new Uint8Array(23))).toThrow(RangeError);
    expect(() => openSection(sealSection(plain, keys.fav!), new Uint8Array(33))).toThrow(RangeError);
  });
});

describe('the index', () => {
  it('exports the sync functions', () => {
    expect(index.syncKeys).toBe(syncKeys);
    expect(index.sourceSid).toBe(sourceSid);
    expect(index.guideSid).toBe(guideSid);
    expect(index.newListId).toBe(newListId);
    expect(index.sealSection).toBe(sealSection);
    expect(index.openSection).toBe(openSection);
    expect(index.SYNC_ID_CHARS).toBe(SYNC_ID_CHARS);
    expect(index.SYNC_LIST_ID_BYTES).toBe(SYNC_LIST_ID_BYTES);
  });
});
