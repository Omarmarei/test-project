import { describe, expect, it } from 'vitest';
import { parseTvId, TV_ID_CHARS, tvIdHashStarts, tvIdLabel } from './tv-id';

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A second way to the TV ID, by bit strings: the hash's first 45 bits, 5 at a time. */
function oracle(tvIdHash: string): string {
  let bits = '';
  for (const char of tvIdHash.slice(0, 8)) bits += B64URL.indexOf(char).toString(2).padStart(6, '0');
  let out = '';
  for (let i = 0; i < TV_ID_CHARS; i += 1) out += CROCKFORD.charAt(parseInt(bits.slice(i * 5, i * 5 + 5), 2));
  return `${out.slice(0, 3)}-${out.slice(3, 6)}-${out.slice(6)}`;
}

/** Deterministic 43-character base64url strings. */
function hashes(count: number): string[] {
  let seed = 12345;
  const out: string[] = [];
  for (let n = 0; n < count; n += 1) {
    let text = '';
    for (let i = 0; i < 43; i += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      text += B64URL.charAt(Math.floor(seed / 65536) % 64);
    }
    out.push(text);
  }
  return out;
}

// b64url(SHA-256(text)) of 'tv-golden-1', '-2' and '-3', with the IDs from a BigInt computation
// outside this file. Frozen: a TV build shows these (step 94c).
const GOLDENS: ReadonlyArray<readonly [string, string]> = [
  ['Tk1Lk37AtZml0CHnnsTrx4kWFGTdef-mnSy0iuFnWgg', '9S6-MQ4-VYR'],
  ['elay-eLbt6rpynP-fNBXzoh7a9ZTZXnp1rgUFjPhhwk', 'F9B-B5Y-F2V'],
  ['durbCA61ccFmuE-plds2lqmILhGNwgwFGdXtrcAC8j0', 'EVN-DP2-0EP'],
  ['A'.repeat(43), '000-000-000'],
  ['_'.repeat(43), 'ZZZ-ZZZ-ZZZ'],
];

describe('tvIdLabel', () => {
  it('pins the goldens', () => {
    for (const [hash, id] of GOLDENS) expect(tvIdLabel(hash)).toBe(id);
  });

  it('agrees with the bit-string oracle', () => {
    for (const hash of hashes(500)) expect(tvIdLabel(hash)).toBe(oracle(hash));
  });

  it('reads only the first 45 bits', () => {
    const hash = GOLDENS[0]![0];
    // The 8th character's low 3 bits and everything after it don't count.
    const eighth = B64URL.indexOf(hash.charAt(7));
    const other = B64URL.charAt(eighth ^ 7);
    expect(tvIdLabel(`${hash.slice(0, 7)}${other}${'A'.repeat(35)}`)).toBe(GOLDENS[0]![1]);
    // Its 3rd bit from the top does.
    const changed = B64URL.charAt(eighth ^ 8);
    expect(tvIdLabel(`${hash.slice(0, 7)}${changed}${hash.slice(8)}`)).not.toBe(GOLDENS[0]![1]);
  });

  it('answers null for text that is not a tvIdHash', () => {
    const hash = GOLDENS[0]![0];
    for (const text of ['', hash.slice(0, 42), `${hash}A`, `+${hash.slice(1)}`, `/${hash.slice(1)}`, `${hash.slice(0, 42)}=`, ` ${hash.slice(1)}`]) {
      expect(tvIdLabel(text)).toBeNull();
    }
  });
});

describe('parseTvId', () => {
  it('takes any case, dashes and spaces', () => {
    expect(parseTvId('9S6-MQ4-VYR')).toBe('9S6-MQ4-VYR');
    expect(parseTvId('9s6mq4vyr')).toBe('9S6-MQ4-VYR');
    expect(parseTvId(' 9s6 - mq4 - vyr ')).toBe('9S6-MQ4-VYR');
  });

  it("reads I and L as 1 and O as 0 (Crockford's rule)", () => {
    expect(parseTvId('EVN-DP2-OEP')).toBe('EVN-DP2-0EP');
    expect(parseTvId('ilI-LoO-000')).toBe('111-100-000');
  });

  it('refuses other letters and lengths', () => {
    for (const text of ['', '9S6-MQ4-VY', '9S6-MQ4-VYRR', '9S6-MQ4-VYU', '9S6_MQ4_VYR', '9S6.MQ4.VYR']) expect(parseTvId(text)).toBeNull();
  });
});

describe('tvIdHashStarts', () => {
  it("lists 8 starts, one of them the hash's own, each with the same TV ID", () => {
    for (const hash of [...GOLDENS.map(([h]) => h), ...hashes(50)]) {
      const id = tvIdLabel(hash)!;
      const starts = tvIdHashStarts(id);
      expect(new Set(starts).size).toBe(8);
      expect(starts).toContain(hash.slice(0, 8));
      for (const start of starts) {
        expect(start).toHaveLength(8);
        expect(tvIdLabel(`${start}${'A'.repeat(35)}`)).toBe(id);
      }
    }
  });

  it('reads a TV ID as typed, and nothing for one that is not', () => {
    expect(tvIdHashStarts('9s6 mq4 vyr')).toEqual(tvIdHashStarts('9S6-MQ4-VYR'));
    expect(tvIdHashStarts('9S6-MQ4-VYU')).toEqual([]);
  });
});
