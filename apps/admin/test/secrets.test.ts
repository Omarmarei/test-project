import { describe, expect, it } from 'vitest';
import { newRecoveryCodes, newToken, normalizeRecoveryCode, RECOVERY_CODES, recoveryHash, secretHash } from '../src/server/secrets';

describe('the panel’s one-time secrets (RELAY step 94a3)', () => {
  it('makes 32-byte base64url tokens that differ, stored as their SHA-256', () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(newToken()).not.toBe(token);
    expect(secretHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('makes 10 different recovery codes of 80 bits each, in four groups of four', () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODES);
    expect(new Set(codes).size).toBe(RECOVERY_CODES);
    for (const code of codes) expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    // 16 characters of Crockford's 32: 80 bits.
    expect(Math.log2(32 ** 16)).toBe(80);
  });

  it('reads a typed code back whatever its case, spaces, dashes or look-alike letters', () => {
    expect(normalizeRecoveryCode('7k2m-9qxa-0b1c-d3ef')).toBe('7K2M9QXA0B1CD3EF');
    expect(normalizeRecoveryCode(' 7K2M 9QXA OBIC D3EF ')).toBe('7K2M9QXA0B1CD3EF');
    expect(normalizeRecoveryCode('7K2M9QXA0BLCD3EF')).toBe('7K2M9QXA0B1CD3EF');
    expect(recoveryHash('7k2m-9qxa-0b1c-d3ef')).toBe(recoveryHash('7K2M9QXA0B1CD3EF'));
    expect(recoveryHash('7K2M9QXA0B1CD3EF')).toMatch(/^[0-9a-f]{64}$/);
    expect(recoveryHash('7K2M9QXA0B1CD3EE')).not.toBe(recoveryHash('7K2M9QXA0B1CD3EF'));
  });

  it('refuses a typed code of the wrong length or with a letter Crockford leaves out', () => {
    for (const typed of ['', '7K2M9QXA0B1CD3E', '7K2M9QXA0B1CD3EF0', '7K2M9QXA0B1CD3EU', '7K2M9QXA0B1CD3E!']) {
      expect(normalizeRecoveryCode(typed), typed).toBeNull();
      expect(recoveryHash(typed), typed).toBeNull();
    }
  });

  it('hashes a recovery code apart from a token of the same text', () => {
    expect(recoveryHash('7K2M9QXA0B1CD3EF')).not.toBe(secretHash('7K2M9QXA0B1CD3EF'));
  });
});
