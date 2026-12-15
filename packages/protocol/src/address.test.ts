import { describe, expect, it } from 'vitest';
import { addressGroup } from './address';

describe("the rate limits' group for an address (step 77e)", () => {
  it('is an IPv4 address as it came', () => {
    expect(addressGroup('203.0.113.9')).toBe('203.0.113.9');
    expect(addressGroup('198.51.100.1')).toBe('198.51.100.1');
  });

  it("is an IPv6 address's /64, whatever its last 64 bits", () => {
    const key = '2001:db8:77:1::/64';
    for (const address of [
      '2001:db8:77:1::1',
      '2001:db8:77:1:a::1',
      '2001:db8:77:1:ffff:ffff:ffff:ffff',
      '2001:0db8:0077:0001:abcd:ef01:2345:6789',
      '2001:DB8:77:1::ABCD',
      '2001:db8:77:1::',
      '2001:db8:77:1:0:0:0:0',
      '2001:db8:77:1::203.0.113.9',
    ]) {
      expect(addressGroup(address), address).toBe(key);
    }
    expect(addressGroup('2001:db8:77:2::1')).toBe('2001:db8:77:2::/64');
    expect(addressGroup('2001:db8:77:1:1::1')).not.toBe(addressGroup('2001:db8:77:2:1::1'));
  });

  it('expands every place a :: can stand', () => {
    expect(addressGroup('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(addressGroup('2001:db8::77:1:2:3')).toBe('2001:db8:0:0::/64');
    expect(addressGroup('2001:db8::77:1:2:3:4')).toBe('2001:db8:0:77::/64');
    expect(addressGroup('::1')).toBe('0:0:0:0::/64');
    expect(addressGroup('::')).toBe('0:0:0:0::/64');
    expect(addressGroup('1:2:3::')).toBe('1:2:3:0::/64');
    expect(addressGroup('1:2:3:4:5:6::8')).toBe('1:2:3:4::/64');
    expect(addressGroup('1::3:4:5:6:7:8')).toBe('1:0:3:4::/64');
    expect(addressGroup('a:b:c:d:e:f:1:2')).toBe('a:b:c:d::/64');
  });

  it('is the IPv4 address inside an IPv4-mapped IPv6 one', () => {
    expect(addressGroup('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(addressGroup('::FFFF:cb00:7109')).toBe('203.0.113.9');
    expect(addressGroup('0:0:0:0:0:ffff:c633:6401')).toBe('198.51.100.1');
    expect(addressGroup('::ffff:192.0.2.200')).toBe('192.0.2.200');
    expect(addressGroup('::ffff:c8c9:cacb')).toBe('200.201.202.203');
    // Not mapped: one bit differs.
    expect(addressGroup('::fffe:203.0.113.9')).toBe('0:0:0:0::/64');
    expect(addressGroup('0:0:0:0:1:ffff:c633:6401')).toBe('0:0:0:0::/64');
    expect(addressGroup('1::ffff:203.0.113.9')).toBe('1:0:0:0::/64');
  });

  it('is the text as it came when it is no address (only a local client can send that)', () => {
    for (const text of [
      'not an address',
      '1:2:3:4:5:6:7:8:9',
      '1:2:3:4:5:6:7',
      '1:2:3:4::5:6:7:8',
      '1::2::3',
      '1:2:3:4:5:6:7:8::1::2',
      ':::',
      ':1::',
      '1:',
      'g::1',
      '12345::1',
      '1.2.3.4::1',
      '::1.2.3',
      '::1111.2.3.4',
      '::1.2.3.4444',
      '::1.2.3.4.5',
      '::1.2.3.4x',
      '::1.256.1.1',
      '::1.2.3.256',
      '::256.1.1.1',
      '::1.2.3.4:5',
      'fe80::1%eth0',
    ]) {
      expect(addressGroup(text), text).toBe(text);
    }
  });

  it('is one key for a request with no address', () => {
    expect(addressGroup(null)).toBe('unknown');
    expect(addressGroup('')).toBe('unknown');
  });
});
