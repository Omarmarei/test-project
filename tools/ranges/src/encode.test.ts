import { describe, expect, it } from 'vitest';
import { dataModule, encodeRanges, mergeRanges, parseCidr, parseList } from './encode';

// The example both sides pin (apps/web/test/ranges.test.ts decodes the same strings): TEST-NET-1,
// TEST-NET-2 and half of TEST-NET-3; IPv6's documentation block and RFC 9637's 3fff::/20.
const V4_LIST = '203.0.113.0/25\n192.0.2.0/24\n\n# a comment\n198.51.100.0/24\n192.0.2.128/25\n';
const V6_LIST = '3fff::/20\n2001:db8::/32\n2001:db8:1:2::5/128\n';
const V4_GOLDEN = '1h9u1vk.73,1pxqf5.73,1byebl.3j';
const V6_GOLDEN = 'hir6901su77k.1z141z3,hiik8bp7kx6p.68hqlcqv3';

describe('the range list encoder (RELAY step 94c1)', () => {
  it('reads an IPv4 CIDR as its whole block, aligned to the prefix', () => {
    expect(parseCidr('192.0.2.0/24', 4)).toStrictEqual({ start: 3221225984n, end: 3221226239n });
    expect(parseCidr('192.0.2.77/24', 4)).toStrictEqual({ start: 3221225984n, end: 3221226239n });
    expect(parseCidr('192.0.2.7/32', 4)).toStrictEqual({ start: 3221225991n, end: 3221225991n });
    expect(parseCidr('0.0.0.0/0', 4)).toStrictEqual({ start: 0n, end: 4294967295n });
  });

  it('reads an IPv6 CIDR by its first 64 bits, widening a block narrower than a /64', () => {
    expect(parseCidr('2001:db8::/32', 6)).toStrictEqual({ start: 0x20010db800000000n, end: 0x20010db8ffffffffn });
    expect(parseCidr('2001:db8:1:2::5/128', 6)).toStrictEqual({ start: 0x20010db800010002n, end: 0x20010db800010002n });
    expect(parseCidr('2001:db8:1:2:3:4:5:6/96', 6)).toStrictEqual({ start: 0x20010db800010002n, end: 0x20010db800010002n });
    expect(parseCidr('2001:db8:1:2::/63', 6)).toStrictEqual({ start: 0x20010db800010002n, end: 0x20010db800010003n });
  });

  it('refuses a line of the other family or no CIDR at all', () => {
    for (const line of ['2001:db8::/32', '192.0.2.0', '192.0.2.0/33', '192.0.2.256/24', '192.0.2/24', '192.0.2.0/24/1', 'x']) {
      expect(parseCidr(line, 4), line).toBeNull();
    }
    for (const line of ['192.0.2.0/24', '2001:db8::', '2001:db8::/129', '2001:db8:::1/64', '2001:db8::1::2/64', '1:2:3:4:5:6:7/64', '2001:db8::g/64']) {
      expect(parseCidr(line, 6), line).toBeNull();
    }
  });

  it('merges overlapping, contained and touching ranges, and keeps a gap of one apart', () => {
    const r = (start: number, end: number) => ({ start: BigInt(start), end: BigInt(end) });
    expect(mergeRanges([r(20, 30), r(0, 9), r(10, 12), r(25, 28), r(29, 40), r(42, 50)])).toStrictEqual([r(0, 12), r(20, 40), r(42, 50)]);
    expect(mergeRanges([])).toStrictEqual([]);
  });

  it('writes the golden strings from list files, skipping blank lines and comments', () => {
    expect(encodeRanges(mergeRanges(parseList(V4_LIST, 4)))).toBe(V4_GOLDEN);
    expect(encodeRanges(mergeRanges(parseList(V6_LIST, 6)))).toBe(V6_GOLDEN);
    expect(encodeRanges([])).toBe('');
  });

  it('stops on a line that is not a CIDR, so a changed upstream format fails the refresh', () => {
    expect(() => parseList('192.0.2.0/24\nprovider,192.0.2.0/24\n', 4)).toThrow(/not an IPv4 CIDR line \(line 2\)/);
    expect(() => parseList('192.0.2.0/24\n', 6)).toThrow(/not an IPv6 CIDR/);
  });

  it('writes a data module with the counts the refresh compares and no dotted address', () => {
    const text = dataModule({ v4: V4_GOLDEN, v6: V6_GOLDEN, v4Count: 3, v6Count: 2, source: 'the source', licence: 'CC0 1.0', fetched: '2026-12-12' });
    expect(text).toContain(`export const V4_RANGES = '${V4_GOLDEN}';`);
    expect(text).toContain(`export const V6_RANGES = '${V6_GOLDEN}';`);
    expect(text).toMatch(/ 3 IPv4 and 2 IPv6 ranges /);
    expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });
});
