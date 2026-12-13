import { describe, expect, it } from 'vitest';
import { ADMIN_SEAL_VERSION, adminSealKeyId, adminSealKeyIdOf, openAdminSeal, sealForAdmin } from './admin-seal';
import { fromBase64Url, toBase64Url } from './bytes';
import { boxKeyPairFromSecretKey, newBoxKeyPair } from './pairing';
import { patternBytes } from './test-support';

const CODE = '7K3QZ9M2XR4T';
const panel = boxKeyPairFromSecretKey(patternBytes(32, 11));
const secrets = [{ id: adminSealKeyId(panel.publicKey), secretKey: panel.secretKey }];

describe('the admin seal', () => {
  it('pins the format: golden vectors from a known key, sender and nonce', () => {
    expect(toBase64Url(panel.publicKey)).toBe('dQbUc7y9Ow6VICaPHv6h7c83Puo2HimbHGKYMboXgUc');
    expect(adminSealKeyId(panel.publicKey)).toBe('qbKHcqOYz2U');
    const sender = boxKeyPairFromSecretKey(patternBytes(32, 23));
    const sealed = sealForAdmin(CODE, panel.publicKey, sender, patternBytes(24, 5));
    expect(sealed).toBe('s1.qbKHcqOYz2U.vHA9mRpMBQl95XSqnGgxiQy-ggAi4bEikbpRAr2oYyk.BSRDYoGgv979HDtaeZi31vUUM1JxkK_O.i1z23ApsDgdPGzmhRGi49rzI5TUYilNAwr1M3w');
    expect(openAdminSeal(sealed, secrets)).toEqual({ code: CODE });
  });

  it('seals with a fresh sender and nonce each time, and names its key', () => {
    const one = sealForAdmin(CODE, panel.publicKey);
    const two = sealForAdmin(CODE, panel.publicKey);
    expect(one).not.toBe(two);
    expect(one.split('.')[0]).toBe(ADMIN_SEAL_VERSION);
    expect(adminSealKeyIdOf(one)).toBe('qbKHcqOYz2U');
    expect(openAdminSeal(one, secrets)).toEqual({ code: CODE });
    expect(openAdminSeal(two, secrets)).toEqual({ code: CODE });
  });

  it('opens only with the key it names: another key is no-key, a wrong secret under its id is corrupt', () => {
    const sealed = sealForAdmin(CODE, panel.publicKey);
    const other = newBoxKeyPair();
    expect(openAdminSeal(sealed, [{ id: adminSealKeyId(other.publicKey), secretKey: other.secretKey }])).toEqual({ refused: 'no-key' });
    expect(openAdminSeal(sealed, [])).toEqual({ refused: 'no-key' });
    expect(openAdminSeal(sealed, [{ id: secrets[0]!.id, secretKey: other.secretKey }])).toEqual({ refused: 'corrupt' });
    // With several keys held, it picks its own.
    expect(openAdminSeal(sealed, [{ id: adminSealKeyId(other.publicKey), secretKey: other.secretKey }, ...secrets])).toEqual({ code: CODE });
  });

  it('refuses a changed box, nonce or sender key as corrupt', () => {
    const parts = sealForAdmin(CODE, panel.publicKey).split('.');
    for (const index of [2, 3, 4]) {
      const bytes = fromBase64Url(parts[index]!)!;
      bytes[0] = bytes[0]! ^ 1;
      const changed = [...parts];
      changed[index] = toBase64Url(bytes);
      expect(openAdminSeal(changed.join('.'), secrets), `part ${index}`).toEqual({ refused: 'corrupt' });
    }
  });

  it('refuses what is not a sealed string as malformed', () => {
    const parts = sealForAdmin(CODE, panel.publicKey).split('.');
    const malformed = [
      '',
      CODE,
      parts.slice(0, 4).join('.'),
      [...parts, 'x'].join('.'),
      ['s2', ...parts.slice(1)].join('.'),
      [parts[0], 'qbKHcqOYz2', ...parts.slice(2)].join('.'),
      [parts[0], parts[1], parts[2]!.slice(1), ...parts.slice(3)].join('.'),
      [...parts.slice(0, 3), parts[3]!.slice(2), parts[4]].join('.'),
      [...parts.slice(0, 4), 'AAAA'].join('.'),
      [...parts.slice(0, 4), '*'].join('.'),
    ];
    for (const text of malformed) {
      expect(openAdminSeal(text, secrets), text).toEqual({ refused: 'malformed' });
      expect(adminSealKeyIdOf(text), text).toBeNull();
    }
  });

  it('refuses keys of the wrong length', () => {
    expect(() => adminSealKeyId(new Uint8Array(31))).toThrow(RangeError);
    expect(() => sealForAdmin(CODE, panel.publicKey, newBoxKeyPair(), new Uint8Array(23))).toThrow(RangeError);
    expect(() => openAdminSeal(sealForAdmin(CODE, panel.publicKey), [{ id: secrets[0]!.id, secretKey: new Uint8Array(31) }])).toThrow(RangeError);
  });
});
