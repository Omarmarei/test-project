import { describe, expect, it } from 'vitest';
import { backupKeys, tokenHash } from './backup';
import { fromBase64Url, toBase64Url, utf8 } from './bytes';
import { hmacSha256, sha256 } from './hash';
import * as index from './index';
import { licenceKeys, signLicenceToken, verifyLicenceToken } from './licence';
import { signDetached, signKeyPairFromSeed } from './sign';
import { flip, patternBytes } from './test-support';

describe('licenceKeys (ADR-016 §A)', () => {
  const master = patternBytes(32, 5);

  it('derives the tvId and the secret from HMAC(master, "licence")', () => {
    const licenceKey = hmacSha256(master, utf8('licence'));
    const keys = licenceKeys(master);
    expect(keys.tvId).toBe(toBase64Url(hmacSha256(licenceKey, utf8('id'))));
    expect(keys.secret).toBe(toBase64Url(hmacSha256(licenceKey, utf8('secret'))));
    expect(Object.keys(keys).sort()).toEqual(['secret', 'tvId', 'tvIdHash']);
  });

  it("gives the token's tvIdHash: b64url SHA-256 of the tvId's 32 bytes, as the server's tokenHash", () => {
    const keys = licenceKeys(master);
    expect(keys.tvIdHash).toBe(toBase64Url(sha256(fromBase64Url(keys.tvId)!)));
    expect(keys.tvIdHash).toBe(tokenHash(keys.tvId));
  });

  it('gives 32 bytes each, in base64url, all different', () => {
    const keys = licenceKeys(master);
    for (const value of [keys.tvId, keys.secret, keys.tvIdHash]) {
      expect(value).toHaveLength(43);
      expect(fromBase64Url(value)).toHaveLength(32);
    }
    expect(new Set([keys.tvId, keys.secret, keys.tvIdHash, tokenHash(keys.secret)]).size).toBe(4);
  });

  it("shares nothing with the backup's values from the same master", () => {
    const keys = licenceKeys(master);
    const backup = backupKeys(master);
    const backupValues = [backup.lookupId, backup.writeToken, tokenHash(backup.writeToken), toBase64Url(backup.encKey), toBase64Url(backup.localKey)];
    for (const value of [keys.tvId, keys.secret, keys.tvIdHash]) expect(backupValues).not.toContain(value);
    // Nor does the HMAC under the master itself give them: the licence key sits between.
    expect(keys.tvId).not.toBe(toBase64Url(hmacSha256(master, utf8('id'))));
    expect(keys.secret).not.toBe(toBase64Url(hmacSha256(master, utf8('secret'))));
  });

  it('is the same every time for one master, and differs for another', () => {
    expect(licenceKeys(patternBytes(32, 5))).toEqual(licenceKeys(master));
    const other = licenceKeys(patternBytes(32, 6));
    expect(other.tvId).not.toBe(licenceKeys(master).tvId);
    expect(other.secret).not.toBe(licenceKeys(master).secret);
  });

  it('refuses a master that is not 32 bytes', () => {
    expect(() => licenceKeys(new Uint8Array(31))).toThrow(RangeError);
    expect(() => licenceKeys(new Uint8Array(33))).toThrow(RangeError);
    expect(() => licenceKeys(new Uint8Array(0))).toThrow('the licence master is 32 bytes');
  });
});

describe('the licence token (ADR-016 §D)', () => {
  const current = signKeyPairFromSeed(patternBytes(32, 11));
  const next = signKeyPairFromSeed(patternBytes(32, 12));
  const currentKey = toBase64Url(current.publicKey);
  const nextKey = toBase64Url(next.publicKey);
  const doc = '{"v":1,"tvIdHash":"' + licenceKeys(patternBytes(32, 5)).tvIdHash + '","state":"trial","seats":0,"serverNow":1764460800000,"expiresAt":1765065600000,"trialEnds":1768089600000}';

  it("signs the doc's exact text with Ed25519 and keeps the text", () => {
    const token = signLicenceToken(doc, current.secretKey);
    expect(token.doc).toBe(doc);
    expect(token.sig).toBe(toBase64Url(signDetached(utf8(doc), current.secretKey)));
    expect(fromBase64Url(token.sig)).toHaveLength(64);
    expect(Object.keys(token).sort()).toEqual(['doc', 'sig']);
  });

  it('verifies against any of the config\'s tokenKeys (rotation)', () => {
    const token = signLicenceToken(doc, current.secretKey);
    expect(verifyLicenceToken(token, [currentKey])).toBe(true);
    expect(verifyLicenceToken(token, [nextKey, currentKey])).toBe(true);
    expect(verifyLicenceToken(token, [currentKey, nextKey])).toBe(true);
    expect(verifyLicenceToken(signLicenceToken(doc, next.secretKey), [currentKey, nextKey])).toBe(true);
  });

  it('refuses another key, a changed doc, a changed signature or no keys', () => {
    const token = signLicenceToken(doc, current.secretKey);
    expect(verifyLicenceToken(token, [nextKey])).toBe(false);
    expect(verifyLicenceToken({ doc: doc.replace('"trial"', '"exempt"'), sig: token.sig }, [currentKey])).toBe(false);
    expect(verifyLicenceToken({ doc: doc + ' ', sig: token.sig }, [currentKey])).toBe(false);
    const changed = fromBase64Url(token.sig)!;
    flip(changed, 40, 4);
    expect(verifyLicenceToken({ doc, sig: toBase64Url(changed) }, [currentKey])).toBe(false);
    expect(verifyLicenceToken(token, [])).toBe(false);
  });

  it('refuses, without throwing, a signature that is not 64 bytes of base64url', () => {
    const token = signLicenceToken(doc, current.secretKey);
    const bytes = fromBase64Url(token.sig)!;
    expect(verifyLicenceToken({ doc, sig: toBase64Url(bytes.subarray(0, 63)) }, [currentKey])).toBe(false);
    expect(verifyLicenceToken({ doc, sig: token.sig + '==' }, [currentKey])).toBe(false);
    expect(verifyLicenceToken({ doc, sig: token.sig.slice(0, -1) + '+' }, [currentKey])).toBe(false);
    expect(verifyLicenceToken({ doc, sig: '' }, [currentKey])).toBe(false);
  });

  it('skips a key that is not 32 bytes of base64url, and still finds the right one', () => {
    const token = signLicenceToken(doc, current.secretKey);
    const short = toBase64Url(current.publicKey.subarray(0, 31));
    expect(verifyLicenceToken(token, [short, 'not base64url!', currentKey])).toBe(true);
    expect(verifyLicenceToken(token, [short])).toBe(false);
    expect(verifyLicenceToken(token, ['not base64url!'])).toBe(false);
    expect(verifyLicenceToken(token, [currentKey + 'A'])).toBe(false);
  });

  it('refuses, without throwing, a doc or signature that is not a string', () => {
    const token = signLicenceToken(doc, current.secretKey);
    expect(verifyLicenceToken({ doc: 7 as unknown as string, sig: token.sig }, [currentKey])).toBe(false);
    expect(verifyLicenceToken({ doc, sig: null as unknown as string }, [currentKey])).toBe(false);
  });

  it('reads the doc as UTF-8, so a doc with Arabic in it verifies on the same bytes', () => {
    const arabic = '{"note":"لابلو"}';
    const token = signLicenceToken(arabic, current.secretKey);
    expect(token.sig).toBe(toBase64Url(signDetached(utf8(arabic), current.secretKey)));
    expect(verifyLicenceToken(token, [currentKey])).toBe(true);
  });

  it('refuses to sign with a key that is not tweetnacl\'s 64 bytes', () => {
    expect(() => signLicenceToken(doc, current.secretKey.subarray(0, 32))).toThrow();
  });
});

describe('the index', () => {
  it('exports the licence functions', () => {
    expect(index.licenceKeys).toBe(licenceKeys);
    expect(index.signLicenceToken).toBe(signLicenceToken);
    expect(index.verifyLicenceToken).toBe(verifyLicenceToken);
  });
});
