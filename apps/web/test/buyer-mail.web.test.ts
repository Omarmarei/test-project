import { describe, expect, it } from 'vitest';
import { BUYER_STOP_TOKEN } from '../src/remind/flow';
import { BUYER_STOP, keyedHash, recipientHash, signedId, signedIdOf, SUBSCRIBER_STOP } from '../src/server/mail-token';
import { openCode, SEAL_LABEL, sealCode, sealKey } from '../src/server/seal';
import { stopToken, stopTokenId } from '../src/server/subscribe';

/**
 * A buyer's mails' building blocks (decision 16, RELAY step 87a1): the sealed code and the
 * tokens keyed with the mail secret. The table's own rules are in database.web.test.ts.
 */

const SECRET = 'k'.repeat(32);
const OTHER = 'n'.repeat(32);
const ROW = `b${'ab'.repeat(16)}`;
const SUBSCRIBER = `s${'ab'.repeat(16)}`;
const CODE = 'ABCD-EFGH-JKLM';

/** One character of base64url changed at `index`. */
function flipped(text: string, index: number): string {
  const char = text[index] === 'A' ? 'B' : 'A';
  return `${text.slice(0, index)}${char}${text.slice(index + 1)}`;
}

describe('a sealed code', () => {
  it('opens for its row with its secret', () => {
    const sealed = sealCode(CODE, ROW, SECRET);
    expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain(CODE);
    expect(openCode(sealed, ROW, SECRET)).toBe(CODE);
    // 12 bytes of nonce, the code's 14, a 16-byte tag.
    expect(Buffer.from(sealed, 'base64url').length).toBe(12 + CODE.length + 16);
  });

  it('takes a fresh nonce each time, so one code sealed twice reads differently', () => {
    const one = sealCode(CODE, ROW, SECRET);
    const two = sealCode(CODE, ROW, SECRET);
    expect(one).not.toBe(two);
    expect([openCode(one, ROW, SECRET), openCode(two, ROW, SECRET)]).toStrictEqual([CODE, CODE]);
    expect(() => sealCode(CODE, ROW, SECRET, new Uint8Array(11))).toThrow(RangeError);
  });

  it('opens for no other row and no other secret', () => {
    const sealed = sealCode(CODE, ROW, SECRET);
    expect(openCode(sealed, `b${'cd'.repeat(16)}`, SECRET)).toBeNull();
    expect(openCode(sealed, '', SECRET)).toBeNull();
    expect(openCode(sealed, ROW, OTHER)).toBeNull();
  });

  it('opens not at all once changed anywhere: nonce, code or tag, or cut short', () => {
    const sealed = sealCode(CODE, ROW, SECRET);
    const bytes = Buffer.from(sealed, 'base64url');
    for (const at of [0, 11, 12, 12 + CODE.length - 1, bytes.length - 16, bytes.length - 1]) {
      const changed = Buffer.from(bytes);
      changed[at] = changed[at]! ^ 1;
      expect(openCode(changed.toString('base64url'), ROW, SECRET), String(at)).toBeNull();
    }
    expect(openCode(flipped(sealed, 20), ROW, SECRET)).toBeNull();
    expect(openCode(bytes.subarray(0, 28).toString('base64url'), ROW, SECRET)).toBeNull();
    expect(openCode(bytes.subarray(0, 5).toString('base64url'), ROW, SECRET)).toBeNull();
    expect(openCode(bytes.subarray(0, bytes.length - 1).toString('base64url'), ROW, SECRET)).toBeNull();
    expect(openCode('', ROW, SECRET)).toBeNull();
    expect(openCode(`${sealed}=`, ROW, SECRET)).toBeNull();
    expect(openCode(`${sealed.slice(0, 10)} ${sealed.slice(10)}`, ROW, SECRET)).toBeNull();
  });

  it('is read by the same key tomorrow: the key and a seal with a fixed nonce are pinned', () => {
    expect(SEAL_LABEL).toBe('lablo buyer code seal v1');
    // Both computed apart from seal.ts: WebCrypto's HKDF-SHA256 (empty salt, the label as info), then AES-256-GCM.
    expect(sealKey(SECRET).toString('base64url')).toBe('5OLW8cILf-pTTDeBMNqRdCpZSfqPzOvw-ETy34UXzZE');
    expect(sealCode(CODE, ROW, SECRET, new Uint8Array(12).fill(9))).toBe('CQkJCQkJCQkJCQkJ9fprqyOl5o1wBN7pTj8Ymrhj-U900A-aZMTRMdnO');
    expect(sealKey(OTHER).equals(sealKey(SECRET))).toBe(false);
  });
});

describe('a token keyed with the mail secret', () => {
  it('keeps 83c’s unsubscribe tokens byte for byte', () => {
    // Computed with 83c's code before step 87a1 moved it onto mail-token.ts.
    const before = 'sabababababababababababababababab.E1SQ6nv2tFtsGo2yqrhYLv6ywv8WDS7Y08hl16cWP3U';
    expect(stopToken(SUBSCRIBER, SECRET)).toBe(before);
    expect(signedId(SUBSCRIBER_STOP, SUBSCRIBER, SECRET)).toBe(before);
    expect(stopTokenId(before, SECRET)).toBe(SUBSCRIBER);
  });

  it('signs a buyer’s row id for its stop link, and reads it back only with the right signature', () => {
    const token = signedId(BUYER_STOP, ROW, SECRET);
    expect(token).toMatch(BUYER_STOP_TOKEN);
    expect(token).toBe(`${ROW}.${keyedHash('buyer-stop', ROW, SECRET)}`);
    expect(signedIdOf(BUYER_STOP, token, SECRET)).toBe(ROW);
    expect(signedIdOf(BUYER_STOP, token, OTHER)).toBeNull();
    expect(signedIdOf(BUYER_STOP, flipped(token, token.length - 1), SECRET)).toBeNull();
    expect(signedIdOf(BUYER_STOP, token.slice(0, -1), SECRET)).toBeNull();
    expect(signedIdOf(BUYER_STOP, `${token}A`, SECRET)).toBeNull();
    // Another row's id under this row's signature.
    expect(signedIdOf(BUYER_STOP, `b${'cd'.repeat(16)}${token.slice(ROW.length)}`, SECRET)).toBeNull();
    expect(signedIdOf(BUYER_STOP, '', SECRET)).toBeNull();
  });

  it('made for one purpose never passes as the other’s, by its shape or by its signature', () => {
    const buyer = signedId(BUYER_STOP, ROW, SECRET);
    const subscriber = signedId(SUBSCRIBER_STOP, SUBSCRIBER, SECRET);
    expect(signedIdOf(SUBSCRIBER_STOP, buyer, SECRET)).toBeNull();
    expect(stopTokenId(buyer, SECRET)).toBeNull();
    expect(signedIdOf(BUYER_STOP, subscriber, SECRET)).toBeNull();
    // The same hex under the other prefix, signed for the other purpose: the label tells them apart.
    const sameHex = `b${SUBSCRIBER.slice(1)}`;
    expect(signedIdOf(BUYER_STOP, `${sameHex}${subscriber.slice(SUBSCRIBER.length)}`, SECRET)).toBeNull();
    expect(signedIdOf(SUBSCRIBER_STOP, `${SUBSCRIBER}${signedId(BUYER_STOP, sameHex, SECRET).slice(sameHex.length)}`, SECRET)).toBeNull();
    // A `b` id with a right subscriber signature still fails the subscriber's shape.
    expect(signedIdOf(SUBSCRIBER_STOP, `${ROW}.${keyedHash('subscriber-stop', ROW, SECRET)}`, SECRET)).toBeNull();
    expect(signedIdOf(BUYER_STOP, `${SUBSCRIBER}.${keyedHash('buyer-stop', SUBSCRIBER, SECRET)}`, SECRET)).toBeNull();
    // Neither signs an id of the other's shape: it could never be read back.
    expect(() => signedId(BUYER_STOP, SUBSCRIBER, SECRET)).toThrow(RangeError);
    expect(() => signedId(SUBSCRIBER_STOP, ROW, SECRET)).toThrow(RangeError);
    expect(() => stopToken(ROW, SECRET)).toThrow(RangeError);
    expect(() => signedId(BUYER_STOP, `b${'AB'.repeat(16)}`, SECRET)).toThrow(RangeError);
  });

  it('hashes a reminder’s address with a label of its own, never the address in the clear', () => {
    const hash = recipientHash('buyer@example.com', SECRET);
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toBe(keyedHash('buyer-recipient', 'buyer@example.com', SECRET));
    expect(hash).not.toBe(recipientHash('buyer@example.com', OTHER));
    expect(hash).not.toBe(recipientHash('other@example.com', SECRET));
    expect(hash).not.toBe(keyedHash('buyer-stop', 'buyer@example.com', SECRET));
  });
});
