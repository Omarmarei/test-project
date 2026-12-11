import { describe, expect, it } from 'vitest';
import { base32, hotp, matchTotp, newTotpSecret, openSecret, otpauthUri, sealSecret, totpStep } from '../src/server/totp';

/** RFC 6238 appendix B's SHA-1 seed: the ASCII bytes of "12345678901234567890". */
const SEED = new TextEncoder().encode('12345678901234567890');

/** RFC 6238 appendix B, SHA-1: the time in seconds and its 8-digit code. */
const VECTORS: readonly (readonly [number, string])[] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

const KEY = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff', 'hex'));

describe('TOTP (RELAY step 94a3, RFC 6238)', () => {
  it('gives RFC 6238’s SHA-1 test vectors, at 8 digits and as the panel’s 6', () => {
    for (const [seconds, code] of VECTORS) {
      expect(hotp(SEED, totpStep(seconds * 1000), 8), String(seconds)).toBe(code);
      expect(hotp(SEED, totpStep(seconds * 1000)), String(seconds)).toBe(code.slice(2));
    }
  });

  it('takes a code of the step before, now or after, with spaces, and gives its step', () => {
    const now = 1111111111 * 1000;
    const step = totpStep(now);
    expect(matchTotp(SEED, hotp(SEED, step), now, null)).toBe(step);
    expect(matchTotp(SEED, hotp(SEED, step - 1), now, null)).toBe(step - 1);
    expect(matchTotp(SEED, hotp(SEED, step + 1), now, null)).toBe(step + 1);
    const code = hotp(SEED, step);
    expect(matchTotp(SEED, `${code.slice(0, 3)} ${code.slice(3)}`, now, null)).toBe(step);
  });

  it('refuses a code two steps away, a wrong code and anything that isn’t 6 digits', () => {
    const now = 1111111111 * 1000;
    const step = totpStep(now);
    expect(matchTotp(SEED, hotp(SEED, step - 2), now, null)).toBeNull();
    expect(matchTotp(SEED, hotp(SEED, step + 2), now, null)).toBeNull();
    const right = hotp(SEED, step);
    expect(matchTotp(SEED, String((Number(right) + 1) % 1_000_000).padStart(6, '0'), now, null)).toBeNull();
    for (const typed of ['', '12345', '1234567', 'abcdef', hotp(SEED, step, 8)]) expect(matchTotp(SEED, typed, now, null), typed).toBeNull();
  });

  it('refuses a code used before: its step, or one before the last accepted step', () => {
    const now = 1111111111 * 1000;
    const step = totpStep(now);
    expect(matchTotp(SEED, hotp(SEED, step), now, step)).toBeNull();
    expect(matchTotp(SEED, hotp(SEED, step - 1), now, step)).toBeNull();
    expect(matchTotp(SEED, hotp(SEED, step + 1), now, step)).toBe(step + 1);
    expect(matchTotp(SEED, hotp(SEED, step), now, step - 1)).toBe(step);
  });

  it('writes base32 as RFC 4648 does, without padding', () => {
    const vectors: readonly (readonly [string, string])[] = [['', ''], ['f', 'MY'], ['fo', 'MZXQ'], ['foo', 'MZXW6'], ['foob', 'MZXW6YQ'], ['fooba', 'MZXW6YTB'], ['foobar', 'MZXW6YTBOI']];
    for (const [text, encoded] of vectors) expect(base32(new TextEncoder().encode(text))).toBe(encoded);
  });

  it('makes 20-byte secrets that differ, and an otpauth link apps read', () => {
    const one = newTotpSecret();
    expect(one).toHaveLength(20);
    expect(Buffer.from(one).equals(Buffer.from(newTotpSecret()))).toBe(false);
    const uri = new URL(otpauthUri(SEED, 'omar@lablo.example'));
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.host).toBe('totp');
    expect(decodeURIComponent(uri.pathname)).toBe('/Lablo admin:omar@lablo.example');
    expect(Object.fromEntries(uri.searchParams)).toStrictEqual({ secret: base32(SEED), issuer: 'Lablo admin', algorithm: 'SHA1', digits: '6', period: '30' });
  });
});

describe('the sealed TOTP secret (RELAY step 94a3, AES-256-GCM)', () => {
  it('opens with its key and its row, and is new each time', () => {
    const sealed = sealSecret(KEY, SEED, 'row-1');
    expect(Buffer.from(openSecret(KEY, sealed, 'row-1') ?? []).equals(Buffer.from(SEED))).toBe(true);
    expect(Buffer.from(sealed).includes(Buffer.from(SEED))).toBe(false);
    expect(Buffer.from(sealSecret(KEY, SEED, 'row-1')).equals(Buffer.from(sealed))).toBe(false);
  });

  it('won’t open under another key, for another row, or changed in any byte', () => {
    const sealed = sealSecret(KEY, SEED, 'row-1');
    const other = Uint8Array.from(KEY);
    other[0] = (other[0] ?? 0) ^ 1;
    expect(openSecret(other, sealed, 'row-1')).toBeNull();
    expect(openSecret(KEY, sealed, 'row-2')).toBeNull();
    for (let index = 0; index < sealed.length; index += 1) {
      const changed = Uint8Array.from(sealed);
      changed[index] = (changed[index] ?? 0) ^ 0x10;
      expect(openSecret(KEY, changed, 'row-1'), `byte ${index}`).toBeNull();
    }
    expect(openSecret(KEY, sealed.subarray(0, 20), 'row-1')).toBeNull();
  });

  it('refuses a key that isn’t 32 bytes', () => {
    expect(() => sealSecret(KEY.subarray(0, 16), SEED, 'row-1')).toThrow(RangeError);
    expect(openSecret(KEY.subarray(0, 16), sealSecret(KEY, SEED, 'row-1'), 'row-1')).toBeNull();
  });
});
