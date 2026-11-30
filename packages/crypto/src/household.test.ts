import nacl from 'tweetnacl';
import { describe, expect, it } from 'vitest';
import { BACKUP_SCRYPT, tokenHash } from './backup';
import { readBackupCode } from './backup-code';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { hkdfSha256, hmacSha256, scrypt } from './hash';
import {
  HOUSEHOLD_SALT,
  HOUSEHOLD_SCRYPT,
  deriveHouseholdKey,
  householdKeys,
  newHouseholdCode,
  openHouseholdLink,
  openSeatLabel,
  sealHouseholdLink,
  sealSeatLabel,
} from './household';
import * as index from './index';
import { licenceKeys } from './licence';
import { boxKeyPairFromSecretKey, openPairPayload, sealPairPayload } from './pairing';
import { flip, patternBytes } from './test-support';

const CODE = '7ZZZZZZZZZZZZZZZZZZZZZZZZZ';
const OTHER = '0123456789ABCDEFGHJKMNPQRS';

describe('the Lablo code (ADR-016 §B)', () => {
  it("is a fresh backup-format code each time: 26 Crockford characters, 128 random bits", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = newHouseholdCode();
      expect(code).toHaveLength(26);
      expect(readBackupCode(code)).toBe(code);
      seen.add(code);
    }
    expect(seen.size).toBe(50);
  });
});

describe('deriveHouseholdKey', () => {
  it('is scrypt N=2^15, r=8, p=1 over the code, under one salt for every platform and app', async () => {
    expect(HOUSEHOLD_SALT).toBe('lablo.household.v1');
    expect(HOUSEHOLD_SCRYPT).toEqual({ N: 32768, r: 8, p: 1, dkLen: 32 });
    expect(HOUSEHOLD_SCRYPT).toEqual(BACKUP_SCRYPT);
    const key = await deriveHouseholdKey(CODE);
    expect(key).toEqual(await scrypt(utf8(CODE), utf8('lablo.household.v1'), BACKUP_SCRYPT));
    expect(key).toHaveLength(32);
  });

  it('differs by code', async () => {
    expect(await deriveHouseholdKey(OTHER)).not.toEqual(await deriveHouseholdKey(CODE));
  });

  it('takes only the code as the TV made it (readBackupCode reads what a person typed first)', async () => {
    for (const typed of ['7zzzzzzzzzzzzzzzzzzzzzzzzz', '7ZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-Z', '8ZZZZZZZZZZZZZZZZZZZZZZZZZ', '7ZZZZZZZZZZZZZZZZZZZZZZZZ', 'O123456789ABCDEFGHJKMNPQRS', '']) {
      await expect(deriveHouseholdKey(typed), typed).rejects.toThrow('not a Lablo code');
    }
    expect(readBackupCode('7zzzz-zzzzz-zzzzz-zzzzz-zzzzz-z')).toBe(CODE);
  });

  it('reports its progress', async () => {
    const seen: number[] = [];
    await deriveHouseholdKey(CODE, (fraction) => seen.push(fraction));
    expect(seen[seen.length - 1]).toBe(1);
  });
});

describe('householdKeys', () => {
  const key = patternBytes(32, 21);

  it('derives the id and auth by HMAC, the label key by HKDF', () => {
    const keys = householdKeys(key);
    expect(keys.householdId).toBe(toBase64Url(hmacSha256(key, utf8('household'))));
    expect(keys.auth).toBe(toBase64Url(hmacSha256(key, utf8('auth'))));
    expect(keys.labelKey).toEqual(hkdfSha256(key, utf8('label')));
    expect(Object.keys(keys).sort()).toEqual(['auth', 'householdId', 'labelKey']);
  });

  it('gives 32 bytes each, all different, and nothing the TV keys of the same bytes give', () => {
    const keys = householdKeys(key);
    expect(fromBase64Url(keys.householdId)).toHaveLength(32);
    expect(fromBase64Url(keys.auth)).toHaveLength(32);
    expect(keys.labelKey).toHaveLength(32);
    const tv = licenceKeys(key);
    const values = [keys.householdId, keys.auth, toBase64Url(keys.labelKey), tokenHash(keys.auth), tv.tvId, tv.secret];
    expect(new Set(values).size).toBe(values.length);
  });

  it('is the same every time for one key', () => {
    expect(householdKeys(patternBytes(32, 21))).toEqual(householdKeys(key));
    expect(householdKeys(patternBytes(32, 22)).auth).not.toBe(householdKeys(key).auth);
  });

  it('refuses a key that is not 32 bytes', () => {
    expect(() => householdKeys(new Uint8Array(31))).toThrow(RangeError);
    expect(() => householdKeys(new Uint8Array(33))).toThrow('the household key is 32 bytes');
  });
});

describe("a seat's sealed label", () => {
  const labelKey = patternBytes(32, 23);
  const nonce = patternBytes(24, 24);

  it('is secretbox(UTF-8 label, nonce, labelKey), base64url, and opens to the label', () => {
    const sealed = sealSeatLabel('Living room', labelKey, nonce);
    expect(sealed).toEqual({ nonce: toBase64Url(nonce), ct: toBase64Url(nacl.secretbox(utf8('Living room'), nonce, labelKey)) });
    expect(openSeatLabel(sealed, labelKey)).toBe('Living room');
  });

  it('carries Arabic, and an empty label', () => {
    const arabic = 'غرفة المعيشة';
    expect(openSeatLabel(sealSeatLabel(arabic, labelKey), labelKey)).toBe(arabic);
    expect(openSeatLabel(sealSeatLabel('', labelKey), labelKey)).toBe('');
  });

  it('takes a fresh nonce each time by default', () => {
    expect(sealSeatLabel('TV', labelKey).nonce).not.toBe(sealSeatLabel('TV', labelKey).nonce);
  });

  it('answers null for another key, a changed ciphertext, a bad nonce or text that is not UTF-8', () => {
    const sealed = sealSeatLabel('Bedroom', labelKey, nonce);
    expect(openSeatLabel(sealed, patternBytes(32, 25))).toBeNull();
    const ct = fromBase64Url(sealed.ct)!;
    flip(ct, 3, 1);
    expect(openSeatLabel({ nonce: sealed.nonce, ct: toBase64Url(ct) }, labelKey)).toBeNull();
    expect(openSeatLabel({ nonce: toBase64Url(patternBytes(23, 1)), ct: sealed.ct }, labelKey)).toBeNull();
    expect(openSeatLabel({ nonce: 'not base64url!', ct: sealed.ct }, labelKey)).toBeNull();
    expect(openSeatLabel({ nonce: sealed.nonce, ct: toBase64Url(fromBase64Url(sealed.ct)!.subarray(0, 15)) }, labelKey)).toBeNull();
    const notUtf8 = { nonce: sealed.nonce, ct: toBase64Url(nacl.secretbox(new Uint8Array([0xc3, 0x28]), nonce, labelKey)) };
    expect(openSeatLabel(notUtf8, labelKey)).toBeNull();
  });

  it('refuses a key or nonce of the wrong length', () => {
    expect(() => sealSeatLabel('TV', new Uint8Array(31))).toThrow(RangeError);
    expect(() => sealSeatLabel('TV', labelKey, new Uint8Array(23))).toThrow(RangeError);
    expect(() => openSeatLabel(sealSeatLabel('TV', labelKey), new Uint8Array(33))).toThrow(RangeError);
  });
});

describe('the link envelope (pairing purpose link)', () => {
  const tv = boxKeyPairFromSecretKey(patternBytes(32, 26));
  const sender = boxKeyPairFromSecretKey(patternBytes(32, 27));
  const nonce = patternBytes(24, 28);

  it("is the code's text boxed to the new TV's pairing key, as a pairing payload", () => {
    const sealed = sealHouseholdLink(CODE, tv.publicKey, sender, nonce);
    expect(sealed).toEqual(sealPairPayload(utf8(CODE), tv.publicKey, sender, nonce));
    expect(openHouseholdLink(sealed, tv.secretKey)).toBe(CODE);
    expect(openHouseholdLink(sealHouseholdLink(OTHER, tv.publicKey), tv.secretKey)).toBe(OTHER);
  });

  it('seals only a code as the TV made it', () => {
    expect(() => sealHouseholdLink('7zzzzzzzzzzzzzzzzzzzzzzzzz', tv.publicKey)).toThrow('not a Lablo code');
    expect(() => sealHouseholdLink('', tv.publicKey)).toThrow('not a Lablo code');
  });

  it("answers null for another TV's key, a changed box, or a payload that isn't a code", () => {
    const sealed = sealHouseholdLink(CODE, tv.publicKey, sender, nonce);
    expect(openHouseholdLink(sealed, patternBytes(32, 29))).toBeNull();
    const ct = fromBase64Url(sealed.ct)!;
    flip(ct, 20, 2);
    expect(openHouseholdLink({ ...sealed, ct: toBase64Url(ct) }, tv.secretKey)).toBeNull();
    for (const plain of ['7zzzzzzzzzzzzzzzzzzzzzzzzz', `${CODE} `, '{"kind":"xtream"}', 'غرفة']) {
      const other = sealPairPayload(utf8(plain), tv.publicKey, sender, nonce);
      expect(openPairPayload(other, tv.secretKey)).not.toBeNull();
      expect(openHouseholdLink(other, tv.secretKey), plain).toBeNull();
    }
  });
});

describe('the index', () => {
  it('exports the household functions', () => {
    expect(index.deriveHouseholdKey).toBe(deriveHouseholdKey);
    expect(index.householdKeys).toBe(householdKeys);
    expect(index.newHouseholdCode).toBe(newHouseholdCode);
    expect(index.sealSeatLabel).toBe(sealSeatLabel);
    expect(index.openSeatLabel).toBe(openSeatLabel);
    expect(index.sealHouseholdLink).toBe(sealHouseholdLink);
    expect(index.openHouseholdLink).toBe(openHouseholdLink);
    expect(index.HOUSEHOLD_SALT).toBe(HOUSEHOLD_SALT);
  });
});
