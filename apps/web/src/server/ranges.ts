/**
 * Whether a request's address is in the VPN and data-centre range list (RELAY step 94c1,
 * docs/design/admin-panel.md "### 3. TVs, countries, blocking and abuse"). The licence check
 * (94c2) asks it once per check and keeps only a date (`Trial.vpnSeenAt`): the address is read in
 * memory here and is never stored, logged or returned.
 *
 * The list is `ranges-data.ts`, written by `pnpm ranges` (tools/ranges) and refreshed by hand. It
 * holds numbers, never dotted addresses (the secrets scan refuses an address outside TEST-NET).
 * Its format, which tools/ranges/src/encode.ts writes:
 * - two strings, IPv4 and IPv6, each a list of sorted, merged, non-overlapping ranges;
 * - a range is `<gap>.<size>` in base 36, ranges joined by `,`;
 * - `start = previous end + gap`, `end = start + size` (both inclusive), the previous end of the
 *   first range being 0;
 * - an IPv4 range is in 32-bit numbers; an IPv6 range is in the address's first 64 bits (a block
 *   narrower than a /64 is listed as its whole /64).
 */
import { V4_RANGES, V6_RANGES } from './ranges-data';

/** Ranges as two sorted lists of inclusive bounds. */
export interface RangeTable<T> {
  readonly starts: readonly T[];
  readonly ends: readonly T[];
}

/** Reads one of the data file's strings. Throws on a malformed or unsorted list: a broken refresh fails at once. */
export function decodeRanges<T extends number | bigint>(text: string, parse: (digits: string) => T): RangeTable<T> {
  const starts: T[] = [];
  const ends: T[] = [];
  if (text === '') return { starts, ends };
  let previous = parse('0');
  for (const entry of text.split(',')) {
    const dot = entry.indexOf('.');
    if (dot <= 0 || dot === entry.length - 1) throw new Error('ranges: malformed entry');
    const gap = parse(entry.slice(0, dot));
    const size = parse(entry.slice(dot + 1));
    // `+` on two numbers or two bigints: T is one or the other for the whole list.
    const start = ((previous as number) + (gap as number)) as T;
    const end = ((start as number) + (size as number)) as T;
    if (starts.length > 0 && !(start > previous)) throw new Error('ranges: not sorted');
    starts.push(start);
    ends.push(end);
    previous = end;
  }
  return { starts, ends };
}

const parse36 = (digits: string): number => {
  if (!/^[0-9a-z]+$/.test(digits)) throw new Error('ranges: not base 36');
  return parseInt(digits, 36);
};

const parse36Big = (digits: string): bigint => {
  if (!/^[0-9a-z]+$/.test(digits)) throw new Error('ranges: not base 36');
  let value = 0n;
  for (const digit of digits) value = value * 36n + BigInt(parseInt(digit, 36));
  return value;
};

/** Whether `value` is inside one of the table's ranges: a binary search for the last start at or below it. */
export function inRanges<T extends number | bigint>(table: RangeTable<T>, value: T): boolean {
  let low = 0;
  let high = table.starts.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((table.starts[middle] as T) <= value) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found >= 0 && value <= (table.ends[found] as T);
}

/** A dotted IPv4 address as a 32-bit number, or null when it isn't one. */
export function ipv4Number(text: string): number | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const byte = Number(part);
    if (byte > 255) return null;
    value = value * 256 + byte;
  }
  return value;
}

/** An IPv6 address's first 64 bits, or null when it isn't one. An IPv4-mapped address (`::ffff:` and a dotted tail) is not IPv6 here: `addressInRanges` reads its IPv4 part. */
export function ipv6Prefix(text: string): bigint | null {
  const address = text.split('%')[0] ?? '';
  if (!/^[0-9a-fA-F:.]+$/.test(address)) return null;
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const groups = (half: string | undefined): string[] | null => {
    if (half === undefined || half === '') return [];
    const list = half.split(':');
    // A dotted tail counts as two groups.
    const last = list[list.length - 1] ?? '';
    if (last.includes('.')) {
      const v4 = ipv4Number(last);
      if (v4 === null) return null;
      list.splice(list.length - 1, 1, (v4 >>> 16).toString(16), (v4 & 0xffff).toString(16));
    }
    return list.every((group) => /^[0-9a-fA-F]{1,4}$/.test(group)) ? list : null;
  };
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  if (head === null || tail === null) return null;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array<string>(missing).fill('0'), ...tail];
  let value = 0n;
  for (const group of all.slice(0, 4)) value = (value << 16n) | BigInt(parseInt(group, 16));
  return value;
}

const MAPPED_V4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

/** Whether an address (IPv4, IPv6 or IPv4-mapped IPv6) is in the given tables. Anything unreadable answers false. */
export function addressInRanges(address: string, v4: RangeTable<number>, v6: RangeTable<bigint>): boolean {
  const text = address.trim();
  const mapped = MAPPED_V4.exec(text)?.[1];
  const four = ipv4Number(mapped ?? text);
  if (four !== null) return inRanges(v4, four);
  const six = ipv6Prefix(text);
  return six !== null && inRanges(v6, six);
}

let tables: { v4: RangeTable<number>; v6: RangeTable<bigint> } | undefined;

/** Whether the address is in the committed VPN and data-centre list. The list is decoded once, at the first call. */
export function isListedAddress(address: string): boolean {
  tables ??= { v4: decodeRanges(V4_RANGES, parse36), v6: decodeRanges(V6_RANGES, parse36Big) };
  return addressInRanges(address, tables.v4, tables.v6);
}

/** The committed list's tables, for its tests. */
export function listedTables(): { v4: RangeTable<number>; v6: RangeTable<bigint> } {
  isListedAddress('');
  return tables as { v4: RangeTable<number>; v6: RangeTable<bigint> };
}

export { parse36, parse36Big };
