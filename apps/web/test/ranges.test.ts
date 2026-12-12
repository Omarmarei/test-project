import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { addressInRanges, decodeRanges, inRanges, ipv4Number, ipv6Prefix, isListedAddress, listedTables, parse36, parse36Big } from '../src/server/ranges';

// The example tools/ranges/src/encode.test.ts writes: 192.0.2.0/24, 198.51.100.0/24 and
// 203.0.113.0/25; 2001:db8::/32 and 3fff::/20 (by their first 64 bits).
const V4_GOLDEN = '1h9u1vk.73,1pxqf5.73,1byebl.3j';
const V6_GOLDEN = 'hir6901su77k.1z141z3,hiik8bp7kx6p.68hqlcqv3';
// Decoded in each test, so a broken decoder fails the test that names it, not the file's load.
let v4: ReturnType<typeof decodeRanges<number>>;
let v6: ReturnType<typeof decodeRanges<bigint>>;

describe('the VPN and data-centre range list (RELAY step 94c1)', () => {
  beforeEach(() => {
    v4 = decodeRanges(V4_GOLDEN, parse36);
    v6 = decodeRanges(V6_GOLDEN, parse36Big);
  });

  it('decodes the golden strings to the example’s ranges', () => {
    expect(v4).toStrictEqual({ starts: [3221225984, 3325256704, 3405803776], ends: [3221226239, 3325256959, 3405803903] });
    expect(v6).toStrictEqual({ starts: [0x20010db800000000n, 0x3fff000000000000n], ends: [0x20010db8ffffffffn, 0x3fff0fffffffffffn] });
    expect(decodeRanges('', parse36)).toStrictEqual({ starts: [], ends: [] });
  });

  it('refuses a malformed or unsorted list, so a broken refresh fails at once', () => {
    for (const text of ['1h9u1vk', '1h9u1vk.', '.73', '1h9u1vk.73,', 'A.1', '1h9u1vk.73,0.1']) {
      expect(() => decodeRanges(text, parse36), text).toThrow(/ranges:/);
    }
  });

  it('finds an address on each edge of a range, and none just outside', () => {
    for (const [value, inside] of [
      [3221225983, false],
      [3221225984, true],
      [3221226239, true],
      [3221226240, false],
      [3405803903, true],
      [3405803904, false],
      [0, false],
      [4294967295, false],
    ] as const) {
      expect(inRanges(v4, value), String(value)).toBe(inside);
    }
    expect(inRanges(decodeRanges('', parse36), 5)).toBe(false);
  });

  it('reads IPv4, IPv6 and IPv4-mapped addresses, and answers false for anything else', () => {
    expect(ipv4Number('192.0.2.7')).toBe(3221225991);
    for (const text of ['192.0.2', '192.0.2.256', '192.0.2.07a', '', 'unknown']) expect(ipv4Number(text), text).toBeNull();
    expect(ipv6Prefix('2001:db8::7')).toBe(0x20010db800000000n);
    expect(ipv6Prefix('2001:DB8:1:2:3:4:5:6')).toBe(0x20010db800010002n);
    expect(ipv6Prefix('fe80::1%eth0')).toBe(0xfe80000000000000n);
    expect(ipv6Prefix('::ffff:192.0.2.7')).toBe(0n);
    for (const text of ['2001:db8:::1', '1:2:3:4:5:6:7', '2001:db8::g', '1::2::3', '192.0.2.7', '']) expect(ipv6Prefix(text), text).toBeNull();

    const listed = (address: string) => addressInRanges(address, v4, v6);
    expect(listed('192.0.2.7')).toBe(true);
    expect(listed(' 198.51.100.255 ')).toBe(true);
    expect(listed('203.0.113.200')).toBe(false);
    expect(listed('::ffff:192.0.2.7')).toBe(true);
    expect(listed('::FFFF:203.0.113.200')).toBe(false);
    expect(listed('2001:db8::7')).toBe(true);
    expect(listed('3fff:fff::1')).toBe(true);
    expect(listed('3fff:1000::1')).toBe(false);
    expect(listed('2001:db9::1')).toBe(false);
    for (const junk of ['', 'unknown', '192.0.2.7, 198.51.100.1', '::ffff:999.0.2.7']) expect(listed(junk), junk).toBe(false);
  });

  it('commits a list that decodes, sorted and apart, with the counts its header says, under the 300 KB cap', () => {
    const file = new URL('../src/server/ranges-data.ts', import.meta.url);
    const text = readFileSync(file, 'utf8');
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(300 * 1024);
    expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    const counts = /(\d+) IPv4 and (\d+) IPv6 ranges/.exec(text);
    const tables = listedTables();
    expect(tables.v4.starts.length).toBe(Number(counts?.[1]));
    expect(tables.v6.starts.length).toBe(Number(counts?.[2]));
    // A real list, not the example: thousands of ranges in each family.
    expect(tables.v4.starts.length).toBeGreaterThan(1000);
    expect(tables.v6.starts.length).toBeGreaterThan(1000);
    // Each range's start at or below its end, and above the last one's end (merged, so never touching either).
    const ordered = (table: { starts: readonly (number | bigint)[]; ends: readonly (number | bigint)[] }): number =>
      table.starts.findIndex((start, i) => !(start <= (table.ends[i] as number | bigint)) || (i > 0 && !(start > (table.ends[i - 1] as number | bigint))));
    expect(ordered(tables.v4)).toBe(-1);
    expect(ordered(tables.v6)).toBe(-1);
    expect(tables.v4.ends[tables.v4.ends.length - 1]).toBeLessThanOrEqual(4294967295);
    // The documentation ranges belong to nobody's cloud.
    for (const address of ['192.0.2.7', '198.51.100.7', '203.0.113.7', '2001:db8::7', '::ffff:192.0.2.7']) expect(isListedAddress(address), address).toBe(false);
  });
});
